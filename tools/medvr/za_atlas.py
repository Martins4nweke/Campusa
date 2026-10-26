# Export the MedVR anatomy atlas from Z-Anatomy (CC BY-SA 4.0, from BodyParts3D) in light pieces.
#
#   python za_atlas.py -- <Startup.blend> <out_dir> [region ...]
#
# Regions: upper-limb (right), lower-limb (right), spine (both sides). For each region and system
# (bone, muscle, ligament, fascia, nerve, artery, vein, attach) one GLB is written, plus:
#   <region>/index.json  every structure: name, system, depth (superficial/deep muscles), chunk
#   <region>/paths.json  the course of each nerve and vessel (for labels written along them)
# Body coordinates are kept (metres, feet at 0), converted to glTF: +Y up, front of the body faces +Z,
# right side of the body is -X. All regions therefore line up with each other.
# Compress afterwards with gltfpack (see build_atlas.sh); names and extras are kept.
import bpy, bmesh, json, os, re, sys
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
SRC, OUT = args[0], args[1]
ONLY = set(args[2:])

bpy.ops.wm.open_mainfile(filepath=SRC)
C = bpy.data.collections


def objs_in(name):
    c = C.get(name)
    return set(c.all_objects) if c else set()


TOP = {
    '1: Skeletal system': 'bone',
    '3: Joints': 'ligament',
    '4: Muscular system': 'muscle',
    '5: Cardiovascular system': 'vessel',
    '7: Nervous system & Sense organs': 'nerve',
}
TOP_SETS = {k: objs_in(c) for c, k in TOP.items()}
SUPERFICIAL = {o.name for o in objs_in('Superficial muscles')}

FASCIA = re.compile(r'fascia|fasciae|aponeurosis|intermuscular septum|retinacul|iliopectineal arch|iliotibial tract', re.I)
SHEATH = re.compile(r'tendon sheath|synovial sheath|bursa', re.I)
VEIN = re.compile(r'\bvein|veins\b|venous|vena\b|sinus', re.I)


def system_of(o):
    for k, s in TOP_SETS.items():
        if o in s:
            if k == 'muscle':
                if FASCIA.search(o.name) and not re.search(r'tensor fasciae', o.name, re.I):
                    return 'fascia'
                if SHEATH.search(o.name):
                    return 'ligament'
                return 'muscle'
            if k == 'vessel':
                return 'vein' if VEIN.search(o.name) else 'artery'
            return k
    return None


SIDE = re.compile(r'\.(r|l)$')
OTHER_SUFFIX = re.compile(r'\.(j|i|t|s|g|ol|or|el|er)$')


def display(name):
    n = SIDE.sub('', name).strip()
    n = n.strip('()').strip()
    return n[0].upper() + n[1:] if n else n


GIRDLE_UL = re.compile(r'(^scapula|trapezius|latissimus dorsi|pectoralis (major|minor)|serratus anterior|rhomboid|levator scapulae|subclavius|\baxillary (artery|vein)|\bsubclavian (artery|vein)|cephalic vein|basilic vein|brachial plexus|thoracoacromial|subscapular artery|circumflex scapular artery|thoracodorsal artery|lateral thoracic artery)', re.I)
GIRDLE_LL = re.compile(r'(^hip bone|gluteus|piriformis|ilio[- ]?psoas|psoas major|iliacus|obturator|gemellus|quadratus femoris|femoral (artery|vein|nerve)|great saphenous|small saphenous|sciatic nerve|lumbosacral|sacral plexus|superior gluteal|inferior gluteal)', re.I)
SPINE_NERVE = re.compile(r'spinal cord|cauda equina|filum terminale|conus|spinal dura|arachnoid|pia mater|(cervical|thoracic|lumbar|sacral|coccygeal) (spinal )?nerve|spinal nerve|posterior ram|anterior ram|dorsal ram|ventral ram|rootlets|roots of', re.I)

REGIONS = {
    'upper-limb': dict(cols=['Right upper limb'], extra=GIRDLE_UL, sides={'r', None}),
    'lower-limb': dict(cols=['Right lower limb', 'Gluteal region', 'Deep gluteal muscles', 'Superficial gluteal muscles'], extra=GIRDLE_LL, sides={'r', None}),
    'spine': dict(cols=['Vertebral column', 'Back', 'Spinal cord', 'Spinal dura', 'Erector spinae', 'Transversospinal muscles', 'Epaxial muscles'], extra=SPINE_NERVE, sides={'r', 'l', None}),
}
ALL_SPINE_BONES = re.compile(r'^(vertebra [ctl]\d+|atlas \(c1\)|axis \(c2\)|sacrum|coccyx|intervertebral disc|nucleus pulposus|anulus fibrosus)', re.I)

# Budgets (fraction of triangles kept); thin structures are rebuilt from their curves at low resolution.
KEEP = {'bone': 0.45, 'muscle': 0.32, 'ligament': 0.5, 'fascia': 0.25, 'nerve': 1.0, 'artery': 1.0, 'vein': 1.0, 'attach': 0.45}
MIN_TRIS = 60
COLORS = {
    'bone': (0.86, 0.81, 0.70, 1), 'muscle': (0.66, 0.19, 0.17, 1), 'ligament': (0.62, 0.72, 0.80, 1),
    'fascia': (0.92, 0.90, 0.86, 1), 'nerve': (0.95, 0.80, 0.25, 1), 'artery': (0.85, 0.12, 0.12, 1),
    'vein': (0.20, 0.35, 0.80, 1), 'origin': (0.86, 0.15, 0.15, 1), 'insertion': (0.15, 0.35, 0.86, 1),
}

def gl(v):  # Blender world (Z up, front -Y) -> glTF (Y up, front +Z)
    return [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]


def candidates(region):
    spec = REGIONS[region]
    pool = set()
    for c in spec['cols']:
        pool |= objs_in(c)
    for o in bpy.data.objects:
        if spec['extra'].search(display(o.name)):
            pool.add(o)
        if region == 'spine' and ALL_SPINE_BONES.search(o.name):
            pool.add(o)
    out = []
    for o in pool:
        if o.type not in ('MESH', 'CURVE') or OTHER_SUFFIX.search(o.name):
            continue
        try:
            if o.hide_get():
                continue
        except RuntimeError:
            continue
        m = SIDE.search(o.name)
        side = m.group(1) if m else None
        if side not in spec['sides']:
            continue
        if region != 'spine' and re.match(r'left ', o.name, re.I):
            continue
        if region == 'spine' and side and system_of(o) not in ('muscle', 'nerve', 'ligament', 'fascia', 'bone'):
            continue
        sys_ = system_of(o)
        if not sys_:
            continue
        if o.type == 'MESH' and not len(o.data.polygons):
            continue
        out.append((o, sys_, side))
    return out


def keyname(o, region):
    m = SIDE.search(o.name)
    side = m.group(1) if m else None
    return display(o.name) + (f' ({"right" if side == "r" else "left"})' if region == 'spine' and side else '')


def parent_of(o, sys_, region):
    # The branch this nerve or vessel comes from (Z-Anatomy parents branches to their trunk), for tracing a course.
    p = o.parent
    while p is not None:
        if p.type in ('MESH', 'CURVE') and system_of(p) == sys_ and not OTHER_SUFFIX.search(p.name):
            return keyname(p, region)
        p = p.parent
    return None


def lighten_curve(o):
    cu = o.data
    cu.resolution_u = min(cu.resolution_u, 6)
    if cu.bevel_depth > 0:
        cu.bevel_resolution = min(cu.bevel_resolution, 1)


def mesh_copy(o, dg):
    ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
    me.transform(o.matrix_world)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    return me


def course(o):
    pts = []
    for sp in o.data.splines:
        seq = [p.co for p in sp.bezier_points] if sp.type == 'BEZIER' else [Vector(p.co[:3]) for p in sp.points]
        if len(seq) >= 2:
            pts.append([gl(o.matrix_world @ Vector(c)) for c in seq])
    pts.sort(key=len, reverse=True)
    return pts[:3]


def material(key):
    m = bpy.data.materials.get('medvr-' + key)
    if m:
        return m
    m = bpy.data.materials.new('medvr-' + key)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = COLORS[key]
    b.inputs['Roughness'].default_value = 0.6 if key != 'bone' else 0.75
    return m


def export_region(region):
    for o in bpy.data.objects:
        if o.type == 'CURVE':
            lighten_curve(o)
    dg = bpy.context.evaluated_depsgraph_get()
    items = candidates(region)
    scene = bpy.data.scenes.new('atlas-' + region)
    bpy.context.window.scene = scene
    index, paths, by_sys, used = [], {}, {}, set()
    muscles = []
    for o, sys_, side in sorted(items, key=lambda t: t[0].name):
        me = mesh_copy(o, dg)
        if not len(me.polygons):
            continue
        key = keyname(o, region)
        if key in used:
            continue
        used.add(key)
        ob = bpy.data.objects.new(key, me)
        scene.collection.objects.link(ob)
        me.materials.clear()
        me.materials.append(material(sys_))
        tris = len(me.polygons)
        target = max(MIN_TRIS, int(tris * KEEP[sys_]))
        if tris > target:
            mod = ob.modifiers.new('dec', 'DECIMATE')
            mod.ratio = target / tris
        depth = ('superficial' if o.name in SUPERFICIAL else 'deep') if sys_ == 'muscle' else None
        ob['medvr'] = {'name': key, 'system': sys_, **({'depth': depth} if depth else {})}
        by_sys.setdefault(sys_, []).append(ob)
        entry = {'name': key, 'system': sys_, **({'depth': depth} if depth else {})}
        if sys_ in ('nerve', 'artery', 'vein'):
            par = parent_of(o, sys_, region)
            if par:
                entry['parent'] = par
        index.append(entry)
        if o.type == 'CURVE' and sys_ in ('nerve', 'artery', 'vein'):
            c = course(o)
            if c:
                paths[key] = c
        if sys_ == 'muscle':
            muscles.append((o, key, side))
    # Origin (red) and insertion (blue) areas of each muscle, drawn on the bones.
    for o, key, side in muscles:
        base = SIDE.sub('', o.name)
        sfx = side or 'r'
        for kind, tag in (('origin', 'o'), ('insertion', 'e')):
            src = bpy.data.objects.get(f'{base}.{tag}{sfx}')
            if not src or src.type != 'MESH' or not len(src.data.polygons):
                continue
            me = mesh_copy(src, dg)
            ob = bpy.data.objects.new(f'{key} · {kind}', me)
            if len(me.polygons) > 400:
                d = ob.modifiers.new('dec', 'DECIMATE')
                d.ratio = max(0.2, 400 / len(me.polygons))
            scene.collection.objects.link(ob)
            me.materials.clear()
            me.materials.append(material(kind))
            ob['medvr'] = {'name': f'{key} · {kind}', 'system': 'attach', 'muscle': key, 'kind': kind}
            by_sys.setdefault('attach', []).append(ob)
    os.makedirs(os.path.join(OUT, region), exist_ok=True)
    counts = {}
    for sys_, objs in by_sys.items():
        bpy.ops.object.select_all(action='DESELECT')
        for ob in objs:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        path = os.path.join(OUT, region, f'{sys_}.raw.glb')
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                                  export_extras=True, export_yup=True, export_normals=True,
                                  export_texcoords=False, export_materials='EXPORT', export_animations=False)
        counts[sys_] = len(objs)
    with open(os.path.join(OUT, region, 'index.json'), 'w') as f:
        json.dump({'region': region, 'structures': index}, f, separators=(',', ':'))
    with open(os.path.join(OUT, region, 'paths.json'), 'w') as f:
        json.dump(paths, f, separators=(',', ':'))
    print('REGION', region, counts, 'paths', len(paths))


for r in REGIONS:
    if not ONLY or r in ONLY:
        export_region(r)
