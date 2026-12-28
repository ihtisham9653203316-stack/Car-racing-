import * as THREE from 'three';
import type { BiomeDef } from '../shared/types';

export interface SkySystem {
  skyMesh: THREE.Mesh;
  godRaysGroup: THREE.Group;
  sunDirection: THREE.Vector3;
  update: (elapsed: number, cameraPos: THREE.Vector3, godRaysEnabled: boolean) => void;
  buildEnvMap: (renderer: THREE.WebGLRenderer) => THREE.Texture;
  dispose: () => void;
}

// Golden Evening Sky Shader with Rayleigh/Mie horizon glow, sun disc, and drifting layered fBM clouds
const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uSkyTop;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uTime;

  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(17.2, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);

    // Rich sunset horizon-to-zenith gradient
    vec3 col = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.24, h));
    col = mix(col, uSkyTop, smoothstep(0.18, 0.78, h));

    // Mie warm scattering halo toward sun
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    col += uSunColor * pow(sunDot, 5.0) * 0.42;
    col += uSunColor * pow(sunDot, 36.0) * 0.55;
    col += vec3(1.0, 0.96, 0.88) * smoothstep(0.9985, 0.9996, sunDot) * 2.2;

    // Drifting golden evening cloud strata
    if (dir.y > 0.025) {
      vec2 cloudUV = dir.xz / (dir.y + 0.16) * 1.4 + vec2(uTime * 0.012, uTime * 0.004);
      float n1 = fbm(cloudUV);
      float n2 = fbm(cloudUV * 2.1 - vec2(uTime * 0.008, 0.0));
      float cloud = smoothstep(0.47, 0.79, n1 * 0.72 + n2 * 0.28);
      float fade = smoothstep(0.025, 0.16, dir.y) * smoothstep(0.98, 0.35, dir.y);
      vec3 cloudBase = mix(vec3(0.42, 0.33, 0.38), uSunColor * 1.05, pow(sunDot, 2.0) * 0.85 + 0.18);
      col = mix(col, cloudBase, cloud * fade * 0.62);
    }

    // Subtle ground hemisphere reflection tint
    if (dir.y < 0.0) {
      col = mix(uSkyHorizon * 0.65, vec3(0.12, 0.14, 0.11), smoothstep(0.0, -0.35, dir.y));
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

// Volumetric God-Ray shaft shader behind trees and grandstands
const RAY_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RAY_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;
  void main() {
    float across = sin(vUv.x * 3.14159265);
    across = pow(max(across, 0.0), 2.4);
    float along = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
    float shimmer = 0.78 + 0.22 * sin(uTime * 0.8 + uSeed + vUv.x * 6.0);
    float alpha = across * along * shimmer * 0.18;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export function createSkyAndGodRays(biome: BiomeDef): SkySystem {
  const sunDirection = new THREE.Vector3(
    Math.cos(biome.sunAzimuth) * Math.cos(biome.sunElevation),
    Math.sin(biome.sunElevation),
    Math.sin(biome.sunAzimuth) * Math.cos(biome.sunElevation),
  ).normalize();

  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSkyTop: { value: new THREE.Color(biome.skyTop) },
      uSkyMid: { value: new THREE.Color(biome.skyMid) },
      uSkyHorizon: { value: new THREE.Color(biome.skyHorizon) },
      uSunColor: { value: new THREE.Color(biome.sunColor) },
      uSunDir: { value: sunDirection.clone() },
      uTime: { value: 0 },
    },
  });

  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -100;

  // Volumetric God-Ray fan emanating from behind the distant stands/trees in sun direction
  const godRaysGroup = new THREE.Group();
  const rayMats: THREE.ShaderMaterial[] = [];
  const rayGeo = new THREE.PlaneGeometry(58, 290);
  const rayCount = 7;

  for (let i = 0; i < rayCount; i++) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: RAY_VERT,
      fragmentShader: RAY_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(biome.sunColor) },
        uTime: { value: 0 },
        uSeed: { value: i * 1.9 },
      },
    });
    rayMats.push(mat);
    const mesh = new THREE.Mesh(rayGeo, mat);
    const spread = (i - (rayCount - 1) / 2) * 0.21;
    mesh.rotation.z = spread;
    mesh.position.set(Math.sin(spread) * 65, -45, 0);
    godRaysGroup.add(mesh);
  }

  const update = (elapsed: number, cameraPos: THREE.Vector3, godRaysEnabled: boolean) => {
    skyMat.uniforms.uTime.value = elapsed;
    skyMesh.position.copy(cameraPos);

    godRaysGroup.visible = godRaysEnabled;
    if (godRaysEnabled) {
      // Anchor god rays along the sun vector behind the treeline & grandstands
      godRaysGroup.position
        .copy(cameraPos)
        .addScaledVector(sunDirection, 380);
      godRaysGroup.lookAt(cameraPos);
      for (const m of rayMats) m.uniforms.uTime.value = elapsed;
    }
  };

  // Capture procedural sky shader into PMREM cubemap so glossy car paint reflects the golden sky & clouds!
  const buildEnvMap = (renderer: THREE.WebGLRenderer): THREE.Texture => {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), skyMat.clone());
    envScene.add(envSky);

    // Subtle warm sunlit ground bounce card
    const groundDisc = new THREE.Mesh(
      new THREE.CircleGeometry(38, 20),
      new THREE.MeshBasicMaterial({ color: biome.groundColor }),
    );
    groundDisc.rotation.x = -Math.PI / 2;
    groundDisc.position.y = -12;
    envScene.add(groundDisc);

    // Overhead studio fill strip for sculpted clearcoat highlights along sidepods
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 4),
      new THREE.MeshBasicMaterial({ color: '#FFF6E0', side: THREE.DoubleSide }),
    );
    strip.position.set(0, 18, 0);
    strip.rotation.x = Math.PI / 2;
    envScene.add(strip);

    const rt = pmrem.fromScene(envScene, 0.035);
    envSky.geometry.dispose();
    (envSky.material as THREE.Material).dispose();
    groundDisc.geometry.dispose();
    (groundDisc.material as THREE.Material).dispose();
    strip.geometry.dispose();
    (strip.material as THREE.Material).dispose();
    pmrem.dispose();
    return rt.texture;
  };

  const dispose = () => {
    skyMesh.geometry.dispose();
    skyMat.dispose();
    rayGeo.dispose();
    for (const m of rayMats) m.dispose();
  };

  return { skyMesh, godRaysGroup, sunDirection, update, buildEnvMap, dispose };
}
