/* eslint-env node */
/**
 * Builds the offline place-name gazetteer (F3.3-D1):
 *   src/features/observations/place/data/lkGazetteer.json
 *
 * A DEVELOPER TOOL, not part of the app. It reads snapshots of public data that are kept
 * OUTSIDE the repository, and it never sends anything anywhere:
 *
 *   node scripts/buildGazetteer.js \
 *     --geonames-main <LK.txt from https://download.geonames.org/export/dump/LK.zip> \
 *     --geonames-alt  <LK.txt from https://download.geonames.org/export/dump/alternatenames/LK.zip> \
 *     --wikidata      <wd_settlements.json, a SPARQL JSON result (see the query in place/README.md)> \
 *     --geonames-date YYYY-MM-DD --wikidata-date YYYY-MM-DD \
 *     --out <output json>
 *
 * SOURCES AND RULES
 * - GeoNames (CC BY 4.0) is the primary source: every populated place (feature class P) of
 *   Sri Lanka is a gazetteer place; its `name` is the Latin-script name.
 * - Sinhala and Tamil names come ONLY from sources that supply them: GeoNames alternate names
 *   tagged `si` / `ta`, and Wikidata labels (CC0). Nothing is translated, transliterated or guessed.
 *   OpenStreetMap name tags are NOT used (ODbL share-alike would apply to the bundled database).
 * - A native name is accepted only if it is in the right script and passes the checks below
 *   (known data defects are dropped, never repaired).
 * - Wikidata settlements are matched to a GeoNames place when the normalised Latin names are equal
 *   and they are within MATCH_KM; the native names are then added to that place (GeoNames' own
 *   native name wins when both exist). An unmatched Wikidata settlement with an English label and
 *   at least one native name becomes an extra place.
 * - District and province names are GeoNames' English names, verbatim. No Sinhala or Tamil
 *   district/province names are included: the sources disagree or are defective (see README).
 */
const fs = require('fs');

const args = {};
for (let i = 2; i < process.argv.length; i += 2) {
  args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
}
for (const key of ['geonames-main', 'geonames-alt', 'wikidata', 'geonames-date', 'wikidata-date', 'out']) {
  if (!args[key]) {
    console.error('missing --' + key);
    process.exit(1);
  }
}

/** Two sources' coordinates for the same settlement: see the distribution printed at build time. */
const MATCH_KM = Number(args['match-km'] || 3);

const SCRIPT = { si: /[඀-෿]/, ta: /[஀-௿]/ };
// Only the script itself, spaces, and a few punctuation marks: anything else is not a clean name.
const CLEAN = {
  si: /^[඀-෿‍ ().'-]+$/,
  ta: /^[஀-௿ ().'-]+$/,
};

/** A native name is usable if it is in the right script and has no known defect. */
function cleanNative(lang, raw) {
  const text = String(raw || '').normalize('NFC').trim();
  if (!text || !SCRIPT[lang].test(text) || !CLEAN[lang].test(text)) return null;
  // Known defect: a virama followed by a space ("ත් රික්කය"): a broken conjunct. Dropped, not repaired.
  if (/්\s/.test(text)) return null;
  return text;
}

const rad = d => (d * Math.PI) / 180;
function haversineKm(aLat, aLon, bLat, bLon) {
  const dLat = rad(bLat - aLat);
  const dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
}
const validCoord = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
const norm = s =>
  String(s || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

// ---- GeoNames ----
const rows = text => text.split('\n').filter(Boolean).map(l => l.split('\t'));
const main = rows(fs.readFileSync(args['geonames-main'], 'utf8'));
const alt = rows(fs.readFileSync(args['geonames-alt'], 'utf8'));

const adm1 = new Map();
const adm2 = new Map();
for (const r of main) {
  if (r[7] === 'ADM1') adm1.set(r[10], r[1]);
  if (r[7] === 'ADM2') adm2.set(r[10] + '.' + r[11], r[1]);
}

// Native names per geonameId from GeoNames alternate names. File order decides ties (deterministic),
// preferred names first, historic names never.
const altNames = { si: new Map(), ta: new Map() };
for (const a of alt) {
  const lang = a[2];
  if (lang !== 'si' && lang !== 'ta') continue;
  if (a[7] === '1') continue; // historic
  const text = cleanNative(lang, a[3]);
  if (!text) continue;
  const list = altNames[lang].get(a[1]) || [];
  list.push({ text, preferred: a[4] === '1' });
  altNames[lang].set(a[1], list);
}
const pickNative = (lang, id) => {
  const list = altNames[lang].get(id);
  if (!list || !list.length) return '';
  return (list.find(x => x.preferred) || list[0]).text;
};

const areas = [];
const areaIndex = new Map();
const areaOf = (district, province) => {
  const key = (district || '') + '|' + (province || '');
  if (!areaIndex.has(key)) {
    areaIndex.set(key, areas.length);
    areas.push([district || '', province || '']);
  }
  return areaIndex.get(key);
};

const places = [];
let skippedGeoNames = 0;
for (const r of main) {
  if (r[6] !== 'P') continue;
  const lat = Number(r[4]);
  const lon = Number(r[5]);
  const latin = String(r[1] || '').trim();
  if (!latin || !validCoord(lat, lon)) {
    skippedGeoNames += 1;
    continue;
  }
  places.push({
    id: 'gn:' + r[0],
    lat,
    lon,
    latin,
    si: pickNative('si', r[0]),
    ta: pickNative('ta', r[0]),
    area: areaOf(adm2.get(r[10] + '.' + r[11]), adm1.get(r[10])),
    from: 'gn',
  });
}
const geonamesCounts = {
  places: places.length,
  si: places.filter(p => p.si).length,
  ta: places.filter(p => p.ta).length,
};

// ---- Wikidata ----
const wdRows = JSON.parse(fs.readFileSync(args.wikidata, 'utf8')).results.bindings;
const wdItems = new Map();
for (const b of wdRows) {
  const id = b.item.value.replace('http://www.wikidata.org/entity/', '');
  if (wdItems.has(id)) continue;
  const lat = Number(b.lat && b.lat.value);
  const lon = Number(b.lon && b.lon.value);
  if (!validCoord(lat, lon)) continue;
  wdItems.set(id, {
    id,
    lat,
    lon,
    en: b.en ? String(b.en.value).trim() : '',
    si: b.si ? cleanNative('si', b.si.value) || '' : '',
    ta: b.ta ? cleanNative('ta', b.ta.value) || '' : '',
  });
}

// Grid index (0.1 degree cells) of the GeoNames places, by normalised Latin name.
const cell = (lat, lon) => Math.floor(lat * 10) + ':' + Math.floor(lon * 10);
const byNameCell = new Map();
for (const p of places) {
  const k = norm(p.latin) + '@' + cell(p.lat, p.lon);
  if (!byNameCell.has(k)) byNameCell.set(k, []);
  byNameCell.get(k).push(p);
}
const matchDistances = [];
let matched = 0;
let addedSi = 0;
let addedTa = 0;
let gainedSi = 0;
let gainedTa = 0;
const extra = [];
for (const it of [...wdItems.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
  if (!it.en || (!it.si && !it.ta)) continue;
  let best = null;
  const baseCell = [Math.floor(it.lat * 10), Math.floor(it.lon * 10)];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const list = byNameCell.get(norm(it.en) + '@' + (baseCell[0] + dy) + ':' + (baseCell[1] + dx));
      for (const p of list || []) {
        const d = haversineKm(it.lat, it.lon, p.lat, p.lon);
        if (d <= MATCH_KM && (!best || d < best.d || (d === best.d && p.id < best.p.id))) best = { d, p };
      }
    }
  }
  if (best) {
    matched += 1;
    matchDistances.push(best.d);
    if (!best.p.si && it.si) {
      best.p.si = it.si;
      gainedSi += 1;
    }
    if (!best.p.ta && it.ta) {
      best.p.ta = it.ta;
      gainedTa += 1;
    }
  } else {
    if (it.si) addedSi += 1;
    if (it.ta) addedTa += 1;
    extra.push({
      id: 'wd:' + it.id,
      lat: it.lat,
      lon: it.lon,
      latin: it.en,
      si: it.si,
      ta: it.ta,
      area: -1,
      from: 'wd',
    });
  }
}
// Extra places have no GeoNames administrative codes: take the area of the nearest GeoNames place.
for (const e of extra) {
  let best = null;
  for (const p of places) {
    if (Math.abs(p.lat - e.lat) > 0.3 || Math.abs(p.lon - e.lon) > 0.3) continue;
    const d = haversineKm(e.lat, e.lon, p.lat, p.lon);
    if (!best || d < best.d || (d === best.d && p.id < best.p.id)) best = { d, p };
  }
  e.area = best ? best.p.area : areaOf('', '');
}
const all = places.concat(extra).sort((a, b) => (a.id < b.id ? -1 : 1));

// ---- Search radius, derived from the data ----
// Nearest-neighbour spacing between places (grid of 0.1 degree cells).
const grid = new Map();
all.forEach((p, i) => {
  const k = cell(p.lat, p.lon);
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(i);
});
const nn = [];
all.forEach((p, i) => {
  let best = Infinity;
  const cy = Math.floor(p.lat * 10);
  const cx = Math.floor(p.lon * 10);
  for (let ring = 1; ring <= 40 && best === Infinity; ring += 1) {
    for (let dy = -ring; dy <= ring; dy += 1) {
      for (let dx = -ring; dx <= ring; dx += 1) {
        for (const j of grid.get(cy + dy + ':' + (cx + dx)) || []) {
          if (j === i) continue;
          const d = haversineKm(p.lat, p.lon, all[j].lat, all[j].lon);
          if (d < best) best = d;
        }
      }
    }
  }
  nn.push(best);
});
nn.sort((a, b) => a - b);
const pct = q => nn[Math.min(nn.length - 1, Math.floor(q * nn.length))];
const p50 = pct(0.5);
const p90 = pct(0.9);
const p99 = pct(0.99);
const maxRadiusKm = Math.ceil(p99 * 2) / 2;

matchDistances.sort((a, b) => a - b);
const mp = q => (matchDistances.length ? matchDistances[Math.min(matchDistances.length - 1, Math.floor(q * matchDistances.length))] : 0);

const out = {
  meta: {
    formatVersion: 1,
    country: 'LK',
    sources: [
      {
        name: 'GeoNames',
        url: 'https://download.geonames.org/export/dump/',
        files: ['LK.zip', 'alternatenames/LK.zip'],
        snapshotDate: args['geonames-date'],
        license: 'CC BY 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        role: 'Populated places (feature class P), Latin-script names, district and province names, Sinhala and Tamil alternate names.',
      },
      {
        name: 'Wikidata',
        url: 'https://www.wikidata.org/',
        snapshotDate: args['wikidata-date'],
        license: 'CC0 1.0',
        licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
        role: 'Sinhala and Tamil labels for settlements, and a few extra settlements.',
      },
    ],
    maxRadiusKm,
    radiusBasis:
      'Nearest-neighbour spacing between the ' +
      all.length +
      ' places: median ' +
      p50.toFixed(2) +
      ' km, 90th percentile ' +
      p90.toFixed(2) +
      ' km, 99th percentile ' +
      p99.toFixed(2) +
      ' km. The radius is the 99th percentile doubled and rounded up to 0.5 km: a point farther than that from every place lies in a gap wider than almost any gap between neighbouring settlements, so naming the nearest place would mislead.',
    matchKm: MATCH_KM,
    matchBasis:
      'A Wikidata settlement is matched to a GeoNames place with the same normalised Latin name within this distance. Observed distance of the ' +
      matched +
      ' matches: median ' +
      mp(0.5).toFixed(2) +
      ' km, 95th percentile ' +
      mp(0.95).toFixed(2) +
      ' km.',
    counts: {
      places: all.length,
      geonamesPlaces: places.length,
      wikidataExtraPlaces: extra.length,
      latin: all.length,
      si: all.filter(p => p.si).length,
      ta: all.filter(p => p.ta).length,
      geonamesSi: geonamesCounts.si,
      geonamesTa: geonamesCounts.ta,
      wikidataMatched: matched,
      wikidataGainedSi: gainedSi,
      wikidataGainedTa: gainedTa,
      wikidataExtraSi: addedSi,
      wikidataExtraTa: addedTa,
      skippedGeoNames,
    },
  },
  // [district (English, GeoNames), province (English, GeoNames)]
  areas,
  // [id, latitude, longitude, Latin-script name, Sinhala name or "", Tamil name or "", area index]
  places: all.map(p => [p.id, Number(p.lat.toFixed(5)), Number(p.lon.toFixed(5)), p.latin, p.si, p.ta, p.area]),
};

fs.writeFileSync(args.out, JSON.stringify(out));
console.log(JSON.stringify(out.meta.counts, null, 1));
console.log('maxRadiusKm', maxRadiusKm, '| nn p50/p90/p99', p50.toFixed(2), p90.toFixed(2), p99.toFixed(2));
console.log('wikidata match distance km p50/p95/max', mp(0.5).toFixed(2), mp(0.95).toFixed(2), (matchDistances[matchDistances.length - 1] || 0).toFixed(2));
console.log('bytes', fs.statSync(args.out).size);
