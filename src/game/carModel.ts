import * as THREE from 'three';
import { getPaintHex, getSparkHex, TEAMS } from '../shared/catalog';
import type { CarCustomization, RimId, WingId } from '../shared/types';
import { createCarLiveryTexture } from './textures';

export interface OpenWheelCarHandle {
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  bodyMaterial: THREE.MeshPhysicalMaterial;
  frontWheelPivots: THREE.Group[];
  wheels: THREE.Group[];
  exhaustFlame: THREE.Mesh;
  brakeLightMat: THREE.MeshStandardMaterial;
  sparkHex: string;
  dispose: () => void;
}

interface LoftStation {
  z: number;
  halfW: number;
  bottomY: number;
  topY: number;
  shoulderW: number; // relative 0..1 width at upper shoulder
  sidepodBulge: number; // extra lateral bulge around mid-height
  ridgeH: number;    // dorsal fin/engine spine sharpness
}

// Smooth cross-sectional lofted BufferGeometry for an open-wheel formula car fuselage
// Forward direction is +Z, rear is -Z, up is +Y
function createLoftedBodyGeometry(): THREE.BufferGeometry {
  const stations: LoftStation[] = [
    // Rear gearbox taper
    { z: -2.28, halfW: 0.14, bottomY: 0.20, topY: 0.42, shoulderW: 0.65, sidepodBulge: 0.0, ridgeH: 0.02 },
    { z: -1.90, halfW: 0.24, bottomY: 0.18, topY: 0.56, shoulderW: 0.72, sidepodBulge: 0.06, ridgeH: 0.14 },
    // Tall sculpted engine cover & shark fin
    { z: -1.40, halfW: 0.34, bottomY: 0.14, topY: 0.84, shoulderW: 0.56, sidepodBulge: 0.24, ridgeH: 0.24 },
    { z: -0.92, halfW: 0.42, bottomY: 0.12, topY: 0.92, shoulderW: 0.52, sidepodBulge: 0.38, ridgeH: 0.18 },
    // Wide sculpted sidepods + airbox roll hoop
    { z: -0.42, halfW: 0.58, bottomY: 0.11, topY: 0.94, shoulderW: 0.50, sidepodBulge: 0.34, ridgeH: 0.10 },
    { z: 0.05,  halfW: 0.64, bottomY: 0.11, topY: 0.74, shoulderW: 0.62, sidepodBulge: 0.28, ridgeH: 0.02 },
    // Cockpit waist & sidepod inlets
    { z: 0.48,  halfW: 0.56, bottomY: 0.12, topY: 0.62, shoulderW: 0.76, sidepodBulge: 0.14, ridgeH: 0.0 },
    // Front bulkhead
    { z: 0.92,  halfW: 0.36, bottomY: 0.16, topY: 0.56, shoulderW: 0.78, sidepodBulge: 0.03, ridgeH: 0.0 },
    // Swept sleek nose cone
    { z: 1.38,  halfW: 0.28, bottomY: 0.19, topY: 0.48, shoulderW: 0.76, sidepodBulge: 0.0, ridgeH: 0.0 },
    { z: 1.82,  halfW: 0.21, bottomY: 0.18, topY: 0.39, shoulderW: 0.72, sidepodBulge: 0.0, ridgeH: 0.0 },
    { z: 2.22,  halfW: 0.13, bottomY: 0.17, topY: 0.30, shoulderW: 0.64, sidepodBulge: 0.0, ridgeH: 0.0 },
    // Nose tip rounded cap
    { z: 2.42,  halfW: 0.05, bottomY: 0.18, topY: 0.24, shoulderW: 0.55, sidepodBulge: 0.0, ridgeH: 0.0 },
  ];

  // Subdivide stations linearly for super-smooth longitudinal curves
  const refined: LoftStation[] = [];
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];
    const steps = 3;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const smooth = t * t * (3 - 2 * t);
      refined.push({
        z: a.z + (b.z - a.z) * t,
        halfW: a.halfW + (b.halfW - a.halfW) * smooth,
        bottomY: a.bottomY + (b.bottomY - a.bottomY) * smooth,
        topY: a.topY + (b.topY - a.topY) * smooth,
        shoulderW: a.shoulderW + (b.shoulderW - a.shoulderW) * smooth,
        sidepodBulge: a.sidepodBulge + (b.sidepodBulge - a.sidepodBulge) * smooth,
        ridgeH: a.ridgeH + (b.ridgeH - a.ridgeH) * smooth,
      });
    }
  }
  refined.push(stations[stations.length - 1]);

  const ringPts = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < refined.length; i++) {
    const st = refined[i];
    const v = i / (refined.length - 1);
    const height = st.topY - st.bottomY;

    for (let j = 0; j <= ringPts; j++) {
      const u = j / ringPts;
      // theta=0 bottom center, PI/2 right (+X), PI top center, 3PI/2 left (-X)
      const theta = u * Math.PI * 2;
      const s = Math.sin(theta);
      const c = Math.cos(theta);

      // Flat aerodynamic floor on lower half, sculpted curved shoulder & spine on upper half
      let x = 0;
      let y = 0;

      if (c >= 0) {
        // Bottom half (c=1 at center floor, c=0 at mid-side)
        const floorFactor = Math.pow(Math.abs(s), 0.45);
        x = Math.sign(s) * (st.halfW + st.sidepodBulge * 0.65) * floorFactor;
        y = st.bottomY + (1 - c) * height * 0.24;
      } else {
        // Upper half (c=-1 at top spine)
        const hNorm = -c; // 0..1 from mid-side to top spine
        const sideEnv = Math.sin((1 - hNorm) * Math.PI * 0.5);
        const bulge = Math.sin(hNorm * Math.PI) * st.sidepodBulge;
        const wFactor = THREE.MathUtils.lerp(1.0, st.shoulderW, hNorm * 0.6);
        x = Math.sign(s) * (st.halfW * wFactor + bulge) * sideEnv;
        // Raised dorsal engine fin spine near top center
        const spineBoost = Math.pow(hNorm, 6) * st.ridgeH;
        y = st.bottomY + height * (0.24 + 0.76 * Math.pow(hNorm, 0.72)) + spineBoost;
      }

      positions.push(x, y, st.z);
      uvs.push(u, v);
    }
  }

  const stride = ringPts + 1;
  for (let i = 0; i < refined.length - 1; i++) {
    for (let j = 0; j < ringPts; j++) {
      const a = i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(d, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildWheelMesh(
  radius: number,
  width: number,
  rimId: RimId,
  rimColor: string,
  caliperColor: string,
): THREE.Group {
  const wheelGroup = new THREE.Group();

  // Outer rubber slick tyre with slightly beveled shoulders
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#191B1F',
    roughness: 0.86,
    metalness: 0.05,
  });
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24, 1);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheelGroup.add(tire);

  // Subtle Pirelli-style coloured tyre sidewall stripe ring
  const ringMat = new THREE.MeshStandardMaterial({
    color: caliperColor,
    roughness: 0.45,
    metalness: 0.2,
  });
  const stripeGeo = new THREE.TorusGeometry(radius * 0.78, 0.012, 8, 24);
  stripeGeo.rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(stripeGeo, ringMat);
    stripe.position.x = side * (width * 0.5 + 0.002);
    wheelGroup.add(stripe);
  }

  // Rim hub cylinder
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: rimId === 'matte_star' ? 0.52 : 0.22,
    metalness: 0.88,
  });
  const rimR = radius * 0.62;
  const barrelGeo = new THREE.CylinderGeometry(rimR, rimR, width * 0.94, 20);
  barrelGeo.rotateZ(Math.PI / 2);
  wheelGroup.add(new THREE.Mesh(barrelGeo, rimMat));

  // Center locknut
  const nutMat = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.3, metalness: 0.8 });
  const nutGeo = new THREE.CylinderGeometry(0.055, 0.065, width + 0.025, 10);
  nutGeo.rotateZ(Math.PI / 2);
  wheelGroup.add(new THREE.Mesh(nutGeo, nutMat));

  // Spokes customized by rimId
  const spokeCount =
    rimId === 'aero_disc' ? 0 : rimId === 'five_spoke' ? 5 : rimId === 'matte_star' ? 6 : rimId === 'turbine' ? 8 : 10;

  if (spokeCount === 0) {
    // Sculpted aero turbofan disc cover
    const discGeo = new THREE.CylinderGeometry(rimR * 0.96, rimR * 0.96, width + 0.008, 24);
    discGeo.rotateZ(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, rimMat);
    wheelGroup.add(disc);
    const finGeo = new THREE.BoxGeometry(width + 0.016, 0.024, rimR * 1.4);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(finGeo, new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.6 }));
      f.rotation.x = (i / 4) * Math.PI;
      wheelGroup.add(f);
    }
  } else {
    const spokeThick = rimId === 'gold_forge' ? 0.022 : 0.036;
    const spokeGeo = new THREE.BoxGeometry(width + 0.012, rimR * 1.75, spokeThick);
    for (let i = 0; i < spokeCount / 2; i++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.x = (i / (spokeCount / 2)) * Math.PI + (rimId === 'turbine' ? 0.25 : 0);
      wheelGroup.add(spoke);
    }
  }

  return wheelGroup;
}

function buildRearWing(wingId: WingId, carbonMat: THREE.Material, paintMat: THREE.Material): THREE.Group {
  const wg = new THREE.Group();
  const baseW = wingId === 'low_drag' ? 1.56 : wingId === 'aero_pro' ? 1.98 : 1.76;
  const heightY = wingId === 'low_drag' ? 0.88 : wingId === 'high_df' ? 1.02 : wingId === 'aero_pro' ? 1.08 : 0.95;

  // Swan-neck support pylons
  const pylonGeo = new THREE.BoxGeometry(0.04, 0.62, 0.22);
  for (const sx of [-0.14, 0.14]) {
    const p = new THREE.Mesh(pylonGeo, carbonMat);
    p.position.set(sx, heightY - 0.34, -2.06);
    p.rotation.x = -0.22;
    p.castShadow = true;
    wg.add(p);
  }

  // Main plane airfoil
  const mainGeo = new THREE.BoxGeometry(baseW, 0.055, wingId === 'low_drag' ? 0.28 : 0.36);
  const main = new THREE.Mesh(mainGeo, carbonMat);
  main.position.set(0, heightY, -2.14);
  main.rotation.x = wingId === 'low_drag' ? 0.1 : 0.22;
  main.castShadow = true;
  wg.add(main);

  // Upper DRS flap
  const flapGeo = new THREE.BoxGeometry(baseW - 0.04, 0.042, wingId === 'high_df' ? 0.26 : 0.2);
  const flap = new THREE.Mesh(flapGeo, paintMat);
  flap.position.set(0, heightY + 0.13, -2.23);
  flap.rotation.x = wingId === 'low_drag' ? 0.22 : 0.42;
  flap.castShadow = true;
  wg.add(flap);

  // Sculpted endplates
  const epH = wingId === 'aero_pro' ? 0.54 : 0.46;
  const epGeo = new THREE.BoxGeometry(0.036, epH, 0.48);
  for (const sx of [-1, 1]) {
    const ep = new THREE.Mesh(epGeo, paintMat);
    ep.position.set(sx * (baseW * 0.5), heightY - 0.02, -2.18);
    ep.castShadow = true;
    wg.add(ep);
  }

  if (wingId === 'aero_pro') {
    // Upper corner aero winglets
    const wletGeo = new THREE.BoxGeometry(0.18, 0.025, 0.26);
    for (const sx of [-1, 1]) {
      const wl = new THREE.Mesh(wletGeo, carbonMat);
      wl.position.set(sx * (baseW * 0.5 + 0.07), heightY + 0.16, -2.18);
      wl.rotation.z = sx * 0.28;
      wg.add(wl);
    }
  }

  return wg;
}

export function createOpenWheelCar(
  customization: CarCustomization,
  anisotropy: number,
  paintOverrideHex?: string,
  sponsorOverride?: string,
): OpenWheelCarHandle {
  const group = new THREE.Group();
  const team = TEAMS.find((t) => t.id === customization.teamId) || TEAMS[0];
  const paintHex = paintOverrideHex || getPaintHex(customization.paintId);
  const sponsorName = sponsorOverride || team.sponsor;

  const liveryTex = createCarLiveryTexture(paintHex, customization, sponsorName, anisotropy);

  // Glossy / metallic / matte / pearl paint reacting to sky shader environment reflections
  const finishProps =
    customization.finish === 'metallic'
      ? { roughness: 0.16, metalness: 0.78, clearcoat: 0.9, clearcoatRoughness: 0.08 }
      : customization.finish === 'matte'
      ? { roughness: 0.58, metalness: 0.22, clearcoat: 0.12, clearcoatRoughness: 0.5 }
      : customization.finish === 'pearl'
      ? { roughness: 0.12, metalness: 0.45, clearcoat: 1.0, clearcoatRoughness: 0.04 }
      : { roughness: 0.14, metalness: 0.28, clearcoat: 1.0, clearcoatRoughness: 0.05 };

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    map: liveryTex,
    roughness: finishProps.roughness,
    metalness: finishProps.metalness,
    clearcoat: finishProps.clearcoat,
    clearcoatRoughness: finishProps.clearcoatRoughness,
    envMapIntensity: 1.35,
  });

  const paintSolidMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    roughness: finishProps.roughness,
    metalness: finishProps.metalness,
    clearcoat: finishProps.clearcoat,
    clearcoatRoughness: finishProps.clearcoatRoughness,
    envMapIntensity: 1.3,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: '#191D24',
    roughness: 0.48,
    metalness: 0.35,
  });

  // 1. LOFTED CROSS-SECTION CAR BODY
  const bodyGeo = createLoftedBodyGeometry();
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMaterial);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // Flat carbon underfloor plank + bargeboards
  const floorGeo = new THREE.BoxGeometry(1.56, 0.045, 3.0);
  const floor = new THREE.Mesh(floorGeo, carbonMat);
  floor.position.set(0, 0.105, -0.35);
  floor.castShadow = true;
  floor.receiveShadow = true;
  group.add(floor);

  // Cockpit opening + headrest + driver helmet + visor
  const cockpitWell = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.72), carbonMat);
  cockpitWell.position.set(0, 0.62, 0.12);
  group.add(cockpitWell);

  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: customization.decalColor || '#F8FAFC',
    roughness: 0.15,
    metalness: 0.3,
    clearcoat: 1.0,
  });
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 14), helmetMat);
  helmet.position.set(0, 0.77, 0.08);
  helmet.castShadow = true;
  group.add(helmet);

  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 12, 8, 0, Math.PI, 0.35, 0.52),
    new THREE.MeshPhysicalMaterial({ color: '#0F172A', roughness: 0.05, metalness: 0.95, clearcoat: 1.0 }),
  );
  visor.position.set(0, 0.78, 0.11);
  visor.rotation.y = Math.PI / 2;
  group.add(visor);

  // Halo titanium safety hoop
  const haloMat = new THREE.MeshStandardMaterial({ color: '#242933', roughness: 0.32, metalness: 0.8 });
  const haloCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.28, 0.66, -0.18),
    new THREE.Vector3(-0.24, 0.82, 0.26),
    new THREE.Vector3(0, 0.84, 0.52),
    new THREE.Vector3(0.24, 0.82, 0.26),
    new THREE.Vector3(0.28, 0.66, -0.18),
  ]);
  const halo = new THREE.Mesh(new THREE.TubeGeometry(haloCurve, 20, 0.026, 8, false), haloMat);
  halo.castShadow = true;
  group.add(halo);

  const haloPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.26, 8), haloMat);
  haloPillar.position.set(0, 0.72, 0.54);
  haloPillar.rotation.x = 0.28;
  group.add(haloPillar);

  // Rearview aero mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.15, 0.06, 0.1);
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(mirrorGeo, paintSolidMat);
    m.position.set(sx * 0.44, 0.66, 0.54);
    group.add(m);
  }

  // Sidepod air intake mouths
  const intakeGeo = new THREE.BoxGeometry(0.28, 0.22, 0.08);
  const intakeMat = new THREE.MeshStandardMaterial({ color: '#090B0E', roughness: 0.9 });
  for (const sx of [-1, 1]) {
    const intake = new THREE.Mesh(intakeGeo, intakeMat);
    intake.position.set(sx * 0.52, 0.34, 0.42);
    group.add(intake);
  }

  // 2. FRONT WING (Multi-element + curved endplates)
  const frontWingGroup = new THREE.Group();
  const fwSpan = 1.98;
  const fwMain = new THREE.Mesh(new THREE.BoxGeometry(fwSpan, 0.04, 0.42), carbonMat);
  fwMain.position.set(0, 0.125, 2.26);
  fwMain.castShadow = true;
  frontWingGroup.add(fwMain);

  const fwFlap = new THREE.Mesh(new THREE.BoxGeometry(fwSpan - 0.12, 0.034, 0.2), paintSolidMat);
  fwFlap.position.set(0, 0.175, 2.18);
  fwFlap.rotation.x = 0.28;
  frontWingGroup.add(fwFlap);

  const fwEndGeo = new THREE.BoxGeometry(0.032, 0.24, 0.52);
  for (const sx of [-1, 1]) {
    const ep = new THREE.Mesh(fwEndGeo, paintSolidMat);
    ep.position.set(sx * (fwSpan * 0.5), 0.2, 2.24);
    ep.castShadow = true;
    frontWingGroup.add(ep);
  }
  group.add(frontWingGroup);

  // 3. REAR WING (Customizable aero profile)
  group.add(buildRearWing(customization.wingId, carbonMat, paintSolidMat));

  // 4. REAR DIFFUSER + RAIN/BRAKE LED + EXHAUST FLAME
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.32), carbonMat);
  diffuser.position.set(0, 0.15, -2.14);
  group.add(diffuser);

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#EF4444',
    emissive: '#EF4444',
    emissiveIntensity: 0.65,
    roughness: 0.2,
  });
  const brakeLight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.04), brakeLightMat);
  brakeLight.position.set(0, 0.32, -2.31);
  group.add(brakeLight);

  const sparkHex = getSparkHex(customization.sparkTheme);
  const flameGeo = new THREE.ConeGeometry(0.11, 0.95, 10);
  flameGeo.rotateX(-Math.PI / 2);
  const exhaustFlame = new THREE.Mesh(
    flameGeo,
    new THREE.MeshBasicMaterial({
      color: sparkHex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  exhaustFlame.position.set(0, 0.44, -2.55);
  exhaustFlame.visible = false;
  group.add(exhaustFlame);

  // Exhaust tailpipe
  const pipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.25, metalness: 0.9 }),
  );
  pipe.rotation.x = Math.PI / 2;
  pipe.position.set(0, 0.44, -2.26);
  group.add(pipe);

  // 5. SEPARATE OPEN WHEELS + WISHBONE SUSPENSION ARMS
  const frontWheelPivots: THREE.Group[] = [];
  const wheels: THREE.Group[] = [];

  const wheelDefs = [
    { x: -0.96, z: 1.48, r: 0.35, w: 0.34, front: true },
    { x: 0.96, z: 1.48, r: 0.35, w: 0.34, front: true },
    { x: -1.0, z: -1.48, r: 0.38, w: 0.44, front: false },
    { x: 1.0, z: -1.48, r: 0.38, w: 0.44, front: false },
  ];

  for (const wd of wheelDefs) {
    const pivot = new THREE.Group();
    pivot.position.set(wd.x, wd.r, wd.z);
    const wheelMesh = buildWheelMesh(wd.r, wd.w, customization.rimId, customization.rimColor, customization.caliperColor);
    pivot.add(wheelMesh);
    group.add(pivot);
    wheels.push(wheelMesh);
    if (wd.front) frontWheelPivots.push(pivot);

    // Carbon suspension wishbone arms connecting hub to lofted body
    const armLen = Math.abs(wd.x) - 0.28;
    const armGeo = new THREE.BoxGeometry(armLen, 0.032, 0.055);
    for (const dy of [-0.08, 0.09]) {
      const arm = new THREE.Mesh(armGeo, carbonMat);
      arm.position.set(Math.sign(wd.x) * (0.28 + armLen * 0.5), wd.r + dy, wd.z + (wd.front ? -0.06 : 0.08));
      arm.rotation.y = Math.sign(wd.x) * (wd.front ? 0.22 : -0.18);
      group.add(arm);
    }

    // Brake caliper accent block peeking behind inner rim
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.14, 0.11),
      new THREE.MeshStandardMaterial({ color: customization.caliperColor, roughness: 0.3, metalness: 0.5 }),
    );
    caliper.position.set(wd.x - Math.sign(wd.x) * 0.14, wd.r + 0.06, wd.z - 0.1);
    group.add(caliper);
  }

  // Contact shadow disc grounded just above road so car feels planted even when shadows are disabled
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d')!;
  const sg = sctx.createRadialGradient(64, 64, 14, 64, 64, 62);
  sg.addColorStop(0, 'rgba(0,0,0,0.58)');
  sg.addColorStop(0.65, 'rgba(0,0,0,0.28)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 128, 128);
  const contactTex = new THREE.CanvasTexture(shadowCanvas);
  const contactPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 5.1),
    new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false, opacity: 0.85 }),
  );
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.y = 0.03;
  group.add(contactPlane);

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if ((m as THREE.MeshStandardMaterial).map) (m as THREE.MeshStandardMaterial).map?.dispose();
          m.dispose();
        }
      }
    });
  };

  return {
    group,
    bodyMesh,
    bodyMaterial,
    frontWheelPivots,
    wheels,
    exhaustFlame,
    brakeLightMat,
    sparkHex,
    dispose,
  };
}
