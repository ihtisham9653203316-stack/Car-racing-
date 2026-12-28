import { Check, Coins, Flame, Gauge, Lock, Palette, Play, Sparkles, Wrench } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  CALIPER_COLORS,
  computeCarStats,
  DECAL_CATALOG,
  DECAL_COLORS,
  FINISH_CATALOG,
  getPaintHex,
  getUpgradeCost,
  MAX_UPGRADE_LEVEL,
  PAINT_CATALOG,
  RIM_CATALOG,
  RIM_COLORS,
  SPARK_THEMES,
  TEAMS,
  WING_CATALOG,
} from '../shared/catalog';
import type {
  CarCustomization,
  CarUpgrades,
  DecalId,
  PaintFinish,
  PlayerProfile,
  RimId,
  SparkThemeId,
  WingId,
} from '../shared/types';
import { GarageShowroom } from '../game/showroom';

type GarageTab = 'paint' | 'decals' | 'aero' | 'upgrades';

interface GarageViewProps {
  profile: PlayerProfile;
  onUpdateProfile: (updater: (prev: PlayerProfile) => PlayerProfile) => void;
  onPurchaseSound: () => void;
  onRaceNow: () => void;
}

export function GarageView({ profile, onUpdateProfile, onPurchaseSound, onRaceNow }: GarageViewProps) {
  const [tab, setTab] = useState<GarageTab>('paint');
  const [feedback, setFeedback] = useState<string | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const showroomRef = useRef<GarageShowroom | null>(null);

  const stats = computeCarStats(profile.upgrades);

  useEffect(() => {
    if (!mountRef.current) return;
    const sr = new GarageShowroom(mountRef.current, profile.customization);
    showroomRef.current = sr;
    return () => {
      sr.dispose();
      showroomRef.current = null;
    };
    // Mount once; live updates flow through updateCar below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    showroomRef.current?.updateCar(profile.customization);
  }, [profile.customization]);

  const flashMsg = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 2200);
  };

  const applyOrBuy = <K extends keyof CarCustomization>(
    cost: number,
    owned: boolean,
    label: string,
    mutate: (prev: PlayerProfile) => PlayerProfile,
    _field?: K,
  ) => {
    if (owned) {
      onUpdateProfile(mutate);
      flashMsg(`Equipped ${label}`);
      return;
    }
    if (profile.credits < cost) {
      flashMsg(`Need ${cost - profile.credits} more CR`);
      return;
    }
    onUpdateProfile((prev) => ({
      ...mutate(prev),
      credits: prev.credits - cost,
    }));
    onPurchaseSound();
    flashMsg(`Unlocked ${label}`);
  };

  const upgradeStat = (key: keyof CarUpgrades, label: string) => {
    const current = profile.upgrades[key];
    if (current >= MAX_UPGRADE_LEVEL) return;
    const cost = getUpgradeCost(current);
    if (profile.credits < cost) {
      flashMsg(`Need ${cost - profile.credits} more CR for ${label} Lv.${current + 1}`);
      return;
    }
    onUpdateProfile((prev) => ({
      ...prev,
      credits: prev.credits - cost,
      upgrades: {
        ...prev.upgrades,
        [key]: prev.upgrades[key] + 1,
      },
    }));
    onPurchaseSound();
    flashMsg(`Upgraded ${label} to Lv.${current + 1}`);
  };

  const selectTeamPreset = (teamId: string) => {
    const team = TEAMS.find((t) => t.id === teamId);
    if (!team) return;
    onUpdateProfile((prev) => ({
      ...prev,
      customization: {
        ...prev.customization,
        teamId: team.id,
        carNumber: team.number,
        decalColor: team.secondary,
      },
    }));
    flashMsg(`Joined ${team.name} (#${team.number})`);
  };

  const statRows: { key: keyof CarUpgrades; label: string; desc: string; rating: number }[] = [
    { key: 'topSpeed', label: 'Top Speed', desc: `${stats.maxSpeedKmh} km/h ceiling`, rating: stats.ratings.speed },
    { key: 'acceleration', label: 'Acceleration', desc: 'Corner exit & launch torque', rating: stats.ratings.accel },
    { key: 'handling', label: 'Handling & Grip', desc: 'Turn-in response & drift control', rating: stats.ratings.handling },
    { key: 'nitro', label: 'Nitro Boost', desc: 'Tank capacity & recharge speed', rating: stats.ratings.nitro },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 pb-16 pt-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Team Garage
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Drag car to inspect · Customize paint, liveries, aero, and upgrades
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-lg px-3.5 py-2 bg-[#121824] border border-white/10">
            <Coins className="w-4 h-4 text-amber-400" />
            <span className="font-mono-num text-sm font-bold text-white">
              {profile.credits.toLocaleString()} CR
            </span>
          </div>
          <button
            type="button"
            onClick={onRaceNow}
            className="flex items-center gap-2 rounded-lg px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#0B0E14] text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Test on Track</span>
          </button>
        </div>
      </div>

      {/* Live 3D Showroom Viewport */}
      <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#0D121A] mb-6">
        <div ref={mountRef} className="w-full h-[320px] sm:h-[400px] cursor-grab active:cursor-grabbing" />

        {/* Subtle bottom-left car rating strip */}
        <div
          className="absolute left-4 bottom-4 flex items-center gap-4 rounded-xl px-4 py-2.5 border border-white/10"
          style={{ backgroundColor: 'rgba(11, 14, 20, 0.84)' }}
        >
          <div>
            <div className="text-[11px] text-slate-400">Overall Rating</div>
            <div className="font-display text-2xl font-extrabold text-amber-400 leading-none tabular-nums">
              {stats.ratings.overall}
            </div>
          </div>
          <div className="h-7 w-px bg-white/10" />
          <div className="hidden sm:flex items-center gap-4 text-xs text-slate-300 font-mono-num">
            <span>SPD {stats.ratings.speed}</span>
            <span>ACC {stats.ratings.accel}</span>
            <span>HND {stats.ratings.handling}</span>
            <span>NOS {stats.ratings.nitro}</span>
          </div>
        </div>

        {/* Transient feedback toast */}
        {feedback && (
          <div
            className="absolute right-4 bottom-4 rounded-lg px-3.5 py-2 text-xs font-semibold text-amber-300 border border-amber-500/40"
            style={{ backgroundColor: 'rgba(11, 14, 20, 0.9)' }}
          >
            {feedback}
          </div>
        )}
      </div>

      {/* Unified Customization Control Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#121824] border border-white/10 w-fit mb-6 overflow-x-auto max-w-full">
        {(
          [
            { id: 'paint', label: 'Paint & Finish', icon: Palette },
            { id: 'decals', label: 'Decals & Number', icon: Sparkles },
            { id: 'aero', label: 'Aero & Wheels', icon: Gauge },
            { id: 'upgrades', label: 'Performance', icon: Wrench },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active ? 'bg-amber-500 text-[#0B0E14]' : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {tab === 'paint' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <h2 className="text-sm font-semibold text-slate-200 mb-3">Body Paint</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {PAINT_CATALOG.map((p) => {
                const owned = profile.ownedPaints.includes(p.id);
                const selected = profile.customization.paintId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      applyOrBuy(p.cost, owned, p.name, (prev) => ({
                        ...prev,
                        ownedPaints: owned ? prev.ownedPaints : [...prev.ownedPaints, p.id],
                        customization: { ...prev.customization, paintId: p.id },
                      }))
                    }
                    className={`flex flex-col items-start rounded-xl p-3 border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-white/10 bg-[#121824] hover:border-white/25'
                    }`}
                  >
                    <div className="w-full h-10 rounded-lg mb-2.5 flex items-center justify-end pr-2 border border-white/10" style={{ backgroundColor: p.hex }}>
                      {selected ? (
                        <Check className="w-4 h-4 text-white drop-shadow" />
                      ) : !owned ? (
                        <Lock className="w-3.5 h-3.5 text-white/85 drop-shadow" />
                      ) : null}
                    </div>
                    <span className="text-xs font-semibold text-white truncate w-full">{p.name}</span>
                    <span className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                      {selected ? 'Equipped' : owned ? 'Owned' : `${p.cost} CR`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-slate-200 mb-3">Lacquer Finish</h2>
            <div className="flex flex-col gap-2.5 mb-6">
              {FINISH_CATALOG.map((f) => {
                const owned = profile.ownedFinishes.includes(f.id);
                const selected = profile.customization.finish === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() =>
                      applyOrBuy<PaintFinish extends string ? 'finish' : never>(f.cost, owned, f.name, (prev) => ({
                        ...prev,
                        ownedFinishes: owned ? prev.ownedFinishes : [...prev.ownedFinishes, f.id as PaintFinish],
                        customization: { ...prev.customization, finish: f.id as PaintFinish },
                      }))
                    }
                    className={`flex items-center justify-between rounded-xl px-4 py-3 border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-white/10 bg-[#121824] hover:border-white/25'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">{f.name}</div>
                      <div className="text-[11px] text-slate-400">{f.desc}</div>
                    </div>
                    <span className="font-mono-num text-xs font-semibold text-amber-400 whitespace-nowrap shrink-0 ml-2">
                      {selected ? 'Active' : owned ? 'Equip' : `${f.cost} CR`}
                    </span>
                  </button>
                );
              })}
            </div>

            <h2 className="text-sm font-semibold text-slate-200 mb-3">Team Identity</h2>
            <div className="grid grid-cols-2 gap-2">
              {TEAMS.map((t) => {
                const active = profile.customization.teamId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectTeamPreset(t.id)}
                    className={`flex items-center gap-2 rounded-lg px-2.5 py-2 border text-left text-xs transition-colors cursor-pointer ${
                      active ? 'border-amber-400 bg-amber-500/10 text-white' : 'border-white/10 bg-[#121824] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: t.primary }} />
                    <span className="truncate font-medium">{t.name.split(' ')[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'decals' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <h2 className="text-sm font-semibold text-slate-200 mb-3">Racing Decals & Liveries</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {DECAL_CATALOG.map((d) => {
                const owned = profile.ownedDecals.includes(d.id);
                const selected = profile.customization.decalId === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() =>
                      applyOrBuy(d.cost, owned, d.name, (prev) => ({
                        ...prev,
                        ownedDecals: owned ? prev.ownedDecals : [...prev.ownedDecals, d.id as DecalId],
                        customization: { ...prev.customization, decalId: d.id as DecalId },
                      }))
                    }
                    className={`flex flex-col items-start rounded-xl p-3.5 border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-white/10 bg-[#121824] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span className="text-sm font-semibold text-white">{d.name}</span>
                      {selected ? (
                        <Check className="w-4 h-4 text-amber-400" />
                      ) : !owned ? (
                        <Lock className="w-3.5 h-3.5 text-slate-400" />
                      ) : null}
                    </div>
                    <p className="text-[11px] text-slate-400 mb-2">{d.desc}</p>
                    <span className="text-[11px] font-mono-num font-semibold text-amber-400">
                      {selected ? 'Equipped' : owned ? 'Owned' : `${d.cost} CR`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-6">
            <div>
              <h2 className="text-sm font-semibold text-slate-200 mb-3">Decal Color</h2>
              <div className="flex flex-wrap gap-2.5">
                {DECAL_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        customization: { ...prev.customization, decalColor: hex },
                      }))
                    }
                    className={`w-10 h-10 rounded-lg border-2 transition-transform cursor-pointer ${
                      profile.customization.decalColor === hex ? 'border-amber-400 scale-105' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Select decal color ${hex}`}
                  />
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-slate-200 mb-3">Car Number (01–99)</h2>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={profile.customization.carNumber}
                  onChange={(e) => {
                    const num = Math.max(1, Math.min(99, Math.floor(Number(e.target.value) || 1)));
                    onUpdateProfile((prev) => ({
                      ...prev,
                      customization: { ...prev.customization, carNumber: num },
                    }));
                  }}
                  className="w-24 rounded-lg px-3 py-2 bg-[#121824] border border-white/15 font-mono-num text-lg font-bold text-white focus:outline-none focus:border-amber-400"
                />
                <span className="text-xs text-slate-400">Painted onto nose cone & works roundel</span>
              </div>
            </div>

            <div className="rounded-xl p-4 bg-[#121824] border border-white/10">
              <div className="text-xs text-slate-400 mb-1">Active Livery Preview</div>
              <div className="flex items-center gap-3 mt-2">
                <div
                  className="w-10 h-10 rounded-lg border border-white/20"
                  style={{ backgroundColor: getPaintHex(profile.customization.paintId) }}
                />
                <div
                  className="w-10 h-10 rounded-lg border border-white/20"
                  style={{ backgroundColor: profile.customization.decalColor }}
                />
                <div className="text-xs font-mono-num text-white">
                  #{String(profile.customization.carNumber).padStart(2, '0')} · {profile.customization.finish}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'aero' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <h2 className="text-sm font-semibold text-slate-200 mb-3">Rear Wing & Aero Kit</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
              {WING_CATALOG.map((w) => {
                const owned = profile.ownedWings.includes(w.id);
                const selected = profile.customization.wingId === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() =>
                      applyOrBuy(w.cost, owned, w.name, (prev) => ({
                        ...prev,
                        ownedWings: owned ? prev.ownedWings : [...prev.ownedWings, w.id as WingId],
                        customization: { ...prev.customization, wingId: w.id as WingId },
                      }))
                    }
                    className={`rounded-xl p-3.5 border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-white/10 bg-[#121824] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-white">{w.name}</span>
                      <span className="text-[11px] font-mono-num font-semibold text-amber-400">
                        {selected ? 'Active' : owned ? 'Owned' : `${w.cost} CR`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">{w.desc}</p>
                  </button>
                );
              })}
            </div>

            <h2 className="text-sm font-semibold text-slate-200 mb-3">Exhaust Flame & Spark Tint</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {SPARK_THEMES.map((s) => {
                const owned = profile.ownedSparkThemes.includes(s.id);
                const selected = profile.customization.sparkTheme === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      applyOrBuy(s.cost, owned, s.name, (prev) => ({
                        ...prev,
                        ownedSparkThemes: owned ? prev.ownedSparkThemes : [...prev.ownedSparkThemes, s.id as SparkThemeId],
                        customization: { ...prev.customization, sparkTheme: s.id as SparkThemeId },
                      }))
                    }
                    className={`flex items-center gap-2 rounded-lg px-3 py-2.5 border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-white/10 bg-[#121824] hover:border-white/25'
                    }`}
                  >
                    <Flame className="w-4 h-4 shrink-0" style={{ color: s.hex }} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{s.name}</div>
                      <div className="text-[10px] font-mono-num text-slate-400">
                        {selected ? 'Active' : owned ? 'Owned' : `${s.cost} CR`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-6">
            <div>
              <h2 className="text-sm font-semibold text-slate-200 mb-3">Wheel Rims</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {RIM_CATALOG.map((r) => {
                  const owned = profile.ownedRims.includes(r.id);
                  const selected = profile.customization.rimId === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() =>
                        applyOrBuy(r.cost, owned, r.name, (prev) => ({
                          ...prev,
                          ownedRims: owned ? prev.ownedRims : [...prev.ownedRims, r.id as RimId],
                          customization: { ...prev.customization, rimId: r.id as RimId },
                        }))
                      }
                      className={`rounded-xl p-3 border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-amber-400 bg-amber-500/10'
                          : 'border-white/10 bg-[#121824] hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-semibold text-white">{r.name}</div>
                      <div className="text-[11px] font-mono-num text-amber-400 mt-1">
                        {selected ? 'Active' : owned ? 'Owned' : `${r.cost} CR`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-slate-200 mb-3">Rim Finish Color</h2>
              <div className="flex flex-wrap gap-2.5">
                {RIM_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        customization: { ...prev.customization, rimColor: c.hex },
                      }))
                    }
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 border text-xs cursor-pointer ${
                      profile.customization.rimColor === c.hex
                        ? 'border-amber-400 bg-amber-500/10 text-white'
                        : 'border-white/10 bg-[#121824] text-slate-300'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full border border-white/20" style={{ backgroundColor: c.hex }} />
                    <span>{c.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-slate-200 mb-3">Brake Caliper & Sidewall Accent</h2>
              <div className="flex flex-wrap gap-2.5">
                {CALIPER_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        customization: { ...prev.customization, caliperColor: c.hex },
                      }))
                    }
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 border text-xs cursor-pointer ${
                      profile.customization.caliperColor === c.hex
                        ? 'border-amber-400 bg-amber-500/10 text-white'
                        : 'border-white/10 bg-[#121824] text-slate-300'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full border border-white/20" style={{ backgroundColor: c.hex }} />
                    <span>{c.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'upgrades' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {statRows.map((row) => {
            const level = profile.upgrades[row.key];
            const isMax = level >= MAX_UPGRADE_LEVEL;
            const cost = getUpgradeCost(level);
            const canAfford = profile.credits >= cost;
            return (
              <div
                key={row.key}
                className="rounded-2xl p-5 bg-[#121824] border border-white/10 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-baseline justify-between">
                    <h3 className="font-display text-lg font-bold text-white">{row.label}</h3>
                    <span className="font-mono-num text-sm font-bold text-amber-400">
                      Lv.{level}/{MAX_UPGRADE_LEVEL}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">{row.desc}</p>

                  {/* 8-segment level pips */}
                  <div className="flex items-center gap-1.5 mt-4">
                    {Array.from({ length: MAX_UPGRADE_LEVEL }).map((_, idx) => (
                      <div
                        key={idx}
                        className="h-2.5 flex-1 rounded-sm transition-colors"
                        style={{
                          backgroundColor: idx < level ? '#F59E0B' : 'rgba(148,163,184,0.16)',
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/10">
                  <span className="font-mono-num text-xs text-slate-300">Rating {row.rating}/100</span>
                  <button
                    type="button"
                    disabled={isMax}
                    onClick={() => upgradeStat(row.key, row.label)}
                    className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isMax
                        ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                        : canAfford
                        ? 'bg-amber-500 hover:bg-amber-400 text-[#0B0E14]'
                        : 'bg-white/10 text-slate-400 hover:bg-white/15'
                    }`}
                  >
                    {isMax ? 'Maxed Out' : `Upgrade · ${cost} CR`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
