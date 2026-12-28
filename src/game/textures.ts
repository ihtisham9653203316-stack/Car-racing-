import * as THREE from 'three';
import { SPONSOR_BOARDS } from '../shared/catalog';
import type { CarCustomization } from '../shared/types';

function configureTexture(tex: THREE.CanvasTexture, anisotropy: number, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

// 1. High-detail Asphalt with aggregate grain, rubber racing-line marks, and skid scuffs
export function createAsphaltTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base slate asphalt
  ctx.fillStyle = '#2B2E33';
  ctx.fillRect(0, 0, w, h);

  // Fine stone aggregate speckle
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const shade = 28 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
    ctx.fillRect(x, y, Math.random() * 2 + 1, Math.random() * 2 + 1);
  }

  // Dual darkened rubber racing-line grooves
  const grooveLeft = ctx.createLinearGradient(w * 0.22, 0, w * 0.42, 0);
  grooveLeft.addColorStop(0, 'rgba(10,12,14,0)');
  grooveLeft.addColorStop(0.5, 'rgba(10,12,14,0.42)');
  grooveLeft.addColorStop(1, 'rgba(10,12,14,0)');
  ctx.fillStyle = grooveLeft;
  ctx.fillRect(w * 0.2, 0, w * 0.25, h);

  const grooveRight = ctx.createLinearGradient(w * 0.58, 0, w * 0.78, 0);
  grooveRight.addColorStop(0, 'rgba(10,12,14,0)');
  grooveRight.addColorStop(0.5, 'rgba(10,12,14,0.42)');
  grooveRight.addColorStop(1, 'rgba(10,12,14,0)');
  ctx.fillStyle = grooveRight;
  ctx.fillRect(w * 0.55, 0, w * 0.25, h);

  // Subtle tyre rubber marbles & faint longitudinal skid marks
  for (let i = 0; i < 24; i++) {
    const x = (0.24 + Math.random() * 0.52) * w;
    ctx.fillStyle = 'rgba(12, 14, 18, 0.28)';
    ctx.fillRect(x, Math.random() * h, 2 + Math.random() * 3, 25 + Math.random() * 90);
  }

  // Crisp track edge white lines
  ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
  ctx.fillRect(w * 0.035, 0, 7, h);
  ctx.fillRect(w * 0.965 - 7, 0, 7, h);

  // Subtle center dashed seam marker
  ctx.fillStyle = 'rgba(226, 232, 240, 0.12)';
  for (let y = 0; y < h; y += 64) {
    ctx.fillRect(w * 0.5 - 2, y, 4, 28);
  }

  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 1, 1);
}

// 2. Start/Finish checkered grid line strip texture
export function createStartLineTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const cols = 16;
  const rows = 4;
  const cw = w / cols;
  const ch = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#F4F4F5' : '#18181B';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, anisotropy);
  return tex;
}

// 3. Red & White apex kerb texture with rubber scuffs
export function createKerbTexture(colorA: string, colorB: string, anisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = colorB;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = colorA;
  ctx.fillRect(0, 0, w, h * 0.5);

  // Subtle ribbed bevel edges
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 0, 8, h);
  ctx.fillRect(w - 8, 0, 8, h);

  // Scuff marks from race tyres clipping the apex
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = 'rgba(15,15,18,0.16)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 4 + Math.random() * 8, 12 + Math.random() * 30);
  }

  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 1, 1);
}

// 4. Procedural ground terrain texture (mowed grass or canyon dirt striations)
export function createGroundTexture(baseColor: string, accentColor: string, anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = accentColor;
  ctx.globalAlpha = 0.35;
  for (let y = 0; y < size; y += 32) {
    ctx.fillRect(0, y, size, 16);
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 2500; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }

  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 42, 42);
}

// 5. Invented sponsor board textures
export function createSponsorTexture(index: number, anisotropy: number): THREE.CanvasTexture {
  const s = SPONSOR_BOARDS[index % SPONSOR_BOARDS.length];
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = s.bg;
  ctx.fillRect(0, 0, w, h);

  // Diagonal sport accent slash
  ctx.fillStyle = s.accent;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(58, 0);
  ctx.lineTo(28, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(w - 28, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h);
  ctx.lineTo(w - 58, h);
  ctx.closePath();
  ctx.fill();

  // Outer border trim
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  // Wordmark
  ctx.fillStyle = s.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 50px Oxanium, sans-serif';
  ctx.fillText(s.name, w * 0.5, h * 0.44);

  ctx.fillStyle = s.accent;
  ctx.font = '700 18px Oxanium, sans-serif';
  ctx.fillText(s.tagline, w * 0.5, h * 0.78);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, anisotropy);
  return tex;
}

// 6. Start gantry header banner
export function createGantryTexture(title: string, subtitle: string, anisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0F141E';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(0, 0, w, 12);
  ctx.fillRect(0, h - 12, w, 12);

  // Checkered flank
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#F8FAFC' : '#1E293B';
      ctx.fillRect(20 + c * 18, 42 + r * 18, 18, 18);
      ctx.fillRect(w - 92 + c * 18, 42 + r * 18, 18, 18);
    }
  }

  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 58px Oxanium, sans-serif';
  ctx.fillText(title.toUpperCase(), w / 2, h * 0.44);

  ctx.fillStyle = '#F59E0B';
  ctx.font = '700 24px Oxanium, sans-serif';
  ctx.fillText(subtitle.toUpperCase(), w / 2, h * 0.76);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, anisotropy);
  return tex;
}

// 7. Dynamic Car Paint + Decal Livery CanvasTexture mapped onto the lofted body
// UV convention on lofted body:
// u = 0..1 around perimeter (0.0 bottom-center, 0.25 right side, 0.5 top-center, 0.75 left side, 1.0 bottom-center)
// v = 0..1 rear -> nose tip
export function createCarLiveryTexture(
  paintHex: string,
  customization: Pick<CarCustomization, 'decalId' | 'decalColor' | 'carNumber'>,
  sponsorName: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const w = 1024;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base car paint
  ctx.fillStyle = paintHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle dark carbon underfloor & lower skirt bands (u near 0 and 1)
  ctx.fillStyle = '#14171D';
  ctx.fillRect(0, 0, w * 0.08, h);
  ctx.fillRect(w * 0.92, 0, w * 0.08, h);

  // Delicate panel seam shading
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 3;
  for (const vy of [0.24, 0.5, 0.78]) {
    ctx.beginPath();
    ctx.moveTo(0, h * vy);
    ctx.lineTo(w, h * vy);
    ctx.stroke();
  }

  const dc = customization.decalColor || '#141820';

  switch (customization.decalId) {
    case 'twin_stripes': {
      // Twin crisp racing stripes centered on top spine (u=0.5)
      ctx.fillStyle = dc;
      ctx.fillRect(w * 0.455, 0, w * 0.032, h);
      ctx.fillRect(w * 0.513, 0, w * 0.032, h);
      // Sidepod accent pinstripes
      ctx.fillRect(w * 0.14, h * 0.15, w * 0.025, h * 0.7);
      ctx.fillRect(w * 0.835, h * 0.15, w * 0.025, h * 0.7);
      break;
    }
    case 'offset_band': {
      ctx.fillStyle = dc;
      ctx.fillRect(w * 0.41, 0, w * 0.075, h);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(w * 0.495, 0, w * 0.015, h);
      // Swept rear sidepod trim
      ctx.fillStyle = dc;
      ctx.fillRect(0, h * 0.08, w, h * 0.12);
      break;
    }
    case 'apex_chevron': {
      ctx.fillStyle = dc;
      for (const vy of [0.35, 0.55, 0.74]) {
        ctx.beginPath();
        ctx.moveTo(w * 0.5, h * (vy + 0.11));
        ctx.lineTo(w * 0.18, h * (vy - 0.06));
        ctx.lineTo(w * 0.18, h * (vy + 0.01));
        ctx.lineTo(w * 0.5, h * (vy + 0.18));
        ctx.lineTo(w * 0.82, h * (vy + 0.01));
        ctx.lineTo(w * 0.82, h * (vy - 0.06));
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'sidepod_arrow': {
      ctx.fillStyle = dc;
      // Right arrow
      ctx.beginPath();
      ctx.moveTo(w * 0.1, h * 0.16);
      ctx.lineTo(w * 0.36, h * 0.16);
      ctx.lineTo(w * 0.25, h * 0.86);
      ctx.lineTo(w * 0.12, h * 0.55);
      ctx.closePath();
      ctx.fill();
      // Left arrow
      ctx.beginPath();
      ctx.moveTo(w * 0.9, h * 0.16);
      ctx.lineTo(w * 0.64, h * 0.16);
      ctx.lineTo(w * 0.75, h * 0.86);
      ctx.lineTo(w * 0.88, h * 0.55);
      ctx.closePath();
      ctx.fill();
      // Spine stripe
      ctx.fillRect(w * 0.48, h * 0.04, w * 0.04, h * 0.92);
      break;
    }
    case 'heritage_split': {
      ctx.fillStyle = dc;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w, h * 0.42);
      ctx.lineTo(w * 0.5, h * 0.62);
      ctx.lineTo(0, h * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.42);
      ctx.lineTo(w * 0.5, h * 0.62);
      ctx.lineTo(w, h * 0.42);
      ctx.lineTo(w, h * 0.445);
      ctx.lineTo(w * 0.5, h * 0.645);
      ctx.lineTo(0, h * 0.445);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'flame_burst': {
      const grad = ctx.createLinearGradient(0, h, 0, h * 0.25);
      grad.addColorStop(0, dc);
      grad.addColorStop(0.6, '#F97316');
      grad.addColorStop(1, 'rgba(255,220,100,0)');
      ctx.fillStyle = grad;
      for (let i = 0; i < 9; i++) {
        const cx = w * (0.14 + i * 0.09);
        ctx.beginPath();
        ctx.moveTo(cx - 48, h);
        ctx.quadraticCurveTo(cx + (i % 2 === 0 ? 35 : -35), h * 0.58, cx, h * (0.28 + (i % 3) * 0.08));
        ctx.quadraticCurveTo(cx + (i % 2 === 0 ? -15 : 15), h * 0.65, cx + 48, h);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'gt_number': {
      // Classic contrast nose & rear band
      ctx.fillStyle = dc;
      ctx.fillRect(0, 0, w, h * 0.16);
      ctx.fillRect(w * 0.46, h * 0.16, w * 0.08, h * 0.84);
      // White side roundels
      for (const cx of [w * 0.23, w * 0.77]) {
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.ellipse(cx, h * 0.44, 92, 110, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 10;
        ctx.stroke();
      }
      break;
    }
    default: {
      // Subtle nose trim on clean factory
      ctx.fillStyle = dc;
      ctx.fillRect(w * 0.47, h * 0.88, w * 0.06, h * 0.12);
      ctx.fillRect(w * 0.11, h * 0.12, w * 0.02, h * 0.76);
      ctx.fillRect(w * 0.87, h * 0.12, w * 0.02, h * 0.76);
      break;
    }
  }

  // Painted race number on nose cone (u=0.5, v=0.80)
  const numStr = String(Math.max(1, Math.min(99, customization.carNumber))).padStart(2, '0');
  ctx.save();
  ctx.translate(w * 0.5, h * 0.81);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.roundRect(-56, -42, 112, 84, 18);
  ctx.fill();
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 54px Oxanium, sans-serif';
  ctx.fillText(numStr, 0, 3);
  ctx.restore();

  // Sponsor wordmark on both sidepods (u=0.23 and u=0.77)
  ctx.save();
  ctx.translate(w * 0.23, h * 0.45);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = customization.decalId === 'gt_number' ? '#111827' : 'rgba(255,255,255,0.9)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = customization.decalId === 'gt_number' ? '800 72px Oxanium, sans-serif' : '800 34px Oxanium, sans-serif';
  ctx.fillText(customization.decalId === 'gt_number' ? numStr : sponsorName, 0, 0);
  ctx.restore();

  ctx.save();
  ctx.translate(w * 0.77, h * 0.45);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = customization.decalId === 'gt_number' ? '#111827' : 'rgba(255,255,255,0.9)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = customization.decalId === 'gt_number' ? '800 72px Oxanium, sans-serif' : '800 34px Oxanium, sans-serif';
  ctx.fillText(customization.decalId === 'gt_number' ? numStr : sponsorName, 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

// 8. Soft radial puff texture for tyre smoke & spark sprites
export function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.72)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
