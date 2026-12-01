/**
 * Password requirement rules (requirements v1.3 section C2).
 *
 * PURE UI VALIDATION ONLY. This is the client-side checklist the worker sees
 * while typing. It is NOT an approved Identity/Auth password policy and it is
 * not a security boundary: the real policy and its enforcement belong to the
 * Identity/Auth owner. Nothing here claims they match.
 *
 * Rules (approved for Milestone 1):
 * 1. At least 12 characters.
 * 2. At least one uppercase ASCII letter (A-Z).
 * 3. At least one lowercase ASCII letter (a-z).
 * 4. At least one ASCII digit (0-9).
 * 5. At least one ASCII punctuation or symbol character. Whitespace never
 *    counts, and neither do letters or digits from other scripts.
 *
 * The password is only ever read here; it is never stored or logged.
 */

export const PASSWORD_MIN_LENGTH = 12;

export const PASSWORD_RULE_IDS = [
  'minLength',
  'uppercase',
  'lowercase',
  'digit',
  'special',
] as const;

export type PasswordRuleId = (typeof PASSWORD_RULE_IDS)[number];

export type PasswordRuleResults = Record<PasswordRuleId, boolean>;

export interface PasswordEvaluation {
  /** Whether each individual rule is currently satisfied. */
  results: PasswordRuleResults;
  /** How many rules are satisfied, 0 to 5. */
  metCount: number;
  /** Always 5 (the number of rules). */
  total: number;
  /** True only when all five rules pass. */
  allMet: boolean;
}

const UPPERCASE = /[A-Z]/;
const LOWERCASE = /[a-z]/;
const DIGIT = /[0-9]/;
/**
 * ASCII punctuation and symbols: 0x21-0x2F, 0x3A-0x40, 0x5B-0x60, 0x7B-0x7E.
 * Space (0x20), control characters and every non-ASCII character are excluded.
 */
const SPECIAL = /[!-/:-@[-`{-~]/;

/** Characters (Unicode code points, not UTF-16 units), so an emoji counts once. */
function characterCount(value: string): number {
  return Array.from(value).length;
}

export function evaluatePasswordRules(password: string): PasswordEvaluation {
  const results: PasswordRuleResults = {
    minLength: characterCount(password) >= PASSWORD_MIN_LENGTH,
    uppercase: UPPERCASE.test(password),
    lowercase: LOWERCASE.test(password),
    digit: DIGIT.test(password),
    special: SPECIAL.test(password),
  };
  const metCount = PASSWORD_RULE_IDS.filter(id => results[id]).length;
  return {
    results,
    metCount,
    total: PASSWORD_RULE_IDS.length,
    allMet: metCount === PASSWORD_RULE_IDS.length,
  };
}
