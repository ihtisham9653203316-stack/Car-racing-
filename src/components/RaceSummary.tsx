import { ArrowRight, Coins, RotateCcw, Trophy, Wrench } from 'lucide-react';
import type { RaceResultSummary } from '../shared/types';

function fmt(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const m = Math.floor(safe / 60000);
  const s = Math.floor((safe % 60000) / 1000);
  const h = Math.floor((safe % 1000) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${String(h).padStart(2, '0')}`;
}

interface RaceSummaryProps {
  result: RaceResultSummary;
  onNextLevel: () => void;
  onRestart: () => void;
  onOpenGarage: () => void;
  onBackHome: () => void;
}

export function RaceSummary({
  result,
  onNextLevel,
  onRestart,
  onOpenGarage,
  onBackHome,
}: RaceSummaryProps) {
  const posLabel =
    result.position === 1
      ? '1st Place'
      : result.position === 2
      ? '2nd Place'
      : result.position === 3
      ? '3rd Place'
      : `${result.position}th Place`;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 overflow-y-auto"
      style={{ backgroundColor: 'rgba(6, 9, 14, 0.86)' }}
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[#101621] border border-white/15 p-6 sm:p-8 my-auto">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-white/10">
          <div>
            <div className="text-xs font-medium text-amber-400">
              {result.mode === 'daily'
                ? 'Daily Tournament Complete'
                : result.mode === 'multiplayer'
                ? 'Multiplayer Finish'
                : `Level ${result.level} Complete`}
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white mt-1 flex items-center gap-3">
              {result.position <= 3 && <Trophy className="w-8 h-8 text-amber-400" />}
              <span>{posLabel}</span>
            </h2>
            <p className="text-sm text-slate-400 mt-1">{result.trackName}</p>
          </div>

          <div className="text-right">
            <div className="text-xs text-slate-400">Total Time</div>
            <div className="font-mono-num text-2xl font-bold text-white">{fmt(result.totalTimeMs)}</div>
            <div className="text-xs font-mono-num text-slate-400 mt-0.5">
              Best lap {fmt(result.bestLapMs)}
            </div>
          </div>
        </div>

        {/* Credits Earned Breakdown */}
        <div className="py-5 border-b border-white/10">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold text-white">Credits Earned</span>
            <span className="flex items-center gap-1.5 font-mono-num text-lg font-bold text-amber-400">
              <Coins className="w-4 h-4" />+{result.rewards.total.toLocaleString()} CR
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-lg bg-white/5 px-3 py-2">
              <div className="text-slate-400">Finish Bonus</div>
              <div className="font-mono-num font-bold text-white mt-0.5">+{result.rewards.positionBonus} CR</div>
            </div>
            <div className="rounded-lg bg-white/5 px-3 py-2">
              <div className="text-slate-400">Level Scale</div>
              <div className="font-mono-num font-bold text-white mt-0.5">+{result.rewards.levelBonus} CR</div>
            </div>
            <div className="rounded-lg bg-white/5 px-3 py-2">
              <div className="text-slate-400">Drift Bonus</div>
              <div className="font-mono-num font-bold text-white mt-0.5">+{result.rewards.driftBonus} CR</div>
            </div>
            <div className="rounded-lg bg-white/5 px-3 py-2">
              <div className="text-slate-400">
                {result.rewards.dailyBonus > 0 ? 'Daily Bonus' : 'Clean Driving'}
              </div>
              <div className="font-mono-num font-bold text-white mt-0.5">
                +{result.rewards.dailyBonus > 0 ? result.rewards.dailyBonus : result.rewards.cleanLapBonus} CR
              </div>
            </div>
          </div>
        </div>

        {/* Standings Table */}
        <div className="py-4 max-h-56 overflow-y-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-white/10">
                <th className="text-left pb-2 font-medium">Pos</th>
                <th className="text-left pb-2 font-medium">Driver / Team</th>
                <th className="text-right pb-2 font-medium">Gap</th>
              </tr>
            </thead>
            <tbody>
              {result.standings.map((s) => (
                <tr
                  key={s.id}
                  className={`border-b border-white/5 ${s.isPlayer ? 'text-amber-300 font-semibold' : 'text-slate-300'}`}
                >
                  <td className="py-2 font-mono-num w-10">P{s.position}</td>
                  <td className="py-2">
                    <span className="inline-flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
                      <span>{s.name}</span>
                      <span className="text-slate-500">· {s.teamCode}</span>
                      {s.isPlayer && <span className="text-amber-400">(You)</span>}
                      {s.isRemote && <span className="text-sky-400">(Live)</span>}
                    </span>
                  </td>
                  <td className="py-2 text-right font-mono-num text-slate-400">
                    {s.position === 1 ? 'Leader' : `+${(s.gapMs / 1000).toFixed(2)}s`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBackHome}
              className="rounded-lg px-3.5 py-2.5 text-xs font-semibold text-slate-300 border border-white/15 hover:text-white hover:border-white/30 transition-colors cursor-pointer"
            >
              Menu
            </button>
            <button
              type="button"
              onClick={onOpenGarage}
              className="flex items-center gap-1.5 rounded-lg px-3.5 py-2.5 text-xs font-semibold text-white border border-white/15 hover:border-amber-400/60 transition-colors cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5 text-amber-400" />
              <span>Garage</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onRestart}
              className="flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold text-white bg-white/10 hover:bg-white/15 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Race Again</span>
            </button>
            {result.mode === 'career' && (
              <button
                type="button"
                onClick={onNextLevel}
                className="flex items-center gap-1.5 rounded-lg px-5 py-2.5 text-xs font-bold text-[#0B0E14] bg-amber-500 hover:bg-amber-400 transition-colors cursor-pointer"
              >
                <span>Level {result.level + 1}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
