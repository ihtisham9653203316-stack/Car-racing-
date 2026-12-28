import { getUtcDateKey, hashString, mulberry32 } from './catalog';
import type { BiomeDef, TrackConfig, TrackSample, Vec3 } from './types';

export const BIOMES: BiomeDef[] = [
  {
    id: 'golden_gp',
    name: 'Golden Evening Circuit',
    skyTop: '#1B2A4A',
    skyMid: '#7A545E',
    skyHorizon: '#F2A359',
    sunColor: '#FFE0A3',
    sunElevation: 0.19,
    sunAzimuth: 2.25,
    fogColor: '#D69A6B',
    fogDensity: 0.00105,
    groundColor: '#3C4D34',
    groundAccent: '#4B5B3E',
    treePrimary: '#2B4429',
    treeSecondary: '#3E5B32',
    kerbA: '#D92626',
    kerbB: '#F3F4F6',
    standColor: '#252B36',
  },
  {
    id: 'coastal_sunset',
    name: 'Coastal Sunset',
    skyTop: '#1A3154',
    skyMid: '#8C5B65',
    skyHorizon: '#F59E6C',
    sunColor: '#FFD699',
    sunElevation: 0.16,
    sunAzimuth: 1.55,
    fogColor: '#CA8E74',
    fogDensity: 0.0011,
    groundColor: '#4B5A3E',
    groundAccent: '#5C6B49',
    treePrimary: '#264331',
    treeSecondary: '#3E6142',
    kerbA: '#DC2626',
    kerbB: '#FFFFFF',
    standColor: '#28303D',
  },
  {
    id: 'red_canyon',
    name: 'Red Canyon Dusk',
    skyTop: '#24223B',
    skyMid: '#8F4D42',
    skyHorizon: '#F09D51',
    sunColor: '#FFD599',
    sunElevation: 0.22,
    sunAzimuth: 2.65,
    fogColor: '#C47D55',
    fogDensity: 0.0010,
    groundColor: '#8A5236',
    groundAccent: '#A26444',
    treePrimary: '#4B5A31',
    treeSecondary: '#656D3B',
    kerbA: '#D97706',
    kerbB: '#F8FAFC',
    standColor: '#332928',
  },
  {
    id: 'alpine_dawn',
    name: 'Alpine Amber Dawn',
    skyTop: '#1F334D',
    skyMid: '#6E6278',
    skyHorizon: '#EAB687',
    sunColor: '#FFE8BD',
    sunElevation: 0.24,
    sunAzimuth: 0.9,
    fogColor: '#C2A18D',
    fogDensity: 0.00105,
    groundColor: '#46574B',
    groundAccent: '#63716A',
    treePrimary: '#1E3A30',
    treeSecondary: '#2F5243',
    kerbA: '#C82027',
    kerbB: '#F1F5F9',
    standColor: '#232B34',
  },
  {
    id: 'amber_highlands',
    name: 'Amber Highlands',
    skyTop: '#1D2939',
    skyMid: '#6B5546',
    skyHorizon: '#E8A55C',
    sunColor: '#FFDFA3',
    sunElevation: 0.2,
    sunAzimuth: 2.95,
    fogColor: '#C29161',
    fogDensity: 0.0011,
    groundColor: '#565A38',
    groundAccent: '#6B683F',
    treePrimary: '#3A4A27',
    treeSecondary: '#586231',
    kerbA: '#DC2626',
    kerbB: '#FEF3C7',
    standColor: '#282625',
  },
];

const TRACK_PREFIXES = [
  'Solstice',
  'Valkyrie',
  'Kestrel',
  'Nordwind',
  'Aurelia',
  'Kuroda',
  'Horizon',
  'Meridian',
  'Alpenring',
  'Caldera',
  'Verdant',
  'Strata',
];

const TRACK_SUFFIXES = [
  'Grand Prix',
  'Autodromo',
  'Circuit',
  'International',
  'Speedway',
  'Ring',
];

// Catmull-Rom closed loop interpolation
function evalCatmullRom(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    z:
      0.5 *
      (2 * p1.z +
        (-p0.z + p2.z) * t +
        (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
        (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  };
}

// Level 1 signature Grand Prix circuit:
// Long main straight along +Z -> 6 distinct flowing corners -> back to straight
function getSignatureControlPoints(): Vec3[] {
  return [
    // Long start/finish main straight running from z=-180 to z=+180 at x=0
    { x: 0, y: 0, z: -180 },
    { x: 0, y: 0, z: -60 },
    { x: 0, y: 0, z: 60 },
    { x: 0, y: 0, z: 185 },
    // Corner 1: fast right sweep
    { x: 42, y: 0.8, z: 255 },
    { x: 145, y: 2.0, z: 245 },
    // Corner 2: sweeping hairpin back
    { x: 205, y: 3.0, z: 145 },
    { x: 145, y: 2.2, z: 75 },
    // Corner 3: Kestrel Bend left-right flow
    { x: 115, y: 1.5, z: -15 },
    // Corner 4: Nordwind Esses wide right
    { x: 205, y: 1.0, z: -95 },
    { x: 195, y: 0.5, z: -215 },
    // Corner 5: Aurelia Bowl double-apex right
    { x: 108, y: 0, z: -275 },
    // Corner 6: Horizon Launch onto long straight
    { x: 18, y: 0, z: -255 },
  ];
}

// Procedural infinite circuit generator with guaranteed long main straight + 6+ corners
function getProceduralControlPoints(level: number, seed: number): { points: Vec3[]; corners: number } {
  if (level === 1 && seed === 101) {
    return { points: getSignatureControlPoints(), corners: 6 };
  }

  const rng = mulberry32(seed);
  const corners = Math.min(10, 6 + Math.floor((level - 1) / 3));
  const scale = 1 + Math.min(0.45, (level - 1) * 0.035);
  const elevAmp = Math.min(9.5, 1.5 + level * 0.55);

  const pts: Vec3[] = [
    // Guaranteed long straight for start/finish + grandstands
    { x: 0, y: 0, z: -175 * scale },
    { x: 0, y: 0, z: -55 * scale },
    { x: 0, y: 0, z: 60 * scale },
    { x: 0, y: 0, z: 180 * scale },
  ];

  // Sweep around the return loop with non-self-intersecting angular ordering
  const loopPoints = corners + 3;
  for (let i = 0; i < loopPoints; i++) {
    const u = i / (loopPoints - 1);
    const angle = u * Math.PI; // 0 = +Z side -> PI = -Z side on +X half
    const baseR = (175 + 45 * Math.sin(u * Math.PI)) * scale;
    const kink =
      i === 0 || i === loopPoints - 1
        ? 0
        : (rng() - 0.5) * 85 * scale * (0.75 + Math.min(0.4, level * 0.03));
    const r = Math.max(95 * scale, baseR + kink);
    const x = Math.max(28, Math.sin(angle) * r + (rng() - 0.35) * 38 * scale);
    const z = Math.cos(angle) * (245 * scale) + (i === 0 ? 15 * scale : i === loopPoints - 1 ? -15 * scale : 0);
    const y = Math.sin(u * Math.PI * 2 + rng() * 1.4) * elevAmp * Math.sin(u * Math.PI);
    pts.push({ x, y: Math.max(0, y), z });
  }

  return { points: pts, corners };
}

function buildSamplesFromControlPoints(controlPoints: Vec3[], targetCount: number): {
  samples: TrackSample[];
  totalLength: number;
  straightStartIdx: number;
  straightEndIdx: number;
} {
  const n = controlPoints.length;
  const denseCount = n * 48;
  const dense: Vec3[] = [];
  const cumLen: number[] = [0];

  for (let i = 0; i < denseCount; i++) {
    const s = (i / denseCount) * n;
    const idx = Math.floor(s) % n;
    const t = s - Math.floor(s);
    const p0 = controlPoints[(idx - 1 + n) % n];
    const p1 = controlPoints[idx];
    const p2 = controlPoints[(idx + 1) % n];
    const p3 = controlPoints[(idx + 2) % n];
    const pt = evalCatmullRom(p0, p1, p2, p3, t);
    dense.push(pt);
    if (i > 0) {
      const prev = dense[i - 1];
      cumLen.push(cumLen[i - 1] + Math.hypot(pt.x - prev.x, pt.y - prev.y, pt.z - prev.z));
    }
  }

  const last = dense[dense.length - 1];
  const first = dense[0];
  const totalLength = cumLen[cumLen.length - 1] + Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);

  // Resample at uniform arc length
  const samples: TrackSample[] = [];
  let cursor = 0;
  for (let i = 0; i < targetCount; i++) {
    const targetDist = (i / targetCount) * totalLength;
    while (cursor < denseCount - 1 && cumLen[cursor + 1] < targetDist) {
      cursor++;
    }
    const d0 = cumLen[cursor];
    const d1 = cursor + 1 < denseCount ? cumLen[cursor + 1] : totalLength;
    const p0 = dense[cursor];
    const p1 = dense[(cursor + 1) % denseCount];
    const f = d1 > d0 ? (targetDist - d0) / (d1 - d0) : 0;

    samples.push({
      x: p0.x + (p1.x - p0.x) * f,
      y: p0.y + (p1.y - p0.y) * f,
      z: p0.z + (p1.z - p0.z) * f,
      tx: 0,
      ty: 0,
      tz: 1,
      rx: 1,
      ry: 0,
      rz: 0,
      dist: targetDist,
      curvature: 0,
      racingOffset: 0,
      targetSpeedFactor: 1,
      hasKerbLeft: false,
      hasKerbRight: false,
      isStraight: false,
    });
  }

  // Compute tangents & right vectors
  const stepDist = totalLength / targetCount;
  for (let i = 0; i < targetCount; i++) {
    const prev = samples[(i - 1 + targetCount) % targetCount];
    const next = samples[(i + 1) % targetCount];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;
    const rxLen = Math.hypot(tz, tx) || 1;
    // Right vector in XZ plane (tangent x up): (-tz, 0, tx)
    const rx = -tz / rxLen;
    const rz = tx / rxLen;
    samples[i].tx = tx;
    samples[i].ty = ty;
    samples[i].tz = tz;
    samples[i].rx = rx;
    samples[i].ry = 0;
    samples[i].rz = rz;
  }

  // Compute signed curvature (yaw change per meter)
  const rawCurv: number[] = new Array(targetCount).fill(0);
  for (let i = 0; i < targetCount; i++) {
    const a = samples[(i - 4 + targetCount) % targetCount];
    const b = samples[(i + 4) % targetCount];
    const yawA = Math.atan2(a.tx, a.tz);
    const yawB = Math.atan2(b.tx, b.tz);
    let dyaw = yawB - yawA;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    rawCurv[i] = dyaw / (8 * stepDist);
  }

  // Smooth curvature & derive kerb flags, racing line offset, and target corner speeds
  for (let i = 0; i < targetCount; i++) {
    let sum = 0;
    for (let k = -3; k <= 3; k++) {
      sum += rawCurv[(i + k + targetCount) % targetCount];
    }
    const c = sum / 7;
    samples[i].curvature = c;
    const absC = Math.abs(c);
    samples[i].isStraight = absC < 0.0028 && Math.abs(samples[i].x) < 12;

    // Kerbs on apex inside + subtle exit outside
    if (c > 0.0068) {
      samples[i].hasKerbLeft = true;
    } else if (c < -0.0068) {
      samples[i].hasKerbRight = true;
    }
    // Exit kerbs on sharper turns
    const prevC = rawCurv[(i - 10 + targetCount) % targetCount];
    if (prevC > 0.011 && absC < 0.012) samples[i].hasKerbRight = true;
    if (prevC < -0.011 && absC < 0.012) samples[i].hasKerbLeft = true;

    // Optimal racing line: hug apex inside proportional to signed curvature
    // Note: positive curvature turns left (-right vector) when yaw increases CCW
    samples[i].racingOffset = Math.max(-0.68, Math.min(0.68, -c * 42));
  }

  // Smooth racing line laterally for natural corner entry/apex/exit sweeps
  const smoothedOffsets = samples.map((_, i) => {
    let acc = 0;
    for (let k = -7; k <= 7; k++) {
      acc += samples[(i + k + targetCount) % targetCount].racingOffset;
    }
    return acc / 15;
  });
  for (let i = 0; i < targetCount; i++) {
    samples[i].racingOffset = smoothedOffsets[i];
  }

  // Lookahead braking target speed factor for AI (0.42..1.0)
  for (let i = 0; i < targetCount; i++) {
    let maxAheadCurv = 0;
    for (let k = 0; k <= 24; k++) {
      const c = Math.abs(samples[(i + k) % targetCount].curvature);
      const decay = 1 - k * 0.018;
      if (c * decay > maxAheadCurv) maxAheadCurv = c * decay;
    }
    const speedFactor = Math.max(0.38, Math.min(1.0, 1.0 - maxAheadCurv * 29));
    samples[i].targetSpeedFactor = speedFactor;
  }

  // Find contiguous main straight indices (around x=0, starting at index 0)
  let straightStartIdx = 0;
  let straightEndIdx = Math.floor(targetCount * 0.2);
  for (let i = 0; i < Math.floor(targetCount * 0.35); i++) {
    if (Math.abs(samples[i].curvature) > 0.0055) {
      straightEndIdx = Math.max(20, i - 3);
      break;
    }
  }

  return { samples, totalLength, straightStartIdx, straightEndIdx };
}

export function generateTrack(
  level: number,
  mode: 'career' | 'daily' | 'multiplayer' = 'career',
  dailyDate?: string,
): TrackConfig {
  const safeLevel = Math.max(1, Math.floor(level));
  const dateKey = mode === 'daily' ? (dailyDate || getUtcDateKey()) : undefined;
  const seed =
    mode === 'daily'
      ? hashString(`APEX_DAILY_${dateKey}`)
      : safeLevel === 1
      ? 101
      : hashString(`APEX_LEVEL_${safeLevel}`);

  const biome =
    mode === 'career' && safeLevel === 1
      ? BIOMES[0]
      : BIOMES[(mode === 'daily' ? seed : safeLevel - 1) % BIOMES.length];

  const { points, corners } =
    mode === 'daily'
      ? getProceduralControlPoints(Math.max(2, (seed % 7) + 2), seed)
      : getProceduralControlPoints(safeLevel, seed);

  const sampleCount = 420;
  const { samples, totalLength, straightStartIdx, straightEndIdx } = buildSamplesFromControlPoints(
    points,
    sampleCount,
  );

  const laps = mode === 'daily' ? 3 : safeLevel <= 2 ? 3 : Math.min(5, 3 + Math.floor((safeLevel - 1) / 5));
  const roadWidth = Math.max(14.5, 19.5 - Math.min(3.8, (safeLevel - 1) * 0.18));

  const nameRng = mulberry32(seed + 77);
  const name =
    mode === 'daily'
      ? `Daily GP · ${dateKey}`
      : safeLevel === 1
      ? 'Solstice Grand Prix'
      : `${TRACK_PREFIXES[Math.floor(nameRng() * TRACK_PREFIXES.length)]} ${TRACK_SUFFIXES[Math.floor(nameRng() * TRACK_SUFFIXES.length)]}`;

  const subtitle =
    mode === 'daily'
      ? `${biome.name} · ${corners} Corners`
      : `Level ${safeLevel} · ${biome.name}`;

  return {
    id: mode === 'daily' ? `daily_${dateKey}` : `level_${safeLevel}`,
    name,
    subtitle,
    level: safeLevel,
    mode,
    laps,
    roadWidth,
    totalLength,
    corners,
    biome,
    samples,
    straightStartIdx,
    straightEndIdx,
    dailyDate: dateKey,
  };
}

export function findClosestSample(
  samples: TrackSample[],
  x: number,
  z: number,
  hintIdx?: number,
): { index: number; distSq: number; lateral: number } {
  const n = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIdx !== undefined && hintIdx >= 0 && hintIdx < n) {
    const window = 30;
    for (let k = -window; k <= window; k++) {
      const idx = (hintIdx + k + n) % n;
      const s = samples[idx];
      const dx = x - s.x;
      const dz = z - s.z;
      const d = dx * dx + dz * dz;
      if (d < bestDistSq) {
        bestDistSq = d;
        bestIdx = idx;
      }
    }
  }

  // Fallback full scan if far from hint
  if (bestDistSq > 1600) {
    for (let i = 0; i < n; i++) {
      const s = samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const d = dx * dx + dz * dz;
      if (d < bestDistSq) {
        bestDistSq = d;
        bestIdx = i;
      }
    }
  }

  const s = samples[bestIdx];
  const lateral = (x - s.x) * s.rx + (z - s.z) * s.rz;
  return { index: bestIdx, distSq: bestDistSq, lateral };
}
