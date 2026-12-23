/**
 * @format
 * Mobile P0 Submit slice: the Review step offers the real Submit action ONLY when the gate (an API base URL, i.e. a development build)
 * is on; with it off the Review step is the old read-only view.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import { CaptureReviewScreen } from '../screens/CaptureStepScreens';
import { isSubmitAvailable } from '../submit/submitGate';
import { CAPTURE_STEPS } from '../capture/session';
import { dispatchCapture, resetCaptureSession, startCaptureSession } from '../capture/useCaptureSession';
import { hostElements } from '../../../../test-utils/render';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), addListener: jest.fn(() => () => undefined) }),
}));

const gate = isSubmitAvailable as jest.Mock;
const has = (r: ReactTestRenderer.ReactTestRenderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;

async function renderReview() {
  startCaptureSession();
  for (const next of CAPTURE_STEPS.slice(1, CAPTURE_STEPS.indexOf('review') + 1)) dispatchCapture({ type: 'goToStep', step: next, now: 1 });
  let r!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    r = ReactTestRenderer.create(
      <SafeAreaProvider>
        <CaptureReviewScreen />
      </SafeAreaProvider>,
    );
  });
  return r;
}

beforeEach(async () => {
  resetCaptureSession();
  await ReactTestRenderer.act(async () => {
    await i18n.changeLanguage('en');
  });
});
afterEach(() => gate.mockReturnValue(false));

describe('the Review step and the Submit gate', () => {
  it('gate off (release, or any build without an API base URL): the read-only Review, no Submit button, nothing about sending', async () => {
    gate.mockReturnValue(false);
    const r = await renderReview();
    expect(has(r, 'submit-button')).toBe(false);
    expect(has(r, 'capture-review-notice')).toBe(true);
    expect(hostElements(r, 'Text').map(n => n.children.join('')).join(' ')).not.toMatch(/Submit observation/);
  });

  it('gate on: the Submit button is offered, disabled while the entries are incomplete, with the reasons listed', async () => {
    gate.mockReturnValue(true);
    const r = await renderReview();
    expect(has(r, 'submit-button')).toBe(true);
    expect(has(r, 'submit-blocked')).toBe(true);
    const button = r.root.findAll(n => n.props.testID === 'submit-button' && typeof n.props.onPress === 'function').pop();
    expect(button?.props.accessibilityState?.disabled === true || button?.props.disabled === true).toBe(true);
    expect(has(r, 'capture-review-notice')).toBe(false);
    expect(has(r, 'capture-discard')).toBe(true);
  });
});
