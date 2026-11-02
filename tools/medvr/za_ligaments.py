# Usage (Blender 4.2+ or the bpy Python module):
#   python za_ligaments.py -- <Z-Anatomy Startup.blend> <joints folder with shoulder.json, hip.json, knee.json>
# Z-Anatomy: https://github.com/Z-Anatomy/Models-of-human-anatomy (CC BY-SA 4.0). Output stays CC BY-SA 4.0.
#
# Ligament and capsule attachments for the real-bone joints (packed positions, ligament tests, capsular patterns).
# Capsules: the vertices lying on each of the two bones (within 4 mm) are the attachment rings; the sleeve is cut
# into sectors around the joint, each fibre running from its share of one ring to its share of the other.
# Ligaments (straps): the first and last fifth along the length are the two ends; each end is cut into bands across
# the width, paired in order. Points are in metres, glTF axes, measured from the same joint origin as
# <joint>.json (origin_atlas), and each end is tagged with the bone it moves with.
# Writes <joint>-ligaments.json next to <joint>.json. The bone models are not changed.
import bpy, json, os, sys
import numpy as np

SRC, OUT = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=SRC)
dg = bpy.context.evaluated_depsgraph_get()


def gl(a):
    a = np.asarray(a, dtype=float)
    return np.stack([a[..., 0], a[..., 2], -a[..., 1]], axis=-1)


def pts(name):
    src = bpy.data.objects[name]
    me = bpy.data.meshes.new_from_object(src.evaluated_get(dg), depsgraph=dg)
    me.transform(src.matrix_world)
    return gl(np.array([v.co[:] for v in me.vertices]))


def near(P, B, chunk=400):
    """Distance from each point of P to the nearest vertex of B."""
    out = np.empty(len(P))
    for i in range(0, len(P), chunk):
        d = np.linalg.norm(P[i:i + chunk, None, :] - B[None, :, :], axis=2)
        out[i:i + chunk] = d.min(1)
    return out


BONES = {}


def bone(name):
    if name not in BONES:
        BONES[name] = pts(name)
    return BONES[name]


def attach(L, a, b, tol=0.003):
    da, db = near(L, bone(a)), near(L, bone(b))
    A = (da < tol) & (da <= db)
    B = (db < tol) & (db < da)
    # thin ligaments may float a little off the bone: take the closest share instead
    if A.sum() < 3:
        A = da <= np.quantile(da, 0.15)
    if B.sum() < 3:
        B = db <= np.quantile(db, 0.15)
    return A, B


def fibres(L, A, B, k, capsule):
    if capsule:
        # a sleeve: cut it into sectors around the line between the two attachment rings
        ca, cb = L[A].mean(0), L[B].mean(0)
        ax = (cb - ca) / np.linalg.norm(cb - ca)
        u = np.cross(ax, [0, 0, 1.0]) if abs(ax[2]) < 0.9 else np.cross(ax, [1.0, 0, 0])
        u /= np.linalg.norm(u)
        v = np.cross(ax, u)
        out = []
        for i in range(k):
            lo, hi = -np.pi + 2 * np.pi * i / k, -np.pi + 2 * np.pi * (i + 1) / k
            def sector(M, c):
                q = L[M] - c
                ang = np.arctan2(q @ v, q @ u)
                return L[M][(ang >= lo) & (ang < hi)]
            a, b = sector(A, ca), sector(B, cb)
            if len(a) and len(b):
                out.append(np.r_[a.mean(0), b.mean(0)])
        return out
    # a strap: its two ends are the first and last fifth along its length (the end nearer each bone),
    # each end cut into k bands across the width and paired in order
    c = L.mean(0)
    ax = np.linalg.svd(L - c, full_matrices=False)[2][0]
    t = (L - c) @ ax
    if L[A].mean(0) @ ax > L[B].mean(0) @ ax:
        ax, t = -ax, -t
    ea, eb = L[t <= np.quantile(t, 0.2)], L[t >= np.quantile(t, 0.8)]
    perp = L - c - np.outer(t, ax)
    w = np.linalg.svd(perp, full_matrices=False)[2][0]
    out = []
    qa, qb = (ea - c) @ w, (eb - c) @ w
    for i in range(k):
        sa = (qa >= np.quantile(qa, i / k)) & (qa <= np.quantile(qa, (i + 1) / k))
        sb = (qb >= np.quantile(qb, i / k)) & (qb <= np.quantile(qb, (i + 1) / k))
        out.append(np.r_[ea[sa].mean(0), eb[sb].mean(0)])
    return out


SPECS = {
    'shoulder': [
        ('capsule', 'Articular capsule of glenohumeral joint.r', 'Scapula.r', 'Humerus.r', 12, True),
        ('sghl', 'Superior glenohumeral ligament.r', 'Scapula.r', 'Humerus.r', 2, False),
        ('mghl', 'Middle glenohumeral ligament.r', 'Scapula.r', 'Humerus.r', 2, False),
        ('ighl', 'Inferior glenohumeral ligament.r', 'Scapula.r', 'Humerus.r', 3, False),
        ('chl', 'Coracohumeral ligament.r', 'Scapula.r', 'Humerus.r', 2, False),
    ],
    'hip': [
        ('capsule', 'Articular capsule of hip joint.r', 'Hip bone.r', 'Femur.r', 12, True),
        ('iliofemoral-t', 'Transverse part of iliofemoral ligament.r', 'Hip bone.r', 'Femur.r', 2, False),
        ('iliofemoral-d', 'Descending part of iliofemoral ligament.r', 'Hip bone.r', 'Femur.r', 2, False),
        ('pubofemoral', 'Pubofemoral ligament.r', 'Hip bone.r', 'Femur.r', 2, False),
        ('ischiofemoral', 'Ischiofemoral ligament.r', 'Hip bone.r', 'Femur.r', 3, False),
    ],
    'knee': [
        ('capsule', 'Articular capsule of knee joint.r', 'Femur.r', 'Tibia.r', 12, True),
        ('acl', 'Anterior cruciate ligament.r', 'Femur.r', 'Tibia.r', 3, False),
        ('pcl', 'Posterior cruciate ligament.r', 'Femur.r', 'Tibia.r', 3, False),
        ('mcl', 'Superficial part of tibial collateral ligament.r', 'Femur.r', 'Tibia.r', 3, False),
        ('mcl-deep', 'Deep part of tibial collateral ligament.r', 'Femur.r', 'Tibia.r', 2, False),
        ('lcl', 'Fibular collateral ligament.r', 'Femur.r', 'Fibula.r', 1, False),
        ('opl', 'Oblique popliteal ligament.r', 'Femur.r', 'Tibia.r', 2, False),
    ],
}
MOVES = {'Scapula.r': 'fixed', 'Hip bone.r': 'fixed', 'Humerus.r': 'moving', 'Femur.r': 'femur', 'Tibia.r': 'tibia', 'Fibula.r': 'tibia'}

for joint, specs in SPECS.items():
    info = json.load(open(os.path.join(OUT, f'{joint}.json')))
    o = np.asarray(info['origin_atlas'], float)
    res = {}
    for key, name, a, b, k, capsule in specs:
        L = pts(name)
        A, B = attach(L, a, b, tol=0.004 if capsule else 0.003)
        F = fibres(L, A, B, k, capsule)
        res[key] = {
            'name': name.replace('.r', ''),
            'from': MOVES[a], 'to': MOVES[b],
            'fibres': [[round(float(x), 5) for x in (f - np.r_[o, o])] for f in F],
            'length_mm': round(float(np.mean([np.linalg.norm(f[3:] - f[:3]) for f in F])) * 1000, 1) if F else 0,
            'attach_points': [int(A.sum()), int(B.sum())],
        }
        print(joint, key, len(F), res[key]['length_mm'], res[key]['attach_points'])
    if joint == 'knee':
        # iliotibial tract: its insertion (Gerdy's tubercle, the part touching the tibia) and a point 6 cm above the
        # flexion axis on its centre line (moves with the femur in this model)
        T = pts('Iliotibial tract.r')
        dt = near(T[T[:, 1] < o[1] + 0.03], bone('Tibia.r'))
        low = T[T[:, 1] < o[1] + 0.03][dt < 0.004]
        hi = T[np.abs(T[:, 1] - (o[1] + 0.06)) < 0.006]
        res['itb'] = {'name': 'Iliotibial tract', 'from': 'femur', 'to': 'tibia',
                      'fibres': [[round(float(x), 5) for x in np.r_[hi.mean(0) - o, low.mean(0) - o]]],
                      'attach_points': [len(hi), len(low)]}
        print('knee itb', res['itb'])
    json.dump(res, open(os.path.join(OUT, f'{joint}-ligaments.json'), 'w'), indent=1)
print('done')
