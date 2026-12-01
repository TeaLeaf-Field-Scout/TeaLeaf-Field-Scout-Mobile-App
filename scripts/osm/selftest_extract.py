#!/usr/bin/env python3
"""
Self-test of the Phase 2A extraction RULES (no OSM data needed): place-node whitelist, Latin-name rule and
the named-area identifier rule. Run with the same virtual environment as extract_features.py (it imports
that module, which imports osmium), from any directory:

    python -B selftest_extract.py
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import extract_features as ef  # noqa: E402

failures = []


def check(label, condition):
    print(('ok   ' if condition else 'FAIL ') + label)
    if not condition:
        failures.append(label)


# ---- place nodes ----
for value in ('city', 'town', 'village', 'hamlet', 'suburb', 'neighbourhood', 'quarter', 'locality', 'isolated_dwelling', 'farm'):
    cls, sub, generic, _ = ef.classify({'name': 'Kandy', 'place': value}, 'node')
    check('whitelisted place=%s is accepted as class place' % value, cls == 'place' and sub == value and generic is False)
for value in ('country', 'region', 'island', 'islet', 'yes', 'Glenloch', 'School', 'archipelago', 'square', 'state'):
    cls, sub, _, _ = ef.classify({'name': 'Kandy', 'place': value}, 'node')
    check('place=%s is excluded' % value, cls is None and sub == 'excluded_place_value:' + value)
cls, sub, _, _ = ef.classify({'name': 'Kandy College', 'place': 'yes', 'amenity': 'school'}, 'node')
check('an unrecognised place value does not hide another recognised category (a school stays a school)', cls == 'institution' and sub == 'school')
check('Latin one-letter name is a Latin 1-2 letter name', ef.is_latin_one_or_two_letters('A'))
check('Latin two-letter name is excluded ("AB")', ef.is_latin_one_or_two_letters('AB'))
check('Latin two-letter name with accents is excluded', ef.is_latin_one_or_two_letters('Éa'))
check('a three-letter Latin name is not excluded', not ef.is_latin_one_or_two_letters('Ela'))
check('a two-letter Sinhala name is not a Latin name', not ef.is_latin_one_or_two_letters('කු'))
check('a two-letter Tamil name is not a Latin name', not ef.is_latin_one_or_two_letters('கா'))
check('digits are not letters, so "A1" counts one Latin letter', ef.is_latin_one_or_two_letters('A1'))
check('a normal place name passes the name-quality filter', ef.name_quality({}, 'Katubedda') is None)
check('a route number still fails the name-quality filter', ef.name_quality({}, '255') == 'name_digits_or_punctuation')
check('junk name still fails the name-quality filter', ef.name_quality({}, 'abcd') == 'name_junk')


# ---- named areas ----
def decide(tags, single='weak'):
    tags = dict({'name': 'Some Place'}, **tags)
    kept, reason, strength, strength_reason, groups, mask = ef.named_area_decision(tags, single)
    return kept, reason, strength, strength_reason, groups, mask


check('area=yes alone does not qualify', decide({'area': 'yes'})[:2] == (False, 'no_meaningful_identifier'))
check('no identifier at all is excluded and counted', decide({})[:2] == (False, 'no_meaningful_identifier'))
k, _, s, why, groups, _ = decide({'wikidata': 'Q1', 'wikipedia': 'en:X'})
check('wikidata + wikipedia are two independent identifiers: strong', k and s == 'strong' and groups == ['wikidata', 'wikipedia'])
k, _, s, why, groups, _ = decide({'name:si': 'x', 'name:ta': 'y', 'name:en': 'z'})
check('name:si + name:ta + name:en are ONE group: weak, not strong', k and s == 'weak' and why == 'single_translation_group' and groups == ['translation'])
k, _, s, why, _, _ = decide({'name:ta': 'y'})
check('a single translation tag alone is weak', k and s == 'weak' and why == 'single_translation_group')
k, _, s, why, _, _ = decide({'wikidata': 'Q1'})
check('a single non-translation identifier is weak (interpretation, reported separately)', k and s == 'weak' and why == 'single_non_translation_identifier')
check('--single-identifier exclude removes it', decide({'wikidata': 'Q1'}, 'exclude')[:2] == (False, 'single_non_translation_identifier'))
k, _, s, _, groups, mask = decide({'operator': 'Ministry', 'website': 'http://x'})
check('operator + website: strong, mask 4 + 8', k and s == 'strong' and mask == 12)
k, _, s, _, groups, mask = decide({'ref:WDPA': '1234', 'operator': 'DWC'})
check('ref:* registry tag counts as one group (ref + operator = strong)', k and s == 'strong' and 'ref' in groups and mask == 36)
k, _, s, why, groups, _ = decide({'ref:WDPA': '1', 'ref:WHC': '2'})
check('several ref:* tags are still ONE group: weak', k and s == 'weak' and groups == ['ref'])
check('ref:name is not an official reference code', decide({'ref:name': 'x'})[:2] == (False, 'no_meaningful_identifier'))
check('a bare ref tag is not a ref:* registry code', decide({'ref': '12'})[:2] == (False, 'no_meaningful_identifier'))
check('heritage counts as an identifier', decide({'heritage': '4'})[2] == 'weak')
check('a place-tagged polygon is excluded structurally', decide({'place': 'village', 'wikidata': 'Q1', 'wikipedia': 'en:X'})[:2] == (False, 'place_tagged_area'))
check('an administrative boundary is excluded structurally', decide({'boundary': 'administrative', 'wikidata': 'Q1', 'wikipedia': 'en:X'})[:2] == (False, 'administrative_boundary_or_timezone'))
check('a time-zone polygon is excluded structurally', decide({'boundary': 'timezone', 'wikidata': 'Q1'})[:2] == (False, 'administrative_boundary_or_timezone'))
check('admin_level alone excludes structurally', decide({'admin_level': '4', 'wikidata': 'Q1'})[:2] == (False, 'administrative_boundary_or_timezone'))
check('a national park (boundary=national_park) is NOT excluded structurally', decide({'boundary': 'national_park', 'wikidata': 'Q1', 'wikipedia': 'en:X'})[2] == 'strong')
check('a junk name fails first even with identifiers', decide({'name': 'abcd', 'wikidata': 'Q1', 'wikipedia': 'en:X'})[:2] == (False, 'name_quality:name_junk'))
check('a route-number name fails the name-quality filter', decide({'name': '255', 'wikidata': 'Q1'})[:2] == (False, 'name_quality:name_digits_or_punctuation'))
# classification: only category-less objects reach the named-area rule
check('a building with identifiers is still a building (never a named area)', ef.classify({'name': 'X', 'building': 'yes', 'wikidata': 'Q1', 'wikipedia': 'en:X'}, 'area')[:2] == ('building', 'yes'))
check('a generic building is flagged generic', ef.classify({'name': 'X', 'building': 'yes'}, 'area')[2] is True)
check('a category-less area reaches the named-area rule', ef.classify({'name': 'X', 'area': 'yes', 'wikidata': 'Q1'}, 'area')[:2] == (None, 'no_category'))
check('a bus stop stays excluded', ef.classify({'name': 'X', 'highway': 'bus_stop'}, 'node')[:2] == (None, 'excluded_highway:bus_stop'))

print('\n%d failures' % len(failures))
sys.exit(1 if failures else 0)
