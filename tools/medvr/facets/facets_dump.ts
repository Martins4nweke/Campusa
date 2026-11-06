import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
(async () => {
  const out: any = {};
  for (const u of ['/medvr/atlas/v10/spine/bone.glb', '/medvr/atlas/v11/head-neck/bone.glb', '/medvr/atlas/v10/pelvis/bone.glb']) {
    const g = await L.loadAsync(u); g.scene.updateMatrixWorld(true);
    g.scene.traverse((o: any) => { if (!o.isMesh) return; const n = (o.parent?.name || o.name).replace(/_/g, ' '); if (!/Vertebra|Atlas|Axis|Occipital|Sacrum|Hip bone/.test(n)) return;
      const a = o.geometry.getAttribute('position'); const f: number[] = []; const v = new THREE.Vector3();
      for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); f.push(+v.x.toFixed(5), +v.y.toFixed(5), +v.z.toFixed(5)); }
      const idx = o.geometry.getIndex(); out[u.split('/')[4] + ':' + n] = { p: f, i: idx ? Array.from(idx.array) : null }; });
  }
  (window as any).__res = out;
})();
