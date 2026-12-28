import { Check, LogOut, Play, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import type { MultiplayerRoomState, MultiplayerRoomSummary } from '../shared/types';

interface MultiplayerViewProps {
  connected: boolean;
  onlineCount: number;
  playerId: string;
  displayName: string;
  defaultLevel: number;
  rooms: MultiplayerRoomSummary[];
  currentRoom: MultiplayerRoomState | null;
  errorMsg: string | null;
  onCreateRoom: (roomName: string, level: number) => void;
  onJoinRoom: (roomId: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: (ready: boolean) => void;
  onStartRace: () => void;
}

export function MultiplayerView({
  connected,
  onlineCount,
  playerId,
  displayName,
  defaultLevel,
  rooms,
  currentRoom,
  errorMsg,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onStartRace,
}: MultiplayerViewProps) {
  const [roomName, setRoomName] = useState(`${displayName}'s GP`);
  const [roomLevel, setRoomLevel] = useState(defaultLevel);
  const [joinCode, setJoinCode] = useState('');

  const me = currentRoom?.players.find((p) => p.playerId === playerId);

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 pb-16 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Multiplayer Lobby
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Real-time WebSocket rooms · {connected ? `${onlineCount} connected` : 'Reconnecting...'}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-4 rounded-xl px-4 py-3 text-sm text-red-300 bg-red-500/10 border border-red-500/30">
          {errorMsg}
        </div>
      )}

      {currentRoom ? (
        <div className="rounded-2xl bg-[#121824] border border-white/10 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/10">
            <div>
              <div className="text-xs text-amber-400 font-mono-num">
                Room Code: {currentRoom.id} · Level {currentRoom.level} · {currentRoom.laps} Laps
              </div>
              <h2 className="font-display text-2xl font-bold text-white mt-0.5">{currentRoom.name}</h2>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onLeaveRoom}
                className="flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-slate-300 border border-white/15 hover:text-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Leave</span>
              </button>
              {!me?.isHost && (
                <button
                  type="button"
                  onClick={() => onToggleReady(!me?.ready)}
                  className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
                    me?.ready
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-amber-500 text-[#0B0E14]'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{me?.ready ? 'Ready' : 'Mark Ready'}</span>
                </button>
              )}
              {me?.isHost && (
                <button
                  type="button"
                  onClick={onStartRace}
                  className="flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-[#0B0E14] cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Start Race</span>
                </button>
              )}
            </div>
          </div>

          <div className="mt-5">
            <div className="text-xs font-medium text-slate-400 mb-3">
              Drivers in Room ({currentRoom.players.length}/{currentRoom.maxPlayers}) — remaining grid slots filled with AI rivals
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {currentRoom.players.map((p) => (
                <div
                  key={p.playerId}
                  className="flex items-center justify-between rounded-xl px-4 py-3 bg-[#0C1119] border border-white/10"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-3 h-8 rounded-sm bg-amber-500" />
                    <div>
                      <div className="text-sm font-semibold text-white">
                        {p.displayName} {p.playerId === playerId ? '(You)' : ''}
                      </div>
                      <div className="text-xs text-slate-400">
                        {p.isHost ? 'Host' : 'Challenger'} · #{p.customization?.carNumber ?? 7}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      p.ready || p.isHost ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {p.isHost ? 'Host' : p.ready ? 'Ready' : 'Waiting'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Create / Join Column */}
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#121824] border border-white/10 p-5">
              <h2 className="font-display text-lg font-bold text-white mb-3">Create Room</h2>
              <label className="block text-xs text-slate-400 mb-1">Room Name</label>
              <input
                type="text"
                maxLength={28}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                className="w-full rounded-lg px-3 py-2 bg-[#0C1119] border border-white/15 text-sm text-white mb-3 focus:outline-none focus:border-amber-400"
              />
              <label className="block text-xs text-slate-400 mb-1">Circuit Level (1 to ∞)</label>
              <input
                type="number"
                min={1}
                value={roomLevel}
                onChange={(e) => setRoomLevel(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                className="w-full rounded-lg px-3 py-2 bg-[#0C1119] border border-white/15 font-mono-num text-sm text-white mb-4 focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                disabled={!connected}
                onClick={() => onCreateRoom(roomName, roomLevel)}
                className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-slate-500 text-[#0B0E14] text-sm font-bold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create Live Room</span>
              </button>
            </div>

            <div className="rounded-2xl bg-[#121824] border border-white/10 p-5">
              <h2 className="font-display text-lg font-bold text-white mb-3">Join by Code</h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  placeholder="ABCDE"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  className="flex-1 rounded-lg px-3 py-2 bg-[#0C1119] border border-white/15 font-mono-num text-sm text-white uppercase focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={!connected || joinCode.trim().length < 3}
                  onClick={() => onJoinRoom(joinCode.trim())}
                  className="rounded-lg px-4 py-2 bg-white/10 hover:bg-white/20 disabled:opacity-40 text-sm font-semibold text-white cursor-pointer"
                >
                  Join
                </button>
              </div>
            </div>
          </div>

          {/* Active Rooms List */}
          <div className="lg:col-span-2 rounded-2xl bg-[#121824] border border-white/10 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-400" />
                <span>Active Rooms</span>
              </h2>
              <span className="text-xs font-mono-num text-slate-400">{rooms.length} open</span>
            </div>

            {rooms.length === 0 ? (
              <div className="rounded-xl bg-[#0C1119] border border-dashed border-white/15 py-12 px-6 text-center">
                <p className="text-sm text-slate-300 font-medium">No active rooms right now</p>
                <p className="text-xs text-slate-500 mt-1">
                  Create a room and share the 5-character code with friends (or open another browser tab to test live sync).
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {rooms.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3.5 bg-[#0C1119] border border-white/10"
                  >
                    <div>
                      <div className="text-sm font-semibold text-white">{r.name}</div>
                      <div className="text-xs text-slate-400 font-mono-num">
                        {r.id} · Host {r.hostName} · Level {r.level} · {r.playerCount}/{r.maxPlayers}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={r.status === 'racing' || r.playerCount >= r.maxPlayers}
                      onClick={() => onJoinRoom(r.id)}
                      className="rounded-lg px-4 py-2 text-xs font-bold bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-slate-500 text-[#0B0E14] cursor-pointer"
                    >
                      {r.status === 'racing' ? 'In Progress' : 'Join'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
