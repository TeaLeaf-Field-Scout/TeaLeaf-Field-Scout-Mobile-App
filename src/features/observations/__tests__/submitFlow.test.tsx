/**
 * @format
 * Mobile P0 Submit slice: the real "Submit observation" action (SubmitHost + useSubmitObservation), rendered inside the wizard layout with
 * a real service over the stateful fake backend. Nothing here touches a network, a device or a real session.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import { createCaptureService } from '../../../services/api/captureService';
import { SubmitHost } from '../submit/SubmitHost';
import { CaptureWizardLayout } from '../screens/captureWizard';
import { dispatchCapture, getCaptureState, resetCaptureSession, startCaptureSession } from '../capture/useCaptureSession';
import { CAPTURE_STEPS } from '../capture/session';
import { hostElements } from '../../../../test-utils/render';
import { NOTE, SCOPE, TOKEN, fail, fakeBackend, makeSession, net } from '../../../../test-support/fakeCaptureBackend';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockPopTo = jest.fn();
const listeners: Record<string, Array<(e: unknown) => void>> = {};
const mockAddListener = jest.fn((event: string, listener: (e: unknown) => void) => {
  (listeners[event] ??= []).push(listener);
  return () => {
    listeners[event] = (listeners[event] ?? []).filter(l => l !== listener);
  };
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, popTo: mockPopTo, addListener: mockAddListener }),
}));

type Renderer = ReactTestRenderer.ReactTestRenderer;
let counter = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
const HASH = 'cd'.repeat(32);

/** Holds the backend at one route until `release()`, recording what the screen showed when each route was called. */
function setup() {
  counter = 0;
  const backend = fakeBackend();
  const seen: Array<[string, string]> = [];
  let readProgress: () => string = () => '';
  let hold: { route: string; wait: Promise<void>; release: () => void } | null = null;
  const holdAt = (route: string) => {
    let release = () => undefined as void;
    const wait = new Promise<void>(resolve => {
      release = resolve;
    });
    hold = { route, wait, release };
    return release;
  };
  const request = async (req: Record<string, unknown>) => {
    const path = String(req.path);
    const route = req.method === 'GET' ? 'receipt' : path.endsWith('/finalize') ? 'finalize' : path.includes('/images/') ? 'upload' : 'create';
    if (route !== 'receipt') seen.push([route, readProgress()]);
    if (hold && hold.route === route) await hold.wait;
    return backend.request(req);
  };
  const fs = { privateRoot: '/p', exists: async () => true, size: async () => 2048, readBase64: async () => '/9j/', sha256: async () => HASH, unlink: jest.fn(), moveFile: jest.fn() };
  const service = createCaptureService({
    client: { request } as never,
    loadFs: () => ({ ok: true, value: fs as never }),
    getScope: () => SCOPE,
    now: () => new Date('2026-12-20T11:11:05Z'),
    uuid,
    sleep: async () => undefined,
  });
  return { backend, service, seen, holdAt, setReader: (fn: () => string) => (readProgress = fn) };
}

const flush = async () => {
  for (let i = 0; i < 8; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const all = (r: Renderer) => texts(r).join(' | ');
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const pressable = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  return found[found.length - 1];
};
const press = async (r: Renderer, id: string) => {
  await ReactTestRenderer.act(async () => {
    pressable(r, id).props.onPress({});
  });
  await flush();
};
const disabled = (r: Renderer, id: string) => {
  const node = pressable(r, id);
  return node.props.disabled === true || node.props.accessibilityState?.disabled === true;
};

const stepNow = () => {
  const state = getCaptureState();
  return state.kind === 'active' ? state.session.step : state.kind;
};
const onDone = jest.fn();
const onEdit = jest.fn();

async function mount(service: ReturnType<typeof setup>['service'], blockedReasons: string[] = []) {
  startReview();
  const session = makeSession();
  let renderer!: Renderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <SubmitHost session={session} blockedReasons={blockedReasons} onDone={onDone} onEdit={onEdit} service={service}>
          {ui => (
            <CaptureWizardLayout step="review" last primaryAction={ui.primaryAction} locked={ui.locked} hideBack={ui.hideBack} extraFooter={<></>}>
              {ui.body}
            </CaptureWizardLayout>
          )}
        </SubmitHost>
      </SafeAreaProvider>,
    );
  });
  await flush();
  return renderer;
}

function startReview() {
  startCaptureSession();
  for (const next of CAPTURE_STEPS.slice(1, CAPTURE_STEPS.indexOf('review') + 1)) dispatchCapture({ type: 'goToStep', step: next, now: 1 });
}

const pressSystemBack = async () => {
  let prevented = false;
  await ReactTestRenderer.act(async () => {
    for (const l of [...(listeners.beforeRemove ?? [])]) l({ data: { action: { type: 'GO_BACK' } }, preventDefault: () => (prevented = true) });
  });
  return prevented;
};

beforeEach(async () => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  mockPopTo.mockClear();
  onDone.mockClear();
  onEdit.mockClear();
  for (const key of Object.keys(listeners)) delete listeners[key];
  resetCaptureSession();
  await ReactTestRenderer.act(async () => {
    await i18n.changeLanguage('en');
  });
});

describe('Submit observation: success', () => {
  it('shows the progress states in order (creating, uploading, finalizing, confirming), then the ids and the receipt state', async () => {
    const s = setup();
    const r = await mount(s.service);
    expect(has(r, 'submit-ready')).toBe(true);
    expect(disabled(r, 'submit-button')).toBe(false);
    const phases: string[] = [];
    const read = () => phases.push(texts(r).find(x => has(r, 'submit-progress') && /…$/.test(x)) ?? '?');
    let release = s.holdAt('create');
    await ReactTestRenderer.act(async () => {
      pressable(r, 'submit-button').props.onPress({});
    });
    await flush();
    read();
    release();
    release = s.holdAt('upload');
    await flush();
    read();
    release();
    release = s.holdAt('finalize');
    await flush();
    read();
    release();
    await flush();
    expect(phases).toEqual(['Creating your observation…', 'Uploading the photo…', 'Finalizing…']);
    expect(has(r, 'submit-success')).toBe(true);
    const joined = all(r);
    expect(joined).toContain('Observation submitted');
    expect(joined).toContain('OBS-000123');
    expect(joined).toContain('OBSR-000123-1');
    expect(joined).toContain('Finalized');
    expect(has(r, 'capture-back')).toBe(false);
    expect(has(r, 'submit-button')).toBe(false);
    expect(s.backend.count('create')).toBe(1);
    expect(s.backend.count('upload')).toBe(1);
    expect(s.backend.count('finalize')).toBe(1);
    expect(s.backend.server.observations).toBe(1);
  });

  it('Done calls onDone only after a confirmed finalized receipt, and not before', async () => {
    const s = setup();
    const r = await mount(s.service);
    expect(has(r, 'submit-done')).toBe(false);
    await press(r, 'submit-button');
    expect(onDone).not.toHaveBeenCalled();
    await press(r, 'submit-done');
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('Submit observation: failures keep the data', () => {
  it('a network failure on finalize is retryable; the retry sends the SAME key and body and ends in success', async () => {
    const s = setup();
    const r = await mount(s.service);
    for (let i = 0; i < 3; i += 1) s.backend.inject.finalize.push({ result: net });
    await press(r, 'submit-button');
    expect(has(r, 'submit-error')).toBe(true);
    expect(all(r)).toContain('No connection, or the server is busy. Try again.');
    expect(disabled(r, 'submit-button')).toBe(false);
    expect(all(r)).toContain('Try again');
    await press(r, 'submit-button');
    expect(has(r, 'submit-success')).toBe(true);
    const finalizes = s.backend.calls.filter(c => c.route === 'finalize').map(c => c.req);
    expect(new Set(finalizes.map(f => f.idempotencyKey)).size).toBe(1);
    expect(new Set(finalizes.map(f => JSON.stringify(f.body))).size).toBe(1);
    expect(s.backend.count('create')).toBe(1);
    expect(s.backend.count('upload')).toBe(1);
    expect(s.backend.server.observations).toBe(1);
  });

  it('a definite client error shows what to fix and the next press uses a FRESH key', async () => {
    const s = setup();
    const r = await mount(s.service);
    s.backend.inject.finalize.push({ result: fail(422, 'submission_incomplete') });
    await press(r, 'submit-button');
    expect(all(r)).toContain('The server says the observation is incomplete');
    await press(r, 'submit-button');
    expect(has(r, 'submit-success')).toBe(true);
    const keys = s.backend.calls.filter(c => c.route === 'finalize').map(c => c.req.idempotencyKey);
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('an expired sign-in explains only: no retry button, no "nothing was lost"', async () => {
    const s = setup();
    const r = await mount(s.service);
    s.backend.inject.create.push({ result: fail(401, 'auth.session_invalid') });
    await press(r, 'submit-button');
    expect(all(r)).toContain('Your sign-in has ended. Sign out and sign in again to continue. Unsent work in this build may be cleared.');
    expect(all(r)).not.toMatch(/nothing was lost/i);
    expect(has(r, 'submit-button')).toBe(false);
    expect(has(r, 'capture-back')).toBe(true);
    expect(s.backend.count('upload')).toBe(0);
  });

  it('a state conflict (expired submission) is shown without a retry button and is not retried', async () => {
    const s = setup();
    const r = await mount(s.service);
    s.backend.inject.finalize.push({ result: fail(410, 'submission_expired') });
    await press(r, 'submit-button');
    expect(all(r)).toContain('This submission has expired. Start a new observation.');
    expect(has(r, 'submit-button')).toBe(false);
    expect(s.backend.count('finalize')).toBe(1);
  });

  it('a lost finalize answer is recovered from the receipt and shown as success', async () => {
    const s = setup();
    const r = await mount(s.service);
    s.backend.inject.finalize.push({ result: net, commit: true });
    await press(r, 'submit-button');
    expect(has(r, 'submit-success')).toBe(true);
    expect(s.backend.server.observations).toBe(1);
  });

  it('when Submit is blocked it lists the reasons and the button is disabled', async () => {
    const s = setup();
    const r = await mount(s.service, ['Choose a suspected issue.']);
    expect(all(r)).toContain('Before you can submit:');
    expect(all(r)).toContain('Choose a suspected issue.');
    expect(disabled(r, 'submit-button')).toBe(true);
    expect(s.backend.calls).toHaveLength(0);
  });

  it('no token, note, coordinate or path ever reaches the screen', async () => {
    const s = setup();
    const r = await mount(s.service);
    s.backend.inject.upload.push({ result: fail(500, 'internal') });
    s.backend.inject.upload.push({ result: fail(500, 'internal') });
    s.backend.inject.upload.push({ result: fail(500, 'internal') });
    await press(r, 'submit-button');
    const joined = all(r) + JSON.stringify(r.root.findAll(n => typeof n.props.accessibilityLabel === 'string').map(n => n.props.accessibilityLabel));
    for (const secret of [TOKEN, NOTE, '1.5', '-30.5', 'file:///synthetic', HASH]) expect(joined).not.toContain(secret);
  });
});

describe('Submit observation: running', () => {
  it('a second press while it runs sends one chain only, and Back (footer, App Bar and system) is blocked', async () => {
    const s = setup();
    const release = s.holdAt('upload');
    const r = await mount(s.service);
    await ReactTestRenderer.act(async () => {
      pressable(r, 'submit-button').props.onPress({});
      pressable(r, 'submit-button').props.onPress({});
    });
    await flush();
    expect(has(r, 'submit-progress')).toBe(true);
    expect(all(r)).toContain('Uploading the photo…');
    expect(disabled(r, 'submit-button')).toBe(true);
    expect(disabled(r, 'capture-back')).toBe(true);
    await press(r, 'capture-back');
    expect(stepNow()).toBe('review');
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(await pressSystemBack()).toBe(true);
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(stepNow()).toBe('review');
    release();
    await flush();
    expect(has(r, 'submit-success')).toBe(true);
    expect(s.backend.count('create')).toBe(1);
    expect(s.backend.count('upload')).toBe(1);
  });

  it('after the run the system Back works again (the listener no longer swallows it)', async () => {
    const s = setup();
    const r = await mount(s.service);
    s.backend.inject.create.push({ result: fail(422, 'validation_failed') });
    await press(r, 'submit-button');
    expect(has(r, 'submit-error')).toBe(true);
    await pressSystemBack();
    expect(stepNow()).toBe('validation');
  });

  it('a result that arrives after the screen is gone changes nothing and does not throw', async () => {
    const s = setup();
    const release = s.holdAt('create');
    const r = await mount(s.service);
    await ReactTestRenderer.act(async () => {
      pressable(r, 'submit-button').props.onPress({});
    });
    await ReactTestRenderer.act(async () => {
      r.unmount();
    });
    release();
    await flush();
    expect(s.backend.server.observations).toBeLessThanOrEqual(1);
  });

  it('coming back to the screen after success shows the success again (no second submit)', async () => {
    const s = setup();
    const first = await mount(s.service);
    await press(first, 'submit-button');
    await ReactTestRenderer.act(async () => {
      first.unmount();
    });
    const second = await mount(s.service);
    expect(has(second, 'submit-success')).toBe(true);
    expect(s.backend.server.observations).toBe(1);
  });
});

describe('Submit observation: Sinhala and Tamil', () => {
  it.each(['si', 'ta'] as const)('%s shows translated button and progress copy (draft text, native review pending)', async lang => {
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage(lang);
    });
    const s = setup();
    const r = await mount(s.service);
    expect(all(r)).not.toContain('Submit observation');
    expect(all(r)).toMatch(/[\u0D80-\u0DFF\u0B80-\u0BFF]/);
  });
});
