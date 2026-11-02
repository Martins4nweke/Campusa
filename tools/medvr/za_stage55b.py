# Usage (Blender 4.2+ or the bpy Python module):
#   python za_stage54.py -- <Z-Anatomy Startup.blend> <joints folder (with shoulder.json)>
# Z-Anatomy: https://github.com/Z-Anatomy/Models-of-human-anatomy (CC BY-SA 4.0). Output stays CC BY-SA 4.0.
#
# Stage 55b models for the kinesiology library:
#   limb.raw.glb + limb.json   right hip bone, femur (head and neck as their own piece, so the neck angles can change),
#                              patella, tibia, fibula; origin = centre of the femoral head; measured: neck-shaft angle
#                              (inclination), anteversion (against the posterior condylar line), ASIS, patella centre,
#                              tibial tuberosity, knee and ankle centres, tip of the greater trochanter
#   foot.raw.glb + foot.json   lower 10 cm of the tibia and fibula and every bone of the foot; origin = the talar
#                              trochlea centre (as ankle.json); the ankle axis, a subtalar axis from the bones, the
#                              navicular tuberosity and the ground, the first metatarsal head, the plantar aponeurosis
#                              line, the lateral ankle ligaments (ATFL, CFL, PTFL) and the midtarsal hinge
#   jaw.raw.glb + jaw.json     mandible, temporal bones, maxillae, incisors, TMJ discs; origin = midpoint of the two
#                              condyle centres; incisor tips, the condylar axis, the slope of the articular eminence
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


def grab(za_name, subdiv=0, cut=None, budget=None, cuts=None):
    src = bpy.data.objects[za_name]
    me = bpy.data.meshes.new_from_object(src.evaluated_get(dg), depsgraph=dg)
    me.transform(src.matrix_world)
    bm = bmesh.new()
    bm.from_mesh(me)
    for cc in ([cut] if cut is not None else []) + list(cuts or []):
        co, no = to_blender(cc[0]), to_blender(cc[1])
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
    return c, r


def ends(P):
    c = P.mean(0)
    ax = np.linalg.svd(P - c, full_matrices=False)[2][0]
    t = (P - c) @ ax
    return P[t < np.quantile(t, 0.06)].mean(0), P[t > np.quantile(t, 0.94)].mean(0), ax


def ang(u, v):
    return float(np.degrees(np.arccos(np.clip(np.dot(unit(u), unit(v)), -1, 1))))


def flat(v, n):
    v = np.asarray(v, float)
    return unit(v - n * (v @ n))


J = os.path.join
knee = json.load(open(J(OUT, 'knee.json')))
ankle = json.load(open(J(OUT, 'ankle.json')))

# ------------------------------------------------------------------ lower limb
F = raw('Femur.r')
top = F[F[:, 1] > F[:, 1].max() - 0.05]
top = top[np.abs(top[:, 0]) < np.quantile(np.abs(top[:, 0]), 0.5)]
hc, hr = refine(top, tol=0.0015)
L = F[:, 1].max() - F[:, 1].min()
mid = F[(F[:, 1] > F[:, 1].min() + 0.25 * L) & (F[:, 1] < F[:, 1].min() + 0.75 * L)]
shaft = np.linalg.svd(mid - mid.mean(0), full_matrices=False)[2][0]
if shaft[1] > 0:
    shaft = -shaft  # pointing down the femur
d = np.linalg.norm(F - hc, axis=1)
ring = F[(d > 0.032) & (d < 0.038) & (F[:, 1] > hc[1] - 0.035)]
# the neck: the part of that shell lying towards the shaft (not the head's far side)
ring = ring[(ring - hc) @ np.array([-np.sign(hc[0]) * 0 - 1.0 * np.sign(-hc[0] or 1), 0, 0]) > -1] if False else ring
side = np.sign(mid.mean(0)[0] - hc[0])  # the shaft lies on this side of the head (lateral)
ring = ring[(ring[:, 0] - hc[0]) * side > 0.005]
neck_c = ring.mean(0)
nvec = unit(hc - neck_c)  # neck axis pointing to the head
incl = ang(nvec, shaft)
low = F[F[:, 1] < F[:, 1].min() + 0.04]
xm = np.median(low[:, 0])
medC = low[(low[:, 0] - xm) * (-side) > 0.008]
latC = low[(low[:, 0] - xm) * side > 0.008]
pm, pl = medC[np.argmin(medC[:, 2])], latC[np.argmin(latC[:, 2])]
cond = pm - pl
ante = ang(flat(nvec, -shaft), flat(cond, -shaft))
ante_sign = np.sign(flat(nvec, -shaft)[2])  # head pointing forwards = anteversion
gt_side = F[((F[:, 0] - hc[0]) * side > 0.04) & (F[:, 1] > hc[1] - 0.06)]
gt_tip = gt_side[np.argmax(gt_side[:, 1])]
base = hc - nvec * (hr + 0.02)
y_cut = hc[1] - 0.04
fem_head = grab('Femur.r', cuts=[(base, nvec), ([0, y_cut, 0], [0, 1, 0])])
fem_low = grab('Femur.r', budget=9000, cuts=[(base, nvec), ([0, y_cut, 0], [0, -1, 0])])
fem_rest = grab('Femur.r', budget=9000, cut=(base, -nvec))
hipb = grab('Hip bone.r', budget=9000)
pat = grab('Patella.r', subdiv=1)
tib = grab('Tibia.r', budget=8000)
fib = grab('Fibula.r', budget=4000)
HB = verts(hipb)
upper = HB[HB[:, 1] > HB[:, 1].max() - 0.09]
asis = near_extreme(upper, np.array([0, 0, 1.0]), 0.004)
ko = np.asarray(knee['origin_atlas'])
ao = np.asarray(ankle['origin_atlas'])
info = {
    'head_radius': hr, 'neck_axis': nvec, 'shaft_axis_down': shaft, 'neck_base': base - hc, 'inclination_deg': incl,
    'anteversion_deg': float(ante * ante_sign), 'posterior_condyles': [pm - hc, pl - hc],
    'greater_trochanter_tip': gt_tip - hc, 'asis': asis - hc, 'patella_centre': verts(pat).mean(0) - hc,
    'tibial_tuberosity': np.asarray(knee['tibial_tuberosity']) + ko - hc, 'knee_centre': ko - hc, 'ankle_centre': ao - hc,
    'medial_side_sign': float(-side),
}
for o in (fem_head, fem_low, fem_rest, hipb, pat, tib, fib):
    material(o, 'bone')
export('limb', {'femur-head': fem_head, 'femur-low': fem_low, 'femur': fem_rest, 'hip-bone': hipb, 'patella': pat, 'tibia': tib, 'fibula': fib}, list(hc), info)

# ------------------------------------------------------------------ foot
ty = raw('Tibia.r')[:, 1].min()
TOES = ['first', 'second', 'third', 'fourth', 'fifth']
objs = {'tibia': grab('Tibia.r', cut=([0, ty + 0.10, 0], [0, -1, 0])), 'fibula': grab('Fibula.r', cut=([0, ty + 0.10, 0], [0, -1, 0])),
        'talus': grab('Talus.r', subdiv=1), 'calcaneus': grab('Calcaneus.r', subdiv=1), 'navicular': grab('Navicular bone.r'), 'cuboid': grab('Cuboid bone.r'),
        'cuneiform-m': grab('Medial cuneiform bone.r'), 'cuneiform-i': grab('Intermediate cuneiform bone.r'), 'cuneiform-l': grab('Lateral cuneiform bone.r')}
for i, t in enumerate(TOES):
    objs[f'mt{i + 1}'] = grab(f'{t.capitalize()} metatarsal bone.r')
    objs[f'pp{i + 1}'] = grab(f'Proximal phalanx of {t} finger of foot.r')
    if i > 0:
        objs[f'mp{i + 1}'] = grab(f'Middle phalanx of {t} finger of foot.r')
    objs[f'dp{i + 1}'] = grab(f'Distal phalanx of {t} finger of foot.r')
o = ao
V_ = {k: verts(v) - o for k, v in objs.items()}
foot_pts = np.vstack([V_[k] for k in V_ if k not in ('tibia', 'fibula')])
ground = foot_pts[:, 1].min()
CAL, TAL, NAV = V_['calcaneus'], V_['talus'], V_['navicular']
med = 1.0  # medial is +X on the right
nav_tub = NAV[np.argmax(NAV[:, 0])]
# subtalar axis from the bones: the posterolateral plantar calcaneus to the superomedial talar neck
back = CAL[CAL[:, 2] < CAL[:, 2].min() + 0.012]
p_back = back[np.argmin(back[:, 0] * med + back[:, 1])]
front = TAL[TAL[:, 2] > TAL[:, 2].max() - 0.018]
p_front = front[np.argmax(front[:, 0] * med + front[:, 1])]
st_axis = unit(p_front - p_back)
mt1a, mt1b, _ = ends(V_['mt1'])
if mt1a[2] > mt1b[2]:
    mt1a, mt1b = mt1b, mt1a  # base, then head (forwards)
mt2a, mt2b, _ = ends(V_['mt2'])
if mt2a[2] > mt2b[2]:
    mt2a, mt2b = mt2b, mt2a
foot_axis = unit(np.r_[mt2b[0] - CAL[:, 0].mean(), 0, mt2b[2] - CAL[:, 2].mean()])
st_incl = float(np.degrees(np.arcsin(st_axis[1])))
st_dev = ang(np.r_[st_axis[0], 0, st_axis[2]], foot_axis)
M1 = V_['mt1']
headpts = M1[np.linalg.norm(M1 - mt1b, axis=1) < 0.014]
mh_c, mh_r = refine(headpts, tol=0.0012)
pp1a, pp1b, _ = ends(V_['pp1'])
if pp1a[2] > pp1b[2]:
    pp1a, pp1b = pp1b, pp1a
pf_origin = CAL[np.argmin(CAL[:, 1] + 0.3 * CAL[:, 2])]
pp1 = V_['pp1']
pf_insert = pp1[np.argmin(pp1[:, 1] + 2 * np.abs(pp1[:, 2] - pp1a[2]))]
talar_head = TAL[np.argmax(TAL[:, 2])]
cc_joint = CAL[np.argmax(CAL[:, 2])]
ligs = {}
for key, nm, to in (('atfl', 'Anterior talofibular ligament.r', 'talus'), ('cfl', 'Calcaneofibular ligament.r', 'calcaneus'), ('ptfl', 'Posterior talofibular ligament.r', 'talus')):
    P = raw(nm) - o
    a, b, _ = ends(P)
    fb = V_['fibula']
    da = np.linalg.norm(fb - a, axis=1).min()
    db = np.linalg.norm(fb - b, axis=1).min()
    fa, fo = (a, b) if da < db else (b, a)
    ligs[key] = {'name': nm.replace('.r', ''), 'from': 'leg', 'to': to, 'fibres': [list(np.r_[fa, fo])]}
info = {
    'ankle_axis': ankle['axis'], 'subtalar_axis': st_axis, 'subtalar_point': p_back, 'subtalar_inclination_deg': st_incl, 'subtalar_deviation_deg': st_dev,
    'foot_axis': foot_axis, 'ground_y': ground, 'navicular_tuberosity': nav_tub, 'mt1_head_centre': mh_c, 'mt1_head_radius': mh_r,
    'mtp1_axis': unit(np.cross(unit(mt1b - mt1a), [0, 1.0, 0])), 'pf_origin': pf_origin, 'pf_insert': pf_insert,
    'talar_head': talar_head, 'cc_joint': cc_joint, 'ligaments': ligs,
}
for oo in objs.values():
    material(oo, 'bone')
export('foot', objs, list(o), info)

# ------------------------------------------------------------------ jaw
objs = {'mandible': grab('Mandible', budget=10000)}
for s_ in ('r', 'l'):
    objs[f'temporal-{s_}'] = grab(f'Temporal bone.{s_}', budget=5000)
    objs[f'maxilla-{s_}'] = grab(f'Maxilla.{s_}', budget=2500)
    for t in ('Upper medial incisor', 'Upper lateral incisor', 'Lower medial incisor', 'Lower lateral incisor'):
        objs[f"{t.split()[0].lower()}-{t.split()[1]}-{s_}"] = grab(f'{t}.{s_}')
    objs[f'disc-{s_}'] = grab(f'Articular disc of temporomandibular joint.{s_}')
M = verts(objs['mandible'])
post = M[M[:, 2] < M[:, 2].min() + 0.03]
cond = {}
for s_, sg in (('r', -1), ('l', 1)):
    P = post[post[:, 0] * sg > 0.02]
    topc = P[P[:, 1] > P[:, 1].max() - 0.008]
    cond[s_] = refine(topc, tol=0.0012)
origin = (cond['r'][0] + cond['l'][0]) / 2
lower = np.vstack([verts(objs[k]) for k in objs if k.startswith('lower-medial')])
upperT = np.vstack([verts(objs[k]) for k in objs if k.startswith('upper-medial')])
li = lower[lower[:, 1] > lower[:, 1].max() - 0.002].mean(0)
ui = upperT[upperT[:, 1] < upperT[:, 1].min() + 0.002].mean(0)
T = verts(objs['temporal-r'])
c = cond['r'][0]
near = T[np.abs(T[:, 0] - c[0]) < 0.008]
fossa = near[(np.abs(near[:, 2] - c[2]) < 0.005) & (near[:, 1] > c[1])]
fossa_pt = fossa[np.argmin(fossa[:, 1])] if len(fossa) else c + [0, cond['r'][1], 0]
emi = near[(near[:, 2] > c[2] + 0.006) & (near[:, 2] < c[2] + 0.028) & (near[:, 1] < c[1] + 0.02)]
em_pt = emi[np.argmin(emi[:, 1])] if len(emi) else fossa_pt + [0, -0.007, 0.018]
info = {
    'condyle_r': cond['r'][0] - origin, 'condyle_l': cond['l'][0] - origin, 'condyle_radius': (cond['r'][1] + cond['l'][1]) / 2,
    'lower_incisor_tip': li - origin, 'upper_incisor_tip': ui - origin, 'fossa_roof_r': fossa_pt - origin, 'eminence_r': em_pt - origin,
    'eminence_slope_deg': float(np.degrees(np.arctan2(fossa_pt[1] - em_pt[1], em_pt[2] - fossa_pt[2]))),
    'eminence_run_mm': float((em_pt[2] - fossa_pt[2]) * 1000), 'closed_gap_mm': float(np.linalg.norm(li - ui) * 1000),
}
for k, oo in objs.items():
    material(oo, 'disc' if k.startswith('disc') else 'bone')
export('jaw', objs, list(origin), info)
print('done')
