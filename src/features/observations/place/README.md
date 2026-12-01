# Offline approximate place names (F3.3-D1)

The Location step shows an **approximate nearby place name** under the Recorded Location card.
It is looked up OFFLINE, in a bundled gazetteer, from the coordinates already recorded. It is
display-only: it is not part of `LocationEvidence`, it is never stored with it, and a lookup that
is empty or fails changes nothing and never blocks the worker. Nothing is sent over the network.

It is an approximate **nearby populated place**, not a verified town or address.

## Files

| File | Role |
|---|---|
| `data/lkGazetteer.json` | The bundled data (about 0.98 MB, 268 KB gzipped). Built by `scripts/buildGazetteer.js`. |
| `gazetteer.ts` | Parsing and validation, haversine distance, deterministic nearest-place search. |
| `placeName.ts` | `PlaceNamePort`, the result types, the language rules, the bundled port. |
| `../screens/ApproximateLocation.tsx` | The UI section. |

## Sources (snapshots taken 2026-11-18)

| Source | Licence | Used for |
|---|---|---|
| GeoNames, `LK.zip` and `alternatenames/LK.zip` (https://download.geonames.org/export/dump/) | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) | Populated places (feature class P), Latin-script names, English district and province names, Sinhala and Tamil alternate names |
| Wikidata, SPARQL query below | CC0 1.0 | Sinhala and Tamil labels for settlements; 357 extra settlements |

Attribution is shown in the section itself ("Place data: GeoNames (geonames.org, CC BY 4.0), adapted
for offline use, and Wikidata (CC0)."). The Help / About route is still a placeholder; when it is
built, the credit belongs there as well.

Not used: **OpenStreetMap** `name:si` / `name:ta` tags. They are ODbL: bundling them would make the
gazetteer a derivative database under share-alike terms. (Coverage was also low: 242 Sinhala and 554
Tamil of 7,064 place nodes.)

The Wikidata query (run once, results kept outside the repository):

```sparql
SELECT ?item ?lat ?lon ?en ?si ?ta ?typeLabel WHERE {
  VALUES ?t { wd:Q486972 wd:Q3957 wd:Q515 wd:Q532 wd:Q5084 wd:Q188509 wd:Q123705 wd:Q1549591 }
  ?item wdt:P31 ?t; wdt:P17 wd:Q854; p:P625/ps:P625 ?c.
  BIND(geof:latitude(?c) AS ?lat) BIND(geof:longitude(?c) AS ?lon)
  OPTIONAL { ?item rdfs:label ?en FILTER(LANG(?en)="en") }
  OPTIONAL { ?item rdfs:label ?si FILTER(LANG(?si)="si") }
  OPTIONAL { ?item rdfs:label ?ta FILTER(LANG(?ta)="ta") }
  ?t rdfs:label ?typeLabel FILTER(LANG(?typeLabel)="en")
}
```

## Language coverage (honest figures)

18,213 places in total (17,856 from GeoNames, 357 extra from Wikidata).

| Name language | Places with a name | Share |
|---|---|---|
| Latin script (English) | 18,213 | 100% |
| Sinhala | 367 | 2.0% |
| Tamil | 633 | 3.5% |
| Sinhala or Tamil | 778 | 4.3% |

**Sinhala and Tamil place names are NOT available for most places.** No legally usable offline source
that was checked gives broad village-level Sinhala or Tamil names: GeoNames has 137 and 164 usable
ones, Wikidata adds 128 and 158 by matching plus 102 and 311 extra settlements, and OpenStreetMap
(excluded, ODbL) has about 3% and 8%. When a place has no name in the selected language, the UI says
so and shows the Latin-script name LABELLED as such. Nothing is translated, transliterated or guessed.
Full native-language coverage needs a source that does not exist in the data checked (for example an
official Sri Lankan gazetteer with a clear licence, or a reviewed translation effort).

District and province names are the GeoNames **English** names only. The Sinhala and Tamil versions
were not used because the sources disagree or are defective (for example, Northern Province carries
Central Province's name in GeoNames' Sinhala alternates; several Sinhala labels have a space inside a
conjunct; Ratnapura and Monaragala have none). So for Sinhala and Tamil the area line is omitted.
Native district and province names need an approved translation list.

Quality filters (applied at build time; defects are dropped, never repaired): a native name must be in
its own script, and a Sinhala name with a virama followed by a space is rejected.

## Matching and the search radius

- **Distance:** haversine, mean Earth radius 6371.0088 km.
- **Search:** the nearest place within `meta.maxRadiusKm`; ties (distance within 1 mm, for example
  identical coordinates) go to the smaller `id` in plain string order. Deterministic.
- **Radius = 4 km.** Basis (computed by the build script and stored in `meta.radiusBasis`): the
  nearest-neighbour spacing between the 18,213 places has median 0.58 km, 90th percentile 1.67 km and
  99th percentile 3.66 km. The radius is the 99th percentile doubled and rounded up to 0.5 km: a point
  farther than that from every place lies in a gap wider than almost any gap between neighbouring
  settlements, so naming the nearest place would mislead. Beyond it the result is `noNearbyPlace`.
- **Wikidata matching:** same normalised Latin name within 3 km of a GeoNames place (observed
  distances of the 387 matches: median 0.63 km, 95th percentile 2.25 km, maximum 2.99 km).
- The nearest place can be a neighbouring hamlet rather than a well-known town (a point at the Nuwara
  Eliya town centre matches a hamlet 1.9 km away). That is why the wording says "approximate nearby
  place", and why the distance is not shown: place points are not exact.

## Rebuilding

```
node scripts/buildGazetteer.js --geonames-main <LK.txt> --geonames-alt <alt LK.txt> \
  --wikidata <wd_settlements.json> --geonames-date YYYY-MM-DD --wikidata-date YYYY-MM-DD \
  --match-km 3 --out src/features/observations/place/data/lkGazetteer.json
```

The raw snapshots are not kept in the repository. The data is a dated snapshot and has no refresh
process yet.
