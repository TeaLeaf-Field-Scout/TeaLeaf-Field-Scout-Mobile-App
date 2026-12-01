# OSM extraction tools (developer tooling, not part of the app)

These scripts turn a pinned OpenStreetMap snapshot into **Layout C, format version 2**: per-cell compact binary
files that a later phase may decode. Nothing here is wired into the app.

## Licence: distribution is blocked

OpenStreetMap data is under the **ODbL 1.0** ("© OpenStreetMap contributors"). The ODbL questions are unresolved
(public use, whether a simplified extract is a derived database, share-alike hosting, attribution placement,
combination with GeoNames/Wikidata output, approval authority).

- Never put generated data (snapshots, `.jsonl`, cells, manifests, fixtures, reports) in this repository.
- Never bundle it into the app, an APK or assets, and never upload or distribute it.
- Keep OSM-derived data separate from `lkGazetteer.json` (GeoNames CC BY 4.0 + Wikidata CC0). Do not merge them.

All outputs go to an **external work directory**. The scripts refuse to write into a non-empty output directory
unless `--overwrite` is given, so earlier outputs are not replaced by accident.

## Pipeline

| Step | Script | Input | Output |
|---|---|---|---|
| 1 | `extract_features.py` (needs `pyosmium`, installed in a throwaway venv outside the repo) | pinned `*.osm.pbf` | `features_raw.jsonl`, `features_filtered.jsonl`, `extract_stats.json`, `named_area_review_sample.json` |
| 2 | `build_layouts.py` | `features_filtered.jsonl` | `layout_c_v2/` (`index.json` + `cells/*.bin`), `<out>_build_stats.json`, optional verification reference |
| 3 | `verify_layout_c.js` (Node) | layout + verification dir + extract dir | round-trip, id/bbox/piece, determinism and fixture results |
| – | `selftest_extract.py` | none | checks the place-node, Latin-name and named-area rules |
| – | `measure.js` | Phase 1 layouts (format version 1) | the Phase 1 size/latency measurements; not used for version 2 |

The source snapshot must be a **dated** Geofabrik file whose MD5 matches the published checksum. Record its URL,
timestamp, size, MD5, replication sequence, licence and tool versions next to the outputs; the builder embeds a
provenance file you pass with `--provenance`. Never use a changing "latest" file.

```
python -B extract_features.py --pbf sri-lanka-261117.osm.pbf --out-dir <work>/extract_v2
python -B build_layouts.py --features <work>/extract_v2/features_filtered.jsonl --out-dir <work>/layout_c_v2 \
       --verify-dir <work>/layout_c_v2_verification --provenance <work>/PROVENANCE_PHASE2A.json
node verify_layout_c.js roundtrip --layout <work>/layout_c_v2 --verify <work>/layout_c_v2_verification --extract <work>/extract_v2
```

## What is extracted

Classes: street, street_minor, institution, amenity_other, shop, landmark, area, building, place. Bus stops, route
numbers, street furniture and junk names are excluded. Generic buildings (`building=yes` with no function tag) are kept
but **flagged generic**; they must never be a primary candidate. The tools do not rank anything.

### Named areas (Phase 2A)

A named closed way or multipolygon relation with **no recognised category** is kept as class `area`, sub
`named_area` when its name passes the name-quality filter and it has at least one meaningful identifier. There is no
exception for any name or id. Independent identifier groups, each counted once:

- `wikidata`, `wikipedia`, `operator`, `website`, `heritage` (one group each);
- any `ref:<registry>` tag such as `ref:WDPA` (one group, however many such tags);
- `name:si`, `name:ta`, `name:en` (**one** group: translations of one name are not independent evidence).

**strong** = two or more groups. **weak** = exactly one group: either a single translation group or a single
non-translation identifier. Both kinds are approved as weak and are reported separately in `extract_stats.json`
(`weak:single_translation_group`, `weak:single_non_translation_identifier`). `--single-identifier exclude` exists for
experiments only; the default (`weak`) is the approved behaviour. `area=yes` alone is
not an identifier. Polygons tagged `place=*` and administrative or time-zone boundaries are excluded structurally and
counted, because a province polygon contains every point inside it and locality is GeoNames' job. A size cap
(`--max-named-area-km2`) exists but is **disabled by default**, and no cap is approved: the Phase 2A report explains why no number is justified.

### Place nodes (Phase 2A)

`place=*` nodes are kept only for city, town, village, hamlet, suburb, neighbourhood, quarter, locality,
isolated_dwelling and farm. Other values are excluded and counted by value (a node with another recognised category, for
example a school, keeps that category). A Latin-script place name of one or two letters is excluded. Place nodes are
**locality hints** (`role: locality-hint`, `src: osm`): never primary or secondary features, never merged into GeoNames.

## Layout C, format version 2

Fixed parameters: 0.1° grid, 2 m Douglas-Peucker simplification, 250 m clip margin, coordinates in 1e-5° integers.
Each feature is stored (clipped to the cell grown by 250 m) in every cell its grown bounding box touches. The full byte
layout is in the docstring of `build_layouts.py`; in short:

- `index.json`: `v: 2`, `format`, parameters, `subs`, `roles`, provenance, licence, `cells: {"<ix>_<iy>": count}`.
  Empty cells are not listed and have no file; a missing file means no feature touches that cell.
- `cells/<ix>_<iy>.bin`: header `0x4F 0x43 0x02`, a record count, then records. Compared with version 1 each record adds
  **byte1** (clipped-piece flag, weak flag, OSM id type, id-mask flag, bbox-omitted flag), the **OSM id number**, an
  optional **identifier mask** (named areas) and the **original bounding box** (omitted when it equals the record's own
  box). The class/flags byte, strings and geometry encoding are unchanged.
- **Stable ids**: `n`/`w`/`r` + the original OSM number. Every record of one object, including every clipped piece in
  every cell, carries the same id. **Original bounding box**: of the whole parent feature after simplification and
  quantization, before clipping, order `minLon, minLat, maxLon, maxLat`, integers in 1e-5° (stored relative to the cell
  origin). **Clipped piece**: byte1 bit0.
- Version 1 cells (Phase 1 measurement files) are **not** compatible: a decoder must reject any header other than version 2.

The deflated size of a full Sri Lanka build is about 5.30 MB; this was accepted for Phase 2A (it is above the 5 MB target). Optimising how ids are stored is deferred.

Deduplication, lookup, geometry distance and ranking are not part of this tooling.

## Self-tests

`python -B selftest_extract.py` checks the rules without OSM data. `verify_layout_c.js` contains a **reference decoder
for verification only**; the production decoder is a later, separately approved phase.
