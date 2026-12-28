import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { computeCarStats, SPONSOR_BOARDS, TEAMS } from '../shared/catalog';
import { findClosestSample } from '../shared/trackGen';
import type {
  CarCustomization,
  CarUpgrades,
  HudSnapshot,
  NetworkPlayerState,
  RaceResultSummary,
  TrackConfig,
} from '../shared/types';
import { RaceAudio } from './audio';
import { createOpenWheelCar, type OpenWheelCarHandle } from './carModel';
import { createSkyAndGodRays, type SkySystem } from './skyAndEffects';
import {
  createAsphaltTexture,
  createGantryTexture,
  createGroundTexture,
  createKerbTexture,
  createSoftParticleTexture,
  createSponsorTexture,
  createStartLineTexture,
} from './textures';

// Custom Radial / Camera-Velocity Motion Blur Shader that keeps the player's car razor-sharp
const MOTION_BLUR_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uBlurAmount: { value: 0.0 },
    uCenter: { value: new THREE.Vector2(0.5, 0.44) },
    uYawShift: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uBlurAmount;
    uniform vec2 uCenter;
    uniform float uYawShift;
    varying vec2 vUv;

    void main() {
      if (uBlurAmount < 0.002) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      vec2 dir = vUv - uCenter;
      float dist = length(dir);
      // Protect center car zone so the player's open-wheel car stays razor sharp
      float carMask = smoothstep(0.14, 0.46, dist);
      vec2 vel = dir * uBlurAmount * carMask + vec2(uYawShift * carMask, 0.0);

      vec4 col = vec4(0.0);
      const int SAMPLES = 8;
      float total = 0.0;
      for (int i = 0; i < SAMPLES; i++) {
        float t = (float(i) / float(SAMPLES - 1)) - 0.5;
        vec2 suv = clamp(vUv + vel * t, vec2(0.0), vec2(1.0));
        float w = 1.0 - abs(t) * 0.5;
        col += texture2D(tDiffuse, suv) * w;
        total += w;
      }
      gl_FragColor = col / total;
    }
  `,
};

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

interface RacerEntity {
  id: string;
  name: string;
  teamCode: string;
  color: string;
  isPlayer: boolean;
  isRemote: boolean;
  handle: OpenWheelCarHandle;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speed: number;
  steer: number;
  sampleIdx: number;
  lastSampleIdx: number;
  lap: number;
  maxReachedIdx: number;
  progress: number;
  finished: boolean;
  finishTimeMs: number | null;
  lapStartMs: number;
  lapTimesMs: number[];
  // AI fields
  aiSkill: number;
  aiPreferredOffset: number;
  aiOvertakeOffset: number;
  // Remote interpolation
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  targetSpeed: number;
  targetSteer: number;
}

interface ParticlePool {
  points: THREE.Points;
  positions: Float32Array;
  colors: Float32Array;
  velocities: Float32Array;
  life: Float32Array;
  maxLife: Float32Array;
  cursor: number;
  count: number;
}

export interface RacingEngineOptions {
  container: HTMLElement;
  track: TrackConfig;
  playerId: string;
  playerName: string;
  customization: CarCustomization;
  upgrades: CarUpgrades;
  audio: RaceAudio;
  multiplayerPeers?: NetworkPlayerState[];
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onFinish: (summary: RaceResultSummary) => void;
  onNetworkUpdate?: (payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    speed: number;
    steer: number;
    lap: number;
    progress: number;
  }) => void;
}

const _camTargetPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

export class RacingEngine {
  private opts: RacingEngineOptions;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private motionBlurPass: ShaderPass | null = null;
  private sky: SkySystem;
  private sunLight: THREE.DirectionalLight;
  private envMap: THREE.Texture | null = null;

  private track: TrackConfig;
  private racers: RacerEntity[] = [];
  private player!: RacerEntity;
  private fanInstanced: THREE.InstancedMesh | null = null;
  private fanBaseData: { x: number; y: number; z: number; phase: number; rotY: number }[] = [];

  private sparkPool: ParticlePool;
  private smokePool: ParticlePool;

  private isSoftwareGl: boolean;
  private qualityMode: 'high' | 'performance';
  private autoScaled = false;
  private lowFpsTimer = 0;
  private fpsSamples: number[] = [];
  private currentFps = 60;

  private cameraMode = 0; // 0 = Chase, 1 = T-Cam Cockpit, 2 = Low Dramatic
  private camPos = new THREE.Vector3(0, 6, -15);
  private camLook = new THREE.Vector3(0, 1.5, 0);
  private camShake = 0;
  private lastYaw = 0;

  private keys = new Set<string>();
  private touchState = { left: false, right: false, accel: false, brake: false, boost: false, autoAccel: false };

  private running = true;
  private paused = false;
  private disposed = false;
  private frameId = 0;
  private lastFrameTime = 0;
  private elapsed = 0;
  private raceElapsedMs = 0;
  private countdownTimer = 3.2; // counts down 3..2..1..0
  private lastCountdownInt = 4;
  private nitro = 100;
  private driftScore = 0;
  private offTrackCount = 0;
  private wasOffTrack = false;
  private hudEmitAccum = 0;
  private netEmitAccum = 0;
  private finishedEmitted = false;
  private carStats;
  private startLights: THREE.MeshBasicMaterial[] = [];

  private resizeObserver: ResizeObserver;

  constructor(opts: RacingEngineOptions) {
    this.opts = opts;
    this.track = opts.track;
    this.carStats = computeCarStats(opts.upgrades);
    this.nitro = this.carStats.nitroCapacity;
    this.isSoftwareGl = detectSoftwareGl();
    this.qualityMode = this.isSoftwareGl ? 'performance' : 'high';

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.track.biome.fogColor);
    this.scene.fog = new THREE.FogExp2(this.track.biome.fogColor, this.track.biome.fogDensity);

    const w = opts.container.clientWidth || window.innerWidth;
    const h = opts.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.3, 1200);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    opts.container.appendChild(this.renderer.domElement);

    // Handle WebGL context loss safely
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.running = false;
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.running = true;
      this.lastFrameTime = performance.now();
      this.scheduleNextTick();
    });

    // Sky shader + God rays + Dynamic PMREM reflection map so glossy paint reflects golden clouds
    this.sky = createSkyAndGodRays(this.track.biome);
    this.scene.add(this.sky.skyMesh);
    this.scene.add(this.sky.godRaysGroup);
    this.envMap = this.sky.buildEnvMap(this.renderer);
    this.scene.environment = this.envMap;

    // One golden sun casting soft shadows that follow the player car
    this.sunLight = new THREE.DirectionalLight(this.track.biome.sunColor, 2.35);
    this.sunLight.position.copy(this.sky.sunDirection).multiplyScalar(110);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 260;
      const d = 62;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.03;
    }
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Warm sky / cool ground hemisphere fill
    const hemi = new THREE.HemisphereLight(this.track.biome.skyHorizon, this.track.biome.groundColor, 0.85);
    this.scene.add(hemi);

    // Subtle cool rim fill from opposite horizon for crisp sidepod shading
    const rim = new THREE.DirectionalLight('#93C5FD', 0.42);
    rim.position.copy(this.sky.sunDirection).multiplyScalar(-80);
    rim.position.y = 45;
    this.scene.add(rim);

    // Build circuit geometry, kerbs, grandstands, sponsor boards, instanced fans/trees/fence posts
    this.buildTrackWorld();

    // Build pooled particle systems: titanium sparks + corner tyre smoke
    this.sparkPool = this.createParticlePool(280, 0.42, true);
    this.smokePool = this.createParticlePool(220, 2.4, false);
    this.scene.add(this.sparkPool.points);
    this.scene.add(this.smokePool.points);

    // Build player + 7 rivals (or multiplayer peers + AI fill up to 8 cars)
    this.spawnRacers();

    // Post-processing pipeline: Bloom (for sun/sparks/brake lights) + Radial Motion Blur (center sharp)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.28, 0.5, 0.86);
      this.composer.addPass(this.bloomPass);
      this.motionBlurPass = new ShaderPass(MOTION_BLUR_SHADER);
      this.composer.addPass(this.motionBlurPass);
    }

    // Bind controls & resize
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(opts.container);

    // Snap camera immediately behind player grid slot
    this.snapCameraToPlayer();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastFrameTime = performance.now();
    this.scheduleNextTick();
  }

  private createParticlePool(count: number, size: number, additive: boolean): ParticlePool {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const life = new Float32Array(count);
    const maxLife = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3 + 1] = -999;
      life[i] = 0;
      maxLife[i] = 1;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const tex = createSoftParticleTexture();
    const mat = new THREE.PointsMaterial({
      size,
      map: tex,
      transparent: true,
      opacity: additive ? 0.95 : 0.45,
      depthWrite: false,
      vertexColors: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    return { points, positions, colors, velocities, life, maxLife, cursor: 0, count };
  }

  private emitParticle(
    pool: ParticlePool,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    ttl: number,
  ): void {
    const i = pool.cursor;
    pool.cursor = (pool.cursor + 1) % pool.count;
    pool.positions[i * 3] = x;
    pool.positions[i * 3 + 1] = y;
    pool.positions[i * 3 + 2] = z;
    pool.velocities[i * 3] = vx;
    pool.velocities[i * 3 + 1] = vy;
    pool.velocities[i * 3 + 2] = vz;
    pool.colors[i * 3] = r;
    pool.colors[i * 3 + 1] = g;
    pool.colors[i * 3 + 2] = b;
    pool.life[i] = ttl;
    pool.maxLife[i] = ttl;
  }

  private updateParticles(dt: number): void {
    // Sparks: strong gravity, sharp bright fade
    const sp = this.sparkPool;
    for (let i = 0; i < sp.count; i++) {
      if (sp.life[i] <= 0) continue;
      sp.life[i] -= dt;
      if (sp.life[i] <= 0) {
        sp.positions[i * 3 + 1] = -999;
        continue;
      }
      sp.velocities[i * 3 + 1] -= 19.0 * dt;
      sp.positions[i * 3] += sp.velocities[i * 3] * dt;
      sp.positions[i * 3 + 1] += sp.velocities[i * 3 + 1] * dt;
      sp.positions[i * 3 + 2] += sp.velocities[i * 3 + 2] * dt;
      if (sp.positions[i * 3 + 1] < 0.05) {
        sp.positions[i * 3 + 1] = 0.05;
        sp.velocities[i * 3 + 1] *= -0.35;
      }
    }
    sp.points.geometry.attributes.position.needsUpdate = true;
    sp.points.geometry.attributes.color.needsUpdate = true;

    // Smoke: rises gently, expands/fades by darkening color
    const sm = this.smokePool;
    for (let i = 0; i < sm.count; i++) {
      if (sm.life[i] <= 0) continue;
      sm.life[i] -= dt;
      if (sm.life[i] <= 0) {
        sm.positions[i * 3 + 1] = -999;
        continue;
      }
      sm.positions[i * 3] += sm.velocities[i * 3] * dt;
      sm.positions[i * 3 + 1] += sm.velocities[i * 3 + 1] * dt;
      sm.positions[i * 3 + 2] += sm.velocities[i * 3 + 2] * dt;
      sm.velocities[i * 3] *= 0.94;
      sm.velocities[i * 3 + 2] *= 0.94;
      const ratio = sm.life[i] / sm.maxLife[i];
      const shade = 0.72 * ratio;
      sm.colors[i * 3] = shade;
      sm.colors[i * 3 + 1] = shade;
      sm.colors[i * 3 + 2] = shade * 1.04;
    }
    sm.points.geometry.attributes.position.needsUpdate = true;
    sm.points.geometry.attributes.color.needsUpdate = true;
  }

  private buildTrackWorld(): void {
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    const { samples, roadWidth, biome, straightStartIdx, straightEndIdx } = this.track;
    const n = samples.length;
    const halfW = roadWidth * 0.5;

    // Ground terrain plane extending to horizon fog
    const groundTex = createGroundTexture(biome.groundColor, biome.groundAccent, aniso);
    const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.96, metalness: 0.0 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.15;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Subtle distant low-poly rolling hills framing the natural outdoor perimeter
    const hillGeo = new THREE.ConeGeometry(1, 1, 7);
    const hillMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(biome.groundColor).multiplyScalar(0.84),
      roughness: 1.0,
      flatShading: true,
    });
    const hillInst = new THREE.InstancedMesh(hillGeo, hillMat, 28);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const r = 470 + (i % 4) * 55;
      _dummy.position.set(Math.cos(a) * r + 75, -1, Math.sin(a) * r);
      const sx = 95 + (i % 5) * 30;
      const sy = 28 + (i % 3) * 18;
      _dummy.scale.set(sx, sy, sx);
      _dummy.rotation.set(0, a, 0);
      _dummy.updateMatrix();
      hillInst.setMatrixAt(i, _dummy.matrix);
    }
    hillInst.computeBoundingSphere();
    this.scene.add(hillInst);

    // 1. Road Ribbon BufferGeometry with Canvas Asphalt + Rubber Marks
    const roadPos: number[] = [];
    const roadUv: number[] = [];
    const roadIdx: number[] = [];
    let vDist = 0;

    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      if (i > 0) {
        const p = samples[(i - 1) % n];
        vDist += Math.hypot(s.x - p.x, s.z - p.z) * 0.06;
      }
      const lx = s.x - s.rx * halfW;
      const lz = s.z - s.rz * halfW;
      const rx = s.x + s.rx * halfW;
      const rz = s.z + s.rz * halfW;
      roadPos.push(lx, s.y + 0.01, lz);
      roadPos.push(rx, s.y + 0.01, rz);
      roadUv.push(0, vDist);
      roadUv.push(1, vDist);

      if (i < n) {
        const base = i * 2;
        roadIdx.push(base, base + 2, base + 1);
        roadIdx.push(base + 1, base + 2, base + 3);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2));
    roadGeo.setIndex(roadIdx);
    roadGeo.computeVertexNormals();
    const asphaltTex = createAsphaltTexture(aniso);
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.78,
      metalness: 0.08,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);

    // Asphalt runoff apron shoulder slightly wider than track
    const apronPos: number[] = [];
    const apronIdx: number[] = [];
    const apronHalfW = halfW + 4.2;
    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      apronPos.push(s.x - s.rx * apronHalfW, s.y - 0.03, s.z - s.rz * apronHalfW);
      apronPos.push(s.x + s.rx * apronHalfW, s.y - 0.03, s.z + s.rz * apronHalfW);
      if (i < n) {
        const b = i * 2;
        apronIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
    const apronGeo = new THREE.BufferGeometry();
    apronGeo.setAttribute('position', new THREE.Float32BufferAttribute(apronPos, 3));
    apronGeo.setIndex(apronIdx);
    apronGeo.computeVertexNormals();
    const apronMat = new THREE.MeshStandardMaterial({ color: '#45494E', roughness: 0.94 });
    const apronMesh = new THREE.Mesh(apronGeo, apronMat);
    apronMesh.receiveShadow = true;
    this.scene.add(apronMesh);

    // Start/finish checkered line strip
    const s0 = samples[0];
    const startLineMat = new THREE.MeshStandardMaterial({
      map: createStartLineTexture(aniso),
      roughness: 0.6,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const startLine = new THREE.Mesh(new THREE.PlaneGeometry(roadWidth - 0.8, 3.6), startLineMat);
    startLine.rotation.x = -Math.PI / 2;
    startLine.rotation.z = -Math.atan2(s0.tx, s0.tz);
    startLine.position.set(s0.x, s0.y + 0.035, s0.z);
    startLine.receiveShadow = true;
    this.scene.add(startLine);

    // 2. Red & White Apex Kerbs along corner samples
    const kerbTex = createKerbTexture(biome.kerbA, biome.kerbB, aniso);
    const kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.65 });
    const kerbW = 1.65;
    const kerbPos: number[] = [];
    const kerbUv: number[] = [];
    const kerbIdx: number[] = [];
    let kVert = 0;

    for (let i = 0; i < n; i++) {
      const a = samples[i];
      const b = samples[(i + 1) % n];
      for (const side of [-1, 1]) {
        const has = side === -1 ? a.hasKerbLeft : a.hasKerbRight;
        if (!has) continue;
        const inner = halfW - 0.1;
        const outer = halfW + kerbW;
        kerbPos.push(
          a.x + a.rx * side * inner, a.y + 0.045, a.z + a.rz * side * inner,
          a.x + a.rx * side * outer, a.y + 0.075, a.z + a.rz * side * outer,
          b.x + b.rx * side * inner, b.y + 0.045, b.z + b.rz * side * inner,
          b.x + b.rx * side * outer, b.y + 0.075, b.z + b.rz * side * outer,
        );
        const uvV = (i % 4) * 0.5;
        kerbUv.push(0, uvV, 1, uvV, 0, uvV + 0.5, 1, uvV + 0.5);
        if (side === 1) {
          kerbIdx.push(kVert, kVert + 2, kVert + 1, kVert + 1, kVert + 2, kVert + 3);
        } else {
          kerbIdx.push(kVert, kVert + 1, kVert + 2, kVert + 1, kVert + 3, kVert + 2);
        }
        kVert += 4;
      }
    }
    if (kerbIdx.length > 0) {
      const kerbGeo = new THREE.BufferGeometry();
      kerbGeo.setAttribute('position', new THREE.Float32BufferAttribute(kerbPos, 3));
      kerbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(kerbUv, 2));
      kerbGeo.setIndex(kerbIdx);
      kerbGeo.computeVertexNormals();
      const kerbMesh = new THREE.Mesh(kerbGeo, kerbMat);
      kerbMesh.receiveShadow = true;
      this.scene.add(kerbMesh);
    }

    // 3. Start/Finish Gantry + 5 Red Race Start Lights
    const gantryGroup = new THREE.Group();
    const gYaw = Math.atan2(s0.tx, s0.tz);
    gantryGroup.position.set(s0.x, s0.y, s0.z);
    gantryGroup.rotation.y = gYaw;

    const pillarMat = new THREE.MeshStandardMaterial({ color: '#1F242D', roughness: 0.45, metalness: 0.72 });
    const span = roadWidth + 5.5;
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.1, 10.5, 1.4), pillarMat);
      p.position.set(sx * (span * 0.5), 5.25, 0);
      p.castShadow = true;
      gantryGroup.add(p);
    }
    const bridgeTex = createGantryTexture(this.track.name, this.track.subtitle, aniso);
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(span + 1.2, 2.5, 1.1),
      [
        pillarMat,
        pillarMat,
        pillarMat,
        pillarMat,
        new THREE.MeshStandardMaterial({ map: bridgeTex, roughness: 0.4 }),
        new THREE.MeshStandardMaterial({ map: bridgeTex, roughness: 0.4 }),
      ],
    );
    bridge.position.set(0, 9.6, 0);
    bridge.castShadow = true;
    gantryGroup.add(bridge);

    // 5 Start light pods hanging below gantry facing the grid
    this.startLights = [];
    for (let i = 0; i < 5; i++) {
      const lMat = new THREE.MeshBasicMaterial({ color: '#27272A' });
      this.startLights.push(lMat);
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.9, 0.35), pillarMat);
      pod.position.set((i - 2) * 1.1, 7.6, 0.15);
      gantryGroup.add(pod);
      const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.2, 12), lMat);
      bulb.position.set((i - 2) * 1.1, 7.6, -0.05);
      bulb.rotation.y = Math.PI;
      gantryGroup.add(bulb);
    }
    this.scene.add(gantryGroup);

    // 4. Grandstands along the long main straight + Pit Garage Building
    const standMat = new THREE.MeshStandardMaterial({ color: biome.standColor, roughness: 0.72, metalness: 0.18 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.38, metalness: 0.45 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.18, metalness: 0.85 });

    // Build two large tiered grandstands on left (-X) side of main straight
    const midStraightIdx = Math.floor((straightStartIdx + straightEndIdx) * 0.45);
    const standOffsets = [-50, 12, 74];
    for (const zOff of standOffsets) {
      const idx = (midStraightIdx + Math.round(zOff * 0.35) + n) % n;
      const st = samples[idx];
      const standGroup = new THREE.Group();
      const sYaw = Math.atan2(st.tx, st.tz);
      standGroup.position.set(st.x - st.rx * (halfW + 14.5), st.y, st.z - st.rz * (halfW + 14.5));
      standGroup.rotation.y = sYaw;

      const sLen = 46;
      const tiers = 7;
      for (let t = 0; t < tiers; t++) {
        const tierMesh = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.15, sLen), standMat);
        tierMesh.position.set(-t * 2.1, t * 1.1 + 0.55, 0);
        tierMesh.castShadow = true;
        tierMesh.receiveShadow = true;
        standGroup.add(tierMesh);
      }

      // Canopy overhang roof casting crisp shadows
      const roof = new THREE.Mesh(new THREE.BoxGeometry(18, 0.55, sLen + 2), roofMat);
      roof.position.set(-6.5, 11.2, 0);
      roof.rotation.z = -0.08;
      roof.castShadow = true;
      standGroup.add(roof);

      for (const pz of [-sLen * 0.45, 0, sLen * 0.45]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 11.5, 8), pillarMat);
        col.position.set(-14.2, 5.75, pz);
        standGroup.add(col);
      }
      this.scene.add(standGroup);

      // Populate fan positions for GPU InstancedMesh cheering spectators (~1800 total!)
      for (let t = 0; t < tiers; t++) {
        for (let r = -21; r <= 21; r += 0.92) {
          if (Math.random() < 0.08) continue; // subtle empty aisle seats
          const localX = -t * 2.1 + 0.35;
          const localY = t * 1.1 + 1.45;
          const localZ = r + (Math.random() - 0.5) * 0.28;
          const wx = standGroup.position.x + Math.cos(sYaw) * localX + Math.sin(sYaw) * localZ;
          const wz = standGroup.position.z - Math.sin(sYaw) * localX + Math.cos(sYaw) * localZ;
          this.fanBaseData.push({
            x: wx,
            y: standGroup.position.y + localY,
            z: wz,
            phase: Math.random() * Math.PI * 2,
            rotY: sYaw,
          });
        }
      }
    }

    // Pit lane garage complex on the right (+X) side of the main straight
    const pitSample = samples[18 % n];
    const pitGroup = new THREE.Group();
    pitGroup.position.set(pitSample.x + pitSample.rx * (halfW + 14), pitSample.y, pitSample.z + pitSample.rz * (halfW + 14));
    pitGroup.rotation.y = Math.atan2(pitSample.tx, pitSample.tz);
    const pitMain = new THREE.Mesh(new THREE.BoxGeometry(12, 8.2, 82), standMat);
    pitMain.position.set(0, 4.1, 0);
    pitMain.castShadow = true;
    pitMain.receiveShadow = true;
    pitGroup.add(pitMain);
    const pitGlass = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.5, 76), glassMat);
    pitGlass.position.set(-6.1, 5.8, 0);
    pitGroup.add(pitGlass);
    const pitTrim = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.7, 83), new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.35 }));
    pitTrim.position.set(0, 8.4, 0);
    pitGroup.add(pitTrim);
    this.scene.add(pitGroup);

    // 5. GPU Instanced Fans (thousands of cheering spectators in grandstands!)
    if (this.fanBaseData.length > 0) {
      const fanGeo = new THREE.CapsuleGeometry(0.24, 0.42, 4, 6);
      const fanMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
      this.fanInstanced = new THREE.InstancedMesh(fanGeo, fanMat, this.fanBaseData.length);
      const jerseyPalette = ['#E88D14', '#C82027', '#F8FAFC', '#1E4FA3', '#0E7C7B', '#145334', '#FBBF24', '#334155'];
      for (let i = 0; i < this.fanBaseData.length; i++) {
        const f = this.fanBaseData[i];
        _dummy.position.set(f.x, f.y, f.z);
        _dummy.rotation.set(0, f.rotY, 0);
        const s = 0.88 + (i % 5) * 0.05;
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        this.fanInstanced.setMatrixAt(i, _dummy.matrix);
        _tmpColor.set(jerseyPalette[i % jerseyPalette.length]);
        this.fanInstanced.setColorAt(i, _tmpColor);
      }
      this.fanInstanced.instanceMatrix.needsUpdate = true;
      if (this.fanInstanced.instanceColor) this.fanInstanced.instanceColor.needsUpdate = true;
      this.fanInstanced.computeBoundingSphere();
      this.scene.add(this.fanInstanced);
    }

    // 6. GPU Instanced Catch-Fence Posts along both outer track boundaries (~420+ posts)
    const postGeo = new THREE.BoxGeometry(0.24, 2.5, 0.24);
    const postMat = new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.55, metalness: 0.65 });
    const postCount = Math.floor(n / 2) * 2;
    const postInst = new THREE.InstancedMesh(postGeo, postMat, postCount);
    let pIdx = 0;
    for (let i = 0; i < n; i += 2) {
      const s = samples[i];
      for (const side of [-1, 1]) {
        const dist = halfW + 5.2;
        _dummy.position.set(s.x + s.rx * side * dist, s.y + 1.15, s.z + s.rz * side * dist);
        _dummy.rotation.set(0, Math.atan2(s.tx, s.tz), 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        postInst.setMatrixAt(pIdx++, _dummy.matrix);
      }
    }
    postInst.computeBoundingSphere();
    this.scene.add(postInst);

    // Low concrete barrier ribbon slightly inside the fence posts
    const barrierGeo = new THREE.BoxGeometry(0.45, 0.95, 1.0);
    const barrierMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.85 });
    const barrierCount = Math.floor(n / 3) * 2;
    const barrierInst = new THREE.InstancedMesh(barrierGeo, barrierMat, barrierCount);
    let bIdx = 0;
    for (let i = 0; i < n; i += 3) {
      const a = samples[i];
      const b = samples[(i + 3) % n];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z) * 1.04;
      for (const side of [-1, 1]) {
        const dist = halfW + 5.0;
        _dummy.position.set(
          (a.x + b.x) * 0.5 + a.rx * side * dist,
          a.y + 0.45,
          (a.z + b.z) * 0.5 + a.rz * side * dist,
        );
        _dummy.rotation.set(0, Math.atan2(b.x - a.x, b.z - a.z), 0);
        _dummy.scale.set(1, 1, segLen);
        _dummy.updateMatrix();
        barrierInst.setMatrixAt(bIdx++, _dummy.matrix);
      }
    }
    barrierInst.computeBoundingSphere();
    this.scene.add(barrierInst);

    // 7. Made-up Sponsor Boards placed around straight and apex corners
    const sponsorMats = SPONSOR_BOARDS.map(
      (_, i) => new THREE.MeshStandardMaterial({ map: createSponsorTexture(i, aniso), roughness: 0.45 }),
    );
    const boardGeo = new THREE.BoxGeometry(0.32, 2.1, 8.8);
    for (let i = 0; i < n; i += 14) {
      const s = samples[i];
      const side = Math.abs(s.curvature) > 0.005 ? (s.curvature > 0 ? 1 : -1) : i % 28 === 0 ? 1 : -1;
      const dist = halfW + 5.65;
      const mesh = new THREE.Mesh(boardGeo, sponsorMats[(i / 14) % sponsorMats.length]);
      mesh.position.set(s.x + s.rx * side * dist, s.y + 1.45, s.z + s.rz * side * dist);
      mesh.rotation.y = Math.atan2(s.tx, s.tz);
      mesh.castShadow = true;
      this.scene.add(mesh);
    }

    // 8. GPU Instanced Trees (hundreds of multi-tier foliage trees framing the circuit & god rays!)
    const treePositions: { x: number; y: number; z: number; s: number }[] = [];
    for (let i = 0; i < 420; i++) {
      const angle = (i / 420) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
      const refSample = samples[Math.floor((i * 1.7) % n)];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = halfW + 24 + Math.random() * 140;
      const tx = refSample.x + refSample.rx * side * dist + Math.cos(angle) * 18;
      const tz = refSample.z + refSample.rz * side * dist + Math.sin(angle) * 18;

      // Ensure tree never overlaps road or straight grandstand apron
      const closest = findClosestSample(samples, tx, tz);
      if (Math.sqrt(closest.distSq) < halfW + 17) continue;
      if (Math.abs(tx) < 36 && tz > -200 && tz < 200) continue;

      treePositions.push({ x: tx, y: -0.1, z: tz, s: 0.78 + Math.random() * 0.78 });
    }

    if (treePositions.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.32, 0.52, 4.2, 6);
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#4A3828', roughness: 0.95 });
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);

      const crownGeo = new THREE.ConeGeometry(3.2, 9.5, 7);
      const crownMat = new THREE.MeshStandardMaterial({ roughness: 0.88, flatShading: true });
      const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treePositions.length);

      const colA = new THREE.Color(biome.treePrimary);
      const colB = new THREE.Color(biome.treeSecondary);

      for (let i = 0; i < treePositions.length; i++) {
        const tp = treePositions[i];
        _dummy.position.set(tp.x, tp.y + 2.1 * tp.s, tp.z);
        _dummy.rotation.set(0, i * 0.7, 0);
        _dummy.scale.set(tp.s, tp.s, tp.s);
        _dummy.updateMatrix();
        trunkInst.setMatrixAt(i, _dummy.matrix);

        _dummy.position.set(tp.x, tp.y + 7.2 * tp.s, tp.z);
        _dummy.scale.set(tp.s * 1.08, tp.s * 1.15, tp.s * 1.08);
        _dummy.updateMatrix();
        crownInst.setMatrixAt(i, _dummy.matrix);

        _tmpColor.copy(colA).lerp(colB, (i % 7) / 6);
        crownInst.setColorAt(i, _tmpColor);
      }
      trunkInst.castShadow = !this.isSoftwareGl;
      crownInst.castShadow = !this.isSoftwareGl;
      trunkInst.computeBoundingSphere();
      crownInst.computeBoundingSphere();
      if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
      this.scene.add(trunkInst);
      this.scene.add(crownInst);
    }
  }

  private spawnRacers(): void {
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    const { samples, level } = this.track;
    const n = samples.length;
    const remotePeers = (this.opts.multiplayerPeers || []).filter((p) => p.playerId !== this.opts.playerId);

    const gridSlots: {
      isPlayer: boolean;
      isRemote: boolean;
      id: string;
      name: string;
      teamCode: string;
      color: string;
      customization: CarCustomization;
      sponsor?: string;
      aiSkill: number;
    }[] = [];

    const playerTeam = TEAMS.find((t) => t.id === this.opts.customization.teamId) || TEAMS[0];
    gridSlots.push({
      isPlayer: true,
      isRemote: false,
      id: this.opts.playerId,
      name: this.opts.playerName,
      teamCode: playerTeam.code,
      color: this.opts.customization.paintId,
      customization: this.opts.customization,
      sponsor: playerTeam.sponsor,
      aiSkill: 1,
    });

    // Add real connected multiplayer peers first
    for (const peer of remotePeers.slice(0, 7)) {
      const pTeam = TEAMS.find((t) => t.id === peer.teamId) || TEAMS[1];
      gridSlots.push({
        isPlayer: false,
        isRemote: true,
        id: peer.playerId,
        name: peer.displayName,
        teamCode: pTeam.code,
        color: peer.customization?.paintId || pTeam.primary,
        customization: peer.customization || {
          ...this.opts.customization,
          teamId: pTeam.id,
          paintId: pTeam.primary,
          decalColor: pTeam.secondary,
          carNumber: pTeam.number,
        },
        sponsor: pTeam.sponsor,
        aiSkill: 1,
      });
    }

    // Fill remaining slots up to 8 cars with 7 distinct AI rivals from invented teams
    const otherTeams = TEAMS.filter((t) => t.id !== playerTeam.id);
    let teamCursor = 0;
    while (gridSlots.length < 8) {
      const t = otherTeams[teamCursor % otherTeams.length];
      teamCursor++;
      const skillBase = 0.84 + Math.min(0.28, (level - 1) * 0.022);
      const aiSkill = skillBase + (7 - gridSlots.length) * 0.022;
      gridSlots.push({
        isPlayer: false,
        isRemote: false,
        id: `ai_${t.id}_${teamCursor}`,
        name: t.name,
        teamCode: t.code,
        color: t.primary,
        customization: {
          teamId: t.id,
          paintId: 'solstice_amber',
          finish: teamCursor % 2 === 0 ? 'metallic' : 'gloss',
          decalId: (['twin_stripes', 'apex_chevron', 'sidepod_arrow', 'heritage_split', 'offset_band', 'gt_number'] as const)[
            teamCursor % 6
          ],
          decalColor: t.secondary,
          carNumber: t.number,
          wingId: teamCursor % 2 === 0 ? 'high_df' : 'stock',
          rimId: teamCursor % 3 === 0 ? 'turbine' : 'five_spoke',
          rimColor: t.rimColor,
          caliperColor: t.caliperColor,
          sparkTheme: 'amber',
        },
        sponsor: t.sponsor,
        aiSkill,
      });
    }

    // Place cars in staggered 2-by-2 Formula grid starting just behind the start/finish line
    for (let i = 0; i < gridSlots.length; i++) {
      const slot = gridSlots[i];
      const gridBackIdx = (n - 3 - Math.floor(i / 2) * 3) % n;
      const sample = samples[gridBackIdx];
      const side = i % 2 === 0 ? -3.4 : 3.4;
      const startX = sample.x + sample.rx * side;
      const startZ = sample.z + sample.rz * side;
      const startYaw = Math.atan2(sample.tx, sample.tz);

      const paintOverride = slot.isPlayer ? undefined : slot.color.startsWith('#') ? slot.color : undefined;
      const handle = createOpenWheelCar(slot.customization, aniso, paintOverride, slot.sponsor);
      handle.group.position.set(startX, sample.y, startZ);
      handle.group.rotation.y = startYaw;
      this.scene.add(handle.group);

      const racer: RacerEntity = {
        id: slot.id,
        name: slot.name,
        teamCode: slot.teamCode,
        color: paintOverride || this.getColorHexForDisplay(slot),
        isPlayer: slot.isPlayer,
        isRemote: slot.isRemote,
        handle,
        x: startX,
        y: sample.y,
        z: startZ,
        yaw: startYaw,
        vx: 0,
        vz: 0,
        speed: 0,
        steer: 0,
        sampleIdx: gridBackIdx,
        lastSampleIdx: gridBackIdx,
        lap: 1,
        maxReachedIdx: 0,
        progress: -((i + 1) * 0.004),
        finished: false,
        finishTimeMs: null,
        lapStartMs: 0,
        lapTimesMs: [],
        aiSkill: slot.aiSkill,
        aiPreferredOffset: side * 0.08,
        aiOvertakeOffset: 0,
        targetX: startX,
        targetY: sample.y,
        targetZ: startZ,
        targetYaw: startYaw,
        targetSpeed: 0,
        targetSteer: 0,
      };
      this.racers.push(racer);
      if (slot.isPlayer) this.player = racer;
    }
  }

  private getColorHexForDisplay(slot: { isPlayer: boolean; color: string }): string {
    if (slot.color.startsWith('#')) return slot.color;
    return '#E88D14';
  }

  public updateRemotePeer(peer: {
    playerId: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    speed: number;
    steer: number;
    lap: number;
    progress: number;
  }): void {
    const r = this.racers.find((rc) => rc.isRemote && rc.id === peer.playerId);
    if (!r) return;
    r.targetX = peer.x;
    r.targetY = peer.y;
    r.targetZ = peer.z;
    r.targetYaw = peer.yaw;
    r.targetSpeed = peer.speed;
    r.targetSteer = peer.steer;
    r.lap = peer.lap;
    r.progress = peer.progress;
  }

  public setTouchInput(key: keyof typeof this.touchState, pressed: boolean): void {
    this.touchState[key] = pressed;
  }

  public toggleCamera(): void {
    this.cameraMode = (this.cameraMode + 1) % 3;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.opts.audio.updateTelemetry(0, 0, false, false, false);
  }

  public toggleQuality(): void {
    this.qualityMode = this.qualityMode === 'high' ? 'performance' : 'high';
    this.autoScaled = false;
  }

  public restartRace(): void {
    const { samples } = this.track;
    const n = samples.length;
    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      const gridBackIdx = (n - 3 - Math.floor(i / 2) * 3) % n;
      const sample = samples[gridBackIdx];
      const side = i % 2 === 0 ? -3.4 : 3.4;
      r.x = sample.x + sample.rx * side;
      r.z = sample.z + sample.rz * side;
      r.y = sample.y;
      r.yaw = Math.atan2(sample.tx, sample.tz);
      r.vx = 0;
      r.vz = 0;
      r.speed = 0;
      r.steer = 0;
      r.sampleIdx = gridBackIdx;
      r.lastSampleIdx = gridBackIdx;
      r.lap = 1;
      r.maxReachedIdx = 0;
      r.progress = -((i + 1) * 0.004);
      r.finished = false;
      r.finishTimeMs = null;
      r.lapStartMs = 0;
      r.lapTimesMs = [];
      r.aiOvertakeOffset = 0;
      r.handle.group.position.set(r.x, r.y, r.z);
      r.handle.group.rotation.set(0, r.yaw, 0);
    }
    this.raceElapsedMs = 0;
    this.countdownTimer = 3.2;
    this.lastCountdownInt = 4;
    this.nitro = this.carStats.nitroCapacity;
    this.driftScore = 0;
    this.offTrackCount = 0;
    this.finishedEmitted = false;
    this.paused = false;
    this.snapCameraToPlayer();
  }

  private snapCameraToPlayer(): void {
    const bx = Math.sin(this.player.yaw);
    const bz = Math.cos(this.player.yaw);
    this.camPos.set(this.player.x - bx * 10.5, this.player.y + 4.4, this.player.z - bz * 10.5);
    this.camLook.set(this.player.x + bx * 8, this.player.y + 1.4, this.player.z + bz * 8);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.keys.add(code);
    this.opts.audio.unlock();
    if (code === 'KeyC') this.toggleCamera();
    if (code === 'KeyR') this.restartRace();
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handleResize(): void {
    const w = this.opts.container.clientWidth || window.innerWidth;
    const h = this.opts.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
      if (this.bloomPass) this.bloomPass.setSize(w, h);
    }
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush?.();
      const poll = () => {
        if (this.disposed) return;
        const st = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed || !this.running) return;
    const now = performance.now();
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.elapsed += dt;

    // Auto FPS monitor: turn off God rays/bloom & Motion blur on phones/devices if FPS drops below ~30
    if (rawDt > 0.002) {
      this.fpsSamples.push(1 / rawDt);
      if (this.fpsSamples.length > 24) this.fpsSamples.shift();
      this.currentFps = Math.round(this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length);
      if (!this.isSoftwareGl && this.qualityMode === 'high' && this.currentFps < 29) {
        this.lowFpsTimer += dt;
        if (this.lowFpsTimer > 2.2) {
          this.qualityMode = 'performance';
          this.autoScaled = true;
        }
      } else {
        this.lowFpsTimer = 0;
      }
    }

    if (!this.paused) {
      this.stepSimulation(dt);
    }

    // Update sky shader & volumetric god rays (only enabled in 'high' quality mode)
    const highFx = this.qualityMode === 'high' && !this.isSoftwareGl;
    this.sky.update(this.elapsed, this.camera.position, highFx);

    // Follow player car smoothly with sun shadow frustum so shadows stay crisp right around the car
    this.sunLight.target.position.set(this.player.x, this.player.y, this.player.z);
    this.sunLight.position
      .copy(this.sunLight.target.position)
      .addScaledVector(this.sky.sunDirection, 110);

    // Animate subtle cheering wave among instanced spectators
    if (this.fanInstanced && this.fanBaseData.length > 0 && !this.isSoftwareGl) {
      const limit = Math.min(this.fanBaseData.length, 480);
      for (let i = 0; i < limit; i++) {
        const f = this.fanBaseData[i];
        const hop = Math.max(0, Math.sin(this.elapsed * 5.2 + f.phase)) * 0.22;
        _dummy.position.set(f.x, f.y + hop, f.z);
        _dummy.rotation.set(0, f.rotY, 0);
        const s = 0.88 + (i % 5) * 0.05;
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        this.fanInstanced.setMatrixAt(i, _dummy.matrix);
      }
      this.fanInstanced.instanceMatrix.needsUpdate = true;
    }

    // Render frame (Post-processing Bloom + Motion Blur on High; fast direct render on Performance/mobile)
    if (highFx && this.composer && this.motionBlurPass && this.bloomPass) {
      const speedRatio = Math.min(1, Math.abs(this.player.speed) / this.carStats.maxSpeedMs);
      let dyaw = this.player.yaw - this.lastYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      this.lastYaw = this.player.yaw;

      const isBoost = this.player.handle.exhaustFlame.visible;
      this.motionBlurPass.uniforms.uBlurAmount.value =
        speedRatio > 0.35 ? (speedRatio - 0.35) * 0.048 + (isBoost ? 0.025 : 0) : 0;
      this.motionBlurPass.uniforms.uYawShift.value = THREE.MathUtils.clamp(-dyaw * 0.12, -0.025, 0.025);
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.scheduleNextTick();
  }

  private stepSimulation(dt: number): void {
    // Countdown lights (F1-style 5 red lights -> lights out!)
    let canDrive = false;
    let countdownInt = -1;
    if (this.countdownTimer > 0) {
      this.countdownTimer -= dt;
      countdownInt = Math.ceil(this.countdownTimer);
      if (countdownInt < this.lastCountdownInt && countdownInt >= 0) {
        this.lastCountdownInt = countdownInt;
        this.opts.audio.playCountdown(countdownInt === 0);
      }
      const litCount = Math.min(5, Math.max(0, 4 - Math.floor(this.countdownTimer)));
      this.startLights.forEach((m, i) => {
        m.color.set(this.countdownTimer <= 0.15 ? '#22C55E' : i < litCount ? '#EF4444' : '#27272A');
      });
    } else {
      canDrive = true;
      this.raceElapsedMs += dt * 1000;
      this.startLights.forEach((m) => m.color.set('#22C55E'));
    }

    // Update Player physics
    const throttle =
      canDrive && (this.keys.has('ArrowUp') || this.keys.has('KeyW') || this.touchState.accel || this.touchState.autoAccel);
    const brake =
      canDrive && (this.keys.has('ArrowDown') || this.keys.has('KeyS') || this.touchState.brake);
    const steerLeft = this.keys.has('ArrowLeft') || this.keys.has('KeyA') || this.touchState.left;
    const steerRight = this.keys.has('ArrowRight') || this.keys.has('KeyD') || this.touchState.right;
    const driftKey = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const boostKey = canDrive && (this.keys.has('Space') || this.touchState.boost);

    const steerTarget = (steerLeft ? 1 : 0) - (steerRight ? 1 : 0);
    this.player.steer = THREE.MathUtils.damp(this.player.steer, steerTarget, 10, dt);

    const closest = findClosestSample(this.track.samples, this.player.x, this.player.z, this.player.sampleIdx);
    const sample = this.track.samples[closest.index];
    const halfW = this.track.roadWidth * 0.5;
    const onKerb = Math.abs(closest.lateral) > halfW - 1.2 && Math.abs(closest.lateral) <= halfW + 2.0;
    const offTrack = Math.abs(closest.lateral) > halfW + 2.0;
    const hardWall = Math.abs(closest.lateral) > halfW + 4.2;

    if (offTrack && !this.wasOffTrack && canDrive) this.offTrackCount++;
    this.wasOffTrack = offTrack;

    // Nitro boost logic
    const boosting = boostKey && this.nitro > 4 && throttle;
    if (boosting) {
      this.nitro = Math.max(0, this.nitro - 28 * dt);
    } else if (!boostKey) {
      this.nitro = Math.min(this.carStats.nitroCapacity, this.nitro + 5.5 * dt);
    }

    const fwdX = Math.sin(this.player.yaw);
    const fwdZ = Math.cos(this.player.yaw);
    const rightX = Math.cos(this.player.yaw);
    const rightZ = -Math.sin(this.player.yaw);

    const maxSpd =
      this.carStats.maxSpeedMs *
      (boosting ? this.carStats.nitroPower : 1.0) *
      (offTrack ? 0.64 : 1.0);

    // Forward/lateral velocity decomposition for juicy drift & corner grip
    let vFwd = this.player.vx * fwdX + this.player.vz * fwdZ;
    let vLat = this.player.vx * rightX + this.player.vz * rightZ;

    if (throttle) {
      const boostAccel = boosting ? 1.55 : 1.0;
      const curveAccel = this.carStats.accelRate * boostAccel * (1 - Math.max(0, vFwd / (maxSpd * 1.15)) * 0.58);
      vFwd += curveAccel * dt;
    } else if (brake) {
      if (vFwd > 2) vFwd -= 48 * dt;
      else vFwd = Math.max(-18, vFwd - 20 * dt);
    } else {
      vFwd *= Math.pow(0.55, dt);
    }

    // Clamp max speed
    if (vFwd > maxSpd) vFwd = THREE.MathUtils.damp(vFwd, maxSpd, 4.5, dt);

    // Steering angular velocity
    const speedFactor = THREE.MathUtils.clamp(Math.abs(vFwd) / 14, 0, 1);
    const highSpeedTight = 1 - Math.min(0.32, (Math.abs(vFwd) / 110) * 0.32);
    const driftTurnBoost = driftKey && Math.abs(vFwd) > 20 ? 1.28 : 1.0;
    const revSign = vFwd >= -0.5 ? 1 : -1;
    this.player.yaw += this.player.steer * this.carStats.steerRate * speedFactor * highSpeedTight * driftTurnBoost * revSign * dt;

    // Lateral tyre grip
    const grip = (driftKey ? this.carStats.gripFactor * 0.38 : this.carStats.gripFactor) * (offTrack ? 0.55 : 1.0);
    vLat *= Math.exp(-grip * dt);

    const drifting = Math.abs(vLat) > 4.2 && Math.abs(vFwd) > 16;
    if (drifting && canDrive) {
      this.driftScore += Math.abs(vLat) * dt * 2.2;
      this.nitro = Math.min(this.carStats.nitroCapacity, this.nitro + 12 * dt);
    }

    const nFwdX = Math.sin(this.player.yaw);
    const nFwdZ = Math.cos(this.player.yaw);
    const nRightX = Math.cos(this.player.yaw);
    const nRightZ = -Math.sin(this.player.yaw);
    this.player.vx = nFwdX * vFwd + nRightX * vLat;
    this.player.vz = nFwdZ * vFwd + nRightZ * vLat;
    this.player.speed = vFwd;

    this.player.x += this.player.vx * dt;
    this.player.z += this.player.vz * dt;
    this.player.y = THREE.MathUtils.damp(this.player.y, sample.y, 12, dt);

    // Outer catch-fence barrier collision
    if (hardWall) {
      const sign = Math.sign(closest.lateral);
      this.player.x = sample.x + sample.rx * sign * (halfW + 4.1);
      this.player.z = sample.z + sample.rz * sign * (halfW + 4.1);
      this.player.vx *= 0.65;
      this.player.vz *= 0.65;
      this.camShake = Math.max(this.camShake, 0.32);
      this.emitCarSparks(this.player, 6);
    }

    // Update lap & progress tracking for player
    this.updateRacerProgress(this.player, closest.index);

    // Emit titanium sparks on kerbs / high speed bottoming out & tyre smoke on drift/braking
    if ((onKerb && Math.abs(vFwd) > 28) || (boosting && Math.abs(vFwd) > 58)) {
      if (Math.random() < (onKerb ? 0.85 : 0.35)) this.emitCarSparks(this.player, onKerb ? 2 : 1);
    }
    if (drifting || (brake && Math.abs(vFwd) > 24)) {
      this.emitTyreSmoke(this.player);
    }

    // Visual updates on player car
    this.syncCarVisuals(this.player, dt, brake, boosting);

    // Update AI Rivals & Remote Multiplayer Peers
    for (const r of this.racers) {
      if (r.isPlayer) continue;
      if (r.isRemote) {
        this.stepRemotePeer(r, dt);
      } else {
        this.stepAiRacer(r, dt, canDrive);
      }
    }

    // Soft car-to-car bump collision + sparks
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        const a = this.racers[i];
        const b = this.racers[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const distSq = dx * dx + dz * dz;
        const minDist = 2.65;
        if (distSq > 0.001 && distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const overlap = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;
          if (a.isPlayer || b.isPlayer) {
            this.camShake = Math.max(this.camShake, 0.22);
            this.emitCarSparks(this.player, 5);
          }
        }
      }
    }

    // Update particles
    this.updateParticles(dt);

    // Update camera smoothly
    this.updateCamera(dt, boosting, drifting);

    // Audio telemetry (8 gears)
    const speedKmh = Math.max(0, Math.abs(this.player.speed) * 3.6);
    const { gear, rpmRatio } = this.computeGear(speedKmh);
    this.opts.audio.updateTelemetry(rpmRatio, Math.min(1, speedKmh / 350), drifting, boosting, true);

    // Network position broadcast (~18Hz) during multiplayer races
    this.netEmitAccum += dt;
    if (this.opts.onNetworkUpdate && this.netEmitAccum >= 0.055) {
      this.netEmitAccum = 0;
      this.opts.onNetworkUpdate({
        x: this.player.x,
        y: this.player.y,
        z: this.player.z,
        yaw: this.player.yaw,
        speed: this.player.speed,
        steer: this.player.steer,
        lap: this.player.lap,
        progress: this.player.progress,
      });
    }

    // Emit React HUD snapshot (~20Hz)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud(speedKmh, gear, rpmRatio, drifting, boosting, offTrack, countdownInt, sample);
    }
  }

  private stepRemotePeer(r: RacerEntity, dt: number): void {
    r.x = THREE.MathUtils.damp(r.x, r.targetX, 12, dt);
    r.y = THREE.MathUtils.damp(r.y, r.targetY, 12, dt);
    r.z = THREE.MathUtils.damp(r.z, r.targetZ, 12, dt);
    let dyaw = r.targetYaw - r.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    r.yaw += dyaw * Math.min(1, dt * 12);
    r.speed = THREE.MathUtils.damp(r.speed, r.targetSpeed, 10, dt);
    r.steer = THREE.MathUtils.damp(r.steer, r.targetSteer, 10, dt);
    this.syncCarVisuals(r, dt, false, false);
  }

  // 7 Racing Line AI Rivals: follow optimal racing line, brake for corners, overtake slower cars ahead
  private stepAiRacer(r: RacerEntity, dt: number, canDrive: boolean): void {
    const { samples, roadWidth } = this.track;
    const n = samples.length;
    if (!canDrive) {
      this.syncCarVisuals(r, dt, true, false);
      return;
    }

    const lookIdx = (r.sampleIdx + 7) % n;
    const brakeIdx = (r.sampleIdx + 12) % n;
    const targetSample = samples[lookIdx];
    const brakeSample = samples[brakeIdx];

    // Check for slower cars ahead to overtake smoothly
    let wantedOvertake = 0;
    for (const other of this.racers) {
      if (other.id === r.id) continue;
      const dProg = other.progress - r.progress;
      if (dProg > 0 && dProg < 0.045) {
        const dx = other.x - r.x;
        const dz = other.z - r.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 14) {
          const latOther = (other.x - targetSample.x) * targetSample.rx + (other.z - targetSample.z) * targetSample.rz;
          wantedOvertake = latOther >= 0 ? -3.4 : 3.4;
          break;
        }
      }
    }
    r.aiOvertakeOffset = THREE.MathUtils.damp(r.aiOvertakeOffset, wantedOvertake, 2.5, dt);

    // Optimal racing-line lateral coordinate + overtake offset
    const halfW = roadWidth * 0.5;
    const desiredLat = THREE.MathUtils.clamp(
      targetSample.racingOffset * (halfW - 2.6) + r.aiPreferredOffset * 0.4 + r.aiOvertakeOffset,
      -(halfW - 1.9),
      halfW - 1.9,
    );
    const tx = targetSample.x + targetSample.rx * desiredLat;
    const tz = targetSample.z + targetSample.rz * desiredLat;

    const targetYaw = Math.atan2(tx - r.x, tz - r.z);
    let dyaw = targetYaw - r.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    r.steer = THREE.MathUtils.clamp(dyaw * 2.2, -1, 1);
    r.yaw += Math.sign(dyaw) * Math.min(Math.abs(dyaw), 3.4 * dt);

    // Corner braking speed control + gentle rubber-banding for close pack battles
    const baseMax = (68 + (this.track.level - 1) * 2.2) * r.aiSkill;
    const diffToPlayer = this.player.progress - r.progress;
    const rubberBand = THREE.MathUtils.clamp(1 + diffToPlayer * 0.35, 0.9, 1.12);
    const targetSpeed = Math.max(24, baseMax * brakeSample.targetSpeedFactor * rubberBand);
    const braking = r.speed > targetSpeed + 4;

    if (braking) {
      r.speed = Math.max(targetSpeed, r.speed - 36 * dt);
    } else {
      r.speed = THREE.MathUtils.damp(r.speed, targetSpeed, 2.2, dt);
    }

    r.x += Math.sin(r.yaw) * r.speed * dt;
    r.z += Math.cos(r.yaw) * r.speed * dt;

    const closest = findClosestSample(samples, r.x, r.z, r.sampleIdx);
    r.y = THREE.MathUtils.damp(r.y, samples[closest.index].y, 12, dt);
    this.updateRacerProgress(r, closest.index);

    if (Math.abs(closest.lateral) > halfW - 1.4 && r.speed > 34 && Math.random() < 0.25) {
      this.emitCarSparks(r, 1);
    }
    if (braking && Math.abs(brakeSample.curvature) > 0.008 && Math.random() < 0.3) {
      this.emitTyreSmoke(r);
    }

    this.syncCarVisuals(r, dt, braking, false);
  }

  private updateRacerProgress(r: RacerEntity, newIdx: number): void {
    const n = this.track.samples.length;
    const prev = r.lastSampleIdx;
    // Track furthest segment to avoid false lap increment if reversing across start line
    if (newIdx > r.maxReachedIdx && newIdx - r.maxReachedIdx < n * 0.45) {
      r.maxReachedIdx = newIdx;
    }

    if (prev > n * 0.8 && newIdx < n * 0.2 && r.maxReachedIdx > n * 0.65) {
      if (r.progress >= 0) {
        const lapTime = this.raceElapsedMs - r.lapStartMs;
        if (lapTime > 4000) {
          r.lapTimesMs.push(Math.round(lapTime));
          if (r.isPlayer && r.lap < this.track.laps) {
            this.opts.audio.playLapChime();
          }
        }
        r.lapStartMs = this.raceElapsedMs;
        if (r.lap >= this.track.laps && !r.finished) {
          r.finished = true;
          r.finishTimeMs = Math.round(this.raceElapsedMs);
          if (r.isPlayer && !this.finishedEmitted) {
            this.finishedEmitted = true;
            this.opts.audio.playFinish();
            this.emitFinishSummary();
          }
        } else {
          r.lap++;
        }
      }
      r.maxReachedIdx = newIdx;
    }

    r.lastSampleIdx = newIdx;
    r.sampleIdx = newIdx;
    // Before crossing line at start of race (grid behind line), progress is small negative
    if (r.lap === 1 && newIdx > n * 0.85 && r.maxReachedIdx < n * 0.2) {
      r.progress = (newIdx - n) / n;
    } else {
      r.progress = (r.lap - 1) + newIdx / n;
    }
  }

  private syncCarVisuals(r: RacerEntity, dt: number, braking: boolean, boosting: boolean): void {
    r.handle.group.position.set(r.x, r.y, r.z);
    r.handle.group.rotation.y = r.yaw;
    // Subtle chassis roll during cornering
    r.handle.group.rotation.z = THREE.MathUtils.damp(r.handle.group.rotation.z, -r.steer * Math.min(1, Math.abs(r.speed) / 40) * 0.045, 10, dt);

    // Front wheel steering pivot
    for (const p of r.handle.frontWheelPivots) {
      p.rotation.y = r.steer * 0.36;
    }
    // Spin all 4 open wheels proportionally to speed
    const wheelDelta = (r.speed * dt) / 0.36;
    for (const w of r.handle.wheels) {
      w.rotation.x += wheelDelta;
    }

    // Brake light & turbo exhaust flame
    r.handle.brakeLightMat.emissiveIntensity = braking ? 3.2 : 0.65;
    r.handle.exhaustFlame.visible = boosting;
    if (boosting) {
      const f = 0.8 + Math.random() * 0.45;
      r.handle.exhaustFlame.scale.set(f, f, f * 1.25);
    }
  }

  private emitCarSparks(r: RacerEntity, count: number): void {
    const col = new THREE.Color(r.handle.sparkHex);
    const bx = -Math.sin(r.yaw);
    const bz = -Math.cos(r.yaw);
    for (let i = 0; i < count; i++) {
      this.emitParticle(
        this.sparkPool,
        r.x + bx * 1.2 + (Math.random() - 0.5) * 0.7,
        r.y + 0.14,
        r.z + bz * 1.2 + (Math.random() - 0.5) * 0.7,
        bx * (8 + Math.random() * 14) + (Math.random() - 0.5) * 6,
        2.5 + Math.random() * 6.5,
        bz * (8 + Math.random() * 14) + (Math.random() - 0.5) * 6,
        col.r,
        col.g,
        col.b,
        0.24 + Math.random() * 0.22,
      );
    }
  }

  private emitTyreSmoke(r: RacerEntity): void {
    const bx = -Math.sin(r.yaw);
    const bz = -Math.cos(r.yaw);
    const rx = Math.cos(r.yaw);
    const rz = -Math.sin(r.yaw);
    for (const side of [-0.95, 0.95]) {
      this.emitParticle(
        this.smokePool,
        r.x + bx * 1.45 + rx * side,
        r.y + 0.25,
        r.z + bz * 1.45 + rz * side,
        (Math.random() - 0.5) * 1.8,
        0.9 + Math.random() * 1.4,
        (Math.random() - 0.5) * 1.8,
        0.78,
        0.76,
        0.74,
        0.55 + Math.random() * 0.35,
      );
    }
  }

  private updateCamera(dt: number, boosting: boolean, drifting: boolean): void {
    const bx = Math.sin(this.player.yaw);
    const bz = Math.cos(this.player.yaw);
    const speedRatio = Math.min(1, Math.abs(this.player.speed) / this.carStats.maxSpeedMs);

    if (this.cameraMode === 0) {
      // Dynamic chase cam
      const dist = 8.8 + speedRatio * 1.8 + (boosting ? 1.0 : 0);
      const height = 3.55 + speedRatio * 0.4;
      _camTargetPos.set(this.player.x - bx * dist, this.player.y + height, this.player.z - bz * dist);
      _camLookAt.set(this.player.x + bx * 10, this.player.y + 1.25, this.player.z + bz * 10);
    } else if (this.cameraMode === 1) {
      // Formula T-Cam onboard cockpit perspective
      _camTargetPos.set(this.player.x - bx * 0.12, this.player.y + 1.26, this.player.z - bz * 0.12);
      _camLookAt.set(this.player.x + bx * 20, this.player.y + 1.05, this.player.z + bz * 20);
    } else {
      // Low dramatic chase angle
      _camTargetPos.set(this.player.x - bx * 6.8, this.player.y + 2.15, this.player.z - bz * 6.8);
      _camLookAt.set(this.player.x + bx * 14, this.player.y + 1.05, this.player.z + bz * 14);
    }

    const dampK = this.cameraMode === 1 ? 24 : 9.5;
    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _camTargetPos.x, dampK, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _camTargetPos.y, dampK, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _camTargetPos.z, dampK, dt);

    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, _camLookAt.x, 14, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, _camLookAt.y, 14, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, _camLookAt.z, 14, dt);

    // Subtle micro shake on impact / boost / hard drift
    this.camShake = Math.max(0, this.camShake - dt * 1.8);
    const shakeMag = this.camShake * 0.35 + (boosting ? 0.04 : 0) + (drifting ? 0.015 : 0);
    this.camera.position.set(
      this.camPos.x + (Math.random() - 0.5) * shakeMag,
      this.camPos.y + (Math.random() - 0.5) * shakeMag,
      this.camPos.z,
    );
    this.camera.lookAt(this.camLook);

    // Dynamic FOV widening with speed + boost
    const targetFov = 60 + speedRatio * 14 + (boosting ? 8 : 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
    this.camera.updateProjectionMatrix();
  }

  private computeGear(speedKmh: number): { gear: number; rpmRatio: number } {
    if (speedKmh < 3) return { gear: 1, rpmRatio: 0.14 };
    const thresholds = [0, 58, 108, 152, 194, 232, 268, 304, 380];
    for (let g = 1; g <= 8; g++) {
      if (speedKmh <= thresholds[g]) {
        const prev = thresholds[g - 1];
        const ratio = (speedKmh - prev) / Math.max(1, thresholds[g] - prev);
        return { gear: g, rpmRatio: THREE.MathUtils.clamp(0.32 + ratio * 0.68, 0.2, 1.0) };
      }
    }
    return { gear: 8, rpmRatio: 0.96 };
  }

  private getSortedRacers(): RacerEntity[] {
    return [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTimeMs || 0) - (b.finishTimeMs || 0);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
  }

  private emitHud(
    speedKmh: number,
    gear: number,
    rpmRatio: number,
    drifting: boolean,
    boosting: boolean,
    offTrack: boolean,
    countdown: number,
    sample: TrackConfig['samples'][0],
  ): void {
    const sorted = this.getSortedRacers();
    const pos = sorted.findIndex((r) => r.isPlayer) + 1;
    const dot = Math.sin(this.player.yaw) * sample.tx + Math.cos(this.player.yaw) * sample.tz;
    const wrongWay = dot < -0.45 && this.player.speed > 5;
    const bestLap = this.player.lapTimesMs.length > 0 ? Math.min(...this.player.lapTimesMs) : null;

    this.opts.onHudUpdate({
      position: pos,
      totalCars: this.racers.length,
      lap: Math.min(this.track.laps, this.player.lap),
      totalLaps: this.track.laps,
      speedKmh: Math.round(speedKmh),
      gear,
      rpmRatio,
      nitro: Math.round((this.nitro / this.carStats.nitroCapacity) * 100),
      elapsedMs: Math.round(this.raceElapsedMs),
      currentLapMs: Math.round(this.raceElapsedMs - this.player.lapStartMs),
      bestLapMs: bestLap,
      wrongWay,
      drifting,
      boosting,
      countdown: this.countdownTimer > 0 ? countdown : -1,
      fps: this.currentFps,
      qualityMode: this.qualityMode,
      autoScaled: this.autoScaled,
      cameraName: this.cameraMode === 0 ? 'Chase' : this.cameraMode === 1 ? 'T-Cam' : 'Low',
      playerNormX: this.player.x,
      playerNormZ: this.player.z,
      playerYaw: this.player.yaw,
      offTrack,
      cars: this.racers.map((r) => ({
        id: r.id,
        x: r.x,
        z: r.z,
        color: r.isPlayer ? '#F59E0B' : r.isRemote ? '#38BDF8' : r.color,
        isPlayer: r.isPlayer,
        isRemote: r.isRemote,
      })),
    });
  }

  private emitFinishSummary(): void {
    const sorted = this.getSortedRacers();
    const position = sorted.findIndex((r) => r.isPlayer) + 1;
    const totalTimeMs = this.player.finishTimeMs || Math.round(this.raceElapsedMs);
    const bestLapMs =
      this.player.lapTimesMs.length > 0 ? Math.min(...this.player.lapTimesMs) : Math.round(totalTimeMs / this.track.laps);

    const posTable = [450, 320, 230, 170, 130, 100, 80, 60];
    const positionBonus = posTable[position - 1] ?? 60;
    const levelBonus = this.track.level * 65;
    const driftBonus = Math.min(280, Math.round(this.driftScore));
    const cleanLapBonus = this.offTrackCount === 0 ? 200 : Math.max(0, 120 - this.offTrackCount * 20);
    const dailyBonus = this.track.mode === 'daily' ? 300 : 0;

    const total = positionBonus + levelBonus + driftBonus + cleanLapBonus + dailyBonus;

    this.opts.onFinish({
      mode: this.track.mode,
      level: this.track.level,
      trackName: this.track.name,
      position,
      totalCars: this.racers.length,
      totalTimeMs,
      bestLapMs,
      lapTimesMs: this.player.lapTimesMs,
      driftScore: Math.round(this.driftScore),
      offTrackCount: this.offTrackCount,
      rewards: { positionBonus, levelBonus, driftBonus, cleanLapBonus, dailyBonus, total },
      newHighestLevel: false,
      standings: sorted.map((r, i) => ({
        id: r.id,
        name: r.name,
        teamCode: r.teamCode,
        color: r.color,
        isPlayer: r.isPlayer,
        isRemote: r.isRemote,
        position: i + 1,
        finishTimeMs: r.finishTimeMs,
        gapMs: i === 0 ? 0 : Math.round(Math.max(0, (r.finishTimeMs || totalTimeMs + i * 1850) - totalTimeMs)),
      })),
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.running = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.resizeObserver.disconnect();
    this.opts.audio.updateTelemetry(0, 0, false, false, false);

    for (const r of this.racers) r.handle.dispose();
    this.sky.dispose();
    this.envMap?.dispose();
    this.sparkPool.points.geometry.dispose();
    this.smokePool.points.geometry.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}
