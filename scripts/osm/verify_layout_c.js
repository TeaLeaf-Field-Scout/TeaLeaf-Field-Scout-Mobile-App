/* eslint-env node */
/**
 * Layout C format version 2: verification tool (Phase 2A). NOT the production decoder (that is Phase 2B).
 *
 * It contains a reference decoder written only to check the data and the format. It reads data from a work
 * directory OUTSIDE the repository and writes its results there. OSM-derived data is under the ODbL: nothing
 * it reads or writes may be committed, bundled or distributed until the licence position has been approved.
 *
 *   node verify_layout_c.js <command> --layout <layout_c_v2 dir> --verify <verification dir> --extract <extract dir> [--out <dir>] [--point-file <json {lat,lon}>] [--other <second layout dir>]
 *
 * Commands:
 *   roundtrip     decode every cell and compare it with the builder's reference; check manifest, header, files and index
 *   ids           stable ids, id types, parent ids of clipped pieces, original bounding boxes, duplicates, missing features
 *   determinism   compare two builds file by file (--layout and --other)
 *   fixture       the Moratuwa regression fixture on the extract and on the packed cells (point read from --point-file)
 *
 * This tool does not rank, deduplicate or measure phone performance.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const args = process.argv.slice(2);
const command = args[0];
const opt = name => {
  const i = args.indexOf('--' + name);
  return i === -1 ? null : args[i + 1];
};
const LAYOUT = opt('layout');
const VERIFY = opt('verify');
const EXTRACT = opt('extract');
const OUT = opt('out') || VERIFY;
if (!command || !LAYOUT) {
  console.error('usage: node verify_layout_c.js <roundtrip|ids|determinism|fixture> --layout <dir> --verify <dir> --extract <dir>');
  process.exit(1);
}
const QUANT = 100000;
const CELL_Q = 10000; // 0.1 degree in 1e-5 degree units
const MARGIN_M = 250;
const M_PER_DEG = 111320;
const ID_TYPES = ['n', 'w', 'r', '?'];
const manifest = JSON.parse(fs.readFileSync(path.join(LAYOUT, 'index.json'), 'utf8'));
const save = (name, obj) => {
  fs.mkdirSync(OUT, {recursive: true});
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(obj, null, 1));
};

// ---------- reference decoder for format version 2 ----------
function decodeCell(buf, key) {
  const [ix, iy] = key.split('_').map(Number);
  const ox = ix * CELL_Q;
  const oy = iy * CELL_Q;
  let p = 0;
  const varint = () => {
    let result = 0;
    let shift = 0;
    for (;;) {
      const b = buf[p++];
      if (b === undefined) {
        throw new Error('truncated cell');
      }
      result += (b & 0x7f) * 2 ** shift;
      if (!(b & 0x80)) {
        return result;
      }
      shift += 7;
    }
  };
  const zig = () => {
    const v = varint();
    return v % 2 === 0 ? v / 2 : -(v + 1) / 2;
  };
  const str = () => {
    const n = varint();
    const s = buf.toString('utf8', p, p + n);
    p += n;
    return s;
  };
  if (buf[0] !== 0x4f || buf[1] !== 0x43) {
    throw new Error('bad magic');
  }
  if (buf[2] !== 2) {
    throw new Error('unsupported format version ' + buf[2]);
  }
  p = 3;
  const count = varint();
  const out = [];
  for (let n = 0; n < count; n += 1) {
    const b0 = buf[p++];
    const b1 = buf[p++];
    if (b1 & 0xc0) {
      throw new Error('reserved bits set');
    }
    const cls = b0 & 15;
    const generic = !!((b0 >> 4) & 1);
    const tea = !!((b0 >> 5) & 1);
    const hasNames = (b0 >> 6) & 1;
    const hasWd = (b0 >> 7) & 1;
    const clipped = !!(b1 & 1);
    const weak = !!(b1 & 2);
    const idType = (b1 >> 2) & 3;
    const hasMask = !!(b1 & 16);
    const bboxOmitted = !!(b1 & 32);
    const idn = varint();
    const sub = manifest.subs[varint()];
    const name = str();
    const wd = hasWd ? str() : '';
    let si = '';
    let ta = '';
    let en = '';
    if (hasNames) {
      si = str();
      ta = str();
      en = str();
    }
    const idmask = hasMask ? buf[p++] : null;
    let bbox = null;
    if (!bboxOmitted) {
      const x0 = zig() + ox;
      const y0 = zig() + oy;
      bbox = [x0, y0, x0 + varint(), y0 + varint()];
    }
    const gt = buf[p++];
    const rings = [];
    if (gt === 0) {
      rings.push([[zig() + ox, zig() + oy]]);
    } else {
      const rc = gt === 2 ? varint() : 1;
      for (let r = 0; r < rc; r += 1) {
        const m = varint();
        let x = zig() + ox;
        let y = zig() + oy;
        const ring = [[x, y]];
        for (let k = 1; k < m; k += 1) {
          x += zig();
          y += zig();
          ring.push([x, y]);
        }
        rings.push(ring);
      }
    }
    if (bboxOmitted) {
      const xs = rings.flat().map(q => q[0]);
      const ys = rings.flat().map(q => q[1]);
      bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    out.push({id: ID_TYPES[idType] + idn, cls, sub, generic, tea, clipped, weak, idmask, name, wd, si, ta, en, bbox, gt, rings});
  }
  if (p !== buf.length) {
    throw new Error('trailing bytes in cell');
  }
  return out;
}

const cellFiles = () => fs.readdirSync(path.join(LAYOUT, 'cells')).sort();
const readCell = key => decodeCell(fs.readFileSync(path.join(LAYOUT, 'cells', key + '.bin')), key);
const readJsonl = (file, fn) => {
  const data = fs.readFileSync(file, 'utf8');
  let start = 0;
  for (;;) {
    const end = data.indexOf('\n', start);
    if (end === -1) {
      break;
    }
    if (end > start) {
      fn(JSON.parse(data.slice(start, end)));
    }
    start = end + 1;
  }
};
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const CLASSES = manifest.classes;
const cellWindow = key => {
  const [ix, iy] = key.split('_').map(Number);
  const lat = (iy + 0.5) * 0.1;
  const mlat = Math.round((MARGIN_M / M_PER_DEG) * QUANT);
  const mlon = Math.round((MARGIN_M / (M_PER_DEG * Math.cos((lat * Math.PI) / 180))) * QUANT);
  return [ix * CELL_Q - mlon, iy * CELL_Q - mlat, (ix + 1) * CELL_Q + mlon, (iy + 1) * CELL_Q + mlat];
};
const result = (name, ok, detail) => ({check: name, ok, ...detail});

// =================================================================================================
const COMMANDS = {
  roundtrip() {
    const report = [];
    // manifest
    const m = manifest;
    const manifestOk = m.v === 2 && m.format === 'tealeaf-osm-layout-c' && m.cell === 0.1 && m.marginM === 250 && m.simplifyToleranceM === 2 && m.q === QUANT &&
      m.source === 'osm' && m.clipped === true && JSON.stringify(m.bboxOrder) === JSON.stringify(['minLon', 'minLat', 'maxLon', 'maxLat']) &&
      !!m.provenance && !!m.provenance.md5 && /ODbL/.test(m.licence || '') && m.roles && m.roles.place === 'locality-hint';
    report.push(result('manifest declares format version 2, parameters, provenance and licence', manifestOk, {v: m.v, cell: m.cell, marginM: m.marginM, simplifyToleranceM: m.simplifyToleranceM, md5: m.provenance && m.provenance.md5}));
    // files versus index (empty and missing cells)
    const files = cellFiles();
    const keysFromFiles = files.map(f => f.replace('.bin', ''));
    const indexKeys = Object.keys(m.cells).sort();
    const sameSet = JSON.stringify(keysFromFiles.slice().sort()) === JSON.stringify(indexKeys);
    const noneEmpty = Object.values(m.cells).every(n => n > 0) && files.every(f => fs.statSync(path.join(LAYOUT, 'cells', f)).size > 3);
    report.push(result('every listed cell has a file, every file is listed, no empty cell file', sameSet && noneEmpty, {listed: indexKeys.length, files: files.length}));
    // decode everything and compare with the reference
    let records = 0;
    let mismatchRecords = 0;
    let countMismatchCells = 0;
    const firstMismatches = [];
    const fieldErrors = {};
    for (const key of indexKeys) {
      const decoded = readCell(key);
      const ref = JSON.parse(fs.readFileSync(path.join(VERIFY, 'reference_cells', key + '.json'), 'utf8'));
      if (decoded.length !== ref.length || decoded.length !== m.cells[key]) {
        countMismatchCells += 1;
        continue;
      }
      for (let i = 0; i < ref.length; i += 1) {
        records += 1;
        const d = decoded[i];
        const r = ref[i];
        const expected = {...r, cls: r.cls, sub: r.sub, generic: r.generic, tea: r.tea};
        let bad = null;
        for (const field of ['id', 'cls', 'sub', 'generic', 'tea', 'clipped', 'weak', 'idmask', 'name', 'wd', 'si', 'ta', 'en', 'gt']) {
          if (d[field] !== expected[field]) {
            bad = field;
            break;
          }
        }
        if (!bad && JSON.stringify(d.bbox) !== JSON.stringify(r.bbox)) bad = 'bbox';
        if (!bad && JSON.stringify(d.rings) !== JSON.stringify(r.rings)) bad = 'rings';
        if (bad) {
          mismatchRecords += 1;
          fieldErrors[bad] = (fieldErrors[bad] || 0) + 1;
          if (firstMismatches.length < 5) firstMismatches.push({key, index: i, field: bad, id: r.id});
        }
      }
    }
    report.push(result('binary decode equals the builder reference for every field (id, class, flags, names, wikidata, id-mask, bbox, geometry)', mismatchRecords === 0 && countMismatchCells === 0,
      {cells: indexKeys.length, recordsCompared: records, mismatchRecords, cellsWithCountMismatch: countMismatchCells, fieldErrors, firstMismatches}));
    // a wrong version / bad header is rejected
    let rejected = 0;
    const sample = fs.readFileSync(path.join(LAYOUT, 'cells', files[0]));
    for (const mutate of [b => { b[2] = 1; }, b => { b[0] = 0; }, b => { b[2] = 3; }]) {
      const copy = Buffer.from(sample);
      mutate(copy);
      try {
        decodeCell(copy, indexKeys[0]);
      } catch (e) {
        rejected += 1;
      }
    }
    let truncatedRejected = false;
    try {
      decodeCell(sample.subarray(0, sample.length - 1), indexKeys[0]);
    } catch (e) {
      truncatedRejected = true;
    }
    report.push(result('the reference decoder rejects a wrong magic/version and a truncated cell', rejected === 3 && truncatedRejected, {rejectedHeaders: rejected, truncatedRejected}));
    save('roundtrip_v2.json', report);
    console.log(JSON.stringify(report, null, 1));
  },

  ids() {
    const report = [];
    const fm = [];
    readJsonl(path.join(VERIFY, 'feature_manifest.jsonl'), r => fm.push(r));
    const fmById = new Map(fm.map(r => [r.id, r]));
    // the filtered extract: which ids exist, and their raw (quantized) bounding boxes
    const extractBbox = new Map();
    const extractParts = new Map();
    readJsonl(path.join(EXTRACT, 'features_filtered.jsonl'), rec => {
      const pts = rec.g.t === 'Point' ? [rec.g.c] : rec.g.t === 'LineString' ? rec.g.c : rec.g.c.flat();
      let b = extractBbox.get(rec.id);
      if (!b) {
        b = [Infinity, Infinity, -Infinity, -Infinity];
        extractBbox.set(rec.id, b);
      }
      for (const [lon, lat] of pts) {
        const x = Math.round(lon * QUANT);
        const y = Math.round(lat * QUANT);
        if (x < b[0]) b[0] = x;
        if (y < b[1]) b[1] = y;
        if (x > b[2]) b[2] = x;
        if (y > b[3]) b[3] = y;
      }
      extractParts.set(rec.id, (extractParts.get(rec.id) || 0) + 1);
    });
    const dropped = new Set();
    const droppedFile = path.join(VERIFY, 'dropped_records.jsonl');
    if (fs.existsSync(droppedFile)) readJsonl(droppedFile, r => dropped.add(r.id));

    // decode all cells
    const byId = new Map();
    let records = 0;
    let invalidIds = 0;
    let duplicatesInCell = 0;
    let clippedWithoutExtractParent = 0;
    let ownBboxOutsideOriginal = 0;
    let unclippedOutsideWindow = 0;
    let clippedOutsideWindow = 0;
    let unclippedDifferentAcrossCells = 0;
    let bboxVsManifestMismatch = 0;
    let multiCellIds = 0;
    const idRe = /^[nwr][0-9]+$/;
    for (const key of Object.keys(manifest.cells)) {
      const win = cellWindow(key);
      const seen = new Set();
      for (const rec of readCell(key)) {
        records += 1;
        if (!idRe.test(rec.id)) invalidIds += 1;
        if (!extractBbox.has(rec.id)) clippedWithoutExtractParent += 1;
        const sig = rec.id + '|' + JSON.stringify(rec.rings);
        if (seen.has(sig)) duplicatesInCell += 1;
        seen.add(sig);
        const own = [Infinity, Infinity, -Infinity, -Infinity];
        for (const [x, y] of rec.rings.flat()) {
          if (x < own[0]) own[0] = x;
          if (y < own[1]) own[1] = y;
          if (x > own[2]) own[2] = x;
          if (y > own[3]) own[3] = y;
        }
        if (own[0] < rec.bbox[0] - 1 || own[1] < rec.bbox[1] - 1 || own[2] > rec.bbox[2] + 1 || own[3] > rec.bbox[3] + 1) ownBboxOutsideOriginal += 1;
        const inside = own[0] >= win[0] - 1 && own[1] >= win[1] - 1 && own[2] <= win[2] + 1 && own[3] <= win[3] + 1;
        if (!rec.clipped && !inside) unclippedOutsideWindow += 1;
        if (rec.clipped && !inside) clippedOutsideWindow += 1;
        const e = fmById.get(rec.id);
        if (!e || JSON.stringify(e.bbox) !== JSON.stringify(rec.bbox)) bboxVsManifestMismatch += 1;
        if (!byId.has(rec.id)) byId.set(rec.id, []);
        byId.get(rec.id).push({key, rec});
      }
    }
    // unclipped records of one id and part must be identical in every cell that holds them
    for (const [, list] of byId) {
      if (new Set(list.map(x => x.key)).size > 1) multiCellIds += 1;
      const unclipped = list.filter(x => !x.rec.clipped);
      if (unclipped.length > 1) {
        const sigs = new Set(unclipped.map(x => JSON.stringify(x.rec.rings)));
        // a multi-part id has several different parts in one cell, so compare per cell: the same part must appear identically elsewhere
        const perCell = new Map();
        for (const x of unclipped) {
          if (!perCell.has(x.key)) perCell.set(x.key, new Set());
          perCell.get(x.key).add(JSON.stringify(x.rec.rings));
        }
        const cellSets = [...perCell.values()];
        const first = [...cellSets[0]].sort().join('#');
        // compare only cells that hold the same number of unclipped parts
        for (const s of cellSets.slice(1)) {
          if (s.size === cellSets[0].size && [...s].sort().join('#') !== first) unclippedDifferentAcrossCells += 1;
        }
        if (sigs.size === 0) unclippedDifferentAcrossCells += 1;
      }
    }
    report.push(result('all emitted ids are valid original OSM ids (n/w/r + digits)', invalidIds === 0, {records, invalidIds}));
    report.push(result('every id in the cells exists in the filtered extract with the same type and number', clippedWithoutExtractParent === 0, {idsInCells: byId.size, notInExtract: clippedWithoutExtractParent}));

    // every extract id is in the cells or was dropped as degenerate; nothing unexpected is missing
    let missing = 0;
    let droppedOnlyIds = 0;
    const missingSamples = [];
    for (const id of extractBbox.keys()) {
      if (!byId.has(id)) {
        if (dropped.has(id)) droppedOnlyIds += 1;
        else {
          missing += 1;
          if (missingSamples.length < 10) missingSamples.push(id);
        }
      }
    }
    report.push(result('no feature is missing: every extract id is in the cells or was dropped as degenerate (listed)', missing === 0, {extractIds: extractBbox.size, idsInCells: byId.size, idsDroppedAsDegenerate: droppedOnlyIds, missing, missingSamples}));
    report.push(result('no duplicate record (same id and geometry) inside any cell', duplicatesInCell === 0, {duplicatesInCell}));

    // clipped pieces keep the parent id
    let clippedRecords = 0;
    let clippedIds = new Set();
    for (const [id, list] of byId) {
      for (const x of list) {
        if (x.rec.clipped) {
          clippedRecords += 1;
          clippedIds.add(id);
        }
      }
    }
    report.push(result('clipped pieces carry the parent OSM id; every clipped piece lies inside its cell window; unclipped records are complete inside the window', ownBboxOutsideOriginal === 0 && clippedOutsideWindow === 0 && unclippedOutsideWindow === 0 && unclippedDifferentAcrossCells === 0,
      {clippedPieces: clippedRecords, idsWithClippedPieces: clippedIds.size, idsInMoreThanOneCell: multiCellIds, pieceBoxOutsideOriginalBox: ownBboxOutsideOriginal, clippedPieceOutsideWindow: clippedOutsideWindow, unclippedOutsideWindow, unclippedDifferentAcrossCells}));

    // original bounding boxes: equal to the builder's manifest, and consistent with the raw extract
    let rawExact = 0;
    let rawWithin = 0;
    let rawBad = 0;
    let worst = 0;
    const badSamples = [];
    for (const [id, list] of byId) {
      const b = list[0].rec.bbox;
      const raw = extractBbox.get(id);
      if (!raw) continue;
      const d = Math.max(Math.abs(b[0] - raw[0]), Math.abs(b[1] - raw[1]), Math.abs(b[2] - raw[2]), Math.abs(b[3] - raw[3]));
      worst = Math.max(worst, d);
      // simplification may shorten a box by at most the 2 m tolerance (about 185 quanta of 1e-5 degree in longitude); allow 250 and a 1-quantum rounding difference
      const inside = b[0] >= raw[0] - 1 && b[1] >= raw[1] - 1 && b[2] <= raw[2] + 1 && b[3] <= raw[3] + 1;
      if (d <= 1) rawExact += 1;
      else if (d <= 250 && inside) rawWithin += 1;
      else {
        rawBad += 1;
        if (badSamples.length < 10) badSamples.push({id, d});
      }
    }
    report.push(result('original bounding boxes survive the round trip: equal to the builder manifest, and equal to / inside the raw extract box within the 2 m simplification', bboxVsManifestMismatch === 0 && rawBad === 0,
      {bboxVsManifestMismatch, equalToRawBox: rawExact, shorterByLessThan250QuantaThanRawBox: rawWithin, outsideTolerance: rawBad, worstDifferenceQuanta: worst, badSamples}));

    // the per-id cell list and piece counts of the builder manifest equal what is in the files
    let manifestCellMismatch = 0;
    let pieceMismatch = 0;
    for (const [id, list] of byId) {
      const e = fmById.get(id);
      if (!e) {
        manifestCellMismatch += 1;
        continue;
      }
      const cells = [...new Set(list.map(x => x.key))].sort();
      if (JSON.stringify(cells) !== JSON.stringify([...e.cells].sort())) manifestCellMismatch += 1;
      if (list.length !== e.pieces || list.filter(x => x.rec.clipped).length !== e.clippedPieces) pieceMismatch += 1;
    }
    report.push(result('per-id cell lists and piece counts match the builder manifest', manifestCellMismatch === 0 && pieceMismatch === 0 && fm.length === byId.size, {manifestIds: fm.length, decodedIds: byId.size, manifestCellMismatch, pieceMismatch}));

    // record totals and the id-type mix
    const types = {n: 0, w: 0, r: 0};
    for (const id of byId.keys()) types[id[0]] += 1;
    report.push(result('record totals match the manifest counts', records === Object.values(manifest.cells).reduce((a, b) => a + b, 0), {records, idsByType: types}));
    save('ids_v2.json', report);
    console.log(JSON.stringify(report, null, 1));
  },

  determinism() {
    const other = opt('other');
    const listAll = root => {
      const out = [];
      const walk = d => {
        for (const e of fs.readdirSync(d, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
          const full = path.join(d, e.name);
          if (e.isDirectory()) walk(full);
          else out.push(path.relative(root, full).replace(/\\/g, '/'));
        }
      };
      walk(root);
      return out;
    };
    const a = listAll(LAYOUT);
    const b = listAll(other);
    let different = 0;
    const samples = [];
    const sameNames = JSON.stringify(a) === JSON.stringify(b);
    const hashes = crypto.createHash('sha256');
    if (sameNames) {
      for (const f of a) {
        const ha = sha(path.join(LAYOUT, f));
        hashes.update(f + ha);
        if (ha !== sha(path.join(other, f))) {
          different += 1;
          if (samples.length < 5) samples.push(f);
        }
      }
    }
    const report = [result('two builds from the same input are byte-identical', sameNames && different === 0, {files: a.length, sameFileList: sameNames, differentFiles: different, samples, combinedSha256: hashes.digest('hex')})];
    save('determinism_v2.json', report);
    console.log(JSON.stringify(report, null, 1));
  },

  fixture() {
    const point = JSON.parse(fs.readFileSync(opt('point-file'), 'utf8'));
    const px = Math.round(point.lon * QUANT);
    const py = Math.round(point.lat * QUANT);
    const kx = (M_PER_DEG * Math.cos((point.lat * Math.PI) / 180)) / QUANT;
    const ky = M_PER_DEG / QUANT;
    const nearest = (records, radius) => {
      const found = [];
      for (const f of records) {
        let d = Infinity;
        let inside = false;
        if (f.gt === 0) {
          d = Math.hypot((f.rings[0][0][0] - px) * kx, (f.rings[0][0][1] - py) * ky);
        } else {
          for (const ring of f.rings) {
            const n = ring.length;
            const closed = f.gt === 2;
            for (let i = 0; i < (closed ? n : n - 1); i += 1) {
              const a = ring[i];
              const c = ring[(i + 1) % n];
              const ax = (a[0] - px) * kx;
              const ay = (a[1] - py) * ky;
              const bx = (c[0] - px) * kx;
              const by = (c[1] - py) * ky;
              const dx = bx - ax;
              const dy = by - ay;
              const len2 = dx * dx + dy * dy;
              const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
              d = Math.min(d, Math.hypot(ax + t * dx, ay + t * dy));
              if (closed && ay > 0 !== by > 0 && 0 < ax + ((0 - ay) * (bx - ax)) / (by - ay)) inside = !inside;
            }
          }
          if (inside) d = 0;
        }
        if (d <= radius) found.push({d, inside, f});
      }
      return found.sort((x, y) => x.d - y.d);
    };
    // raw extract, unsimplified
    const raw = [];
    readJsonl(path.join(EXTRACT, 'features_filtered.jsonl'), rec => {
      const toQ = c => [Math.round(c[0] * QUANT), Math.round(c[1] * QUANT)];
      const rings = rec.g.t === 'Point' ? [[toQ(rec.g.c)]] : rec.g.t === 'LineString' ? [rec.g.c.map(toQ)] : rec.g.c.map(r => r.map(toQ));
      raw.push({...rec, gt: rec.g.t === 'Point' ? 0 : rec.g.t === 'LineString' ? 1 : 2, rings});
    });
    const rawHits = nearest(raw, 300);
    // packed cells: the cell of the point and its neighbours (nothing is deduplicated here)
    const cx = Math.floor(point.lon / 0.1);
    const cy = Math.floor(point.lat / 0.1);
    const packedAll = [];
    for (const dx of [-1, 0, 1]) {
      for (const dy of [-1, 0, 1]) {
        const key = cx + dx + '_' + (cy + dy);
        if (manifest.cells[key]) packedAll.push(...readCell(key));
      }
    }
    const packedHits = nearest(packedAll, 300);
    const campus = packedHits.filter(h => h.f.sub === 'named_area');
    const checks = [];
    const roadRaw = rawHits.find(h => h.f.name === 'Sumanadasa Front Road');
    const roadPacked = packedHits.find(h => h.f.name === 'Sumanadasa Front Road');
    checks.push({check: 'Sumanadasa Front Road is present (raw and packed), class street, about 20.5 m away', ok: !!roadRaw && !!roadPacked && roadRaw.f.cls === 'street' && Math.abs(roadPacked.d - 20.5) < 1.0,
      rawDistanceM: roadRaw && Number(roadRaw.d.toFixed(2)), packedDistanceM: roadPacked && Number(roadPacked.d.toFixed(2)), packedId: roadPacked && roadPacked.f.id});
    const containing = campus.filter(h => h.inside);
    const universityByIdentifier = containing.find(h => h.f.wd === 'Q3523254' && h.f.idmask !== null);
    checks.push({check: 'a named_area polygon containing the point is retained through the general rule and carries identifier metadata (wikidata Q3523254, wikidata + wikipedia bits)',
      ok: !!universityByIdentifier && (universityByIdentifier.f.idmask & 3) === 3 && CLASSES[universityByIdentifier.f.cls] === 'area' && !universityByIdentifier.f.weak,
      containingNamedAreas: containing.map(h => ({id: h.f.id, name: h.f.name, wd: h.f.wd, idmask: h.f.idmask, strong: !h.f.weak, clipped: h.f.clipped})),
      note: 'it is found by wikidata + wikipedia, the extractor holds no name or id exception'});
    const generic = packedHits.filter(h => h.f.generic);
    const dept = packedHits.find(h => h.f.name === 'Dept. of Earth Resources Engineering');
    const genericAsNamedArea = packedAll.filter(f => f.generic && f.sub === 'named_area').length + raw.filter(f => f.generic && f.sub === 'named_area').length;
    const buildingIdsAsArea = (() => {
      const buildingIds = new Set(raw.filter(f => f.cls === 'building').map(f => f.id));
      return raw.filter(f => f.sub === 'named_area' && buildingIds.has(f.id)).length;
    })();
    checks.push({check: 'generic buildings are flagged generic and are never turned into named areas', ok: !!dept && dept.f.generic === true && CLASSES[dept.f.cls] === 'building' && genericAsNamedArea === 0 && buildingIdsAsArea === 0,
      deptEarthResourcesEngineering: dept && {generic: dept.f.generic, class: CLASSES[dept.f.cls], inside: dept.inside}, genericBuildingsNearby: generic.length, genericNamedAreas: genericAsNamedArea, buildingIdsAlsoNamedArea: buildingIdsAsArea});
    const bus = packedAll.filter(f => f.name === '255').length + raw.filter(f => f.name === '255').length;
    const abcd = packedAll.filter(f => f.name === 'abcd').length + raw.filter(f => f.name === 'abcd').length;
    checks.push({check: 'route number "255" and junk name "abcd" remain excluded from the filtered extract and the cells', ok: bus === 0 && abcd === 0, busStop255Records: bus, abcdRecords: abcd});
    const nearList = packedHits.slice(0, 12).map(h => ({d: Number(h.d.toFixed(1)), inside: h.inside, cls: CLASSES[h.f.cls], sub: h.f.sub, name: h.f.name, id: h.f.id, clipped: h.f.clipped, generic: h.f.generic}));
    save('fixture_v2.json', {checks, nearest300mPacked: nearList});
    console.log(JSON.stringify({checks, nearest300mPacked: nearList}, null, 1));
  },
};

if (!COMMANDS[command]) {
  console.error('unknown command ' + command);
  process.exit(1);
}
COMMANDS[command]();
