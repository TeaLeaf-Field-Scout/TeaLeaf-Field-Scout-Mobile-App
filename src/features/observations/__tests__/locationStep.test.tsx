/**
 * @format
 *
 * F3.3-B: the Location step UI. Rendered with navigation mocked and TEST-LOCAL fake
 * ports (never a production fake): no GPS, permission, map or device is involved.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { Icon } from '../../../components/common/Icon';
import { CaptureLocationScreen } from '../screens/CaptureStepScreens';
import { formatEvidenceTime } from '../screens/LocationStep';
import { getCapturePorts, setCapturePorts } from '../capture/ports';
import type { LocationEvidence, LocationPort, LocationResult } from '../capture/ports';
import { CAPTURE_STEPS } from '../capture/session';
import {
  readLocationPermissionLevel,
  resetApproximateGuidance,
  setLocationPermissionLevelReader,
} from '../capture/locationPermissionLevel';
import type { LocationPermissionLevel } from '../capture/locationPermissionLevel';
import type { CaptureSession } from '../capture/session';
import {
  dispatchCapture,
  getCaptureState,
  resetCaptureSession,
  resolveLocationAttempt,
  startCaptureSession,
  startLocationAttempt,
} from '../capture/useCaptureSession';
import { FLOW_ROUTE_NAMES } from '../../../navigation/routes';
import { useAppStore } from '../../../store';
import { hostElements } from '../../../../test-utils/render';
import { LOCATION_DISCLOSURES, createDisclosedRenderer } from '../../../../test-utils/openDisclosures';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, popTo: jest.fn(), addListener: jest.fn(() => () => {}) }),
}));

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const t = createDisclosedRenderer(...LOCATION_DISCLOSURES);
type Renderer = ReactTestRenderer.ReactTestRenderer;

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
const render = async (): Promise<Renderer> => {
  const r = await t.render(
    <SafeAreaProvider>
      <CaptureLocationScreen />
    </SafeAreaProvider>,
  );
  await flush();
  return r;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const valueOf = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === `${id}-value` && typeof n.type === 'string');
  return found.length ? found[0].children.join('') : undefined;
};
const pressables = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
const press = async (r: Renderer, id: string) => {
  const found = pressables(r, id);
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};
const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};
const session = (): CaptureSession => {
  const state = getCaptureState();
  if (state.kind !== 'active') throw new Error(`expected active, got ${state.kind}`);
  return state.session;
};

/** Starts a session at the Location step. */
const startAtLocation = async () => {
  await ReactTestRenderer.act(async () => {
    startCaptureSession('sample-inspection');
    dispatchCapture({ type: 'goToStep', step: 'location', now: 1 });
  });
};
const act = async (fn: () => void) => {
  await ReactTestRenderer.act(async () => {
    fn();
  });
  await flush();
};

/** Local-time constructor: the expected text does not depend on the machine's time zone. */
const at = (h: number, m: number, s: number) => new Date(2026, 10, 16, h, m, s).getTime();
const DEVICE: LocationEvidence = { latitude: 6.9271, longitude: 79.8612, accuracyMeters: 8, obtainedAt: at(14, 5, 9), deviceFixTime: at(14, 5, 7), source: 'device' };
const DEVICE_2: LocationEvidence = { latitude: 7.2906, longitude: 80.6337, accuracyMeters: 5, obtainedAt: at(15, 30, 0), deviceFixTime: at(15, 29, 58), source: 'device' };
const NO_OPTIONALS: LocationEvidence = { latitude: 1.5, longitude: 2.5, obtainedAt: at(9, 1, 2), source: 'device' };

/** Puts device evidence into the session through the reducer (a finished attempt). */
const withDeviceEvidence = async (evidence: LocationEvidence = DEVICE) => {
  await act(() => {
    const id = startLocationAttempt() as string;
    resolveLocationAttempt(id, { kind: 'located', evidence });
  });
};
const withManualEvidence = async () => {
  await act(() => {
    dispatchCapture({ type: 'manualLocationSelected', latitude: 5.5, longitude: 6.5, now: at(10, 0, 0) });
  });
};

/** A fake LocationPort whose answers the test controls. */
const controlledPort = () => {
  const pending: Array<(result: LocationResult) => void> = [];
  const port: LocationPort = {
    requestLocation: jest.fn(() => new Promise<LocationResult>(resolve => pending.push(resolve))),
  };
  setCapturePorts({ location: port });
  return {
    port,
    calls: () => (port.requestLocation as jest.Mock).mock.calls.length,
    answer: async (result: LocationResult, index = pending.length - 1) => {
      await act(() => pending[index](result));
    },
  };
};
const answeringPort = (result: LocationResult | (() => never)) => {
  const port: LocationPort = {
    requestLocation: jest.fn(async () => (typeof result === 'function' ? result() : result)),
  };
  setCapturePorts({ location: port });
  return port;
};

beforeEach(async () => {
  setLocationPermissionLevelReader(null);
  resetApproximateGuidance();
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  resetCaptureSession();
  await setLanguage('en');
});
afterEach(async () => {
  setLocationPermissionLevelReader(null);
  resetApproximateGuidance();
  await t.unmountAll();
  setCapturePorts(null);
  resetCaptureSession();
  await setLanguage('en');
});

describe('initial screen', () => {
  test('the six-step progress is intact and this is step 2 of 6', async () => {
    await startAtLocation();
    const r = await render();
    expect(texts(r)).toContain('Step 2 of 6 · Location');
    for (const step of CAPTURE_STEPS) expect(has(r, `capture-stepper-segment-${step}`)).toBe(true);
    expect(CAPTURE_STEPS).toHaveLength(6);
  });

  test('with no evidence: the explanation, an honest empty state and the action are shown', async () => {
    await startAtLocation();
    const r = await render();
    expect(texts(r)).toEqual(
      expect.arrayContaining([en.capture.location.explanation, en.capture.location.emptyTitle, en.capture.location.emptyBody]),
    );
    expect(has(r, 'capture-location-empty')).toBe(true);
    expect(has(r, 'capture-location-attempt-notInitialized')).toBe(true);
    expect(has(r, 'capture-location-evidence')).toBe(false);
    expect(texts(r)).toContain(en.capture.location.action);
    expect(has(r, 'capture-not-saved')).toBe(true);
  });

  test('the empty location state shows a map pin, not a camera', async () => {
    await startAtLocation();
    const r = await render();
    const empty = r.root.find(n => n.props.testID === 'capture-location-empty' && typeof n.type === 'string');
    const icons = empty.findAllByType(Icon).map(i => i.props.name);
    expect(icons).toEqual(['map-pin']);
  });

  test('no fake coordinates, accuracy, time or success appear when nothing was recorded', async () => {
    await startAtLocation();
    const r = await render();
    const all = texts(r).join('|');
    expect(all).not.toMatch(/\d+\.\d+/);
    expect(all).not.toMatch(/Latitude|Longitude|Accuracy|Obtained|Device GPS|Manual Selection/);
    expect(all).not.toMatch(/Location recorded/);
    expect(session().locationEvidence).toBeNull();
  });

  test('opening the screen requests nothing: the worker starts it', async () => {
    const c = controlledPort();
    await startAtLocation();
    await render();
    expect(c.calls()).toBe(0);
    expect(session().location).toEqual({ kind: 'notInitialized' });
  });
});

describe('evidence presentation', () => {
  test('device GPS evidence shows its coordinates, provenance, accuracy and both times', async () => {
    await startAtLocation();
    await withDeviceEvidence();
    const r = await render();
    expect(valueOf(r, 'capture-location-source')).toBe('Device GPS');
    expect(valueOf(r, 'capture-location-latitude')).toBe('6.9271');
    expect(valueOf(r, 'capture-location-longitude')).toBe('79.8612');
    expect(valueOf(r, 'capture-location-accuracy')).toBe('8 m');
    expect(valueOf(r, 'capture-location-obtained-at')).toBe('2026-11-16 14:05:09');
    expect(valueOf(r, 'capture-location-device-fix-time')).toBe('2026-11-16 14:05:07');
    expect(has(r, 'capture-location-empty')).toBe(false);
    expect(has(r, 'capture-location-attempt-located')).toBe(true);
  });

  test('manual evidence shows manual provenance and no device-only values', async () => {
    await startAtLocation();
    await withManualEvidence();
    const r = await render();
    expect(valueOf(r, 'capture-location-source')).toBe('Manual Selection');
    expect(valueOf(r, 'capture-location-latitude')).toBe('5.5');
    expect(valueOf(r, 'capture-location-longitude')).toBe('6.5');
    expect(valueOf(r, 'capture-location-obtained-at')).toBe('2026-11-16 10:00:00');
    expect(has(r, 'capture-location-accuracy')).toBe(false);
    expect(has(r, 'capture-location-device-fix-time')).toBe(false);
    expect(texts(r)).not.toContain('Device GPS');
  });

  test('optional accuracy and device fix time are omitted, never replaced by 0 or another time', async () => {
    await startAtLocation();
    await withDeviceEvidence(NO_OPTIONALS);
    // A fix with no accuracy (UNKNOWN) is held as a candidate (P2); accept it explicitly so it becomes the evidence shown.
    await act(() => {
      dispatchCapture({ type: 'locationCandidateAccepted', now: at(10, 0, 0) });
    });
    const r = await render();
    expect(has(r, 'capture-location-accuracy')).toBe(false);
    expect(has(r, 'capture-location-device-fix-time')).toBe(false);
    expect(valueOf(r, 'capture-location-obtained-at')).toBe('2026-11-16 09:01:02');
    // No accuracy row, no "0 m" and no fix-time row; the accepted UNKNOWN fix carries the neutral "not reported" notice (P4).
    expect(texts(r).join('|')).not.toMatch(/\b0 m|Device fix time/);
    expect(texts(r)).not.toContain(en.capture.location.rows.accuracy);
    expect(has(r, 'capture-location-accuracy-notice-unknown')).toBe(true);
  });

  test('values are shown as reported: no rounding', async () => {
    await startAtLocation();
    await withDeviceEvidence({ ...DEVICE, latitude: 6.927123456, longitude: 79.861234567, accuracyMeters: 8.25 });
    const r = await render();
    expect(valueOf(r, 'capture-location-latitude')).toBe('6.927123456');
    expect(valueOf(r, 'capture-location-longitude')).toBe('79.861234567');
    expect(valueOf(r, 'capture-location-accuracy')).toBe('8.25 m');
  });

  test('a 32-bit float accuracy is shown without float noise, while the stored value is untouched', async () => {
    await startAtLocation();
    await withDeviceEvidence({ ...DEVICE, accuracyMeters: 6.599999904632568 });
    const r = await render();
    expect(valueOf(r, 'capture-location-accuracy')).toBe('6.6 m');
    expect(session().locationEvidence?.accuracyMeters).toBe(6.599999904632568);
  });

  test('formatEvidenceTime is a local, zero-padded YYYY-MM-DD HH:mm:ss', () => {
    expect(formatEvidenceTime(new Date(2026, 0, 2, 3, 4, 5).getTime())).toBe('2026-01-02 03:04:05');
    expect(formatEvidenceTime(new Date(2026, 11, 31, 23, 59, 59).getTime())).toBe('2026-12-31 23:59:59');
  });
});

describe('attempt outcomes (each has its own message)', () => {
  const kinds = ['unavailable', 'permissionDenied', 'permissionBlocked', 'gpsDisabled', 'noFix', 'timeout', 'deviceUnavailable', 'failed'] as const;

  test.each(kinds)('"%s" shows its own title and body, and a retry action', async kind => {
    await startAtLocation();
    await act(() => {
      const id = startLocationAttempt() as string;
      resolveLocationAttempt(id, { kind });
    });
    const r = await render();
    const message = en.capture.location.attempt[kind];
    expect(has(r, `capture-location-attempt-${kind}`)).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([message.title, message.body]));
    expect(texts(r)).toContain(en.capture.location.action);
    expect(has(r, 'capture-location-empty')).toBe(true);
    expect(has(r, 'capture-location-evidence')).toBe(false);
  });

  test('requesting: in-progress feedback and a busy action, no duplicate request action', async () => {
    await startAtLocation();
    await act(() => {
      startLocationAttempt();
    });
    const r = await render();
    expect(has(r, 'capture-location-attempt-requesting')).toBe(true);
    expect(texts(r)).toContain(en.capture.location.attempt.requesting.title);
    expect(texts(r)).toContain(en.capture.location.actionBusy);
    // A tap on the busy button is ignored: the running attempt is unchanged.
    const running = session().location;
    await press(r, 'capture-location-action');
    expect(session().location).toEqual(running);
  });

  test('located: success feedback in one status line, and the evidence', async () => {
    await startAtLocation();
    await withDeviceEvidence();
    const r = await render();
    expect(texts(r)).toContain(`${en.capture.location.attempt.located.title} · ${en.map.accuracyWords.excellent} · ${en.capture.location.source.device}`);
    expect(texts(r)).toContain(en.capture.location.attempt.located.body);
    expect(has(r, 'capture-location-evidence')).toBe(true);
    expect(texts(r)).toContain(en.capture.location.action);
  });

  test('low accuracy (P4): the candidate is shown as a candidate with its real accuracy and is NOT recorded', async () => {
    await startAtLocation();
    await act(() => {
      const id = startLocationAttempt() as string;
      resolveLocationAttempt(id, { kind: 'lowAccuracy', evidence: { ...DEVICE, latitude: 11.1111, longitude: 22.2222, accuracyMeters: 900 } });
    });
    const r = await render();
    expect(has(r, 'capture-location-attempt-lowAccuracy')).toBe(true);
    expect(texts(r)).toContain(en.capture.location.attempt.lowAccuracy.title);
    expect(has(r, 'capture-location-candidate')).toBe(true);
    expect(texts(r)).toContain(en.capture.location.candidate.cardTitle);
    expect(valueOf(r, 'capture-location-candidate-latitude')).toBe('11.1111');
    expect(valueOf(r, 'capture-location-candidate-accuracy')).toBe('900 m');
    // Not recorded: no Recorded location card, the empty state stays, the session holds no evidence.
    expect(has(r, 'capture-location-evidence')).toBe(false);
    expect(has(r, 'capture-location-empty')).toBe(true);
    expect(session().locationEvidence).toBeNull();
    expect(pressables(r, 'capture-location-candidate-retry').length).toBeGreaterThan(0);
    expect(texts(r)).toContain(en.capture.location.candidate.useAnyway);
  });

  test('Batch 5: the low-accuracy Retry GPS button shows the Figma locate-fixed icon (20 dp) and still retries', async () => {
    await startAtLocation();
    await act(() => {
      const id = startLocationAttempt() as string;
      resolveLocationAttempt(id, { kind: 'lowAccuracy', evidence: { ...DEVICE, latitude: 11.1111, longitude: 22.2222, accuracyMeters: 900 } });
    });
    const r = await render();
    const retry = pressables(r, 'capture-location-candidate-retry')[0];
    const icons = retry.findAllByType(Icon);
    expect(icons.map(i => i.props.name)).toEqual(['locate-fixed']);
    expect(icons[0].props.size).toBe('md'); // md = 20 dp
    expect(texts(r)).toContain(en.capture.location.candidate.retry);
  });

  test('UNKNOWN candidate: accuracy is "Not available" (never 0 m); explicit acceptance records it and keeps it UNKNOWN', async () => {
    await startAtLocation();
    await act(() => {
      const id = startLocationAttempt() as string;
      resolveLocationAttempt(id, { kind: 'located', evidence: NO_OPTIONALS });
    });
    let r = await render();
    expect(texts(r)).toContain(en.capture.location.candidate.unknownTitle);
    expect(valueOf(r, 'capture-location-candidate-accuracy')).toBe(en.capture.location.candidate.accuracyUnavailable);
    expect(texts(r).join('|')).not.toMatch(/\b0 m/);
    expect(session().locationEvidence).toBeNull();
    await press(r, 'capture-location-candidate-accept');
    r = await render();
    expect(session().locationEvidence).toEqual(NO_OPTIONALS);
    expect(session().location).toEqual({ kind: 'located' });
    expect(has(r, 'capture-location-candidate')).toBe(false);
    expect(has(r, 'capture-location-evidence')).toBe(true);
    expect(has(r, 'capture-location-accuracy-notice-unknown')).toBe(true);
  });

  test('POOR candidate: "Use this location anyway" dispatches the explicit acceptance, keeping the real accuracy and a low-accuracy notice', async () => {
    await startAtLocation();
    await act(() => {
      const id = startLocationAttempt() as string;
      resolveLocationAttempt(id, { kind: 'located', evidence: { ...DEVICE, accuracyMeters: 75 } });
    });
    let r = await render();
    expect(session().locationEvidence).toBeNull();
    expect(valueOf(r, 'capture-location-candidate-accuracy')).toBe('75 m');
    await press(r, 'capture-location-candidate-accept');
    r = await render();
    expect(session().locationEvidence?.accuracyMeters).toBe(75);
    expect(valueOf(r, 'capture-location-accuracy')).toBe('75 m');
    expect(has(r, 'capture-location-accuracy-notice-low')).toBe(true);
  });

  test('a pending candidate is never recorded on its own: rendering it changes nothing and shows no accuracy notice', async () => {
    await startAtLocation();
    await act(() => {
      const id = startLocationAttempt() as string;
      resolveLocationAttempt(id, { kind: 'located', evidence: { ...DEVICE, accuracyMeters: 300 } });
    });
    const r = await render();
    expect(session().location.kind).toBe('lowAccuracy');
    expect(session().locationEvidence).toBeNull();
    expect(has(r, 'capture-location-accuracy-notice-fair')).toBe(false);
  });

  test('accuracy notices on the recorded location: none for EXCELLENT and GOOD, a moderate warning for FAIR with the real accuracy', async () => {
    await startAtLocation();
    await withDeviceEvidence({ ...DEVICE, accuracyMeters: 8 });
    let r = await render();
    for (const kind of ['fair', 'low', 'unknown']) expect(has(r, `capture-location-accuracy-notice-${kind}`)).toBe(false);
    await withDeviceEvidence({ ...DEVICE, accuracyMeters: 15 });
    r = await render();
    for (const kind of ['fair', 'low', 'unknown']) expect(has(r, `capture-location-accuracy-notice-${kind}`)).toBe(false);
    await withDeviceEvidence({ ...DEVICE, accuracyMeters: 35.25 });
    r = await render();
    expect(has(r, 'capture-location-accuracy-notice-fair')).toBe(true);
    expect(texts(r)).toContain(en.capture.location.accuracyNotice.fairTitle);
    expect(valueOf(r, 'capture-location-accuracy')).toBe('35.25 m');
    expect(session().locationEvidence?.accuracyMeters).toBe(35.25);
  });

  test('the candidate screen is localized in Sinhala and Tamil and its buttons carry accessible labels', async () => {
    await startAtLocation();
    await act(() => {
      const id = startLocationAttempt() as string;
      resolveLocationAttempt(id, { kind: 'located', evidence: { ...DEVICE, accuracyMeters: 300 } });
    });
    for (const [language, pack] of [['si', si], ['ta', ta]] as const) {
      await setLanguage(language);
      const r = await render();
      expect(texts(r)).toContain(pack.capture.location.candidate.useAnyway);
      expect(texts(r)).toContain(pack.capture.location.candidate.retry);
      const accept = pressables(r, 'capture-location-candidate-accept')[0];
      expect(accept.props.accessibilityHint ?? accept.parent?.props.accessibilityHint).toBeDefined();
    }
    await setLanguage('en');
  });

  test('the wording never offers permission settings, enabling GPS, a map or a pin, and never claims saved or submitted', () => {
    // The map preview copy (F3.3-D2) legitimately talks about the map; this guard covers the rest.
    // The Inspection pin has its own strings (shown only when it is offered); they are left out too.
    const everything = JSON.stringify({ ...en.capture.location, map: undefined, pin: undefined });
    // Only the blocked-permission guidance mentions settings, and it says where the change can be made (never that the app opens them).
    expect(everything).not.toMatch(/enable|turn on|map|pin|open /i);
    const withSettings = Object.entries(en.capture.location.attempt).filter(([, m]) => /settings/i.test(m.body)).map(([k]) => k);
    expect(withSettings).toEqual(['permissionBlocked']);
    expect(en.capture.location.attempt.permissionBlocked.body).toMatch(/can only be changed in the phone’s settings/);
    // The only mention of saving says it has NOT happened.
    expect(en.capture.location.attempt.located.body).toMatch(/not saved or submitted/);
    expect(everything.match(/saved/gi)?.length).toBe(1);
  });
});

describe('retry and evidence preservation', () => {
  test('with the default ports the press ends honestly as "unavailable" and nothing is invented', async () => {
    await startAtLocation();
    const r = await render();
    await press(r, 'capture-location-action');
    expect(has(r, 'capture-location-attempt-unavailable')).toBe(true);
    expect(session().location).toEqual({ kind: 'unavailable' });
    expect(session().locationEvidence).toBeNull();
    expect(has(r, 'capture-location-empty')).toBe(true);
    expect(texts(r)).toContain(en.capture.location.action);
    expect(getCapturePorts().location).toBeDefined();
  });

  test('the press goes through the session holder: a new id, the port asked once, the answer applied', async () => {
    const c = controlledPort();
    await startAtLocation();
    const r = await render();
    await press(r, 'capture-location-action');
    expect(c.calls()).toBe(1);
    const running = session().location;
    expect(running).toMatchObject({ kind: 'requesting', attemptId: expect.any(String) });
    await c.answer({ kind: 'located', evidence: DEVICE });
    expect(session().locationEvidence).toEqual(DEVICE);
    expect(session().location).toEqual({ kind: 'located' });
    expect(valueOf(r, 'capture-location-latitude')).toBe('6.9271');
  });

  test('duplicate taps while requesting do not start a second request', async () => {
    const c = controlledPort();
    await startAtLocation();
    const r = await render();
    await press(r, 'capture-location-action');
    const first = session().location;
    // The busy button ignores presses; even a direct press handler (if any) cannot start another.
    for (const p of pressables(r, 'capture-location-action')) {
      await act(() => p.props.onPress({}));
    }
    await act(() => {});
    expect(c.calls()).toBe(1);
    expect(session().location).toEqual(first);
  });

  test('previous evidence stays visible while a retry is running', async () => {
    const c = controlledPort();
    await startAtLocation();
    await withDeviceEvidence();
    const r = await render();
    await press(r, 'capture-location-action');
    expect(c.calls()).toBe(1);
    expect(has(r, 'capture-location-attempt-requesting')).toBe(true);
    expect(valueOf(r, 'capture-location-latitude')).toBe('6.9271');
    expect(session().locationEvidence).toEqual(DEVICE);
  });

  test('existing GPS evidence + failed retry: the evidence stays and the failure says so', async () => {
    await startAtLocation();
    await withDeviceEvidence();
    answeringPort({ kind: 'noFix' });
    const r = await render();
    await press(r, 'capture-location-action');
    expect(has(r, 'capture-location-attempt-noFix')).toBe(true);
    expect(valueOf(r, 'capture-location-latitude')).toBe('6.9271');
    expect(valueOf(r, 'capture-location-source')).toBe('Device GPS');
    expect(texts(r).join('|')).toContain(en.capture.location.earlierKept);
    expect(session().locationEvidence).toEqual(DEVICE);
  });

  test('existing MANUAL evidence + failed retry: the manual evidence stays, still manual', async () => {
    await startAtLocation();
    await withManualEvidence();
    answeringPort({ kind: 'failed' });
    const r = await render();
    await press(r, 'capture-location-action');
    expect(has(r, 'capture-location-attempt-failed')).toBe(true);
    expect(valueOf(r, 'capture-location-source')).toBe('Manual Selection');
    expect(valueOf(r, 'capture-location-latitude')).toBe('5.5');
    expect(texts(r).join('|')).toContain(en.capture.location.earlierKept);
  });

  test('existing evidence + low-accuracy candidate: the old evidence stays on the Recorded location card and the candidate is shown separately', async () => {
    await startAtLocation();
    await withDeviceEvidence();
    answeringPort({ kind: 'lowAccuracy', evidence: { ...DEVICE_2, accuracyMeters: 700 } });
    const r = await render();
    await press(r, 'capture-location-action');
    expect(has(r, 'capture-location-attempt-lowAccuracy')).toBe(true);
    expect(valueOf(r, 'capture-location-latitude')).toBe('6.9271');
    expect(valueOf(r, 'capture-location-candidate-latitude')).toBe('7.2906');
    expect(valueOf(r, 'capture-location-candidate-accuracy')).toBe('700 m');
    expect(texts(r).join('|')).toContain(en.capture.location.candidate.notReplaced);
    expect(texts(r).join('|')).toContain(en.capture.location.earlierKept);
    expect(session().locationEvidence).toEqual(DEVICE);
    // The explicit action then replaces it, and only then.
    await press(r, 'capture-location-candidate-accept');
    expect(session().locationEvidence?.latitude).toBe(7.2906);
    expect(session().locationEvidence?.accuracyMeters).toBe(700);
  });

  test('existing evidence + Retry GPS from a candidate: a failed retry keeps the recorded location and drops nothing else', async () => {
    await startAtLocation();
    await withDeviceEvidence();
    answeringPort({ kind: 'lowAccuracy', evidence: { ...DEVICE_2, accuracyMeters: 700 } });
    const r = await render();
    await press(r, 'capture-location-action');
    answeringPort({ kind: 'noFix' });
    await press(r, 'capture-location-candidate-retry');
    expect(session().location).toEqual({ kind: 'noFix' });
    expect(session().locationEvidence).toEqual(DEVICE);
    expect(has(r, 'capture-location-candidate')).toBe(false);
  });

  test('a new successful result replaces the older evidence', async () => {
    await startAtLocation();
    await withManualEvidence();
    answeringPort({ kind: 'located', evidence: DEVICE_2 });
    const r = await render();
    await press(r, 'capture-location-action');
    expect(valueOf(r, 'capture-location-latitude')).toBe('7.2906');
    expect(valueOf(r, 'capture-location-source')).toBe('Device GPS');
    expect(valueOf(r, 'capture-location-obtained-at')).toBe('2026-11-16 15:30:00');
    expect(session().locationEvidence).toEqual(DEVICE_2);
  });

  test('retry after a failure starts a NEW attempt with a new id', async () => {
    const c = controlledPort();
    await startAtLocation();
    const r = await render();
    await press(r, 'capture-location-action');
    const firstId = (session().location as { attemptId: string }).attemptId;
    await c.answer({ kind: 'failed' });
    await press(r, 'capture-location-action');
    const secondId = (session().location as { attemptId: string }).attemptId;
    expect(c.calls()).toBe(2);
    expect(secondId).not.toBe(firstId);
  });

  test('a port that throws, or answers with something unknown, ends as "failed" and keeps the evidence', async () => {
    await startAtLocation();
    await withDeviceEvidence();
    answeringPort(() => {
      throw new Error('boom');
    });
    const r = await render();
    await press(r, 'capture-location-action');
    expect(session().location).toEqual({ kind: 'failed' });
    expect(session().locationEvidence).toEqual(DEVICE);
    setCapturePorts({ location: { requestLocation: async () => ({ kind: 'bogus' }) as unknown as LocationResult } });
    await press(r, 'capture-location-action');
    expect(session().location).toEqual({ kind: 'failed' });
    expect(session().locationEvidence).toEqual(DEVICE);
  });

  test('photos and the rest of the session are untouched by the attempts', async () => {
    await startAtLocation();
    await act(() => {
      dispatchCapture({ type: 'photoAdded', photo: { id: 'p1', uri: 'ref-1' }, now: 2 });
    });
    const before = session();
    answeringPort({ kind: 'failed' });
    const r = await render();
    await press(r, 'capture-location-action');
    expect(session().photos).toBe(before.photos);
    expect(session().checks).toBe(before.checks);
    expect(session().id).toBe(before.id);
  });

  test('a late result from an OLD attempt cannot overwrite the current attempt', async () => {
    await startAtLocation();
    let oldId = '';
    await act(() => {
      oldId = startLocationAttempt() as string;
      startLocationAttempt();
    });
    const r = await render();
    const current = session().location;
    await act(() => {
      resolveLocationAttempt(oldId, { kind: 'located', evidence: DEVICE });
    });
    expect(session().location).toEqual(current);
    expect(session().locationEvidence).toBeNull();
    expect(has(r, 'capture-location-attempt-requesting')).toBe(true);
    expect(has(r, 'capture-location-evidence')).toBe(false);
  });

  test('manual evidence stays protected from a late GPS result', async () => {
    const c = controlledPort();
    await startAtLocation();
    const r = await render();
    await press(r, 'capture-location-action');
    await act(() => {
      dispatchCapture({ type: 'manualLocationSelected', latitude: 5.5, longitude: 6.5, now: at(10, 0, 0) });
    });
    await c.answer({ kind: 'located', evidence: DEVICE });
    expect(session().locationEvidence?.source).toBe('manual');
    expect(valueOf(r, 'capture-location-source')).toBe('Manual Selection');
    expect(valueOf(r, 'capture-location-latitude')).toBe('5.5');
  });

  test('leaving the screen mid-attempt is safe: no error, and the late answer still lands in the session', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const c = controlledPort();
    await startAtLocation();
    const r = await render();
    await press(r, 'capture-location-action');
    await ReactTestRenderer.act(async () => {
      r.unmount();
    });
    await c.answer({ kind: 'located', evidence: DEVICE });
    expect(session().locationEvidence).toEqual(DEVICE);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  test('a discarded session ignores a late answer', async () => {
    const c = controlledPort();
    await startAtLocation();
    const r = await render();
    await press(r, 'capture-location-action');
    await act(() => dispatchCapture({ type: 'discard', now: 9 }));
    await c.answer({ kind: 'located', evidence: DEVICE });
    expect(getCaptureState().kind).toBe('discarded');
    expect(r).toBeDefined();
  });
});

describe('navigation', () => {
  test('Next is never blocked by a missing location (no mandatory-location rule is approved) and goes to Photos', async () => {
    await startAtLocation();
    const r = await render();
    await press(r, 'capture-next');
    expect(session().step).toBe('photos');
    expect(mockNavigate).toHaveBeenCalledWith('CapturePhotos');
  });

  test('Back goes back, and Next keeps the evidence', async () => {
    await startAtLocation();
    await withDeviceEvidence();
    const r = await render();
    await press(r, 'capture-back');
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    await press(r, 'capture-next');
    expect(session().locationEvidence).toEqual(DEVICE);
  });

  test('the capture routes are unchanged', () => {
    for (const name of ['CaptureLocation', 'CapturePhotos', 'CaptureDetails', 'CaptureReview']) {
      expect(FLOW_ROUTE_NAMES as readonly string[]).toContain(name);
    }
    const source = fs.readFileSync(path.join(__dirname, '..', 'screens', 'LocationStep.tsx'), 'utf8');
    expect(code(source)).not.toMatch(/navigate\(|useNavigation|navigation\./);
  });
});

describe('localization', () => {
  const flatten = (value: unknown, prefix = ''): Record<string, string> =>
    Object.entries(value as Record<string, unknown>).reduce<Record<string, string>>((all, [key, item]) => {
      const name = prefix ? `${prefix}.${key}` : key;
      return typeof item === 'string' ? { ...all, [name]: item } : { ...all, ...flatten(item, name) };
    }, {});
  const holes = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join(',');

  test('every location key exists in English, Sinhala and Tamil, with the same placeholders', () => {
    const base = flatten(en.capture.location);
    expect(Object.keys(base).length).toBe(98);
    for (const locale of [si, ta]) {
      const other = flatten(locale.capture.location);
      expect(Object.keys(other).sort()).toEqual(Object.keys(base).sort());
      for (const key of Object.keys(base)) {
        expect(other[key].trim().length).toBeGreaterThan(0);
        expect(holes(other[key])).toBe(holes(base[key]));
        expect(other[key]).not.toBe(base[key]);
      }
    }
  });

  test('all twelve attempt kinds have their own title in each language (never merged)', () => {
    for (const locale of [en, si, ta]) {
      const titles = Object.values(locale.capture.location.attempt).map(message => message.title);
      expect(titles).toHaveLength(12);
      expect(new Set(titles).size).toBe(12);
    }
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('the screen follows the selected language (%s)', async (language, locale) => {
    await startAtLocation();
    await act(() => {
      const id = startLocationAttempt() as string;
      resolveLocationAttempt(id, { kind: 'permissionDenied' });
    });
    await setLanguage(language);
    const r = await render();
    expect(texts(r)).toEqual(
      expect.arrayContaining([
        locale.capture.location.explanation,
        locale.capture.location.attempt.permissionDenied.title,
        locale.capture.location.emptyTitle,
        locale.capture.location.action,
      ]),
    );
  });

  test('evidence labels and provenance follow the language (si)', async () => {
    await startAtLocation();
    await withManualEvidence();
    await setLanguage('si');
    const r = await render();
    expect(valueOf(r, 'capture-location-source')).toBe(si.capture.location.source.manual);
    expect(texts(r)).toContain(si.capture.location.rows.latitude);
  });

  test('the Location components contain no hardcoded user-facing text', () => {
    const source = code(fs.readFileSync(path.join(__dirname, '..', 'screens', 'LocationStep.tsx'), 'utf8'));
    expect(source).not.toMatch(/(title|body|label)=["'][A-Za-z]/);
    expect(source).not.toMatch(/>\s*[A-Z][a-z]+(\s[a-z]+)*\s*</);
    expect(source).toMatch(/t\('capture\.location\./);
  });
});

describe('approximate location permission guidance (P5)', () => {
  const GUIDE = 'capture-location-approximate-guidance';
  const grantLevel = (level: LocationPermissionLevel) => {
    const reader = jest.fn(async () => level);
    setLocationPermissionLevelReader(reader);
    return reader;
  };

  test('shown only for approximate-only permission', async () => {
    for (const [level, shown] of [['approximate', true], ['precise', false], ['none', false], ['unknown', false]] as const) {
      resetApproximateGuidance();
      grantLevel(level);
      await startAtLocation();
      const r = await render();
      expect(has(r, GUIDE)).toBe(shown);
      await t.unmountAll();
      resetCaptureSession();
    }
  });

  test('not shown when no reader is registered (default is unknown)', async () => {
    await startAtLocation();
    const r = await render();
    expect(has(r, GUIDE)).toBe(false);
    expect(await readLocationPermissionLevel()).toBe('unknown');
  });

  test('wording: informative, never promises an accuracy, never forces precise, and can be dismissed', async () => {
    grantLevel('approximate');
    await startAtLocation();
    const r = await render();
    expect(texts(r)).toContain(en.capture.location.approximateGuidance.title);
    const body = en.capture.location.approximateGuidance.body;
    expect(texts(r)).toContain(body);
    expect(body).toMatch(/may be less accurate/);
    expect(body).toMatch(/keep using approximate/);
    expect(body).not.toMatch(/\b\d+\s*(m|metres|meters)\b|always|must|required|need to|\bexact(ly)?\b|perfect|guarantee/i);
  });

  test('dismissal hides it and keeps it hidden after the screen is shown again', async () => {
    grantLevel('approximate');
    await startAtLocation();
    let r = await render();
    await press(r, 'capture-location-approximate-guidance-dismiss');
    expect(has(r, GUIDE)).toBe(false);
    await t.unmountAll();
    r = await render();
    expect(has(r, GUIDE)).toBe(false);
  });

  test('it does not request or change any permission: only the status reader is called, and no GPS attempt starts', async () => {
    const reader = grantLevel('approximate');
    const port = answeringPort({ kind: 'noFix' });
    await startAtLocation();
    await render();
    expect(reader).toHaveBeenCalled();
    expect(port.requestLocation).not.toHaveBeenCalled();
    expect(session().location).toEqual({ kind: 'notInitialized' });
  });

  test('it never blocks the step: Next still goes on and the guidance changes no session data', async () => {
    grantLevel('approximate');
    await startAtLocation();
    const r = await render();
    const before = session();
    expect(has(r, GUIDE)).toBe(true);
    expect(session().locationEvidence).toBeNull();
    await press(r, 'capture-next');
    expect(mockNavigate).toHaveBeenCalled();
    expect(session().locationEvidence).toBe(before.locationEvidence);
  });

  test('accuracy policy is unchanged while it is shown: a poor fix is still a candidate and a good fix is still accepted', async () => {
    grantLevel('approximate');
    await startAtLocation();
    await act(() => {
      const id = startLocationAttempt() as string;
      resolveLocationAttempt(id, { kind: 'located', evidence: { ...DEVICE, accuracyMeters: 100 } });
    });
    let r = await render();
    expect(session().location.kind).toBe('lowAccuracy');
    expect(session().locationEvidence).toBeNull();
    expect(has(r, GUIDE)).toBe(true);
    expect(has(r, 'capture-location-candidate')).toBe(true);
    await act(() => {
      const id = startLocationAttempt() as string;
      resolveLocationAttempt(id, { kind: 'located', evidence: { ...DEVICE, accuracyMeters: 12 } });
    });
    r = await render();
    expect(session().locationEvidence?.accuracyMeters).toBe(12);
  });

  test('the guidance is re-read after an attempt ends (a permission dialog may have changed it)', async () => {
    let level: LocationPermissionLevel = 'none';
    setLocationPermissionLevelReader(async () => level);
    await startAtLocation();
    let r = await render();
    expect(has(r, GUIDE)).toBe(false);
    level = 'approximate';
    answeringPort({ kind: 'noFix' });
    await press(r, 'capture-location-action');
    r = await render();
    expect(has(r, GUIDE)).toBe(true);
  });

  test('Sinhala and Tamil guidance are shown (wording pending native review)', async () => {
    grantLevel('approximate');
    await startAtLocation();
    for (const [language, pack] of [['si', si], ['ta', ta]] as const) {
      await setLanguage(language);
      const r = await render();
      expect(texts(r)).toContain(pack.capture.location.approximateGuidance.title);
      expect(texts(r)).toContain(pack.capture.location.approximateGuidance.dismiss);
      await t.unmountAll();
    }
    await setLanguage('en');
  });
});
