/**
 * @format
 *
 * Batch 7: the manual map pin (contract 5.15). Offered only for an Inspection whose GPS failed, saved as `manual` with no
 * accuracy. No other assignment type, and no observation without an assignment, may ever get one. Synthetic points only.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import { applyCaptureAction, initialCaptureState } from '../src/features/observations/capture/captureReducer';
import type { CaptureAction } from '../src/features/observations/capture/captureReducer';
import { canOfferManualPin } from '../src/features/observations/capture/manualPin';
import type { LocationResult } from '../src/features/observations/capture/ports';
import type { CaptureSession, CaptureState } from '../src/features/observations/capture/session';
import {
  getCaptureState,
  resetCaptureSession,
  resolveLocationAttempt,
  selectManualLocation,
  startCaptureSession,
  startLocationAttempt,
} from '../src/features/observations/capture/useCaptureSession';
import { LocationStepFromSession } from '../src/features/observations/screens/LocationStep';
import { SAMPLE_RECORDS, SAMPLE_SIGNED_IN_WORKER_REF } from '../src/features/tasks/mock/sampleTasks';
import { createOwnedTasksSource, setTasksSource } from '../src/features/tasks/tasksSource';
import { setConnectivityPort } from '../src/services/connectivity';
import { createFakeConnectivityPort } from '../test-utils/fakeConnectivity';

const maplibre = require('@maplibre/maplibre-react-native') as {
  __mock: { state: { maps: Record<string, (event?: unknown) => void>[] }; reset: () => void };
};

type R = ReactTestRenderer.ReactTestRenderer;
let mounted: R | null = null;

const flush = () =>
  ReactTestRenderer.act(async () => {
    await new Promise<void>(resolve => setTimeout(resolve, 20));
  });
const run = async (work: () => void) => {
  await ReactTestRenderer.act(async () => work());
  await flush();
};
async function render(): Promise<R> {
  await ReactTestRenderer.act(async () => {
    mounted = ReactTestRenderer.create(
      <SafeAreaProvider>
        <LocationStepFromSession />
      </SafeAreaProvider>,
    );
  });
  await flush();
  return mounted!;
}
const has = (r: R, id: string) => r.root.findAll(n => n.props.testID === id).length > 0;
const pressable = (r: R, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  return found[found.length - 1];
};
const press = (r: R, id: string) => run(() => pressable(r, id).props.onPress({}));

const session = (): CaptureSession => {
  const state = getCaptureState();
  if (state.kind !== 'active') throw new Error('no session');
  return state.session;
};
const gps = (result: LocationResult) => {
  const id = startLocationAttempt()!;
  resolveLocationAttempt(id, result);
};
const DEVICE = { latitude: 1.5, longitude: 2.5, accuracyMeters: 8, obtainedAt: 10, source: 'device' as const };
/** The picker's map is the one that can be pressed. */
const pickerMap = () => [...maplibre.__mock.state.maps].reverse().find(map => typeof map.onPress === 'function')!;

beforeEach(async () => {
  await i18n.changeLanguage('en');
  maplibre.__mock.reset();
  setTasksSource(null);
});

afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    mounted?.unmount();
    mounted = null;
  });
  resetCaptureSession();
  setTasksSource(null);
  setConnectivityPort(null);
});

describe('who may place a pin', () => {
  const run1 = (actions: CaptureAction[]) => actions.reduce<CaptureState>((state, action) => applyCaptureAction(state, action).state, initialCaptureState);
  const pin: CaptureAction = { type: 'manualLocationSelected', latitude: 1, longitude: 2, now: 5 };

  test('the session itself refuses a pin when no Inspection started it', () => {
    const independent = run1([{ type: 'start', sessionId: 's', now: 1 }]);
    const result = applyCaptureAction(independent, pin);
    expect(result).toMatchObject({ accepted: false, reason: 'manualNotAllowed' });
    expect(result.state).toBe(independent);
  });

  test('offered only after a GPS failure, never over a GPS location, and movable once placed', () => {
    startCaptureSession('sample-task-a');
    expect(canOfferManualPin(session())).toBe(false); // nothing tried yet
    for (const kind of ['unavailable', 'permissionDenied', 'permissionBlocked', 'gpsDisabled', 'noFix', 'timeout', 'deviceUnavailable', 'failed'] as const) {
      gps({ kind });
      expect(canOfferManualPin(session())).toBe(true);
    }
    startLocationAttempt();
    expect(canOfferManualPin(session())).toBe(false); // still trying
    resetCaptureSession();

    startCaptureSession('sample-task-a');
    gps({ kind: 'lowAccuracy', evidence: { ...DEVICE, accuracyMeters: 300 } });
    expect(canOfferManualPin(session())).toBe(false); // a reading can be accepted: not a failure
    gps({ kind: 'located', evidence: DEVICE });
    gps({ kind: 'failed' });
    expect(canOfferManualPin(session())).toBe(false);
    expect(selectManualLocation(3, 4)).toBe(false);
    expect(session().locationEvidence).toEqual(DEVICE);
  });

  test('a pin is saved as manual with no accuracy and no device fix time, and a later GPS fix replaces it', () => {
    startCaptureSession('sample-task-a');
    gps({ kind: 'noFix' });
    expect(selectManualLocation(3.25, 4.75)).toBe(true);
    expect(session().locationEvidence).toEqual({ latitude: 3.25, longitude: 4.75, obtainedAt: expect.any(Number), source: 'manual' });
    expect(canOfferManualPin(session())).toBe(true);
    gps({ kind: 'located', evidence: DEVICE });
    expect(session().locationEvidence).toEqual(DEVICE);
    expect(canOfferManualPin(session())).toBe(false);
  });

  test('an independent observation is never offered one', () => {
    startCaptureSession();
    gps({ kind: 'failed' });
    expect(canOfferManualPin(session())).toBe(false);
    expect(selectManualLocation(3, 4)).toBe(false);
    expect(session().locationEvidence).toBeNull();
  });
});

describe('the Location step', () => {
  async function failedStep(assignmentId?: string) {
    startCaptureSession(assignmentId);
    gps({ kind: 'failed' });
    return render();
  }

  test('an Inspection with a GPS failure offers the pin', async () => {
    const r = await failedStep('sample-task-a');
    expect(has(r, 'capture-manual-pin-open')).toBe(true);
    expect(has(r, 'map-pin-picker')).toBe(false); // no map request before the worker opens it
  });

  test.each(['sample-task-b', 'sample-task-c', 'sample-task-d', 'sample-unknown'])(
    'no pin for %s: a Task, or an assignment the source does not know, never gets one',
    async assignmentId => {
      const r = await failedStep(assignmentId);
      expect(has(r, 'capture-manual-pin-open')).toBe(false);
      expect(has(r, 'capture-manual-pin')).toBe(false);
    },
  );

  test('no pin for a type the app does not know', async () => {
    setTasksSource(
      createOwnedTasksSource(
        {
          tasks: [{ ...SAMPLE_RECORDS.tasks[0], type: 'Survey' }],
          assignments: [{ workerRef: SAMPLE_SIGNED_IN_WORKER_REF, taskId: 'sample-task-a', statusLabel: 'Assigned' }],
        },
        SAMPLE_SIGNED_IN_WORKER_REF,
      ),
    );
    const r = await failedStep('sample-task-a');
    expect(has(r, 'capture-manual-pin-open')).toBe(false);
  });

  test('no pin without an assignment, and none before GPS has failed', async () => {
    const r = await failedStep();
    expect(has(r, 'capture-manual-pin-open')).toBe(false);
    await ReactTestRenderer.act(async () => mounted!.unmount());
    resetCaptureSession();
    startCaptureSession('sample-task-a');
    expect(has(await render(), 'capture-manual-pin-open')).toBe(false);
  });

  test('the pin is placed by tapping the map and confirmed; nothing is typed', async () => {
    const r = await failedStep('sample-task-a');
    await press(r, 'capture-manual-pin-open');
    expect(has(r, 'map-pin-picker')).toBe(true);
    expect(has(r, 'capture-map-attribution')).toBe(true);
    expect(has(r, 'capture-map-privacy-link')).toBe(true);
    expect(r.root.findAll(n => typeof n.props.onChangeText === 'function')).toHaveLength(0);
    expect(pressable(r, 'manual-pin-confirm').props.disabled).toBe(true);
    await run(() => pickerMap().onDidFinishLoadingMap());
    expect(pressable(r, 'manual-pin-confirm').props.disabled).toBe(true); // no pin yet
    await run(() => pickerMap().onPress({ nativeEvent: { lngLat: [4.75, 3.25] } }));
    expect(has(r, 'map-pin-picker-marker')).toBe(true);
    expect(session().locationEvidence).toBeNull(); // not before it is confirmed
    await press(r, 'manual-pin-confirm');
    expect(session().locationEvidence).toEqual({ latitude: 3.25, longitude: 4.75, obtainedAt: expect.any(Number), source: 'manual' });
    expect(has(r, 'map-pin-picker')).toBe(false);
    expect(r.root.findAll(n => n.props.testID === 'capture-manual-pin-open')[0]).toBeDefined();
    const shown = r.root.findAll(n => (n.type as unknown) === 'Text').map(n => n.children.join(''));
    expect(shown).toContain(en.capture.location.pin.move);
    expect(shown).not.toContain(en.capture.location.pin.offer); // a pin exists: the sentence that offers one is gone
  });

  test('cancel keeps the location as it was', async () => {
    const r = await failedStep('sample-task-a');
    await press(r, 'capture-manual-pin-open');
    await run(() => pickerMap().onDidFinishLoadingMap());
    await run(() => pickerMap().onPress({ nativeEvent: { lngLat: [4.75, 3.25] } }));
    await press(r, 'manual-pin-cancel');
    expect(session().locationEvidence).toBeNull();
    expect(has(r, 'map-pin-picker')).toBe(false);
  });

  test('offline: no map is mounted and the pin cannot be confirmed', async () => {
    createFakeConnectivityPort('offline').install();
    const r = await failedStep('sample-task-a');
    await press(r, 'capture-manual-pin-open');
    expect(has(r, 'manual-pin-unavailable')).toBe(true);
    expect(maplibre.__mock.state.maps).toHaveLength(0);
    expect(pressable(r, 'manual-pin-confirm').props.disabled).toBe(true);
  });

  test('a map that fails shows Retry and cannot confirm', async () => {
    const r = await failedStep('sample-task-a');
    await press(r, 'capture-manual-pin-open');
    await run(() => pickerMap().onDidFailLoadingMap());
    expect(has(r, 'manual-pin-retry')).toBe(true);
    expect(pressable(r, 'manual-pin-confirm').props.disabled).toBe(true);
  });
});
