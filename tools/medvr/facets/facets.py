import json, numpy as np, sys
d = json.load(open('verts.json'))
def mesh(k):
    m = d[k]; P = np.array(m['p']).reshape(-1, 3); I = np.array(m['i']).reshape(-1, 3); return P, I
def dense(P, I, n=4):
    out = [P]
    A, B, C = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]
    for a in range(n + 1):
        for b in range(n + 1 - a):
            c = n - a - b
            out.append((a * A + b * B + c * C) / n)
    return np.vstack(out)
from scipy.spatial import cKDTree
LV = ['C1','C2','C3','C4','C5','C6','C7','T1','T2','T3','T4','T5','T6','T7','T8','T9','T10','T11','T12','L1','L2','L3','L4','L5']
vn = lambda l: 'spine:Atlas (C1)001' if l=='C1' else 'spine:Axis (C2)001' if l=='C2' else f'spine:Vertebra {l}001'
pairs = [('head-neck:Occipital bone001', vn('C1'))] + [(vn(LV[i]), vn(LV[i+1])) for i in range(len(LV)-1)] + [(vn('L5'), 'spine:Sacrum001')]
res = {}
for u, l in pairs:
    PU, IU = mesh(u); PL, IL = mesh(l)
    tU = cKDTree(dense(PU, IU, 5))
    A, B, C = PL[IL[:, 0]], PL[IL[:, 1]], PL[IL[:, 2]]
    cen = (A + B + C) / 3; nrm = np.cross(B - A, C - A); area = np.linalg.norm(nrm, axis=1) / 2; nrm = nrm / (2 * area[:, None] + 1e-15)
    # outward? orient by the vertebra centroid
    vc = PL.mean(0)
    dist, j = tU.query(cen)
    q = tU.data[j]
    dirv = (q - cen); dirv /= (np.linalg.norm(dirv, axis=1)[:, None] + 1e-12)
    # body box: the anterior part; the body of the lower vertebra = points with z above the 45th percentile of z... use canal estimate
    zs = PL[:, 2]; zmax = zs.max()
    row = {}
    for s in (-1, 1):
        for thr in (0.0025, 0.0035, 0.0045):
            sel = (np.sign(cen[:, 0]) == s) & (np.abs(cen[:, 0]) > 0.008) & (dist < thr) & (np.abs((nrm * dirv).sum(1)) > 0.6) & (cen[:, 2] < zmax - 0.022)
            if sel.sum() >= 4: break
        if sel.sum() < 3: row[s] = None; continue
        nn = nrm[sel]
        # make normals agree (face the upper bone)
        sg = np.sign((nn * dirv[sel]).sum(1)); nn = nn * sg[:, None]
        n = (nn * area[sel][:, None]).sum(0); n /= np.linalg.norm(n)
        c = (cen[sel] * area[sel][:, None]).sum(0) / area[sel].sum()
        incl = np.degrees(np.arccos(abs(n[1])))
        front = np.degrees(np.arctan2(abs(n[0]), abs(n[2])))
        row[s] = dict(k=int(sel.sum()), thr=thr, area=float(area[sel].sum() * 1e6), c=c.round(4).tolist(), n=n.round(3).tolist(), incl=round(float(incl), 1), front=round(float(front), 1), zback=round(float(zmax - c[2]) * 1000, 1))
    res[l.split(':')[1]] = row
    print(u.split(':')[1][:16].ljust(16), '->', l.split(':')[1][:16].ljust(16), {k: (v['k'], v['thr'], round(v['area']), v['incl'], v['front'], v['zback'], v['n']) if v else None for k, v in row.items()})
json.dump(res, open('facets2.json', 'w'))

# ---- facets.json for the lab (both sides; 'poor' where the fit is not trusted) ----
names = {'Atlas (C1)001': 'C1', 'Axis (C2)001': 'C2', 'Sacrum001': 'S1'}
out = {"about": "Facet joint planes measured on the atlas (Z-Anatomy) vertebrae by tools/medvr/facets/facets.py. incl = angle of the facet plane from the transverse plane; front = angle from the frontal plane; c, n = centre and unit normal (atlas metres, x left, y up, z forward); 'poor' = fit not trusted.", "pairs": {}}
for k, row in res.items():
    lo = names.get(k) or k.replace('Vertebra ', '').replace('001', '')
    i = LV.index(lo) if lo in LV else 24
    key = f"{'C0' if lo == 'C1' else LV[i - 1]}-{lo}"
    sides, poor = {}, False
    for s, v in row.items():
        if not v: poor = True; continue
        if v['n'][1] < 0 or v['k'] < 4: poor = True
        sides['left' if s == 1 else 'right'] = {x: v[x] for x in ('c', 'n', 'incl', 'front', 'k')}
    if not sides: continue
    inc = sum(s['incl'] for s in sides.values()) / len(sides); fr = sum(s['front'] for s in sides.values()) / len(sides)
    # C0-C1 (curved condyles), C6-C7, T1-T2 and the mid-thoracic fits with few triangles were checked by eye and not trusted
    poor = poor or key in ('C0-C1', 'C6-C7', 'T1-T2')
    out['pairs'][key] = {**sides, 'incl': round(inc, 1), 'front': round(fr, 1), **({'poor': True} if poor else {})}
json.dump(out, open('facets.json', 'w'), separators=(',', ':'))
