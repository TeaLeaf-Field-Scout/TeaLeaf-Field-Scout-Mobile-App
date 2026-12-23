/** @format */
import { classifyFailure } from '../src/services/api/apiErrors';
import { mapChainFailure } from '../src/features/observations/submit/submitErrors';
import type { ChainFailure } from '../src/services/api/p0Chain';
import en from '../src/i18n/locales/en.json';

const api = (status: number, code: string): ChainFailure => ({ kind: 'api', failure: classifyFailure(status, { code }, {}) });
const local = (reason: string): ChainFailure => ({ kind: 'local', reason });
const get = (path: string): unknown => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);

describe('mapChainFailure', () => {
  it.each([
    ['401 session invalid', api(401, 'auth.session_invalid'), 'signIn', false],
    ['403 device revoked', api(403, 'auth.device_revoked'), 'signIn', false],
    ['403 forbidden', api(403, 'auth.forbidden'), 'notAllowed', false],
    ['no session (not sent)', { kind: 'api', failure: { class: 'notSent', code: 'no_session' } } as ChainFailure, 'signIn', false],
    ['no base URL (not sent)', { kind: 'api', failure: { class: 'notSent', code: 'api_unavailable' } } as ChainFailure, 'unavailable', false],
    ['422 validation', api(422, 'validation_failed'), 'fix', true],
    ['422 incomplete', api(422, 'submission_incomplete'), 'fix', true],
    ['413 too large', api(413, 'payload_too_large'), 'fix', true],
    ['410 expired', api(410, 'submission_expired'), 'conflict', false],
    ['422 quarantined', api(422, 'submission_quarantined'), 'conflict', false],
    ['409 already finalized', api(409, 'submission_already_finalized'), 'conflict', false],
    ['409 generation stale', api(409, 'submission_generation_stale'), 'conflict', false],
    ['503', api(503, 'service_unavailable'), 'tryAgain', true],
    ['network', { kind: 'api', failure: { class: 'retryable', code: 'network_error' } } as ChainFailure, 'tryAgain', true],
    ['timeout', { kind: 'api', failure: { class: 'retryable', code: 'timeout' } } as ChainFailure, 'tryAgain', true],
    ['receipt unreadable after upload', { kind: 'receipt', failure: classifyFailure(503, { code: 'x' }, {}) } as ChainFailure, 'tryAgain', true],
    ['receipt mismatch', { kind: 'mismatch' } as ChainFailure, 'verify', true],
    ['local: no device fix', local('locationNotDeviceFix'), 'fix', true],
    ['local: photo count', local('photoCount'), 'fix', true],
    ['local: file missing', local('file_missing'), 'fix', true],
    ['local: hash unavailable', local('hash_unavailable'), 'fix', true],
    ['local: answer inconsistent', local('answer_inconsistent'), 'verify', true],
    ['no typed failure', undefined, 'verify', true],
  ])('%s -> %s (retry %s)', (_name, failure, kind, canRetry) => {
    const out = mapChainFailure('upload', failure as ChainFailure | undefined);
    expect(out.kind).toBe(kind);
    expect(out.canRetry).toBe(canRetry);
    expect(out.step).toBe('upload');
    expect(typeof get(out.messageKey)).toBe('string');
  });

  it('never shows an auth or conflict failure as retryable', () => {
    for (const f of [api(401, 'auth.session_invalid'), api(410, 'submission_expired'), api(409, 'manifest_changed')]) {
      expect(mapChainFailure('finalize', f).canRetry).toBe(false);
    }
  });

  it('the expired sign-in sentence does not claim that nothing was lost', () => {
    const sentence = String(get(mapChainFailure('create', api(401, 'auth.session_invalid')).messageKey));
    expect(sentence).toBe('Your sign-in has ended. Sign out and sign in again to continue. Unsent work in this build may be cleared.');
    expect(sentence).not.toMatch(/nothing was lost/i);
  });

  it('no message key leaks a code, status, token or path', () => {
    const errors = (en as unknown as { submit: { error: Record<string, string> } }).submit.error;
    for (const text of Object.values(errors)) expect(text).not.toMatch(/\b\d{3}\b|auth\.|Bearer|https?:|\/api\/|submission_|file:\/\//);
  });
});
