/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import i18n from '../src/i18n';
import { ResetSuccessScreen } from '../src/features/auth/screens/ResetSuccessScreen';
import { SetNewPasswordScreen } from '../src/features/auth/screens/SetNewPasswordScreen';
import { byTestId, createTestRenderer } from '../test-utils/render';
import {
  hasTestId,
  inputById,
  isDisabled,
  leafTexts,
  press,
  pressableById,
  resetAuthTestState,
  svgCount,
  tr,
  type,
} from '../test-utils/authScreens';

const t = createTestRenderer();
const en = tr('en');
afterEach(async () => {
  await t.unmountAll();
  await resetAuthTestState();
});

const GOOD = 'Abcdefgh1!xy';
const render = (props: Partial<React.ComponentProps<typeof SetNewPasswordScreen>> = {}) =>
  t.render(<SetNewPasswordScreen onSubmit={() => {}} onBack={() => {}} {...props} />);
const focus = (r: ReactTestRenderer.ReactTestRenderer, id: string) =>
  ReactTestRenderer.act(() => inputById(r, id).props.onFocus());
const blur = (r: ReactTestRenderer.ReactTestRenderer, id: string) =>
  ReactTestRenderer.act(() => inputById(r, id).props.onBlur());
const progress = (met: number) => en('auth.newPassword.progress', { met, total: 5 });

describe('New password: default', () => {
  test('shows both required, masked fields and a disabled "Reset password"', async () => {
    const r = await render();
    const texts = leafTexts(r);
    expect(texts).toContain(en('auth.newPassword.title'));
    expect(texts).toContain(en('auth.newPassword.newPassword'));
    expect(texts).toContain(en('auth.newPassword.confirm'));
    expect(inputById(r, 'new-password-new').props.secureTextEntry).toBe(true);
    expect(inputById(r, 'new-password-confirm').props.secureTextEntry).toBe(true);
    expect(isDisabled(r, 'new-password-reset')).toBe(true);
    expect(hasTestId(r, 'new-password-requirements')).toBe(false);
  });

  test('each field has its own Show/Hide control with spoken labels', async () => {
    const r = await render();
    const toggles = r.root.findAll(n => n.props.testID === 'textfield-password-toggle' && typeof n.props.onPress === 'function');
    expect(toggles).toHaveLength(2);
    for (const toggle of toggles) {
      expect(toggle.props.accessibilityLabel).toBe(en('auth.common.showPassword'));
    }
    await ReactTestRenderer.act(() => toggles[0].props.onPress({}));
    expect(inputById(r, 'new-password-new').props.secureTextEntry).toBe(false);
    expect(inputById(r, 'new-password-confirm').props.secureTextEntry).toBe(true);
  });
});

describe('New password: requirements checklist', () => {
  test('appears when the New password field is focused, at 0 of 5', async () => {
    const r = await render();
    await focus(r, 'new-password-new');
    expect(hasTestId(r, 'new-password-requirements')).toBe(true);
    expect(leafTexts(r)).toContain(en('auth.newPassword.requirementsTitle'));
    expect(leafTexts(r)).toContain(progress(0));
    for (const id of ['minLength', 'uppercase', 'lowercase', 'digit', 'special']) {
      expect(leafTexts(r)).toContain(en(`auth.newPassword.rules.${id}`));
    }
  });

  test('updates live from 0 to 5 as each rule is met', async () => {
    const r = await render();
    await focus(r, 'new-password-new');
    const steps: [string, number][] = [['a', 1], ['aA', 2], ['aA1', 3], ['aA1!', 4], ['aA1!xxxxxxxx', 5]];
    for (const [value, met] of steps) {
      await type(r, 'new-password-new', value);
      expect(leafTexts(r)).toContain(met === 5 ? en('auth.newPassword.allMet') : progress(met));
    }
  });

  test('a rule is spoken as met or not met', async () => {
    const r = await render();
    await focus(r, 'new-password-new');
    await type(r, 'new-password-new', 'a');
    const label = (id: string) => r.root.findAll(n => n.props.testID === `new-password-requirements-rule-${id}` && typeof n.type === 'string')[0].props.accessibilityLabel;
    expect(label('lowercase')).toBe(`${en('auth.newPassword.rules.lowercase')}, ${en('auth.newPassword.met')}`);
    expect(label('digit')).toBe(`${en('auth.newPassword.rules.digit')}, ${en('auth.newPassword.unmet')}`);
  });

  test('stays visible while rules are unmet, even after the field loses focus', async () => {
    const r = await render();
    await focus(r, 'new-password-new');
    await type(r, 'new-password-new', 'abc');
    await blur(r, 'new-password-new');
    expect(hasTestId(r, 'new-password-requirements')).toBe(true);
  });

  test('is hidden after blur when all rules are met but the passwords do not match (Figma mismatch)', async () => {
    const r = await render();
    await focus(r, 'new-password-new');
    await type(r, 'new-password-new', GOOD);
    await blur(r, 'new-password-new');
    await type(r, 'new-password-confirm', 'different');
    expect(hasTestId(r, 'new-password-requirements')).toBe(false);
  });

  test('whitespace is not a special character', async () => {
    const r = await render();
    await focus(r, 'new-password-new');
    await type(r, 'new-password-new', 'Abcdefgh1 xy');
    expect(leafTexts(r)).toContain(progress(4));
    await type(r, 'new-password-new', 'Abcdefgh1€xy');
    expect(leafTexts(r)).toContain(progress(4));
  });
});

describe('New password: mismatch and ready', () => {
  test('mismatch shows the message and keeps Reset disabled', async () => {
    const r = await render();
    await type(r, 'new-password-new', GOOD);
    await type(r, 'new-password-confirm', GOOD + 'x');
    expect(leafTexts(r)).toContain(en('auth.newPassword.mismatch'));
    expect(isDisabled(r, 'new-password-reset')).toBe(true);
  });

  test('no mismatch message while the confirmation is empty', async () => {
    const r = await render();
    await type(r, 'new-password-new', GOOD);
    expect(leafTexts(r)).not.toContain(en('auth.newPassword.mismatch'));
  });

  test('a matching confirmation with an unmet rule is still not ready', async () => {
    const r = await render();
    await type(r, 'new-password-new', 'short1!A');
    await type(r, 'new-password-confirm', 'short1!A');
    expect(isDisabled(r, 'new-password-reset')).toBe(true);
  });

  test('ready: all rules met and matching enables Reset and shows the checklist as met', async () => {
    const r = await render();
    await type(r, 'new-password-new', GOOD);
    await type(r, 'new-password-confirm', GOOD);
    expect(isDisabled(r, 'new-password-reset')).toBe(false);
    expect(hasTestId(r, 'new-password-requirements')).toBe(true);
    expect(leafTexts(r)).toContain(en('auth.newPassword.allMet'));
    expect(leafTexts(r)).not.toContain(en('auth.newPassword.mismatch'));
  });

  test('Reset calls onSubmit with no password, and clears both fields', async () => {
    const onSubmit = jest.fn();
    const r = await render({ onSubmit });
    await type(r, 'new-password-new', GOOD);
    await type(r, 'new-password-confirm', GOOD);
    await press(r, 'new-password-reset');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]).toEqual([]);
    expect(inputById(r, 'new-password-new').props.value).toBe('');
    expect(inputById(r, 'new-password-confirm').props.value).toBe('');
  });

  test('Reset does nothing while not ready', async () => {
    const onSubmit = jest.fn();
    const r = await render({ onSubmit });
    ReactTestRenderer.act(() => pressableById(r, 'new-password-reset').props.onPress({}));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test('the back button calls onBack', async () => {
    const onBack = jest.fn();
    const r = await render({ onBack });
    const back = r.root.findAll(n => n.props.accessibilityLabel === en('nav.back') && typeof n.props.onPress === 'function')[0];
    ReactTestRenderer.act(() => back.props.onPress({}));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('the screen never stores or logs the passwords', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    const r = await render();
    await type(r, 'new-password-new', GOOD);
    await type(r, 'new-password-confirm', GOOD);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });
});

describe('Reset success', () => {
  const success = (props: Partial<React.ComponentProps<typeof ResetSuccessScreen>> = {}) =>
    t.render(<ResetSuccessScreen onBackToSignIn={() => {}} onBack={() => {}} {...props} />);

  test('shows the approved confirmation and says plainly that nothing was changed', async () => {
    const r = await success();
    const texts = leafTexts(r);
    expect(texts).toContain(en('auth.success.title'));
    expect(texts).toContain(en('auth.success.bannerTitle'));
    expect(texts).toContain(en('auth.success.bannerBody'));
    expect(texts).toContain(en('auth.success.demoNotice'));
  });

  test('"Back to sign in" and the back button call their handlers', async () => {
    const onBackToSignIn = jest.fn();
    const onBack = jest.fn();
    const r = await success({ onBackToSignIn, onBack });
    await press(r, 'reset-success-back-to-sign-in');
    expect(onBackToSignIn).toHaveBeenCalledTimes(1);
    const back = r.root.findAll(n => n.props.accessibilityLabel === en('nav.back') && typeof n.props.onPress === 'function')[0];
    ReactTestRenderer.act(() => back.props.onPress({}));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('the success banner uses an icon as well as text', async () => {
    const r = await success();
    expect(svgCount(byTestId(r, 'reset-success-banner'))).toBeGreaterThan(0);
  });
});

describe('New password and success: Sinhala and Tamil', () => {
  test.each(['si', 'ta'] as const)('render the %s text', async lang => {
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage(lang);
    });
    const r = await render();
    await focus(r, 'new-password-new');
    expect(leafTexts(r)).toEqual(
      expect.arrayContaining([
        tr(lang)('auth.newPassword.title'),
        tr(lang)('auth.newPassword.requirementsTitle'),
        tr(lang)('auth.newPassword.progress', { met: 0, total: 5 }),
        tr(lang)('auth.newPassword.rules.minLength'),
      ]),
    );
    await t.unmountAll();
    const s = await t.render(<ResetSuccessScreen onBackToSignIn={() => {}} onBack={() => {}} />);
    expect(leafTexts(s)).toContain(tr(lang)('auth.success.demoNotice'));
  });
});

describe('New password: a reset that could not be completed', () => {
  const fillGood = async (r: ReactTestRenderer.ReactTestRenderer) => {
    await type(r, 'new-password-new', GOOD);
    await type(r, 'new-password-confirm', GOOD);
  };

  test('the "unavailable" prop shows the existing service-unavailable message', async () => {
    const r = await render({ unavailable: true });
    expect(hasTestId(r, 'new-password-unavailable')).toBe(true);
    expect(leafTexts(r)).toEqual(
      expect.arrayContaining([en('auth.verify.unavailableTitle'), en('auth.verify.unavailableBody')]),
    );
    expect(isDisabled(r, 'new-password-reset')).toBe(true);
  });

  test('no message by default', async () => {
    const r = await render();
    expect(hasTestId(r, 'new-password-unavailable')).toBe(false);
  });

  test('a submit that resolves to false keeps both typed passwords', async () => {
    const onSubmit = jest.fn(async () => false);
    const r = await render({ onSubmit });
    await fillGood(r);
    await press(r, 'new-password-reset');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(inputById(r, 'new-password-new').props.value).toBe(GOOD);
    expect(inputById(r, 'new-password-confirm').props.value).toBe(GOOD);
    expect(isDisabled(r, 'new-password-reset')).toBe(false);
  });

  test('a submit that resolves to true or nothing clears both passwords', async () => {
    for (const result of [true, undefined]) {
      const r = await render({ onSubmit: async () => result });
      await fillGood(r);
      await press(r, 'new-password-reset');
      expect(inputById(r, 'new-password-new').props.value).toBe('');
      expect(inputById(r, 'new-password-confirm').props.value).toBe('');
      await t.unmountAll();
    }
  });
});
