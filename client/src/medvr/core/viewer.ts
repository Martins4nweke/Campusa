// The MedVR 3D viewer: one Three.js scene with five switchable layers, a picture-in-picture pane
// for biochemistry, Layer 5 overlays and an orbit camera. It renders whatever ViewState it is given,
// so the same class serves the lecturer and every student.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { AtlasScene } from './atlas';
import { layoutLabels, type LabelBox } from './labelLayout';
import { applyOverlayVisibility, buildOverlay, type OverlayLabel } from './overlays';
import { LAYER_KEYS, defaultLayers, playValues, type AssetRef, type AtlasView, type Concept, type LayerKey, type PlayValues, type Readout, type ViewState, type Vec3 } from './types';

/** What a procedural builder returns. Builders let us ship placeholder anatomy before real models exist. */
export interface BuiltAsset {
  object: THREE.Object3D;
  /** Physiology animation; t is seconds since play started. */
  animate?: (t: number) => void;
  /** Medicine layer: switch the pathological state on or off. */
  setPathology?: (on: boolean) => void;
  /** Anatomy atlas: the structures, so the lab can answer questions about them. */
  atlas?: AtlasScene;
  /** Objects that carry a label (userData.label), such as moving arrows; shown in the margins like overlay labels. */
  labels?: THREE.Object3D[];
  /** Playable concepts: apply the control values (sliders, toggles, choices). Called on every state change. */
  setControls?: (values: PlayValues) => void;
  /** Playable concepts: the live numbers for the current pose. */
  readouts?: () => Readout[];
}

export type ProceduralBuilder = (params: Record<string, number | string | boolean>) => BuiltAsset | Promise<BuiltAsset>;
export type ProceduralRegistry = Record<string, ProceduralBuilder>;

export interface ViewerOptions {
  registry?: ProceduralRegistry;
  /** Resolve a GLB url (e.g. a signed storage URL). Defaults to the url as given. */
  resolveUrl?: (url: string) => string | Promise<string>;
  background?: number;
}

interface LabelEls {
  el: HTMLDivElement;
  line: SVGLineElement;
  dot: SVGCircleElement;
  w: number;
  h: number;
}

interface LoadedLayer {
  group: THREE.Group;
  assets: BuiltAsset[];
  overlays?: THREE.Group;
}

/** An object is shown when it and every parent above it is visible. */
function shown(o: THREE.Object3D | null): boolean {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

export class MedVRViewer {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private renderer: THREE.WebGLRenderer;
  private labelLayer: HTMLDivElement;
  private labelSvg: SVGSVGElement;
  private labelEls = new Map<THREE.Object3D, LabelEls>();
  private localLabels?: boolean;
  private smallLabels = false;
  private labelW = 0;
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
  private localAtlas?: Partial<AtlasView>;
  private pickListeners = new Set<(name: string | undefined) => void>();
  private flight?: { from: THREE.Vector3; to: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3; start: number };
  private loader2 = this.loader.setMeshoptDecoder(MeshoptDecoder);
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

    // Arrow labels live in the side margins, joined to their arrows by thin lines (never on the anatomy).
    this.labelLayer = document.createElement('div');
    this.labelLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;';
    this.labelSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.labelSvg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;');
    this.labelLayer.appendChild(this.labelSvg);
    container.appendChild(this.labelLayer);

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

    // A tap or click (not a drag) on the anatomy names the structure under it.
    let down: { x: number; y: number; t: number } | undefined;
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
    dom.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || performance.now() - down.t > 600) return;
      down = undefined;
      const atlas = this.atlas();
      if (!atlas || !this.pickListeners.size) return;
      const r = dom.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
      const name = atlas.pick(ray);
      for (const fn of this.pickListeners) fn(name);
    });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.loop();
  }

  /** A viewer's own choice to show or hide labels (students); undefined follows the shared view state. */
  setLocalLabels(on: boolean | undefined) {
    this.localLabels = on;
  }

  /** The atlas of the current concept, if it has one. */
  atlas(): AtlasScene | undefined {
    for (const a of this.layers.get('anatomy')?.assets ?? []) if (a.atlas) return a.atlas;
    return undefined;
  }

  /** Fires with the structure name when the user taps the atlas (undefined: tapped empty space). */
  onPick(fn: (name: string | undefined) => void) {
    this.pickListeners.add(fn);
    return () => this.pickListeners.delete(fn);
  }

  /** A student's own focus in the atlas (tap to name); undefined follows the lecturer. */
  setLocalAtlas(patch: Partial<AtlasView> | undefined) {
    this.localAtlas = patch;
    this.applyState();
  }

  /** Move the camera smoothly to frame some atlas structures (keeps the current viewing direction). */
  frameStructures(names: string[], look?: [number, number, number], margin = 1) {
    const sphere = this.atlas()?.sphereOf(names);
    if (!sphere) return;
    // look: the direction from the structures to the camera (e.g. [0, -1, 0] = from below); default keeps the view.
    const dir = look ? new THREE.Vector3(...look).normalize() : this.camera.position.clone().sub(this.controls.target).normalize();
    const dist = Math.max(0.12, (sphere.radius / Math.sin(((this.camera.fov / 2) * Math.PI) / 180)) * 0.92 * margin);
    this.flight = {
      from: this.camera.position.clone(),
      to: sphere.center.clone().add(dir.multiplyScalar(dist)),
      fromT: this.controls.target.clone(),
      toT: sphere.center.clone(),
      start: performance.now(),
    };
  }

  /** Zoom in (factor below 1) or out (above 1) towards the point being looked at. */
  zoomBy(factor: number) {
    const t = this.controls.target;
    const to = this.camera.position.clone().sub(t).multiplyScalar(factor);
    if (to.length() < 0.03 || to.length() > 8) return;
    this.flight = { from: this.camera.position.clone(), to: t.clone().add(to), fromT: t.clone(), toT: t.clone(), start: performance.now() };
  }

  /** Fly back to a given camera (e.g. the concept's starting view). */
  flyTo(camera: { position: Vec3; target: Vec3 }) {
    this.flight = {
      from: this.camera.position.clone(),
      to: new THREE.Vector3(...camera.position),
      fromT: this.controls.target.clone(),
      toT: new THREE.Vector3(...camera.target),
      start: performance.now(),
    };
  }

  /** Frame the whole atlas region (e.g. after showing both sides). */
  frameAtlas() {
    const a = this.atlas();
    if (!a) return;
    const box = new THREE.Box3().setFromObject(a.object);
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const dist = (sphere.radius / Math.sin(((this.camera.fov / 2) * Math.PI) / 180)) * 0.85;
    this.flight = { from: this.camera.position.clone(), to: sphere.center.clone().add(dir.multiplyScalar(dist)), fromT: this.controls.target.clone(), toT: sphere.center.clone(), start: performance.now() };
  }

  /** The live numbers of a playable concept (empty for other views). */
  readouts(): Readout[] {
    const out: Readout[] = [];
    for (const l of this.layers.values()) for (const a of l.assets) if (a.readouts) out.push(...a.readouts());
    return out;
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
            a.labels?.forEach((o) => this.addLabel(o));
            this.applyMaterials(key, a.object, spec.highlights ?? []);
          }),
        );
      }
      if (spec.overlays?.length) {
        loaded.overlays = new THREE.Group();
        loaded.overlays.name = `overlays:${key}`;
        for (const o of spec.overlays) {
          const obj = buildOverlay(o);
          loaded.overlays.add(obj);
          this.addLabel(obj);
        }
        this.scene.add(loaded.overlays);
      }
    }
    this.loading = Promise.all(jobs).then(() => undefined);
    await this.loading;
    this.applyState();
  }

  private async buildAsset(ref: AssetRef): Promise<BuiltAsset> {
    if (ref.kind === 'procedural' && ref.key === 'atlas') {
      const atlas = new AtlasScene(String(ref.params?.base ?? '/medvr/atlas'), String(ref.params?.region), this.loader2, this.labelLayer);
      await atlas.ready;
      return { object: atlas.object, atlas };
    }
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
    // while a prediction is open the answer stays hidden (no roll or slide arrows, no contact trails)
    const controls = this.concept?.play ? { ...playValues(this.concept, s), hideAnswer: Boolean(s.predict && !s.predict.revealed) } : undefined;
    for (const key of LAYER_KEYS) {
      const l = this.layers.get(key);
      if (!l) continue;
      if (controls) for (const a of l.assets) a.setControls?.(controls);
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
    const atlas = this.atlas();
    if (atlas) atlas.setView(this.localAtlas && s.atlas ? { ...s, atlas: { ...s.atlas, ...this.localAtlas } } : s);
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
    if (this.flight) {
      const k = Math.min(1, (now - this.flight.start) / 700);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      this.camera.position.lerpVectors(this.flight.from, this.flight.to, e);
      this.controls.target.lerpVectors(this.flight.fromT, this.flight.toT, e);
      if (k >= 1) {
        this.flight = undefined;
        this.controls.update();
        this.emit();
      }
    }
    this.controls.update();
    this.render();
    const atlas = this.atlas();
    if (atlas) atlas.frame(this.camera, this.container.clientWidth, this.container.clientHeight, now, (this.localLabels ?? this.state.labels) !== false);
    const dt = now - (this.lastFrame || now);
    this.lastFrame = now;
    if (dt > 0) this.fps = this.fps * 0.95 + (1000 / dt) * 0.05;
  };
  private lastFrame = 0;

  private addLabel(obj: THREE.Object3D) {
    const info = obj.userData.label as OverlayLabel | undefined;
    if (!info) return;
    const el = document.createElement('div');
    el.textContent = info.text;
    el.style.cssText =
      'position:absolute;left:0;top:0;max-width:min(190px,26%);font:600 12px/1.25 system-ui,sans-serif;color:#fff;' +
      'padding:3px 7px;border-radius:6px;white-space:normal;box-sizing:border-box;' +
      (info.ghost ? `background:rgba(15,31,34,0.9);border:1.5px dashed ${info.color};` : `background:${info.color};`);
    this.labelLayer.appendChild(el);
    const ns = 'http://www.w3.org/2000/svg';
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('stroke', info.color);
    line.setAttribute('stroke-width', '1.25');
    if (info.ghost) line.setAttribute('stroke-dasharray', '4 3');
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('r', '2.5');
    dot.setAttribute('fill', info.color);
    this.labelSvg.append(line, dot);
    this.labelEls.set(obj, { el, line, dot, w: 0, h: 0 });
  }

  private removeLabel(obj: THREE.Object3D) {
    const e = this.labelEls.get(obj);
    if (!e) return;
    e.el.remove();
    e.line.remove();
    e.dot.remove();
    this.labelEls.delete(obj);
  }

  /** Stack visible labels in the side margins and draw a line from each to its arrow. */
  private placeLabels(w: number, h: number, reserveRight: number) {
    const boxes: LabelBox[] = [];
    const byId = new Map<string, LabelEls>();
    const v = new THREE.Vector3();
    // Narrow views (phones): smaller labels, so they stay in the margins.
    const small = w < 560;
    // Labels wrap to the view's width, so measure them again whenever it changes (e.g. slides put beside the model).
    if (w !== this.labelW) {
      this.labelW = w;
      for (const e of this.labelEls.values()) e.w = 0;
    }
    if (small !== this.smallLabels) {
      this.smallLabels = small;
      for (const e of this.labelEls.values()) {
        e.el.style.fontSize = small ? '10.5px' : '12px';
        e.el.style.maxWidth = small ? '104px' : 'min(190px,26%)';
        e.w = 0; // measure again
      }
    }
    const labelsOn = this.localLabels ?? this.state.labels !== false;
    for (const [obj, e] of this.labelEls) {
      let visible = labelsOn && shown(obj);
      if (visible) {
        const info = obj.userData.label as OverlayLabel;
        const live = info.dynamic?.();
        if (live && live !== e.el.textContent) {
          e.el.textContent = live;
          e.w = 0;
        }
        obj.updateWorldMatrix(true, false);
        v.copy(info.anchor).applyMatrix4(obj.matrixWorld).project(this.camera);
        visible = v.z < 1 && Math.abs(v.x) <= 1.2 && Math.abs(v.y) <= 1.2;
        if (visible) {
          if (!e.w) {
            e.el.style.display = 'block';
            e.w = e.el.offsetWidth;
            e.h = e.el.offsetHeight;
          }
          const id = obj.uuid;
          boxes.push({ id, ax: ((v.x + 1) / 2) * w, ay: ((1 - v.y) / 2) * h, w: e.w, h: e.h });
          byId.set(id, e);
        }
      }
      if (!visible) {
        e.el.style.display = 'none';
        e.line.style.display = 'none';
        e.dot.style.display = 'none';
      }
    }
    // A crowded view on a phone (e.g. the side-by-side comparison) would bury the model under labels:
    // hide them unless this viewer chose to show them. The colour key beside the model still explains the arrows.
    if (small && boxes.length > 7 && this.localLabels !== true) {
      for (const b of boxes) {
        const e = byId.get(b.id)!;
        e.el.style.display = e.line.style.display = e.dot.style.display = 'none';
      }
      return;
    }
    for (const p of layoutLabels(boxes, w, h, { right: reserveRight })) {
      const e = byId.get(p.id)!;
      e.el.style.display = 'block';
      e.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      e.line.style.display = e.dot.style.display = '';
      e.line.setAttribute('x1', String(p.lx));
      e.line.setAttribute('y1', String(p.ly));
      e.line.setAttribute('x2', String(p.ax));
      e.line.setAttribute('y2', String(p.ay));
      e.dot.setAttribute('cx', String(p.ax));
      e.dot.setAttribute('cy', String(p.ay));
    }
  }

  private render() {
    const r = this.renderer;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    r.setViewport(0, 0, w, h);
    r.setScissorTest(false);
    r.render(this.scene, this.camera);
    const bio = this.layers.get('biochemistry');
    const bioOn = Boolean(bio && this.state.layers.biochemistry);
    const pw = Math.round(Math.min(w * 0.34, 260));
    const ph = Math.round(pw * 0.75);
    const pad = 12;
    this.placeLabels(w, h, bioOn ? ph + pad * 2 : 0);
    if (bioOn) {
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
    for (const l of this.layers.values()) for (const a of l.assets) a.atlas?.dispose();
    this.localAtlas = undefined;
    for (const l of this.layers.values()) {
      l.group.removeFromParent();
      l.overlays?.removeFromParent();
      l.overlays?.children.forEach((o) => this.removeLabel(o));
      l.assets.forEach((a) => a.labels?.forEach((o) => this.removeLabel(o)));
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
    this.labelLayer.remove();
  }
}
