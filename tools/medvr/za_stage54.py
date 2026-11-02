# Usage (Blender 4.2+ or the bpy Python module):
#   python za_stage54.py -- <Z-Anatomy Startup.blend> <joints folder (with shoulder.json)>
# Z-Anatomy: https://github.com/Z-Anatomy/Models-of-human-anatomy (CC BY-SA 4.0). Output stays CC BY-SA 4.0.
#
# Stage 54 models for the kinesiology library:
#   ankle.raw.glb + ankle.json     distal tibia and fibula (12 cm), talus, calcaneus; origin = centre of the circle
#                                  fitted to the talar trochlea (side view); the ankle axis through the malleolar tips
#   lumbar.raw.glb + lumbar.json   L3, L4, L5, the upper sacrum, the L3-L4, L4-L5 and L5-S1 discs and their nuclei;
#                                  origin = centre of the L4-L5 disc; for each segment: disc centre, height and depth,
#                                  a centre of rotation near the back of the lower vertebra's upper endplate, the
#                                  spinous process tips
#   shoulder-complex.json          landmarks on the existing shoulder bones (same frame as shoulder.json): the
#                                  sternoclavicular and acromioclavicular joint ends of the clavicle, the inferior and
#                                  superior angles and the root of the spine of the scapula, the greater tuberosity
# Compress afterwards: npx gltfpack@0.25 -i <x>.raw.glb -o <x>.glb -cc -kn -km
import bpy, bmesh, json, os, sys
import numpy as np
from mathutils import Matrix, Vector

SRC, OUT = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=SRC)
dg = bpy.context.evaluated_depsgraph_get()
COLORS = {'bone': (0.86, 0.80, 0.68, 1), 'disc': (0.55, 0.70, 0.82, 1), 'nucleus': (0.85, 0.45, 0.55, 1)}


def gl(a):
    a = np.asarray(a, dtype=float)
    return np.stack([a[..., 0], a[..., 2], -a[..., 1]], axis=-1)


def to_blender(p):
    return Vector((p[0], -p[2], p[1]))


def grab(za_name, subdiv=0, cut=None, budget=None):
    src = bpy.data.objects[za_name]
    me = bpy.data.meshes.new_from_object(src.evaluated_get(dg), depsgraph=dg)
    me.transform(src.matrix_world)
    bm = bmesh.new()
    bm.from_mesh(me)
    if cut is not None:
        co, no = to_blender(cut[0]), to_blender(cut[1])
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, clear_inner=True)
        edges = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        if edges:
            bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(za_name, me)
    bpy.context.scene.collection.objects.link(o)
    if budget and len(me.polygons) > budget:
        m = o.modifiers.new('dec', 'DECIMATE')
        m.ratio = budget / len(me.polygons)
    if subdiv:
        m = o.modifiers.new('sub', 'SUBSURF')
        m.levels = m.render_levels = subdiv
    if o.modifiers:
        d2 = bpy.context.evaluated_depsgraph_get()
        new = bpy.data.meshes.new_from_object(o.evaluated_get(d2), depsgraph=d2)
        o.modifiers.clear()
        o.data = new
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def verts(o):
    return gl(np.array([v.co[:] for v in o.data.vertices]))


def raw(name):
    src = bpy.data.objects[name]
    me = bpy.data.meshes.new_from_object(src.evaluated_get(dg), depsgraph=dg)
    me.transform(src.matrix_world)
    return gl(np.array([v.co[:] for v in me.vertices]))


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def material(o, kind):
    mat = bpy.data.materials.new(kind)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = COLORS[kind]
    bsdf.inputs['Roughness'].default_value = 0.65
    o.data.materials.clear()
    o.data.materials.append(mat)


def rnd(x):
    if isinstance(x, dict):
        return {k: rnd(v) for k, v in x.items()}
    if isinstance(x, (list, tuple, np.ndarray)):
        return [rnd(v) for v in x]
    if isinstance(x, (float, np.floating)):
        return round(float(x), 5)
    if isinstance(x, np.integer):
        return int(x)
    return x


def export(name, objs, origin, info):
    for o in objs.values():
        o.data.transform(Matrix.Translation(-to_blender(origin)))
    bpy.ops.object.select_all(action='DESELECT')
    for key, o in objs.items():
        o.name = key
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f'{name}.raw.glb'), export_format='GLB', use_selection=True,
                              export_apply=True, export_yup=True, export_normals=True, export_materials='EXPORT')
    for o in objs.values():
        bpy.data.objects.remove(o, do_unlink=True)
    info['origin_atlas'] = list(origin)
    json.dump(rnd(info), open(os.path.join(OUT, f'{name}.json'), 'w'), indent=1)
    print(name, json.dumps(rnd({k: v for k, v in info.items() if not isinstance(v, (list, np.ndarray, dict)) or (isinstance(v, (list, np.ndarray)) and len(v) <= 3)})))


def circle2(P):
    """Least-squares circle in 2D: centre and radius."""
    A = np.c_[2 * P, np.ones(len(P))]
    s, *_ = np.linalg.lstsq(A, (P ** 2).sum(1), rcond=None)
    c = s[:2]
    return c, float(np.sqrt(s[2] + c @ c))


def near_extreme(P, d, tol=0.006):
    """Mean of the points within tol of the extreme of P along direction d."""
    t = P @ d
    return P[t > t.max() - tol].mean(0)


# ------------------------------------------------------------------ shoulder complex landmarks
sh = json.load(open(os.path.join(OUT, 'shoulder.json')))
so = np.asarray(sh['origin_atlas'])
C = raw('Clavicle.r') - so
S = raw('Scapula.r') - so
H = raw('Humerus.r') - so
R = sh['head_radius']
ax = np.linalg.svd(C - C.mean(0), full_matrices=False)[2][0]
if ax[0] < 0:
    ax = -ax  # +X is medial on the right side
sc = near_extreme(C, ax)
ac = near_extreme(C, -ax)
inf_angle = near_extreme(S, np.array([0, -1.0, 0]), 0.004)
medial = S[S[:, 0] > np.quantile(S[:, 0], 0.8)]
sup_angle = near_extreme(medial, np.array([0, 1.0, 0]), 0.004)
y_root = sup_angle[1] - 0.25 * (sup_angle[1] - inf_angle[1])
band = S[np.abs(S[:, 1] - y_root) < 0.004]
root = near_extreme(band, np.array([1.0, 0, 0]), 0.004)
d = np.linalg.norm(H, axis=1)
prox = H[(d > R + 0.002) & (d < R + 0.02) & (H[:, 1] > -0.03)]
gt = near_extreme(prox, np.array([-1.0, 0.3, 0]) / np.linalg.norm([-1.0, 0.3, 0]), 0.004)
acro = np.asarray(sh['acromion_points'])
cx = {
    'sc_joint': sc, 'ac_joint': ac, 'clavicle_axis_medial': ax,
    'inferior_angle': inf_angle, 'superior_angle': sup_angle, 'root_of_spine': root,
    'acromion_centre': acro.mean(0), 'greater_tuberosity': gt,
    'clavicle_length_mm': float(np.linalg.norm(sc - ac) * 1000),
}
json.dump(rnd(cx), open(os.path.join(OUT, 'shoulder-complex.json'), 'w'), indent=1)
print('shoulder-complex', json.dumps(rnd({k: v for k, v in cx.items()})))

# ------------------------------------------------------------------ ankle
tib_full = raw('Tibia.r')
by = tib_full[:, 1].min()
tib = grab('Tibia.r', subdiv=1, cut=([0, by + 0.12, 0], [0, -1, 0]))
fib = grab('Fibula.r', cut=([0, by + 0.12, 0], [0, -1, 0]))
tal = grab('Talus.r', subdiv=1)
cal = grab('Calcaneus.r', subdiv=1)
T = verts(tal)
top = T[T[:, 1] > T[:, 1].max() - 0.009]
mid_x = top[:, 0].mean()
strip = top[np.abs(top[:, 0] - mid_x) < 0.008]
c2, r2 = circle2(strip[:, [1, 2]])
origin = np.array([mid_x, c2[0], c2[1]])
TB = verts(tib)
FB = verts(fib)
med_mall = near_extreme(TB[TB[:, 0] > np.median(TB[:, 0])], np.array([0, -1.0, 0]), 0.003)
lat_mall = near_extreme(FB, np.array([0, -1.0, 0]), 0.003)
axis = unit(med_mall - lat_mall)  # points medially
plafond = TB[TB[:, 1] < TB[:, 1].min() + 0.012]
plafond = plafond[np.abs(plafond[:, 0] - mid_x) < 0.01]
info = {
    'axis': axis, 'medial_malleolus': med_mall - origin, 'lateral_malleolus': lat_mall - origin,
    'trochlea_radius': r2, 'trochlea_points': len(strip),
    'trochlea_anterior_z': top[:, 2].max() - origin[2], 'trochlea_posterior_z': top[:, 2].min() - origin[2],
    'plafond_anterior_z': plafond[:, 2].max() - origin[2], 'plafond_posterior_z': plafond[:, 2].min() - origin[2],
    'axis_tilt_deg': float(np.degrees(np.arcsin(abs(axis[1])))),
}
for o in (tib, fib, tal, cal):
    material(o, 'bone')
export('ankle', {'tibia': tib, 'fibula': fib, 'talus': tal, 'calcaneus': cal}, origin, info)

# ------------------------------------------------------------------ lumbar spine
sac_full = raw('Sacrum')
sac = grab('Sacrum', budget=9000, cut=([0, sac_full[:, 1].max() - 0.06, 0], [0, 1, 0]))
parts = {
    'L3': grab('Vertebra L3', budget=9000), 'L4': grab('Vertebra L4', budget=9000), 'L5': grab('Vertebra L5', budget=9000), 'sacrum': sac,
    'disc-L3-L4': grab('Intervertebral disc L3-L4'), 'disc-L4-L5': grab('Intervertebral disc L4-L5'), 'disc-L5-S1': grab('Intervertebral disc L5-S1'),
    'nucleus-L3-L4': grab('Nucleus pulposus L3-L4'), 'nucleus-L4-L5': grab('Nucleus pulposus L4-L5'), 'nucleus-L5-S1': grab('Nucleus pulposus L5-S1'),
}
D = {k: verts(parts[f'disc-{k}']) for k in ('L3-L4', 'L4-L5', 'L5-S1')}
N = {k: verts(parts[f'nucleus-{k}']) for k in ('L3-L4', 'L4-L5', 'L5-S1')}
origin = D['L4-L5'].mean(0)
segs = {}
for k, P in D.items():
    c = P.mean(0)
    # the disc's own mid-plane: its thinnest direction
    w = np.linalg.svd(P - c, full_matrices=False)[2][2]
    if w[1] < 0:
        w = -w
    h = (P - c) @ w
    depth = (P[:, 2].max() - P[:, 2].min())
    lower = c - w * (np.quantile(h, 0.98) - np.quantile(h, 0.02)) / 2
    segs[k] = {
        'centre': c - origin, 'normal': w, 'height_mm': float((np.quantile(h, 0.98) - np.quantile(h, 0.02)) * 1000),
        'depth_mm': float(depth * 1000), 'anterior_z': P[:, 2].max() - origin[2], 'posterior_z': P[:, 2].min() - origin[2],
        # centre of rotation for flexion and extension: back third of the disc, at the lower vertebra's upper endplate
        'rotation_centre': np.array([c[0], lower[1], c[2] - depth / 6]) - origin,
        'nucleus_centre': N[k].mean(0) - origin,
        'nucleus_offset_mm': float((N[k].mean(0)[2] - c[2]) * 1000),
    }
spines = {}
for k in ('L3', 'L4', 'L5'):
    V = verts(parts[k])
    spines[k] = near_extreme(V, np.array([0, -0.2, -1.0]) / np.linalg.norm([0, -0.2, -1.0]), 0.004) - origin
info = {'segments': segs, 'spinous_tips': spines}
for kk, o in parts.items():
    material(o, 'nucleus' if kk.startswith('nucleus') else 'disc' if kk.startswith('disc') else 'bone')
export('lumbar', parts, origin, info)
print('done')
