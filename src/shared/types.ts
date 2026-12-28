export type PaintFinish = 'gloss' | 'metallic' | 'matte' | 'pearl';

export type DecalId =
  | 'clean'
  | 'twin_stripes'
  | 'offset_band'
  | 'apex_chevron'
  | 'sidepod_arrow'
  | 'heritage_split'
  | 'flame_burst'
  | 'gt_number';

export type WingId = 'stock' | 'low_drag' | 'high_df' | 'aero_pro';

export type RimId = 'five_spoke' | 'aero_disc' | 'turbine' | 'gold_forge' | 'matte_star';

export type SparkThemeId = 'amber' | 'ice' | 'emerald' | 'crimson' | 'violet';

export interface CarCustomization {
  teamId: string;
  paintId: string;
  finish: PaintFinish;
  decalId: DecalId;
  decalColor: string;
  carNumber: number;
  wingId: WingId;
  rimId: RimId;
  rimColor: string;
  caliperColor: string;
  sparkTheme: SparkThemeId;
}

export interface CarUpgrades {
  topSpeed: number;     // 1..8
  acceleration: number; // 1..8
  handling: number;     // 1..8
  nitro: number;        // 1..8
}

export interface PlayerProfile {
  playerId: string;
  displayName: string;
  credits: number;
  highestLevel: number;
  totalRaces: number;
  totalWins: number;
  trophies: number;
  customization: CarCustomization;
  upgrades: CarUpgrades;
  ownedPaints: string[];
  ownedFinishes: PaintFinish[];
  ownedDecals: DecalId[];
  ownedWings: WingId[];
  ownedRims: RimId[];
  ownedSparkThemes: SparkThemeId[];
}

export interface TeamDef {
  id: string;
  name: string;
  code: string;
  primary: string;
  secondary: string;
  accent: string;
  rimColor: string;
  caliperColor: string;
  sponsor: string;
  number: number;
}

export interface BiomeDef {
  id: string;
  name: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sunColor: string;
  sunElevation: number;
  sunAzimuth: number;
  fogColor: string;
  fogDensity: number;
  groundColor: string;
  groundAccent: string;
  treePrimary: string;
  treeSecondary: string;
  kerbA: string;
  kerbB: string;
  standColor: string;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackSample {
  x: number;
  y: number;
  z: number;
  tx: number; // unit tangent x
  ty: number;
  tz: number;
  rx: number; // unit right x
  ry: number;
  rz: number;
  dist: number;
  curvature: number;      // signed yaw curvature
  racingOffset: number;   // -1..1 lateral racing line target
  targetSpeedFactor: number; // 0.35..1.0 corner braking speed factor
  hasKerbLeft: boolean;
  hasKerbRight: boolean;
  isStraight: boolean;
}

export interface TrackConfig {
  id: string;
  name: string;
  subtitle: string;
  level: number;
  mode: 'career' | 'daily' | 'multiplayer';
  laps: number;
  roadWidth: number;
  totalLength: number;
  corners: number;
  biome: BiomeDef;
  samples: TrackSample[];
  straightStartIdx: number;
  straightEndIdx: number;
  dailyDate?: string;
}

export interface LeaderboardEntry {
  id: string;
  playerId: string;
  displayName: string;
  teamCode: string;
  paintColor: string;
  mode: 'career' | 'daily' | 'multiplayer';
  level: number;
  trackName: string;
  totalTimeMs: number;
  bestLapMs: number;
  position: number;
  dailyDate?: string;
  createdAt: number;
}

export interface DailyTournamentInfo {
  date: string;
  trackName: string;
  biomeName: string;
  laps: number;
  corners: number;
  resetsAt: number;
  prizePool: {
    first: number;
    second: number;
    third: number;
    participation: number;
  };
  entries: LeaderboardEntry[];
}

export interface RaceRewardBreakdown {
  positionBonus: number;
  levelBonus: number;
  driftBonus: number;
  cleanLapBonus: number;
  dailyBonus: number;
  total: number;
}

export interface RaceResultSummary {
  mode: 'career' | 'daily' | 'multiplayer';
  level: number;
  trackName: string;
  position: number;
  totalCars: number;
  totalTimeMs: number;
  bestLapMs: number;
  lapTimesMs: number[];
  driftScore: number;
  offTrackCount: number;
  rewards: RaceRewardBreakdown;
  newHighestLevel: boolean;
  standings: {
    id: string;
    name: string;
    teamCode: string;
    color: string;
    isPlayer: boolean;
    isRemote?: boolean;
    position: number;
    finishTimeMs: number | null;
    gapMs: number;
  }[];
}

export interface NetworkPlayerState {
  playerId: string;
  displayName: string;
  roomId: string;
  teamId: string;
  customization: CarCustomization;
  upgrades: CarUpgrades;
  ready: boolean;
  isHost: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  steer: number;
  lap: number;
  progress: number; // 0..totalLaps
  finished: boolean;
  finishTimeMs: number | null;
}

export interface MultiplayerRoomSummary {
  id: string;
  name: string;
  hostName: string;
  level: number;
  laps: number;
  status: 'lobby' | 'racing' | 'finished';
  playerCount: number;
  maxPlayers: number;
}

export interface MultiplayerRoomState extends MultiplayerRoomSummary {
  players: NetworkPlayerState[];
  countdownStartAt: number | null;
}

export interface HudSnapshot {
  position: number;
  totalCars: number;
  lap: number;
  totalLaps: number;
  speedKmh: number;
  gear: number;
  rpmRatio: number;
  nitro: number;
  elapsedMs: number;
  currentLapMs: number;
  bestLapMs: number | null;
  wrongWay: boolean;
  drifting: boolean;
  boosting: boolean;
  countdown: number; // 3,2,1,0 (GO), -1 (racing)
  fps: number;
  qualityMode: 'high' | 'performance';
  autoScaled: boolean;
  cameraName: string;
  playerNormX: number;
  playerNormZ: number;
  playerYaw: number;
  offTrack: boolean;
  cars: {
    id: string;
    x: number;
    z: number;
    color: string;
    isPlayer: boolean;
    isRemote: boolean;
  }[];
}
