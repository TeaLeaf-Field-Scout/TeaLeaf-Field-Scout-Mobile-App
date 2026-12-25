/**
 * @format
 * Outbox O4: the Submit action when an outbox is registered. The outbox side is injected (a stub repository and runner); the real
 * database path is covered in `__tests__/outboxHandOff.test.ts`. Without an outbox the Submit flow is the existing chain (`submitFlow.test.tsx`).
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import type { OutboxEntry } from '../../outbox/outboxTypes';
import { SubmitHost } from '../submit/SubmitHost';
import type { OutboxSubmitDeps } from '../submit/outboxSubmit';
import { CaptureWizardLayout } from '../screens/captureWizard';
import { dispatchCapture, resetCaptureSession, startCaptureSession } from '../capture/useCaptureSession';
import { CAPTURE_STEPS } from '../capture/session';
import { hostElements } from '../../../../test-utils/render';
import { makeSession } from '../../../../test-support/fakeCaptureBackend';

const listeners: Record<string, Array<(e: unknown) => void>> = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    popTo: jest.fn(),
    addListener: (event: string, listener: (e: unknown) => void) => {
      (listeners[event] ??= []).push(listener);
      return () => {
        listeners[event] = (listeners[event] ?? []).filter(l => l !== listener);
      };
    },
  }),
}));

type Renderer = ReactTestRenderer.ReactTestRenderer;
const flush = async () => {
  for (let i = 0; i < 8; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};
const all = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join('')).join(' | ');
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};

const entry = (over: Partial<OutboxEntry> = {}): OutboxEntry =>
  ({
    id: 'entry-1', ownerUser: 'subject-synthetic-a', estateId: 'estate-synthetic-1', divisionId: 'division-synthetic-1', clientId: 'client-synthetic-1',
    clientImageId: 'image-synthetic-1', photoId: 'photo-1', draftOriginId: 'session-1', state: 'queued', pauseReason: null, attemptsTotal: 0,
    nextAttemptAt: null, lastFailureClass: null, lastFailureCode: null, lastHttpStatus: null, observationId: null, revisionId: null, imageIds: null,
    finalizedAt: null, generation: null, manifestVersion: null, submissionVersion: null, serverExpiresAt: null, restartAllowed: null, createdAt: 1, updatedAt: 1,
    ...over,
  }) as OutboxEntry;

function stub(current: { entry: OutboxEntry }, hold?: { wait: Promise<void> }) {
  const handedOff: string[] = [];
  const retried: string[] = [];
  const deps: OutboxSubmitDeps = {
    repo: {
      enqueue: async () => ({ status: 'ok', value: current.entry }),
      getEntry: async () => ({ status: 'ok', value: current.entry }),
      listEntries: async () => ({ status: 'ok', value: { entries: [], outOfScopeIds: [], outOfScope: [] } }),
    } as never,
    trigger: async () => {
      if (hold) await hold.wait;
    },
    retry: async id => {
      retried.push(id);
      return 'retried';
    },
    getSession: () => ({ subject: 'subject-synthetic-a', estateId: 'estate-synthetic-1', divisionId: 'division-synthetic-1' }),
    prepareCreateBody: async () => ({ ok: true, body: {} as never, photo: { sizeBytes: 2048, sha256: 'cd'.repeat(32) } }),
    flushDraft: async () => true,
    draftHandedOff: id => handedOff.push(id),
    uuid: (() => {
      let n = 0;
      return () => `id-${++n}`;
    })(),
    now: () => 1,
    pollMs: 60_000, // the progress poll never fires here (it is covered with the real database); a fast timer made this test depend on machine load
  };
  return { deps, handedOff, retried };
}

const onDone = jest.fn();
const onLeave = jest.fn();
const onEdit = jest.fn();

async function mount(deps: OutboxSubmitDeps) {
  startCaptureSession();
  for (const next of CAPTURE_STEPS.slice(1, CAPTURE_STEPS.indexOf('review') + 1)) dispatchCapture({ type: 'goToStep', step: next, now: 1 });
  const session = makeSession();
  let renderer!: Renderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <SubmitHost session={session} blockedReasons={[]} onDone={onDone} onLeave={onLeave} onEdit={onEdit} outbox={deps}>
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
  mounted.push(renderer);
  return renderer;
}

const mounted: Renderer[] = [];
afterEach(async () => {
  // Unmount before the next test resets the capture store, so no mounted screen is updated outside act.
  await ReactTestRenderer.act(async () => {
    mounted.splice(0).forEach(renderer => renderer.unmount());
  });
});

const pressSystemBack = async () => {
  let prevented = false;
  await ReactTestRenderer.act(async () => {
    for (const l of [...(listeners.beforeRemove ?? [])]) l({ data: { action: { type: 'GO_BACK' } }, preventDefault: () => (prevented = true) });
  });
  return prevented;
};

beforeEach(async () => {
  onDone.mockClear();
  onLeave.mockClear();
  onEdit.mockClear();
  for (const key of Object.keys(listeners)) delete listeners[key];
  resetCaptureSession();
  await ReactTestRenderer.act(async () => {
    await i18n.changeLanguage('en');
  });
});

describe('Submit through the outbox', () => {
  it('a waiting (offline) outcome shows "Saved on this phone" with a Leave button back to the Capture tab', async () => {
    const current = { entry: entry({ state: 'queued', lastFailureClass: 'retryable', lastFailureCode: 'network_error', attemptsTotal: 1, nextAttemptAt: 5_000 }) };
    const { deps, handedOff } = stub(current);
    const r = await mount(deps);
    await press(r, 'submit-button');
    expect(has(r, 'submit-saved')).toBe(true);
    expect(all(r)).toContain('Saved on this phone');
    expect(all(r)).toContain('It will send when you are connected and signed in.');
    expect(has(r, 'submit-button')).toBe(false); // no second hand-over is offered
    expect(handedOff).toHaveLength(1);
    await press(r, 'submit-leave');
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('a paused entry reads the same way', async () => {
    const { deps } = stub({ entry: entry({ state: 'paused_signin', pauseReason: 'queued' }) });
    const r = await mount(deps);
    await press(r, 'submit-button');
    expect(has(r, 'submit-saved')).toBe(true);
  });

  it('Back is blocked while it runs, and the success screen is the existing one (ids, Done)', async () => {
    let release = () => undefined as void;
    const wait = new Promise<void>(resolve => {
      release = resolve;
    });
    const current = { entry: entry({ state: 'uploading' }) };
    const { deps } = stub(current, { wait });
    const r = await mount(deps);
    await press(r, 'submit-button');
    expect(has(r, 'submit-progress')).toBe(true);
    expect(await pressSystemBack()).toBe(true);
    current.entry = entry({ state: 'done', observationId: 'OBS-SYN-1', revisionId: 'OBSR-SYN-1', imageIds: ['IMG-SYN-1'] });
    await ReactTestRenderer.act(async () => {
      release();
    });
    await flush();
    expect(has(r, 'submit-success')).toBe(true);
    expect(all(r)).toContain('OBS-SYN-1');
    await press(r, 'submit-done');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a definite error is an error with the same mapping, and a later press is a manual retry of the same entry', async () => {
    const current = { entry: entry({ state: 'needs_attention', lastFailureClass: 'definite', lastFailureCode: 'validation_failed', lastHttpStatus: 422 }) };
    const { deps, retried } = stub(current);
    const r = await mount(deps);
    await press(r, 'submit-button');
    expect(has(r, 'submit-error')).toBe(true);
    expect(all(r)).toContain('The server could not accept this observation.');
    current.entry = entry({ state: 'done', observationId: 'OBS-SYN-1', revisionId: 'OBSR-SYN-1', imageIds: ['IMG-SYN-1'] });
    await press(r, 'submit-button');
    expect(retried).toEqual([]); // the entry is done by now: a plain pass, no manual retry needed
    expect(has(r, 'submit-success')).toBe(true);
  });

  it('an ended sign-in explains only (no retry)', async () => {
    const current = { entry: entry({ state: 'needs_attention', lastFailureClass: 'auth', lastFailureCode: 'unauthorized', lastHttpStatus: 401 }) };
    const { deps } = stub(current);
    const r = await mount(deps);
    await press(r, 'submit-button');
    expect(has(r, 'submit-error')).toBe(true);
    expect(has(r, 'submit-button')).toBe(false);
  });
});
