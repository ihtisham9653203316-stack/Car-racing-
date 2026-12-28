import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Flame,
  Gauge,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useMemo } from 'react';
import type { HudSnapshot, TrackConfig } from '../shared/types';

function formatTime(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const mins = Math.floor(safe / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const hun = Math.floor((safe % 1000) / 10);
  return `${mins}:${String(secs).padStart(2, '0')}.${String(hun).padStart(2, '0')}`;
}

interface HudOverlayProps {
  hud: HudSnapshot;
  track: TrackConfig;
  muted: boolean;
  autoAccel: boolean;
  onRestart: () => void;
  onPause: () => void;
  onToggleCamera: () => void;
  onToggleQuality: () => void;
  onToggleMute: () => void;
  onTouchInput: (key: 'left' | 'right' | 'accel' | 'brake' | 'boost' | 'autoAccel', pressed: boolean) => void;
}

export function HudOverlay({
  hud,
  track,
  muted,
  autoAccel,
  onRestart,
  onPause,
  onToggleCamera,
  onToggleQuality,
  onToggleMute,
  onTouchInput,
}: HudOverlayProps) {
  // Precompute normalized SVG minimap polyline from track samples
  const mapData = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const s of track.samples) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.z < minZ) minZ = s.z;
      if (s.z > maxZ) maxZ = s.z;
    }
    const pad = 28;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const size = 128;
    const scale = (size - pad * 2) / Math.max(spanX, spanZ);
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const toSvg = (x: number, z: number) => ({
      sx: size * 0.5 + (x - cx) * scale,
      sy: size * 0.5 - (z - cz) * scale,
    });
    const points = track.samples
      .filter((_, idx) => idx % 3 === 0)
      .map((s) => {
        const p = toSvg(s.x, s.z);
        return `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`;
      })
      .join(' ');
    const startPt = toSvg(track.samples[0].x, track.samples[0].z);
    return { size, points, startPt, toSvg };
  }, [track]);

  const shiftSegments = 12;
  const activeSegments = Math.round(hud.rpmRatio * shiftSegments);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-5 select-none">
      {/* Top Bar: Race Position / Lap / Timer & Controls */}
      <div className="flex items-start justify-between gap-3">
        <div
          className="pointer-events-auto flex items-center gap-4 rounded-xl px-4 py-2.5 border border-white/10"
          style={{ backgroundColor: 'rgba(11, 14, 20, 0.84)' }}
        >
          <div className="flex items-baseline gap-1">
            <span className="text-xs font-medium text-slate-400">POS</span>
            <span className="font-display text-2xl sm:text-3xl font-extrabold text-amber-400 tabular-nums leading-none">
              {hud.position}
            </span>
            <span className="text-xs font-mono-num text-slate-400">/{hud.totalCars}</span>
          </div>

          <div className="h-7 w-px bg-white/10" />

          <div className="flex items-baseline gap-1.5">
            <span className="text-xs font-medium text-slate-400">LAP</span>
            <span className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums leading-none">
              {hud.lap}
            </span>
            <span className="text-xs font-mono-num text-slate-400">/{hud.totalLaps}</span>
          </div>

          <div className="hidden sm:block h-7 w-px bg-white/10" />

          <div className="hidden sm:flex flex-col">
            <span className="font-mono-num text-base font-bold text-white leading-tight">
              {formatTime(hud.elapsedMs)}
            </span>
            <span className="text-[11px] font-mono-num text-slate-400 leading-tight">
              {hud.bestLapMs ? `Best ${formatTime(hud.bestLapMs)}` : `Cur ${formatTime(hud.currentLapMs)}`}
            </span>
          </div>
        </div>

        {/* Right: Utility Buttons + Live Quality Toggle */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleQuality}
            title="Toggle graphics effects (God rays, bloom, motion blur)"
            className="hidden sm:flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-200 border border-white/10 hover:border-amber-400/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 14, 20, 0.84)' }}
          >
            <Gauge className="w-3.5 h-3.5 text-amber-400" />
            <span>{hud.qualityMode === 'high' ? 'High FX' : 'Smooth'}</span>
            <span className="font-mono-num text-slate-400">{hud.fps}</span>
          </button>

          <button
            type="button"
            onClick={onToggleCamera}
            title="Camera view (C)"
            className="flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-200 border border-white/10 hover:border-amber-400/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 14, 20, 0.84)' }}
          >
            <Camera className="w-4 h-4 text-slate-300" />
            <span className="hidden md:inline">{hud.cameraName}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            title="Mute audio"
            className="rounded-lg p-2 text-slate-200 border border-white/10 hover:border-amber-400/60 transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 14, 20, 0.84)' }}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onRestart}
            title="Restart race (R)"
            className="flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold text-white border border-white/15 hover:border-amber-400/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 14, 20, 0.88)' }}
          >
            <RotateCcw className="w-4 h-4 text-amber-400" />
            <span className="hidden sm:inline">Restart</span>
          </button>

          <button
            type="button"
            onClick={onPause}
            title="Pause race"
            className="rounded-lg p-2 text-slate-200 border border-white/10 hover:border-amber-400/60 transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(11, 14, 20, 0.84)' }}
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center Status Alerts: Countdown & Wrong Way */}
      <div className="flex flex-col items-center justify-center gap-2">
        {hud.countdown > 0 && (
          <div className="flex flex-col items-center gap-2">
            <div
              className="font-display text-7xl sm:text-8xl font-extrabold text-white tracking-tight"
              style={{ textShadow: '0 4px 24px rgba(0,0,0,0.65)' }}
            >
              {hud.countdown}
            </div>
            <div className="text-xs font-medium text-amber-300 tracking-wide">
              Get ready · {track.name}
            </div>
          </div>
        )}
        {hud.countdown === 0 && (
          <div
            className="font-display text-6xl sm:text-7xl font-extrabold text-emerald-400 tracking-wide"
            style={{ textShadow: '0 4px 24px rgba(0,0,0,0.65)' }}
          >
            GO!
          </div>
        )}
        {hud.wrongWay && (
          <div
            className="rounded-lg px-4 py-1.5 font-display text-lg font-bold text-red-400 border border-red-500/60"
            style={{ backgroundColor: 'rgba(15, 10, 12, 0.88)' }}
          >
            Wrong Way — Turn Around
          </div>
        )}
        {hud.autoScaled && hud.qualityMode === 'performance' && (
          <div
            className="rounded-lg px-3 py-1 text-[11px] font-medium text-amber-200 border border-amber-500/30"
            style={{ backgroundColor: 'rgba(11, 14, 20, 0.82)' }}
          >
            Smooth mode enabled automatically for steadier frame rate
          </div>
        )}
      </div>

      {/* Bottom Row: Mini-map + Touch Controls (mobile) + Speed/Gear/Nitro Cluster */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left: Live Track Mini-Map + Key Hint */}
        <div className="flex flex-col gap-2">
          <div
            className="rounded-xl p-2 border border-white/10"
            style={{ backgroundColor: 'rgba(11, 14, 20, 0.82)' }}
          >
            <svg width={mapData.size} height={mapData.size} viewBox={`0 0 ${mapData.size} ${mapData.size}`} className="block">
              <polygon
                points={mapData.points}
                fill="none"
                stroke="rgba(148,163,184,0.35)"
                strokeWidth="7"
                strokeLinejoin="round"
              />
              <polygon
                points={mapData.points}
                fill="none"
                stroke="#F1F5F9"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              <circle cx={mapData.startPt.sx} cy={mapData.startPt.sy} r="3.2" fill="#22C55E" />
              {hud.cars
                .filter((c) => !c.isPlayer)
                .map((c) => {
                  const p = mapData.toSvg(c.x, c.z);
                  return <circle key={c.id} cx={p.sx} cy={p.sy} r={c.isRemote ? 4 : 3} fill={c.color} stroke="#090C11" strokeWidth="1" />;
                })}
              {hud.cars
                .filter((c) => c.isPlayer)
                .map((c) => {
                  const p = mapData.toSvg(c.x, c.z);
                  return (
                    <circle
                      key={c.id}
                      cx={p.sx}
                      cy={p.sy}
                      r="5"
                      fill="#F59E0B"
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                  );
                })}
            </svg>
          </div>
          <div className="hidden lg:flex items-center gap-2 text-[11px] text-slate-300/80 pl-1">
            <span>WASD / Arrows Drive</span>
            <span>·</span>
            <span>Shift Drift</span>
            <span>·</span>
            <span>Space Boost</span>
            <span>·</span>
            <span>C Cam</span>
            <span>·</span>
            <span>R Restart</span>
          </div>
        </div>

        {/* Bottom-Center: Compact Mobile Touch Controls */}
        <div className="pointer-events-auto flex lg:hidden items-center justify-between gap-2 flex-1 max-w-md mx-auto">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="touch-btn w-14 h-14 rounded-xl border border-white/15 flex items-center justify-center text-white active:bg-amber-500/40"
              style={{ backgroundColor: 'rgba(11, 14, 20, 0.78)' }}
              onPointerDown={() => onTouchInput('left', true)}
              onPointerUp={() => onTouchInput('left', false)}
              onPointerCancel={() => onTouchInput('left', false)}
              onPointerLeave={() => onTouchInput('left', false)}
              aria-label="Steer Left"
            >
              <ChevronLeft className="w-7 h-7" />
            </button>
            <button
              type="button"
              className="touch-btn w-14 h-14 rounded-xl border border-white/15 flex items-center justify-center text-white active:bg-amber-500/40"
              style={{ backgroundColor: 'rgba(11, 14, 20, 0.78)' }}
              onPointerDown={() => onTouchInput('right', true)}
              onPointerUp={() => onTouchInput('right', false)}
              onPointerCancel={() => onTouchInput('right', false)}
              onPointerLeave={() => onTouchInput('right', false)}
              aria-label="Steer Right"
            >
              <ChevronRight className="w-7 h-7" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="touch-btn h-14 px-3 rounded-xl border border-white/15 text-xs font-semibold text-white active:bg-red-500/40"
              style={{ backgroundColor: 'rgba(11, 14, 20, 0.78)' }}
              onPointerDown={() => onTouchInput('brake', true)}
              onPointerUp={() => onTouchInput('brake', false)}
              onPointerCancel={() => onTouchInput('brake', false)}
              onPointerLeave={() => onTouchInput('brake', false)}
            >
              Brake
            </button>
            <button
              type="button"
              className="touch-btn h-14 px-3 rounded-xl border border-amber-500/50 text-xs font-semibold text-amber-300 flex items-center gap-1 active:bg-amber-500/40"
              style={{ backgroundColor: 'rgba(20, 14, 6, 0.85)' }}
              onPointerDown={() => onTouchInput('boost', true)}
              onPointerUp={() => onTouchInput('boost', false)}
              onPointerCancel={() => onTouchInput('boost', false)}
              onPointerLeave={() => onTouchInput('boost', false)}
            >
              <Flame className="w-4 h-4" />
              <span>Nitro</span>
            </button>
            <button
              type="button"
              onClick={() => onTouchInput('autoAccel', !autoAccel)}
              onPointerDown={() => onTouchInput('accel', true)}
              onPointerUp={() => onTouchInput('accel', false)}
              onPointerCancel={() => onTouchInput('accel', false)}
              className={`touch-btn h-14 px-3 rounded-xl border text-xs font-semibold ${
                autoAccel
                  ? 'border-emerald-400/70 text-emerald-300'
                  : 'border-white/20 text-white'
              }`}
              style={{ backgroundColor: autoAccel ? 'rgba(6, 40, 26, 0.88)' : 'rgba(11, 14, 20, 0.85)' }}
            >
              {autoAccel ? 'Auto' : 'Gas'}
            </button>
          </div>
        </div>

        {/* Bottom-Right: Speedometer, Gear, RPM Shift Lights & Nitro Bar */}
        <div
          className="rounded-xl px-4 py-3 border border-white/10 min-w-[168px] sm:min-w-[205px]"
          style={{ backgroundColor: 'rgba(11, 14, 20, 0.86)' }}
        >
          {/* RPM Shift Light Strip */}
          <div className="flex items-center gap-1 mb-2">
            {Array.from({ length: shiftSegments }).map((_, i) => {
              const lit = i < activeSegments;
              const col =
                i < 5 ? '#22C55E' : i < 9 ? '#F59E0B' : '#EF4444';
              return (
                <div
                  key={i}
                  className="h-1.5 flex-1 rounded-sm transition-colors duration-75"
                  style={{
                    backgroundColor: lit ? col : 'rgba(148,163,184,0.18)',
                  }}
                />
              );
            })}
          </div>

          <div className="flex items-end justify-between gap-3">
            <div className="flex flex-col">
              <span className="font-mono-num text-3xl sm:text-4xl font-bold text-white leading-none">
                {hud.speedKmh}
              </span>
              <span className="text-[11px] font-medium text-slate-400 mt-0.5">
                KM/H {hud.drifting ? '· Drift' : hud.offTrack ? '· Off Track' : ''}
              </span>
            </div>

            <div className="flex flex-col items-end">
              <span className="text-[10px] font-medium text-slate-400">GEAR</span>
              <span className="font-display text-3xl font-extrabold text-amber-400 leading-none tabular-nums">
                {hud.gear}
              </span>
            </div>
          </div>

          {/* Nitro Gauge */}
          <div className="mt-2.5 flex items-center gap-2">
            <Flame className={`w-3.5 h-3.5 ${hud.boosting ? 'text-amber-300' : 'text-slate-400'}`} />
            <div className="h-2 flex-1 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full transition-all duration-100"
                style={{
                  width: `${hud.nitro}%`,
                  backgroundColor: hud.boosting ? '#FDE047' : '#F59E0B',
                }}
              />
            </div>
            <span className="font-mono-num text-[11px] text-slate-300 w-7 text-right">{hud.nitro}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
