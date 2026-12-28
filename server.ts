import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { getNextUtcMidnightMs, getUtcDateKey } from './src/shared/catalog.ts';
import { generateTrack } from './src/shared/trackGen.ts';
import type {
  DailyTournamentInfo,
  LeaderboardEntry,
  MultiplayerRoomState,
  MultiplayerRoomSummary,
  NetworkPlayerState,
} from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Persistent JSON file store for shared leaderboards and daily tournaments
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

interface StoreSchema {
  leaderboards: LeaderboardEntry[];
  highestLevels: Record<string, { displayName: string; teamCode: string; paintColor: string; level: number; updatedAt: number }>;
}

function loadStore(): StoreSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(STORE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'));
      if (raw && Array.isArray(raw.leaderboards)) {
        return {
          leaderboards: raw.leaderboards,
          highestLevels: raw.highestLevels || {},
        };
      }
    }
  } catch (err) {
    console.error('Failed to read store:', err);
  }
  return { leaderboards: [], highestLevels: {} };
}

function saveStore(store: StoreSchema): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2));
  } catch (err) {
    console.error('Failed to write store:', err);
  }
}

const store = loadStore();

// Active real-time multiplayer rooms
interface LiveRoom {
  id: string;
  name: string;
  level: number;
  laps: number;
  status: 'lobby' | 'racing' | 'finished';
  maxPlayers: number;
  countdownStartAt: number | null;
  players: Map<string, NetworkPlayerState>;
  sockets: Map<string, WebSocket>;
}

const rooms = new Map<string, LiveRoom>();
const clientMeta = new WeakMap<WebSocket, { playerId: string; roomId: string | null }>();
const allSockets = new Set<WebSocket>();

function safeSend(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastAll(payload: unknown): void {
  const msg = JSON.stringify(payload);
  for (const ws of allSockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  }
}

function broadcastRoom(room: LiveRoom, payload: unknown, exceptPlayerId?: string): void {
  const msg = JSON.stringify(payload);
  for (const [pid, ws] of room.sockets.entries()) {
    if (pid === exceptPlayerId) continue;
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  }
}

function serializeRoomSummary(room: LiveRoom): MultiplayerRoomSummary {
  const host = Array.from(room.players.values()).find((p) => p.isHost) || Array.from(room.players.values())[0];
  return {
    id: room.id,
    name: room.name,
    hostName: host?.displayName || 'Host',
    level: room.level,
    laps: room.laps,
    status: room.status,
    playerCount: room.players.size,
    maxPlayers: room.maxPlayers,
  };
}

function serializeRoomState(room: LiveRoom): MultiplayerRoomState {
  return {
    ...serializeRoomSummary(room),
    countdownStartAt: room.countdownStartAt,
    players: Array.from(room.players.values()),
  };
}

function broadcastRoomsList(): void {
  broadcastAll({
    type: 'rooms:list',
    rooms: Array.from(rooms.values()).map(serializeRoomSummary),
  });
}

function buildDailyTournament(): DailyTournamentInfo {
  const date = getUtcDateKey();
  const track = generateTrack(1, 'daily', date);
  const entries = store.leaderboards
    .filter((e) => e.mode === 'daily' && e.dailyDate === date)
    .sort((a, b) => a.totalTimeMs - b.totalTimeMs)
    .slice(0, 50);

  return {
    date,
    trackName: track.name,
    biomeName: track.biome.name,
    laps: track.laps,
    corners: track.corners,
    resetsAt: getNextUtcMidnightMs(),
    prizePool: {
      first: 2500,
      second: 1500,
      third: 900,
      participation: 250,
    },
    entries,
  };
}

function buildLeaderboardsResponse(levelFilter?: number) {
  const globalBest = [...store.leaderboards]
    .sort((a, b) => a.bestLapMs - b.bestLapMs)
    .slice(0, 40);

  const byLevel = levelFilter
    ? store.leaderboards
        .filter((e) => e.level === levelFilter && e.mode !== 'daily')
        .sort((a, b) => a.totalTimeMs - b.totalTimeMs)
        .slice(0, 40)
    : [];

  const highestLevels = Object.entries(store.highestLevels)
    .map(([playerId, info]) => ({ playerId, ...info }))
    .sort((a, b) => b.level - a.level || b.updatedAt - a.updatedAt)
    .slice(0, 40);

  return {
    globalBest,
    byLevel,
    highestLevels,
    daily: buildDailyTournament(),
    onlineCount: allSockets.size,
  };
}

function sanitizeString(val: unknown, maxLen: number, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().replace(/[<>]/g, '').slice(0, maxLen) || fallback;
}

function removePlayerFromRoom(ws: WebSocket): void {
  const meta = clientMeta.get(ws);
  if (!meta || !meta.roomId) return;
  const room = rooms.get(meta.roomId);
  meta.roomId = null;
  if (!room) return;

  const leaving = room.players.get(meta.playerId);
  room.players.delete(meta.playerId);
  room.sockets.delete(meta.playerId);

  if (room.players.size === 0) {
    rooms.delete(room.id);
  } else {
    if (leaving?.isHost) {
      const nextHost = room.players.values().next().value;
      if (nextHost) nextHost.isHost = true;
    }
    broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
  }
  broadcastRoomsList();
}

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, online: allSockets.size, rooms: rooms.size });
  });

  app.get('/api/leaderboards', (req, res) => {
    const levelParam = req.query.level ? Number(req.query.level) : undefined;
    const validLevel = levelParam && Number.isFinite(levelParam) && levelParam >= 1 ? Math.floor(levelParam) : undefined;
    res.json(buildLeaderboardsResponse(validLevel));
  });

  app.get('/api/daily', (_req, res) => {
    res.json(buildDailyTournament());
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: Array.from(rooms.values()).map(serializeRoomSummary) });
  });

  app.post('/api/scores', (req, res) => {
    const body = req.body || {};
    const totalTimeMs = Number(body.totalTimeMs);
    const bestLapMs = Number(body.bestLapMs);
    const level = Math.max(1, Math.floor(Number(body.level) || 1));
    const position = Math.max(1, Math.min(8, Math.floor(Number(body.position) || 1)));
    const mode = body.mode === 'daily' || body.mode === 'multiplayer' ? body.mode : 'career';

    if (!Number.isFinite(totalTimeMs) || totalTimeMs < 5000 || !Number.isFinite(bestLapMs) || bestLapMs < 2000) {
      res.status(400).json({ error: 'Invalid race time submitted.' });
      return;
    }

    const playerId = sanitizeString(body.playerId, 64, 'anon');
    const displayName = sanitizeString(body.displayName, 24, 'Driver');
    const teamCode = sanitizeString(body.teamCode, 4, 'SL').toUpperCase();
    const paintColor = /^#[0-9a-fA-F]{6}$/.test(body.paintColor) ? body.paintColor : '#E88D14';
    const trackName = sanitizeString(body.trackName, 64, `Level ${level}`);
    const dailyDate = mode === 'daily' ? getUtcDateKey() : undefined;

    const entry: LeaderboardEntry = {
      id: `sc_${Date.now()}_${Math.floor(Math.random() * 1e5)}`,
      playerId,
      displayName,
      teamCode,
      paintColor,
      mode,
      level,
      trackName,
      totalTimeMs: Math.round(totalTimeMs),
      bestLapMs: Math.round(bestLapMs),
      position,
      dailyDate,
      createdAt: Date.now(),
    };

    store.leaderboards.push(entry);
    // Cap history size at 600 entries while keeping top fast times + recent daily entries
    if (store.leaderboards.length > 600) {
      store.leaderboards.sort((a, b) => a.bestLapMs - b.bestLapMs);
      store.leaderboards = store.leaderboards.slice(0, 600);
    }

    const prevBest = store.highestLevels[playerId];
    if (!prevBest || level > prevBest.level || displayName !== prevBest.displayName) {
      store.highestLevels[playerId] = {
        displayName,
        teamCode,
        paintColor,
        level: Math.max(level, prevBest?.level || 1),
        updatedAt: Date.now(),
      };
    }

    saveStore(store);

    broadcastAll({
      type: 'leaderboard:updated',
      entry,
      daily: buildDailyTournament(),
    });

    res.json({ ok: true, entry, leaderboards: buildLeaderboardsResponse(level) });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    allSockets.add(ws);
    clientMeta.set(ws, { playerId: `anon_${Math.floor(Math.random() * 1e6)}`, roomId: null });

    safeSend(ws, {
      type: 'welcome',
      rooms: Array.from(rooms.values()).map(serializeRoomSummary),
      onlineCount: allSockets.size,
      daily: buildDailyTournament(),
    });

    ws.on('message', (raw) => {
      let msg: Record<string, any>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const meta = clientMeta.get(ws);
      if (!meta) return;

      switch (msg.type) {
        case 'hello': {
          meta.playerId = sanitizeString(msg.playerId, 64, meta.playerId);
          safeSend(ws, {
            type: 'rooms:list',
            rooms: Array.from(rooms.values()).map(serializeRoomSummary),
          });
          break;
        }

        case 'room:create': {
          removePlayerFromRoom(ws);
          const pid = sanitizeString(msg.playerId, 64, meta.playerId);
          meta.playerId = pid;
          let code = makeRoomCode();
          while (rooms.has(code)) code = makeRoomCode();

          const level = Math.max(1, Math.floor(Number(msg.level) || 1));
          const track = generateTrack(level, 'multiplayer');
          const room: LiveRoom = {
            id: code,
            name: sanitizeString(msg.roomName, 28, `${sanitizeString(msg.displayName, 14, 'Driver')}'s Room`),
            level,
            laps: Math.max(1, Math.min(5, Math.floor(Number(msg.laps) || track.laps))),
            status: 'lobby',
            maxPlayers: 8,
            countdownStartAt: null,
            players: new Map(),
            sockets: new Map(),
          };

          const player: NetworkPlayerState = {
            playerId: pid,
            displayName: sanitizeString(msg.displayName, 24, 'Driver'),
            roomId: code,
            teamId: sanitizeString(msg.customization?.teamId, 24, 'solstice'),
            customization: msg.customization,
            upgrades: msg.upgrades,
            ready: true,
            isHost: true,
            x: 0,
            y: 0,
            z: 0,
            yaw: 0,
            speed: 0,
            steer: 0,
            lap: 1,
            progress: 0,
            finished: false,
            finishTimeMs: null,
          };

          room.players.set(pid, player);
          room.sockets.set(pid, ws);
          rooms.set(code, room);
          meta.roomId = code;

          safeSend(ws, { type: 'room:state', room: serializeRoomState(room) });
          broadcastRoomsList();
          break;
        }

        case 'room:join': {
          removePlayerFromRoom(ws);
          const code = sanitizeString(msg.roomId, 12, '').toUpperCase();
          const room = rooms.get(code);
          if (!room) {
            safeSend(ws, { type: 'room:error', message: 'Room not found.' });
            return;
          }
          if (room.players.size >= room.maxPlayers) {
            safeSend(ws, { type: 'room:error', message: 'Room is full.' });
            return;
          }
          if (room.status === 'racing') {
            safeSend(ws, { type: 'room:error', message: 'Race already in progress.' });
            return;
          }

          const pid = sanitizeString(msg.playerId, 64, meta.playerId);
          meta.playerId = pid;
          meta.roomId = code;

          const player: NetworkPlayerState = {
            playerId: pid,
            displayName: sanitizeString(msg.displayName, 24, 'Driver'),
            roomId: code,
            teamId: sanitizeString(msg.customization?.teamId, 24, 'kestrel'),
            customization: msg.customization,
            upgrades: msg.upgrades,
            ready: false,
            isHost: false,
            x: 0,
            y: 0,
            z: 0,
            yaw: 0,
            speed: 0,
            steer: 0,
            lap: 1,
            progress: 0,
            finished: false,
            finishTimeMs: null,
          };

          room.players.set(pid, player);
          room.sockets.set(pid, ws);

          broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
          broadcastRoomsList();
          break;
        }

        case 'room:leave': {
          removePlayerFromRoom(ws);
          break;
        }

        case 'room:ready': {
          if (!meta.roomId) return;
          const room = rooms.get(meta.roomId);
          const p = room?.players.get(meta.playerId);
          if (!room || !p) return;
          p.ready = Boolean(msg.ready);
          if (msg.customization) p.customization = msg.customization;
          if (msg.upgrades) p.upgrades = msg.upgrades;
          broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
          break;
        }

        case 'room:start': {
          if (!meta.roomId) return;
          const room = rooms.get(meta.roomId);
          const p = room?.players.get(meta.playerId);
          if (!room || !p || !p.isHost) return;
          room.status = 'racing';
          room.countdownStartAt = Date.now() + 300;
          for (const pl of room.players.values()) {
            pl.finished = false;
            pl.finishTimeMs = null;
            pl.lap = 1;
            pl.progress = 0;
          }
          broadcastRoom(room, {
            type: 'room:start',
            room: serializeRoomState(room),
          });
          broadcastRoomsList();
          break;
        }

        case 'race:update': {
          if (!meta.roomId) return;
          const room = rooms.get(meta.roomId);
          const p = room?.players.get(meta.playerId);
          if (!room || !p) return;
          p.x = Number(msg.x) || 0;
          p.y = Number(msg.y) || 0;
          p.z = Number(msg.z) || 0;
          p.yaw = Number(msg.yaw) || 0;
          p.speed = Number(msg.speed) || 0;
          p.steer = Number(msg.steer) || 0;
          p.lap = Math.max(1, Math.floor(Number(msg.lap) || 1));
          p.progress = Number(msg.progress) || 0;

          broadcastRoom(
            room,
            {
              type: 'race:peer',
              playerId: p.playerId,
              x: p.x,
              y: p.y,
              z: p.z,
              yaw: p.yaw,
              speed: p.speed,
              steer: p.steer,
              lap: p.lap,
              progress: p.progress,
            },
            p.playerId,
          );
          break;
        }

        case 'race:finish': {
          if (!meta.roomId) return;
          const room = rooms.get(meta.roomId);
          const p = room?.players.get(meta.playerId);
          if (!room || !p) return;
          p.finished = true;
          p.finishTimeMs = Math.round(Number(msg.finishTimeMs) || 0);
          broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });

          const allDone = Array.from(room.players.values()).every((pl) => pl.finished);
          if (allDone) {
            room.status = 'lobby';
            room.countdownStartAt = null;
            broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
            broadcastRoomsList();
          }
          break;
        }

        case 'ping': {
          safeSend(ws, { type: 'pong', t: Date.now() });
          break;
        }
      }
    });

    ws.on('close', () => {
      allSockets.delete(ws);
      removePlayerFromRoom(ws);
    });
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Apex Horizon server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
