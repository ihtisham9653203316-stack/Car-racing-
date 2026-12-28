import { Clock, Play, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DailyTournamentInfo, LeaderboardEntry } from '../shared/types';

function fmtTime(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const m = Math.floor(safe / 60000);
  const s = Math.floor((safe % 60000) / 1000);
  const h = Math.floor((safe % 1000) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${String(h).padStart(2, '0')}`;
}

function fmtCountdown(targetMs: number): string {
  const diff = Math.max(0, targetMs - Date.now());
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface LeaderboardViewProps {
  initialMode: 'rankings' | 'tournaments';
  globalBest: LeaderboardEntry[];
  highestLevels: { playerId: string; displayName: string; teamCode: string; paintColor: string; level: number }[];
  daily: DailyTournamentInfo | null;
  levelEntries: LeaderboardEntry[];
  selectedLevel: number;
  playerId: string;
  onChangeLevelFilter: (level: number) => void;
  onPlayDaily: () => void;
}

export function LeaderboardView({
  initialMode,
  globalBest,
  highestLevels,
  daily,
  levelEntries,
  selectedLevel,
  playerId,
  onChangeLevelFilter,
  onPlayDaily,
}: LeaderboardViewProps) {
  const [tab, setTab] = useState<'daily' | 'global' | 'level' | 'progression'>(
    initialMode === 'tournaments' ? 'daily' : 'global',
  );
  const [countdownText, setCountdownText] = useState('');

  useEffect(() => {
    setTab(initialMode === 'tournaments' ? 'daily' : 'global');
  }, [initialMode]);

  useEffect(() => {
    if (!daily) return;
    setCountdownText(fmtCountdown(daily.resetsAt));
    const id = window.setInterval(() => {
      setCountdownText(fmtCountdown(daily.resetsAt));
    }, 1000);
    return () => clearInterval(id);
  }, [daily]);

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 pb-16 pt-4">
      {/* Daily Tournament Hero Banner */}
      {daily && (
        <div className="relative rounded-2xl overflow-hidden border border-white/10 mb-6 bg-[#101621]">
          <img
            src="/src/assets/images/bg_tournament_canyon_1798467628235.jpg"
            alt="Daily tournament canyon circuit at dusk"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#090C11]/95 via-[#090C11]/75 to-[#090C11]/40" />
          <div className="relative p-6 sm:p-8 flex flex-wrap items-center justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-amber-400">
                <Trophy className="w-4 h-4" />
                <span>Daily Tournament · {daily.date}</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1.5">
                {daily.trackName}
              </h1>
              <p className="text-sm text-slate-300 mt-1">
                {daily.biomeName} · {daily.corners} Corners · {daily.laps} Laps
              </p>
              <div className="flex flex-wrap items-center gap-4 mt-4 text-xs font-mono-num text-slate-200">
                <span>1st: {daily.prizePool.first} CR</span>
                <span>·</span>
                <span>2nd: {daily.prizePool.second} CR</span>
                <span>·</span>
                <span>3rd: {daily.prizePool.third} CR</span>
              </div>
            </div>

            <div className="flex flex-col items-start sm:items-end gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-300 font-mono-num">
                <Clock className="w-4 h-4 text-amber-400" />
                <span>Resets in {countdownText}</span>
              </div>
              <button
                type="button"
                onClick={onPlayDaily}
                className="flex items-center gap-2 rounded-lg px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Enter Tournament</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#121824] border border-white/10 overflow-x-auto max-w-full">
          {(
            [
              { id: 'daily', label: 'Daily Tournament' },
              { id: 'global', label: 'Global Best Laps' },
              { id: 'level', label: 'By Level' },
              { id: 'progression', label: 'Highest Level' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id ? 'bg-amber-500 text-[#0B0E14]' : 'text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'level' && (
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span>Level</span>
            <input
              type="number"
              min={1}
              value={selectedLevel}
              onChange={(e) => onChangeLevelFilter(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
              className="w-20 rounded-lg px-2.5 py-1.5 bg-[#121824] border border-white/15 font-mono-num text-white focus:outline-none focus:border-amber-400"
            />
          </div>
        )}
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-[#121824] border border-white/10 overflow-hidden">
        {tab === 'progression' ? (
          highestLevels.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              No level records posted yet. Finish a race to appear on the live leaderboard.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-slate-400 border-b border-white/10">
                  <th className="text-left py-3 px-4 font-medium">Rank</th>
                  <th className="text-left py-3 px-4 font-medium">Driver</th>
                  <th className="text-right py-3 px-4 font-medium">Highest Level</th>
                </tr>
              </thead>
              <tbody>
                {highestLevels.map((row, idx) => (
                  <tr
                    key={row.playerId}
                    className={`border-b border-white/5 ${row.playerId === playerId ? 'bg-amber-500/10 text-amber-300' : 'text-slate-200'}`}
                  >
                    <td className="py-3 px-4 font-mono-num font-bold w-16">#{idx + 1}</td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: row.paintColor }} />
                        <span className="font-semibold">{row.displayName}</span>
                        <span className="text-xs text-slate-400">· {row.teamCode}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-bold text-amber-400">
                      Level {row.level}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : (
          (() => {
            const list = tab === 'daily' ? daily?.entries || [] : tab === 'level' ? levelEntries : globalBest;
            if (list.length === 0) {
              return (
                <div className="py-12 px-4 text-center text-sm text-slate-400">
                  No recorded times yet for this board. Complete a race to post the first live time!
                </div>
              );
            }
            return (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-slate-400 border-b border-white/10">
                      <th className="text-left py-3 px-4 font-medium">Rank</th>
                      <th className="text-left py-3 px-4 font-medium">Driver</th>
                      <th className="text-left py-3 px-4 font-medium">Track</th>
                      <th className="text-right py-3 px-4 font-medium">Best Lap</th>
                      <th className="text-right py-3 px-4 font-medium">Total Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((entry, idx) => (
                      <tr
                        key={entry.id}
                        className={`border-b border-white/5 ${
                          entry.playerId === playerId ? 'bg-amber-500/10 text-amber-300' : 'text-slate-200'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono-num font-bold w-16">#{idx + 1}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: entry.paintColor }} />
                            <span className="font-semibold">{entry.displayName}</span>
                            <span className="text-xs text-slate-400">· {entry.teamCode}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">
                          {entry.trackName} · Lv.{entry.level}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-white">
                          {fmtTime(entry.bestLapMs)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-300">
                          {fmtTime(entry.totalTimeMs)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()
        )}
      </div>
    </div>
  );
}
