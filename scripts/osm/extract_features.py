#!/usr/bin/env python3
"""
OSM extraction (Phase 1, revised in Phase 2A): named features with geometry from a pinned Geofabrik snapshot.

A DEVELOPER TOOL, not part of the app. Run it with a throwaway virtual environment that has `osmium`
(pyosmium) installed, OUTSIDE the repository. It reads a PBF file and writes JSON Lines files and
statistics to an output directory that must also be OUTSIDE the repository. OSM-derived data is under
the ODbL: nothing it writes may be committed, bundled or distributed until the licence position has
been reviewed and approved.

    python extract_features.py --pbf sri-lanka-261117.osm.pbf --out-dir <external dir>/extract_v2

The output directory must not already contain extraction files (Phase 1 outputs are never overwritten);
pass --overwrite only for a directory you created for this run.

Outputs (in --out-dir):
  features_raw.jsonl       every named feature that passes the category filter. `q` is null when it also passes
                           the name-quality filter, otherwise the exclusion reason.
  features_filtered.jsonl  only the features with q == null.
  extract_stats.json       counts by class and sub-class, every exclusion and skip count, relation assembly
                           figures, named-area and place-node evidence, language coverage, timings.
  named_area_review_sample.json  seeded random sample of the retained named areas, for manual review.

A feature record:
  {id, cls, sub, name, name_en, name_si, name_ta, wikidata, generic, tea, q, src, role, g}
  id    the ORIGINAL OSM type and id: n<node id>, w<way id>, r<relation id>. Never a name or an array index.
  src   always "osm" (provenance; OSM data is never merged with GeoNames or Wikidata).
  role  "locality-hint" for place nodes, otherwise null. Place nodes are never primary or secondary features.
  g     {t: "Point"|"LineString"|"Polygon", c: coordinates} with 6-decimal lon/lat. Polygons are the exterior
        ring + hole rings; a multipolygon is split into one Polygon record per outer ring (with its holes), all
        records sharing the same id.
  Named areas (class `area`, sub `named_area`) also carry: strength ("strong"|"weak"), strength_reason,
  idents (the independent identifier groups found), idmask (bit set of those groups) and area_m2.

Classes: street, street_minor, institution, amenity_other, shop, landmark, area, building, place.
This tool does NOT rank or choose anything; it only prepares and counts.

NAMED-AREA RULE (general, no name or id is special-cased)
  A named closed way or multipolygon relation with NO recognised category tag is kept as class `area`,
  sub `named_area` when it has a name passing the name-quality filter and at least one meaningful identifier.
  Independent identifier groups (each group counts ONCE):
    wikidata | wikipedia | operator | website | heritage       one group each
    any ref:<registry> tag, for example ref:WDPA               ONE group "ref"
    name:si, name:ta, name:en                                  ONE group "translation" (translations of one name are
                                                               not independent evidence)
  strong = two or more groups.   weak = exactly one group.
  `area=yes` alone is not an identifier. Named areas without an identifier are excluded and counted.
  Locality polygons (place=*) and administrative or time-zone boundaries are excluded structurally and counted:
  a province polygon "contains" every point inside it, and locality is GeoNames' job.
  Size: --max-named-area-km2 is configurable and DISABLED by default (see the Phase 2A report for the evidence).

PLACE NODES
  place=* nodes are kept only for city, town, village, hamlet, suburb, neighbourhood, quarter, locality,
  isolated_dwelling, farm. Any other value is excluded and counted by value (a node that also carries another
  recognised category, for example a school, keeps that category). A Latin-script place name of one or two
  letters is excluded.
"""
import argparse
import collections
import json
import math
import os
import random
import re
import sys
import time

import osmium

# ---- category definitions (see the Phase 1 plan) ----
STREET = {'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'trunk', 'motorway'}
STREET_MINOR = {'service', 'track', 'pedestrian'}
# Excluded highway values: furniture and transport stops, never named places.
HIGHWAY_EXCLUDED = {'bus_stop', 'platform', 'street_lamp', 'crossing', 'traffic_signals', 'stop', 'give_way', 'milestone',
                    'turning_circle', 'turning_loop', 'mini_roundabout', 'motorway_junction', 'passing_place', 'speed_camera',
                    'elevator', 'services', 'rest_area', 'footway', 'path', 'cycleway', 'steps', 'bridleway', 'corridor', 'proposed',
                    'construction', 'raceway', 'busway', 'road', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link',
                    'motorway_link'}
INSTITUTION = {'university', 'college', 'school', 'hospital', 'clinic', 'doctors', 'place_of_worship', 'marketplace', 'bank',
               'police', 'post_office', 'townhall', 'library'}
# Street furniture and similar: excluded from `amenity_other`.
AMENITY_FURNITURE = {'bench', 'waste_basket', 'waste_disposal', 'bicycle_parking', 'bicycle_repair_station', 'parking', 'parking_space',
                     'parking_entrance', 'motorcycle_parking', 'drinking_water', 'vending_machine', 'atm', 'post_box', 'shelter',
                     'telephone', 'clock', 'recycling', 'charging_station', 'toilets', 'bbq', 'grave_yard', 'give_box', 'loading_dock',
                     'lounger', 'public_bookcase', 'hunting_stand', 'kneipp_water_cure', 'water_point', 'watering_place', 'sanitary_dump_station',
                     'taxi', 'bus_station', 'ferry_terminal', 'device_charging_station', 'fountain', 'smoking_area', 'table', 'trolley_bay',
                     'photo_booth', 'ticket_validator', 'bicycle_rental', 'bureau_de_change', 'payment_terminal', 'vacuum_cleaner'}
LANDMARK_KEYS = ('tourism', 'historic', 'leisure')
TOURISM_EXCLUDED = {'information', 'picnic_site', 'camp_pitch', 'caravan_site'}
LEISURE_EXCLUDED = {'picnic_table', 'bench', 'firepit', 'bleachers', 'fitness_station', 'dog_park', 'slipway', 'track', 'pitch', 'swimming_pool'}
AREA_KEYS = ('landuse', 'natural')
NATURAL_EXCLUDED = {'tree', 'tree_row', 'shrubbery', 'scrub', 'bare_rock', 'scree', 'sand', 'cliff', 'ridge', 'arete', 'earth_bank'}
FUNCTION_KEYS = ('amenity', 'tourism', 'historic', 'shop', 'office', 'leisure', 'craft', 'healthcare', 'man_made', 'religion')

# ---- Phase 2A: place-node whitelist (locality hints only) ----
PLACE_WHITELIST = {'city', 'town', 'village', 'hamlet', 'suburb', 'neighbourhood', 'quarter', 'locality', 'isolated_dwelling', 'farm'}

# ---- Phase 2A: named areas without a category tag ----
IDENT_TAGS = ('wikidata', 'wikipedia', 'operator', 'website', 'heritage')
IDENT_BITS = {'wikidata': 1, 'wikipedia': 2, 'operator': 4, 'website': 8, 'heritage': 16, 'ref': 32, 'translation': 64}
TRANSLATION_TAGS = ('name:si', 'name:ta', 'name:en')
REF_TAG = re.compile(r'^ref:[A-Za-z0-9_.-]+$')
REF_TAG_EXCLUDED = {'ref:name', 'ref:left', 'ref:right', 'ref:colour', 'ref:color'}
ADMIN_BOUNDARY_VALUES = {'administrative', 'timezone'}

# ---- name quality filter ----
JUNK_NAMES = {'abcd', 'abc', 'abcde', 'test', 'unknown', 'noname', 'no name', 'n/a', 'na', 'xxx', 'asdf', 'qwerty', 'none', 'null',
              'untitled', 'new', 'building', 'house', 'temp', 'tbd', 'todo', 'fixme', 'yes', 'no'}
RE_DIGITS_PUNCT = re.compile(r'^[\W\d_]+$', re.UNICODE)
RE_ROUTE_REF = re.compile(r'^[A-Za-z]{1,3}\s?-?\d{1,4}[A-Za-z]?$')
RE_REPEAT = re.compile(r'^(.)\1{2,}$')
RE_LATIN_LETTER = re.compile(r'^[A-Za-zÀ-ɏ]$')


def name_quality(tags, name):
    """Returns None when the name is usable, otherwise the reason it is excluded."""
    text = name.strip()
    letters = [c for c in text if c.isalpha()]
    if RE_DIGITS_PUNCT.match(text):
        return 'name_digits_or_punctuation'
    if len(letters) < 2:
        return 'name_too_short'
    if text.lower() in JUNK_NAMES or RE_REPEAT.match(text.lower()):
        return 'name_junk'
    if tags.get('ref') and text.strip().lower() == tags['ref'].strip().lower():
        return 'name_equals_ref'
    if RE_ROUTE_REF.match(text):
        return 'name_route_number_pattern'
    return None


def is_latin_one_or_two_letters(name):
    """True for a name whose letters are all Latin-script and number one or two (for example "AB")."""
    letters = [c for c in name if c.isalpha()]
    return 0 < len(letters) <= 2 and all(RE_LATIN_LETTER.match(c) for c in letters)


def ring_area_m2(coords):
    """Planar area (m2) of a ring [[lon, lat], ...]. Only used to MEASURE size, never for geometry."""
    lat0 = sum(c[1] for c in coords) / len(coords)
    kx, ky = 111320.0 * math.cos(math.radians(lat0)), 111320.0
    total = 0.0
    for i in range(len(coords)):
        x1, y1 = coords[i][0] * kx, coords[i][1] * ky
        x2, y2 = coords[(i + 1) % len(coords)][0] * kx, coords[(i + 1) % len(coords)][1] * ky
        total += x1 * y2 - x2 * y1
    return abs(total) / 2


def named_area_decision(tags, single_identifier='weak'):
    """Decides whether a named area with NO recognised category is kept as class `area`, sub `named_area`.

    Returns (kept, exclusion_reason, strength, strength_reason, groups, idmask).
    Tests in order: locality / administrative / time-zone polygon, name quality, identifiers.
    The size check needs the geometry and is made by the caller.
    """
    if tags.get('place'):
        return False, 'place_tagged_area', None, None, [], 0
    if tags.get('boundary') in ADMIN_BOUNDARY_VALUES or tags.get('admin_level'):
        return False, 'administrative_boundary_or_timezone', None, None, [], 0
    q = name_quality(tags, tags['name'])
    if q:
        return False, 'name_quality:' + q, None, None, [], 0
    groups = [k for k in IDENT_TAGS if (tags.get(k) or '').strip()]
    if any(REF_TAG.match(k) and k not in REF_TAG_EXCLUDED and (v or '').strip() for k, v in tags.items()):
        groups.append('ref')
    if any((tags.get(k) or '').strip() for k in TRANSLATION_TAGS):
        groups.append('translation')
    if not groups:
        return False, 'no_meaningful_identifier', None, None, [], 0
    mask = 0
    for g in groups:
        mask |= IDENT_BITS[g]
    if len(groups) >= 2:
        return True, None, 'strong', 'two_or_more_independent_identifiers', groups, mask
    if groups[0] == 'translation':
        return True, None, 'weak', 'single_translation_group', groups, mask
    if single_identifier == 'exclude':
        return False, 'single_non_translation_identifier', None, None, groups, mask
    return True, None, 'weak', 'single_non_translation_identifier', groups, mask


def classify(tags, kind):
    """(cls, sub, generic, tea) for a named feature, or (None, reason, ..) when it is out of scope.

    kind: 'node' | 'line' | 'area'
    """
    place = tags.get('place')
    highway = tags.get('highway')
    amenity = tags.get('amenity')
    tea = bool(tags.get('crop') == 'tea' or tags.get('produce') == 'tea' or tags.get('product') == 'tea' or
               re.search(r'\b(tea|estate|plantation)\b', tags.get('name', ''), re.I) and (tags.get('landuse') or tags.get('place')))
    if kind == 'node' and place:
        if place in PLACE_WHITELIST:
            return 'place', place, False, False
        # An unrecognised place value: look at the other tags (place=yes together with amenity=school is still a school).
        rest = {k: v for k, v in tags.items() if k != 'place'}
        cls, sub, generic, tea2 = classify(rest, kind)
        if cls is None:
            return None, 'excluded_place_value:' + place, False, False
        return cls, sub, generic, tea2
    if highway:
        if highway in STREET and kind == 'line':
            return 'street', highway, False, False
        if highway in STREET_MINOR and kind == 'line':
            return 'street_minor', highway, False, False
        if highway in HIGHWAY_EXCLUDED or highway in STREET or highway in STREET_MINOR:
            return None, 'excluded_highway:' + highway, False, False
        return None, 'excluded_highway_other', False, False
    if tags.get('public_transport') in ('platform', 'stop_position', 'stop_area'):
        return None, 'excluded_public_transport', False, False
    if tags.get('railway') in ('station', 'halt'):
        return 'landmark', 'railway_' + tags['railway'], False, False
    if amenity in INSTITUTION:
        return 'institution', amenity, False, False
    building = tags.get('building')
    if amenity and amenity not in AMENITY_FURNITURE and not building:
        return 'amenity_other', amenity, False, False
    if tags.get('shop'):
        return 'shop', tags['shop'], False, False
    for key in LANDMARK_KEYS:
        value = tags.get(key)
        if value and not (key == 'tourism' and value in TOURISM_EXCLUDED) and not (key == 'leisure' and value in LEISURE_EXCLUDED):
            return 'landmark', key + '_' + value, False, False
    if building:
        generic = building == 'yes' and not any(tags.get(k) for k in FUNCTION_KEYS)
        return 'building', building, generic, False
    if amenity and amenity in AMENITY_FURNITURE:
        return None, 'excluded_amenity_furniture:' + amenity, False, False
    for key in AREA_KEYS:
        value = tags.get(key)
        if value and not (key == 'natural' and value in NATURAL_EXCLUDED):
            return 'area', key + '_' + value, False, tea
    if tags.get('landuse') or tags.get('natural'):
        return None, 'excluded_natural_minor', False, False
    return None, 'no_category', False, False


def r6(value):
    return round(value, 6)


def ring_coords(ring):
    return [[r6(n.lon), r6(n.lat)] for n in ring]


def percentiles(values, points=(0.5, 0.9, 0.95, 0.99)):
    if not values:
        return {}
    ordered = sorted(values)
    out = {'count': len(ordered), 'min': ordered[0], 'max': ordered[-1]}
    for p in points:
        out['p%d' % round(p * 100)] = ordered[min(len(ordered) - 1, int(len(ordered) * p))]
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--pbf', required=True)
    ap.add_argument('--out-dir', required=True)
    ap.add_argument('--limit', type=int, default=0, help='stop after this many objects (testing only)')
    ap.add_argument('--overwrite', action='store_true', help='allow writing into an out-dir that already holds extraction files')
    ap.add_argument('--max-named-area-km2', type=float, default=None,
                    help='exclude named areas larger than this many km2. DISABLED by default: the Phase 2A evidence does not justify a number.')
    ap.add_argument('--single-identifier', choices=('weak', 'exclude'), default='weak',
                    help='a named area with exactly ONE non-translation identifier: keep it as weak (default) or exclude it')
    ap.add_argument('--sample-size', type=int, default=100)
    ap.add_argument('--sample-seed', type=int, default=20261118)
    args = ap.parse_args()
    for name in ('features_raw.jsonl', 'features_filtered.jsonl', 'extract_stats.json'):
        if os.path.exists(os.path.join(args.out_dir, name)) and not args.overwrite:
            sys.exit('refusing to overwrite %s in %s (use a new directory, or --overwrite for one you created for this run)' % (name, args.out_dir))
    os.makedirs(args.out_dir, exist_ok=True)

    started = time.time()
    cap_m2 = args.max_named_area_km2 * 1e6 if args.max_named_area_km2 else None
    stats = {
        'objects_seen_after_name_filter': collections.Counter(),
        'out_of_scope': collections.Counter(),
        'out_of_scope_samples': collections.defaultdict(list),
        'kept_by_class': collections.Counter(),
        'kept_by_class_sub': collections.Counter(),
        'raw_by_class': collections.Counter(),
        'raw_by_class_sub': collections.Counter(),
        'quality_excluded': collections.Counter(),
        'quality_samples': collections.defaultdict(list),
        'geometry_by_type': collections.Counter(),
        'skipped': collections.Counter(),
        'generic_buildings_kept': 0,
        'named_buildings_non_generic_kept': 0,
        'tea_flagged_areas': 0,
    }
    named_area = {
        'rule': 'see the module docstring; single_identifier=%s; max_named_area_km2=%s' % (args.single_identifier, args.max_named_area_km2),
        'category_less_named_objects': {'area_objects': 0, 'nodes': 0},
        'excluded': collections.Counter(),
        'excluded_samples': collections.defaultdict(list),
        'kept': collections.Counter(),
        'identifier_group_frequency_kept': collections.Counter(),
        'excluded_size_samples': [],
    }
    place_stats = {
        'seen_nodes_with_place_tag': 0, 'kept_by_value': collections.Counter(), 'excluded_value': collections.Counter(),
        'excluded_value_but_kept_with_other_category': collections.Counter(), 'excluded_value_samples': collections.defaultdict(list),
        'excluded_latin_1_or_2_letters': 0, 'excluded_latin_samples': [],
        'latin_1_or_2_letters_in_other_classes_NOT_applied': 0,
    }
    kept_area_sizes = []          # m2 of retained named areas
    candidate_area_sizes = []     # m2 of named areas that passed the structural/name/identifier tests (before any size cap)
    retained_named_areas = []     # summaries for the review sample and the largest list
    relations_expected = {}       # named multipolygon/boundary relations that would be in scope
    areas_from_relations = set()
    raw_f = open(os.path.join(args.out_dir, 'features_raw.jsonl'), 'w', encoding='utf-8')
    filt_f = open(os.path.join(args.out_dir, 'features_filtered.jsonl'), 'w', encoding='utf-8')
    coverage = collections.defaultdict(collections.Counter)

    def emit(fid, cls, sub, generic, tea, tags, geoms, extra=None):
        name = tags['name']
        q = name_quality(tags, name)
        if q is None and cls == 'place':
            if is_latin_one_or_two_letters(name):
                q = 'place_name_latin_1_or_2_letters'
                place_stats['excluded_latin_1_or_2_letters'] += 1
                if len(place_stats['excluded_latin_samples']) < 15:
                    place_stats['excluded_latin_samples'].append(name)
        elif q is None and is_latin_one_or_two_letters(name):
            place_stats['latin_1_or_2_letters_in_other_classes_NOT_applied'] += 1
        stats['raw_by_class'][cls] += 1
        stats['raw_by_class_sub'][cls + ':' + sub] += 1
        for g in geoms:
            rec = {
                'id': fid, 'cls': cls, 'sub': sub, 'name': name,
                'name_en': tags.get('name:en'), 'name_si': tags.get('name:si'), 'name_ta': tags.get('name:ta'),
                'wikidata': tags.get('wikidata'), 'generic': generic, 'tea': tea, 'q': q,
                'src': 'osm', 'role': 'locality-hint' if cls == 'place' else None, 'g': g,
            }
            if extra:
                rec.update(extra)
            line = json.dumps(rec, ensure_ascii=False, separators=(',', ':')) + '\n'
            raw_f.write(line)
            if q is None:
                filt_f.write(line)
        if q is None:
            stats['kept_by_class'][cls] += 1
            stats['kept_by_class_sub'][cls + ':' + sub] += 1
            coverage[cls]['features'] += 1
            for tag, key in (('name:si', 'si'), ('name:ta', 'ta'), ('name:en', 'en')):
                if tags.get(tag):
                    coverage[cls][key] += 1
            if cls == 'building':
                stats['generic_buildings_kept' if generic else 'named_buildings_non_generic_kept'] += 1
            if tea:
                stats['tea_flagged_areas'] += 1
            for g in geoms:
                stats['geometry_by_type'][g['t']] += 1
        else:
            stats['quality_excluded'][q] += 1
            if len(stats['quality_samples'][q]) < 15:
                stats['quality_samples'][q].append(name)

    def out_of_scope(reason, name):
        stats['out_of_scope'][reason] += 1
        if len(stats['out_of_scope_samples'][reason]) < 5:
            stats['out_of_scope_samples'][reason].append(name)

    def exclude_named_area(reason, name, fid):
        named_area['excluded'][reason] += 1
        stats['out_of_scope']['no_category_area:' + reason] += 1
        if len(named_area['excluded_samples'][reason]) < 8:
            named_area['excluded_samples'][reason].append({'id': fid, 'name': name})

    processor = osmium.FileProcessor(args.pbf).with_locations().with_areas().with_filter(osmium.filter.KeyFilter('name'))
    seen = 0
    for obj in processor:
        seen += 1
        if args.limit and seen > args.limit:
            break
        tags = {k: v for k, v in obj.tags}
        name = tags.get('name')
        if not name:
            continue
        if obj.is_node():
            stats['objects_seen_after_name_filter']['node'] += 1
            place_value = tags.get('place')
            if place_value:
                place_stats['seen_nodes_with_place_tag'] += 1
            cls, sub, generic, tea = classify(tags, 'node')
            if place_value and place_value not in PLACE_WHITELIST:
                if cls is None:
                    place_stats['excluded_value'][place_value] += 1
                    if len(place_stats['excluded_value_samples'][place_value]) < 3:
                        place_stats['excluded_value_samples'][place_value].append(name)
                else:
                    place_stats['excluded_value_but_kept_with_other_category'][place_value + '->' + cls] += 1
            if cls is None:
                if sub == 'no_category':
                    named_area['category_less_named_objects']['nodes'] += 1
                out_of_scope('excluded_place_value' if sub.startswith('excluded_place_value:') else sub, name)
                continue
            if cls == 'place':
                place_stats['kept_by_value'][sub] += 1
            emit('n%d' % obj.id, cls, sub, generic, tea, tags, [{'t': 'Point', 'c': [r6(obj.location.lon), r6(obj.location.lat)]}])
        elif obj.is_way():
            stats['objects_seen_after_name_filter']['way'] += 1
            if not tags.get('highway'):
                # Polygons arrive as area objects; other named ways are out of scope.
                stats['out_of_scope']['way_not_highway_(areas_come_separately)'] += 1
                continue
            cls, sub, generic, tea = classify(tags, 'line')
            if cls is None:
                out_of_scope(sub, name)
                continue
            try:
                coords = [[r6(n.lon), r6(n.lat)] for n in obj.nodes]
            except osmium.InvalidLocationError:
                stats['skipped']['way_missing_node_locations'] += 1
                continue
            if len(coords) < 2:
                stats['skipped']['way_too_short'] += 1
                continue
            emit('w%d' % obj.id, cls, sub, generic, tea, tags, [{'t': 'LineString', 'c': coords}])
        elif obj.is_area():
            stats['objects_seen_after_name_filter']['area_from_way' if obj.from_way() else 'area_from_relation'] += 1
            cls, sub, generic, tea = classify(tags, 'area')
            fid = ('w%d' % obj.orig_id()) if obj.from_way() else ('r%d' % obj.orig_id())
            if cls is None and sub == 'no_category':
                # ---- Phase 2A: named area without a recognised category ----
                named_area['category_less_named_objects']['area_objects'] += 1
                kept, reason, strength, strength_reason, groups, mask = named_area_decision(tags, args.single_identifier)
                if not kept:
                    exclude_named_area(reason, name, fid)
                    continue
                try:
                    geoms = []
                    area_m2 = 0.0
                    for outer in obj.outer_rings():
                        holes = [ring_coords(inner) for inner in obj.inner_rings(outer)]
                        outer_c = ring_coords(outer)
                        geoms.append({'t': 'Polygon', 'c': [outer_c] + holes})
                        area_m2 += ring_area_m2(outer_c) - sum(ring_area_m2(h) for h in holes)
                except osmium.InvalidLocationError:
                    stats['skipped']['area_missing_node_locations'] += 1
                    continue
                if not geoms:
                    stats['skipped']['area_without_rings'] += 1
                    continue
                candidate_area_sizes.append(round(area_m2))
                if cap_m2 and area_m2 > cap_m2:
                    exclude_named_area('size_above_cap', name, fid)
                    if len(named_area['excluded_size_samples']) < 25:
                        named_area['excluded_size_samples'].append({'id': fid, 'name': name, 'km2': round(area_m2 / 1e6, 3)})
                    continue
                if not obj.from_way():
                    areas_from_relations.add(obj.orig_id())
                named_area['kept']['strong' if strength == 'strong' else 'weak:' + strength_reason] += 1
                for g in groups:
                    named_area['identifier_group_frequency_kept'][g] += 1
                kept_area_sizes.append(round(area_m2))
                retained_named_areas.append({
                    'id': fid, 'name': name, 'strength': strength, 'strength_reason': strength_reason, 'idents': groups,
                    'km2': round(area_m2 / 1e6, 4), 'tags': {k: v for k, v in tags.items() if k != 'source'},
                })
                stats['out_of_scope']['no_category_area:kept_as_named_area'] += 1
                emit(fid, 'area', 'named_area', False, False, tags, geoms,
                     {'strength': strength, 'strength_reason': strength_reason, 'idents': groups, 'idmask': mask, 'area_m2': round(area_m2)})
                continue
            if cls is None:
                out_of_scope(sub, name)
                continue
            if cls == 'place':
                out_of_scope('place_area', name)
                continue
            if not obj.from_way():
                areas_from_relations.add(obj.orig_id())
            try:
                geoms = []
                for outer in obj.outer_rings():
                    holes = [ring_coords(inner) for inner in obj.inner_rings(outer)]
                    geoms.append({'t': 'Polygon', 'c': [ring_coords(outer)] + holes})
            except osmium.InvalidLocationError:
                stats['skipped']['area_missing_node_locations'] += 1
                continue
            if not geoms:
                stats['skipped']['area_without_rings'] += 1
                continue
            emit(fid, cls, sub, generic, tea, tags, geoms)
        elif obj.is_relation():
            stats['objects_seen_after_name_filter']['relation'] += 1
            if tags.get('type') in ('multipolygon', 'boundary'):
                cls, sub, generic, tea = classify(tags, 'area')
                if cls is not None and cls != 'place':
                    relations_expected[obj.id] = (cls + ':' + sub, name)
                elif cls is None and sub == 'no_category':
                    kept, _, _, _, _, _ = named_area_decision(tags, args.single_identifier)
                    if kept:
                        relations_expected[obj.id] = ('area:named_area', name)
            else:
                stats['out_of_scope']['relation_not_multipolygon_or_boundary'] += 1

    raw_f.close()
    filt_f.close()
    missing = {rid: v for rid, v in relations_expected.items() if rid not in areas_from_relations}
    stats['relation_assembly'] = {
        'named_in_scope_multipolygon_or_boundary_relations': len(relations_expected),
        'assembled_into_areas': len(relations_expected) - len(missing),
        'not_assembled': len(missing),
        'not_assembled_samples': [{'relation': 'r%d' % rid, 'class_sub': v[0], 'name': v[1]} for rid, v in list(missing.items())[:25]],
        'note': 'Counted by matching named relations against the areas the assembler produced. A relation may be dropped for '
                'missing members (outside the extract), invalid geometry, or because the assembler needs a tag it does not have. '
                'Named-area relations excluded by the size cap (when one is set) are reported as not assembled here.',
    }
    named_area['category_less_named_objects']['total'] = named_area['category_less_named_objects']['area_objects'] + named_area['category_less_named_objects']['nodes']
    named_area['candidate_size_m2_distribution_before_any_cap'] = percentiles(candidate_area_sizes, (0.5, 0.75, 0.9, 0.95, 0.99))
    named_area['retained_size_m2_distribution'] = percentiles(kept_area_sizes, (0.5, 0.75, 0.9, 0.95, 0.99))
    named_area['largest_retained'] = [
        {'id': r['id'], 'name': r['name'], 'km2': r['km2'], 'strength': r['strength']}
        for r in sorted(retained_named_areas, key=lambda r: -r['km2'])[:15]]
    rng = random.Random(args.sample_seed)
    strong = [r for r in retained_named_areas if r['strength'] == 'strong']
    weak = [r for r in retained_named_areas if r['strength'] == 'weak']
    n = min(args.sample_size, len(retained_named_areas))
    n_strong = min(len(strong), round(n * len(strong) / max(1, len(retained_named_areas))))
    sample = rng.sample(strong, n_strong) + rng.sample(weak, min(len(weak), n - n_strong))
    sample.sort(key=lambda r: (r['strength'], r['id']))
    with open(os.path.join(args.out_dir, 'named_area_review_sample.json'), 'w', encoding='utf-8') as f:
        json.dump({'seed': args.sample_seed, 'retained_total': len(retained_named_areas), 'strong_total': len(strong), 'weak_total': len(weak),
                   'sample_size': len(sample), 'note': 'fewer than the requested sample size are available' if len(sample) < args.sample_size else '',
                   'sample': sample}, f, ensure_ascii=False, indent=1)
    stats['named_area'] = named_area
    stats['place_nodes'] = place_stats
    stats['language_tag_coverage_kept'] = {cls: dict(c) for cls, c in sorted(coverage.items())}
    stats['seconds'] = round(time.time() - started, 1)
    stats['objects_iterated'] = seen
    out = {k: (dict(v) if isinstance(v, (collections.Counter, collections.defaultdict)) else v) for k, v in stats.items()}
    for section in ('named_area', 'place_nodes'):
        out[section] = {k: (dict(v) if isinstance(v, (collections.Counter, collections.defaultdict)) else v) for k, v in out[section].items()}
    out['source'] = {'pbf': os.path.basename(args.pbf), 'bytes': os.path.getsize(args.pbf)}
    out['tool'] = {'python': sys.version.split()[0], 'osmium_python_binding': getattr(osmium, '__file__', '?')}
    with open(os.path.join(args.out_dir, 'extract_stats.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1, sort_keys=True)
    print('done in', out['seconds'], 's; kept by class:', json.dumps(out['kept_by_class'], sort_keys=True))


if __name__ == '__main__':
    main()
