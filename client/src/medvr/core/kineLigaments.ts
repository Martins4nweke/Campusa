// Ligaments and capsules on the real-bone joints. The fibres come from the Z-Anatomy ligament meshes
// (tools/medvr/za_ligaments.py): each fibre runs from its share of one attachment area to its share of the other,
// and each end moves with its own bone. As the bones move, every fibre is redrawn between its two ends and its
// length is compared with its length in the anatomical position, in millimetres (not as a strain: in standing many
// fibres are folded or slack, so a per cent of that length would mislead). Torn ligaments are two short red stubs.

import * as THREE from 'three';

export interface LigamentData {
  name: string;
  /** Which bone frame each end moves with: fixed, moving (ball joints) or femur, tibia (knee). */
  from: string;
  to: string;
  /** [ax, ay, az, bx, by, bz] in metres, joint frame. */
  fibres: number[][];
  length_mm?: number;
}
export type LigamentFile = Record<string, LigamentData>;

export async function loadLigaments(base: string, joint: string): Promise<LigamentFile | undefined> {
  try {
    const r = await fetch(`${base}/${joint}-ligaments.json`);
    return r.ok ? ((await r.json()) as LigamentFile) : undefined;
  } catch {
    return undefined;
  }
}

/** Colour for a length change in millimetres from the anatomical position. */
export function strainColour(d: number) {
  if (d < -1) return '#94a3b8'; // shorter: slack
  if (d < 1.5) return '#16a34a';
  if (d < 4) return '#d97706';
  return '#dc2626';
}
export const strainWord = (d: number) => (d < -1 ? 'slack' : d < 1.5 ? 'about the same' : d < 4 ? 'lengthened' : 'much longer: taut');

interface Fibre {
  a: THREE.Vector3;
  b: THREE.Vector3;
  fa: THREE.Object3D;
  fb: THREE.Object3D;
  rest: number;
  mesh: THREE.Mesh;
  stubs: [THREE.Mesh, THREE.Mesh];
  mat: THREE.MeshBasicMaterial;
}
interface Band {
  key: string;
  label: string;
  fibres: Fibre[];
  capsule: boolean;
}

const UNIT = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0);
const Y = new THREE.Vector3(0, 1, 0);

export class LigamentSet {
  readonly group = new THREE.Group();
  private bands: Band[] = [];
  private tmpB = new THREE.Vector3();

  /** frames: bone groups that are direct children of the joint root, by the names used in the file. */
  constructor(data: LigamentFile, keys: Record<string, string>, private frames: Record<string, THREE.Object3D>) {
    for (const [key, label] of Object.entries(keys)) {
      const d = data[key];
      if (!d) continue;
      const capsule = key === 'capsule';
      const fibres: Fibre[] = [];
      for (const f of d.fibres) {
        const fa = frames[d.from], fb = frames[d.to];
        if (!fa || !fb) continue;
        const a = new THREE.Vector3(f[0], f[1], f[2]), b = new THREE.Vector3(f[3], f[4], f[5]);
        const mat = new THREE.MeshBasicMaterial({ color: '#16a34a', transparent: true, opacity: capsule ? 0.45 : 0.9, depthTest: false });
        const r = capsule ? 0.0007 : key === 'itb' ? 0.0022 : 0.0013;
        const mesh = new THREE.Mesh(UNIT, mat);
        mesh.userData.r = r;
        const stubMat = new THREE.MeshBasicMaterial({ color: '#dc2626', transparent: true, opacity: 0.9, depthTest: false });
        const stubs: [THREE.Mesh, THREE.Mesh] = [new THREE.Mesh(UNIT, stubMat), new THREE.Mesh(UNIT, stubMat)];
        for (const o of [mesh, ...stubs]) {
          o.renderOrder = 10;
          o.frustumCulled = false;
          this.group.add(o);
        }
        fibres.push({ a, b, fa, fb, rest: a.distanceTo(b), mesh, stubs, mat });
      }
      if (fibres.length) this.bands.push({ key, label, fibres, capsule });
    }
  }

  has(key: string) {
    return this.bands.some((b) => b.key === key);
  }

  private local(frame: THREE.Object3D, p: THREE.Vector3, out: THREE.Vector3) {
    if (frame.matrixAutoUpdate) frame.updateMatrix();
    return out.copy(p).applyMatrix4(frame.matrix);
  }

  private place(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) {
    const d = this.tmpB.clone().copy(b).sub(a);
    const len = d.length();
    mesh.position.copy(a);
    mesh.quaternion.setFromUnitVectors(Y, len > 1e-9 ? d.divideScalar(len) : Y);
    mesh.scale.set(r, Math.max(len, 1e-6), r);
  }

  /** Redraw every fibre between its two ends. torn: keys drawn as stubs. only: keys shown (default all). */
  update(show: boolean, torn: Set<string> = new Set(), only?: Set<string>) {
    for (const band of this.bands) {
      const on = show && (!only || only.has(band.key));
      for (const f of band.fibres) {
        const a = this.local(f.fa, f.a, new THREE.Vector3());
        const b = this.local(f.fb, f.b, new THREE.Vector3());
        const d = (a.distanceTo(b) - f.rest) * 1000;
        const isTorn = torn.has(band.key);
        f.mesh.visible = on && !isTorn;
        f.stubs[0].visible = f.stubs[1].visible = on && isTorn;
        if (!on) continue;
        if (isTorn) {
          this.place(f.stubs[0], a, a.clone().lerp(b, 0.28), 0.0011);
          this.place(f.stubs[1], b, b.clone().lerp(a, 0.28), 0.0011);
        } else {
          this.place(f.mesh, a, b, f.mesh.userData.r);
          (f.mesh.material as THREE.MeshBasicMaterial).color.set(band.key === 'itb' ? '#7c3aed' : strainColour(d));
        }
      }
    }
  }

  /** Length change in millimetres from the anatomical position: the mean and the largest over the band's fibres. */
  stats(key: string) {
    const band = this.bands.find((b) => b.key === key);
    if (!band) return undefined;
    let sum = 0, max = -Infinity, maxAt = 0;
    band.fibres.forEach((f, i) => {
      const a = this.local(f.fa, f.a, new THREE.Vector3());
      const b = this.local(f.fb, f.b, new THREE.Vector3());
      const d = (a.distanceTo(b) - f.rest) * 1000;
      sum += d;
      if (d > max) {
        max = d;
        maxAt = i;
      }
    });
    return { mean: sum / band.fibres.length, max, maxAt, n: band.fibres.length, label: band.label };
  }

  /** Length change (mm) of the fibres of a band whose resting middle passes a test (e.g. a sector of the capsule). */
  statsWhere(key: string, pick: (mid: THREE.Vector3) => boolean) {
    const band = this.bands.find((b) => b.key === key);
    if (!band) return undefined;
    const sel = band.fibres.filter((f) => pick(f.a.clone().add(f.b).multiplyScalar(0.5)));
    if (!sel.length) return undefined;
    const d = sel.map((f) => (this.local(f.fa, f.a, new THREE.Vector3()).distanceTo(this.local(f.fb, f.b, new THREE.Vector3())) - f.rest) * 1000);
    return { mean: d.reduce((x, y) => x + y, 0) / d.length, max: Math.max(...d), n: d.length };
  }

  /** A label anchor at the middle of a band (its first fibre), in the root's frame. */
  middle(key: string) {
    const band = this.bands.find((b) => b.key === key);
    if (!band) return undefined;
    const f = band.fibres[Math.floor(band.fibres.length / 2)];
    return this.local(f.fa, f.a, new THREE.Vector3()).lerp(this.local(f.fb, f.b, new THREE.Vector3()), 0.5);
  }

  readouts(keys: string[], torn: Set<string> = new Set()) {
    const out: { label: string; value: string; tone?: 'ok' | 'warn' | 'bad' }[] = [];
    for (const key of keys) {
      const s = this.stats(key);
      if (!s) continue;
      if (torn.has(key)) {
        out.push({ label: s.label, value: 'Torn', tone: 'bad' });
        continue;
      }
      const v = s.n > 2 ? s.max : s.mean;
      const sign = v >= 0 ? '+' : '−';
      const what = s.n > 2 ? (key === 'capsule' ? 'most-stretched fibre ' : 'longest fibre ') : '';
      out.push({ label: s.label, value: `${what}${sign}${Math.abs(v).toFixed(1)} mm (${strainWord(v)})`, tone: v >= 4 ? 'bad' : v >= 1.5 ? 'warn' : undefined });
    }
    return out;
  }
}
