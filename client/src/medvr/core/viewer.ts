// The MedVR 3D viewer: one Three.js scene with five switchable layers, a picture-in-picture pane
// for biochemistry, Layer 5 overlays and an orbit camera. It renders whatever ViewState it is given,
// so the same class serves the lecturer and every student.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { applyOverlayVisibility, buildOverlay } from './overlays';
import { LAYER_KEYS, defaultLayers, type AssetRef, type Concept, type LayerKey, type ViewState, type Vec3 } from './types';

/** What a procedural builder returns. Builders let us ship placeholder anatomy before real models exist. */
export interface BuiltAsset {
  object: THREE.Object3D;
  /** Physiology animation; t is seconds since play started. */
  animate?: (t: number) => void;
  /** Medicine layer: switch the pathological state on or off. */
  setPathology?: (on: boolean) => void;
}

export type ProceduralBuilder = (params: Record<string, number | string | boolean>) => BuiltAsset | Promise<BuiltAsset>;
export type ProceduralRegistry = Record<string, ProceduralBuilder>;

export interface ViewerOptions {
  registry?: ProceduralRegistry;
  /** Resolve a GLB url (e.g. a signed storage URL). Defaults to the url as given. */
  resolveUrl?: (url: string) => string | Promise<string>;
  background?: number;
}

interface LoadedLayer {
  group: THREE.Group;
  assets: BuiltAsset[];
  overlays?: THREE.Group;
}

export class MedVRViewer {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private renderer: THREE.WebGLRenderer;
  private labels: CSS2DRenderer;
  private pipScene = new THREE.Scene();
  private pipCamera = new THREE.PerspectiveCamera(40, 1, 0.01, 10);
  private layers = new Map<LayerKey, LoadedLayer>();
  private concept?: Concept;
  private state: ViewState;
  private playStart = 0;
  private raf = 0;
  private ro: ResizeObserver;
  private loader = new GLTFLoader();
  private listeners = new Set<(s: ViewState) => void>();
  private applyingRemote = false;
  private loading?: Promise<void>;
  fps = 60;

  constructor(private container: HTMLElement, private opts: ViewerOptions = {}) {
    const bg = opts.background ?? 0x0f1f22;
    this.scene.background = new THREE.Color(bg);
    this.pipScene.background = new THREE.Color(0x14262a);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
    this.camera.position.set(0.6, 0.3, 0.9);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setScissorTest(false);
    container.style.position = container.style.position || 'relative';
    container.appendChild(this.renderer.domElement);

    this.labels = new CSS2DRenderer();
    this.labels.domElement.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    container.appendChild(this.labels.domElement);

    for (const s of [this.scene, this.pipScene]) {
      s.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.6));
      const d = new THREE.DirectionalLight(0xffffff, 1.4);
      d.position.set(1, 2, 1.5);
      s.add(d);
    }
    this.pipCamera.position.set(0, 0, 0.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.addEventListener('change', () => {
      if (!this.applyingRemote) this.emit();
    });

    this.state = {
      conceptId: '',
      layers: defaultLayers(),
      opacity: 1,
      playing: false,
      camera: { position: [0.6, 0.3, 0.9], target: [0, 0, 0] },
    };

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.loop();
  }

  /** Fires when the local user changes the view (used by the lecturer to publish). */
  onChange(fn: (s: ViewState) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getState(): ViewState {
    const p = this.camera.position;
    const t = this.controls.target;
    return {
      ...this.state,
      layers: { ...this.state.layers },
      camera: { position: [p.x, p.y, p.z], target: [t.x, t.y, t.z] },
    };
  }

  private emit() {
    const s = this.getState();
    for (const fn of this.listeners) fn(s);
  }

  /** Load a concept's assets for all its layers. Call before class for every concept to cache them. */
  async loadConcept(concept: Concept) {
    if (this.concept?.id === concept.id) return;
    this.clear();
    this.concept = concept;
    const jobs: Promise<void>[] = [];
    for (const key of LAYER_KEYS) {
      const spec = concept.layers[key];
      if (!spec) continue;
      const group = new THREE.Group();
      group.name = `layer:${key}`;
      const loaded: LoadedLayer = { group, assets: [] };
      this.layers.set(key, loaded);
      (key === 'biochemistry' ? this.pipScene : this.scene).add(group);
      for (const ref of spec.assets ?? []) {
        jobs.push(
          this.buildAsset(ref).then((a) => {
            group.add(a.object);
            loaded.assets.push(a);
            this.applyMaterials(key, a.object, spec.highlights ?? []);
          }),
        );
      }
      if (spec.overlays?.length) {
        loaded.overlays = new THREE.Group();
        loaded.overlays.name = `overlays:${key}`;
        for (const o of spec.overlays) loaded.overlays.add(buildOverlay(o));
        this.scene.add(loaded.overlays);
      }
    }
    this.loading = Promise.all(jobs).then(() => undefined);
    await this.loading;
    this.applyState();
  }

  private async buildAsset(ref: AssetRef): Promise<BuiltAsset> {
    if (ref.kind === 'procedural') {
      const b = this.opts.registry?.[ref.key];
      if (!b) throw new Error(`No procedural builder registered for "${ref.key}"`);
      return b(ref.params ?? {});
    }
    const url = await (this.opts.resolveUrl?.(ref.url) ?? ref.url);
    const gltf = await this.loader.loadAsync(url);
    const mixer = gltf.animations.length ? new THREE.AnimationMixer(gltf.scene) : undefined;
    const actions = mixer ? gltf.animations.map((c) => mixer.clipAction(c)) : [];
    actions.forEach((a) => a.play());
    let last = 0;
    return {
      object: gltf.scene,
      animate: mixer
        ? (t) => {
            mixer.update(Math.max(0, t - last));
            last = t;
          }
        : undefined,
    };
  }

  private applyMaterials(key: LayerKey, obj: THREE.Object3D, highlights: string[]) {
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mats = (Array.isArray(o.material) ? o.material : [o.material]).map((m: THREE.Material) => m.clone());
      for (const m of mats) {
        if (key === 'anatomy') {
          m.transparent = true;
          m.userData.anatomy = true;
        }
        if (highlights.includes(o.name) && 'emissive' in m) {
          (m as THREE.MeshStandardMaterial).emissive = new THREE.Color(0xf59e0b);
          (m as THREE.MeshStandardMaterial).emissiveIntensity = 0.6;
        }
      }
      o.material = Array.isArray(o.material) ? mats : mats[0];
    });
  }

  /** Apply a full view state (from the lecturer, or from local UI). */
  async setState(next: ViewState, opts: { remote?: boolean; concept?: Concept } = {}) {
    if (opts.concept && opts.concept.id !== this.concept?.id) await this.loadConcept(opts.concept);
    const wasPlaying = this.state.playing;
    this.state = { ...next, layers: { ...next.layers } };
    if (next.playing && !wasPlaying) this.playStart = performance.now();
    this.applyingRemote = Boolean(opts.remote);
    this.camera.position.set(...(next.camera.position as Vec3));
    this.controls.target.set(...(next.camera.target as Vec3));
    this.controls.update();
    this.applyingRemote = false;
    this.applyState();
    if (!opts.remote) this.emit();
  }

  /** Change part of the state locally (layer toggle, opacity, play) and notify listeners. */
  update(patch: Partial<Omit<ViewState, 'camera' | 'conceptId'>>) {
    const s = this.getState();
    void this.setState({ ...s, ...patch, layers: { ...s.layers, ...(patch.layers ?? {}) } });
  }

  private applyState() {
    const s = this.state;
    const pathology = s.layers.medicine;
    for (const key of LAYER_KEYS) {
      const l = this.layers.get(key);
      if (!l) continue;
      // Pathology modifiers act on anatomy, so medicine assets show only when the layer is on,
      // while setPathology is called on every asset of every layer.
      l.group.visible = s.layers[key];
      for (const a of l.assets) a.setPathology?.(pathology);
      if (l.overlays) applyOverlayVisibility(l.overlays, s.layers[key], pathology);
    }
    // When movement is not playing, every model returns to its resting pose (time 0),
    // so a paused abduction never leaves the arm hanging mid-air under the force arrows.
    if (!(s.playing && s.layers.physiology)) {
      for (const [key, l] of this.layers) if (key !== 'biochemistry') for (const a of l.assets) a.animate?.(0);
    }
    const anatomy = this.layers.get('anatomy');
    anatomy?.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m.userData.anatomy) continue;
        const base = (m.userData.baseOpacity ??= m.opacity);
        m.opacity = base * s.opacity;
        m.depthWrite = m.opacity > 0.95; // see-through parts must not hide what lies behind them
      }
    });
  }

  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const t = (now - this.playStart) / 1000;
    if (this.state.playing && this.state.layers.physiology) {
      for (const l of this.layers.values()) for (const a of l.assets) a.animate?.(t);
    }
    // Biochemistry runs continuously in its own pane when switched on.
    if (this.state.layers.biochemistry) {
      for (const a of this.layers.get('biochemistry')?.assets ?? []) a.animate?.(now / 1000);
    }
    this.controls.update();
    this.render();
    const dt = now - (this.lastFrame || now);
    this.lastFrame = now;
    if (dt > 0) this.fps = this.fps * 0.95 + (1000 / dt) * 0.05;
  };
  private lastFrame = 0;

  private render() {
    const r = this.renderer;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    r.setViewport(0, 0, w, h);
    r.setScissorTest(false);
    r.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
    const bio = this.layers.get('biochemistry');
    if (bio && this.state.layers.biochemistry) {
      const pw = Math.round(Math.min(w * 0.34, 260));
      const ph = Math.round(pw * 0.75);
      const pad = 12;
      r.setScissorTest(true);
      r.setScissor(w - pw - pad, pad, pw, ph);
      r.setViewport(w - pw - pad, pad, pw, ph);
      this.pipCamera.aspect = pw / ph;
      this.pipCamera.updateProjectionMatrix();
      r.render(this.pipScene, this.pipCamera);
      r.setScissorTest(false);
    }
  }

  private clear() {
    for (const l of this.layers.values()) {
      l.group.removeFromParent();
      l.overlays?.removeFromParent();
      l.overlays?.traverse((o) => {
        if ('element' in o && o.element instanceof HTMLElement) o.element.remove();
      });
      l.group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        }
      });
    }
    this.layers.clear();
    this.concept = undefined;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.clear();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labels.domElement.remove();
  }
}
