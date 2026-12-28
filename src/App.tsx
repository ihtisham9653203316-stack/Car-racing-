import { Coins, Pause, Play, RotateCcw, Trophy, Users, Wrench } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GarageView } from './components/GarageView';
import { HudOverlay } from './components/HudOverlay';
import { LeaderboardView } from './components/LeaderboardView';
import { MultiplayerView } from './components/MultiplayerView';
import { RaceSummary } from './components/RaceSummary';
import { RaceAudio } from './game/audio';
import { RacingEngine } from './game/engine';
import {
  computeCarStats,
  createDefaultProfile,
  getPaintHex,
  TEAMS,
} from './shared/catalog';
import { generateTrack } from './shared/trackGen';
import type {
  DailyTournamentInfo,
  HudSnapshot,
  LeaderboardEntry,
  MultiplayerRoomState,
  MultiplayerRoomSummary,
  NetworkPlayerState,
  PlayerProfile,
  RaceResultSummary,
  TrackConfig,
} from './shared/types';

type AppView = 'home' | 'garage' | 'multiplayer' | 'tournaments' | 'rankings' | 'racing';

const STORAGE_KEY = 'apex_horizon_profile_v1';

function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      const def = createDefaultProfile();
      return {
        ...def,
        ...parsed,
        customization: { ...def.customization, ...(parsed.customization || {}) },
        upgrades: { ...def.upgrades, ...(parsed.upgrades || {}) },
        ownedPaints: Array.isArray(parsed.ownedPaints) ? parsed.ownedPaints : def.ownedPaints,
        ownedFinishes: Array.isArray(parsed.ownedFinishes) ? parsed.ownedFinishes : def.ownedFinishes,
        ownedDecals: Array.isArray(parsed.ownedDecals) ? parsed.ownedDecals : def.ownedDecals,
        ownedWings: Array.isArray(parsed.ownedWings) ? parsed.ownedWings : def.ownedWings,
        ownedRims: Array.isArray(parsed.ownedRims) ? parsed.ownedRims : def.ownedRims,
        ownedSparkThemes: Array.isArray(parsed.ownedSparkThemes)
          ? parsed.ownedSparkThemes
          : def.ownedSparkThemes,
      };
    }
  } catch {
    // ignore storage errors
  }
  return createDefaultProfile();
}

export default function App() {
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [view, setView] = useState<AppView>('home');
  const [selectedLevel, setSelectedLevel] = useState<number>(() => loadProfile().highestLevel || 1);
  const [leaderboardLevel, setLeaderboardLevel] = useState<number>(1);

  // Live race state
  const [activeTrack, setActiveTrack] = useState<TrackConfig | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [autoAccel, setAutoAccel] = useState(false);
  const [raceResult, setRaceResult] = useState<RaceResultSummary | null>(null);

  // Server-synced real-time leaderboards & daily tournament
  const [globalBest, setGlobalBest] = useState<LeaderboardEntry[]>([]);
  const [highestLevels, setHighestLevels] = useState<
    { playerId: string; displayName: string; teamCode: string; paintColor: string; level: number }[]
  >([]);
  const [levelEntries, setLevelEntries] = useState<LeaderboardEntry[]>([]);
  const [daily, setDaily] = useState<DailyTournamentInfo | null>(null);

  // Real WebSocket multiplayer state
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);
  const [rooms, setRooms] = useState<MultiplayerRoomSummary[]>([]);
  const [currentRoom, setCurrentRoom] = useState<MultiplayerRoomState | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  const raceMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RacingEngine | null>(null);
  const audioRef = useRef<RaceAudio | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const mpPeersRef = useRef<NetworkPlayerState[]>([]);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const stats = computeCarStats(profile.upgrades);

  // Persist profile locally on every change
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore quota errors
    }
  }, [profile]);

  // Create shared audio engine
  useEffect(() => {
    const audio = new RaceAudio();
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // Fetch initial leaderboards + daily tournament
  const fetchLeaderboards = useCallback(async (lvl: number) => {
    try {
      const res = await fetch(`/api/leaderboards?level=${lvl}`);
      if (!res.ok) return;
      const data = await res.json();
      setGlobalBest(data.globalBest || []);
      setHighestLevels(data.highestLevels || []);
      setLevelEntries(data.byLevel || []);
      setDaily(data.daily || null);
      if (typeof data.onlineCount === 'number') setOnlineCount(data.onlineCount);
    } catch {
      // silent retry on WS reconnect
    }
  }, []);

  useEffect(() => {
    fetchLeaderboards(leaderboardLevel);
  }, [fetchLeaderboards, leaderboardLevel]);

  // Real WebSocket connection with automatic reconnect for multiplayer + real-time leaderboards
  useEffect(() => {
    let closed = false;
    let reconnectTimer = 0;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(JSON.stringify({ type: 'hello', playerId: profileRef.current.playerId }));
      };

      ws.onmessage = (event) => {
        let msg: Record<string, any>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        switch (msg.type) {
          case 'welcome':
            setRooms(msg.rooms || []);
            if (typeof msg.onlineCount === 'number') setOnlineCount(msg.onlineCount);
            if (msg.daily) setDaily(msg.daily);
            break;
          case 'rooms:list':
            setRooms(msg.rooms || []);
            break;
          case 'room:state':
            setCurrentRoom(msg.room || null);
            setRoomError(null);
            break;
          case 'room:error':
            setRoomError(msg.message || 'Room error');
            break;
          case 'room:start': {
            const room = msg.room as MultiplayerRoomState;
            setCurrentRoom(room);
            mpPeersRef.current = room.players;
            const tr = generateTrack(room.level, 'multiplayer');
            setRaceResult(null);
            setPaused(false);
            setActiveTrack(tr);
            setView('racing');
            break;
          }
          case 'race:peer':
            engineRef.current?.updateRemotePeer(msg as any);
            break;
          case 'leaderboard:updated':
            if (msg.daily) setDaily(msg.daily);
            fetchLeaderboards(leaderboardLevel);
            break;
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2200);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  // Launch a Career or Daily Tournament race
  const startRace = useCallback(
    (level: number, mode: 'career' | 'daily' = 'career') => {
      audioRef.current?.unlock();
      mpPeersRef.current = [];
      const track = generateTrack(level, mode);
      setRaceResult(null);
      setPaused(false);
      setActiveTrack(track);
      setView('racing');
    },
    [],
  );

  // Mount & tear down the 3D Racing Engine cleanly whenever view === 'racing' and activeTrack is ready
  useEffect(() => {
    if (view !== 'racing' || !activeTrack || !raceMountRef.current || !audioRef.current) return;

    const p = profileRef.current;
    const engine = new RacingEngine({
      container: raceMountRef.current,
      track: activeTrack,
      playerId: p.playerId,
      playerName: p.displayName,
      customization: p.customization,
      upgrades: p.upgrades,
      audio: audioRef.current,
      multiplayerPeers: activeTrack.mode === 'multiplayer' ? mpPeersRef.current : undefined,
      onHudUpdate: (snap) => setHud(snap),
      onNetworkUpdate:
        activeTrack.mode === 'multiplayer'
          ? (payload) => sendWs({ type: 'race:update', ...payload })
          : undefined,
      onFinish: (summary) => {
        const cur = profileRef.current;
        const isNewHighest = summary.mode === 'career' && summary.level >= cur.highestLevel;
        const updatedHighest =
          summary.mode === 'career' && summary.position <= 4
            ? Math.max(cur.highestLevel, summary.level + 1)
            : Math.max(cur.highestLevel, summary.level);

        setProfile((prev) => ({
          ...prev,
          credits: prev.credits + summary.rewards.total,
          highestLevel: updatedHighest,
          totalRaces: prev.totalRaces + 1,
          totalWins: prev.totalWins + (summary.position === 1 ? 1 : 0),
          trophies: prev.trophies + (summary.position <= 3 ? 1 : 0),
        }));

        setRaceResult({ ...summary, newHighestLevel: isNewHighest });

        // Notify multiplayer room if applicable
        if (summary.mode === 'multiplayer') {
          sendWs({ type: 'race:finish', finishTimeMs: summary.totalTimeMs });
        }

        // Submit score to real-time shared leaderboard & daily tournament server
        const team = TEAMS.find((t) => t.id === cur.customization.teamId) || TEAMS[0];
        fetch('/api/scores', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            playerId: cur.playerId,
            displayName: cur.displayName,
            teamCode: team.code,
            paintColor: getPaintHex(cur.customization.paintId),
            mode: summary.mode,
            level: summary.level,
            trackName: summary.trackName,
            totalTimeMs: summary.totalTimeMs,
            bestLapMs: summary.bestLapMs,
            position: summary.position,
          }),
        })
          .then(() => fetchLeaderboards(summary.level))
          .catch(() => {});
      },
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
      setHud(null);
    };
  }, [view, activeTrack, sendWs, fetchLeaderboards]);

  const handleEscapePause = useCallback((e: KeyboardEvent) => {
    if (view !== 'racing' || raceResult) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      setPaused((prev) => {
        const next = !prev;
        engineRef.current?.setPaused(next);
        return next;
      });
    }
  }, [view, raceResult]);

  useEffect(() => {
    window.addEventListener('keydown', handleEscapePause);
    return () => window.removeEventListener('keydown', handleEscapePause);
  }, [handleEscapePause]);

  const handleRestart = () => {
    setRaceResult(null);
    setPaused(false);
    engineRef.current?.restartRace();
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    audioRef.current?.setMuted(next);
  };

  const handleTouchInput = (
    key: 'left' | 'right' | 'accel' | 'brake' | 'boost' | 'autoAccel',
    pressed: boolean,
  ) => {
    audioRef.current?.unlock();
    if (key === 'autoAccel') setAutoAccel(pressed);
    engineRef.current?.setTouchInput(key, pressed);
  };

  // Fullscreen 3D Racing Viewport
  if (view === 'racing' && activeTrack) {
    return (
      <div className="fixed inset-0 bg-[#090C11] overflow-hidden">
        <div ref={raceMountRef} className="w-full h-full" />

        {hud && !raceResult && (
          <HudOverlay
            hud={hud}
            track={activeTrack}
            muted={muted}
            autoAccel={autoAccel}
            onRestart={handleRestart}
            onPause={() => {
              setPaused(true);
              engineRef.current?.setPaused(true);
            }}
            onToggleCamera={() => engineRef.current?.toggleCamera()}
            onToggleQuality={() => engineRef.current?.toggleQuality()}
            onToggleMute={handleToggleMute}
            onTouchInput={handleTouchInput}
          />
        )}

        {/* Pause Modal */}
        {paused && !raceResult && (
          <div
            className="fixed inset-0 z-30 flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(6, 9, 14, 0.78)' }}
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#101621] border border-white/15 p-6 text-center">
              <Pause className="w-8 h-8 text-amber-400 mx-auto mb-2" />
              <h2 className="font-display text-2xl font-bold text-white">Paused</h2>
              <p className="text-xs text-slate-400 mt-1 mb-6">{activeTrack.name}</p>
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setPaused(false);
                    engineRef.current?.setPaused(false);
                  }}
                  className="w-full rounded-lg py-2.5 bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-sm font-bold cursor-pointer"
                >
                  Resume Race
                </button>
                <button
                  type="button"
                  onClick={handleRestart}
                  className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 bg-white/10 hover:bg-white/15 text-white text-sm font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Restart Circuit</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaused(false);
                    setView('garage');
                  }}
                  className="w-full rounded-lg py-2.5 border border-white/15 text-slate-200 hover:border-amber-400/50 text-sm font-semibold cursor-pointer"
                >
                  Open Garage
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaused(false);
                    setView('home');
                  }}
                  className="w-full rounded-lg py-2 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
                >
                  Exit to Menu
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Race Summary Modal */}
        {raceResult && (
          <RaceSummary
            result={raceResult}
            onNextLevel={() => {
              const next = raceResult.level + 1;
              setSelectedLevel(next);
              startRace(next, 'career');
            }}
            onRestart={handleRestart}
            onOpenGarage={() => {
              setRaceResult(null);
              setView('garage');
            }}
            onBackHome={() => {
              setRaceResult(null);
              setView('home');
            }}
          />
        )}
      </div>
    );
  }

  // Non-racing App Shell following clean 3-Zone Top Bar Contract
  return (
    <div className="min-h-screen bg-[#090C11] text-[#F1F5F9]">
      {/* Strict 3-Zone Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090C11]/95">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setView('home')}
            className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Apex Horizon
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            {(
              [
                { id: 'home', label: 'Race' },
                { id: 'garage', label: 'Garage' },
                { id: 'multiplayer', label: 'Multiplayer' },
                { id: 'tournaments', label: 'Tournaments' },
                { id: 'rankings', label: 'Rankings' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  view === item.id ? 'text-white' : 'hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => startRace(selectedLevel, 'career')}
            className="rounded-lg px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Play Level {selectedLevel}
          </button>
        </div>

        {/* Compact Mobile Sub-Nav */}
        <div className="md:hidden flex items-center gap-4 px-4 py-2 border-t border-white/5 overflow-x-auto text-xs font-medium text-slate-400">
          {(
            [
              { id: 'home', label: 'Race' },
              { id: 'garage', label: 'Garage' },
              { id: 'multiplayer', label: 'Multiplayer' },
              { id: 'tournaments', label: 'Daily' },
              { id: 'rankings', label: 'Rankings' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`whitespace-nowrap shrink-0 cursor-pointer ${
                view === item.id ? 'text-amber-400 font-semibold' : ''
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {view === 'home' && (
        <main className="mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-8">
          {/* Primary Hero Showcase */}
          <section className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#0E131B] min-h-[380px] sm:min-h-[440px] flex items-end">
            <img
              src="/src/assets/images/hero_coastal_racing_1798467627868.jpg"
              alt="Open-wheel GT racing on a golden sunset circuit"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090C11] via-[#090C11]/55 to-[#090C11]/20" />

            <div className="relative z-10 w-full p-6 sm:p-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="max-w-xl">
                <p className="text-xs font-medium text-amber-400 mb-2">
                  3D Open-Wheel Racing · Level 1 to Infinity
                </p>
                <h1
                  className="font-display text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-[1.05]"
                  style={{ textWrap: 'balance' }}
                >
                  Golden Hour Grand Prix
                </h1>
                <p className="text-sm sm:text-base text-slate-300 mt-3 leading-relaxed">
                  Race custom lofted open-wheel machines against 7 AI rivals or live multiplayer challengers. Earn credits to customize paint, liveries, aero wings, and engine upgrades across endless procedural circuits.
                </p>
              </div>

              <div
                className="flex flex-col gap-3 rounded-xl p-4 border border-white/15 w-full lg:w-[320px] shrink-0"
                style={{ backgroundColor: 'rgba(11, 14, 20, 0.88)' }}
              >
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <label className="block text-[11px] text-slate-400 mb-1">Driver Name</label>
                    <input
                      type="text"
                      maxLength={24}
                      value={profile.displayName}
                      onChange={(e) =>
                        setProfile((prev) => ({
                          ...prev,
                          displayName: e.target.value.slice(0, 24),
                        }))
                      }
                      className="w-full rounded-lg px-3 py-2 bg-[#090C11] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="w-24">
                    <label className="block text-[11px] text-slate-400 mb-1">Level (1–∞)</label>
                    <input
                      type="number"
                      min={1}
                      value={selectedLevel}
                      onChange={(e) =>
                        setSelectedLevel(Math.max(1, Math.floor(Number(e.target.value) || 1)))
                      }
                      className="w-full rounded-lg px-3 py-2 bg-[#090C11] border border-white/15 font-mono-num text-sm text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => startRace(selectedLevel, 'career')}
                  className="w-full flex items-center justify-center gap-2 rounded-lg py-3 bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-sm font-bold transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start Race · Level {selectedLevel}</span>
                </button>
              </div>
            </div>
          </section>

          {/* 4-Column Driver Metrics Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mt-6">
            <div className="rounded-xl bg-[#101621] border border-white/10 p-4">
              <div className="text-xs text-slate-400">Available Credits</div>
              <div className="font-mono-num text-2xl font-bold text-amber-400 mt-1 flex items-center gap-1.5">
                <Coins className="w-5 h-5" />
                {profile.credits.toLocaleString()} CR
              </div>
            </div>
            <div className="rounded-xl bg-[#101621] border border-white/10 p-4">
              <div className="text-xs text-slate-400">Highest Level</div>
              <div className="font-mono-num text-2xl font-bold text-white mt-1">
                Level {profile.highestLevel}
              </div>
            </div>
            <div className="rounded-xl bg-[#101621] border border-white/10 p-4">
              <div className="text-xs text-slate-400">Car Performance</div>
              <div className="font-mono-num text-2xl font-bold text-white mt-1">
                {stats.ratings.overall} / 100
              </div>
            </div>
            <div className="rounded-xl bg-[#101621] border border-white/10 p-4">
              <div className="text-xs text-slate-400">Wins / Podiums</div>
              <div className="font-mono-num text-2xl font-bold text-white mt-1">
                {profile.totalWins} / {profile.trophies}
              </div>
            </div>
          </section>

          {/* 3-Column Mode Cards */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 mt-8">
            {/* Garage Showroom */}
            <button
              type="button"
              onClick={() => setView('garage')}
              className="group relative rounded-2xl overflow-hidden border border-white/10 bg-[#101621] text-left h-64 flex items-end cursor-pointer hover:border-amber-400/50 transition-colors"
            >
              <img
                src="/src/assets/images/bg_garage_showroom_1798467628865.jpg"
                alt="Motorsport garage showroom"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#090C11] via-[#090C11]/60 to-transparent" />
              <div className="relative p-5">
                <Wrench className="w-5 h-5 text-amber-400 mb-2" />
                <h2 className="font-display text-xl font-bold text-white">Team Garage</h2>
                <p className="text-xs text-slate-300 mt-1">
                  Modify paint, decals, wings, rims, and upgrade speed, acceleration, handling, and nitro.
                </p>
              </div>
            </button>

            {/* Daily Tournament */}
            <button
              type="button"
              onClick={() => setView('tournaments')}
              className="group relative rounded-2xl overflow-hidden border border-white/10 bg-[#101621] text-left h-64 flex items-end cursor-pointer hover:border-amber-400/50 transition-colors"
            >
              <img
                src="/src/assets/images/bg_tournament_canyon_1798467628235.jpg"
                alt="Daily tournament canyon circuit"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#090C11] via-[#090C11]/60 to-transparent" />
              <div className="relative p-5">
                <Trophy className="w-5 h-5 text-amber-400 mb-2" />
                <h2 className="font-display text-xl font-bold text-white">Daily Tournament</h2>
                <p className="text-xs text-slate-300 mt-1">
                  {daily ? `${daily.trackName} · Top prize ${daily.prizePool.first} CR` : 'Global daily UTC circuit with live rankings.'}
                </p>
              </div>
            </button>

            {/* Multiplayer Lobby */}
            <button
              type="button"
              onClick={() => setView('multiplayer')}
              className="group relative rounded-2xl overflow-hidden border border-white/10 bg-[#101621] text-left h-64 flex items-end cursor-pointer hover:border-amber-400/50 transition-colors"
            >
              <div className="absolute inset-0 bg-gradient-to-br from-[#162133] via-[#101621] to-[#0B0F17]" />
              <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(circle at 80% 25%, #F59E0B, transparent 55%)' }} />
              <div className="relative p-5">
                <Users className="w-5 h-5 text-amber-400 mb-2" />
                <h2 className="font-display text-xl font-bold text-white">Live Multiplayer</h2>
                <p className="text-xs text-slate-300 mt-1">
                  Create or join real-time WebSocket rooms · {onlineCount} {onlineCount === 1 ? 'driver' : 'drivers'} connected
                </p>
              </div>
            </button>
          </section>
        </main>
      )}

      {view === 'garage' && (
        <GarageView
          profile={profile}
          onUpdateProfile={setProfile}
          onPurchaseSound={() => {
            audioRef.current?.unlock();
            audioRef.current?.playPurchase();
          }}
          onRaceNow={() => startRace(selectedLevel, 'career')}
        />
      )}

      {view === 'multiplayer' && (
        <MultiplayerView
          connected={wsConnected}
          onlineCount={onlineCount}
          playerId={profile.playerId}
          displayName={profile.displayName}
          defaultLevel={selectedLevel}
          rooms={rooms}
          currentRoom={currentRoom}
          errorMsg={roomError}
          onCreateRoom={(roomName, level) =>
            sendWs({
              type: 'room:create',
              playerId: profile.playerId,
              displayName: profile.displayName,
              roomName,
              level,
              customization: profile.customization,
              upgrades: profile.upgrades,
            })
          }
          onJoinRoom={(roomId) =>
            sendWs({
              type: 'room:join',
              playerId: profile.playerId,
              displayName: profile.displayName,
              roomId,
              customization: profile.customization,
              upgrades: profile.upgrades,
            })
          }
          onLeaveRoom={() => {
            sendWs({ type: 'room:leave' });
            setCurrentRoom(null);
          }}
          onToggleReady={(ready) =>
            sendWs({
              type: 'room:ready',
              ready,
              customization: profile.customization,
              upgrades: profile.upgrades,
            })
          }
          onStartRace={() => sendWs({ type: 'room:start' })}
        />
      )}

      {(view === 'tournaments' || view === 'rankings') && (
        <LeaderboardView
          initialMode={view}
          globalBest={globalBest}
          highestLevels={highestLevels}
          daily={daily}
          levelEntries={levelEntries}
          selectedLevel={leaderboardLevel}
          playerId={profile.playerId}
          onChangeLevelFilter={(lvl) => setLeaderboardLevel(lvl)}
          onPlayDaily={() => startRace(1, 'daily')}
        />
      )}
    </div>
  );
}
