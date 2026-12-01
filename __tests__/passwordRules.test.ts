/**
 * @format
 */

import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULE_IDS,
  evaluatePasswordRules,
} from '../src/features/auth/passwordRules';

/** A password that satisfies every rule except the one under test is built from these. */
const lengthOk = (extra: string) => `${extra}${'x'.repeat(Math.max(0, 12 - extra.length))}`;

describe('password rules (UI validation only)', () => {
  test('there are exactly five rules and a 12-character minimum', () => {
    expect(PASSWORD_RULE_IDS).toEqual(['minLength', 'uppercase', 'lowercase', 'digit', 'special']);
    expect(PASSWORD_MIN_LENGTH).toBe(12);
  });

  test('an empty password meets nothing', () => {
    const e = evaluatePasswordRules('');
    expect(e.metCount).toBe(0);
    expect(e.total).toBe(5);
    expect(e.allMet).toBe(false);
    expect(Object.values(e.results).every(v => v === false)).toBe(true);
  });

  describe('rule 1: at least 12 characters', () => {
    test('11 characters fail, 12 pass', () => {
      expect(evaluatePasswordRules('x'.repeat(11)).results.minLength).toBe(false);
      expect(evaluatePasswordRules('x'.repeat(12)).results.minLength).toBe(true);
      expect(evaluatePasswordRules('x'.repeat(40)).results.minLength).toBe(true);
    });

    test('Sinhala and Tamil characters count toward the length', () => {
      expect(evaluatePasswordRules('සිංහල'.repeat(3)).results.minLength).toBe(true);
      expect(evaluatePasswordRules('தமிழ்'.repeat(4)).results.minLength).toBe(true);
    });

    test('an emoji counts as one character, not two', () => {
      expect(evaluatePasswordRules('😀'.repeat(11)).results.minLength).toBe(false);
      expect(evaluatePasswordRules('😀'.repeat(12)).results.minLength).toBe(true);
    });

    test('spaces count toward the length', () => {
      expect(evaluatePasswordRules(' '.repeat(12)).results.minLength).toBe(true);
    });
  });

  describe('rule 2: an uppercase ASCII letter', () => {
    test('A and Z pass, lowercase and digits do not', () => {
      expect(evaluatePasswordRules('A').results.uppercase).toBe(true);
      expect(evaluatePasswordRules('Z').results.uppercase).toBe(true);
      expect(evaluatePasswordRules('abc123').results.uppercase).toBe(false);
    });

    test('non-ASCII uppercase letters do not count', () => {
      for (const ch of ['É', 'Ñ', 'Ω', 'Ж', 'Ａ']) {
        expect(evaluatePasswordRules(ch).results.uppercase).toBe(false);
      }
    });
  });

  describe('rule 3: a lowercase ASCII letter', () => {
    test('a and z pass, uppercase and digits do not', () => {
      expect(evaluatePasswordRules('a').results.lowercase).toBe(true);
      expect(evaluatePasswordRules('z').results.lowercase).toBe(true);
      expect(evaluatePasswordRules('ABC123').results.lowercase).toBe(false);
    });

    test('non-ASCII lowercase letters do not count', () => {
      for (const ch of ['é', 'ñ', 'ω', 'ж', 'ａ', 'ß']) {
        expect(evaluatePasswordRules(ch).results.lowercase).toBe(false);
      }
    });
  });

  describe('rule 4: an ASCII digit', () => {
    test('0 and 9 pass, letters do not', () => {
      expect(evaluatePasswordRules('0').results.digit).toBe(true);
      expect(evaluatePasswordRules('9').results.digit).toBe(true);
      expect(evaluatePasswordRules('abcXYZ').results.digit).toBe(false);
    });

    test('digits from other scripts and full-width digits do not count', () => {
      for (const ch of ['٣', '३', '௩', '෩', '３']) {
        expect(evaluatePasswordRules(ch).results.digit).toBe(false);
      }
    });
  });

  describe('rule 5: an ASCII punctuation or symbol character, never whitespace', () => {
    const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(0x20 + i));
    const specials = ascii.filter(ch => !/[A-Za-z0-9 ]/.test(ch));

    test('there are 32 ASCII punctuation and symbol characters, and each one passes', () => {
      expect(specials).toHaveLength(32);
      for (const ch of specials) {
        expect(evaluatePasswordRules(ch).results.special).toBe(true);
      }
    });

    test('the documented examples ! @ # $ % pass', () => {
      for (const ch of ['!', '@', '#', '$', '%']) {
        expect(evaluatePasswordRules(ch).results.special).toBe(true);
      }
    });

    test('letters and digits are not special characters', () => {
      for (const ch of ascii.filter(c => /[A-Za-z0-9]/.test(c))) {
        expect(evaluatePasswordRules(ch).results.special).toBe(false);
      }
    });

    test('whitespace never counts, in any form', () => {
      for (const ws of [' ', '\t', '\n', '\r', ' ', ' ', '　', '   ']) {
        expect(evaluatePasswordRules(ws).results.special).toBe(false);
      }
    });

    test('a space inside an otherwise special-free password does not satisfy the rule', () => {
      expect(evaluatePasswordRules('Passw0rd with spaces').results.special).toBe(false);
    });

    test('non-ASCII symbols and punctuation do not count', () => {
      for (const ch of ['€', '£', '©', '°', '“', '—', '…', '。', '₹', '😀']) {
        expect(evaluatePasswordRules(ch).results.special).toBe(false);
      }
    });

    test('control characters do not count', () => {
      expect(evaluatePasswordRules('\u0000').results.special).toBe(false);
      expect(evaluatePasswordRules('\u007f').results.special).toBe(false);
    });
  });

  describe('counts and the all-met state', () => {
    test('each rule adds exactly one to the count, 0 to 5', () => {
      const steps = ['', 'a', 'aA', 'aA1', 'aA1!', 'aA1!xxxxxxxx'];
      steps.forEach((password, index) => {
        const e = evaluatePasswordRules(password);
        expect(e.metCount).toBe(index);
        expect(e.allMet).toBe(index === 5);
      });
    });

    test('allMet is true only when all five rules pass', () => {
      expect(evaluatePasswordRules('Abcdefgh1!xy').allMet).toBe(true);
      // Each of these misses exactly one rule.
      const missing: Record<string, string> = {
        minLength: 'Abc1!',
        uppercase: 'abcdefgh1!xy',
        lowercase: 'ABCDEFGH1!XY',
        digit: 'Abcdefghi!xy',
        special: 'Abcdefgh1xyz',
      };
      for (const [rule, password] of Object.entries(missing)) {
        const e = evaluatePasswordRules(password);
        expect(e.results[rule as keyof typeof e.results]).toBe(false);
        expect(e.metCount).toBe(4);
        expect(e.allMet).toBe(false);
      }
    });

    test('the result for one rule does not depend on the others', () => {
      expect(evaluatePasswordRules(lengthOk('')).results).toEqual({
        minLength: true,
        uppercase: false,
        lowercase: true,
        digit: false,
        special: false,
      });
    });

    test('evaluating twice gives equal results and does not change the input', () => {
      const password = 'Abcdefgh1!xy';
      expect(evaluatePasswordRules(password)).toEqual(evaluatePasswordRules(password));
      expect(password).toBe('Abcdefgh1!xy');
    });
  });
});
