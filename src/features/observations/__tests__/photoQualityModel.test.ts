/**
 * @format
 *
 * Step 3, Image Quality Check, phase 3: the presentation RULES (pure) and the LOCALIZATION of the whole quality review. The
 * translation tests enumerate every key the screens can ask for, in all three languages.
 */
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import {
  CRITERIA_ORDER,
  KNOWN_REASONS,
  OUTCOME_ACTIONS,
  STATUS_ICON,
  STATUS_TONE,
  actionHintKey,
  actionLabelKey,
  criterionLabelKey,
  outcomeBodyKey,
  outcomeHeadingKey,
  reasonKey,
  reviewKindOf,
  statusLabelKey,
  statusSpokenKey,
  valueText,
} from '../camera/quality/photoQualityModel';
import type { DisplayStatus, ReviewAction } from '../camera/quality/photoQualityModel';
import { QUALITY_CRITERIA, QUALITY_OUTCOMES } from '../camera/quality/photoQualityTypes';
import type { CriterionResult, QualityReason } from '../camera/quality/photoQualityTypes';

type Tree = { [key: string]: string | Tree };
const LOCALES = { en, si, ta } as const;
const flatten = (tree: Tree, prefix = ''): Record<string, string> =>
  Object.entries(tree).reduce<Record<string, string>>((out, [key, value]) => {
    if (typeof value === 'string') out[`${prefix}${key}`] = value;
    else Object.assign(out, flatten(value, `${prefix}${key}.`));
    return out;
  }, {});
const namespaceOf = (lang: keyof typeof LOCALES) => flatten((LOCALES[lang] as unknown as { photoQuality: Tree }).photoQuality, 'photoQuality.');

const STATUSES: DisplayStatus[] = ['passed', 'needsImprovement', 'failed', 'unableToCheck', 'running', 'waiting'];
const ACTIONS: ReviewAction[] = ['usePhoto', 'usePhotoAnyway', 'keepAnyway', 'retake', 'retry', 'continueWithout'];
const ALL_REASONS: QualityReason[] = ['ok', 'soft', 'blurry', 'dim', 'dark', 'bright', 'overexposed', 'small', 'tooSmall', 'invalidFile', 'unreadable', 'missing'];

/** Every key (plural keys by their base) the quality screens can ask for. */
function usedKeys(): Set<string> {
  const keys = new Set<string>();
  for (const status of STATUSES) {
    keys.add(statusLabelKey(status));
    keys.add(statusSpokenKey(status));
  }
  for (const outcome of QUALITY_OUTCOMES) {
    keys.add(outcomeHeadingKey(outcome));
    keys.add(outcomeBodyKey(outcome));
  }
  for (const criterion of QUALITY_CRITERIA) {
    keys.add(criterionLabelKey(criterion));
    for (const reason of ALL_REASONS) keys.add(reasonKey(criterion, reason));
  }
  for (const action of ACTIONS) {
    keys.add(actionLabelKey(action));
    keys.add(actionHintKey(action));
  }
  keys.add('photoQuality.values.resolution');
  keys.add('photoQuality.values.lighting');
  // Strings the views ask for directly.
  for (const key of [
    'checking.title', 'checking.heading', 'checking.running', 'checking.listTitle', 'checking.photo', 'checking.progress', 'checking.spinner',
    'checking.cancel', 'checking.cancelHint', 'checking.rowLabel',
    'review.title', 'review.reviewed', 'review.checkingThis', 'review.checkingThisHint', 'review.criteriaTitle', 'review.criteriaNote',
    'confirm.override.title', 'confirm.override.body', 'confirm.override.confirm', 'confirm.override.cancel',
    'confirm.acknowledge.title', 'confirm.acknowledge.body', 'confirm.acknowledge.confirm', 'confirm.acknowledge.cancel',
    'complete.title', 'complete.heading', 'complete.body', 'complete.summaryTitle', 'complete.passed', 'complete.needsImprovement',
    'complete.failed', 'complete.unableToCheck', 'complete.keptAfterFailure', 'complete.continuedUnchecked', 'complete.continue', 'complete.continueHint',
    'gallery.progress', 'gallery.checkHint', 'gate.required', 'gate.action', 'gate.hint', 'why', 'info',
  ]) {
    keys.add(`photoQuality.${key}`);
  }
  return keys;
}

const PLURAL_BASES = ['photoQuality.checking.heading', 'photoQuality.complete.heading'];
const baseOf = (key: string) => key.replace(/_(one|other)$/, '');

describe('status presentation', () => {
  test('every status has a tone, an icon and its own label, so a status is never told by colour alone', () => {
    for (const status of STATUSES) {
      expect(STATUS_TONE[status]).toBeDefined();
      expect(STATUS_ICON[status]).toBeDefined();
      expect(statusLabelKey(status)).toMatch(/^photoQuality\.status\./);
    }
    expect(new Set(STATUSES.map(s => STATUS_ICON[s])).size).toBeGreaterThanOrEqual(4);
  });

  test('the four outcomes use four different icons and tones, and Passed is never the tone of a failure or an unknown', () => {
    const outcomes = [...QUALITY_OUTCOMES];
    expect(new Set(outcomes.map(o => STATUS_ICON[o])).size).toBe(4);
    expect(new Set(outcomes.map(o => STATUS_TONE[o])).size).toBe(4);
    expect(STATUS_TONE.unableToCheck).not.toBe(STATUS_TONE.passed);
  });
});

describe('criteria and reasons', () => {
  test('only the four approved criteria, in a fixed order, and no Leaf Coverage or Disease Visibility', () => {
    expect([...CRITERIA_ORDER]).toEqual(['sharpness', 'lighting', 'resolution', 'fileValidity']);
    const all = JSON.stringify(namespaceOf('en')).toLowerCase();
    expect(all).not.toMatch(/leaf coverage|disease visibility|coverage/);
  });

  test('every reason a criterion can really report has its own sentence', () => {
    for (const criterion of QUALITY_CRITERIA) {
      for (const reason of KNOWN_REASONS[criterion]) {
        expect(reasonKey(criterion, reason)).toBe(`photoQuality.reasons.${criterion}.${reason}`);
        expect(namespaceOf('en')[reasonKey(criterion, reason)]).toEqual(expect.any(String));
      }
    }
  });

  test('a reason a criterion cannot have, and the codes for a check that did not run, read as "could not be measured"', () => {
    expect(reasonKey('sharpness', 'unreadable')).toBe('photoQuality.reasons.unmeasured');
    expect(reasonKey('lighting', 'missing')).toBe('photoQuality.reasons.unmeasured');
    expect(reasonKey('fileValidity', 'missing')).toBe('photoQuality.reasons.unmeasured');
    expect(reasonKey('resolution', 'blurry')).toBe('photoQuality.reasons.unmeasured');
  });
});

describe('measured values', () => {
  const result = (criterion: CriterionResult['criterion'], value: number | null): CriterionResult => ({ criterion, outcome: 'passed', reason: 'ok', value });

  test('resolution shows the smaller side in pixels and lighting shows a percentage of full brightness', () => {
    expect(valueText(result('resolution', 1088))).toEqual({ key: 'photoQuality.values.resolution', params: { pixels: 1088 } });
    expect(valueText(result('lighting', 127.5))).toEqual({ key: 'photoQuality.values.lighting', params: { percent: 50 } });
    expect(valueText(result('lighting', 255))?.params.percent).toBe(100);
    expect(valueText(result('lighting', 0))?.params.percent).toBe(0);
  });

  test('sharpness and file validity show no number (it would mean nothing to a worker), and an unmeasured value shows nothing', () => {
    expect(valueText(result('sharpness', 42))).toBeNull();
    expect(valueText(result('fileValidity', null))).toBeNull();
    expect(valueText(result('resolution', null))).toBeNull();
    expect(valueText(result('lighting', Number.NaN))).toBeNull();
  });
});

describe('the actions each outcome allows', () => {
  test('Passed: use or retake', () => {
    expect(OUTCOME_ACTIONS.passed).toEqual({ primary: 'usePhoto', others: ['retake'], confirmation: null });
  });

  test('Needs Improvement: retake is recommended (primary) and the photo may still be used, with no extra confirmation', () => {
    expect(OUTCOME_ACTIONS.needsImprovement).toEqual({ primary: 'retake', others: ['usePhotoAnyway'], confirmation: null });
  });

  test('Failed: retake is recommended and keeping the photo needs an explicit override confirmation', () => {
    expect(OUTCOME_ACTIONS.failed).toEqual({ primary: 'retake', others: ['keepAnyway'], confirmation: 'override' });
  });

  test('Unable to Check: retry first, then retake, and continuing needs an explicit acknowledgement', () => {
    expect(OUTCOME_ACTIONS.unableToCheck).toEqual({ primary: 'retry', others: ['retake', 'continueWithout'], confirmation: 'acknowledge' });
  });

  test('no outcome offers a plain "use" for a failed or unchecked photo, and none offers deletion', () => {
    expect(OUTCOME_ACTIONS.failed.others).not.toContain('usePhoto');
    expect(OUTCOME_ACTIONS.unableToCheck.others).not.toContain('usePhoto');
    for (const outcome of QUALITY_OUTCOMES) {
      const all = [OUTCOME_ACTIONS[outcome].primary, ...OUTCOME_ACTIONS[outcome].others] as string[];
      expect(all.some(action => /remove|delete|discard/i.test(action))).toBe(false);
    }
  });

  test('each decision action records the decision its outcome allows', () => {
    expect(reviewKindOf('usePhoto')).toBe('used');
    expect(reviewKindOf('usePhotoAnyway')).toBe('used');
    expect(reviewKindOf('keepAnyway')).toBe('overridden');
    expect(reviewKindOf('continueWithout')).toBe('acknowledged');
    expect(reviewKindOf('retake')).toBeNull();
    expect(reviewKindOf('retry')).toBeNull();
  });
});

describe('localization of the quality review', () => {
  test.each(['en', 'si', 'ta'] as const)('%s defines every key the screens use, and no key is dead', lang => {
    const defined = new Set(Object.keys(namespaceOf(lang)).map(baseOf));
    const used = usedKeys();
    const missing = [...used].filter(key => !defined.has(key));
    const dead = [...defined].filter(key => !used.has(key));
    expect({ missing, dead }).toEqual({ missing: [], dead: [] });
  });

  test('the three languages have exactly the same keys', () => {
    const keys = (lang: keyof typeof LOCALES) => Object.keys(namespaceOf(lang)).sort();
    expect(keys('si')).toEqual(keys('en'));
    expect(keys('ta')).toEqual(keys('en'));
  });

  test('plural headings define both forms in every language', () => {
    for (const lang of ['en', 'si', 'ta'] as const) {
      const flat = namespaceOf(lang);
      for (const base of PLURAL_BASES) {
        expect(flat[`${base}_one`]).toEqual(expect.any(String));
        expect(flat[`${base}_other`]).toEqual(expect.any(String));
      }
    }
  });

  test('every translation keeps the same placeholders as the English string', () => {
    const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort();
    const english = namespaceOf('en');
    for (const lang of ['si', 'ta'] as const) {
      const other = namespaceOf(lang);
      for (const [key, text] of Object.entries(english)) {
        expect([key, placeholders(other[key])]).toEqual([key, placeholders(text)]);
      }
    }
  });

  test.each(['en', 'si', 'ta'] as const)('%s: no string is empty and none exposes an internal code name', lang => {
    for (const [key, text] of Object.entries(namespaceOf(lang))) {
      expect([key, text.trim().length > 0]).toEqual([key, true]);
      // Internal names are camelCase identifiers (for example overexposed, unableToCheck, fileValidity) or snake/code words.
      expect([key, /\b[a-z]+[A-Z][A-Za-z]*\b/.test(text)]).toEqual([key, false]);
      expect([key, /unreadable|invalidFile|tooSmall|unmeasured/.test(text)]).toEqual([key, false]);
    }
  });

  test('Sinhala and Tamil are real translations, not copies of the English text', () => {
    const english = namespaceOf('en');
    for (const lang of ['si', 'ta'] as const) {
      const other = namespaceOf(lang);
      const same = Object.keys(english).filter(key => other[key] === english[key] && /[A-Za-z]{4,}/.test(english[key].replace(/\{\{\w+\}\}/g, '')));
      expect(same).toEqual([]);
    }
  });

  test('the review never claims to assess disease, and states that it is a technical check only', () => {
    expect(namespaceOf('en')['photoQuality.review.criteriaNote']).toMatch(/does not identify or diagnose any disease/);
    const texts = Object.values(namespaceOf('en')).join(' ').toLowerCase();
    expect(texts).not.toMatch(/validated|calibrated|scientifically|production-ready/);
  });
});
