import * as THREE from 'three';
import { BIOMES } from '../shared/trackGen';
import type { CarCustomization } from '../shared/types';
import { createOpenWheelCar, type OpenWheelCarHandle } from './carModel';
import { createSkyAndGodRays, type SkySystem } from './skyAndEffects';

function isSoftwareWebGl(): boolean {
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

export class GarageShowroom {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private sky: SkySystem;
  private envMap: THREE.Texture;
  private carHandle: OpenWheelCarHandle | null = null;
  private turntable: THREE.Group;
  private frameId = 0;
  private disposed = false;
  private isSoftGl: boolean;
  private orbitYaw = 0.65;
  private dragging = false;
  private lastX = 0;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, initialCustomization: CarCustomization) {
    this.container = container;
    this.isSoftGl = isSoftwareWebGl();

    this.scene = new THREE.Scene();
    const w = container.clientWidth || 800;
    const h = container.clientHeight || 460;
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 200);
    this.camera.position.set(0, 2.25, 6.2);
    this.camera.lookAt(0, 0.48, 0);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Golden sky backdrop + reflections so paint finish changes shimmer immediately
    this.sky = createSkyAndGodRays(BIOMES[0]);
    this.scene.add(this.sky.skyMesh);
    this.envMap = this.sky.buildEnvMap(this.renderer);
    this.scene.environment = this.envMap;

    // Three-point studio lighting rig
    const key = new THREE.DirectionalLight('#FFE4B8', 2.4);
    key.position.set(6, 9, 5);
    key.castShadow = !this.isSoftGl;
    this.scene.add(key);

    const hemi = new THREE.HemisphereLight('#FDBA74', '#1E293B', 0.9);
    this.scene.add(hemi);

    const rim = new THREE.DirectionalLight('#93C5FD', 0.95);
    rim.position.set(-7, 5, -6);
    this.scene.add(rim);

    // Minimalist polished dark showroom turntable
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 28, 0.2, 48),
      new THREE.MeshStandardMaterial({ color: '#11161F', roughness: 0.42, metalness: 0.35 }),
    );
    floor.position.y = -0.14;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.turntable = new THREE.Group();
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(3.45, 3.6, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: '#1B222E', roughness: 0.28, metalness: 0.65 }),
    );
    pad.position.y = -0.07;
    pad.receiveShadow = true;
    this.turntable.add(pad);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.46, 0.03, 12, 64),
      new THREE.MeshBasicMaterial({ color: '#F59E0B' }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.01;
    this.turntable.add(ring);
    this.scene.add(this.turntable);

    this.updateCar(initialCustomization);

    // Drag to orbit horizontally
    this.renderer.domElement.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);

    this.resizeObserver = new ResizeObserver(() => this.onResize());
    this.resizeObserver.observe(container);

    this.tick();
  }

  public updateCar(customization: CarCustomization): void {
    if (this.carHandle) {
      this.turntable.remove(this.carHandle.group);
      this.carHandle.dispose();
    }
    this.carHandle = createOpenWheelCar(customization, this.renderer.capabilities.getMaxAnisotropy());
    this.carHandle.group.position.set(0, 0.0, 0);
    this.turntable.add(this.carHandle.group);
  }

  private onDown = (e: PointerEvent) => {
    this.dragging = true;
    this.lastX = e.clientX;
  };

  private onMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    this.lastX = e.clientX;
    this.orbitYaw += dx * 0.01;
  };

  private onUp = () => {
    this.dragging = false;
  };

  private onResize(): void {
    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 460;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private tick(): void {
    if (this.disposed) return;
    if (!this.dragging) {
      this.orbitYaw += this.isSoftGl ? 0.008 : 0.0038;
    }
    this.turntable.rotation.y = this.orbitYaw;
    this.sky.update(performance.now() * 0.001, this.camera.position, false);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftGl) {
      this.frameId = window.setTimeout(() => this.tick(), 120);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.renderer.domElement.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    this.resizeObserver.disconnect();
    this.carHandle?.dispose();
    this.sky.dispose();
    this.envMap.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}
