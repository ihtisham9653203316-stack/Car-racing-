import type {
  CarCustomization,
  CarUpgrades,
  DecalId,
  PaintFinish,
  PlayerProfile,
  RimId,
  SparkThemeId,
  TeamDef,
  WingId,
} from './types';

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getUtcDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function getNextUtcMidnightMs(now: number = Date.now()): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
}

// 8 completely original invented open-wheel racing teams
export const TEAMS: TeamDef[] = [
  {
    id: 'solstice',
    name: 'Solstice Racing',
    code: 'SL',
    primary: '#E88D14',
    secondary: '#141820',
    accent: '#FFF4D6',
    rimColor: '#1E242E',
    caliperColor: '#F59E0B',
    sponsor: 'SOLARIS OIL',
    number: 7,
  },
  {
    id: 'valkyrie',
    name: 'Valkyrie Motorsport',
    code: 'VK',
    primary: '#C82027',
    secondary: '#F1F3F5',
    accent: '#FFD166',
    rimColor: '#D4D9E0',
    caliperColor: '#EF4444',
    sponsor: 'VELOSTRIX',
    number: 14,
  },
  {
    id: 'kestrel',
    name: 'Kestrel Grand Prix',
    code: 'KG',
    primary: '#0E7C7B',
    secondary: '#DCE3E8',
    accent: '#F59E0B',
    rimColor: '#2B3540',
    caliperColor: '#14B8A6',
    sponsor: 'MERIDIAN',
    number: 22,
  },
  {
    id: 'nordwind',
    name: 'Nordwind Engineering',
    code: 'NW',
    primary: '#1E4FA3',
    secondary: '#EFF4FA',
    accent: '#38BDF8',
    rimColor: '#E2E8F0',
    caliperColor: '#3B82F6',
    sponsor: 'AETHER AERO',
    number: 3,
  },
  {
    id: 'aurelia',
    name: 'Aurelia Scuderia',
    code: 'AS',
    primary: '#145334',
    secondary: '#D4AF37',
    accent: '#F8FAFC',
    rimColor: '#C9A227',
    caliperColor: '#EAB308',
    sponsor: 'KRONOS FUEL',
    number: 11,
  },
  {
    id: 'kuroda',
    name: 'Kuroda Works',
    code: 'KW',
    primary: '#EAECEF',
    secondary: '#D93829',
    accent: '#181C24',
    rimColor: '#1F242D',
    caliperColor: '#E11D48',
    sponsor: 'STRATA CLOUD',
    number: 27,
  },
  {
    id: 'borealis',
    name: 'Borealis Dynamics',
    code: 'BD',
    primary: '#3F4E5F',
    secondary: '#F59E0B',
    accent: '#E2E8F0',
    rimColor: '#94A3B8',
    caliperColor: '#F97316',
    sponsor: 'ORBITRON',
    number: 44,
  },
  {
    id: 'helios',
    name: 'Helios Velocity',
    code: 'HV',
    primary: '#B84422',
    secondary: '#1B1F26',
    accent: '#FCD34D',
    rimColor: '#B88940',
    caliperColor: '#F59E0B',
    sponsor: 'VERDANT TECH',
    number: 88,
  },
];

export const SPONSOR_BOARDS = [
  { name: 'VELOSTRIX', tagline: 'PRECISION TYRES', bg: '#151922', fg: '#F8FAFC', accent: '#E03A24' },
  { name: 'SOLARIS OIL', tagline: 'SYNTHETIC 0W-40', bg: '#E88D14', fg: '#0F131A', accent: '#111827' },
  { name: 'KRONOS FUEL', tagline: 'E100 HYBRID', bg: '#145334', fg: '#F8FAFC', accent: '#D4AF37' },
  { name: 'AETHER AERO', tagline: 'CARBON SYSTEMS', bg: '#1E3A6D', fg: '#F8FAFC', accent: '#60A5FA' },
  { name: 'MERIDIAN', tagline: 'RACE TELEMETRY', bg: '#0E7C7B', fg: '#F8FAFC', accent: '#FBBF24' },
  { name: 'STRATA CLOUD', tagline: 'REAL-TIME EDGE', bg: '#EAECEF', fg: '#111827', accent: '#D93829' },
  { name: 'ORBITRON', tagline: 'BRAKE DYNAMICS', bg: '#222833', fg: '#F8FAFC', accent: '#F59E0B' },
  { name: 'VERDANT TECH', tagline: 'ENERGY RECOVERY', bg: '#1B3B2B', fg: '#ECFDF5', accent: '#34D399' },
];

export interface CatalogItem<T extends string = string> {
  id: T;
  name: string;
  cost: number;
  hex?: string;
  desc?: string;
}

export const PAINT_CATALOG: CatalogItem[] = [
  { id: 'solstice_amber', name: 'Solar Amber', cost: 0, hex: '#E88D14' },
  { id: 'arctic_white', name: 'Arctic White', cost: 0, hex: '#EAECEF' },
  { id: 'crimson_gp', name: 'Valkyrie Crimson', cost: 200, hex: '#C82027' },
  { id: 'obsidian_black', name: 'Carbon Obsidian', cost: 250, hex: '#1B2028' },
  { id: 'cobalt_alpine', name: 'Nordwind Cobalt', cost: 300, hex: '#1E4FA3' },
  { id: 'teal_kestrel', name: 'Kestrel Teal', cost: 350, hex: '#0E7C7B' },
  { id: 'racing_green', name: 'Aurelia Green', cost: 400, hex: '#145334' },
  { id: 'titanium_silver', name: 'Liquid Titanium', cost: 450, hex: '#94A3B8' },
  { id: 'burnt_copper', name: 'Helios Copper', cost: 500, hex: '#B84422' },
  { id: 'papaya_sun', name: 'Horizon Papaya', cost: 550, hex: '#F97316' },
  { id: 'midnight_plum', name: 'Twilight Plum', cost: 650, hex: '#581C87' },
  { id: 'champagne_gold', name: 'Champagne Gold', cost: 800, hex: '#C9A227' },
];

export const FINISH_CATALOG: CatalogItem<PaintFinish>[] = [
  { id: 'gloss', name: 'Gloss Lacquer', cost: 0, desc: 'Mirror clearcoat sky reflection' },
  { id: 'metallic', name: 'Liquid Metallic', cost: 350, desc: 'High metal flake sheen' },
  { id: 'matte', name: 'Satin Matte', cost: 300, desc: 'Stealth race finish' },
  { id: 'pearl', name: 'Iridescent Pearl', cost: 600, desc: 'Deep sculpted clearcoat' },
];

export const DECAL_CATALOG: CatalogItem<DecalId>[] = [
  { id: 'clean', name: 'Clean Factory', cost: 0, desc: 'Pure bodywork with nose accent' },
  { id: 'twin_stripes', name: 'Twin Le Mans', cost: 180, desc: 'Center dual racing stripes' },
  { id: 'offset_band', name: 'Heritage Offset', cost: 240, desc: 'Asymmetric stripe + trim' },
  { id: 'apex_chevron', name: 'Apex Chevron', cost: 320, desc: 'Sharp aerodynamic V-cuts' },
  { id: 'sidepod_arrow', name: 'Velocity Arrow', cost: 380, desc: 'Swept sidepod flash' },
  { id: 'heritage_split', name: 'Two-Tone Split', cost: 420, desc: 'Diagonal championship livery' },
  { id: 'flame_burst', name: 'Ember Burst', cost: 520, desc: 'Aggressive heat-wave graphic' },
  { id: 'gt_number', name: 'Works Roundel', cost: 480, desc: 'Classic race roundel & decals' },
];

export const DECAL_COLORS = [
  '#F8FAFC',
  '#111827',
  '#F59E0B',
  '#EF4444',
  '#38BDF8',
  '#D4AF37',
  '#10B981',
  '#F97316',
];

export const WING_CATALOG: CatalogItem<WingId>[] = [
  { id: 'stock', name: 'Formula Spec', cost: 0, desc: 'Balanced downforce profile' },
  { id: 'low_drag', name: 'Low-Drag Monza', cost: 320, desc: 'Trimmed chord for straights' },
  { id: 'high_df', name: 'High-Downforce', cost: 480, desc: 'Deep dual-element rear wing' },
  { id: 'aero_pro', name: 'Apex Aero Pro', cost: 720, desc: 'Sculpted endplates & DRS flap' },
];

export const RIM_CATALOG: CatalogItem<RimId>[] = [
  { id: 'five_spoke', name: '5-Spoke Alloy', cost: 0 },
  { id: 'aero_disc', name: 'Aero Turbofan', cost: 260 },
  { id: 'turbine', name: 'Split Turbine', cost: 380 },
  { id: 'gold_forge', name: 'BBS-Style Mesh', cost: 520 },
  { id: 'matte_star', name: 'Forged 6-Star', cost: 640 },
];

export const RIM_COLORS = [
  { name: 'Gunmetal', hex: '#262E3A' },
  { name: 'Silver', hex: '#CBD5E1' },
  { name: 'Gold', hex: '#C9A227' },
  { name: 'Stealth', hex: '#14171D' },
  { name: 'Bronze', hex: '#8C6239' },
  { name: 'Crimson', hex: '#B91C1C' },
];

export const CALIPER_COLORS = [
  { name: 'Amber', hex: '#F59E0B' },
  { name: 'Racing Red', hex: '#DC2626' },
  { name: 'Cyan', hex: '#06B6D4' },
  { name: 'Gold', hex: '#EAB308' },
  { name: 'Emerald', hex: '#10B981' },
  { name: 'Titanium', hex: '#94A3B8' },
];

export const SPARK_THEMES: CatalogItem<SparkThemeId>[] = [
  { id: 'amber', name: 'Titanium Amber', cost: 0, hex: '#F59E0B' },
  { id: 'ice', name: 'Cryo Blue', cost: 240, hex: '#38BDF8' },
  { id: 'emerald', name: 'Acid Emerald', cost: 300, hex: '#10B981' },
  { id: 'crimson', name: 'Afterburner Red', cost: 360, hex: '#EF4444' },
  { id: 'violet', name: 'Plasma Violet', cost: 450, hex: '#A855F7' },
];

export const MAX_UPGRADE_LEVEL = 8;

export function getUpgradeCost(currentLevel: number): number {
  if (currentLevel >= MAX_UPGRADE_LEVEL) return 0;
  // Smooth escalating cost: Lv1->2 = 180, up to Lv7->8 = 1650
  return Math.round(180 * Math.pow(1.45, currentLevel - 1) / 10) * 10;
}

export function getPaintHex(paintId: string): string {
  return PAINT_CATALOG.find((p) => p.id === paintId)?.hex ?? '#E88D14';
}

export function getSparkHex(theme: SparkThemeId): string {
  return SPARK_THEMES.find((s) => s.id === theme)?.hex ?? '#F59E0B';
}

export interface ComputedCarStats {
  maxSpeedMs: number;    // world units/sec (~m/s)
  maxSpeedKmh: number;   // display km/h
  accelRate: number;     // acceleration multiplier
  steerRate: number;     // rad/sec corner response
  gripFactor: number;    // lateral damping
  nitroCapacity: number; // seconds-equivalent
  nitroPower: number;    // boost multiplier
  ratings: {
    speed: number;       // 0..100
    accel: number;       // 0..100
    handling: number;    // 0..100
    nitro: number;       // 0..100
    overall: number;     // 0..100
  };
}

export function computeCarStats(upgrades: CarUpgrades): ComputedCarStats {
  const sp = upgrades.topSpeed;
  const ac = upgrades.acceleration;
  const hd = upgrades.handling;
  const nt = upgrades.nitro;

  const maxSpeedMs = 74 + (sp - 1) * 3.8; // 74 -> 100.6 m/s (266 -> 362 km/h)
  const accelRate = 28 + (ac - 1) * 2.9;
  const steerRate = 1.62 + (hd - 1) * 0.08;
  const gripFactor = 6.2 + (hd - 1) * 0.72;
  const nitroCapacity = 100 + (nt - 1) * 12;
  const nitroPower = 1.24 + (nt - 1) * 0.032;

  const speedR = Math.round(42 + ((sp - 1) / (MAX_UPGRADE_LEVEL - 1)) * 58);
  const accelR = Math.round(40 + ((ac - 1) / (MAX_UPGRADE_LEVEL - 1)) * 60);
  const handR = Math.round(44 + ((hd - 1) / (MAX_UPGRADE_LEVEL - 1)) * 56);
  const nitroR = Math.round(38 + ((nt - 1) / (MAX_UPGRADE_LEVEL - 1)) * 62);
  const overall = Math.round((speedR + accelR + handR + nitroR) / 4);

  return {
    maxSpeedMs,
    maxSpeedKmh: Math.round(maxSpeedMs * 3.6),
    accelRate,
    steerRate,
    gripFactor,
    nitroCapacity,
    nitroPower,
    ratings: {
      speed: speedR,
      accel: accelR,
      handling: handR,
      nitro: nitroR,
      overall,
    },
  };
}

export function createDefaultCustomization(): CarCustomization {
  return {
    teamId: 'solstice',
    paintId: 'solstice_amber',
    finish: 'gloss',
    decalId: 'twin_stripes',
    decalColor: '#141820',
    carNumber: 7,
    wingId: 'stock',
    rimId: 'five_spoke',
    rimColor: '#262E3A',
    caliperColor: '#F59E0B',
    sparkTheme: 'amber',
  };
}

export function createDefaultProfile(): PlayerProfile {
  const randomSuffix = Math.floor(100 + Math.random() * 899);
  const playerId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `p_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

  return {
    playerId,
    displayName: `Driver ${randomSuffix}`,
    credits: 950,
    highestLevel: 1,
    totalRaces: 0,
    totalWins: 0,
    trophies: 0,
    customization: createDefaultCustomization(),
    upgrades: {
      topSpeed: 1,
      acceleration: 1,
      handling: 1,
      nitro: 1,
    },
    ownedPaints: ['solstice_amber', 'arctic_white'],
    ownedFinishes: ['gloss'],
    ownedDecals: ['clean', 'twin_stripes'],
    ownedWings: ['stock'],
    ownedRims: ['five_spoke'],
    ownedSparkThemes: ['amber'],
  };
}
