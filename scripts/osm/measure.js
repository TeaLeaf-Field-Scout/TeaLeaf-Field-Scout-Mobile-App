/* eslint-env node */
/**
 * OSM Phase 1, step 3: measure and verify the layouts built by build_layouts.py.
 *
 * A DEVELOPER TOOL for a data-size study. It reads data from a work directory OUTSIDE the
 * repository and writes its results there. OSM-derived data is under the ODbL: nothing it reads or
 * writes may be committed, bundled or distributed until the licence position has been approved.
 *
 *   node --expose-gc measure.js <command> --work <osm-phase1 dir> [--point-file <json {lat,lon}>] [--gazetteer <lkGazetteer.json>]
 *
 * Commands:
 *   verify   decode every layout again and check that it round-trips (JSON cells = binary cells)
 *   bench    parse/decode time, heap use and lookup latency (V8; Hermes cannot be run on the desktop)
 *   hermes   compile the layouts as JS modules with hermesc and report the bytecode size
 *   fixture  the recorded-point regression fixture (distances, containment) on raw and packed data
 *   density  named-feature density around Hatton, Nuwara Eliya and Deniyaya versus the fixture area
 *   places   OSM place nodes versus the GeoNames gazetteer
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const cp = require('child_process');

const args = process.argv.slice(2);
const command = args[0];
const opt = name => {
  const i = args.indexOf('--' + name);
  return i === -1 ? null : args[i + 1];
};
const WORK = opt('work');
if (!command || !WORK) {
  console.error('usage: node --expose-gc measure.js <verify|bench|hermes|fixture|density|places> --work <dir>');
  process.exit(1);
}
const L = name => path.join(WORK, 'layouts', name);
const OUT = path.join(WORK, 'measure');
fs.mkdirSync(OUT, {recursive: true});
const save = (name, obj) => fs.writeFileSync(path.join(OUT, name), JSON.stringify(obj, null, 1));

const QUANT = 100000;
const M_PER_DEG = 111320;
const CLASSES = ['street', 'street_minor', 'institution', 'amenity_other', 'shop', 'landmark', 'area', 'building', 'place'];

// ---------- decoders ----------
function jsonRecord(rec, ox, oy) {
  const [cls, sub, flags, name, wd, si, ta, en, gt] = rec;
  let i = 9;
  const rings = [];
  if (gt === 0) {
    rings.push([[rec[i] + ox, rec[i + 1] + oy]]);
  } else {
    const count = gt === 2 ? rec[i++] : 1;
    for (let r = 0; r < count; r += 1) {
      const n = rec[i++];
      let x = rec[i++] + ox;
      let y = rec[i++] + oy;
      const ring = [[x, y]];
      for (let k = 1; k < n; k += 1) {
        x += rec[i++];
        y += rec[i++];
        ring.push([x, y]);
      }
      rings.push(ring);
    }
  }
  return {cls, sub, flags, name, wd, si, ta, en, gt, rings};
}

function binaryCell(buf, ox, oy) {
  let p = 0;
  const varint = () => {
    let result = 0;
    let shift = 0;
    for (;;) {
      const b = buf[p++];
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
  const count = varint();
  const out = [];
  for (let f = 0; f < count; f += 1) {
    const b0 = buf[p++];
    const cls = b0 & 15;
    const flags = (b0 >> 4) & 3;
    const hasNames = (b0 >> 6) & 1;
    const hasWd = (b0 >> 7) & 1;
    const sub = varint();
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
    const gt = buf[p++];
    const rings = [];
    if (gt === 0) {
      rings.push([[zig() + ox, zig() + oy]]);
    } else {
      const rc = gt === 2 ? varint() : 1;
      for (let r = 0; r < rc; r += 1) {
        const n = varint();
        let x = zig() + ox;
        let y = zig() + oy;
        const ring = [[x, y]];
        for (let k = 1; k < n; k += 1) {
          x += zig();
          y += zig();
          ring.push([x, y]);
        }
        rings.push(ring);
      }
    }
    out.push({cls, sub, flags, name, wd, si, ta, en, gt, rings});
  }
  if (p !== buf.length) {
    throw new Error('binary cell has trailing bytes');
  }
  return out;
}

const cellOrigin = (key, size) => {
  const [ix, iy] = key.split('_').map(Number);
  return [Math.round(ix * size * QUANT), Math.round(iy * size * QUANT)];
};
const readIndex = dir => JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
const readCellJson = (dir, key, size) => {
  const [ox, oy] = cellOrigin(key, size);
  return JSON.parse(fs.readFileSync(path.join(dir, 'cells', key + '.json'), 'utf8')).map(r => jsonRecord(r, ox, oy));
};
const readCellBin = (dir, key, size) => {
  const [ox, oy] = cellOrigin(key, size);
  return binaryCell(fs.readFileSync(path.join(dir, 'cells', key + '.bin')), ox, oy);
};
const sameFeature = (a, b) =>
  a.cls === b.cls && a.sub === b.sub && a.flags === b.flags && a.name === b.name && a.wd === b.wd && a.si === b.si && a.ta === b.ta &&
  a.en === b.en && a.gt === b.gt && JSON.stringify(a.rings) === JSON.stringify(b.rings);

// ---------- geometry (planar metres around the query point) ----------
function nearestInfo(features, lon, lat, radiusM) {
  const kx = M_PER_DEG * Math.cos((lat * Math.PI) / 180) / QUANT;
  const ky = M_PER_DEG / QUANT;
  const px = lon * QUANT;
  const py = lat * QUANT;
  const found = [];
  for (const f of features) {
    let minx = Infinity;
    let maxx = -Infinity;
    let miny = Infinity;
    let maxy = -Infinity;
    for (const ring of f.rings) {
      for (const q of ring) {
        if (q[0] < minx) minx = q[0];
        if (q[0] > maxx) maxx = q[0];
        if (q[1] < miny) miny = q[1];
        if (q[1] > maxy) maxy = q[1];
      }
    }
    if ((minx - px) * kx > radiusM || (px - maxx) * kx > radiusM || (miny - py) * ky > radiusM || (py - maxy) * ky > radiusM) {
      continue;
    }
    let d = Infinity;
    let inside = false;
    if (f.gt === 0) {
      d = Math.hypot((f.rings[0][0][0] - px) * kx, (f.rings[0][0][1] - py) * ky);
    } else {
      for (const ring of f.rings) {
        const n = ring.length;
        const closed = f.gt === 2;
        const segs = closed ? n : n - 1;
        for (let i = 0; i < segs; i += 1) {
          const a = ring[i];
          const b = ring[(i + 1) % n];
          const ax = (a[0] - px) * kx;
          const ay = (a[1] - py) * ky;
          const bx = (b[0] - px) * kx;
          const by = (b[1] - py) * ky;
          const dx = bx - ax;
          const dy = by - ay;
          const len2 = dx * dx + dy * dy;
          let t = len2 === 0 ? 0 : -(ax * dx + ay * dy) / len2;
          t = Math.max(0, Math.min(1, t));
          d = Math.min(d, Math.hypot(ax + t * dx, ay + t * dy));
          if (closed && ay > 0 !== by > 0 && 0 < ax + ((0 - ay) * (bx - ax)) / (by - ay)) {
            inside = !inside;
          }
        }
      }
      if (inside) {
        d = 0;
      }
    }
    if (d <= radiusM) {
      found.push({d, inside, f});
    }
  }
  found.sort((a, b) => a.d - b.d);
  return found;
}

// ---------- deterministic sample points ----------
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function readJsonl(file, fn) {
  const data = fs.readFileSync(file, 'utf8');
  let start = 0;
  for (;;) {
    const end = data.indexOf('\n', start);
    if (end === -1) {
      break;
    }
    fn(JSON.parse(data.slice(start, end)));
    start = end + 1;
  }
}
const filteredFile = path.join(WORK, 'extract', 'features_filtered.jsonl');

function samplePoints(n, seed) {
  const pts = [];
  const r = rng(seed);
  readJsonl(filteredFile, rec => {
    if (r() < (n * 3) / 101644) {
      const c = rec.g.t === 'Point' ? rec.g.c : rec.g.t === 'LineString' ? rec.g.c[0] : rec.g.c[0][0];
      pts.push([c[0] + (r() - 0.5) * 0.002, c[1] + (r() - 0.5) * 0.002]);
    }
  });
  return pts.slice(0, n);
}

const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0;
};
const ms = t => Number(t.toFixed(3));

// =================================================================================================
const COMMANDS = {
  verify() {
    const report = [];
    // 1. JSON cells and binary cells carry exactly the same features.
    for (const [b, c, size] of [['B_tol2m_cell0.1', 'C_tol2m_cell0.1', 0.1], ['B_tol0m_cell0.1', 'C_tol0m_cell0.1', 0.1], ['B_tol5m_cell0.1', 'C_tol5m_cell0.1', 0.1], ['B_tol2m_cell0.05', 'C_tol2m_cell0.05', 0.05]]) {
      const idxB = readIndex(L(b));
      const idxC = readIndex(L(c));
      let cells = 0;
      let features = 0;
      let mismatches = 0;
      for (const key of Object.keys(idxB.cells)) {
        const fb = readCellJson(L(b), key, size);
        const fc = readCellBin(L(c), key, size);
        cells += 1;
        features += fb.length;
        if (fb.length !== idxB.cells[key] || fc.length !== idxC.cells[key] || fb.length !== fc.length) {
          mismatches += 1;
          continue;
        }
        for (let i = 0; i < fb.length; i += 1) {
          if (!sameFeature(fb[i], fc[i])) {
            mismatches += 1;
            break;
          }
        }
      }
      report.push({check: 'JSON cells equal binary cells', json: b, binary: c, cells, features, cellsWithMismatch: mismatches, ok: mismatches === 0 && Object.keys(idxB.cells).length === Object.keys(idxC.cells).length});
    }
    // 2. Layout A holds the same number of features as the filtered extract produced (after simplification).
    for (const tol of [0, 2, 5]) {
      const doc = JSON.parse(fs.readFileSync(path.join(L('A_tol' + tol + 'm'), 'features.json'), 'utf8'));
      let vertices = 0;
      for (const r of doc.f) {
        vertices += jsonRecord(r, 0, 0).rings.reduce((s, ring) => s + ring.length, 0);
      }
      report.push({check: 'layout A decodes', layout: 'A_tol' + tol + 'm', features: doc.f.length, vertices});
    }
    // 3. Features lost to quantization/simplification (degenerate lines and rings) against the filtered extract.
    let extractCount = 0;
    readJsonl(filteredFile, () => {
      extractCount += 1;
    });
    for (const tol of [0, 2, 5]) {
      const n = JSON.parse(fs.readFileSync(path.join(L('A_tol' + tol + 'm'), 'features.json'), 'utf8')).f.length;
      report.push({check: 'features kept vs filtered extract', layout: 'A_tol' + tol + 'm', extract: extractCount, kept: n, droppedAsDegenerate: extractCount - n});
    }
    save('verify.json', report);
    console.log(JSON.stringify(report, null, 1));
  },

  bench() {
    const gc = global.gc;
    if (!gc) {
      throw new Error('run with node --expose-gc');
    }
    const heap = () => {
      gc();
      gc();
      return process.memoryUsage().heapUsed;
    };
    const pts = samplePoints(300, 7);
    const results = {};
    const tolerances = [0, 2, 5];
    for (const tol of tolerances) {
      const file = path.join(L('A_tol' + tol + 'm'), 'features.json');
      const h0 = heap();
      const t0 = process.hrtime.bigint();
      const text = fs.readFileSync(file, 'utf8');
      const t1 = process.hrtime.bigint();
      const doc = JSON.parse(text);
      const t2 = process.hrtime.bigint();
      const feats = doc.f.map(r => jsonRecord(r, 0, 0));
      const t3 = process.hrtime.bigint();
      const h1 = heap();
      const lookups = [];
      for (const [lon, lat] of pts.slice(0, 100)) {
        const s = process.hrtime.bigint();
        nearestInfo(feats, lon, lat, 250);
        lookups.push(Number(process.hrtime.bigint() - s) / 1e6);
      }
      results['A_tol' + tol + 'm'] = {
        readMs: ms(Number(t1 - t0) / 1e6), jsonParseMs: ms(Number(t2 - t1) / 1e6), decodeAllMs: ms(Number(t3 - t2) / 1e6),
        heapMB: Number(((h1 - h0) / 1048576).toFixed(1)), lookupMs: {p50: ms(pct(lookups, 0.5)), p95: ms(pct(lookups, 0.95)), max: ms(Math.max(...lookups)), note: 'full scan of all features with a bbox prefilter'},
      };
    }
    for (const [name, size, binary] of [['B_tol2m_cell0.1', 0.1, false], ['C_tol2m_cell0.1', 0.1, true], ['B_tol5m_cell0.1', 0.1, false], ['C_tol5m_cell0.1', 0.1, true], ['B_tol0m_cell0.1', 0.1, false], ['C_tol0m_cell0.1', 0.1, true], ['B_tol2m_cell0.05', 0.05, false], ['C_tol2m_cell0.05', 0.05, true]]) {
      const dir = L(name);
      const cold = [];
      const warm = [];
      const readMs = [];
      const decodeMs = [];
      const cellBytes = [];
      let missing = 0;
      for (const [lon, lat] of pts) {
        const key = Math.floor(lon / size) + '_' + Math.floor(lat / size);
        const file = path.join(dir, 'cells', key + (binary ? '.bin' : '.json'));
        if (!fs.existsSync(file)) {
          missing += 1;
          continue;
        }
        const s0 = process.hrtime.bigint();
        const buf = fs.readFileSync(file);
        const s1 = process.hrtime.bigint();
        const [ox, oy] = cellOrigin(key, size);
        const feats = binary ? binaryCell(buf, ox, oy) : JSON.parse(buf.toString('utf8')).map(r => jsonRecord(r, ox, oy));
        const s2 = process.hrtime.bigint();
        nearestInfo(feats, lon, lat, 250);
        const s3 = process.hrtime.bigint();
        nearestInfo(feats, lon, lat, 250);
        const s4 = process.hrtime.bigint();
        readMs.push(Number(s1 - s0) / 1e6);
        decodeMs.push(Number(s2 - s1) / 1e6);
        cold.push(Number(s3 - s0) / 1e6);
        warm.push(Number(s4 - s3) / 1e6);
        cellBytes.push(buf.length);
      }
      // heap held by a decoded cell of typical (p50) and largest size
      const idx = readIndex(dir);
      const sizes = Object.keys(idx.cells).map(k => ({k, n: fs.statSync(path.join(dir, 'cells', k + (binary ? '.bin' : '.json'))).size})).sort((a, b) => a.n - b.n);
      const biggest = sizes[sizes.length - 1];
      const median = sizes[Math.floor(sizes.length / 2)];
      const heapFor = k => {
        const [ox, oy] = cellOrigin(k, size);
        const hb = heap();
        const keep = binary ? binaryCell(fs.readFileSync(path.join(dir, 'cells', k + '.bin')), ox, oy) : JSON.parse(fs.readFileSync(path.join(dir, 'cells', k + '.json'), 'utf8')).map(r => jsonRecord(r, ox, oy));
        const ha = heap();
        return {features: keep.length, heapKB: Math.round((ha - hb) / 1024)};
      };
      results[name] = {
        samples: cold.length, missingCells: missing,
        coldLookupMs: {p50: ms(pct(cold, 0.5)), p95: ms(pct(cold, 0.95)), max: ms(Math.max(...cold)), note: 'read file + parse/decode + scan one cell'},
        warmLookupMs: {p50: ms(pct(warm, 0.5)), p95: ms(pct(warm, 0.95)), max: ms(Math.max(...warm))},
        readMs: {p50: ms(pct(readMs, 0.5))}, decodeMs: {p50: ms(pct(decodeMs, 0.5)), p95: ms(pct(decodeMs, 0.95))},
        cellBytesTouched: {p50: pct(cellBytes, 0.5), p95: pct(cellBytes, 0.95)},
        decodedHeap: {medianCell: {key: median.k, bytes: median.n, ...heapFor(median.k)}, largestCell: {key: biggest.k, bytes: biggest.n, ...heapFor(biggest.k)}},
      };
    }
    results._note = 'V8 (Node ' + process.version + '), warm disk cache, desktop CPU. Hermes on the phone is NOT measured here: hermesc can compile but not execute.';
    save('bench.json', results);
    console.log(JSON.stringify(results, null, 1));
  },

  hermes() {
    const hermesc = opt('hermesc');
    if (!hermesc) {
      throw new Error('--hermesc <path to hermesc.exe> is required');
    }
    const dir = path.join(WORK, 'hermes');
    fs.mkdirSync(dir, {recursive: true});
    const out = {};
    const compile = (label, jsText) => {
      const js = path.join(dir, label + '.js');
      const hbc = path.join(dir, label + '.hbc');
      fs.writeFileSync(js, jsText);
      const t0 = Date.now();
      const r = cp.spawnSync(hermesc, ['-O', '-emit-binary', '-w', '-out', hbc, js], {encoding: 'utf8', maxBuffer: 1 << 28});
      if (r.status !== 0) {
        out[label] = {error: (r.stderr || r.stdout || '').slice(0, 300)};
        return;
      }
      const data = fs.readFileSync(hbc);
      out[label] = {jsTextBytes: Buffer.byteLength(jsText), hbcBytes: data.length, hbcDeflatedBytes: zlib.deflateSync(data, {level: 6}).length, compileSeconds: Number(((Date.now() - t0) / 1000).toFixed(1))};
      console.log(label, JSON.stringify(out[label]));
    };
    const tolerances = (opt('tolerances') || '2').split(',');
    for (const tol of tolerances) {
      compile('A_tol' + tol + 'm_json_module', 'module.exports=' + fs.readFileSync(path.join(L('A_tol' + tol + 'm'), 'features.json'), 'utf8') + ';');
      const bDir = L('B_tol' + tol + 'm_cell0.1');
      let b = 'var m={};';
      for (const f of fs.readdirSync(path.join(bDir, 'cells'))) {
        b += 'm[' + JSON.stringify(f.replace('.json', '')) + ']=function(){return ' + fs.readFileSync(path.join(bDir, 'cells', f), 'utf8') + '};';
      }
      compile('B_tol' + tol + 'm_cell_modules', b + 'module.exports=m;');
      const cDir = L('C_tol' + tol + 'm_cell0.1');
      let c = 'var m={};';
      for (const f of fs.readdirSync(path.join(cDir, 'cells'))) {
        c += 'm[' + JSON.stringify(f.replace('.bin', '')) + ']=function(){return "' + fs.readFileSync(path.join(cDir, 'cells', f)).toString('base64') + '"};';
      }
      compile('C_tol' + tol + 'm_base64_modules', c + 'module.exports=m;');
    }
    save('hermes.json', out);
  },

  fixture() {
    const point = JSON.parse(fs.readFileSync(opt('point-file'), 'utf8'));
    // 1. Raw extract (no simplification, 6-decimal coordinates), brute force.
    const raw = [];
    readJsonl(filteredFile, rec => {
      const rings = rec.g.t === 'Point' ? [[[rec.g.c[0] * QUANT, rec.g.c[1] * QUANT]]] : rec.g.t === 'LineString' ? [rec.g.c.map(c => [c[0] * QUANT, c[1] * QUANT])] : rec.g.c.map(r => r.map(c => [c[0] * QUANT, c[1] * QUANT]));
      raw.push({cls: CLASSES.indexOf(rec.cls), sub: rec.sub, name: rec.name, id: rec.id, generic: rec.generic, gt: rec.g.t === 'Point' ? 0 : rec.g.t === 'LineString' ? 1 : 2, rings, q: rec.q});
    });
    const found = nearestInfo(raw, point.lon, point.lat, 200);
    const rows = found.slice(0, 14).map(x => ({d: Math.round(x.d), inside: x.inside, id: x.f.id, cls: CLASSES[x.f.cls], sub: x.f.sub, name: x.f.name, generic: x.f.generic}));
    // 2. Same query through the packed layouts (cell + decode), to prove the packing preserves the result.
    const packed = {};
    for (const [name, size, binary] of [['B_tol2m_cell0.1', 0.1, false], ['C_tol2m_cell0.1', 0.1, true], ['C_tol5m_cell0.1', 0.1, true], ['C_tol0m_cell0.1', 0.1, true]]) {
      const key = Math.floor(point.lon / size) + '_' + Math.floor(point.lat / size);
      const feats = binary ? readCellBin(L(name), key, size) : readCellJson(L(name), key, size);
      packed[name] = nearestInfo(feats, point.lon, point.lat, 200).slice(0, 8).map(x => ({d: Math.round(x.d * 10) / 10, inside: x.inside, name: x.f.name, cls: CLASSES[x.f.cls]}));
    }
    const checks = {};
    const road = found.find(x => x.f.name === 'Sumanadasa Front Road');
    const uni = found.find(x => x.f.name === 'University of Moratuwa' && x.f.cls === 5 || x.f.name === 'University of Moratuwa' && x.f.gt === 2);
    const bldg = found.find(x => x.f.name === 'Dept. of Earth Resources Engineering');
    checks.sumanadasaFrontRoad = road ? {present: true, class: CLASSES[road.f.cls], distanceM: Math.round(road.d * 10) / 10, expectedAbout: '20 m (earlier manual query)'} : {present: false};
    checks.universityOfMoratuwa = uni ? {present: true, class: CLASSES[uni.f.cls], sub: uni.f.sub, inside: uni.inside} : {present: false};
    checks.deptEarthResourcesEngineering = bldg ? {present: true, class: CLASSES[bldg.f.cls], generic: bldg.f.generic, inside: bldg.inside} : {present: false};
    // bus stop "255" and the "abcd" building must not become candidates.
    let busStop = null;
    let abcd = null;
    for (const x of nearestInfo(raw, point.lon, point.lat, 400)) {
      if (x.f.name === '255') busStop = x;
      if (x.f.name === 'abcd') abcd = x;
    }
    checks.busStop255InFilteredData = busStop ? 'PRESENT (unexpected)' : 'excluded';
    checks.buildingAbcdInFilteredData = abcd ? 'PRESENT (unexpected)' : 'excluded';
    // raw file: was the "abcd" building seen and flagged as junk?
    let abcdRaw = null;
    readJsonl(path.join(WORK, 'extract', 'features_raw.jsonl'), rec => {
      if (rec.name === 'abcd' && rec.id === 'w1444651408') abcdRaw = rec.q;
    });
    checks.buildingAbcdQualityFlagInRawFile = abcdRaw;
    const out = {nearest200m: rows, packedLookups: packed, checks};
    save('fixture.json', out);
    console.log(JSON.stringify(out, null, 1));
  },

  density() {
    const feats = [];
    readJsonl(filteredFile, rec => {
      const c = rec.g.t === 'Point' ? rec.g.c : rec.g.t === 'LineString' ? rec.g.c[Math.floor(rec.g.c.length / 2)] : rec.g.c[0][0];
      feats.push({cls: rec.cls, name: rec.name, lon: c[0], lat: c[1], tea: rec.tea, sub: rec.sub, rec});
    });
    const fixture = JSON.parse(fs.readFileSync(opt('point-file'), 'utf8'));
    const places = {
      'Hatton town centre': [80.5955, 6.8916],
      'Nuwara Eliya town centre': [80.7891, 6.9497],
      'Deniyaya (tea, south)': [80.55, 6.34],
      'Test fixture area (Moratuwa)': [fixture.lon, fixture.lat],
    };
    const dist = (lon, lat, f) => Math.hypot((f.lon - lon) * M_PER_DEG * Math.cos((lat * Math.PI) / 180), (f.lat - lat) * M_PER_DEG);
    const out = {};
    for (const [label, [lon, lat]] of Object.entries(places)) {
      const entry = {};
      for (const radius of [500, 1000, 2000]) {
        const within = feats.filter(f => dist(lon, lat, f) <= radius);
        const byClass = {};
        for (const f of within) {
          byClass[f.cls] = (byClass[f.cls] || 0) + 1;
        }
        entry['within' + radius + 'm'] = {total: within.length, byClass};
      }
      const streets = feats.filter(f => f.cls === 'street').map(f => dist(lon, lat, f)).sort((a, b) => a - b);
      const meaningful = feats.filter(f => ['street', 'institution', 'landmark', 'shop', 'area'].includes(f.cls) || f.cls === 'building' && !f.rec.generic).map(f => dist(lon, lat, f)).sort((a, b) => a - b);
      entry.nearestNamedStreetM = Math.round(streets[0]);
      entry.nearestMeaningfulFeatureM = Math.round(meaningful[0]);
      out[label] = entry;
    }
    // Wider tea-country sample: random points in a box around Hatton and Nuwara Eliya (includes forest and reservoirs).
    const box = {minLon: 80.45, maxLon: 80.9, minLat: 6.8, maxLat: 7.05};
    const r = rng(11);
    const near = [];
    const nearAny = [];
    const grid = new Map();
    for (const f of feats) {
      if (f.lon >= box.minLon - 0.05 && f.lon <= box.maxLon + 0.05 && f.lat >= box.minLat - 0.05 && f.lat <= box.maxLat + 0.05) {
        const k = Math.floor(f.lon * 100) + ':' + Math.floor(f.lat * 100);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(f);
      }
    }
    const nearest = (lon, lat, pred) => {
      let best = Infinity;
      const cx = Math.floor(lon * 100);
      const cy = Math.floor(lat * 100);
      for (let ring = 0; ring <= 8 && best === Infinity; ring += 1) {
        for (let dx = -ring; dx <= ring; dx += 1) {
          for (let dy = -ring; dy <= ring; dy += 1) {
            for (const f of grid.get(cx + dx + ':' + (cy + dy)) || []) {
              if (pred(f)) best = Math.min(best, dist(lon, lat, f));
            }
          }
        }
      }
      return best;
    };
    for (let i = 0; i < 1500; i += 1) {
      const lon = box.minLon + r() * (box.maxLon - box.minLon);
      const lat = box.minLat + r() * (box.maxLat - box.minLat);
      near.push(nearest(lon, lat, f => f.cls === 'street'));
      nearAny.push(nearest(lon, lat, () => true));
    }
    const teaInBox = feats.filter(f => f.tea && f.lon >= box.minLon && f.lon <= box.maxLon && f.lat >= box.minLat && f.lat <= box.maxLat);
    out.teaCountryBox = {
      box,
      randomPoints: 1500,
      distanceToNearestNamedStreetM: {p50: Math.round(pct(near, 0.5)), p90: Math.round(pct(near, 0.9)), p99: Math.round(pct(near, 0.99))},
      distanceToNearestNamedFeatureM: {p50: Math.round(pct(nearAny, 0.5)), p90: Math.round(pct(nearAny, 0.9)), p99: Math.round(pct(nearAny, 0.99))},
      namedFeaturesInBox: [...grid.values()].reduce((s, a) => s + a.filter(f => f.lon >= box.minLon && f.lon <= box.maxLon && f.lat >= box.minLat && f.lat <= box.maxLat).length, 0),
      teaFlaggedAreasInBox: teaInBox.length,
      teaFlaggedSamples: teaInBox.slice(0, 8).map(f => f.name + ' (' + f.sub + ')'),
      note: 'nearest distances are to a representative vertex of each feature, so they overstate the distance to long roads and large areas',
    };
    out.teaFlaggedAreasCountry = feats.filter(f => f.tea).length;
    save('density.json', out);
    console.log(JSON.stringify(out, null, 1));
  },

  places() {
    const gaz = JSON.parse(fs.readFileSync(opt('gazetteer'), 'utf8'));
    const norm = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const gn = gaz.places.filter(p => p[0].startsWith('gn:')).map(p => ({lat: p[1], lon: p[2], name: p[3], n: norm(p[3])}));
    const osm = [];
    readJsonl(filteredFile, rec => {
      if (rec.cls === 'place') {
        osm.push({lon: rec.g.c[0], lat: rec.g.c[1], name: rec.name, sub: rec.sub, n: norm(rec.name), si: rec.name_si, ta: rec.name_ta, en: rec.name_en});
      }
    });
    const gridOf = list => {
      const g = new Map();
      for (const p of list) {
        const k = Math.floor(p.lon * 20) + ':' + Math.floor(p.lat * 20);
        if (!g.has(k)) g.set(k, []);
        g.get(k).push(p);
      }
      return g;
    };
    const gnGrid = gridOf(gn);
    const osmGrid = gridOf(osm);
    const km = (a, b) => Math.hypot((a.lon - b.lon) * 111.32 * Math.cos((a.lat * Math.PI) / 180), (a.lat - b.lat) * 111.32);
    const around = (g, p, fn) => {
      const cx = Math.floor(p.lon * 20);
      const cy = Math.floor(p.lat * 20);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (const q of g.get(cx + dx + ':' + (cy + dy)) || []) fn(q);
        }
      }
    };
    const matchStats = (from, toGrid) => {
      let matched = 0;
      const offsets = [];
      for (const p of from) {
        let best = null;
        around(toGrid, p, q => {
          if (q.n === p.n) {
            const d = km(p, q);
            if (d <= 3 && (best === null || d < best)) best = d;
          }
        });
        if (best !== null) {
          matched += 1;
          offsets.push(best);
        }
      }
      return {total: from.length, matchedSameNameWithin3km: matched, share: Number((matched / from.length).toFixed(3)), offsetKm: {p50: Number(pct(offsets, 0.5).toFixed(2)), p90: Number(pct(offsets, 0.9).toFixed(2))}};
    };
    const bySub = {};
    for (const p of osm) bySub[p.sub] = (bySub[p.sub] || 0) + 1;
    // nearest-place agreement: for sampled GeoNames points, do the nearest GeoNames and OSM place carry the same name?
    const r = rng(3);
    let agree = 0;
    let both = 0;
    const gnDist = [];
    const osmDist = [];
    for (let i = 0; i < 3000; i += 1) {
      const p = gn[Math.floor(r() * gn.length)];
      const q = {lon: p.lon + (r() - 0.5) * 0.01, lat: p.lat + (r() - 0.5) * 0.01};
      let bg = null;
      let bo = null;
      around(gnGrid, q, c => {
        const d = km(q, c);
        if (!bg || d < bg.d) bg = {d, n: c.n};
      });
      around(osmGrid, q, c => {
        const d = km(q, c);
        if (!bo || d < bo.d) bo = {d, n: c.n};
      });
      if (bg && bo) {
        both += 1;
        if (bg.n === bo.n) agree += 1;
        gnDist.push(bg.d);
        osmDist.push(bo.d);
      }
    }
    const out = {
      osmPlaceNodes: {total: osm.length, bySub, withNameSi: osm.filter(p => p.si).length, withNameTa: osm.filter(p => p.ta).length, withNameEn: osm.filter(p => p.en).length},
      geonamesPlaces: gn.length,
      osmNodesWithGeoNamesSameNameWithin3km: matchStats(osm, gnGrid),
      geonamesPlacesWithOsmSameNameWithin3km: matchStats(gn, osmGrid),
      nearestPlaceAgreement: {sampledPoints: both, sameNearestNamePercent: Number(((agree / both) * 100).toFixed(1)), nearestGeoNamesKm: {p50: Number(pct(gnDist, 0.5).toFixed(2)), p90: Number(pct(gnDist, 0.9).toFixed(2))}, nearestOsmPlaceKm: {p50: Number(pct(osmDist, 0.5).toFixed(2)), p90: Number(pct(osmDist, 0.9).toFixed(2))}},
    };
    save('places.json', out);
    console.log(JSON.stringify(out, null, 1));
  },
};

if (!COMMANDS[command]) {
  console.error('unknown command ' + command);
  process.exit(1);
}
COMMANDS[command]();
