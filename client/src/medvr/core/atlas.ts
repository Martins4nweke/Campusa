// The anatomy atlas inside the 3D viewer: one body region, loaded system by system (bones, muscles,
// nerves...) only when switched on. It brings structures into focus (everything else fades back), shows a
// muscle's origin (red) and insertion (blue) on the bone, traces a nerve or vessel from its trunk with a
// moving pulse (the course is drawn on top, so it shows through muscle), and names structures:
//  - nerves and vessels: small names written along their own course;
//  - muscles, bones and ligaments: names in the side margins with thin lines, never on top of the anatomy.
// Labels never overlap and only the most useful ones are shown (bigger on screen first; zooming in
// reveals smaller branches). In focus, the parts of one muscle share one name (e.g. "Deltoid").

import * as THREE from 'three';
import { AtlasPoser, MUSCLE_MOTIONS, measureJoints, poseAt } from './atlasMotion';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { factFor, type AtlasStructure } from './atlasQuery';
import { layoutLabels, type LabelBox } from './labelLayout';
import { ATLAS_SYSTEMS, type AtlasSystem, type AtlasView, type ViewState } from './types';

type Course = [number, number, number][][];

interface Part {
  name: string;
  system: AtlasSystem | 'attach';
  depth?: 'superficial' | 'deep';
  muscle?: string; // attachment areas: which muscle
  kind?: 'origin' | 'insertion';
  meshes: THREE.Mesh[];
  center: THREE.Vector3;
  radius: number;
}

const BASE_OPACITY: Partial<Record<AtlasSystem, number>> = { fascia: 0.35, skin: 0.28, dermatome: 0.82, cutaneous: 0.82 };
const LABEL_COLOUR: Record<string, string> = {
  bone: '#f3e9d2', muscle: '#ffd4cc', ligament: '#d4e4f2', fascia: '#eeeeee',
  nerve: '#ffe08a', artery: '#ff9c9c', vein: '#a9c4ff', dermatome: '#f2f2f2', cutaneous: '#f2f2f2',
};
const PULSE_COLOUR: Record<string, number> = { nerve: 0xfff3b0, artery: 0xffb3b3, vein: 0xbcd2ff };
const COURSE_COLOUR: Record<string, number> = { nerve: 0xffd84d, artery: 0xff4d4d, vein: 0x5b8cff };
const MARGIN_LINE: Record<string, string> = { bone: '#cfc3a6', muscle: '#e08a80', ligament: '#9fb8cf', fascia: '#bbbbbb', landmark: '#3ad6f0', dermatome: '#e6e6e6', cutaneous: '#e6e6e6' };

/** A named bony landmark: a point on the bone's surface (from the exporter). */
export interface Landmark {
  name: string;
  at: [number, number, number];
  bone: string;
  side?: 'r' | 'l';
}

const short = (name: string) => name.replace(/ muscles?\b/i, '').replace(/ \((left|right)\)$/, '');

export class AtlasScene {
  readonly object = new THREE.Group();
  private parts = new Map<string, Part>();
  private loaded = new Map<AtlasSystem | 'attach', Promise<void>>();
  private paths: Record<string, Course> = {};
  private index: AtlasStructure[] = [];
  private landmarkList: Landmark[] = [];
  private marks: { lm: Landmark; mesh: THREE.Mesh; part: Part }[] = [];
  private marksKey = '';
  private skinHidden = false;
  private view: AtlasView = { systems: [] };
  private opacity = 1;
  private labelLayer: HTMLDivElement;
  private labelPool: HTMLDivElement[] = [];
  private sidePool: { el: HTMLDivElement; line: SVGLineElement; dot: SVGCircleElement }[] = [];
  private svg: SVGSVGElement;
  private courseLines: THREE.Object3D[] = [];
  private pulses: { route: THREE.Vector3[]; lengths: number[]; total: number; dot: THREE.Mesh }[] = [];
  private frameNo = 0;
  private traceKey = '';
  // "Both sides": a mirror image of the right limb across the midline (x = 0), made on the device from the
  // same geometry and materials, so it costs no download and follows every focus and fade.
  private roots: THREE.Object3D[] = [];
  private mirror = new THREE.Group();
  private mirrorOf = new Map<THREE.Mesh, THREE.Mesh>();
  private seen = new Map<string, boolean>(); // can this structure be seen from the camera? (refreshed every few frames)
  private ray = new THREE.Raycaster();
  readonly ready: Promise<void>;
  // Muscle actions (atlasMotion.ts): the limb moves while the view plays.
  private poser?: AtlasPoser;
  private playing = false;
  /** Muscles of facial expression: only the muscle shortening in the current step stays bright. */
  private stepFocus?: RegExp;
  private playStart = 0;
  /** Where a paused movement stopped (seconds); 0 is the start. */
  private pauseT = 0;
  private motionCaption: HTMLDivElement;

  constructor(private base: string, private region: string, private loader: GLTFLoader, labelHost: HTMLElement) {
    this.object.name = `atlas:${region}`;
    this.mirror.name = 'atlas:mirror';
    this.mirror.scale.x = -1; // three.js flips the face winding for mirrored objects, so lighting stays correct
    this.mirror.visible = false;
    this.object.add(this.mirror);
    this.labelLayer = document.createElement('div');
    this.labelLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;');
    this.labelLayer.appendChild(this.svg);
    labelHost.appendChild(this.labelLayer);
    this.motionCaption = document.createElement('div');
    this.motionCaption.style.cssText =
      'position:absolute;left:50%;top:10px;transform:translateX(-50%);max-width:86%;padding:6px 12px;border-radius:8px;background:rgba(10,22,24,0.82);color:#fff;font:600 14px/1.35 system-ui,sans-serif;text-align:center;display:none;';
    this.labelLayer.appendChild(this.motionCaption);
    this.ready = Promise.all([
      fetch(`${base}/${region}/index.json`).then((r) => r.json()).then((j) => {
        this.index = j.structures as AtlasStructure[];
        this.landmarkList = (j.landmarks ?? []) as Landmark[];
      }),
      fetch(`${base}/${region}/paths.json`).then((r) => r.json()).then((j) => (this.paths = j as Record<string, Course>)),
    ]).then(() => undefined);
  }

  get structures() {
    return this.index;
  }

  get landmarks() {
    return this.landmarkList;
  }

  /** The direction to look from to see a landmark face on: from its bone's centre out through the point. */
  landmarkLook(names: string[]): [number, number, number] | undefined {
    const lms = this.landmarkList.filter((l) => names.includes(l.name));
    if (!lms.length) return undefined;
    const d = new THREE.Vector3();
    for (const l of lms) {
      const bone = this.parts.get(l.bone);
      if (bone?.radius) d.add(new THREE.Vector3(...l.at).sub(bone.center).normalize());
    }
    // Look from the side the landmark faces, kept near level (a view from far below or above is hard to read).
    d.y = 0;
    if (d.lengthSq() < 1e-4) d.set(0, 0, 1); // the landmark faces straight up or down: look from the front
    d.normalize();
    d.y = 0.25;
    return d.normalize().toArray() as [number, number, number];
  }

  /** Markers on the landmarks in the view (a small bright dot drawn over everything). */
  private buildMarks() {
    const names = this.view.landmarks ?? [];
    const key = names.join('|') + ':' + this.landmarkList.length + ':' + (this.view.lesionSite ?? '');
    if (key === this.marksKey) return;
    this.marksKey = key;
    for (const m of this.marks) {
      m.mesh.removeFromParent();
      m.mesh.geometry.dispose();
      (m.mesh.material as THREE.Material).dispose();
    }
    this.marks = [];
    const lms = this.landmarkList.filter((l) => names.includes(l.name));
    const two = new Set(lms.map((l) => l.name)).size < lms.length; // the same landmark on both sides
    for (const lm of lms) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.0035, 14, 10),
        new THREE.MeshBasicMaterial({ color: lm.name === this.view.lesionSite ? 0xff3b30 : 0x3ad6f0, transparent: true, depthTest: false }),
      );
      mesh.position.set(...lm.at);
      mesh.renderOrder = 11;
      this.object.add(mesh);
      const label = two && lm.side ? `${lm.name} (${lm.side === 'r' ? 'right' : 'left'})` : lm.name;
      const part: Part = { name: label, system: 'landmark' as unknown as AtlasSystem, meshes: [mesh], center: mesh.position.clone(), radius: 0.004 };
      this.marks.push({ lm, mesh, part });
    }
  }

  private load(system: AtlasSystem | 'attach') {
    let p = this.loaded.get(system);
    if (p) return p;
    // Systems this region does not have (e.g. organs in the head and neck after switching regions) are skipped.
    p = this.ready.then(() => (system === 'attach' || this.index.some((x) => x.system === system) ? this.loader.loadAsync(`${this.base}/${this.region}/${system}.glb`) : null)).then((gltf) => {
      if (!gltf) return;
      const root = gltf.scene;
      root.name = `atlas:${system}`;
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        // gltfpack keeps the named node (with its extras) as the parent of the mesh.
        let n: THREE.Object3D | null = o;
        while (n && !n.userData.medvr) n = n.parent;
        const info = n?.userData.medvr as { name: string; system: AtlasSystem | 'attach'; depth?: 'superficial' | 'deep'; muscle?: string; kind?: 'origin' | 'insertion' } | undefined;
        if (!info) return;
        const src = o.material as THREE.MeshStandardMaterial;
        const m = new THREE.MeshStandardMaterial({ color: src.color, roughness: src.roughness ?? 0.6, metalness: 0, transparent: true });
        if (/^cornea/i.test(info.name)) m.color = new THREE.Color(0x3a2a1f);
        if (info.system === 'skin' || info.system === 'dermatome' || info.system === 'cutaneous') m.side = THREE.DoubleSide; // seen from inside too (e.g. the back from the front) // the iris seen through it: shows where the eye looks
        if (info.system === 'attach') {
          m.polygonOffset = true;
          m.polygonOffsetFactor = -2;
          m.polygonOffsetUnits = -2;
        }
        o.material = m;
        o.userData.atlasName = info.name;
        let part = this.parts.get(info.name);
        if (!part) {
          part = { name: info.name, system: info.system, depth: info.depth, muscle: info.muscle, kind: info.kind, meshes: [], center: new THREE.Vector3(), radius: 0 };
          this.parts.set(info.name, part);
        }
        part.meshes.push(o);
      });
      this.object.add(root);
      this.roots.push(root);
      root.updateMatrixWorld(true);
      if (this.view.both) this.buildMirror();
      for (const part of this.parts.values()) {
        if (part.radius) continue;
        const box = new THREE.Box3();
        for (const mesh of part.meshes) box.expandByObject(mesh);
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        part.center.copy(sphere.center);
        part.radius = sphere.radius;
      }
      this.applyView();
    });
    this.loaded.set(system, p);
    return p;
  }

  private buildMirror() {
    for (const root of this.roots) {
      if (root.userData.mirrored) continue;
      root.userData.mirrored = true;
      const copy = root.clone(true); // shares geometry and materials with the original
      const a: THREE.Mesh[] = [];
      const b: THREE.Mesh[] = [];
      root.traverse((o) => o instanceof THREE.Mesh && a.push(o));
      copy.traverse((o) => o instanceof THREE.Mesh && b.push(o));
      a.forEach((m, i) => b[i] && this.mirrorOf.set(m, b[i]));
      this.mirror.add(copy);
    }
  }

  /** Resolves when these systems are loaded (e.g. before framing the camera on them). */
  ensure(systems: (AtlasSystem | 'attach')[]) {
    return Promise.all(systems.map((s) => this.load(s))).then(() => undefined);
  }

  /** Apply the shared view (systems, focus, peel, attachments, traced courses). */
  setView(s: ViewState) {
    this.view = s.atlas ?? this.view;
    const play = !!s.playing && !!this.view.action;
    this.pauseT = s.playT ?? 0;
    if (play && !this.playing) {
      this.playStart = performance.now() - this.pauseT * 1000; // carry on from where it was paused
      void this.load('bone'); // the joints are measured from the bones
    }
    this.playing = play;
    this.opacity = s.opacity;
    for (const sys of this.view.systems) void this.load(sys);
    if (this.view.both) this.buildMirror();
    this.mirror.visible = !!this.view.both;
    if (this.view.attach?.length) void this.load('attach');
    this.applyView();
    this.buildPulses();
    this.buildMarks();
  }

  private applyView() {
    const v = this.view;
    const focus = new Set(v.focus ?? []);
    const attach = new Set(v.attach ?? []);
    const on = new Set<string>(v.systems);
    const anyFocus = focus.size > 0;
    // With muscles in focus too (a root examined), the skin maps turn see-through so the muscles show.
    // The inner ear is deep inside the skull: everything else is almost clear so its parts can be seen.
    const deepFocus = anyFocus && [...focus].every((n) => /^(cochlea|vestibule|(anterior|lateral|posterior) semicircular canal|common crus|internal acoustic meatus) \(/i.test(n));
    const musclesInFocus = [...focus].some((n) => this.parts.get(n)?.system === 'muscle');
    const weak = new Set(v.weak ?? []);
    const numb = new Set(v.numb ?? []);
    for (const p of this.parts.values()) {
      let visible: boolean;
      let alpha: number;
      if (p.system === 'attach') {
        visible = attach.has(p.muscle ?? '');
        alpha = 1;
      } else {
        visible = on.has(p.system) || focus.has(p.name);
        if (v.peel && p.system === 'muscle' && p.depth === 'superficial' && !focus.has(p.name)) visible = false;
        alpha = BASE_OPACITY[p.system] ?? 1;
        if (deepFocus && !focus.has(p.name)) alpha = p.system === 'bone' ? 0.14 : 0.03;
        else if (anyFocus && !focus.has(p.name)) alpha = p.system === 'bone' ? (/^(sclera|cornea)/i.test(p.name) ? 1 : 0.45) : 0.1; // the eyes stay solid
        // While a course is traced, the muscle in focus is see-through so the nerve or vessel shows in it.
        if (anyFocus && focus.has(p.name) && v.trace?.length && p.system === 'muscle') alpha = 0.55;
        if (musclesInFocus && focus.has(p.name) && (p.system === 'dermatome' || p.system === 'cutaneous')) alpha = v.numb?.length ? 0.32 : 0.4;
        const quiet = !!this.stepFocus && focus.has(p.name) && p.system === 'muscle' && !this.stepFocus.test(p.name);
        if (quiet) alpha = 0.12;
      }
      for (const mesh of p.meshes) {
        mesh.visible = visible;
        const twin = this.mirrorOf.get(mesh);
        if (twin) twin.visible = visible;
        const m = mesh.material as THREE.MeshStandardMaterial;
        m.opacity = Math.min(1, alpha * (p.system === 'bone' || p.system === 'attach' ? 1 : this.opacity));
        m.depthWrite = m.opacity > 0.95;
        const lit = anyFocus && focus.has(p.name) && p.system !== 'bone' && !(this.stepFocus && p.system === 'muscle' && !this.stepFocus.test(p.name));
        // A lesion: paralysed muscles turn grey, numb skin turns red.
        if (!mesh.userData.baseColor) mesh.userData.baseColor = m.color.clone();
        const isWeak = weak.has(p.name);
        const isNumb = numb.has(p.name);
        m.color.copy(isWeak ? new THREE.Color(0x8d8f93) : isNumb ? new THREE.Color(0xd23c3c) : (mesh.userData.baseColor as THREE.Color));
        m.emissive.copy(lit && !isWeak ? m.color : new THREE.Color(0));
        m.emissiveIntensity = lit && !isWeak ? (isNumb ? 0.25 : 0.35) : 0;
      }
    }
  }

  /** A pulse that travels along each traced course, trunk first, so students can follow the route. */
  private buildPulses() {
    const key = (this.view.trace ?? []).join('|');
    if (key === this.traceKey) return;
    this.traceKey = key;
    for (const p of this.pulses) p.dot.removeFromParent();
    this.pulses = [];
    for (const o of this.courseLines) {
      o.removeFromParent();
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    }
    this.courseLines = [];
    const trace = this.view.trace ?? [];
    if (!trace.length) return;
    // The traced course, drawn over everything so it can be followed through muscle and bone.
    for (const name of trace) {
      const sys = this.index.find((s) => s.name === name)?.system ?? 'nerve';
      for (const seg of this.paths[name] ?? []) {
        if (seg.length < 2) continue;
        const curve = new THREE.CatmullRomCurve3(seg.map((c) => new THREE.Vector3(...c)));
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(curve, Math.min(120, seg.length * 6), 0.0013, 6, false),
          new THREE.MeshBasicMaterial({ color: COURSE_COLOUR[sys] ?? 0xffffff, transparent: true, opacity: 0.92, depthTest: false }),
        );
        tube.renderOrder = 9;
        this.object.add(tube);
        this.courseLines.push(tube);
      }
    }
    const route: THREE.Vector3[] = [];
    let system = 'nerve';
    for (const name of trace) {
      const course = this.paths[name]?.[0];
      if (!course || course.length < 2) continue;
      system = this.index.find((s) => s.name === name)?.system ?? system;
      let pts = course.map((c) => new THREE.Vector3(...c));
      if (route.length) {
        // Start each branch at the end nearest the route so far (paths are stored in either direction).
        const last = route[route.length - 1];
        if (pts[pts.length - 1].distanceTo(last) < pts[0].distanceTo(last)) pts = pts.reverse();
      }
      route.push(...pts);
    }
    if (route.length < 2) return;
    const lengths = [0];
    for (let i = 1; i < route.length; i++) lengths.push(lengths[i - 1] + Math.min(route[i].distanceTo(route[i - 1]), 0.05));
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.0045, 12, 8),
      new THREE.MeshBasicMaterial({ color: PULSE_COLOUR[system] ?? 0xffffff, transparent: true, depthTest: false }),
    );
    dot.renderOrder = 10;
    this.object.add(dot);
    this.pulses.push({ route, lengths, total: lengths[lengths.length - 1], dot });
  }

  /** Stage 80: does this view move by itself (a muscle's movement playing, or nerve pulses running)? */
  animating() {
    return this.playing || this.pulses.some((p) => p.total > 0);
  }

  /** Per frame: move pulses, place labels. */
  /** The muscle's actions: is there a movement to play for this muscle (id from atlasFacts)? */
  static hasMotion(action?: string) {
    return !!action && (MUSCLE_MOTIONS[action]?.motions.length ?? 0) > 0;
  }

  private moveFrame(now: number) {
    const motions = this.view.action ? MUSCLE_MOTIONS[this.view.action]?.motions ?? [] : [];
    const held = !this.playing && this.pauseT > 0; // paused part-way: hold that pose
    if ((!this.playing && !held) || !motions.length) {
      if (this.stepFocus) {
        this.stepFocus = undefined;
        this.applyView();
      }
      if (this.poser) this.poser.apply({});
      this.motionCaption.style.display = 'none';
      return false;
    }
    if (!this.poser) {
      const bones = this.parts.size ? [...this.parts.values()].filter((p) => p.system === 'bone') : [];
      if (!bones.length) return false; // bones still loading
      const joints = measureJoints(this.region, (n) => this.parts.get(n)?.meshes ?? []);
      this.poser = new AtlasPoser(
        joints,
        () => {
          const out: { mesh: THREE.Mesh; name: string; system: string }[] = [];
          for (const p of this.parts.values()) for (const mesh of p.meshes) out.push({ mesh, name: p.name, system: p.system });
          return out;
        },
        this.region,
      );
    }
    if (!this.poser.available) return false;
    const { pose, index } = poseAt(motions, held ? this.pauseT : (now - this.playStart) / 1000);
    const m = motions[index];
    this.poser.apply(pose, m);
    const step = m?.contract?.match;
    if (step?.source !== this.stepFocus?.source) {
      this.stepFocus = step;
      this.applyView();
    }
    const label = m ? `${m.label.charAt(0).toUpperCase()}${m.label.slice(1)}` : '';
    this.motionCaption.textContent = motions.length > 1 ? `${label}  (${index + 1} of ${motions.length})` : label;
    this.motionCaption.style.display = label ? 'block' : 'none';
    return true;
  }

  frame(camera: THREE.Camera, w: number, h: number, now: number, labelsOn: boolean) {
    // While a muscle's movement plays, names and traced courses (which stay where they were) are hidden.
    const moving = this.moveFrame(now);
    for (const l of this.courseLines) l.visible = !moving;
    // The skin maps are not attached to the moving bones: hidden while a movement plays, back when it stops.
    if (moving !== this.skinHidden) {
      this.skinHidden = moving;
      if (moving) {
        for (const p of this.parts.values()) if (p.system === 'skin' || p.system === 'dermatome' || p.system === 'cutaneous') for (const m of p.meshes) m.visible = false;
      } else this.applyView();
    }
    // Landmark markers keep about the same size on screen however close the camera is.
    const cam = new THREE.Vector3();
    camera.getWorldPosition(cam);
    for (const m of this.marks) {
      m.mesh.visible = !moving;
      const d = cam.distanceTo(m.mesh.getWorldPosition(new THREE.Vector3()));
      m.mesh.scale.setScalar(Math.min(4, Math.max(0.3, d * 2.6))); // about 6 px across
    }
    if (moving) {
      for (const p of this.pulses) p.dot.visible = false;
      if (this.frameNo++ % 2 === 0) this.placeLabels(camera, w, h, false);
      return;
    }
    for (const p of this.pulses) {
      if (p.total <= 0) continue;
      const d = ((now / 1000) * 0.12) % (p.total + 0.03); // about 12 cm per second, short rest at the end
      let i = 1;
      while (i < p.lengths.length - 1 && p.lengths[i] < d) i++;
      const seg = p.lengths[i] - p.lengths[i - 1] || 1;
      const t = Math.min(1, Math.max(0, (d - p.lengths[i - 1]) / seg));
      p.dot.position.lerpVectors(p.route[i - 1], p.route[i], t);
      p.dot.visible = d <= p.total;
    }
    if (++this.frameNo % 12 === 0) this.checkSeen(camera);
    if (this.frameNo % 2 === 0) this.placeLabels(camera, w, h, labelsOn);
  }

  /** A structure is named only if it can be seen: the first thing hit on the way to its centre is itself. */
  private checkSeen(camera: THREE.Camera) {
    const meshes: THREE.Object3D[] = [];
    for (const p of this.parts.values()) {
      if (p.system === 'attach') continue;
      for (const m of p.meshes) if (m.visible && (m.material as THREE.MeshStandardMaterial).opacity > 0.5) meshes.push(m);
    }
    const from = new THREE.Vector3();
    camera.getWorldPosition(from);
    for (const p of this.parts.values()) {
      if (p.system === 'attach' || !p.meshes[0]?.visible || this.paths[p.name]) continue;
      const dir = p.center.clone().sub(from);
      const dist = dir.length();
      this.ray.set(from, dir.normalize());
      this.ray.far = dist + p.radius;
      const hit = this.ray.intersectObjects(meshes, false)[0];
      this.seen.set(p.name, !hit || hit.object.userData.atlasName === p.name);
    }
  }

  private placeLabels(camera: THREE.Camera, w: number, h: number, labelsOn: boolean) {
    const mode = this.view.labels ?? 'key';
    const focus = new Set(this.view.focus ?? []);
    let usedCourse = 0;
    let usedSide = 0;
    if (labelsOn && mode !== 'off') {
      const small = w < 560;
      const v = new THREE.Vector3();
      const proj = (x: number, y: number, z: number) => {
        v.set(x, y, z).project(camera);
        return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, ok: v.z < 1 && Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.94 };
      };
      const courseMax = focus.size ? 10 : mode === 'all' ? (small ? 8 : 16) : small ? 3 : 6;
      const sideMax = focus.size ? 8 : mode === 'all' ? (small ? 8 : 18) : small ? 4 : 9;
      const minPx = mode === 'all' ? 30 : 70;
      const courses: { part: Part; text: string; score: number; x: number; y: number; angle: number; run: { x: number; y: number }[] }[] = [];
      const sides = new Map<string, { part: Part; text: string; score: number; x: number; y: number }>();
      for (const part of this.parts.values()) {
        if (part.system === 'attach' || part.system === 'skin' || !part.meshes[0]?.visible) continue;
        if (focus.size && !focus.has(part.name)) continue;
        const course = this.paths[part.name]?.[0];
        if (course && course.length >= 2) {
          // The name goes along the middle of the longest stretch of the course that is on screen.
          const pts = course.map((c) => proj(c[0], c[1], c[2]));
          let best: { from: number; to: number; len: number } = { from: 0, to: 0, len: 0 };
          let start = -1;
          let run = 0;
          for (let i = 0; i < pts.length; i++) {
            if (!pts[i].ok) {
              start = -1;
              run = 0;
              continue;
            }
            if (start < 0) {
              start = i;
              run = 0;
            } else run += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
            if (run > best.len) best = { from: start, to: i, len: run };
          }
          if (best.len < (focus.size ? 18 : minPx)) continue;
          // Walk to the middle of that stretch; the angle comes from a stretch around it.
          let acc = 0;
          let mid = best.from;
          for (let i = best.from + 1; i <= best.to; i++) {
            acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
            if (acc >= best.len / 2) {
              mid = i;
              break;
            }
          }
          const a = pts[Math.max(best.from, mid - 2)];
          const b = pts[Math.min(best.to, mid + 2)];
          let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
          if (angle > 90) angle -= 180;
          if (angle < -90) angle += 180;
          const m = pts[mid];
          const pm = pts[Math.max(best.from, mid - 1)];
          courses.push({ part, text: short(part.name), score: (focus.has(part.name) ? 1e6 : 0) + best.len, x: (m.x + pm.x) / 2, y: (m.y + pm.y) / 2, angle, run: pts.slice(best.from, best.to + 1) });
        } else {
          const c = proj(part.center.x, part.center.y, part.center.z);
          if (!c.ok) continue;
          if (!focus.has(part.name) && this.seen.get(part.name) === false) continue;
          v.copy(part.center).add(new THREE.Vector3(part.radius, 0, 0)).project(camera);
          const size = Math.abs(((v.x + 1) / 2) * w - c.x) * 2;
          if (!focus.size && size < minPx) continue;
          // In focus (and in "Main"), the parts of one muscle share one name.
          const fact = part.system === 'muscle' && mode !== 'all' ? factFor(part.name, this.region) : undefined;
          const text = fact ? fact.label.split(' (')[0] : short(part.name);
          const prev = sides.get(text);
          const score = (focus.has(part.name) ? 1e6 : 0) + size;
          if (!prev || score > prev.score) sides.set(text, { part, text, score, x: c.x, y: c.y });
        }
      }
      // Bony landmarks pointed out: always named, before anything else.
      for (const m of this.marks) {
        const c = proj(m.mesh.position.x, m.mesh.position.y, m.mesh.position.z);
        if (c.ok) sides.set('lm:' + m.part.name, { part: m.part, text: m.part.name, score: 3e6, x: c.x, y: c.y });
      }
      // Names along courses: BESIDE the nerve or vessel (never on it), on the side facing away from the model
      // (where there is usually empty space), clear of the zoom buttons and the caption. When no place along the
      // course fits, the name goes to the margin with a thin line, like the muscles.
      courses.sort((a, b) => b.score - a.score);
      const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
      const keepOut = [
        { x0: w / 2 - 115, y0: h - 58, x1: w / 2 + 115, y1: h }, // zoom buttons
        ...(this.motionCaption.style.display !== 'none' ? [{ x0: w * 0.1, y0: 0, x1: w * 0.9, y1: 46 }] : []), // movement caption
      ];
      // Middle of the model on screen: labels go on the side facing away from it.
      let cx = 0;
      let cy = 0;
      let cn = 0;
      for (const q of [...courses.flatMap((c) => c.run), ...sides.values()]) {
        cx += q.x;
        cy += q.y;
        cn++;
      }
      cx = cn ? cx / cn : w / 2;
      cy = cn ? cy / cn : h / 2;
      const hits = (b: { x0: number; y0: number; x1: number; y1: number }) =>
        b.x0 < 2 || b.x1 > w - 2 || b.y0 < 2 || b.y1 > h - 2 ||
        keepOut.some((k) => !(b.x1 < k.x0 || b.x0 > k.x1 || b.y1 < k.y0 || b.y0 > k.y1)) ||
        placed.some((p) => !(b.x1 < p.x0 || b.x0 > p.x1 || b.y1 < p.y0 || b.y0 > p.y1));
      for (const c of courses) {
        if (usedCourse >= courseMax) break;
        const fs = small ? 9.5 : focus.has(c.part.name) ? 11.5 : 10.5;
        const tw = c.text.length * fs * 0.56 + 4;
        // Places to try along the visible stretch: the middle first, then either side of it.
        const total = c.run.reduce((acc, q, k) => (k ? acc + Math.hypot(q.x - c.run[k - 1].x, q.y - c.run[k - 1].y) : 0), 0);
        let found: { x: number; y: number; angle: number; box: { x0: number; y0: number; x1: number; y1: number } } | undefined;
        for (const f of [0.5, 0.36, 0.64, 0.22, 0.78]) {
          // Point and direction at fraction f of the stretch.
          let acc = 0;
          let k = 1;
          for (; k < c.run.length; k++) {
            const d = Math.hypot(c.run[k].x - c.run[k - 1].x, c.run[k].y - c.run[k - 1].y);
            if (acc + d >= total * f) break;
            acc += d;
          }
          k = Math.min(k, c.run.length - 1);
          const a0 = c.run[Math.max(0, k - 2)];
          const b0 = c.run[Math.min(c.run.length - 1, k + 1)];
          const px = (c.run[k].x + c.run[k - 1].x) / 2;
          const py = (c.run[k].y + c.run[k - 1].y) / 2;
          let angle = (Math.atan2(b0.y - a0.y, b0.x - a0.x) * 180) / Math.PI;
          if (angle > 90) angle -= 180;
          if (angle < -90) angle += 180;
          const rad = (angle * Math.PI) / 180;
          // The normal to the course, pointing away from the model first.
          let nx = -Math.sin(rad);
          let ny = Math.cos(rad);
          if (nx * (px - cx) + ny * (py - cy) < 0) {
            nx = -nx;
            ny = -ny;
          }
          const off = fs * 0.75 + 5;
          for (const sgn of [1, -1]) {
            const x = px + nx * off * sgn;
            const y = py + ny * off * sgn;
            const hw = (Math.abs(Math.cos(rad)) * tw + Math.abs(Math.sin(rad)) * (fs + 4)) / 2;
            const hh = (Math.abs(Math.sin(rad)) * tw + Math.abs(Math.cos(rad)) * (fs + 4)) / 2;
            const box = { x0: x - hw, y0: y - hh, x1: x + hw, y1: y + hh };
            if (!hits(box)) {
              found = { x, y, angle, box };
              break;
            }
          }
          if (found) break;
        }
        if (!found) {
          // No room beside the course (e.g. zoomed in close): name it in the margin instead.
          if (!sides.has(c.text)) sides.set(c.text, { part: c.part, text: c.text, score: c.score, x: c.x, y: c.y });
          continue;
        }
        placed.push(found.box);
        const el = this.labelPool[usedCourse] ?? this.makeLabel();
        el.textContent = c.text;
        el.style.color = LABEL_COLOUR[c.part.system] ?? '#fff';
        el.style.fontSize = `${fs}px`;
        el.style.fontWeight = focus.has(c.part.name) ? '700' : '600';
        el.style.transform = `translate(${Math.round(found.x)}px, ${Math.round(found.y)}px) translate(-50%, -50%) rotate(${found.angle.toFixed(1)}deg)`;
        el.style.display = 'block';
        usedCourse++;
      }
      // Muscles, bones and ligaments: names in the margins with a thin line to the structure.
      const chosen = [...sides.values()].sort((a, b) => b.score - a.score).slice(0, sideMax);
      const fs = small ? 10 : 11.5;
      const boxes: LabelBox[] = chosen.map((c, i) => ({ id: String(i), ax: c.x, ay: c.y, w: Math.min(small ? 120 : 220, c.text.length * fs * 0.6 + 16), h: fs + 8 }));
      for (const p of layoutLabels(boxes, w, h)) {
        const c = chosen[Number(p.id)];
        const e = this.sidePool[usedSide] ?? this.makeSideLabel();
        e.el.textContent = c.text;
        e.el.style.fontSize = `${fs}px`;
        e.el.style.maxWidth = `${p.w}px`;
        e.el.style.fontWeight = focus.has(c.part.name) || (c.part.system as string) === 'landmark' ? '700' : '600';
        e.el.style.borderLeft = e.el.style.borderRight = '';
        e.el.style[p.side === 'left' ? 'borderRight' : 'borderLeft'] = `3px solid ${MARGIN_LINE[c.part.system] ?? '#ccc'}`;
        e.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
        e.el.style.display = 'block';
        const col = MARGIN_LINE[c.part.system] ?? '#ccc';
        e.line.setAttribute('stroke', col);
        e.dot.setAttribute('fill', col);
        e.line.setAttribute('x1', String(p.lx));
        e.line.setAttribute('y1', String(p.ly));
        e.line.setAttribute('x2', String(p.ax));
        e.line.setAttribute('y2', String(p.ay));
        e.dot.setAttribute('cx', String(p.ax));
        e.dot.setAttribute('cy', String(p.ay));
        e.line.style.display = e.dot.style.display = '';
        usedSide++;
      }
    }
    for (let i = usedCourse; i < this.labelPool.length; i++) this.labelPool[i].style.display = 'none';
    for (let i = usedSide; i < this.sidePool.length; i++) {
      const e = this.sidePool[i];
      e.el.style.display = 'none';
      e.line.style.display = e.dot.style.display = 'none';
    }
  }

  private makeSideLabel() {
    const el = document.createElement('div');
    el.style.cssText =
      'position:absolute;left:0;top:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:system-ui,sans-serif;' +
      'line-height:1.25;padding:3px 6px;border-radius:4px;background:rgba(8,18,20,0.78);color:#f4f1ea;box-sizing:border-box;display:none;';
    this.labelLayer.appendChild(el);
    const ns = 'http://www.w3.org/2000/svg';
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('stroke-width', '1');
    line.setAttribute('opacity', '0.85');
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('r', '2.2');
    this.svg.append(line, dot);
    const e = { el, line, dot };
    this.sidePool.push(e);
    return e;
  }

  private makeLabel() {
    const el = document.createElement('div');
    el.style.cssText =
      // No box: the text has a thin dark outline, so it reads on muscle, bone or background without hiding anything.
      'position:absolute;left:0;top:0;white-space:nowrap;font-family:system-ui,sans-serif;line-height:1;padding:0 2px;' +
      'text-shadow:-1px -1px 0 #071214,1px -1px 0 #071214,-1px 1px 0 #071214,1px 1px 0 #071214,0 0 3px #071214;letter-spacing:0.01em;display:none;';
    this.labelLayer.appendChild(el);
    this.labelPool.push(el);
    return el;
  }

  /** The structure under the pointer, if any. */
  pick(ray: THREE.Raycaster): string | undefined {
    const meshes: THREE.Object3D[] = [];
    for (const p of this.parts.values()) {
      if (p.system === 'attach' || p.system === 'skin') continue; // the see-through skin never blocks a tap
      for (const m of p.meshes) if (m.visible && (m.material as THREE.Material).opacity > 0.2) meshes.push(m);
    }
    const hit = ray.intersectObjects(meshes, false)[0];
    return hit?.object.userData.atlasName as string | undefined;
  }

  /** Bounding sphere of some structures (to frame them with the camera). */
  sphereOf(names: string[]): THREE.Sphere | undefined {
    const box = new THREE.Box3();
    for (const n of names) {
      const p = this.parts.get(n);
      if (p?.radius) box.expandByPoint(p.center.clone().addScalar(p.radius)).expandByPoint(p.center.clone().addScalar(-p.radius));
      const course = this.paths[n];
      if (course) for (const seg of course) for (const c of seg) box.expandByPoint(new THREE.Vector3(...c));
      for (const l of this.landmarkList) if (l.name === n) box.expandByPoint(new THREE.Vector3(...l.at).addScalar(0.035)).expandByPoint(new THREE.Vector3(...l.at).addScalar(-0.035));
    }
    return box.isEmpty() ? undefined : box.getBoundingSphere(new THREE.Sphere());
  }

  dispose() {
    this.labelLayer.remove();
    this.object.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}

export const ALL_SYSTEMS = ATLAS_SYSTEMS;
