# Usage (Blender 4.2+ or the bpy Python module):
#   python za_joints.py -- <Z-Anatomy Startup.blend> <out folder>
# Z-Anatomy: https://github.com/Z-Anatomy/Models-of-human-anatomy (CC BY-SA 4.0). Output stays CC BY-SA 4.0.
#
# The real-bone joint models for the kinesiology library (convex-concave rule, roll, slide and spin):
#   shoulder.raw.glb  scapula, clavicle, humerus                  origin = centre of the humeral head
#   hip.raw.glb       hip bone, proximal femur, acetabular labrum   origin = centre of the femoral head
#   knee.raw.glb      distal femur, proximal tibia and fibula,      origin = midpoint of the centres of the two
#                     patella, menisci                              posterior femoral condyles (flexion axis)
# plus <joint>.json with the surfaces fitted to the real bones (sphere fits, condyle circles, plateau edges),
# all in metres, glTF axes (+Y up, front +Z, right side at -X), measured from the joint's origin.
# The joint ends get one level of subdivision so the articular surfaces render smoothly; no shape is invented.
# Compress afterwards: npx gltfpack@0.25 -i <x>.raw.glb -o <x>.glb -cc -kn -km
import bpy, bmesh, json, os, sys
import numpy as np
from mathutils import Matrix, Vector

SRC, OUT = sys.argv[-2], sys.argv[-1]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=SRC)
dg = bpy.context.evaluated_depsgraph_get()

COLORS = {'bone': (0.86, 0.80, 0.68, 1), 'cartilage': (0.55, 0.70, 0.82, 1)}


def gl(a):  # Blender (Z up, front -Y) -> glTF (Y up, front +Z)
    a = np.asarray(a, dtype=float)
    return np.stack([a[..., 0], a[..., 2], -a[..., 1]], axis=-1)


def to_blender(p):
    return Vector((p[0], -p[2], p[1]))


def grab(za_name, subdiv=0, cut=None, budget=None):
    """A clean world-space copy of a Z-Anatomy mesh. cut = (point, normal) in glTF axes: keep the side the normal points to."""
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


def sphere_fit(P):
    A = np.c_[2 * P, np.ones(len(P))]
    b = (P ** 2).sum(1)
    s, *_ = np.linalg.lstsq(A, b, rcond=None)
    c = s[:3]
    return c, float(np.sqrt(s[3] + c @ c))


def refine_sphere(P, c, r, tol=0.0015, rounds=4):
    for _ in range(rounds):
        d = np.linalg.norm(P - c, axis=1)
        keep = P[np.abs(d - r) < tol]
        if len(keep) < 30:
            break
        c, r = sphere_fit(keep)
    d = np.linalg.norm(P - c, axis=1)
    rms = float(np.sqrt(np.mean((d[np.abs(d - r) < tol] - r) ** 2)))
    return c, r, rms, int((np.abs(d - r) < tol).sum())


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

    def rnd(x):
        if isinstance(x, dict):
            return {k: rnd(v) for k, v in x.items()}
        if isinstance(x, (list, tuple, np.ndarray)):
            return [rnd(v) for v in x]
        if isinstance(x, (float, np.floating)):
            return round(float(x), 5)
        return x
    info['origin_atlas'] = origin
    json.dump(rnd(info), open(os.path.join(OUT, f'{name}.json'), 'w'), indent=1)
    print(name, json.dumps(rnd({k: v for k, v in info.items() if not isinstance(v, (list, np.ndarray)) or len(v) <= 3})))


# ------------------------------------------------------------------ shoulder
hum = grab('Humerus.r', subdiv=1)
sca = grab('Scapula.r', budget=12000)
cla = grab('Clavicle.r')
H = verts(hum)
top = H[H[:, 1] > H[:, 1].max() - 0.045]
med = top[top[:, 0] > np.median(top[:, 0])]  # right side is -X, so medial is +X
c0, r0 = sphere_fit(med)
hc, hr, hrms, hn = refine_sphere(H, c0, r0)
S = verts(sca)
d = np.linalg.norm(S - hc, axis=1)
near = S[(d > hr - 0.002) & (d < hr + 0.006)]
n0 = unit(near[np.argmin(np.linalg.norm(near - hc, axis=1))] - hc)
glen = near[((near - hc) @ n0) / np.linalg.norm(near - hc, axis=1) > np.cos(np.radians(42))]
gc = glen.mean(0)
gn = unit(gc - hc)  # from head centre to the glenoid: the contact normal (points medially)
up = unit(np.array([0, 1, 0]) - gn * gn[1])
fw = np.cross(gn, up)
gs, gfw = (glen - gc) @ up, (glen - gc) @ fw
gr_c, gr_r = sphere_fit(glen)
rel = S - hc
acro = S[(rel @ np.array([0, 1, 0]) > 0.5 * hr) & (rel @ gn < 0.25 * hr) & (np.linalg.norm(rel, axis=1) < hr + 0.035)]
gap = float(np.linalg.norm(acro - hc, axis=1).min() - hr) if len(acro) else None
Hd = H[H[:, 1] < H[:, 1].min() + 0.03]
elbow = Hd.mean(0)
rng = np.random.default_rng(1)
acro_s = acro[rng.choice(len(acro), size=min(400, len(acro)), replace=False)] if len(acro) else acro
info = {
    'head_centre': [0, 0, 0], 'head_radius': hr, 'head_fit_rms_mm': hrms * 1000, 'head_fit_points': hn,
    'glenoid_centre': gc - hc, 'glenoid_normal': gn, 'glenoid_up': up,
    'glenoid_superior_mm': gs.max() * 1000, 'glenoid_inferior_mm': -gs.min() * 1000,
    'glenoid_anterior_mm': gfw.max() * 1000, 'glenoid_posterior_mm': -gfw.min() * 1000,
    'glenoid_radius_of_curvature': gr_r, 'glenoid_points': len(glen),
    'subacromial_gap_mm': gap * 1000 if gap is not None else None,
    'elbow_centre': elbow - hc, 'acromion_points': (acro_s - hc),
}
for o, k in ((hum, 'bone'), (sca, 'bone'), (cla, 'bone')):
    material(o, k)
export('shoulder', {'humerus': hum, 'scapula': sca, 'clavicle': cla}, list(hc), info)

# ------------------------------------------------------------------ hip
fem_full = verts(grab('Femur.r'))
top_y = fem_full[:, 1].max()
femh = grab('Femur.r', subdiv=1, cut=([0, top_y - 0.20, 0], [0, 1, 0]))
hipb = grab('Hip bone.r', subdiv=1)
lab = grab('Acetabular labrum.r')
F = verts(femh)
tp = F[F[:, 1] > F[:, 1].max() - 0.05]
mp = tp[tp[:, 0] > np.percentile(tp[:, 0], 60)]
c0, r0 = sphere_fit(mp)
fc, fr, frms, fnn = refine_sphere(F, c0, r0)
B = verts(hipb)
d = np.linalg.norm(B - fc, axis=1)
acet = B[(d > fr - 0.002) & (d < fr + 0.010)]
an = unit((acet - fc).mean(0))  # from head centre into the socket (medial, up, a little back)
knee_c = fem_full[fem_full[:, 1] < fem_full[:, 1].min() + 0.02].mean(0)
mech = unit(fc - knee_c)
ac_c, ac_r = sphere_fit(acet)
# how far the head can roll before the rim: angle from the socket axis to the rim, from the socket points
ang = np.degrees(np.arccos(np.clip(((acet - fc) @ an) / np.linalg.norm(acet - fc, axis=1), -1, 1)))
info = {
    'head_centre': [0, 0, 0], 'head_radius': fr, 'head_fit_rms_mm': frms * 1000, 'head_fit_points': fnn,
    'socket_axis': an, 'socket_radius_of_curvature': ac_r, 'socket_points': len(acet), 'socket_cover_deg': float(np.percentile(ang, 97)),
    'knee_centre': knee_c - fc, 'mechanical_axis': mech,
}
material(femh, 'bone'); material(hipb, 'bone'); material(lab, 'cartilage')
export('hip', {'femur': femh, 'hip-bone': hipb, 'acetabular-labrum': lab}, list(fc), info)

# ------------------------------------------------------------------ knee
bot_y = fem_full[:, 1].min()
femk = grab('Femur.r', subdiv=1, cut=([0, bot_y + 0.17, 0], [0, -1, 0]))
tib_full = verts(grab('Tibia.r'))
ty = tib_full[:, 1].max()
tib = grab('Tibia.r', subdiv=1, cut=([0, ty - 0.19, 0], [0, 1, 0]))
fib = grab('Fibula.r', cut=([0, ty - 0.19, 0], [0, 1, 0]))
pat = grab('Patella.r', subdiv=1)
mm = grab('Medial meniscus.r')
lm = grab('Lateral meniscus.r')
K = verts(femk)
T = verts(tib)
P = verts(pat)
mid_x = T[T[:, 1] > T[:, 1].max() - 0.015][:, 0].mean()  # between the two plateaus
cond = {}
for side, sel in (('medial', K[:, 0] > mid_x + 0.004), ('lateral', K[:, 0] < mid_x - 0.004)):
    C = K[sel]
    low = C[C[:, 1] < C[:, 1].min() + 0.03]
    post = low[low[:, 2] < np.percentile(low[:, 2], 55)]
    c0, r0 = sphere_fit(post)
    cc, cr, crms, cn = refine_sphere(C[C[:, 1] < C[:, 1].min() + 0.045], c0, r0, tol=0.0018)
    lowest = C[np.argmin(C[:, 1])]
    cond[side] = {'centre': cc, 'radius': cr, 'fit_rms_mm': crms * 1000, 'fit_points': cn, 'lowest': lowest}
origin = (cond['medial']['centre'] + cond['lateral']['centre']) / 2
axis = unit(cond['medial']['centre'] - cond['lateral']['centre'])  # points medially (+X for the right knee)
plat = {}
Ttop = T[T[:, 1] > T[:, 1].max() - 0.014]
for side, sel in (('medial', Ttop[:, 0] > mid_x + 0.004), ('lateral', Ttop[:, 0] < mid_x - 0.004)):
    Q = Ttop[sel]
    cx = cond[side]['lowest']
    plat[side] = {
        'anterior_z': Q[:, 2].max() - origin[2], 'posterior_z': Q[:, 2].min() - origin[2],
        'contact_rest': [cx[0] - origin[0], Q[:, 1].max() - origin[1], cx[2] - origin[2]],
        'surface_y': Q[:, 1].max() - origin[1],
    }
# trochlear groove: the front of the femur in a narrow strip under the patella, fitted with a circle (side view)
gx = P[:, 0].mean()
strip = K[(np.abs(K[:, 0] - gx) < 0.005) & (K[:, 2] > origin[2] + 0.005) & (K[:, 1] > origin[1] - 0.03) & (K[:, 1] < origin[1] + 0.03)]
floor = []
for y0 in np.arange(strip[:, 1].min(), strip[:, 1].max(), 0.003):
    sl = strip[(strip[:, 1] >= y0) & (strip[:, 1] < y0 + 0.003)]
    if len(sl):
        floor.append(sl[np.argmax(sl[:, 2])])
floor = np.array(floor)
A2 = np.c_[2 * floor[:, 1], 2 * floor[:, 2], np.ones(len(floor))]
s2, *_ = np.linalg.lstsq(A2, (floor[:, 1] ** 2 + floor[:, 2] ** 2), rcond=None)
troch = np.array([gx, s2[0], s2[1]])
troch_r = float(np.sqrt(s2[2] + s2[0] ** 2 + s2[1] ** 2))
band = T[(T[:, 1] < T[:, 1].max() - 0.025) & (T[:, 1] > T[:, 1].max() - 0.065)]
tub = band[np.argmax(band[:, 2])]
info = {
    'flexion_axis': axis,
    'medial_condyle': {k: (v - origin if k in ('centre', 'lowest') else v) for k, v in cond['medial'].items()},
    'lateral_condyle': {k: (v - origin if k in ('centre', 'lowest') else v) for k, v in cond['lateral'].items()},
    'medial_plateau': plat['medial'], 'lateral_plateau': plat['lateral'],
    'tibial_tuberosity': tub - origin, 'patella_inferior_pole': P[np.argmin(P[:, 1])] - origin,
    'patella_centre': P.mean(0) - origin,
    'trochlea_centre': troch - origin, 'trochlea_radius': troch_r, 'trochlea_points': len(floor),
    'intercondylar_mm': float(np.linalg.norm(cond['medial']['centre'] - cond['lateral']['centre']) * 1000),
}
for o in (femk, tib, fib, pat):
    material(o, 'bone')
material(mm, 'cartilage'); material(lm, 'cartilage')
export('knee', {'femur': femk, 'tibia': tib, 'fibula': fib, 'patella': pat, 'medial-meniscus': mm, 'lateral-meniscus': lm}, list(origin), info)
print('done')
