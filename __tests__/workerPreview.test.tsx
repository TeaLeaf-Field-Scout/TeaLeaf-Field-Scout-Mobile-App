/**
 * @format
 *
 * U1 (developer-control isolation): the debug-only worker-preview switch hides EVERY developer control, and every developer block
 * carries the "Developer only" label while the switch is off. Synthetic data only.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import App from '../src/app/App';
import i18n from '../src/i18n';
import { CreateReceiptDevPanel } from '../src/dev/api/CreateReceiptDevPanel';
import { DEV_ONLY_LABEL } from '../src/dev/DevOnly';
import { isWorkerPreview, setWorkerPreview } from '../src/dev/workerPreview';
import { ResetSuccessScreen } from '../src/features/auth/screens/ResetSuccessScreen';
import { VerifyCodeScreen } from '../src/features/auth/screens/VerifyCodeScreen';
import { useAuthStore } from '../src/features/auth/authStore';
import { createTestRenderer, hostElements } from '../test-utils/render';

const t = createTestRenderer();
type R = ReactTestRenderer.ReactTestRenderer;
const has = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const hasAny = has;
const texts = (r: R) => hostElements(r, 'Text').map(n => n.children.join(''));
const press = (r: R, id: string) =>
  ReactTestRenderer.act(async () => {
    const node = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];
    if (!node) {
      throw new Error(`No pressable "${id}"`);
    }
    node.props.onPress({});
  });

beforeEach(async () => {
  setWorkerPreview(false);
  await i18n.changeLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  await ReactTestRenderer.act(() => {
    setWorkerPreview(false);
    useAuthStore.getState().reset();
  });
});

describe('the worker-preview switch', () => {
  test('is off by default and is a plain in-memory flag', () => {
    expect(isWorkerPreview()).toBe(false);
    setWorkerPreview(true);
    expect(isWorkerPreview()).toBe(true);
    setWorkerPreview(false);
    expect(isWorkerPreview()).toBe(false);
  });
});

describe('Developer tools screen and the single More row', () => {
  test('More has one developer row; the entries and the switch live on the Developer tools screen, each group labelled', async () => {
    useAuthStore.setState({ signedIn: true });
    const r = await t.render(<App />);
    await press(r, 'tab-more');
    expect(has(r, 'open-dev-tools')).toBe(true);
    for (const old of ['open-design-kit', 'open-db-dev', 'open-corrections-dev']) {
      expect(has(r, old)).toBe(false);
    }
    await press(r, 'open-dev-tools');
    for (const id of ['open-design-kit', 'open-db-dev', 'open-corrections-dev', 'dev-tools-preview-toggle']) {
      expect(has(r, id)).toBe(true);
    }
    for (const group of ['interface', 'storage', 'corrections']) {
      expect(has(r, `dev-tools-group-${group}`)).toBe(true);
      expect(has(r, `dev-tools-group-${group}-label`)).toBe(true);
    }
    expect(texts(r).filter(x => x === DEV_ONLY_LABEL)).toHaveLength(3);
  });

  test('turning the worker preview on hides the More row and the grouped entries; the switch stays so it can be turned off', async () => {
    useAuthStore.setState({ signedIn: true });
    const r = await t.render(<App />);
    await press(r, 'tab-more');
    await press(r, 'open-dev-tools');
    await press(r, 'dev-tools-preview-toggle');
    expect(isWorkerPreview()).toBe(true);
    for (const id of ['open-design-kit', 'open-db-dev', 'open-corrections-dev', 'dev-tools-group-interface']) {
      expect(hasAny(r, id)).toBe(false);
    }
    expect(has(r, 'dev-tools-preview-toggle')).toBe(true);
    await press(r, 'dev-tools-preview-toggle');
    expect(isWorkerPreview()).toBe(false);
    expect(has(r, 'open-design-kit')).toBe(true);
  });

  test('with the worker preview on, More has no developer row at all', async () => {
    useAuthStore.setState({ signedIn: true });
    setWorkerPreview(true);
    const r = await t.render(<App />);
    await press(r, 'tab-more');
    expect(hasAny(r, 'open-dev-tools')).toBe(false);
    expect(hasAny(r, 'tab-more')).toBe(true);
  });
});

describe('the DEV pill (sign-in flow)', () => {
  test('is drawn by default and is not drawn while the worker preview is on', async () => {
    const r = await t.render(<App />);
    expect(has(r, 'dev-panel-pill')).toBe(true);
    await ReactTestRenderer.act(() => {
      setWorkerPreview(true);
    });
    expect(hasAny(r, 'dev-panel-pill')).toBe(false);
    await ReactTestRenderer.act(() => {
      setWorkerPreview(false);
    });
    expect(has(r, 'dev-panel-pill')).toBe(true);
  });
});

describe('the demonstration notices (Verify and Reset)', () => {
  const verify = () => (
    <SafeAreaProvider>
      <VerifyCodeScreen
        onVerify={() => {}}
        onResend={() => {}}
        onTryAgain={() => {}}
        onBackToSignIn={() => {}}
        onBack={() => {}}
      />
    </SafeAreaProvider>
  );
  const reset = () => (
    <SafeAreaProvider>
      <ResetSuccessScreen onBack={() => {}} onBackToSignIn={() => {}} />
    </SafeAreaProvider>
  );

  test.each([
    ['verify', verify, 'verify'],
    ['reset', reset, 'reset-success'],
  ])('%s: the notice sits in a "Developer only" block, and neither exists in the worker preview', async (_name, make, testID) => {
    const r = await t.render(make());
    expect(has(r, `${testID}-demo-notice`)).toBe(true);
    expect(has(r, `${testID}-dev-only`)).toBe(true);
    expect(texts(r)).toContain(DEV_ONLY_LABEL);
    await ReactTestRenderer.act(() => {
      setWorkerPreview(true);
    });
    expect(hasAny(r, `${testID}-demo-notice`)).toBe(false);
    expect(hasAny(r, `${testID}-dev-only`)).toBe(false);
    expect(texts(r)).not.toContain(DEV_ONLY_LABEL);
  });
});

describe('the harness section (Review & Submit)', () => {
  test('is a collapsed "Developer only" section: no action is drawn until it is opened, and none while the worker preview is on', async () => {
    const r = await t.render(<CreateReceiptDevPanel />);
    expect(has(r, 'dev-harness-only')).toBe(true);
    expect(texts(r)).toContain(DEV_ONLY_LABEL);
    // Collapsed: the four actions are not in the tree yet.
    for (const id of ['dev-create-receipt', 'dev-upload', 'dev-finalize', 'dev-chain']) {
      expect(hasAny(r, id)).toBe(false);
    }
    await press(r, 'dev-harness-details-header');
    for (const id of ['dev-create-receipt', 'dev-upload', 'dev-finalize', 'dev-chain']) {
      expect(hasAny(r, id)).toBe(true);
    }
    await ReactTestRenderer.act(() => {
      setWorkerPreview(true);
    });
    for (const id of ['dev-harness-only', 'dev-create-receipt-panel', 'dev-create-receipt', 'dev-chain']) {
      expect(hasAny(r, id)).toBe(false);
    }
    expect(texts(r)).not.toContain(DEV_ONLY_LABEL);
  });
});
