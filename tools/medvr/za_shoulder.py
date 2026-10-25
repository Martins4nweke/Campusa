# Usage (Blender 4.2+ or the bpy Python module):
#   python za_shoulder.py -- <Z-Anatomy Startup.blend> <out .glb> <out landmarks .json>
# Z-Anatomy: https://github.com/Z-Anatomy/Models-of-human-anatomy (CC BY-SA 4.0). Output stays CC BY-SA 4.0.
# Extract the right shoulder from Z-Anatomy (CC BY-SA 4.0) and export a phone-friendly GLB for MedVR.
# - parts renamed to MedVR names, modifiers applied, decimated to a triangle budget
# - centred on the humeral head (sphere fit), metres, glTF +Y up (front of body faces +Z, right side is -X)
# - each soft tissue gets a per-vertex "_WEIGHT" attribute: 0 = moves with the scapula, 1 = moves with the humerus
# - landmarks written to JSON for placing overlays
import bpy, bmesh, json, sys
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

SRC = sys.argv[-3]  # path to Z-Anatomy's Startup.blend
OUT = sys.argv[-2]
LM_OUT = sys.argv[-1]

PARTS = {  # Z-Anatomy name -> (MedVR name, kind, target triangles)
    'Scapula.r': ('scapula', 'bone', 7000),
    'Clavicle.r': ('clavicle', 'bone', 1800),
    'Humerus.r': ('humerus', 'bone', 4500),
    'Acromial part of deltoid muscle.r': ('deltoid-acromial', 'muscle', 1800),
    'Clavicular part of deltoid muscle.r': ('deltoid-clavicular', 'muscle', 1800),
    'Scapular spinal part of deltoid muscle.r': ('deltoid-spinal', 'muscle', 1800),
    'Supraspinatus muscle.r': ('supraspinatus', 'muscle', 1400),
    'Infraspinatus muscle.r': ('infraspinatus', 'muscle', 1800),
    'Teres minor muscle.r': ('teres-minor', 'muscle', 1200),
    'Subscapularis muscle.r': ('subscapularis', 'muscle', 1800),
    'Articular capsule of glenohumeral joint.r': ('glenohumeral-capsule', 'capsule', 900),
    'Glenoid labrum.r': ('glenoid-labrum', 'capsule', 500),
    'Subacromial bursa.r': ('subacromial-bursa', 'bursa', 400),
}
COLORS = {'bone': (0.86, 0.80, 0.68, 1), 'muscle': (0.62, 0.17, 0.15, 1), 'capsule': (0.55, 0.66, 0.78, 1), 'bursa': (0.85, 0.72, 0.30, 1)}

bpy.ops.wm.open_mainfile(filepath=SRC)
dg = bpy.context.evaluated_depsgraph_get()

# Build clean copies in a fresh collection.
meshes = {}
for src_name, (name, kind, budget) in PARTS.items():
    src = bpy.data.objects[src_name]
    ev = src.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
    me.transform(src.matrix_world)  # bake world transform
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free()
    meshes[name] = (me, kind, budget)

scene_new = bpy.data.scenes.new('medvr')
coll = bpy.data.collections.new('medvr')
scene_new.collection.children.link(coll)
bpy.context.window.scene = scene_new

objs = {}
for name, (me, kind, budget) in meshes.items():
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    tris = len(me.polygons)
    if tris > budget:
        mod = o.modifiers.new('dec', 'DECIMATE')
        mod.ratio = budget / tris
        dg2 = bpy.context.evaluated_depsgraph_get()
        newme = bpy.data.meshes.new_from_object(o.evaluated_get(dg2), depsgraph=dg2)
        o.modifiers.clear()
        o.data = newme
    for p in o.data.polygons:
        p.use_smooth = True
    mat = bpy.data.materials.new(f'{kind}')
    mat.diffuse_color = COLORS[kind]
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = COLORS[kind]
    bsdf.inputs['Roughness'].default_value = 0.6 if kind == 'bone' else 0.5
    o.data.materials.clear(); o.data.materials.append(mat)
    objs[name] = o

def verts(o):
    return np.array([v.co[:] for v in o.data.vertices])

# Humeral head centre: least-squares sphere fit on the medial half of the top 4.5 cm of the humerus.
H = verts(objs['humerus'])
top = H[H[:, 2] > H[:, 2].max() - 0.045]
medial = top[top[:, 0] > np.median(top[:, 0])]  # right side is -X, so medial is larger X
A = np.c_[2 * medial, np.ones(len(medial))]
b = (medial ** 2).sum(1)
sol, *_ = np.linalg.lstsq(A, b, rcond=None)
centre = sol[:3]
radius = float(np.sqrt(sol[3] + (centre ** 2).sum()))
print('head centre (blender)', centre, 'radius', radius)

# Move everything so the head centre is the origin.
for o in objs.values():
    o.data.transform(__import__('mathutils').Matrix.Translation(Vector(-centre)))

# Per-vertex weight for soft tissue: how much it follows the humerus rather than the scapula/clavicle.
def tree(vs):
    t = KDTree(len(vs))
    for i, v in enumerate(vs): t.insert(v, i)
    t.balance(); return t
fixed = np.vstack([verts(objs['scapula']), verts(objs['clavicle'])])
tf, th = tree(fixed), tree(verts(objs['humerus']))
def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
for name, o in objs.items():
    kind = meshes[name][1]
    if kind == 'bone':
        continue
    vs = verts(o)
    dS = np.array([tf.find(v)[2] for v in vs]); dH = np.array([th.find(v)[2] for v in vs])
    w = smooth(dS / (dS + dH + 1e-9), 0.25, 0.75)
    if name in ('glenoid-labrum', 'subacromial-bursa'):
        w = np.zeros_like(w)  # labrum stays on the glenoid; bursa under the acromion
    attr = o.data.attributes.new('_WEIGHT', 'FLOAT', 'POINT')
    attr.data.foreach_set('value', w.astype(np.float32))
    print(name, 'weight mean %.2f' % w.mean())

# Landmarks (convert Blender coords to glTF: x, z, -y).
def gl(p): return [round(float(p[0]), 4), round(float(p[2]), 4), round(float(-p[1]), 4)]
Hc = verts(objs['humerus'])
S = verts(objs['scapula'])
SS = verts(objs['supraspinatus'])
D = np.vstack([verts(objs[n]) for n in ('deltoid-acromial', 'deltoid-clavicular', 'deltoid-spinal')])
lm = {
    'head_centre': [0, 0, 0],
    'head_radius': round(radius, 4),
    'humerus_distal': gl(Hc[Hc[:, 2].argmin()]),
    'humerus_mid': gl(Hc.mean(0)),
    'glenoid_centre': gl(S[np.argsort(np.linalg.norm(S, axis=1))[:40]].mean(0)),
    'acromion_tip': gl(S[S[:, 2].argmax()]),
    'supraspinatus_belly': gl(SS[SS[:, 0].argmax()] * 0.5 + SS.mean(0) * 0.5),
    'supraspinatus_medial': gl(SS[SS[:, 0].argmax()]),
    'deltoid_lateral': gl(D[D[:, 0].argmin()]),
    'deltoid_insertion': gl(D[D[:, 2].argmin()]),
    'bounds_min': gl(np.vstack([verts(o) for o in objs.values()]).min(0)),
    'bounds_max': gl(np.vstack([verts(o) for o in objs.values()]).max(0)),
}
json.dump(lm, open(LM_OUT, 'w'), indent=1)
print(json.dumps(lm))

# Export only this collection.
for o in bpy.context.view_layer.objects: o.select_set(False)
for o in objs.values(): o.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', use_selection=True, export_yup=True,
    export_apply=True, export_attributes=True, export_normals=True, export_texcoords=False,
    export_materials='EXPORT', export_extras=False,
    export_copyright='Derived from Z-Anatomy (CC BY-SA 4.0), itself derived from BodyParts3D. Modified for MedVR.',
)
tot = sum(len(o.data.polygons) for o in objs.values())
print('triangles', tot)
