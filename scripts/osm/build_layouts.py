#!/usr/bin/env python3
"""
Layout C, format version 2: builds the per-cell compact binary files from the filtered OSM features.

A DEVELOPER TOOL. Reads features_filtered.jsonl (from extract_features.py) and writes the cell files to an
output directory OUTSIDE the repository. OSM-derived data is under the ODbL: nothing written here may be
committed, bundled or distributed until the licence position has been reviewed and approved.

    python build_layouts.py --features <extract dir>/features_filtered.jsonl --out-dir <external dir>/layout_c_v2 \
        --verify-dir <external dir>/layout_c_v2_verification --provenance <PROVENANCE json>

Only Layout C is produced. Layouts A (one JSON file) and B (JSON cells) were Phase 1 measurement candidates
and are not production alternatives; the --verify-dir files below are a verification reference only.

FIXED PARAMETERS (changing any of them needs approval and a format review)
  grid 0.1 degree, Douglas-Peucker simplification 2 m, clip margin 250 m, coordinates quantized to 1e-5 degrees.
  Every feature is stored in every cell whose area grown by 250 m its bounding box touches, CLIPPED to that
  cell grown by 250 m, so a lookup near a cell edge can read the neighbouring cell too.

FORMAT VERSION 2 (changes from Phase 1 / version 1 are marked NEW)
  index.json   the manifest: {v: 2, format: "tealeaf-osm-layout-c", ..., cells: {"<ix>_<iy>": recordCount}}.
               Only NON-EMPTY cells are listed and only they have a file: a missing file means no feature
               touches that cell's window. An empty cell file is never written.
  cells/<ix>_<iy>.bin   (ix = floor(lon / 0.1), iy = floor(lat / 0.1); may be negative)
    NEW header  0x4F 0x43 0x02          ("OC", version 2) - a decoder must reject any other version
    varint      record count
    record x N:
      byte0   class (bits 0-3) | generic (bit 4) | tea (bit 5) | has-names (bit 6) | has-wikidata (bit 7)       [unchanged]
      NEW byte1  bit0 clipped piece | bit1 weak named area | bits2-3 OSM id type (0 node, 1 way, 2 relation)
                 bit4 has id-mask | bit5 bbox omitted | bits6-7 reserved, must be 0
      NEW varint OSM id number (the original OSM id; "w123" = type 1, number 123)
      varint  sub-class index into the manifest's `subs`                                                        [unchanged]
      string  name (varint byte length + UTF-8); then wikidata if has-wikidata; then si, ta, en if has-names   [unchanged]
      NEW byte   identifier mask, only if bit4 of byte1 (named areas): 1 wikidata, 2 wikipedia, 4 operator,
                 8 website, 16 heritage, 32 ref:*, 64 translation (name:si/ta/en, one group)
      NEW bbox   only if bit5 is 0: varint zigzag(minLon - cellOriginLon), varint zigzag(minLat - cellOriginLat),
                 varint (maxLon - minLon), varint (maxLat - minLat). Order: minLon, minLat, maxLon, maxLat.
                 If bit5 is 1 the bbox equals the bounding box of this record's own vertices.
      byte    geometry type (0 point, 1 line, 2 polygon); then the geometry                                    [unchanged]
  Geometry (unchanged): point = zigzag x, y relative to the cell origin; line = varint vertex count, first vertex
  relative to the cell origin then zigzag deltas; polygon = varint ring count (first ring outer, the others are
  holes) then each ring like a line (rings stored OPEN: the closing vertex is implied).
  Coordinates are integers in 1e-5 degrees. The cell origin is (ix * 0.1, iy * 0.1) in the same unit, that is
  (ix * 10000, iy * 10000).

IDENTITY, PIECES AND THE ORIGINAL BOUNDING BOX
  The id is the original OSM type and number. All records of one OSM object (a multipolygon's several outer
  rings, and every clipped piece of a line or polygon in every cell) carry the SAME id.
  The original bounding box is the box of the WHOLE parent feature (all its parts) after simplification and
  quantization and BEFORE clipping. A record is a clipped piece when bit0 of byte1 is set: its geometry was cut
  at the cell window. A record that is not clipped holds that part of the feature completely. A decoder can
  also compare the record's own box with the original box to see that a feature extends beyond what the
  record holds. This phase only prepares these fields; deduplication belongs to a later phase.

DETERMINISM: records inside a cell are ordered by (id type, id number, part), cells are written in sorted
key order and every JSON file is written with sorted keys, so repeated builds are byte-identical.
"""
import argparse
import json
import math
import os
import shutil
import sys
import time
import zipfile
import zlib

FORMAT_VERSION = 2
MAGIC = b'OC'
CLASSES = ['street', 'street_minor', 'institution', 'amenity_other', 'shop', 'landmark', 'area', 'building', 'place']
CLS = {c: i for i, c in enumerate(CLASSES)}
ROLES = {'place': 'locality-hint'}
GTYPE = {'Point': 0, 'LineString': 1, 'Polygon': 2}
ID_TYPE = {'n': 0, 'w': 1, 'r': 2}
QUANT = 100000          # 1e-5 degrees
CELL_DEG = 0.1
TOLERANCE_M = 2
MARGIN_M = 250          # features are stored in every cell within this distance of their bounding box
M_PER_DEG = 111320.0

FLAG_GENERIC, FLAG_TEA = 1, 2
B1_CLIPPED, B1_WEAK, B1_IDMASK, B1_BBOX_OMITTED = 1, 2, 16, 32


def to_q(lon, lat):
    return (int(round(lon * QUANT)), int(round(lat * QUANT)))


def dp_simplify(pts, tol_m):
    """Douglas-Peucker on quantized points (tuples). Endpoints are always kept."""
    if tol_m <= 0 or len(pts) <= 2:
        return pts
    lat = pts[0][1] / QUANT
    kx = M_PER_DEG * math.cos(math.radians(lat)) / QUANT
    ky = M_PER_DEG / QUANT
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a][0] * kx, pts[a][1] * ky
        bx, by = pts[b][0] * kx, pts[b][1] * ky
        dx, dy = bx - ax, by - ay
        len2 = dx * dx + dy * dy
        best, idx = -1.0, -1
        for i in range(a + 1, b):
            px, py = pts[i][0] * kx - ax, pts[i][1] * ky - ay
            if len2 == 0:
                d = math.hypot(px, py)
            else:
                t = max(0.0, min(1.0, (px * dx + py * dy) / len2))
                d = math.hypot(px - t * dx, py - t * dy)
            if d > best:
                best, idx = d, i
        if best > tol_m and idx != -1:
            keep[idx] = True
            stack.append((a, idx))
            stack.append((idx, b))
    return [p for p, k in zip(pts, keep) if k]


def parse_id(fid):
    """'w123' -> (1, 123). Raises on anything that is not an original OSM type and number."""
    if len(fid) < 2 or fid[0] not in ID_TYPE or not fid[1:].isdigit():
        raise ValueError('not an OSM id: %r' % fid)
    return ID_TYPE[fid[0]], int(fid[1:])


def load(path, tol_m):
    """Features as dicts with simplified, quantized geometry. Returns (features, dropped, vertex stats)."""
    feats = []
    dropped = []
    v_before = v_after = 0
    part_counter = {}
    with open(path, encoding='utf-8') as f:
        for line in f:
            r = json.loads(line)
            g = r['g']
            t = g['t']
            idt, idn = parse_id(r['id'])
            part = part_counter.get(r['id'], 0)
            part_counter[r['id']] = part + 1
            if t == 'Point':
                rings = [[to_q(*g['c'])]]
                v_before += 1
                v_after += 1
            elif t == 'LineString':
                pts = [to_q(*c) for c in g['c']]
                pts = [p for i, p in enumerate(pts) if i == 0 or p != pts[i - 1]]   # duplicates created by quantization
                v_before += len(pts)
                pts = dp_simplify(pts, tol_m)
                if len(pts) < 2:
                    dropped.append({'id': r['id'], 'cls': r['cls'], 'reason': 'line_degenerate_after_quantization_or_simplification'})
                    continue
                v_after += len(pts)
                rings = [pts]
            else:
                rings = []
                for ring in g['c']:
                    pts = [to_q(*c) for c in ring]
                    pts = [p for i, p in enumerate(pts) if i == 0 or p != pts[i - 1]]
                    if pts[0] == pts[-1]:
                        pts = pts[:-1]       # a ring is stored open; it is closed again on reading
                    v_before += len(pts)
                    if len(pts) > 3:
                        pts = dp_simplify(pts + [pts[0]], tol_m)[:-1]
                    if len(pts) < 3:
                        continue
                    v_after += len(pts)
                    rings.append(pts)
                if not rings:
                    dropped.append({'id': r['id'], 'cls': r['cls'], 'reason': 'polygon_degenerate_after_quantization_or_simplification'})
                    continue
            feats.append({
                'id': r['id'], 'idt': idt, 'idn': idn, 'part': part,
                'cls': CLS[r['cls']], 'sub': r['sub'],
                'flags': (FLAG_GENERIC if r['generic'] else 0) | (FLAG_TEA if r['tea'] else 0),
                'weak': r.get('strength') == 'weak', 'idmask': r.get('idmask') if r['cls'] == 'area' and r['sub'] == 'named_area' else None,
                'name': r['name'], 'wd': r.get('wikidata') or '', 'si': r.get('name_si') or '', 'ta': r.get('name_ta') or '',
                'en': r.get('name_en') or '', 'gt': GTYPE[t], 'rings': rings, 'clipped': False,
            })
    return feats, dropped, {'vertices_before': v_before, 'vertices_after': v_after}


def own_bbox(f):
    xs = [p[0] for r in f['rings'] for p in r]
    ys = [p[1] for r in f['rings'] for p in r]
    return (min(xs), min(ys), max(xs), max(ys))


def varint(n):
    assert n >= 0
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            return bytes(out)


def zigzag(n):
    return (n << 1) ^ (n >> 63) if n < 0 else n << 1


def sstr(s):
    b = s.encode('utf-8')
    return varint(len(b)) + b


def binary_record(f, subs, ox, oy, orig_bbox):
    has_names = 1 if (f['si'] or f['ta'] or f['en']) else 0
    has_wd = 1 if f['wd'] else 0
    out = bytearray([f['cls'] | (f['flags'] << 4) | (has_names << 6) | (has_wd << 7)])
    omit = own_bbox(f) == orig_bbox
    b1 = (B1_CLIPPED if f['clipped'] else 0) | (B1_WEAK if f['weak'] else 0) | (f['idt'] << 2) | (B1_IDMASK if f['idmask'] is not None else 0) | (B1_BBOX_OMITTED if omit else 0)
    out.append(b1)
    out += varint(f['idn'])
    out += varint(subs[f['sub']])
    out += sstr(f['name'])
    if has_wd:
        out += sstr(f['wd'])
    if has_names:
        out += sstr(f['si']) + sstr(f['ta']) + sstr(f['en'])
    if f['idmask'] is not None:
        out.append(f['idmask'])
    if not omit:
        x0, y0, x1, y1 = orig_bbox
        out += varint(zigzag(x0 - ox)) + varint(zigzag(y0 - oy)) + varint(x1 - x0) + varint(y1 - y0)
    out.append(f['gt'])
    if f['gt'] == 0:
        x, y = f['rings'][0][0]
        out += varint(zigzag(x - ox)) + varint(zigzag(y - oy))
        return bytes(out)
    if f['gt'] == 2:
        out += varint(len(f['rings']))
    for ring in f['rings']:
        out += varint(len(ring))
        px, py = ring[0]
        out += varint(zigzag(px - ox)) + varint(zigzag(py - oy))
        for x, y in ring[1:]:
            out += varint(zigzag(x - px)) + varint(zigzag(y - py))
            px, py = x, y
    return bytes(out)


def bbox_cells(bbox, size):
    x0, y0, x1, y1 = bbox
    lat = (y0 + y1) / 2 / QUANT
    dlat = MARGIN_M / M_PER_DEG
    dlon = MARGIN_M / (M_PER_DEG * math.cos(math.radians(lat)))
    return (range(math.floor((x0 / QUANT - dlon) / size), math.floor((x1 / QUANT + dlon) / size) + 1),
            range(math.floor((y0 / QUANT - dlat) / size), math.floor((y1 / QUANT + dlat) / size) + 1))


# ---------- clipping to a cell (plus margin) ----------
def clip_line(pts, rect):
    """Liang-Barsky clip of a polyline to rect = (x0, y0, x1, y1). Returns a list of polylines (quantized ints)."""
    x0, y0, x1, y1 = rect
    pieces, cur = [], []
    for i in range(len(pts) - 1):
        ax, ay = pts[i]
        bx, by = pts[i + 1]
        dx, dy = bx - ax, by - ay
        t0, t1 = 0.0, 1.0
        ok = True
        for pp, qq in ((-dx, ax - x0), (dx, x1 - ax), (-dy, ay - y0), (dy, y1 - ay)):
            if pp == 0:
                if qq < 0:
                    ok = False
                    break
            else:
                r = qq / pp
                if pp < 0:
                    if r > t1:
                        ok = False
                        break
                    t0 = max(t0, r)
                else:
                    if r < t0:
                        ok = False
                        break
                    t1 = min(t1, r)
        if not ok or t0 > t1:
            if len(cur) >= 2:
                pieces.append(cur)
            cur = []
            continue
        sx, sy = (round(ax + t0 * dx), round(ay + t0 * dy))
        ex, ey = (round(ax + t1 * dx), round(ay + t1 * dy))
        if not cur:
            cur = [(sx, sy)]
        elif cur[-1] != (sx, sy):
            if len(cur) >= 2:
                pieces.append(cur)
            cur = [(sx, sy)]
        if cur[-1] != (ex, ey):
            cur.append((ex, ey))
        if t1 < 1.0:
            if len(cur) >= 2:
                pieces.append(cur)
            cur = []
    if len(cur) >= 2:
        pieces.append(cur)
    return pieces


def clip_ring(ring, rect):
    """Sutherland-Hodgman clip of a polygon ring (stored open) to rect."""
    x0, y0, x1, y1 = rect

    def clip_edge(points, inside, intersect):
        out = []
        for i in range(len(points)):
            cur, prev = points[i], points[i - 1]
            if inside(cur):
                if not inside(prev):
                    out.append(intersect(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(intersect(prev, cur))
        return out

    def ix_x(xv):
        return lambda a, b: (xv, round(a[1] + (b[1] - a[1]) * (xv - a[0]) / (b[0] - a[0])))

    def ix_y(yv):
        return lambda a, b: (round(a[0] + (b[0] - a[0]) * (yv - a[1]) / (b[1] - a[1])), yv)

    pts = list(ring)
    for inside, inter in ((lambda p: p[0] >= x0, ix_x(x0)), (lambda p: p[0] <= x1, ix_x(x1)),
                          (lambda p: p[1] >= y0, ix_y(y0)), (lambda p: p[1] <= y1, ix_y(y1))):
        if not pts:
            return []
        pts = clip_edge(pts, inside, inter)
    pts = [q for i, q in enumerate(pts) if i == 0 or q != pts[i - 1]]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    return pts if len(pts) >= 3 else []


def clipped_feature(f, bbox, rect):
    """The part of feature record f inside rect (a list of records, possibly empty).

    A record entirely inside is returned unchanged (clipped = False). Anything that had to be cut is returned
    as new records with clipped = True. `bbox` is the record's own box.
    """
    if bbox[0] >= rect[0] and bbox[2] <= rect[2] and bbox[1] >= rect[1] and bbox[3] <= rect[3]:
        return [f]
    if bbox[2] < rect[0] or bbox[0] > rect[2] or bbox[3] < rect[1] or bbox[1] > rect[3]:
        return []
    if f['gt'] == 0:
        return []
    if f['gt'] == 1:
        return [dict(f, rings=[piece], clipped=True) for piece in clip_line(f['rings'][0], rect)]
    rings = []
    for k, ring in enumerate(f['rings']):
        c = clip_ring(ring, rect)
        if c:
            rings.append(c)
        elif k == 0:
            return []            # the outer ring is not in this cell, so neither are its holes
    return [dict(f, rings=rings, clipped=True)] if rings else []


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as fh:
        fh.write(data)


def dumps(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode('utf-8')


def percentile(values, p):
    if not values:
        return 0
    values = sorted(values)
    return values[min(len(values) - 1, int(len(values) * p))]


def dir_stats(root):
    raw = gz = n = 0
    per_file_raw, per_file_gz = [], []
    for base, _, files in os.walk(root):
        for name in sorted(files):
            data = open(os.path.join(base, name), 'rb').read()
            z = len(zlib.compress(data, 9))
            raw += len(data)
            gz += z
            n += 1
            per_file_raw.append(len(data))
            per_file_gz.append(z)
    zpath = root.rstrip('/\\') + '.zip'
    with zipfile.ZipFile(zpath, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for base, _, files in os.walk(root):
            for name in sorted(files):
                full = os.path.join(base, name)
                z.write(full, os.path.relpath(full, root))
    zbytes = os.path.getsize(zpath)
    os.remove(zpath)
    return {
        'files': n, 'raw_bytes': raw, 'sum_of_per_file_deflate_bytes': gz, 'zip_deflate_bytes': zbytes,
        'file_raw_p50': percentile(per_file_raw, 0.5), 'file_raw_p95': percentile(per_file_raw, 0.95), 'file_raw_max': max(per_file_raw) if per_file_raw else 0,
        'file_deflate_p50': percentile(per_file_gz, 0.5), 'file_deflate_p95': percentile(per_file_gz, 0.95), 'file_deflate_max': max(per_file_gz) if per_file_gz else 0,
    }


def reference_record(f, orig_bbox):
    """The verification reference of one record: every field the binary format carries, with absolute coordinates."""
    return {
        'id': f['id'], 'cls': f['cls'], 'sub': f['sub'], 'generic': bool(f['flags'] & FLAG_GENERIC), 'tea': bool(f['flags'] & FLAG_TEA),
        'clipped': f['clipped'], 'weak': f['weak'], 'idmask': f['idmask'], 'name': f['name'], 'wd': f['wd'], 'si': f['si'], 'ta': f['ta'],
        'en': f['en'], 'bbox': list(orig_bbox), 'gt': f['gt'], 'rings': [[list(p) for p in r] for r in f['rings']],
    }


def build(feats, subs, out_dir, verify_dir, provenance):
    size = CELL_DEG
    # the original bounding box of each parent feature: all its parts, after simplification, before clipping
    parent_bbox = {}
    for f in feats:
        b = own_bbox(f)
        old = parent_bbox.get(f['id'])
        parent_bbox[f['id']] = b if old is None else (min(old[0], b[0]), min(old[1], b[1]), max(old[2], b[2]), max(old[3], b[3]))
    cells = {}
    for i, f in enumerate(feats):
        xr, yr = bbox_cells(own_bbox(f), size)
        for ix in xr:
            for iy in yr:
                cells.setdefault((ix, iy), []).append(i)
    stored = clipped = vertices = omitted = 0
    largest = (0, None)
    index = {}
    per_id = {}                  # id -> {'cells': [...], 'pieces': n, 'clipped': n}
    for (ix, iy) in sorted(cells):
        ox, oy = round(ix * size * QUANT), round(iy * size * QUANT)
        lat = (iy + 0.5) * size
        mlat = round(MARGIN_M / M_PER_DEG * QUANT)
        mlon = round(MARGIN_M / (M_PER_DEG * math.cos(math.radians(lat))) * QUANT)
        rect = (ox - mlon, oy - mlat, round((ix + 1) * size * QUANT) + mlon, round((iy + 1) * size * QUANT) + mlat)
        members = []
        for i in cells[(ix, iy)]:
            members += clipped_feature(feats[i], own_bbox(feats[i]), rect)
        if not members:
            continue
        members.sort(key=lambda f: (f['idt'], f['idn'], f['part']))
        key = '%d_%d' % (ix, iy)
        body = MAGIC + bytes([FORMAT_VERSION]) + varint(len(members))
        for f in members:
            rec = binary_record(f, subs, ox, oy, parent_bbox[f['id']])
            omitted += 1 if (rec[1] & B1_BBOX_OMITTED) else 0
            body += rec
        write(os.path.join(out_dir, 'cells', key + '.bin'), body)
        if len(body) > largest[0]:
            largest = (len(body), key)
        index[key] = len(members)
        stored += len(members)
        vertices += sum(len(r) for f in members for r in f['rings'])
        for f in members:
            e = per_id.setdefault(f['id'], {'cells': [], 'pieces': 0, 'clipped': 0})
            if key not in e['cells']:
                e['cells'].append(key)
            e['pieces'] += 1
            e['clipped'] += 1 if f['clipped'] else 0
            clipped += 1 if f['clipped'] else 0
        if verify_dir:
            write(os.path.join(verify_dir, 'reference_cells', key + '.json'), dumps([reference_record(f, parent_bbox[f['id']]) for f in members]))
    if verify_dir:
        lines = []
        for fid in sorted(per_id, key=lambda s: (ID_TYPE[s[0]], int(s[1:]))):
            e = per_id[fid]
            lines.append(json.dumps({'id': fid, 'bbox': list(parent_bbox[fid]), 'cells': e['cells'], 'pieces': e['pieces'], 'clippedPieces': e['clipped']}, sort_keys=True))
        write(os.path.join(verify_dir, 'feature_manifest.jsonl'), ('\n'.join(lines) + '\n').encode('utf-8'))
    meta = {
        'v': FORMAT_VERSION, 'format': 'tealeaf-osm-layout-c', 'q': QUANT, 'cell': size, 'marginM': MARGIN_M, 'simplifyToleranceM': TOLERANCE_M,
        'clipped': True, 'source': 'osm', 'roles': ROLES, 'classes': CLASSES, 'subs': sorted(subs, key=subs.get),
        'bboxOrder': ['minLon', 'minLat', 'maxLon', 'maxLat'], 'bboxUnit': '1e-5 degrees, relative to the cell origin when stored',
        'idTypes': ['n', 'w', 'r'], 'idMaskBits': {'wikidata': 1, 'wikipedia': 2, 'operator': 4, 'website': 8, 'heritage': 16, 'ref': 32, 'translation': 64},
        'emptyCells': 'not listed and have no file',
        'provenance': provenance,
        'licence': 'Contains data from OpenStreetMap, © OpenStreetMap contributors, ODbL 1.0. Distribution BLOCKED pending licence review.',
        'cells': index,
    }
    write(os.path.join(out_dir, 'index.json'), dumps(meta))
    return {'stored_records': stored, 'clipped_pieces': clipped, 'unique_ids': len(per_id), 'cells': len(index), 'stored_vertices': vertices,
            'bbox_omitted_records': omitted, 'largest_cell': {'key': largest[1], 'bytes': largest[0]}}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--features', required=True)
    ap.add_argument('--out-dir', required=True)
    ap.add_argument('--verify-dir', help='also write the verification reference (reference_cells/, feature_manifest.jsonl)')
    ap.add_argument('--provenance', help='a JSON file embedded in the manifest (snapshot identity, checksum, licence)')
    ap.add_argument('--overwrite', action='store_true', help='allow replacing an out-dir created for this run')
    args = ap.parse_args()
    for d in (args.out_dir, args.verify_dir):
        if d and os.path.exists(d) and os.listdir(d):
            if not args.overwrite:
                sys.exit('refusing to write into the non-empty directory %s (use a new directory, or --overwrite for one you created for this run)' % d)
            shutil.rmtree(d)
    os.makedirs(args.out_dir, exist_ok=True)
    provenance = json.load(open(args.provenance, encoding='utf-8')) if args.provenance else None
    t0 = time.time()
    feats, dropped, vstats = load(args.features, TOLERANCE_M)
    subs = {}
    for f in sorted(feats, key=lambda f: f['sub']):
        subs.setdefault(f['sub'], len(subs))
    info = build(feats, subs, args.out_dir, args.verify_dir, provenance)
    st = dir_stats(args.out_dir)
    dropped_by_class = {}
    for d in dropped:
        dropped_by_class[d['cls']] = dropped_by_class.get(d['cls'], 0) + 1
    st.update(info)
    st.update({
        'format_version': FORMAT_VERSION, 'cell_deg': CELL_DEG, 'tolerance_m': TOLERANCE_M, 'margin_m': MARGIN_M,
        'input_records': len(feats) + len(dropped), 'records_kept_after_simplification': len(feats), 'dropped_records': len(dropped),
        'dropped_by_class': dropped_by_class, 'dropped_samples': dropped[:20],
        'duplication_factor': round(info['stored_records'] / max(1, len(feats)), 3), 'seconds': round(time.time() - t0, 1), **vstats,
    })
    with open(os.path.join(args.out_dir + '_build_stats.json'), 'w', encoding='utf-8') as fh:
        json.dump(st, fh, indent=1, sort_keys=True)
    if args.verify_dir:
        write(os.path.join(args.verify_dir, 'dropped_records.jsonl'), ('\n'.join(json.dumps(d, sort_keys=True) for d in dropped) + '\n').encode('utf-8'))
    print('layout C v%d: %d cells, %d records (%d clipped pieces), raw %d bytes, deflate(zip) %d, largest cell %s, %.1f s' % (
        FORMAT_VERSION, info['cells'], info['stored_records'], info['clipped_pieces'], st['raw_bytes'], st['zip_deflate_bytes'], info['largest_cell'], st['seconds']))


if __name__ == '__main__':
    main()
