# Usage (Blender 4.2+ or the bpy Python module):
#   python za_stage54.py -- <Z-Anatomy Startup.blend> <joints folder (with shoulder.json)>
# Z-Anatomy: https://github.com/Z-Anatomy/Models-of-human-anatomy (CC BY-SA 4.0). Output stays CC BY-SA 4.0.
#
# Stage 55a models for the kinesiology library:
#   elbow.raw.glb + elbow.json   lower 14 cm of the humerus, ulna, radius; origin = midpoint of the centres of the
#                                spheres fitted to the capitulum and the trochlea (the flexion axis runs through both);
#                                the pronation axis from the centre of the radial head to the centre of the ulnar head;
#                                the carrying angle between the humeral shaft and the forearm, in the frontal plane
#   hand.raw.glb + hand.json     lower 6 cm of the radius and ulna, the 8 carpal bones, 5 metacarpals, 14 phalanges;
#                                origin = the head of the capitate; for each digit the joint centres (between the ends
#                                of neighbouring bones) and each bone's long axis; the palm's normal
#   spine.raw.glb + spine.json   L1-L5, sacrum, both hip bones, the upper 15 cm of both femurs, discs L1-L2 to L5-S1;
#                                origin = midpoint of the two femoral head centres; per disc: centre, mid-plane, height,
#                                a centre of rotation near the back of the disc; anterior and posterior superior iliac spines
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



def sphere_fit(P):
    A = np.c_[2 * P, np.ones(len(P))]
    s, *_ = np.linalg.lstsq(A, (P ** 2).sum(1), rcond=None)
    c = s[:3]
    return c, float(np.sqrt(s[3] + c @ c))


def refine(P, tol=0.0015, rounds=5):
    c, r = sphere_fit(P)
    for _ in range(rounds):
        d = np.linalg.norm(P - c, axis=1)
        keep = P[np.abs(d - r) < tol]
        if len(keep) < 25:
            break
        c, r = sphere_fit(keep)
    d = np.linalg.norm(P - c, axis=1)
    return c, r, float(np.sqrt(np.mean((d[np.abs(d - r) < tol] - r) ** 2)))


def ends(P):
    """The two ends of a bone along its long axis: (proximal end, distal end, unit axis from proximal to distal)."""
    c = P.mean(0)
    ax = np.linalg.svd(P - c, full_matrices=False)[2][0]
    t = (P - c) @ ax
    a, b = P[t < np.quantile(t, 0.06)].mean(0), P[t > np.quantile(t, 0.94)].mean(0)
    if a[1] < b[1]:  # proximal is higher in the anatomical position
        a, b = b, a
    return a, b, unit(b - a)


def ang(u, v):
    return float(np.degrees(np.arccos(np.clip(np.dot(unit(u), unit(v)), -1, 1))))


# ------------------------------------------------------------------ elbow
Hf = raw('Humerus.r')
hy = Hf[:, 1].min()
hum = grab('Humerus.r', subdiv=1, cut=([0, hy + 0.14, 0], [0, -1, 0]))
uln = grab('Ulna.r', subdiv=1)
rad = grab('Radius.r', subdiv=1)
H = verts(hum)
low = H[H[:, 1] < hy + 0.022]
xm = np.median(low[:, 0])
front = low[low[:, 2] > np.quantile(low[:, 2], 0.35)]
cap_c, cap_r, cap_e = refine(front[front[:, 0] < xm - 0.004])
tro_c, tro_r, tro_e = refine(low[low[:, 0] > xm + 0.002])
origin = (cap_c + tro_c) / 2
flex_axis = unit(tro_c - cap_c)  # points medially
R_ = verts(rad)
U = verts(uln)
rh = R_[R_[:, 1] > R_[:, 1].max() - 0.006]
radial_head = np.r_[rh[:, [0, 2]].mean(0)[0], rh[:, 1].mean(), rh[:, [0, 2]].mean(0)[1]]
uh = U[U[:, 1] < U[:, 1].min() + 0.014]
ulnar_head = uh.mean(0)
pro_axis = unit(ulnar_head - radial_head)
shaft = Hf[(Hf[:, 1] > hy + 0.08) & (Hf[:, 1] < Hf[:, 1].max() - 0.08)]
h_axis = np.linalg.svd(shaft - shaft.mean(0), full_matrices=False)[2][0]
if h_axis[1] < 0:
    h_axis = -h_axis  # upwards
wrist = (R_[R_[:, 1] < R_[:, 1].min() + 0.01].mean(0) + ulnar_head) / 2
Us = U[(U[:, 1] < U[:, 1].max() - 0.05) & (U[:, 1] > U[:, 1].min() + 0.05)]
fa = np.linalg.svd(Us - Us.mean(0), full_matrices=False)[2][0]
if fa[1] > 0:
    fa = -fa  # downwards along the ulnar shaft
carry = 180 - ang(np.r_[h_axis[0], h_axis[1], 0], np.r_[fa[0], fa[1], 0])
info = {
    'flexion_axis': flex_axis, 'capitulum_centre': cap_c - origin, 'capitulum_radius': cap_r, 'capitulum_fit_rms_mm': cap_e * 1000,
    'trochlea_centre': tro_c - origin, 'trochlea_radius': tro_r, 'trochlea_fit_rms_mm': tro_e * 1000,
    'radial_head': radial_head - origin, 'ulnar_head': ulnar_head - origin, 'pronation_axis': pro_axis,
    'humeral_axis_up': h_axis, 'wrist_centre': wrist - origin, 'carrying_angle_deg': carry,
    'radius_styloid': R_[np.argmin(R_[:, 1])] - origin,
}
for o in (hum, uln, rad):
    material(o, 'bone')
export('elbow', {'humerus': hum, 'ulna': uln, 'radius': rad}, origin, info)

# ------------------------------------------------------------------ hand
CARPALS = ['Scaphoid bone.r', 'Lunate bone.r', 'Triquetrum bone.r', 'Pisiform bone.r', 'Trapezium bone.r', 'Trapezoid bone.r', 'Capitate bone.r', 'Hamate bone.r']
ORD = ['first', 'second', 'third', 'fourth', 'fifth']
ry = raw('Radius.r')[:, 1].min()
objs = {'radius': grab('Radius.r', cut=([0, ry + 0.06, 0], [0, -1, 0])), 'ulna': grab('Ulna.r', cut=([0, ry + 0.06, 0], [0, -1, 0]))}
for n in CARPALS:
    objs[n.split()[0].lower()] = grab(n)
digits = {}
for i, o in enumerate(ORD):
    names = [f'{o.capitalize()} metacarpal bone.r', f'Proximal phalanx of {o} finger of hand.r'] + ([] if i == 0 else [f'Middle phalanx of {o} finger of hand.r']) + [f'Distal phalanx of {o} finger of hand.r']
    keys = []
    for j, n in enumerate(names):
        k = f'd{i + 1}-{j}'
        objs[k] = grab(n)
        keys.append(k)
    digits[i + 1] = keys
cap = verts(objs['capitate'])
cap_head = cap[cap[:, 1] > cap[:, 1].max() - 0.006].mean(0)
origin = cap_head
heads = []
dinfo = {}
for d, keys in digits.items():
    bones = [ends(verts(objs[k])) for k in keys]
    joints = []
    # thumb: the carpometacarpal joint at the base of its metacarpal; fingers: start at the MCP joint
    if d == 1:
        joints.append({'name': 'CMC', 'centre': bones[0][0] - origin, 'moves': keys[:]})
    for j in range(len(bones) - 1):
        c = (bones[j][1] + bones[j + 1][0]) / 2
        nm = ['MCP', 'PIP', 'DIP'][j] if d > 1 else ['MCP', 'IP'][j]
        joints.append({'name': nm, 'centre': c - origin, 'moves': keys[j + 1:]})
    heads.append(bones[0][1])
    dinfo[d] = {'bones': keys, 'axes': [b[2] for b in bones], 'joints': joints, 'tip': bones[-1][1] - origin}
heads = np.array(heads[1:])
pn = np.linalg.svd(heads - heads.mean(0), full_matrices=False)[2][2]
if pn[2] < 0:
    pn = -pn  # palmar side faces forwards (+Z) in the anatomical position
info = {'digits': dinfo, 'palm_normal': pn, 'radial_side': unit(heads[0] - heads[-1]), 'capitate_head': [0, 0, 0]}
for o in objs.values():
    material(o, 'bone')
export('hand', objs, origin, info)

# ------------------------------------------------------------------ spine with pelvis
fy = {s: raw(f'Femur.{s}')[:, 1].max() for s in ('r', 'l')}
parts = {f'L{i}': grab(f'Vertebra L{i}', budget=8000) for i in range(1, 6)}
parts['sacrum'] = grab('Sacrum', budget=9000)
parts['hip-r'] = grab('Hip bone.r', budget=9000)
parts['hip-l'] = grab('Hip bone.l', budget=9000)
parts['femur-r'] = grab('Femur.r', budget=6000, cut=([0, fy['r'] - 0.15, 0], [0, 1, 0]))
parts['femur-l'] = grab('Femur.l', budget=6000, cut=([0, fy['l'] - 0.15, 0], [0, 1, 0]))
SEG = ['L1-L2', 'L2-L3', 'L3-L4', 'L4-L5', 'L5-S1']
for s in SEG:
    parts[f'disc-{s}'] = grab(f'Intervertebral disc {s}')
heads = []
for s in ('r', 'l'):
    F = raw(f'Femur.{s}')
    top = F[F[:, 1] > F[:, 1].max() - 0.05]
    top = top[np.abs(top[:, 0]) < np.quantile(np.abs(top[:, 0]), 0.5)]  # the head is the medial part (not the trochanter)
    c, r, e = refine(top, tol=0.0015)
    heads.append((c, r))
origin = (heads[0][0] + heads[1][0]) / 2
segs = {}
for s in SEG:
    P = verts(parts[f'disc-{s}'])
    c = P.mean(0)
    w = np.linalg.svd(P - c, full_matrices=False)[2][2]
    if w[1] < 0:
        w = -w
    h = (P - c) @ w
    hh = np.quantile(h, 0.98) - np.quantile(h, 0.02)
    depth = P[:, 2].max() - P[:, 2].min()
    lower = c - w * hh / 2
    segs[s] = {'centre': c - origin, 'normal': w, 'height_mm': float(hh * 1000), 'depth_mm': float(depth * 1000),
               'anterior_z': P[:, 2].max() - origin[2], 'posterior_z': P[:, 2].min() - origin[2],
               'rotation_centre': np.array([c[0], lower[1], c[2] - depth / 6]) - origin}
HB = verts(parts['hip-r'])
upper = HB[HB[:, 1] > HB[:, 1].max() - 0.09]
asis = near_extreme(upper, np.array([0, 0, 1.0]), 0.004)
psis = near_extreme(upper, np.array([0, 0, -1.0]), 0.004)
info = {'segments': segs, 'femoral_heads': [heads[0][0] - origin, heads[1][0] - origin], 'femoral_head_radius': [heads[0][1], heads[1][1]],
        'asis': asis - origin, 'psis': psis - origin,
        'pelvic_tilt_deg': float(np.degrees(np.arctan2(asis[1] - psis[1], asis[2] - psis[2])))}
for k, o in parts.items():
    material(o, 'disc' if k.startswith('disc') else 'bone')
export('spine', parts, origin, info)
print('done')
