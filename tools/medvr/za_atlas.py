# Export the MedVR anatomy atlas from Z-Anatomy (CC BY-SA 4.0, from BodyParts3D) in light pieces.
#
#   python za_atlas.py -- <Startup.blend> <out_dir> [region ...]
#
# Regions: upper-limb (right), lower-limb (right), spine (both sides), brain (both sides). For each region and system
# (bone, muscle, ligament, fascia, nerve, artery, vein, attach) one GLB is written, plus:
#   <region>/index.json  every structure: name, system, depth (superficial/deep muscles), chunk
#   <region>/paths.json  the course of each nerve and vessel (for labels written along them)
# Body coordinates are kept (metres, feet at 0), converted to glTF: +Y up, front of the body faces +Z,
# right side of the body is -X. All regions therefore line up with each other.
# Compress afterwards with gltfpack (see build_atlas.sh); names and extras are kept.
# Added by MedVR (not in the source model, marked "added" in index.json): the lateral and medial cords of the
# brachial plexus (curves joining the anterior divisions to their branches) and the internal capsule (a
# sheet of white matter shaped along the medial surface of the lentiform nucleus). Both illustrative.
# Brain region buckets reuse the system names: bone = brainstem and cerebellum, muscle = cerebral cortex,
# ligament = deep structures, fascia = ventricles and meninges, nerve = cranial nerves, artery = cerebral
# arteries, vein = venous sinuses (the lab shows brain names for them).
# LICENCES (read before adding regions): Z-Anatomy is CC BY-SA 4.0, but its licence file says it also includes
# material adapted from other models. Two of them are NON-COMMERCIAL and must never be exported, because MedVR is
# used commercially: "Anatomy of the Inner Ear" (University of Dundee, CC BY-NC-SA 4.0) and "Kidney" (Lissie
# Cowley, CC BY-NC 4.0). The University of Washington "White matter" model has no clear licence: also excluded.
# Compatible, credited in public/medvr/MODELS-LICENCE.txt: BodyParts3D (DBCLS, CC BY-SA 2.1 JP), Brainder brain
# meshes (CC BY-SA 3.0), "Cranial Nerves and Foramina" (University of Dundee, CAHID, CC BY 4.0).
# The exclusions below are checked for every object, whatever the region (see excluded_licence()).
import bpy, bmesh, json, os, re, sys
from mathutils import Vector
import math

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
SRC, OUT = args[0], args[1]
ONLY = set(args[2:])

bpy.ops.wm.open_mainfile(filepath=SRC)
C = bpy.data.collections


def gl_to_blender(p):  # glTF (Y up, front +Z) -> Blender world (Z up, front -Y)
    return Vector((p[0], -p[2], p[1]))


def add_nerve_curve(name, points, like):
    """A new nerve curve (same thickness and look as `like`), linked into the nervous system collection."""
    src = bpy.data.objects[like]
    cu = src.data.copy()
    cu.splines.clear()
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(points) - 1)
    for bp, p in zip(sp.bezier_points, points):
        bp.co = gl_to_blender(p)
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    ob = bpy.data.objects.new(name, cu)
    C['7: Nervous system & Sense organs'].objects.link(ob)
    ob['medvr_added'] = True
    return ob


# Lateral and medial cords of the brachial plexus (missing in the source model).
add_nerve_curve('Lateral cord of brachial plexus.r',
                [[-0.1104, 1.3994, -0.0145], [-0.128, 1.375, -0.012], [-0.150, 1.345, -0.010], [-0.1754, 1.3104, -0.0085]],
                'Posterior cord of brachial plexus.r')
add_nerve_curve('Medial cord of brachial plexus.r',
                [[-0.1009, 1.3991, -0.0101], [-0.116, 1.380, -0.008], [-0.1293, 1.3672, -0.0074]],
                'Posterior cord of brachial plexus.r')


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
    if n.startswith('(') and n.endswith(')'):
        n = n[1:-1].strip()  # "(Adductor minimus)": a part named in brackets
    n = n.replace('*', '').rstrip("'").strip()
    n = re.sub(r'\s+', ' ', n)
    return n[0].upper() + n[1:] if n else n


GIRDLE_UL = re.compile(r'(^scapula|trapezius|accessory nerve|latissimus dorsi|pectoralis (major|minor)|serratus anterior|rhomboid|levator scapulae|subclavius|\baxillary (artery|vein)|\bsubclavian (artery|vein)|cephalic vein|basilic vein|brachial plexus|thoracoacromial|subscapular artery|circumflex scapular artery|thoracodorsal artery|lateral thoracic artery)', re.I)
GIRDLE_LL = re.compile(r'(^hip bone|gluteus|piriformis|ilio[- ]?psoas|psoas major|iliacus|obturator|gemellus|quadratus femoris|femoral (artery|vein|nerve)|great saphenous|small saphenous|sciatic nerve|lumbosacral|sacral plexus|superior gluteal|inferior gluteal|nerve to obturator internus)', re.I)
SPINE_NERVE = re.compile(r'spinal cord|cauda equina|filum terminale|conus|spinal dura|arachnoid|pia mater|(cervical|thoracic|lumbar|sacral|coccygeal) (spinal )?nerve|spinal nerve|posterior ram|anterior ram|dorsal ram|ventral ram|rootlets|roots of|accessory nerve|dorsal scapular nerve|thoracodorsal nerve|intercostal nerves|iliohypogastric nerve|ilio-inguinal nerve|suboccipital nerve', re.I)

# ---- Brain ----
NERVOUS = objs_in('7: Nervous system & Sense organs')
VESSELS = objs_in('5: Cardiovascular system')


def in_head(o):
    from mathutils import Vector as V
    ws = [o.matrix_world @ V(c) for c in o.bound_box]
    z = sum(v.z for v in ws) / 8
    x = sum(v.x for v in ws) / 8
    return z > 1.50 and abs(x) < 0.12


BRAIN_SKIP = re.compile(r'buccal nerve|inferior alveolar|lingual nerve|mental nerve|nerve to mylohyoid|meningeal branch|chorda tympani|eyeball|cornea|\blens\b|iris|retina|sclera|vitreous|ciliary|zonular|lacrimal|nasolacrimal|cochlea\b|vestibule\b|tympanic|auditory tube|semicircular|meridians|equator|axis of eyeball|suspensory ligament|chamber|lat_fis|fissure|\?|lentiform|white matter of telencephalon|external axis|internal axis|caudal$', re.I)
CEREBELLUM_STEM = re.compile(r'cerebell|vermis|quadrangular lobule|semilunar lobule|biventral|gracile lobule|tonsil|flocculus|culmen|declive|folium|tuber of|pyramis|uvula|nodule|lingula|central lobule|wing of central|midbrain|pons|medulla|olive|pyramid|peduncle|colliculus|tegment|interpeduncular|red nucleus|nucleus of|nucleus ambiguus|salivatory|cochlear nucleus|vestibular nuclei|accessory nucleus', re.I)
CRANIAL_NERVE = re.compile(r'nerve|chorda tympani|ganglion|optic chiasm|optic tract', re.I)
MENINGES_CSF = re.compile(r'falx|tentorium|dura|pia\b|arachnoid|ventricle|aqueduct|central canal|choroid plexus|septum pellucidum', re.I)
CORTEX = re.compile(r'gyr|lobe\b|parietal lobule|pole|precuneus|cuneus|insula|operc|orbital part|triangular part|temporal plane', re.I)
BRAIN_ARTERY = re.compile(r'cerebral|communicating|basilar artery|vertebral artery|internal carotid|cerebellar artery|pontine|striate|callosomarginal|pericallosal|frontobasal|prefrontal|central sulcus|precentral sulcus|postcentral arterial|angular gyrus|parieto-occipital artery|temporo-occipital|temporal branch|posterior parietal artery|medial occipital artery|lateral occipital artery|insular branches|parietal branches of middle|temporal branches of middle|orbitofrontal|anterior spinal artery|ophthalmic artery', re.I)
BRAIN_VEIN = re.compile(r'sinus|confluence|great cerebral vein|basilar venous plexus', re.I)


# Taught with the brain but stored elsewhere in the source (endocrine glands), or reaching below the head.
BRAIN_EXTRA = re.compile(r'^(hypothalamus|pineal gland|adenohypophysis|neurohypophysis|vertebral artery\.[lr]|amygdaloid body\.[lr])$', re.I)
BRAIN_GROUP = re.compile(r'^(frontal lobe|parietal lobe|temporal lobe|occipital lobe|limbic lobe|diencephalon)\.g$', re.I)


def brain_group(o):
    """The lobe (or diencephalon) a brain part belongs to, so "frontal lobe" can show all of its gyri."""
    p = o.parent
    while p is not None:
        if BRAIN_GROUP.match(p.name):
            return p.name[:-2]
        p = p.parent
    return None


def brain_system(o):
    n = o.name
    if re.match(r'(pineal gland|adenohypophysis|neurohypophysis)$', n, re.I):
        return 'ligament'
    if o in NERVOUS:
        if BRAIN_SKIP.search(n) or (re.search(r'sulc', n, re.I) and not re.search(r'gyr', n, re.I)):
            return None
        if MENINGES_CSF.search(n):
            return 'fascia'
        if CRANIAL_NERVE.search(n) and not re.search(r'nucleus|nuclei', n, re.I):
            return 'nerve'
        if CEREBELLUM_STEM.search(n) and not re.search(r'septal', n, re.I):
            return 'bone'
        if CORTEX.search(n):
            return 'muscle'
        return 'ligament'
    if o in VESSELS:
        if BRAIN_VEIN.search(n):
            return 'vein'
        if BRAIN_ARTERY.search(n):
            return 'artery'
    return None


# ---- Head and neck ----
# Skull, teeth, cartilages of nose and larynx, cervical vertebrae; muscles of the face, chewing, tongue, eye
# (extraocular), larynx, and the neck; ligaments (TMJ, larynx, cervical spine); the cranial nerve branches,
# cervical plexus and nerves, sympathetic ganglia; extracranial arteries and veins (carotid, jugular systems).
# The eyeball's outer coat (sclera, cornea) is kept, with the bones, so the eye muscles can turn it.
# Left out: the brain (its own region), sense organs (eye internals, ear: licence and scope), lymph nodes and
# surface regions, cerebral arteries and the venous sinuses (in the brain region), viscera (thyroid, pharynx).
CNS_GROUP = re.compile(r'^(central nervous system|brain|spinal cord|sense organs|eye|eyeball|ear)(\.g)?$', re.I)
INTRACRANIAL = re.compile(r'cerebral|communicating|basilar artery|cerebellar artery|pontine|striate|callosomarginal|pericallosal|frontobasal|prefrontal|central sulcus|precentral sulcus|postcentral arterial|angular gyrus|parieto-occipital|temporo-occipital|temporal branch$|posterior parietal artery|medial occipital artery|lateral occipital artery|insular branches|parietal branches of middle|temporal branches of middle|orbitofrontal branches|sinus\b|confluence|great cerebral vein|basilar venous plexus|choroid|meningeal branch of|^\?', re.I)


def in_group(o, rx):
    if any(rx.match(c.name) for c in o.users_collection):
        return True
    p = o.parent
    while p is not None:
        if rx.match(p.name):
            return True
        p = p.parent
    return False


EYE_GLOBE = re.compile(r'^(Sclera|Cornea)\.[lr]$')  # the outer coat of each eyeball, for eye movements


def head_system(o):
    if o.get('medvr_source') == 'NIH3D-inner-ear':
        return 'organ'
    if EYE_GLOBE.match(o.name) and o.type == 'MESH':
        return 'bone'  # loaded with the bones (the movement engine needs it); the eye's inside stays out
    sys_ = system_of(o)
    if sys_ is None:
        return None
    if in_group(o, CNS_GROUP):
        return None
    if sys_ in ('artery', 'vein') and INTRACRANIAL.search(o.name):
        return None
    return sys_


# ---- Thorax ----
# Chest wall (ribs, sternum, costal cartilages, thoracic vertebrae; intercostals, transversus thoracis,
# subcostals, levatores costarum, serratus posterior, the diaphragm, and the pectoral and serratus anterior
# muscles that lie on it), the thoracic joints, and the contents: heart (chambers, valves, papillary muscles),
# lungs (lobes), trachea and bronchi, oesophagus, thymus, pleura; the great vessels, intercostal and internal
# thoracic vessels, azygos system; phrenic, vagus, intercostal nerves and the sympathetic trunk.
# Chosen by place: everything whose middle lies inside the rib cage (from the top of T1 to the bottom of T12),
# plus the Thorax and Heart collections. Left out: back muscles (spine region), spinal cord, lymph nodes,
# the upper limb beyond the chest wall, the abdomen below the diaphragm.
VISCERA = objs_in('8: Visceral systems') | objs_in('Heart') | objs_in('Thymus')
THORAX_BOX = None


def thorax_box():
    global THORAX_BOX
    if THORAX_BOX is None:
        from mathutils import Vector as V
        pts = []
        RIBCAGE = re.compile(r'^((first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) rib|rib \d|manubrium|body of sternum|sternum|xiphoid|vertebra t\d+)', re.I)
        for o in bpy.data.objects:
            if o.type == 'MESH' and RIBCAGE.match(o.name) and o in TOP_SETS['bone'] and len(o.data.polygons):
                pts += [o.matrix_world @ V(c) for c in o.bound_box]
        xs = [p.x for p in pts]; ys = [p.y for p in pts]; zs = [p.z for p in pts]
        THORAX_BOX = (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))
        print('THORAX BOX', [round(v, 3) for v in THORAX_BOX])
    return THORAX_BOX


def in_thorax(o):
    from mathutils import Vector as V
    x0, x1, y0, y1, z0, z1 = thorax_box()
    ws = [o.matrix_world @ V(c) for c in o.bound_box]
    c = sum(ws, V((0, 0, 0))) / 8
    return x0 * 0.92 < c.x < x1 * 0.92 and y0 - 0.02 < c.y < y1 + 0.02 and z0 + 0.01 < c.z < z1 - 0.005


THORAX_SKIP = re.compile(r'lymph node|lymphatic|thoracic duct|spinal cord|dura|arachnoid|pia mater|filum|cauda|rootlet|denticulate|spinal ganglion|'
                         r'tract\b|fasciculus|nucleus|central canal|intermedi.*substance|spinal reticular|hypothalamus|root of spinal nerve|\?|'
                         r'scapula|spinatus|subscapularis|teres|omohyoid|subscapular nerve|thoracodorsal|suprascapular|dorsal scapular|transverse cervical|'
                         r'brachial plexus|axillary|iliohypogastric', re.I)
# Organs and vessels of the upper abdomen lie under the dome of the diaphragm, inside the lower rib cage: left for
# the abdomen region.
ABDOMINAL = re.compile(r'liver|stomach|pancrea|colon|colic|duoden|gallbladder|bile|omentum|omental|mesocolon|suprarenal|renal|hepatic|'
                       r'gastr|splenic|mesenteric|coeliac|lumbar|abdominal|marginal artery|inferior phrenic|ascending lumbar|subcostal (artery|vein)', re.I)
BACK = None


def thorax_system(o):
    global BACK
    if BACK is None:
        BACK = objs_in('Back') | objs_in('Erector spinae') | objs_in('Transversospinal muscles') | objs_in('Epaxial muscles')
    if THORAX_SKIP.search(o.name) or ABDOMINAL.search(o.name):
        return None
    if o in BACK and not re.match(r'^vertebra t\d+', o.name, re.I):
        return None
    if o in VISCERA:
        return 'fascia' if re.match(r'^pleura', o.name, re.I) else 'organ'
    return system_of(o)


# ---- Abdomen ----
# Abdominal wall (rectus abdominis, obliques, transversus, pyramidalis), posterior wall (quadratus lumborum, psoas,
# iliacus), the diaphragm, lumbar vertebrae and lower ribs; the gut from the abdominal oesophagus and stomach to the
# sigmoid colon, liver and gallbladder, pancreas, spleen, suprarenal glands; kidneys and ureters FROM BODYPARTS3D
# (Z-Anatomy's kidney is adapted from a non-commercial model and is never used); the abdominal aorta and its
# branches, inferior vena cava, portal system; the lumbar plexus and the abdominal sympathetic chain.
# Chosen by place (between the bottom of the thoracic cage and the pelvic brim) plus the Abdomen collection.
ABD_MUSCLE = re.compile(r'^(rectus abdominis|external abdominal oblique|internal abdominal oblique|transversus abdominis|pyramidalis|'
                        r'quadratus lumborum|psoas (major|minor)|iliacus|diaphragm|linea alba|'
                        r'vertebra (t11|t12|l\d)|intervertebral disc (t12|l\d)|sacrum|hip bone|eleventh rib|twelfth rib|'
                        r'sympathetic trunk|ganglia of sympathetic trunk|subcostal nerve|intercostal nerves|femoral nerve|genitofemoral|'
                        r'lateral femoral cutaneous|obturator nerve|lumbosacral trunk)', re.I)
ABD_SKIP = re.compile(r'lymph node|lymphatic|thoracic duct|cisterna chyli|spinal cord|dura|arachnoid|pia mater|filum|cauda|rootlet|'
                      r'denticulate|spinal ganglion|tract\b|fasciculus|nucleus|central canal|intermedi.*substance|spinal reticular|'
                      r'root of spinal nerve|\?|lobe of (right|left) lung|bronch|pleura|atrium|ventricle|leaflet|papillary|'
                      r'pericardi|trachea|testis|epididym|prostate|seminal|penis|urinary bladder|uterus|ovary|vagina|'
                      r'saphenous|gluteal|sciatic|pudendal|rectum|anal\b|'
                      r'scapula|latissimus|serratus anterior|pectoral|(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) rib|'
                      r'costal cartilage of (first|second|third|fourth|fifth|sixth)', re.I)
ABD_BOX = None


def in_abdomen(o):
    global ABD_BOX
    from mathutils import Vector as V
    if ABD_BOX is None:
        pts = []
        for n in ('Vertebra T12', 'Vertebra L5', 'Hip bone.r', 'Hip bone.l', 'Twelfth rib.r', 'Twelfth rib.l'):
            ob = bpy.data.objects.get(n)
            if ob:
                pts += [ob.matrix_world @ V(c) for c in ob.bound_box]
        xs = [p.x for p in pts]
        ABD_BOX = (min(xs), max(xs), -0.15, 0.12, bpy.data.objects['Vertebra L5'].matrix_world.translation.z if False else 0.955, 1.205)
        print('ABDOMEN BOX', [round(v, 3) for v in ABD_BOX])
    x0, x1, y0, y1, z0, z1 = ABD_BOX
    ws = [o.matrix_world @ V(c) for c in o.bound_box]
    c = sum(ws, V((0, 0, 0))) / 8
    return x0 < c.x < x1 and y0 < c.y < y1 and z0 < c.z < z1


def abdomen_system(o):
    if ABD_SKIP.search(o.name):
        return None
    if o.name == 'Liver':
        return None  # shown as its eight segments (Couinaud), which together make the whole liver
    if re.match(r'^(greater omentum|lesser omentum|mesocolon|meso-appendix|.*taenia)', o.name, re.I):
        return 'fascia'  # see-through sheets over the gut
    if o in VISCERA or o.get('medvr_source') == 'BodyParts3D' or re.match(r'^spleen$', o.name, re.I):
        return 'organ'
    sys_ = system_of(o)
    if o in THORAX_BACK_SET() and sys_ != 'bone' and not ABD_MUSCLE.search(o.name):
        return None  # back muscles belong to the spine view
    if sys_ in ('artery', 'vein') and re.search(r'femoral|obturator', o.name, re.I):
        return None  # thigh vessels
    return sys_


def THORAX_BACK_SET():
    global BACK
    if BACK is None:
        BACK = objs_in('Back') | objs_in('Erector spinae') | objs_in('Transversospinal muscles') | objs_in('Epaxial muscles')
    return BACK


def add_bp3d_kidneys():
    """Kidneys and ureters from BodyParts3D (DBCLS, CC BY-SA 2.1 JP), replacing Z-Anatomy's non-commercial kidney.
    BodyParts3D is in millimetres with the same axes; each side is placed on the centre of Z-Anatomy's own kidney
    (its position only is used), and the ureter moves with its kidney. Needs MEDVR_BP3D_STL (folder of FMA*.stl)."""
    import os as _os
    import struct
    folder = _os.environ.get('MEDVR_BP3D_STL')
    if not folder:
        print('No MEDVR_BP3D_STL: abdomen without kidneys')
        return
    O = bpy.data.objects

    def load(fma):
        b = open(_os.path.join(folder, fma + '.stl'), 'rb').read()
        n = struct.unpack('<I', b[80:84])[0]
        tris = []
        for i in range(n):
            off = 84 + i * 50 + 12
            v = struct.unpack('<9f', b[off:off + 36])
            tris.append((v[0:3], v[3:6], v[6:9]))
        return tris

    def make(name, tris, d):
        verts, faces, idx = [], [], {}
        for t in tris:
            f = []
            for p in t:
                k = (round(p[0], 3), round(p[1], 3), round(p[2], 3))
                if k not in idx:
                    idx[k] = len(verts)
                    verts.append((p[0] / 1000 + d[0], p[1] / 1000 + d[1], p[2] / 1000 + d[2]))
                f.append(idx[k])
            if len(set(f)) == 3:
                faces.append(f)
        me = bpy.data.meshes.new(name)
        me.from_pydata(verts, [], faces)
        me.update()
        ob = bpy.data.objects.new(name, me)
        C['8: Visceral systems'].objects.link(ob)
        C['Abdomen'].objects.link(ob)
        ob['medvr_source'] = 'BodyParts3D'
        # Keep these light: BodyParts3D meshes are dense.
        if len(faces) > 4000:
            mod = ob.modifiers.new('dec', 'DECIMATE')
            mod.ratio = 4000 / len(faces)
            bpy.context.view_layer.objects.active = ob
        return ob

    def centre(pts):
        return [(min(p[i] for p in pts) + max(p[i] for p in pts)) / 2 for i in range(3)]

    for side, kid, ure in (('r', 'FMA7204', 'FMA15571'), ('l', 'FMA7205', 'FMA15572')):
        za = O.get(f'Kidney.{side}')
        if not za:
            continue
        from mathutils import Vector as V
        ws = [za.matrix_world @ V(c) for c in za.bound_box]
        zc = [(min(w[i] for w in ws) + max(w[i] for w in ws)) / 2 for i in range(3)]
        kt = load(kid)
        bc = centre([p for t in kt for p in t])
        d = (zc[0] - bc[0] / 1000, zc[1] - bc[1] / 1000, zc[2] - bc[2] / 1000)
        print('KIDNEY', side, 'offset', [round(x, 4) for x in d])
        # Remove Z-Anatomy's kidney, renal pelvis and ureter of this side before adding the BodyParts3D ones.
        for n in (f'Kidney.{side}', f'Renal pelvis.{side}', f'Ureter.{side}'):
            ob = O.get(n)
            if ob:
                bpy.data.objects.remove(ob, do_unlink=True)
        make(f'Kidney.{side}', kt, d)
        make(f'Ureter.{side}', load(ure), d)


# ---- Pelvis and perineum ----
# Bony pelvis (hip bones, sacrum, coccyx, L5) and its ligaments; pelvic walls and floor (piriformis, obturator
# internus, coccygeus, levator ani: iliococcygeus, pubococcygeus, pubo-analis), external anal sphincter; the
# pelvic organs of this (male) model: bladder, urethra and rectum FROM BODYPARTS3D (Z-Anatomy's urinary organs sit
# with its non-commercial kidney model and are never used; it has no rectum), prostate, seminal glands, ductus
# deferens, ejaculatory ducts, penis, sigmoid colon; internal and external iliac vessels and branches; sacral
# plexus, pudendal and obturator nerves, sacral sympathetic trunk. Chosen by place (pelvic brim to perineum) plus
# the Pelvis, Bony pelvis, Sacral plexus and pelvic joint collections.
PEL_EXTRA = re.compile(r'^(hip bone|sacrum|coccyx|vertebra l5|intervertebral disc l5|piriformis muscle|obturator internus|coccygeus|'
                       r'iliococcygeus|pubococcygeus|pubo-analis|puborectalis|levator ani|tendinous arch of levator ani|external anal sphincter|'
                       r'pudendal nerve|obturator nerve|lumbosacral trunk|sciatic nerve|sympathetic trunk|nerve to piriformis|'
                       r'superior gluteal nerve|inferior gluteal nerve|nerve to obturator internus|nerve to quadratus femoris|'
                       r'posterior femoral cutaneous nerve|internal iliac|external iliac|common iliac|median sacral|lateral sacral|'
                       r'superior anorectal|internal pudendal|obturator (artery|vein)|superior gluteal (artery|vein)|inferior gluteal (artery|vein)|'
                       r'iliolumbar|ductus deferens|ejaculatory|seminal gland|prostate|sigmoid colon|corpus (cavernosum|spongiosum)|glans penis|'
                       r'(deep )?(dorsal )?(artery|vein|veins) of penis|deep artery of penis|testicular (artery|vein))', re.I)
PEL_SKIP = re.compile(r'lymph|node|bursa|fascia|region|plane|hairs|gluteus|gemellus|quadratus femoris|adductor|gracilis|pectineus|'
                      r'sartorius|tensor|biceps|semimembranosus|semitendinosus|rectus femoris|vastus|iliacus|psoas|iliopsoas|'
                      r'circumflex femoral|epigastric|external pudendal|saphenous|genitofemoral|femoral nerve|femoral branch|'
                      r'lateral femoral cutaneous|branch of obturator nerve|spinal cord|cauda|filum|dura|arachnoid|root of spinal|'
                      r'testis|epididym|abdominal|ilio-inguinal|iliohypogastric|\?|'
                      r'foot|plantar|fibular|tibial|sural|gastrocnemius|soleus|plantaris|popliteus|hallucis|digit|calcaneal|'
                      r'quadratus plantae|lumbrical|interossei|obturator externus|inguinal ligament|pyramidalis|appendix|'
                      r'hip joint|iliofemoral|ischiofemoral|pubofemoral|acetabul|head of femur|frenula|iliopectineal', re.I)


def in_pelvis(o):
    from mathutils import Vector as V
    ws = [o.matrix_world @ V(c) for c in o.bound_box]
    c = sum(ws, V((0, 0, 0))) / 8
    return abs(c.x) < 0.12 and -0.11 < c.y < 0.12 and 0.77 < c.z < 0.965


def pelvis_system(o):
    if PEL_SKIP.search(o.name):
        return None
    if o.get('medvr_source') == 'BodyParts3D' or o in VISCERA:
        return 'organ'
    sys_ = system_of(o)
    if o in THORAX_BACK_SET() and sys_ != 'bone':
        return None
    return sys_


def add_bp3d_pelvic_organs():
    """Bladder, urethra and rectum from BodyParts3D (CC BY-SA 2.1 JP), placed by matching BodyParts3D's prostate to
    Z-Anatomy's prostate (its position only). Needs MEDVR_BP3D_STL."""
    import os as _os
    import struct
    folder = _os.environ.get('MEDVR_BP3D_STL')
    O = bpy.data.objects
    za = O.get('Prostate')
    if not folder or not za:
        print('No MEDVR_BP3D_STL or prostate: pelvis without bladder, urethra and rectum')
        return
    from mathutils import Vector as V

    def load(fma):
        b = open(_os.path.join(folder, fma + '.stl'), 'rb').read()
        n = struct.unpack('<I', b[80:84])[0]
        return [struct.unpack('<9f', b[84 + i * 50 + 12:84 + i * 50 + 48]) for i in range(n)]

    def centre(tris):
        pts = [(t[k], t[k + 1], t[k + 2]) for t in tris for k in (0, 3, 6)]
        return [(min(p[i] for p in pts) + max(p[i] for p in pts)) / 2 for i in range(3)]

    ws = [za.matrix_world @ V(c) for c in za.bound_box]
    zc = [(min(w[i] for w in ws) + max(w[i] for w in ws)) / 2 for i in range(3)]
    bc = centre(load('FMA9600'))
    d = (zc[0] - bc[0] / 1000, zc[1] - bc[1] / 1000, zc[2] - bc[2] / 1000)
    print('PELVIC ORGANS offset', [round(x, 4) for x in d])
    for name in ('Urinary bladder', 'Urethra', 'Rectum'):
        ob = O.get(name)
        if ob:
            bpy.data.objects.remove(ob, do_unlink=True)
    for name, fma in (('Urinary bladder', 'FMA15900'), ('Urethra', 'FMA19667'), ('Rectum', 'FMA14544')):
        tris = load(fma)
        verts, faces, idx = [], [], {}
        for t in tris:
            f = []
            for k in (0, 3, 6):
                key = (round(t[k], 3), round(t[k + 1], 3), round(t[k + 2], 3))
                if key not in idx:
                    idx[key] = len(verts)
                    verts.append((t[k] / 1000 + d[0], t[k + 1] / 1000 + d[1], t[k + 2] / 1000 + d[2]))
                f.append(idx[key])
            if len(set(f)) == 3:
                faces.append(f)
        me = bpy.data.meshes.new(name)
        me.from_pydata(verts, [], faces)
        me.update()
        ob = bpy.data.objects.new(name, me)
        C['8: Visceral systems'].objects.link(ob)
        C['Pelvis'].objects.link(ob)
        ob['medvr_source'] = 'BodyParts3D'
        if len(faces) > 4000:
            mod = ob.modifiers.new('dec', 'DECIMATE')
            mod.ratio = 4000 / len(faces)


# ---- Female pelvis (2026-10-27) ----
# The pelvis view with the female organs of the Human Reference Atlas (HRA, from the Visible Human female; NIH 3D,
# CC BY 4.0): uterus by region (fundus, body, lower uterine segment, cervix, cornua, tubal ostia) and ovaries, with
# uterine tubes drawn by MedVR from the cornua to the ovaries (illustrative). The HRA organs share the atlas axes and
# units; they are moved as one so the uterus sits in the midline above and behind the bladder, between bladder and
# rectum. Male organs (and the male urethra) are left out. Needs MEDVR_HRA_FEMALE: a folder with the HRA uterus GLB
# (VH_F uterus) and right ovary GLB (and the left one when available; until then the right is mirrored).
MALE_ONLY = re.compile(r'prostate|seminal|ductus deferens|ejaculatory|penis|corpus (cavernosum|spongiosum)|glans|testicular|urethra', re.I)
HRA_KEEP = {
    'VH_F_fundus_of_uterus': 'Fundus of uterus', 'VH_F_body_of_uterus': 'Body of uterus',
    'VH_F_lower_uterine_segment': 'Lower uterine segment', 'VH_F_cervix': 'Cervix of uterus',
    'VH_F_cornua': 'Cornua of uterus', 'VH_F_abdominal_ostium_of_uterine_tube': 'Uterine ostia of uterine tubes',
    'VH_F_right_ovary': 'Ovary.r', 'VH_F_left_ovary': 'Ovary.l',
}


def female_system(o):
    if o.get('medvr_source') in ('HRA', 'MedVR-organ'):
        return 'organ'
    if MALE_ONLY.search(o.name):
        return None
    return pelvis_system(o)


def add_hra_female_organs():
    import os as _os
    folder = _os.environ.get('MEDVR_HRA_FEMALE')
    O = bpy.data.objects
    if not folder:
        print('No MEDVR_HRA_FEMALE: female pelvis without organs')
        return
    before = set(O)
    for f in sorted(_os.listdir(folder)):
        if f.lower().endswith('.glb'):
            bpy.ops.import_scene.gltf(filepath=_os.path.join(folder, f))
    new = [o for o in O if o not in before]
    keep = {}
    for o in new:
        base = re.sub(r'\.\d+$', '', o.name)
        if o.type == 'MESH' and base in HRA_KEEP and HRA_KEEP[base] not in keep:
            keep[HRA_KEEP[base]] = o
    from mathutils import Matrix
    for o in keep.values():
        # Bake the placement into the vertices BEFORE the parents are removed (removing a parent moves its child).
        o.select_set(False)  # the importer leaves them selected; only the export copies may be selected
        mw = o.matrix_world.copy()
        o.data = o.data.copy()
        o.data.transform(mw)
        o.parent = None
        o.matrix_world = Matrix.Identity(4)
    for o in new:
        if o not in keep.values():
            bpy.data.objects.remove(o, do_unlink=True)
    # Where the uterus goes: midline, between the bladder (in front) and the rectum (behind), its centre a little
    # above the top of the bladder.
    from mathutils import Vector as V

    def box(o):
        # From the vertices: bound_box is stale after mesh.transform() until the scene updates.
        ws = [o.matrix_world @ v.co for v in o.data.vertices] if o.type == 'MESH' else [o.matrix_world @ V(c) for c in o.bound_box]
        return [min(w.x for w in ws), max(w.x for w in ws), min(w.y for w in ws), max(w.y for w in ws), min(w.z for w in ws), max(w.z for w in ws)]
    uterus = [keep[k] for k in keep if 'uterus' in k.lower() or 'cervix' in k.lower()]
    bl, re_ = O.get('Urinary bladder'), O.get('Rectum')
    if uterus and bl and re_:
        ub = [box(o) for o in uterus]
        uc = V(((min(b[0] for b in ub) + max(b[1] for b in ub)) / 2, (min(b[2] for b in ub) + max(b[3] for b in ub)) / 2, (min(b[4] for b in ub) + max(b[5] for b in ub)) / 2))
        bb, rb = box(bl), box(re_)
        target = V((0.0, (bb[3] + rb[2]) / 2, bb[5] + 0.004))
        t = target - uc
        print('HRA female organs moved by', [round(v, 4) for v in t])
        for o in keep.values():
            o.data.transform(Matrix.Translation(t))
    if 'Ovary.r' in keep and 'Ovary.l' not in keep:
        # The left ovary of the same body is not in the folder yet: mirror the right one across the midline.
        r = keep['Ovary.r']
        l = r.copy()
        l.data = r.data.copy()
        bpy.context.scene.collection.objects.link(l)
        for v in l.data.vertices:
            v.co.x = -v.co.x
        l.data.flip_normals()
        l['medvr_mirrored'] = True
        keep['Ovary.l'] = l
    for name, o in keep.items():
        o.name = name
        o.data.name = name
        for c in list(o.users_collection):
            c.objects.unlink(o)
        C['8: Visceral systems'].objects.link(o)
        C['Pelvis'].objects.link(o)
        o['medvr_source'] = 'HRA'
    # Uterine tubes (illustrative): from each cornu, laterally along the top of the broad ligament, arching over
    # the ovary to end in the fimbriae beside it.
    co = keep.get('Cornua of uterus')
    for sfx, sgn in (('r', -1), ('l', 1)):
        ov = keep.get(f'Ovary.{sfx}')
        if not (co and ov):
            continue
        cp = [co.matrix_world @ v.co for v in co.data.vertices]
        start = max(cp, key=lambda p: p.x * sgn)
        ob = box(ov)
        oc = V(((ob[0] + ob[1]) / 2, (ob[2] + ob[3]) / 2, (ob[4] + ob[5]) / 2))
        lat = V((ob[1] if sgn > 0 else ob[0], oc.y, oc.z))
        mid = (start + lat) / 2 + V((0, 0, 0.012))
        over = V((oc.x, oc.y - 0.004, ob[5] + 0.006))
        end = V((lat.x + sgn * 0.004, oc.y + 0.006, oc.z))
        src = O.get('Ureter.r') or O.get('Pudendal nerve.r')
        cu = bpy.data.curves.new(f'Uterine tube.{sfx}', 'CURVE')
        cu.dimensions = '3D'
        cu.bevel_depth = 0.0028
        cu.bevel_resolution = 2
        sp = cu.splines.new('BEZIER')
        pts = [start, mid, lat + V((0, -0.002, 0.008)), over, end]
        sp.bezier_points.add(len(pts) - 1)
        for bp, pt in zip(sp.bezier_points, pts):
            bp.co = pt
            bp.handle_left_type = bp.handle_right_type = 'AUTO'
        tube = O.new(f'Uterine tube.{sfx}', cu)
        C['8: Visceral systems'].objects.link(tube)
        C['Pelvis'].objects.link(tube)
        tube['medvr_source'] = 'MedVR-organ'
        tube['medvr_added'] = True


def add_female_perineum():
    """The female superficial and deep perineal muscles, the perineal body and the perineal nerve. The source body has
    none of them (only an empty "Perineal muscles" label), so MedVR draws them (illustrative, marked "added") on the
    model's own pubic arch, ischiopubic rami, ischial tuberosities, anal sphincter and pudendal nerve, after Last's
    Anatomy (9th ed., p. 405-411):
      - perineal body: midline, in front of the anal canal, at the back edge of the perineal membrane;
      - superficial transverse perineal: ischial ramus (just behind the membrane's attachment) to the perineal body;
      - deep transverse perineal: above the membrane, ischial ramus to the perineal body;
      - ischiocavernosus: ischial ramus and the back of the membrane, forwards over the crus of the clitoris;
      - bulbospongiosus: perineal body, round the vaginal and urethral openings (over the bulb of the vestibule),
        to the clitoris;
      - perineal nerve: the larger terminal branch of the pudendal nerve, to all of these (S2, S3)."""
    import bmesh
    O = bpy.data.objects
    hip, eas, pud = O.get('Hip bone.r'), O.get('External anal sphincter.r'), O.get('Pudendal nerve.r')
    if not (hip and eas):
        print('No hip bone or anal sphincter: no perineal muscles')
        return
    MUS, LIG, NERV = '4: Muscular system', '3: Joints', '7: Nervous system & Sense organs'
    hp = world_points(hip, 1)
    ep = world_points(eas, 1) + world_points(O['External anal sphincter.l'], 1)
    y0, y1 = min(p.y for p in hp), max(p.y for p in hp)

    def border(y):
        """The lower (inferior) border of the right ischiopubic ramus at depth y (Blender +y = backwards)."""
        band = [p for p in hp if abs(p.y - y) < 0.005 and p.z < 0.86 and -0.08 < p.x < 0]
        return min(band, key=lambda p: p.z) if band else None

    tub = min((p for p in hp if p.x < 0), key=lambda p: p.z)  # lowest point: the ischial tuberosity
    front_eas = min(p.y for p in ep)  # front of the anal canal
    eas_z = mean(ep).z
    pb = Vector((0.0, front_eas - 0.010, eas_z + 0.002))  # perineal body
    arch = Vector((0.0, y0 + 0.016, min(p.z for p in hp if abs(p.x) < 0.012 and p.y < y0 + 0.03)))  # below the symphysis
    clit = arch + Vector((0, 0.004, -0.010))  # body of the clitoris, below the pubic arch

    def made(name, col, pts, radius, sfx):
        cu = bpy.data.curves.new(name, 'CURVE')
        cu.dimensions = '3D'
        cu.bevel_depth = radius
        cu.bevel_resolution = 2
        cu.resolution_u = 6
        sp = cu.splines.new('BEZIER')
        sp.bezier_points.add(len(pts) - 1)
        for bp, pt in zip(sp.bezier_points, pts):
            bp.co = pt
            bp.handle_left_type = bp.handle_right_type = 'AUTO'
        ob = O.new(f'{name}.{sfx}', cu)
        C[col].objects.link(ob)
        C['Pelvis'].objects.link(ob)
        ob['medvr_added'] = True
        ob['medvr_source'] = 'MedVR-perineum'
        TOP_SETS[TOP[col]].add(ob)
        return ob

    mids = {}
    mids_ic = {}
    for sfx, sgn in (('r', -1), ('l', 1)):
        def mx(p):
            return Vector((p.x * -sgn, p.y, p.z)) if sgn > 0 else p.copy()  # the right side's point, mirrored for the left
        def at(y, inward=0.004, down=0.002):
            b = border(y)
            if b is None:
                return None
            return mx(b + Vector((inward, 0, -down)))
        t = mx(tub + Vector((0.006, -0.006, 0.004)))  # front and inner side of the tuberosity
        side = lambda v: Vector((v.x * (1 if sgn > 0 else -1), v.y, v.z))
        # Superficial transverse perineal: tuberosity to the perineal body, the lowest (most superficial) of the three.
        stp = [t, (t + pb) / 2 + Vector((0, 0.002, -0.001)), pb + side(Vector((0.005, 0, -0.001)))]
        made('Superficial transverse perineal muscle', MUS, stp, 0.0022, sfx)
        # Deep transverse perineal: from the ramus a little further forward, above the membrane, to the perineal body.
        r_deep = at(tub.y - 0.012, inward=0.005, down=-0.006)
        if r_deep is not None:
            dtp = [r_deep, (r_deep + pb) / 2 + Vector((0, 0, 0.005)), pb + side(Vector((0.004, -0.002, 0.006)))]
            made('Deep transverse perineal muscle', MUS, dtp, 0.0018, sfx)
        # Ischiocavernosus: along the ramus over the crus, converging on the clitoris below the pubic arch.
        ic = [p for p in (t + Vector((0, 0, -0.001)), at(tub.y - 0.018), at(tub.y - 0.036), at(y0 + 0.030, inward=0.006)) if p is not None]
        ic.append(clit + side(Vector((0.004, 0.002, 0))))
        made('Ischiocavernosus muscle', MUS, ic, 0.0026, sfx)
        mids_ic[sfx] = ic
        # Bulbospongiosus: from the perineal body forwards round the vaginal and urethral openings to the clitoris.
        mid_y = (pb.y + clit.y) / 2
        bs = [pb + side(Vector((0.003, -0.002, -0.002))),
              Vector((side(Vector((0.011, 0, 0))).x, pb.y - 0.012, pb.z + 0.001)),
              Vector((side(Vector((0.013, 0, 0))).x, mid_y, (pb.z + clit.z) / 2)),
              Vector((side(Vector((0.009, 0, 0))).x, clit.y + 0.012, clit.z - 0.002)),
              clit + side(Vector((0.002, 0.001, 0)))]
        made('Bulbospongiosus muscle', MUS, bs, 0.0024, sfx)
        mids[sfx] = {'stp': stp[1], 'dtp': dtp[1] if r_deep is not None else None, 'ic': ic[len(ic) // 2], 'bs': bs[2]}

    # Perineal body: a small midline mass (about 1.2 x 1 x 1.2 cm).
    me = bpy.data.meshes.new('Perineal body')
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * 0.006, v.co.y * 0.005, v.co.z * 0.006)) + pb
    bm.to_mesh(me)
    bm.free()
    body = O.new('Perineal body', me)
    C[LIG].objects.link(body)
    C['Pelvis'].objects.link(body)
    body['medvr_added'] = True
    body['medvr_source'] = 'MedVR-perineum'
    TOP_SETS['ligament'].add(body)

    # Perineal nerve: leaves the pudendal nerve in the pudendal canal, runs forwards below the dorsal nerve, and
    # supplies the transverse perineal muscles, ischiocavernosus and bulbospongiosus.
    like = 'Dorsal scapular nerve.r' if O.get('Dorsal scapular nerve.r') else 'Intercostal nerves.r'  # a thin nerve
    for sfx, sgn in (('r', -1), ('l', 1)):
        pn = O.get(f'Pudendal nerve.{sfx}')
        if not pn or sfx not in mids:
            continue
        canal = [p for p in world_points(pn, 1) if p.z < 0.83]
        if not canal:
            continue
        start = max(canal, key=lambda p: p.y)  # the back of the canal, behind the perineal membrane
        trunk_end = start + Vector((-sgn * 0.004, -0.014, -0.004))
        m = mids[sfx]
        splines = [[start, (start + trunk_end) / 2 + Vector((0, 0, -0.001)), trunk_end]]
        for k in ('stp', 'dtp', 'ic', 'bs'):
            if m[k] is not None:
                splines.append([trunk_end, (trunk_end + m[k]) / 2 + Vector((0, 0, -0.001)), m[k]])
        add_courses(f'Perineal nerve.{sfx}', splines, like, NERV, 'Pelvis')
    add_female_lower_tract(pb, clit, mids_ic)


def add_female_lower_tract(pb, clit, ic_paths):
    """Vagina, female urethra, bulbs of the vestibule, clitoris and greater vestibular glands, drawn by MedVR
    (illustrative; no openly licensed model of them exists) after Last's Anatomy (9th ed., p. 392-393, 410):
      - vagina: from the cervix (which projects into its upper end, the fornices) downwards and forwards, behind the
        bladder and urethra and in front of the rectum, to the vaginal opening between the perineal body and the
        urethral opening; side to side wider than front to back;
      - female urethra: about 4 cm, from the bladder neck downwards and forwards in front of the vagina, to the
        external urethral opening just in front of the vaginal opening;
      - bulbs of the vestibule: erectile masses each side of the vaginal and urethral openings, under bulbospongiosus,
        joining in front of the urethral opening and running to the clitoris;
      - clitoris: crura on the ischiopubic rami under ischiocavernosus, joining as the body, ending in the glans;
      - greater vestibular glands: pea-sized, behind the back end of each bulb (4 and 8 o'clock)."""
    import bmesh
    O = bpy.data.objects
    cx = O.get('Cervix of uterus')
    bl = O.get('Urinary bladder')
    rc = O.get('Rectum')
    if not cx:
        print('No cervix: no vagina')
        return
    VIS = '8: Visceral systems'

    def finish(ob):
        C[VIS].objects.link(ob)
        C['Pelvis'].objects.link(ob)
        ob['medvr_added'] = True
        ob['medvr_source'] = 'MedVR-organ'
        return ob

    def tube_mesh(name, path, rx, ry):
        """A tube along `path` with an elliptical cross-section (rx side to side, ry front to back), radii per point."""
        n = 16
        bm = bmesh.new()
        rings = []
        for i, c in enumerate(path):
            t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            side = Vector((1, 0, 0))
            fwd = t.cross(side).normalized()
            ring = []
            for k in range(n):
                a = 2 * math.pi * k / n
                ring.append(bm.verts.new(c + side * (rx[i] * math.cos(a)) + fwd * (ry[i] * math.sin(a))))
            rings.append(ring)
        for r0, r1 in zip(rings, rings[1:]):
            for k in range(n):
                bm.faces.new((r0[k], r0[(k + 1) % n], r1[(k + 1) % n], r1[k]))
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        return finish(O.new(name, me))

    def blob(name, centre, axis, length, r1, r2):
        """An ellipsoid: `length` along `axis`, r1 side to side, r2 the third way."""
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=1.0)
        ax = axis.normalized()
        s1 = Vector((0, 0, 1)).cross(ax)
        s1 = (s1 if s1.length > 1e-6 else Vector((1, 0, 0))).normalized()
        s2 = ax.cross(s1).normalized()
        for v in bm.verts:
            x, y, z = v.co
            v.co = centre + ax * (z * length / 2) + s1 * (x * r1) + s2 * (y * r2)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        return finish(O.new(name, me))

    def curve(name, pts, radius):
        cu = bpy.data.curves.new(name, 'CURVE')
        cu.dimensions = '3D'
        cu.bevel_depth = radius
        cu.bevel_resolution = 2
        sp = cu.splines.new('BEZIER')
        sp.bezier_points.add(len(pts) - 1)
        for bp, pt in zip(sp.bezier_points, pts):
            bp.co = pt
            bp.handle_left_type = bp.handle_right_type = 'AUTO'
        return finish(O.new(name, cu))

    cp = [v.co for v in cx.data.vertices]  # baked to world space
    tip = min(cp, key=lambda p: p.z)  # the external os end of the cervix
    top = Vector((0.0, tip.y, tip.z + 0.006))  # the fornices surround the lowest part of the cervix
    orifice = Vector((0.0, pb.y - 0.016, pb.z - 0.001))
    uo = Vector((0.0, orifice.y - 0.014, orifice.z + 0.002))  # external urethral opening
    bpts = [v.co for v in bl.data.vertices] if bl and bl.type == 'MESH' else []
    rpts = [v.co for v in rc.data.vertices] if rc and rc.type == 'MESH' else []

    def between(z, fallback):
        """Midway between the back of the bladder/urethra and the front of the rectum at height z."""
        back = [p.y for p in bpts if abs(p.x) < 0.012 and abs(p.z - z) < 0.004]
        front = [p.y for p in rpts if abs(p.x) < 0.012 and abs(p.z - z) < 0.004]
        if back and front and max(back) < min(front):
            return (max(back) + min(front)) / 2
        return fallback

    N = 9
    vpath, rx, ry = [], [], []
    for i in range(N):
        f = i / (N - 1)
        p = top.lerp(orifice, f)
        p.y = (1 - 0.6 * math.sin(math.pi * f)) * p.y + 0.6 * math.sin(math.pi * f) * between(p.z, p.y)
        vpath.append(p)
        rx.append(0.015 - 0.006 * f)  # wide above, narrower at the opening
        ry.append(0.006 - 0.0025 * math.sin(math.pi * f))  # collapsed front to back between the ends
    tube_mesh('Vagina', vpath, rx, ry)

    # Female urethra: from the bladder neck (the lowest point of the bladder) to its opening.
    if bpts:
        neck = min((p for p in bpts if abs(p.x) < 0.01), key=lambda p: p.z, default=None)
        if neck is not None:
            mid = neck.lerp(uo, 0.5) + Vector((0, -0.004, 0))
            curve('Female urethra', [neck, mid, uo], 0.0028)

    # Clitoris: crura under ischiocavernosus (a little deeper), meeting as the body, ending in the glans.
    glans = clit + Vector((0, 0.003, -0.004))
    for sfx, path in ic_paths.items():
        crus = [p + Vector((0, 0, 0.002)) + Vector((-0.002 if p.x > 0 else 0.002, 0, 0)) for p in path[1:]]
        curve(f'Crus of clitoris.{sfx}', crus, 0.0022)
    curve('Body of clitoris', [clit + Vector((0, -0.001, 0.003)), (clit + glans) / 2 + Vector((0, -0.002, 0)), glans], 0.0025)
    gl_ = blob('Glans of clitoris', glans, Vector((0, -0.4, -1)), 0.006, 0.003, 0.003)

    # Bulbs of the vestibule (each side of both openings) and the greater vestibular glands behind them.
    for sfx, sgn in (('r', -1), ('l', 1)):
        back_end = Vector((sgn * 0.0125, orifice.y + 0.008, orifice.z + 0.004))  # just deep to bulbospongiosus
        front_end = Vector((sgn * 0.0075, uo.y - 0.006, uo.z + 0.004))
        blob(f'Bulb of vestibule.{sfx}', (back_end + front_end) / 2, front_end - back_end, (front_end - back_end).length, 0.0035, 0.005)
        blob(f'Greater vestibular gland.{sfx}', back_end + Vector((0, 0.006, 0.001)), Vector((0, 1, 0)), 0.008, 0.004, 0.004)
    print('Female lower tract: vagina', [round(c, 3) for c in top], '->', [round(c, 3) for c in orifice])


def organ_material_key(name):
    n = name.lower()
    if re.search(r'atrium|ventricle|leaflet|papillary|heart|auricle', n):
        return 'organ-heart'
    if re.search(r'lobe of|lung|lingula', n):
        return 'organ-lung'
    if re.search(r'trachea|bronch', n):
        return 'organ-airway'
    if re.search(r'liver|gallbladder|bile duct', n):
        return 'organ-liver'
    if re.search(r'kidney|ureter|suprarenal', n):
        return 'organ-kidney'
    if re.search(r'spleen', n):
        return 'organ-spleen'
    if re.search(r'pancrea', n):
        return 'organ-pancreas'
    if re.search(r'bladder|urethra', n):
        return 'organ-bladder'
    if re.search(r'semicircular|cochlea|vestibule$|common crus|acoustic meatus', n):
        return 'organ-ear'
    if re.search(r'uter|cervix|cornua|ovary|ostia|vagin|clitor|vestibul', n):
        return 'organ-female'
    if re.search(r'prostate|seminal|ductus deferens|ejaculatory|penis|corpus|glans', n):
        return 'organ-genital'
    return 'organ'


# ---------------------------------------------------------------------------------------------------------------
# Skin outline and dermatomes (MedVR). The source model has no skin surface (its "regions of the body" are outlines
# only), so the outline is made from the same body: every muscle and bone, sampled into a 3 mm voxel grid, wrapped
# about 8 mm out (3-4 mm for the hands and feet, so fingers and toes stay apart), body cavities filled, and the outer
# surface extracted and smoothed. It therefore sits exactly over this model's anatomy.
# Dermatomes are assigned to the skin by rules anchored on the model's own bones, after the ISNCSCI key sensory points
# (C2 behind the ear ... S4-5 perianal) and the usual dermatome areas; they overlap and vary between people, so the map
# is approximate. The face is labelled by trigeminal division (not dermatomes).
SKIN_SKIP = re.compile(r'tooth|incisor|canine|molar|premolar|malleus|incus|stapes|sinus|cells of ethmoid|concha|cartilage|hyoid|ear|cochlea|vestib|semicircular|\.(j|i|t|g|s|ol|or|el|er)$', re.I)
SKIN_THIN = re.compile(r'phalanx|metacarpal|metatarsal|carpal|scaphoid|lunate|triquetrum|pisiform|trapezi|capitate|hamate|inteross|lumbrical|pollicis|digiti minimi|abductor hallucis|flexor hallucis brevis|adductor hallucis|quadratus plantae|flexor digitorum brevis|extensor digitorum brevis|extensor hallucis brevis|cuneiform|cuboid|navicular|calcaneus|talus', re.I)


def build_skin_outline():
    """The whole-body skin outline as a Blender mesh object (cached as OBJ at MEDVR_SKIN_CACHE when set)."""
    import os as _os
    cache = _os.environ.get('MEDVR_SKIN_CACHE')
    if cache and _os.path.exists(cache):
        before = set(bpy.data.objects)
        bpy.ops.wm.obj_import(filepath=cache, forward_axis='Y', up_axis='Z')
        ob = [o for o in bpy.data.objects if o not in before][0]
        ob.name = 'MedVR skin'
        for c in list(ob.users_collection):  # the importer puts it in the active collection (e.g. the skeleton)
            c.objects.unlink(ob)
        bpy.context.scene.collection.objects.link(ob)
        return ob
    import numpy as np
    from scipy import ndimage
    from skimage import measure
    VS = 0.003
    src = [o for o in objs_in('4: Muscular system') | objs_in('1: Skeletal system') if o.type == 'MESH' and len(o.data.polygons) and not SKIN_SKIP.search(o.name) and not excluded_licence(o)]
    dg = bpy.context.evaluated_depsgraph_get()
    pts = {'body': [], 'thin': []}
    rng = np.random.default_rng(7)
    for o in src:
        try:
            ev = o.evaluated_get(dg)
            me = ev.to_mesh()
        except Exception:
            continue
        me.transform(o.matrix_world)
        me.calc_loop_triangles()
        V = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get('co', V)
        V = V.reshape(-1, 3)
        T = np.empty(len(me.loop_triangles) * 3, np.int32)
        me.loop_triangles.foreach_get('vertices', T)
        T = T.reshape(-1, 3)
        ev.to_mesh_clear()
        if not len(T):
            continue
        A, B, Cc = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
        area = 0.5 * np.linalg.norm(np.cross(B - A, Cc - A), axis=1)
        k = np.ceil(area / (VS * VS * 0.5)).astype(int).clip(1, 400)
        rep = np.repeat(np.arange(len(T)), k)
        r1 = np.sqrt(rng.random(len(rep))).astype(np.float32)
        r2 = rng.random(len(rep)).astype(np.float32)
        P = (1 - r1)[:, None] * A[rep] + (r1 * (1 - r2))[:, None] * B[rep] + (r1 * r2)[:, None] * Cc[rep]
        pts['thin' if SKIN_THIN.search(o.name) else 'body'].append(np.vstack([V, P]))
    for k in pts:
        pts[k] = np.vstack(pts[k]) if pts[k] else np.zeros((0, 3), np.float32)
    allp = np.vstack([pts['body'], pts['thin']])
    lo = allp.min(0) - 0.03
    shape = np.ceil((allp.max(0) + 0.03 - lo) / VS).astype(int) + 1

    def occ(P):
        g = np.zeros(shape, bool)
        i = np.floor((P - lo) / VS).astype(int)
        g[i[:, 0], i[:, 1], i[:, 2]] = True
        return g

    def ball(r):
        z, y, x = np.ogrid[-r:r + 1, -r:r + 1, -r:r + 1]
        return x * x + y * y + z * z <= r * r
    g = ndimage.binary_dilation(occ(pts['body']), ball(3)) | ndimage.binary_dilation(occ(pts['thin']), ball(1))
    g = ndimage.binary_fill_holes(ndimage.binary_closing(g, ball(1)))
    lab, nl = ndimage.label(g)
    sizes = ndimage.sum(g, lab, range(1, nl + 1))
    keep = np.isin(lab, 1 + np.where(sizes > 2000)[0])
    f = ndimage.gaussian_filter(keep.astype(np.float32), 1.3)
    verts, faces, _, _ = measure.marching_cubes(f, 0.5)
    verts = verts * VS + lo
    me = bpy.data.meshes.new('MedVR skin')
    me.from_pydata(verts.tolist(), [], faces.tolist())
    me.update()
    ob = bpy.data.objects.new('MedVR skin', me)
    bpy.context.scene.collection.objects.link(ob)
    sm = ob.modifiers.new('sm', 'LAPLACIANSMOOTH')
    sm.lambda_factor = 0.6
    sm.iterations = 4
    dec = ob.modifiers.new('dec', 'DECIMATE')
    dec.ratio = min(1.0, 220000 / len(faces))
    dg = bpy.context.evaluated_depsgraph_get()
    m3 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob, do_unlink=True)
    ob = bpy.data.objects.new('MedVR skin', m3)
    bpy.context.scene.collection.objects.link(ob)
    if cache:
        for o in bpy.context.view_layer.objects:
            o.select_set(o == ob)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.wm.obj_export(filepath=cache, export_selected_objects=True, export_materials=False, export_uv=False, export_normals=False, forward_axis='Y', up_axis='Z')
        ob.select_set(False)
    return ob


DERM_COLOURS = {
    'C2': (0.36, 0.58, 0.86), 'C3': (0.55, 0.75, 0.95), 'C4': (0.30, 0.45, 0.80), 'C5': (0.98, 0.78, 0.30), 'C6': (0.95, 0.55, 0.20),
    'C7': (0.85, 0.30, 0.30), 'C8': (0.70, 0.40, 0.75), 'T1': (0.50, 0.75, 0.55), 'T2': (0.35, 0.65, 0.65), 'L1': (0.95, 0.70, 0.55),
    'L2': (0.92, 0.85, 0.35), 'L3': (0.62, 0.82, 0.30), 'L4': (0.20, 0.66, 0.58), 'L5': (0.30, 0.52, 0.92), 'S1': (0.65, 0.45, 0.85),
    'S2': (0.85, 0.45, 0.65), 'S3': (0.95, 0.60, 0.70), 'S4-S5': (0.75, 0.55, 0.45),
    'V1': (0.80, 0.80, 0.55), 'V2': (0.65, 0.80, 0.75), 'V3': (0.85, 0.65, 0.55),
}
for _i in range(3, 13):  # thoracic bands alternate light and dark so neighbours stand apart
    DERM_COLOURS[f'T{_i}'] = (0.45, 0.72, 0.62) if _i % 2 else (0.25, 0.52, 0.48)
DERM_NAME = {'V1': 'Ophthalmic (V1) skin area', 'V2': 'Maxillary (V2) skin area', 'V3': 'Mandibular (V3) skin area', 'S4-S5': 'S4-S5 dermatome'}


def dermatome_refs():
    """Reference points on this body's bones (Blender world: z up, front -y, right side -x)."""
    import numpy as np
    O = bpy.data.objects

    def pts(name):
        o = O.get(name)
        if not o or o.type != 'MESH':
            return None
        m = o.matrix_world
        return np.array([tuple(m @ v.co) for v in o.data.vertices])

    def centre(name):
        p = pts(name)
        return p.mean(0) if p is not None else None
    R = {}
    for v in ['Atlas (C1)', 'Axis (C2)'] + [f'Vertebra C{i}' for i in range(3, 8)] + [f'Vertebra T{i}' for i in range(1, 13)] + [f'Vertebra L{i}' for i in range(1, 6)]:
        c = centre(v)
        if c is not None:
            key = 'C1' if v.startswith('Atlas') else 'C2' if v.startswith('Axis') else v.split()[-1]
            R['v_' + key] = c
    sac = pts('Sacrum')
    if sac is not None:
        z0, z1 = sac[:, 2].min(), sac[:, 2].max()
        for i in range(1, 6):
            R[f'v_S{i}'] = np.array([0, sac[:, 1].mean(), z1 - (i - 0.5) * (z1 - z0) / 5])
    man = pts('Manubrium of sternum')
    R['sternal_angle'] = man[:, 2].min() if man is not None else None
    xi = centre('Xiphoid process')
    R['xiphoid'] = xi[2] if xi is not None else None
    r4 = pts('Costal cartilage of fourth rib.r')
    R['nipple'] = r4[r4[:, 0].argmax()][2] if r4 is not None else None  # its sternal end: the 4th space level
    R['umbilicus'] = (R['v_L3'][2] + R['v_L4'][2]) / 2
    il = centre('Inguinal ligament.r')
    ps = centre('Pubic symphysis')
    R['inguinal'] = il[2] if il is not None else (ps[2] + 0.04)
    R['pubis'] = ps
    cl = pts('Clavicle.r')
    R['clavicle_z'] = cl[:, 2].mean()
    sc = pts('Scapula.r')
    R['acromion'] = sc[sc[:, 2].argmax()]
    md = pts('Mandible')
    R['mandible_base'] = md[:, 2].min()
    R['mandible_angle'] = md[(md[:, 1] - md[:, 2]).argmax()]  # back and low
    tb = pts('Temporal bone.r')
    R['ear_y'] = tb[:, 1].mean()
    zy = pts('Zygomatic bone.r')
    R['eye_z'] = zy[:, 2].max() - 0.008
    R['orbit_x'] = np.abs(zy[:, 0]).max() - 0.01
    up, lowi = centre('Upper medial incisor.r'), centre('Lower medial incisor.r')
    R['mouth_z'] = (up[2] + lowi[2]) / 2 if up is not None and lowi is not None else R['mandible_base'] + 0.035
    hy = centre('Hyoid bone')
    R['hyoid_z'] = hy[2] if hy is not None else R['mandible_base'] - 0.02
    fe, ti = pts('Femur.r'), pts('Tibia.r')
    R['hip'] = fe[fe[:, 2] > fe[:, 2].max() - 0.05].mean(0)
    R['knee'] = fe[fe[:, 2] < fe[:, 2].min() + 0.04].mean(0)
    R['ankle'] = ti[ti[:, 2] < ti[:, 2].min() + 0.03].mean(0)
    R['iliac_top'] = pts('Hip bone.r')[:, 2].max()
    hu, ra = pts('Humerus.r'), pts('Radius.r')
    R['shoulder'] = hu[hu[:, 2] > hu[:, 2].max() - 0.04].mean(0)
    R['elbow'] = hu[hu[:, 2] < hu[:, 2].min() + 0.03].mean(0)
    R['wrist'] = ra[ra[:, 2] < ra[:, 2].min() + 0.02].mean(0)
    R['bonec'] = {}
    for o in objs_in('1: Skeletal system'):
        if o.type == 'MESH' and len(o.data.vertices) and o.name.endswith('.r'):
            m = o.matrix_world
            R['bonec'][SIDE.sub('', o.name)] = np.array([tuple(m @ v.co) for v in o.data.vertices]).mean(0)
    an = pts('External anal sphincter.r')
    R['anus'] = np.array([0, an[:, 1].mean(), an[:, 2].min()]) if an is not None else None  # the anal opening
    return R


def classify_dermatome(p, nrm, bone, R):
    """The dermatome (or trigeminal area) of a skin point p (right-side coordinates: x <= 0) whose nearest bone is
    `bone`. Rules after the ISNCSCI key sensory points and the usual dermatome areas."""
    import numpy as np
    b = bone.lower()
    x, y, z = p
    HEAD = ('frontal', 'parietal', 'occipital', 'temporal', 'sphenoid', 'zygomatic', 'maxilla', 'mandible', 'nasal', 'ethmoid', 'vomer', 'lacrimal', 'palatine')
    if b.startswith(HEAD) or (b.startswith(('atlas', 'axis', 'vertebra c')) and z > R['clavicle_z'] + 0.04):
        if z < R['mandible_base'] - 0.004 or b.startswith(('atlas', 'axis', 'vertebra c')):
            back = y > R['v_C2'][1]
            if back:
                return 'C2' if z > R['v_C2'][2] else 'C3' if z > R['v_C4'][2] else 'C4'
            return 'C3' if z > (R['hyoid_z'] + R['clavicle_z']) / 2 else 'C4'
        if y > R['ear_y'] + 0.005:
            return 'C2'
        ang = R['mandible_angle']
        if z < R['mandible_base'] + 0.03 and y > ang[1] - 0.025:
            return 'C2'  # angle of the jaw: great auricular nerve (C2-C3)
        if z > R['eye_z']:
            if y > R['ear_y'] - 0.03 and z < R['eye_z'] + 0.05:
                return 'V3'  # temple in front of the ear (auriculotemporal); the scalp above is V1
            if z < R['eye_z'] + 0.03 and abs(x) > R['orbit_x']:
                return 'V2'
            return 'V1'
        if z > R['mouth_z']:
            return 'V3' if y > R['ear_y'] - 0.045 else 'V2'
        return 'V3'
    # Upper limb
    HANDB = ('scaphoid', 'lunate', 'triquetrum', 'pisiform', 'trapezium', 'trapezoid', 'capitate', 'hamate')
    if 'of hand' in b or 'metacarpal' in b or b.startswith(HANDB):
        if b.startswith(('scaphoid', 'trapezium', 'trapezoid')) or 'first' in b or 'second' in b:
            return 'C6'
        if b.startswith(('capitate', 'lunate')) or 'third' in b:
            return 'C7'
        return 'C8'
    if b.startswith(('humerus', 'radius', 'ulna')):
        if b.startswith('humerus'):
            a0, a1 = R['shoulder'], R['elbow']
        else:
            a0, a1 = R['elbow'], R['wrist']
        ax = a1 - a0
        L = np.linalg.norm(ax)
        s = float(np.clip(np.dot(p - a0, ax) / (L * L), 0, 1))
        q = p - (a0 + s * ax)
        lat = q[0] < 0  # right limb: lateral is -x
        u = -q[0] / max(1e-3, np.hypot(q[0], q[1]))  # +1 lateral, -1 medial
        front = q[1] < 0
        if b.startswith('humerus'):
            if u > -0.2:
                return 'C5'
            return 'T2' if s < 0.5 else 'T1'
        if u > 0.3:
            return 'C6'
        if u < -0.3:
            return 'C8' if s > 0.5 else 'T1'
        return 'C6' if front and u > 0 else ('T1' if front else 'C7')
    if b.startswith(('clavicle', 'scapula')) and (nrm[2] > 0.55 or z > R['clavicle_z'] + 0.01):
        return 'C5' if abs(x) > abs(R['acromion'][0]) - 0.015 else 'C4'
    # Lower limb
    FOOT = ('talus', 'calcaneus', 'navicular', 'cuboid', 'medial cuneiform', 'intermediate cuneiform', 'lateral cuneiform')
    if 'of foot' in b or 'metatarsal' in b or b.startswith(FOOT) or b.startswith('sesamoid bones of foot'):
        if b.startswith('calcaneus') or b.startswith('cuboid') or 'fifth' in b:
            return 'S1'
        top = nrm[2] > -0.2
        if top:
            return 'L5'  # dorsum of the foot and the big toe (Last's: L5 includes the big toe)
        return 'L5' if ('first' in b or 'second' in b or 'third' in b or b.startswith(('medial cuneiform', 'navicular', 'intermediate'))) else 'S1'
    if b.startswith(('tibia', 'fibula')):
        a0, a1 = R['knee'], R['ankle']
        ax = a1 - a0
        s = float(np.clip(np.dot(p - a0, ax) / np.dot(ax, ax), 0, 1))
        q = p - (a0 + s * ax)
        u = -q[0] / max(1e-3, np.hypot(q[0], q[1]))
        front = q[1] < 0
        if s > 0.85 and u > 0.5:
            return 'S1'  # lateral malleolus and heel side
        if u > 0.3:
            return 'L5' if (front or s < 0.75) else 'S1'  # lateral leg; posterolateral lower calf S1
        if front or u < -0.5:
            return 'L4' if u < 0.25 else 'L5'  # L4 over the tibia (anteromedial), L5 over the fibula
        return 'S2' if (abs(u) < 0.35 and s < 0.7) else ('L4' if u < 0 else 'S1')  # S2 a narrow strip up the calf
    if b.startswith(('femur', 'patella')) or (b.startswith(('hip bone', 'sacrum', 'coccyx')) and z < R['iliac_top'] - 0.03):
        hip, knee = R['hip'], R['knee']
        if b.startswith(('hip bone', 'sacrum', 'coccyx')):
            if R['anus'] is not None and np.linalg.norm(np.array(p) - R['anus']) < 0.035:
                return 'S4-S5'  # the immediate perianal skin
            ps = R['pubis']
            if abs(x) < abs(hip[0]) - 0.03 and z < ps[2] - 0.005:  # perineum, between the thighs
                return 'L1' if y < ps[1] + 0.025 else 'S3'
            if y > hip[1]:  # buttock
                if z > hip[2] + 0.07:
                    return 'L2'
                return 'S3' if abs(x) < 0.05 else 'S2'
        ax = knee - hip
        s = float(np.clip(np.dot(p - hip, ax) / np.dot(ax, ax), 0, 1))
        q = p - (hip + s * ax)
        u = -q[0] / max(1e-3, np.hypot(q[0], q[1]))
        front = q[1] < 0
        if front:
            if s < 0.18:
                return 'L1' if u < 0 else 'L2'
            if u < -0.6:
                return 'L2' if s < 0.5 else 'L3'
            return 'L2' if s < 0.45 else 'L3'
        # Back of the thigh: S2 a narrow strip up the middle (Last's); S3 around the gluteal fold medially.
        if abs(u) < 0.4:
            return 'S2'
        if u < 0:
            return 'S3' if s < 0.3 else 'L3'
        return 'L2' if s < 0.5 else 'L3'
    # Trunk: bands between front landmarks and the vertebrae behind, nearest band by height.
    import math
    front_h = {'C4': R['clavicle_z'] + 0.02, 'T2': R['sternal_angle'], 'T4': R['nipple'], 'T6': R['xiphoid'], 'T10': R['umbilicus'], 'T12': R['inguinal'], 'L1': R['pubis'][2] - 0.01}
    for a_, b_, ks in (('T2', 'T4', ['T3']), ('T4', 'T6', ['T5']), ('T6', 'T10', ['T7', 'T8', 'T9']), ('T10', 'T12', ['T11'])):
        for i, k in enumerate(ks):
            front_h[k] = front_h[a_] + (front_h[b_] - front_h[a_]) * (i + 1) / (len(ks) + 1)
    levels = ['C4'] + [f'T{i}' for i in range(2, 13)] + ['L1', 'L2', 'L3', 'L4', 'L5', 'S1', 'S2', 'S3']
    back_h = {'C4': R['v_C7'][2] + 0.01}
    for k in levels[1:]:
        key = 'v_' + k
        back_h[k] = (R[key][2] - 0.015) if key in R else None
    for i, k in enumerate(['L2', 'L3', 'L4', 'L5', 'S1', 'S2', 'S3']):
        front_h[k] = front_h['L1'] - 0.03 * (i + 1)
    spine_y = R['v_T8'][1]
    yc = spine_y - 0.08
    a = math.atan2(abs(x), -(y - yc)) / math.pi  # 0 front midline .. 1 back midline
    w = min(1.0, max(0.0, (a - 0.25) / 0.6))
    best, bd = 'T6', 1e9
    for k in levels:
        if back_h.get(k) is None:
            continue
        h = front_h[k] * (1 - w) + back_h[k] * w
        if abs(z - h) < bd:
            best, bd = k, abs(z - h)
    return best


CUT_COLOURS = {
    'Supraclavicular nerves': (0.55, 0.75, 0.95), 'Upper lateral cutaneous nerve of arm': (0.98, 0.78, 0.30),
    'Lower lateral cutaneous nerve of arm': (0.95, 0.62, 0.25), 'Posterior cutaneous nerve of arm': (0.80, 0.45, 0.30),
    'Intercostobrachial nerve': (0.40, 0.70, 0.60), 'Medial cutaneous nerve of arm': (0.55, 0.80, 0.55),
    'Lateral cutaneous nerve of forearm': (0.95, 0.80, 0.45), 'Medial cutaneous nerve of forearm': (0.60, 0.50, 0.85),
    'Posterior cutaneous nerve of forearm': (0.85, 0.35, 0.35), 'Median nerve': (0.30, 0.55, 0.92),
    'Ulnar nerve': (0.75, 0.40, 0.75), 'Superficial branch of radial nerve': (0.92, 0.50, 0.40),
    'Greater occipital nerve': (0.36, 0.58, 0.86), 'Lesser occipital nerve': (0.50, 0.70, 0.90), 'Great auricular nerve': (0.40, 0.80, 0.80),
    'Transverse cervical nerve': (0.65, 0.85, 0.95), 'Posterior rami': (0.45, 0.60, 0.50),
    'Ophthalmic nerve (V1)': (0.80, 0.80, 0.55), 'Maxillary nerve (V2)': (0.65, 0.80, 0.75), 'Mandibular nerve (V3)': (0.85, 0.65, 0.55),
    'Anterior cutaneous branches of intercostal nerves': (0.30, 0.62, 0.55), 'Lateral cutaneous branches of intercostal nerves': (0.50, 0.75, 0.65),
    'Subcostal and iliohypogastric nerves': (0.85, 0.75, 0.50), 'Ilio-inguinal nerve': (0.95, 0.70, 0.55),
    'Genitofemoral nerve (femoral branch)': (0.95, 0.85, 0.60), 'Lateral cutaneous nerve of thigh': (0.92, 0.85, 0.35),
    'Anterior cutaneous branches of femoral nerve': (0.62, 0.82, 0.30), 'Obturator nerve': (0.35, 0.70, 0.45),
    'Saphenous nerve': (0.20, 0.66, 0.58), 'Lateral sural cutaneous nerve': (0.55, 0.60, 0.95), 'Superficial fibular nerve': (0.30, 0.52, 0.92),
    'Deep fibular nerve': (0.15, 0.30, 0.75), 'Sural nerve': (0.65, 0.45, 0.85), 'Posterior cutaneous nerve of thigh': (0.85, 0.45, 0.65),
    'Medial calcaneal branches of tibial nerve': (0.70, 0.55, 0.40), 'Medial plantar nerve': (0.55, 0.75, 0.40), 'Lateral plantar nerve': (0.80, 0.60, 0.80),
    'Superior cluneal nerves': (0.90, 0.80, 0.45), 'Middle cluneal nerves': (0.80, 0.65, 0.45), 'Inferior cluneal nerves': (0.85, 0.50, 0.55),
    'Pudendal nerve': (0.75, 0.55, 0.45),
}


def classify_cutaneous(p, nrm, bone, R):
    """The peripheral (cutaneous) nerve of a skin point p (right-side coordinates) whose nearest bone is `bone`, by the
    usual cutaneous nerve maps (Last's Anatomy p. 120, 212; Moore)."""
    import numpy as np
    b = bone.lower()
    x, y, z = p
    HEAD = ('frontal', 'parietal', 'occipital', 'temporal', 'sphenoid', 'zygomatic', 'maxilla', 'mandible', 'nasal', 'ethmoid', 'vomer', 'lacrimal', 'palatine')
    if b.startswith(HEAD) or (b.startswith(('atlas', 'axis', 'vertebra c')) and z > R['clavicle_z'] + 0.04):
        d = classify_dermatome(p, nrm, bone, R)
        if d in ('V1', 'V2', 'V3'):
            return {'V1': 'Ophthalmic nerve (V1)', 'V2': 'Maxillary nerve (V2)', 'V3': 'Mandibular nerve (V3)'}[d]
        back = y > R['v_C2'][1]
        if z > R['mandible_base']:  # scalp behind the ear, the ear and the angle of the jaw
            if z < R['mandible_base'] + 0.035 and y < R['ear_y'] + 0.015:
                return 'Great auricular nerve'
            return 'Lesser occipital nerve' if (abs(x) > 0.055 and z < R['eye_z'] + 0.03) else 'Greater occipital nerve'
        if back:
            return 'Greater occipital nerve' if z > R['v_C2'][2] else 'Posterior rami'
        if z > (R['hyoid_z'] + R['clavicle_z']) / 2 or abs(x) < 0.03:
            return 'Great auricular nerve' if (abs(x) > 0.04 and z > R['hyoid_z']) else 'Transverse cervical nerve'
        return 'Supraclavicular nerves'
    HANDB = ('scaphoid', 'lunate', 'triquetrum', 'pisiform', 'trapezium', 'trapezoid', 'capitate', 'hamate')
    if 'of hand' in b or 'metacarpal' in b or b.startswith(HANDB):
        palmar = nrm[1] < 0  # palm forwards in the anatomical position
        c = R['bonec'].get(bone)
        medial_half = c is not None and x > c[0]  # right hand: medial (little finger side) is +x
        digit = 1 if 'first' in b else 2 if 'second' in b else 3 if 'third' in b else 4 if 'fourth' in b else 5 if 'fifth' in b else 0
        if digit == 0:
            digit = 1 if b.startswith(('scaphoid', 'trapezium', 'trapezoid')) else 3 if b.startswith(('capitate', 'lunate')) else 5
        ulnar = digit == 5 or (digit == 4 and medial_half)
        if ulnar:
            return 'Ulnar nerve'
        if palmar:
            return 'Median nerve'
        distal = 'distal phalanx' in b or ('middle phalanx' in b and digit in (2, 3, 4))
        return 'Median nerve' if distal else 'Superficial branch of radial nerve'
    if b.startswith(('humerus', 'radius', 'ulna')):
        a0, a1 = (R['shoulder'], R['elbow']) if b.startswith('humerus') else (R['elbow'], R['wrist'])
        ax = a1 - a0
        s = float(np.clip(np.dot(p - a0, ax) / np.dot(ax, ax), 0, 1))
        q = p - (a0 + s * ax)
        u = -q[0] / max(1e-3, np.hypot(q[0], q[1]))
        front = q[1] < 0
        if b.startswith('humerus'):
            if u > 0.3:
                return 'Upper lateral cutaneous nerve of arm' if s < 0.45 else 'Lower lateral cutaneous nerve of arm'
            if u < -0.3:
                return 'Intercostobrachial nerve' if s < 0.4 else 'Medial cutaneous nerve of arm'
            if not front:
                return 'Posterior cutaneous nerve of arm'
            return 'Lower lateral cutaneous nerve of arm' if u > 0 else 'Medial cutaneous nerve of arm'
        if u > 0.3:
            return 'Lateral cutaneous nerve of forearm'
        if u < -0.3:
            return 'Medial cutaneous nerve of forearm'
        if not front:
            return 'Posterior cutaneous nerve of forearm'
        return 'Lateral cutaneous nerve of forearm' if u > 0 else 'Medial cutaneous nerve of forearm'
    if b.startswith(('clavicle', 'scapula')) and (nrm[2] > 0.55 or z > R['clavicle_z'] + 0.01):
        return 'Upper lateral cutaneous nerve of arm' if abs(x) > abs(R['acromion'][0]) + 0.005 else 'Supraclavicular nerves'
    FOOT = ('talus', 'calcaneus', 'navicular', 'cuboid', 'medial cuneiform', 'intermediate cuneiform', 'lateral cuneiform')
    if 'of foot' in b or 'metatarsal' in b or b.startswith(FOOT) or b.startswith('sesamoid bones of foot'):
        top = nrm[2] > -0.2
        if b.startswith('calcaneus') and (not top or nrm[1] > 0.4):
            return 'Medial calcaneal branches of tibial nerve'
        if not top:
            lateral = 'fifth' in b or b.startswith('cuboid') or ('fourth' in b and x < R['bonec'].get(bone, (0, 0, 0))[0])
            return 'Lateral plantar nerve' if lateral else 'Medial plantar nerve'
        if 'fifth' in b or b.startswith('cuboid') or (b.startswith('calcaneus') and nrm[0] < -0.3):
            return 'Sural nerve'
        if b.startswith(('talus', 'navicular', 'medial cuneiform')) and nrm[0] > 0.5:
            return 'Saphenous nerve'
        c1, c2 = R['bonec'].get('Proximal phalanx of first finger of foot'), R['bonec'].get('Proximal phalanx of second finger of foot')
        if c1 is not None and c2 is not None and ('first' in b or 'second' in b) and min(c1[0], c2[0]) - 0.004 < x < max(c1[0], c2[0]) + 0.004 and ('phalanx' in b or 'metatarsal' in b):
            mid = (c1 + c2) / 2
            if abs(x - mid[0]) < abs(c1[0] - c2[0]) * 0.35 and y < R['bonec'].get('First metatarsal bone', mid)[1]:
                return 'Deep fibular nerve'  # the first web space
        return 'Superficial fibular nerve'
    if b.startswith(('tibia', 'fibula')):
        a0, a1 = R['knee'], R['ankle']
        ax = a1 - a0
        s = float(np.clip(np.dot(p - a0, ax) / np.dot(ax, ax), 0, 1))
        q = p - (a0 + s * ax)
        u = -q[0] / max(1e-3, np.hypot(q[0], q[1]))
        front = q[1] < 0
        if u < -0.2 and (front or u < -0.5):
            return 'Saphenous nerve'
        if front:
            return 'Lateral sural cutaneous nerve' if s < 0.35 else 'Superficial fibular nerve'
        if u > 0:
            return 'Sural nerve' if s > 0.45 else 'Lateral sural cutaneous nerve'
        if u < -0.4:
            return 'Saphenous nerve'
        return 'Posterior cutaneous nerve of thigh' if s < 0.3 else 'Sural nerve'
    if b.startswith(('femur', 'patella')) or (b.startswith(('hip bone', 'sacrum', 'coccyx')) and z < R['iliac_top'] - 0.03):
        hip, knee = R['hip'], R['knee']
        if b.startswith(('hip bone', 'sacrum', 'coccyx')):
            if R['anus'] is not None and np.linalg.norm(np.array(p) - R['anus']) < 0.035:
                return 'Pudendal nerve'
            ps = R['pubis']
            if abs(x) < abs(hip[0]) - 0.03 and z < ps[2] - 0.005:
                return 'Ilio-inguinal nerve' if y < ps[1] + 0.025 else 'Pudendal nerve'
            if y > hip[1]:
                if z > hip[2] + 0.07:
                    return 'Middle cluneal nerves' if abs(x) < 0.045 else 'Superior cluneal nerves'
                return 'Middle cluneal nerves' if (abs(x) < 0.04 and z > hip[2] + 0.02) else 'Inferior cluneal nerves'
        ax = knee - hip
        s = float(np.clip(np.dot(p - hip, ax) / np.dot(ax, ax), 0, 1))
        q = p - (hip + s * ax)
        u = -q[0] / max(1e-3, np.hypot(q[0], q[1]))
        front = q[1] < 0
        if u > 0.45:
            return 'Lateral cutaneous nerve of thigh'
        if not front:
            return 'Posterior cutaneous nerve of thigh'
        if s < 0.12:
            return 'Ilio-inguinal nerve' if u < -0.3 else 'Genitofemoral nerve (femoral branch)'
        if u < -0.5 and 0.25 < s < 0.65:
            return 'Obturator nerve'
        if u < -0.5 and s >= 0.65:
            return 'Saphenous nerve'
        return 'Anterior cutaneous branches of femoral nerve'
    # Trunk
    lvl = classify_dermatome(p, nrm, bone, R)
    import math
    yc = R['v_T8'][1] - 0.08
    a = math.atan2(abs(x), -(y - yc)) / math.pi
    if lvl == 'C4':
        return 'Supraclavicular nerves' if a < 0.7 else 'Posterior rami'
    if a > 0.72:
        if lvl in ('L1', 'L2', 'L3'):
            return 'Superior cluneal nerves'
        if lvl in ('S1', 'S2', 'S3'):
            return 'Middle cluneal nerves'
        return 'Posterior rami'
    if lvl in ('T12', 'L1') and z < R['umbilicus'] - 0.02:
        return 'Ilio-inguinal nerve' if (a < 0.25 and z < R['inguinal'] + 0.01) else 'Subcostal and iliohypogastric nerves'
    return 'Anterior cutaneous branches of intercostal nerves' if a < 0.32 else 'Lateral cutaneous branches of intercostal nerves'


KEY_POINTS = {}  # region -> ISNCSCI key sensory points on this region's skin (added to the landmarks)


def key_sensory_points(skin_tree, R, front_h):
    """ISNCSCI key sensory points (right side), as points on the skin outline: each anatomical target is snapped to
    the nearest skin, or for the trunk found by looking straight in from the front at the midclavicular line."""
    import numpy as np
    O = bpy.data.objects

    def pts(name):
        o = O.get(name)
        if not o or o.type != 'MESH':
            return None
        m = o.matrix_world
        return np.array([tuple(m @ v.co) for v in o.data.vertices])

    def snap(v):
        h = skin_tree.find_nearest(Vector(tuple(v)))
        return h[0]

    def front(xv, zv):
        h = skin_tree.ray_cast(Vector((xv, -1.5, zv)), Vector((0, 1, 0)), 3.0)
        return h[0]
    out = {}
    occ = pts('Occipital bone')
    if occ is not None:
        top = occ[occ[:, 1].argmax()]
        out['C2'] = snap(top + np.array([-0.02, 0.01, 0]))
    cl = pts('Clavicle.r')
    mid_x = cl[:, 0].mean()
    out['C3'] = snap(np.array([mid_x, cl[:, 1].mean() + 0.01, cl[:, 2].max() + 0.025]))
    ac = cl[cl[:, 0].argmin()]
    out['C4'] = snap(ac + np.array([0, 0, 0.02]))
    el = R['elbow']
    out['C5'] = snap(el + np.array([-0.03, -0.02, 0.015]))
    out['T1'] = snap(el + np.array([0.03, -0.02, 0.015]))
    for lvl, finger in (('C6', 'first'), ('C7', 'third'), ('C8', 'fifth')):
        c = R['bonec'].get(f'Proximal phalanx of {finger} finger of hand')
        if c is not None:
            out[lvl] = snap(c + np.array([0, 0.03, 0]))  # the dorsal surface (palm faces forwards)
    sh = R['shoulder']
    out['T2'] = snap(sh + np.array([0.04, 0.0, -0.07]))
    for k in ['T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11']:
        p = front(mid_x if k != 'T10' else mid_x * 0.5, front_h[k])
        if p is not None:
            out[k] = p
    il = pts('Inguinal ligament.r')
    if il is not None:
        c = il.mean(0)
        out['T12'] = snap(c + np.array([0, -0.03, 0]))
    hip, knee = R['hip'], R['knee']
    l2 = front(hip[0] + (knee[0] - hip[0]) * 0.5, (hip[2] + knee[2]) / 2)
    if l2 is not None:
        out['L2'] = l2
    if 'T12' in out and 'L2' in out:
        out['L1'] = snap((np.array(tuple(out['T12'])) + np.array(tuple(out['L2']))) / 2)
    fe = pts('Femur.r')
    lowf = fe[fe[:, 2] < fe[:, 2].min() + 0.05]
    out['L3'] = snap(lowf[lowf[:, 0].argmax()] + np.array([0.01, 0, 0]))  # medial femoral condyle
    ti = pts('Tibia.r')
    lowt = ti[ti[:, 2] < ti[:, 2].min() + 0.03]
    out['L4'] = snap(lowt[lowt[:, 0].argmax()] + np.array([0.01, 0, 0]))  # medial malleolus
    m3 = pts('Third metatarsal bone.r')
    if m3 is not None:
        head = m3[m3[:, 1].argmin()]
        out['L5'] = snap(head + np.array([0, 0, 0.03]))  # dorsum at the third metatarsophalangeal joint
    ca = pts('Calcaneus.r')
    if ca is not None:
        out['S1'] = snap(ca[(ca[:, 1] - ca[:, 0]).argmax()] + np.array([-0.01, 0.01, 0]))  # lateral heel
    out['S2'] = snap(knee + np.array([0, 0.06, 0]))  # midline of the popliteal fossa
    hb = pts('Hip bone.r')
    out['S3'] = snap(hb[hb[:, 2].argmin()] + np.array([0, 0.01, -0.02]))  # ischial tuberosity
    if R['anus'] is not None:
        out['S4-S5'] = snap(R['anus'] + np.array([-0.012, 0, -0.005]))
    return {k: v for k, v in out.items() if v is not None}


def _os_env(k):
    import os as _o
    return _o.environ.get(k)


def add_skin_and_dermatomes(region, items):
    """Skin outline and dermatome patches for this region: the skin faces lying over the region's exported muscles
    and bones (within 3 cm), as one 'Skin' object and one object per dermatome and side."""
    import numpy as np
    import bmesh
    from mathutils.bvhtree import BVHTree
    from mathutils.kdtree import KDTree
    if region == 'brain':
        return []
    skin = build_skin_outline()
    sm = skin.data
    # Region crop. Limbs, head and neck and spine: skin within reach of the region's own bones (their muscles, e.g.
    # trapezius or latissimus dorsi, spread over the whole back). Trunk regions: skin over their muscles and bones.
    CROP = {
        'upper-limb': (re.compile(r'^(humerus|radius|ulna|clavicle|scapula|.*of hand|.*metacarpal|scaphoid|lunate|triquetrum|pisiform|trapezi|capitate|hamate)', re.I), 0.055),
        'lower-limb': (re.compile(r'^(femur|patella|tibia|fibula|hip bone|.*of foot|.*metatarsal|talus|calcaneus|navicular|cuboid|.*cuneiform|sesamoid)', re.I), 0.075),
        'head-neck': (re.compile(r'^(frontal|parietal|occipital|temporal|sphenoid|zygomatic|maxilla|mandible|nasal|ethmoid|vomer|lacrimal|palatine|atlas|axis|vertebra c|hyoid)', re.I), 0.055),
        'spine': (re.compile(r'^(atlas|axis|vertebra|sacrum|coccyx)', re.I), 0.075),
    }
    crop = CROP.get(region)
    trees = []
    for o, sys_, side in items:
        ok = (sys_ == 'bone' and crop[0].search(o.name)) if crop else sys_ in ('muscle', 'bone')
        if ok and o.type == 'MESH' and len(o.data.polygons):
            m = o.matrix_world
            trees.append(BVHTree.FromPolygons([m @ v.co for v in o.data.vertices], [tuple(p.vertices) for p in o.data.polygons]))
    reach = crop[1] if crop else 0.03
    if not trees:
        return []
    m = skin.matrix_world
    cents = [m @ f.center for f in sm.polygons]
    keep = []
    for i, c in enumerate(cents):
        for t in trees:
            h = t.find_nearest(c, reach)
            if h[0] is not None:
                keep.append(i)
                break
    if len(keep) < 100:
        return []
    # Nearest bone of the whole body (left side mirrored to the right) decides the body part.
    bones = [o for o in objs_in('1: Skeletal system') if o.type == 'MESH' and len(o.data.polygons) and not SKIN_SKIP.search(o.name) and not o.name.endswith('.l') and not o.name.startswith('MedVR')]
    pts, names = [], []
    for o in bones:
        mw = o.matrix_world
        vs = o.data.vertices
        step = max(1, len(vs) // 1500)
        for k in range(0, len(vs), step):
            pts.append(mw @ vs[k].co)
            names.append(SIDE.sub('', o.name))
    kd = KDTree(len(pts))
    for i, q in enumerate(pts):
        kd.insert(q, i)
    kd.balance()
    R = dermatome_refs()
    label = {}
    cut = {}
    own = []
    for i in keep:
        c = cents[i]
        n = sm.polygons[i].normal
        right = Vector((-abs(c.x), c.y, c.z))
        nr = Vector((-n.x, n.y, n.z)) if c.x > 0 else n  # mirrored to the right side
        _, j, _ = kd.find(right)
        if crop and region != 'spine' and not crop[0].search(names[j]):
            continue  # skin of another part lying close (e.g. the hand beside the thigh)
        own.append(i)
        lvl = classify_dermatome(np.array(tuple(right)), tuple(nr), names[j], R)
        side = 'r' if c.x <= 0.004 else 'l'
        label[i] = (lvl, side if abs(c.x) > 0.004 else 'r')
        cut[i] = (classify_cutaneous(np.array(tuple(right)), tuple(nr), names[j], R), label[i][1])
    if _os_env('MEDVR_DERM_DEBUG'):
        from collections import Counter
        bc = Counter()
        for i in keep[::25]:
            c = cents[i]
            _, j, d = kd.find(Vector((-abs(c.x), c.y, c.z)))
            bc[(names[j], label[i][0])] += 1
        print('DERMDEBUG', bc.most_common(40))
    made = []

    def piece(name, faces, sys_, colour_key):
        bm = bmesh.new()
        vmap = {}
        for i in faces:
            vs = []
            for vi in sm.polygons[i].vertices:
                if vi not in vmap:
                    vmap[vi] = bm.verts.new(m @ sm.vertices[vi].co)
                vs.append(vmap[vi])
            try:
                bm.faces.new(vs)
            except ValueError:
                pass
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob['medvr_skin'] = sys_
        ob['medvr_colour'] = colour_key
        ob['medvr_added'] = True
        ob['medvr_source'] = 'MedVR-skin'
        made.append(ob)
    keep = own
    # ISNCSCI key sensory points that lie on this region's skin.
    fh = {'T2': R['sternal_angle'], 'T4': R['nipple'], 'T6': R['xiphoid'], 'T10': R['umbilicus'], 'T12': R['inguinal']}
    for a_, b_, ks in (('T2', 'T4', ['T3']), ('T4', 'T6', ['T5']), ('T6', 'T10', ['T7', 'T8', 'T9']), ('T10', 'T12', ['T11'])):
        for q_, k_ in enumerate(ks):
            fh[k_] = fh[a_] + (fh[b_] - fh[a_]) * (q_ + 1) / (len(ks) + 1)
    sk_tree = BVHTree.FromPolygons([m @ v.co for v in sm.vertices], [tuple(f.vertices) for f in sm.polygons])
    keepset = set(keep)
    kp = []
    for lvl, pt in key_sensory_points(sk_tree, R, fh).items():
        for sgn, sd in ((1, 'r'), (-1, 'l')):
            q = Vector((pt.x * sgn, pt.y, pt.z))
            hit = sk_tree.find_nearest(q)
            if hit[2] is None or hit[2] not in keepset:
                continue
            if sd == 'l' and (region not in BOTH_SIDES or abs(q.x) < 0.01):
                continue
            nm = DERM_NAME.get(lvl, f'{lvl} dermatome')
            kp.append({'name': f'{lvl} key sensory point', 'at': gl(hit[0]), 'bone': nm + ((' (right)' if sd == 'r' else ' (left)') if region in BOTH_SIDES else ''), **({'side': sd} if abs(q.x) > 0.01 else {})})
    KEY_POINTS[region] = kp
    piece('Skin', keep, 'skin', 'skin')
    groups = {}
    for i, (lvl, side) in label.items():
        groups.setdefault((lvl, side), []).append(i)
    for (lvl, side), faces in groups.items():
        if len(faces) < 6:
            continue
        nm = DERM_NAME.get(lvl, f'{lvl} dermatome')
        piece(f'{nm}.{side}', faces, 'dermatome', 'derm-' + lvl)
    groups = {}
    for i, (nv, side) in cut.items():
        groups.setdefault((nv, side), []).append(i)
    for (nv, side), faces in groups.items():
        if len(faces) < 6:
            continue
        piece(f'{nv} (cutaneous area).{side}', faces, 'cutaneous', 'cut-' + nv)
    bpy.data.objects.remove(skin, do_unlink=True)
    print('SKIN', region, len(keep), 'faces;', len(made) - 1, 'dermatome pieces')
    return made


REGIONS = {
    'upper-limb': dict(cols=['Right upper limb'], extra=GIRDLE_UL, sides={'r', None}),
    'lower-limb': dict(cols=['Right lower limb', 'Gluteal region', 'Deep gluteal muscles', 'Superficial gluteal muscles'], extra=GIRDLE_LL, sides={'r', None}),
    'spine': dict(cols=['Vertebral column', 'Back', 'Spinal cord', 'Spinal dura', 'Erector spinae', 'Transversospinal muscles', 'Epaxial muscles'], extra=SPINE_NERVE, sides={'r', 'l', None}),
    'brain': dict(cols=[], extra=re.compile(r'^$a'), sides={'r', 'l', None}, classify=brain_system),
    'head-neck': dict(cols=['Head', 'Neck'], extra=re.compile(r'^$a'), sides={'r', 'l', None}, classify=head_system),
    'thorax': dict(cols=['Thorax', 'Heart', 'Respiratory system'], extra=re.compile(r'^$a'), sides={'r', 'l', None}, classify=thorax_system),
    'abdomen': dict(cols=['Abdomen'], extra=ABD_MUSCLE, sides={'r', 'l', None}, classify=abdomen_system),
    'pelvis': dict(cols=['Pelvis', 'Bony pelvis', 'Anal region'], extra=PEL_EXTRA, sides={'r', 'l', None}, classify=pelvis_system),
    'pelvis-female': dict(cols=['Pelvis', 'Bony pelvis', 'Anal region'], extra=PEL_EXTRA, sides={'r', 'l', None}, classify=female_system),
}
BOTH_SIDES = {'spine', 'brain', 'head-neck', 'thorax', 'abdomen', 'pelvis', 'pelvis-female'}
KEEP_REGION = {'abdomen': {'organ': 0.3}, 'pelvis': {'organ': 0.4}, 'pelvis-female': {'organ': 0.4}, 'brain': {'muscle': 0.45, 'ligament': 0.5, 'bone': 0.45, 'fascia': 0.5}}
COLORS_REGION = {'brain': {'muscle': (0.87, 0.72, 0.70, 1), 'ligament': (0.72, 0.60, 0.84, 1), 'bone': (0.88, 0.78, 0.60, 1), 'fascia': (0.45, 0.75, 0.92, 1)}}
ALL_SPINE_BONES = re.compile(r'^(vertebra [ctl]\d+|atlas \(c1\)|axis \(c2\)|sacrum|coccyx|intervertebral disc|nucleus pulposus|anulus fibrosus)', re.I)

# Budgets (fraction of triangles kept); thin structures are rebuilt from their curves at low resolution.
KEEP = {'skin': 0.5, 'dermatome': 0.6, 'cutaneous': 0.6, 'bone': 0.45, 'muscle': 0.32, 'ligament': 0.5, 'fascia': 0.25, 'nerve': 1.0, 'artery': 1.0, 'vein': 1.0, 'attach': 0.45, 'organ': 0.4}
MIN_TRIS = 60
COLORS = {
    'skin': (0.93, 0.78, 0.68, 1),
    'bone': (0.86, 0.81, 0.70, 1), 'muscle': (0.66, 0.19, 0.17, 1), 'ligament': (0.62, 0.72, 0.80, 1),
    'fascia': (0.92, 0.90, 0.86, 1), 'nerve': (0.95, 0.80, 0.25, 1), 'artery': (0.85, 0.12, 0.12, 1),
    'vein': (0.20, 0.35, 0.80, 1), 'origin': (0.86, 0.15, 0.15, 1), 'insertion': (0.15, 0.35, 0.86, 1),
    'organ': (0.80, 0.55, 0.48, 1), 'organ-heart': (0.62, 0.20, 0.18, 1), 'organ-lung': (0.88, 0.66, 0.66, 1),
    'organ-airway': (0.86, 0.82, 0.70, 1),
    'organ-liver': (0.50, 0.20, 0.16, 1), 'organ-kidney': (0.62, 0.30, 0.24, 1), 'organ-spleen': (0.45, 0.18, 0.28, 1),
    'organ-pancreas': (0.90, 0.78, 0.55, 1), 'organ-bladder': (0.86, 0.74, 0.40, 1), 'organ-genital': (0.78, 0.52, 0.58, 1), 'organ-female': (0.80, 0.50, 0.55, 1), 'organ-ear': (0.86, 0.72, 0.84, 1),
}

def gl(v):  # Blender world (Z up, front -Y) -> glTF (Y up, front +Z)
    return [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]


LANDMARK_SKIP = re.compile(r'^(bones of|.*skeleton$|.*vertebrae$|cranium|neurocranium|facial bones|extracranial bones|carpal bones|metacarpal bones|'
                           r'metatarsal bones|costal cartilages|.*ribs$|auditory ossicles|cartilages of|laryngeal cartilages|nasal cartilages|bony pelvis|'
                           r'.*of tooth$|crown of tooth|cusp of tooth|neck of tooth|.*dental arch|.*(incus|malleus|stapes)\b.*|intercostal space|intervertebral foramina|'
                           r'skeleton of|.*girdle$|tarsal bones|phalanges of|teeth|viscerocranium|vertebral column|true ribs|thoracic skeleton|vertebra$|rib$|'
                           r'root apex|root of tooth|.* vertebra$)', re.I)


def bony_landmarks(bones, region):
    """Named bony landmarks from Z-Anatomy's label pointers (".j": a two-point line from the bone to the label,
    parented to its label ".t", which is parented to the bone it names). The pointer end nearest the bone, snapped
    onto that bone's surface, is the landmark. Kept when its bone is exported for this region; in two-sided regions
    the mirror point is added on the other side's bone."""
    from mathutils.bvhtree import BVHTree
    if not bones:
        return []
    tree = {}
    for o, key in bones:
        m = o.matrix_world
        tree[o.name] = (BVHTree.FromPolygons([m @ v.co for v in o.data.vertices], [tuple(p.vertices) for p in o.data.polygons]), key)
    names = {key for _, key in bones}
    out, seen = [], set()
    for o in objs_in('1: Skeletal system'):
        if o.type != 'MESH' or not o.name.endswith('.j') or len(o.data.vertices) != 2:
            continue
        owner = o.parent.parent if o.parent is not None else None
        if owner is None or owner.name not in tree:
            continue
        name = display(o.name[:-2])
        if LANDMARK_SKIP.match(name) or name in names or re.sub(r' \((left|right)\)$', '', name) in names:
            continue
        t, bone = tree[owner.name]
        if name.lower() == re.sub(r' \(.*\)$', '', bone).lower():
            continue  # the bone's own label ("Atlas" on Atlas (C1)), not a landmark
        ends = [o.matrix_world @ v.co for v in o.data.vertices]
        hits = [t.find_nearest(e_) for e_ in ends]
        if any(h[0] is None for h in hits):
            continue
        k = 0 if hits[0][3] <= hits[1][3] else 1  # the end at the bone
        if hits[k][3] > 0.035:  # the pointer may stop short of its own bone (e.g. the vertebral processes)
            continue
        e = hits[k][0]
        if hits[k][3] > 0.003:
            # Follow the pointer on to the bone: where it meets the bone is what it points at.
            d = ends[k] - ends[1 - k]
            if d.length > 1e-6:
                ray = t.ray_cast(ends[k], d.normalized(), 0.05)
                if ray[0] is not None:
                    e = ray[0]
        sides = [('r' if e.x < 0 else 'l', e, bone)]
        if region in BOTH_SIDES and abs(e.x) > 0.01:
            twin = re.sub(r'\.r$', '.l', owner.name) if owner.name.endswith('.r') else re.sub(r'\.l$', '.r', owner.name)
            other = tree.get(twin) or (tree[owner.name] if twin == owner.name else None)
            if other:
                h = other[0].find_nearest(Vector((-e.x, e.y, e.z)))
                if h[0] is not None and h[3] < 0.01:
                    sides.append(('l' if e.x < 0 else 'r', h[0], other[1]))
        for side, pt, b in sides:
            k = (name, side, b)
            if k in seen:
                continue
            seen.add(k)
            out.append({'name': name, 'at': gl(pt), 'bone': b, **({'side': side} if abs(pt.x) > 0.01 else {})})
    print('LANDMARKS', region, len(out))
    return out


NONCOMMERCIAL_GROUPS = re.compile(r'^(internal ear|ear|middle ear|external ear|cochlea|vestibule|kidney|kidney lobe|urinary system)(\.g)?$', re.I)
NONCOMMERCIAL_NAMES = re.compile(r'\bmalleus\b|\bincus\b|\bstapes\b|ossicle|tympanic|auditory tube|\bcochlea\b|cochlear duct|cochlear window|\bvestibule\b|semicircular|utricle|saccule|spiral lamina|spiral ganglion|modiolus|perilymph|endolymph|labyrinth|kidney|renal (pyramid|papilla|column|cortex|medulla|sinus|pelvis|calyx|calyces)|major calyx|minor calyx|nephron|white matter of telencephalon', re.I)


def excluded_licence(o):
    """True for anything that may come from a non-commercial (or unclear) source model."""
    if o.get('medvr_source') in ('BodyParts3D', 'NIH3D-inner-ear'):
        return False  # imported straight from BodyParts3D (CC BY-SA 2.1 JP), not from Z-Anatomy's adapted models
    if o.get('medvr_source') in ('MedVR-organ', 'MedVR-perineum') and o.get('medvr_added'):
        return False  # drawn by MedVR from scratch (e.g. the bulb of the vestibule, not the inner-ear vestibule)
    if NONCOMMERCIAL_NAMES.search(o.name):
        return True
    # The unsided "Cochlear nerve" solid sits with the inner-ear structures (the sided curves are cranial nerves).
    if o.type == 'MESH' and o.name == 'Cochlear nerve':
        return True
    if any(NONCOMMERCIAL_GROUPS.match(c.name) for c in o.users_collection):
        return True
    p = o.parent
    while p is not None:
        if NONCOMMERCIAL_GROUPS.match(p.name):
            return True
        p = p.parent
    return False


def candidates(region):
    spec = REGIONS[region]
    pool = set()
    for c in spec['cols']:
        pool |= objs_in(c)
    classify = spec.get('classify', system_of)
    for o in bpy.data.objects:
        if spec['extra'].search(display(o.name)):
            pool.add(o)
        if region == 'spine' and ALL_SPINE_BONES.search(o.name):
            pool.add(o)
        if region == 'brain' and o.type in ('MESH', 'CURVE') and (o in NERVOUS or o in VESSELS) and in_head(o):
            pool.add(o)
        if region == 'brain' and o.type in ('MESH', 'CURVE') and BRAIN_EXTRA.match(o.name):
            pool.add(o)
        if region == 'thorax' and o.type in ('MESH', 'CURVE') and (any(o in ts for ts in TOP_SETS.values()) or o in VISCERA) and in_thorax(o):
            pool.add(o)
        if region == 'abdomen' and o.type in ('MESH', 'CURVE') and (any(o in ts for ts in TOP_SETS.values()) or o in VISCERA or o.name == 'Spleen') and in_abdomen(o):
            pool.add(o)
        if region in ('pelvis', 'pelvis-female') and o.type in ('MESH', 'CURVE') and (any(o in ts for ts in TOP_SETS.values()) or o in VISCERA) and in_pelvis(o):
            pool.add(o)
        # Cranial nerves that run down into the neck (vagus, accessory, glossopharyngeal, hypoglossal).
        if region == 'brain' and o.type in ('MESH', 'CURVE') and o in NERVOUS and re.search(r'\((IX|X|XI|XII)\)', o.name):
            pool.add(o)
    out = []
    for o in pool:
        if o.type not in ('MESH', 'CURVE') or OTHER_SUFFIX.search(o.name) or excluded_licence(o):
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
        if region not in BOTH_SIDES and re.match(r'left ', o.name, re.I):
            continue
        if region == 'spine' and side and system_of(o) not in ('muscle', 'nerve', 'ligament', 'fascia', 'bone'):
            continue
        sys_ = classify(o)
        if not sys_:
            continue
        if o.type == 'MESH' and not len(o.data.polygons):
            continue
        out.append((o, sys_, side))
    return out


def keyname(o, region):
    m = SIDE.search(o.name)
    side = m.group(1) if m else None
    return display(o.name) + (f' ({"right" if side == "r" else "left"})' if region in BOTH_SIDES and side else '')


def parent_of(o, sys_, region):
    # The branch this nerve or vessel comes from (Z-Anatomy parents branches to their trunk), for tracing a course.
    classify = REGIONS[region].get('classify', system_of)
    p = o.parent
    while p is not None:
        if p.type in ('MESH', 'CURVE') and classify(p) == sys_ and not OTHER_SUFFIX.search(p.name):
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


def material(key, region=''):
    colour = COLORS_REGION.get(region, {}).get(key, COLORS.get(key))
    name = f'medvr-{region}-{key}'
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = colour
    b.inputs['Roughness'].default_value = 0.6 if key != 'bone' else 0.75
    return m


def add_internal_capsule(scene, dg, index, by_sys):
    """Internal capsule (missing in the source model): the medial surface of each lentiform nucleus, moved 3 mm
    medially and thickened to 3.5 mm, so it lies between the lentiform nucleus and the caudate/thalamus."""
    for sfx, side, medial in (('r', 'right', 1.0), ('l', 'left', -1.0)):
        src = bpy.data.objects.get(f'Lentiform nucleus.{sfx}')
        if not src or src.type != 'MESH':
            continue
        me = mesh_copy(src, dg)
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.normal_update()
        keep = [f for f in bm.faces if f.normal.x * medial > 0.35]
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in keep], context='FACES')
        for v in bm.verts:
            v.co.x += 0.003 * medial
        bm.to_mesh(me)
        bm.free()
        key = f'Internal capsule ({side})'
        ob = bpy.data.objects.new(key, me)
        scene.collection.objects.link(ob)
        sol = ob.modifiers.new('thick', 'SOLIDIFY')
        sol.thickness = 0.0035
        if len(me.polygons) > 1500:
            d = ob.modifiers.new('dec', 'DECIMATE')
            d.ratio = 1500 / len(me.polygons)
        mat = bpy.data.materials.get('medvr-brain-capsule') or bpy.data.materials.new('medvr-brain-capsule')
        mat.use_nodes = True
        mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.96, 0.95, 0.90, 1)
        me.materials.clear()
        me.materials.append(mat)
        ob['medvr'] = {'name': key, 'system': 'ligament'}
        by_sys.setdefault('ligament', []).append(ob)
        index.append({'name': key, 'system': 'ligament', 'added': True})


def world_points(o, step=1):
    """Vertices (mesh) or spline points (curve) of an object, in Blender world space."""
    m = o.matrix_world
    if o.type == 'MESH':
        vs = o.data.vertices
        return [m @ vs[i].co for i in range(0, len(vs), max(1, step))]
    out = []
    for sp in o.data.splines:
        seq = [p.co for p in sp.bezier_points] if sp.type == 'BEZIER' else [Vector(p.co[:3]) for p in sp.points]
        out += [m @ Vector(c) for c in seq]
    return out


def mean(pts):
    s = Vector((0, 0, 0))
    for p in pts:
        s += p
    return s / max(1, len(pts))


def add_course(name, pts, like, collection, parent=None, region_col='Head'):
    """A course (nerve or vessel) through Blender-world points, drawn like `like`, marked as added by MedVR."""
    src = bpy.data.objects[like]
    cu = src.data.copy()
    cu.splines.clear()
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(pts) - 1)
    for bp, pt in zip(sp.bezier_points, pts):
        bp.co = pt
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    ob = bpy.data.objects.new(name, cu)
    C[collection].objects.link(ob)
    C[region_col].objects.link(ob)
    ob['medvr_added'] = True
    TOP_SETS[TOP[collection]].add(ob)  # so system_of() sorts it (the sets were built before it existed)
    if parent is not None and parent.name in bpy.data.objects:
        ob.parent = parent
        ob.matrix_parent_inverse = parent.matrix_world.inverted()
    return ob


def add_courses(name, splines, like, collection, region_col):
    """One added nerve drawn as several splines (e.g. the posterior rami at every level), marked "added"."""
    src = bpy.data.objects[like]
    cu = src.data.copy()
    cu.splines.clear()
    for pts in splines:
        sp = cu.splines.new('BEZIER')
        sp.bezier_points.add(len(pts) - 1)
        for bp, pt in zip(sp.bezier_points, pts):
            bp.co = pt
            bp.handle_left_type = bp.handle_right_type = 'AUTO'
    ob = bpy.data.objects.new(name, cu)
    C[collection].objects.link(ob)
    if region_col in C and C[region_col] is not C[collection]:
        C[region_col].objects.link(ob)
    ob['medvr_added'] = True
    TOP_SETS[TOP[collection]].add(ob)
    return ob


ADDED_NERVES_DONE = set()


def add_missing_nerves(region):
    """Nerves the source model lacks, drawn from Last's Anatomy (9th ed.) descriptions on the model's own bones,
    muscles and vessels (illustrative, marked "added"):
      - posterior rami of the spinal nerves (spine, thorax): from the spinal nerve just outside the intervertebral
        foramen, back around the articular process, dividing into medial and lateral branches in the erector
        spinae (Last's p. 240, 543);
      - suboccipital nerve (posterior ramus of C1) into the suboccipital triangle (spine);
      - nerve to obturator internus and inferior gluteal nerve below piriformis (lower limb; Last's p. 161, 164);
      - ansa cervicalis (superior root from the hypoglossal, inferior root from C2-3, loop on the carotid sheath,
        branches to the infrahyoid muscles; Last's p. 426) and the anterior rami of C1-C4 (cervical plexus), in the
        head and neck."""
    if region in ADDED_NERVES_DONE:
        return
    ADDED_NERVES_DONE.add(region)
    O = bpy.data.objects
    NERV = '7: Nervous system & Sense organs'
    like = 'Dorsal scapular nerve.r' if O.get('Dorsal scapular nerve.r') else 'Intercostal nerves.r'

    def splines_of(o):
        m = o.matrix_world
        out = []
        for sp in o.data.splines:
            seq = [p.co for p in sp.bezier_points] if sp.type == 'BEZIER' else [Vector(p.co[:3]) for p in sp.points]
            out.append([m @ Vector(c) for c in seq])
        return out

    def centroid_of(name, test=None):
        o = O.get(name)
        if not o:
            return None
        pts = [p for p in world_points(o, 2) if test is None or test(p)]
        return mean(pts) if pts else None

    if region in ('spine', 'thorax'):
        for sfx, sgn in (('r', -1), ('l', 1)):
            roots = O.get(f'Posterior root of spinal nerve.{sfx}')
            if not roots:
                continue
            ends = sorted((max(sp, key=lambda p: abs(p.x)) for sp in splines_of(roots) if sp), key=lambda p: -p.z)
            rami = []
            for e in ends[1:]:  # C1 (top) gets its own name: the suboccipital nerve
                foramen = e + Vector((sgn * 0.006, 0.004, -0.002))
                bend = foramen + Vector((sgn * 0.004, 0.014, -0.004))  # back, lateral to the articular process
                medial = bend + Vector((-sgn * 0.010, 0.020, -0.008))
                lateral = bend + Vector((sgn * 0.016, 0.018, -0.012))
                rami.append([foramen, bend, medial])
                rami.append([bend, (bend + lateral) / 2 + Vector((0, 0.002, 0)), lateral])
            if rami:
                add_courses(f'Posterior rami of spinal nerves.{sfx}', rami, like, NERV, 'Thorax' if region == 'thorax' else 'Back')
            if region == 'spine' and ends:
                tri = [centroid_of(f'{n}.{sfx}') for n in ('Rectus posterior major capitis muscle', 'Obliquus inferior capitis muscle', 'Obliquus superior capitis muscle')]
                tri = [t for t in tri if t is not None]
                if tri:
                    c1 = ends[0] + Vector((sgn * 0.006, 0.004, 0.002))
                    mid = mean(tri)
                    add_courses(f'Suboccipital nerve.{sfx}', [[c1, (c1 + mid) / 2 + Vector((0, 0.004, 0.004)), mid]], like, NERV, 'Back')

    if region in ('pelvis', 'pelvis-female'):
        # Nerve to obturator internus on both sides (Last's p. 164): below piriformis, round the base of the
        # ischial spine lateral to the pudendal nerve, forwards into the muscle; a branch to superior gemellus.
        for sfx, sgn in (('r', -1), ('l', 1)):
            sci = O.get(f'Sciatic nerve.{sfx}')
            pir = O.get(f'Piriformis muscle.{sfx}')
            oi = O.get(f'Obturator internus.{sfx}')
            pud = O.get(f'Pudendal nerve.{sfx}')
            if not (sci and pir and oi and pud):
                continue
            low = min(p.z for p in world_points(pir, 3))
            start = min(world_points(sci, 1), key=lambda p: abs(p.z - (low - 0.004)))
            op = world_points(oi, 2)
            xmed = min(op, key=lambda p: p.x * sgn).x * sgn  # the most medial (pelvic) part
            pelvic = [p for p in op if p.x * sgn < xmed + 0.02]
            spine_pt = min(world_points(pud, 1), key=lambda p: abs(p.z - (low - 0.012))) + Vector((sgn * 0.004, 0.002, 0))
            s1 = start + Vector((-sgn * 0.008, 0.002, -0.004))
            sp_list = [[s1, spine_pt, spine_pt + Vector((-sgn * 0.004, -0.008, -0.002)), mean(pelvic)]]
            gem = centroid_of(f'Superior gemellus muscle.{sfx}')
            if gem is not None:
                sp_list.append([s1, (s1 + gem) / 2, gem])
            add_courses(f'Nerve to obturator internus.{sfx}', sp_list, like, NERV, 'Pelvis')
        # Nerve to levator ani (Last's p. 374, 396): perineal branches of S3 and S4 from the front of the sacrum, forwards
        # on the upper (pelvic) surface of coccygeus, then on the pelvic surface of levator ani (iliococcygeus,
        # pubococcygeus, pubo-analis/puborectalis), supplying coccygeus and every part of levator ani.
        sac = O.get('Sacrum')
        if sac:
            sp_ = world_points(sac, 1)
            z0, z1 = min(p.z for p in sp_), max(p.z for p in sp_)
            for sfx, sgn in (('r', -1), ('l', 1)):
                starts = []
                for frac in (0.55, 0.72):  # about S3 and S4
                    zt = z1 - frac * (z1 - z0)
                    band = [p for p in sp_ if abs(p.z - zt) < 0.008 and 0.012 < p.x * sgn < 0.04]
                    if band:
                        starts.append(min(band, key=lambda p: p.y) + Vector((0, -0.003, 0)))  # front surface
                if not starts:
                    continue
                def top_of(name, frac=0.5):
                    o = O.get(f'{name}.{sfx}')
                    if not o:
                        return None
                    pts = world_points(o, 2)
                    zt = sorted(p.z for p in pts)[int(len(pts) * 0.8)]
                    upper = [p for p in pts if p.z >= zt]
                    return mean(upper) + Vector((0, 0, 0.003))
                cocc = top_of('Coccygeus muscle')
                ilio = top_of('Iliococcygeus muscle')
                pubo = top_of('Pubococcygeus muscle')
                route = [p for p in (cocc, ilio, pubo) if p is not None]
                if not route:
                    continue
                splines = [[starts[-1]] + route]
                if len(starts) > 1:
                    splines.append([starts[0], (starts[0] + route[0]) / 2 + Vector((0, -0.004, 0)), route[0]])
                add_courses(f'Nerve to levator ani.{sfx}', splines, like, NERV, 'Pelvis')
    if region == 'lower-limb':
        sci = O.get('Sciatic nerve.r')
        gm = O.get('Gluteus maximus muscle.r')
        oi = O.get('Obturator internus.r')
        pir = O.get('Piriformis muscle.r')
        if sci and pir:
            sp = world_points(sci, 1)
            low = min(p.z for p in world_points(pir, 3))
            start = min(sp, key=lambda p: abs(p.z - (low - 0.004)))
            if gm:
                g = [p for p in world_points(gm, 2) if low - 0.08 < p.z < low + 0.05]
                ymin = min(p.y for p in g)
                deep = [p for p in g if p.y < ymin + 0.025]  # the deep (front) surface of the muscle
                if deep:
                    c = mean(deep)
                    up = mean([p for p in deep if p.z > c.z] or deep)
                    dn = mean([p for p in deep if p.z <= c.z] or deep)
                    s0 = start + Vector((0.004, 0.010, -0.004))
                    add_courses('Inferior gluteal nerve.r', [[start, s0, c], [s0, (s0 + up) / 2, up], [s0, (s0 + dn) / 2, dn]], like, NERV, 'Right lower limb')
            if oi:
                op = world_points(oi, 2)
                xmed = max(p.x for p in op)  # right side is -x: the pelvic (medial) part is towards +x
                pelvic = [p for p in op if p.x > xmed - 0.02]
                spine_pt = None
                pud = O.get('Pudendal nerve.r')
                if pud:
                    pp = world_points(pud, 1)
                    spine_pt = min(pp, key=lambda p: abs(p.z - (low - 0.012))) + Vector((-0.004, 0.002, 0))
                if pelvic and spine_pt is not None:
                    s1 = start + Vector((0.008, 0.002, -0.004))
                    target = mean(pelvic)
                    gem = centroid_of('Superior gemellus muscle.r')
                    sp_list = [[s1, spine_pt, spine_pt + Vector((0.004, -0.008, -0.002)), target]]
                    if gem is not None:
                        sp_list.append([s1, (s1 + gem) / 2, gem])
                    add_courses('Nerve to obturator internus.r', sp_list, like, NERV, 'Right lower limb')

    if region == 'head-neck':
        for sfx, sgn in (('r', -1), ('l', 1)):
            roots = O.get(f'Anterior root of spinal nerve.{sfx}')
            xii = O.get(f'Hypoglossal nerve (XII).{sfx}')
            ijv = O.get(f'Internal jugular vein.{sfx}')
            cca = O.get('Right common carotid artery' if sfx == 'r' else 'Left common carotid artery')
            ends = sorted((max(sp, key=lambda p: abs(p.x)) for sp in splines_of(roots) if sp), key=lambda p: -p.z)[:4] if roots else []
            # Anterior rami C1-C4: out in front of the transverse processes, joined by loops (the cervical plexus).
            rami = []
            tips = []
            for e in ends:
                f = e + Vector((sgn * 0.008, 0.0, -0.002))
                tip = f + Vector((sgn * 0.010, -0.010, -0.004))
                rami.append([e, f, tip])
                tips.append(tip)
            for a_, b_ in zip(tips, tips[1:]):
                rami.append([a_, (a_ + b_) / 2 + Vector((sgn * 0.004, -0.003, 0)), b_])
            if rami:
                add_courses(f'Anterior rami of C1-C4 (cervical plexus).{sfx}', rami, like, NERV, 'Neck')
            if xii and ijv and cca and len(tips) >= 3:
                xp = world_points(xii, 1)
                cp = world_points(cca, 1)
                jp = world_points(ijv, 1)
                top = min(xp, key=lambda p: p.z)  # where the hypoglossal curves forwards over the carotids
                cz = max(p.z for p in cp)
                loop_z = min(p.z for p in cp) + 0.45 * (cz - min(p.z for p in cp))
                at = lambda pts, z: min(pts, key=lambda p: abs(p.z - z))
                c_loop = at(cp, loop_z)
                j_loop = at(jp, loop_z)
                loop = (c_loop + j_loop) / 2 + Vector((0, -0.010, 0))  # on the front of the carotid sheath
                c_mid = at(cp, (top.z + loop_z) / 2) + Vector((0, -0.008, 0))
                sup = [top, c_mid, loop]
                inf_start = tips[2]  # C2-C3 (the third ramus from the top: C3; C2 joins it by the loop)
                j_mid = at(jp, (inf_start.z + loop_z) / 2) + Vector((sgn * 0.008, 0, 0))
                inf = [inf_start, j_mid, loop + Vector((sgn * 0.004, 0, -0.004))]
                branches = []
                for mname in ('Sternohyoid muscle', 'Sternothyroid muscle', 'Omohyoid muscle'):
                    t = centroid_of(f'{mname}.{sfx}', lambda p: p.z < loop.z + 0.02)
                    if t is not None:
                        branches.append([loop, (loop + t) / 2 + Vector((0, -0.004, 0)), t])
                add_courses(f'Ansa cervicalis.{sfx}', [sup, inf] + branches, like, NERV, 'Neck')


def add_thorax_courses():
    """The phrenic nerves through the thorax (missing in the source model; illustrative, marked "added"): from the
    root of the neck, the right one beside the superior vena cava and right atrium to the diaphragm at the caval
    opening, the left one over the aortic arch and the left ventricle to the diaphragm. Routes worked out from the
    model's vessels, heart and diaphragm."""
    O = bpy.data.objects
    dia = O.get('Diaphragm')
    if not dia:
        return
    dpts = world_points(dia, 2)

    def dome_below(x, y):
        near = [p for p in dpts if abs(p.x - x) < 0.012 and abs(p.y - y) < 0.02]
        return max(near, key=lambda p: p.z) if near else None

    def start(sfx):
        sa = O.get(f'Scalenus anterior muscle.{sfx}')
        if not sa:
            return None
        sp = world_points(sa, 2)
        ymin = min(p.y for p in sp)
        bot = min([p for p in sp if p.y < ymin + 0.008], key=lambda p: p.z)
        return bot + Vector((0, -0.003, -0.01))

    def side_point(name, pick, off):
        o = O.get(name)
        if not o:
            return None
        pts = world_points(o, 1)
        zs = [p.z for p in pts]
        mid = (min(zs) + max(zs)) / 2
        band = [p for p in pts if abs(p.z - mid) < 0.012] or pts
        cy = sum(p.y for p in band) / len(band)
        front = [p for p in band if p.y <= cy] or band  # the nerve runs in front of the lung root (front is -y)
        return pick(front, key=lambda p: p.x) + Vector(off)

    like = 'Vagus nerve (X).r' if O.get('Vagus nerve (X).r') else 'Intercostal nerves'
    # Right: beside the superior vena cava and the right atrium (right side is -x), to the caval opening.
    s = start('r')
    svc = side_point('Superior vena cava', min, (-0.004, 0, 0))
    ra = side_point('Right atrium', min, (-0.005, 0, 0))
    ivc = O.get('Inferior vena cava (thoracic part)')
    if s and svc and ra and ivc:
        low = min(world_points(ivc, 1), key=lambda p: p.z)
        add_course('Phrenic nerve.r', [s, svc, ra, low + Vector((-0.012, 0, 0.004))], like, '7: Nervous system & Sense organs', region_col='Thorax')
    # Left: over the aortic arch and the left ventricle, down to the dome of the diaphragm.
    s = start('l')
    arch = side_point('Aortic arch', max, (0.006, 0, 0))
    lv = side_point('Left ventricle', max, (0.006, 0, 0))
    if s and arch and lv:
        end = dome_below(lv.x, lv.y) or (lv + Vector((0, 0, -0.04)))
        add_course('Phrenic nerve.l', [s, arch, lv, end + Vector((0, 0, 0.003))], like, '7: Nervous system & Sense organs', region_col='Thorax')


def add_head_courses():
    """Head and neck structures missing in the source model (illustrative, marked "added"): the five branches of
    the facial nerve, the phrenic nerve in the neck, and the lingual and superior thyroid arteries. Their
    routes are worked out from the muscles, bones and vessels of the model, on each side."""
    O = bpy.data.objects
    mand = O.get('Mandible')
    if not mand:
        return
    mpts = world_points(mand, 3)
    for sfx in ('r', 'l'):
        sgn = -1 if sfx == 'r' else 1  # the right side of the body is -x in Blender
        side = [p for p in mpts if p.x * sgn > 0.02]
        if not side:
            continue
        # Parotid region: just behind the upper ramus of the mandible, on the surface.
        ymax = max(p.y for p in side)
        zs = sorted(p.z for p in side)
        ramus = [p for p in side if p.y > ymax - 0.012 and p.z > zs[len(zs) // 2]]
        parotid = mean(ramus) + Vector((sgn * 0.012, -0.004, -0.005))
        facial = O.get(f'Facial nerve (VII).{sfx}')

        def target(name, shift=(0, 0, 0)):
            o = O.get(f'{name}.{sfx}')
            return mean(world_points(o, 7)) + Vector(shift) if o else None

        branches = [
            ('Temporal branches of facial nerve', target('Frontalis muscle', (sgn * 0.025, 0, 0.0))),
            ('Zygomatic branches of facial nerve', target('Orbital part of orbicularis oculi', (sgn * 0.012, 0, -0.012))),
            ('Buccal branches of facial nerve', target('Zygomaticus major muscle')),
            ('Marginal mandibular branch of facial nerve', target('Depressor anguli oris')),
            ('Cervical branch of facial nerve', target('Platysma', (0, 0, 0.03))),
        ]
        for name, end in branches:
            if end is None:
                continue
            mid = (parotid + end) / 2 + Vector((sgn * 0.012, -0.004, 0))  # bowed outwards over the face
            add_course(f'{name}.{sfx}', [parotid, mid, end], f'Facial nerve (VII).{sfx}', '7: Nervous system & Sense organs', facial)
        # Phrenic nerve (C3-C5) down the front of scalenus anterior.
        sa = O.get(f'Scalenus anterior muscle.{sfx}')
        if sa:
            sp = world_points(sa, 2)
            ymin = min(p.y for p in sp)
            front = [p for p in sp if p.y < ymin + 0.008]
            top = max(front, key=lambda p: p.z)
            bot = min(front, key=lambda p: p.z)
            pts = [top + Vector((0, -0.003, 0)), (top + bot) / 2 + Vector((0, -0.004, 0)), bot + Vector((0, -0.003, -0.01))]
            add_course(f'Phrenic nerve.{sfx}', pts, f'Facial nerve (VII).{sfx}', '7: Nervous system & Sense organs')
        # Lingual and superior thyroid arteries from the external carotid artery.
        eca = O.get(f'External carotid artery.{sfx}')
        hy = O.get('Hyoid bone')
        if eca and hy:
            ep = world_points(eca)
            low = min(ep, key=lambda p: p.z)  # its origin, at the carotid bifurcation
            hyc = mean([p for p in world_points(hy, 2) if p.x * sgn > 0.01])
            at_hyoid = min(ep, key=lambda p: abs(p.z - hyc.z))
            tongue = target('Genioglossus muscle', (sgn * 0.008, 0, 0))
            if tongue is not None:
                # Last's Anatomy (9th ed., p. 434): from the front of the external carotid above the superior thyroid,
                # a short upward loop, then forwards along the upper border of the greater horn of the hyoid, deep to
                # hyoglossus, into the tongue.
                hp = [p for p in world_points(hy, 1) if p.x * sgn > 0.004]
                far = max(p.x * sgn for p in hp)
                horn = [p for p in hp if p.x * sgn > far * 0.55]
                tip = max(horn, key=lambda p: p.y)  # back end of the greater horn (front is -y)
                top = max(p.z for p in hp)
                inner = min([p for p in hp if p.x * sgn < far * 0.45] or hp, key=lambda p: abs(p.x * sgn - far * 0.35))
                start = min(ep, key=lambda p: abs(p.z - (tip.z + 0.006)))
                loop = start + Vector((-sgn * 0.003, -0.002, 0.009))
                over_tip = Vector((tip.x, tip.y, top + 0.003)) + Vector((-sgn * 0.002, -0.004, 0))
                mid = (over_tip + Vector((inner.x, inner.y, top + 0.003))) / 2
                deep = Vector((inner.x, inner.y - 0.002, top + 0.008))
                add_course(f'Lingual artery.{sfx}', [start, loop, over_tip, mid, deep, tongue], f'Facial artery.{sfx}', '5: Cardiovascular system', eca)
            th = O.get('Thyroid cartilage')
            if th:
                tc = mean([p for p in world_points(th, 2) if p.x * sgn > 0.008])
                add_course(f'Superior thyroid artery.{sfx}', [low, (low + tc) / 2 + Vector((0, -0.004, -0.004)), tc + Vector((sgn * 0.004, 0, -0.006))], f'Facial artery.{sfx}', '5: Cardiovascular system', eca)


INNER_EAR_PARTS = ['Anterior semicircular canal', 'Lateral semicircular canal', 'Posterior semicircular canal', 'Common crus',
                   'Vestibule', 'Cochlea', 'Internal acoustic meatus']


def add_inner_ear():
    """The membranous-labyrinth space of the inner ear (bony labyrinth cast): cochlea, vestibule, the three semicircular
    canals, the common crus and the internal acoustic meatus, both sides. From the NIH 3D model "Cochlea and vestibular
    system" 3DPX-002432 (nevitdilmen, from MRI, CC BY 4.0), cut into its parts by MedVR, moved into the position of the
    Z-Anatomy temporal bone (it replaces the non-commercial Dundee inner ear, which stays excluded). The files in
    inner_ear/ are the left ear in metres; the right ear is the mirror image. See docs/MEDVR-LICENSING.md."""
    import numpy as np
    folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'inner_ear')
    O = bpy.data.objects
    for part in INNER_EAR_PARTS:
        f = os.path.join(folder, part.replace(' ', '_') + '.npz')
        if not os.path.exists(f):
            print('No inner ear file', f)
            continue
        z = np.load(f)
        for sfx, sgn in (('l', 1), ('r', -1)):
            name = f'{part}.{sfx}'
            if name in O:
                O[name].name = name + ' (Z-Anatomy, excluded)'
            v = z['v'].astype(float) * np.array([sgn, 1, 1])
            fc = z['f'] if sgn > 0 else z['f'][:, ::-1]
            me = bpy.data.meshes.new(name)
            me.from_pydata([tuple(p) for p in v], [], [tuple(int(i) for i in t) for t in fc])
            me.update()
            ob = O.new(name, me)
            C['Head'].objects.link(ob)
            ob['medvr_source'] = 'NIH3D-inner-ear'


def export_region(region):
    for o in bpy.data.objects:
        if o.type == 'CURVE':
            lighten_curve(o)
    if region == 'head-neck':
        add_head_courses()
        add_inner_ear()
    if region == 'thorax':
        add_thorax_courses()
    if region == 'abdomen':
        add_bp3d_kidneys()
    if region in ('pelvis', 'pelvis-female'):
        add_bp3d_pelvic_organs()
    if region == 'pelvis-female':
        add_hra_female_organs()
        add_female_perineum()
    add_missing_nerves(region)
    dg = bpy.context.evaluated_depsgraph_get()
    items = candidates(region)
    import os as _os
    if _os.environ.get('MEDVR_SKIN', '1') != '0':
        for k, c in DERM_COLOURS.items():
            COLORS['derm-' + k] = (*c, 1)
        for k, c in CUT_COLOURS.items():
            COLORS['cut-' + k] = (*c, 1)
        sides = REGIONS[region]['sides']
        for ob_ in add_skin_and_dermatomes(region, items):
            m_ = SIDE.search(ob_.name)
            sd = m_.group(1) if m_ else None
            if sd in sides:
                items.append((ob_, ob_['medvr_skin'], sd))
        dg = bpy.context.evaluated_depsgraph_get()
    scene = bpy.data.scenes.new('atlas-' + region)
    bpy.context.window.scene = scene
    index, paths, by_sys, used = [], {}, {}, set()
    muscles = []
    bones = []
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
        me.materials.append(material(organ_material_key(o.name) if sys_ == 'organ' else o['medvr_colour'] if sys_ in ('dermatome', 'cutaneous') else sys_, region))
        tris = len(me.polygons)
        target = max(MIN_TRIS, int(tris * KEEP_REGION.get(region, {}).get(sys_, KEEP[sys_])))
        if tris > target:
            mod = ob.modifiers.new('dec', 'DECIMATE')
            mod.ratio = target / tris
        depth = ('superficial' if o.name in SUPERFICIAL else 'deep') if sys_ == 'muscle' else None
        ob['medvr'] = {'name': key, 'system': sys_, **({'depth': depth} if depth else {})}
        by_sys.setdefault(sys_, []).append(ob)
        entry = {'name': key, 'system': sys_, **({'depth': depth} if depth else {}), **({'added': True} if o.get('medvr_added') else {})}
        if region == 'brain':
            grp = brain_group(o)
            if grp:
                entry['group'] = grp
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
        if sys_ == 'bone' and o.type == 'MESH':
            bones.append((o, key))
    if region == 'brain':
        add_internal_capsule(scene, dg, index, by_sys)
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
    landmarks = bony_landmarks(bones, region) + KEY_POINTS.get(region, [])
    with open(os.path.join(OUT, region, 'index.json'), 'w') as f:
        json.dump({'region': region, 'structures': index, 'landmarks': landmarks}, f, separators=(',', ':'))
    with open(os.path.join(OUT, region, 'paths.json'), 'w') as f:
        json.dump(paths, f, separators=(',', ':'))
    print('REGION', region, counts, 'paths', len(paths))


for r in REGIONS:
    if not ONLY or r in ONLY:
        export_region(r)
