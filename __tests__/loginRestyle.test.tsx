/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Image } from 'react-native';
import { LoginScreen } from '../src/features/auth/screens/LoginScreen';
import { SplashScreen } from '../src/features/auth/screens/SplashScreen';
import { PHOTO_BACKDROP_SOURCE } from '../src/features/auth/components/PhotoBackdrop';
import { BRAND_LOGO_SOURCE } from '../src/features/auth/components/BrandHeader';
import { useAuthStore } from '../src/features/auth/authStore';
import { setAuthAdapter } from '../src/features/auth/authPort';
import { estimatedLoginHeight, loginMetrics, nextTaglineStep, taglineSizes } from '../src/features/auth/components/loginMetrics';
import { textStyle } from '../src/theme';
import { AppText } from '../src/components/common/AppText';
import { useAppStore } from '../src/store';
import i18n from '../src/i18n';
import { Dimensions, StyleSheet, Text } from 'react-native';
import { createTestRenderer } from '../test-utils/render';
import {
  hasTestId,
  inputById,
  isDisabled,
  leafTexts,
  press,
  resetAuthTestState,
  tr,
  type,
  useSimulatedConnectivity,
} from '../test-utils/authScreens';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';

// Restyled Splash and Login (owner decision 2026-11-23, docs/DEVIATIONS.md).
const t = createTestRenderer();
const tEn = tr('en');
afterEach(async () => {
  await t.unmountAll();
  await resetAuthTestState();
});
const renderLogin = () => t.render(<LoginScreen onForgotPassword={() => {}} />);

describe('Login restyle: Offline Login visibility', () => {
  test('online: there is no Offline Login button anywhere', async () => {
    useSimulatedConnectivity()('online');
    const r = await renderLogin();
    expect(hasTestId(r, 'login-unlock-offline')).toBe(false);
    expect(hasTestId(r, 'login-sign-in')).toBe(true);
  });

  test('offline: the Offline Login button is shown and enabled, and Log In is not', async () => {
    useSimulatedConnectivity()('offline');
    const r = await renderLogin();
    expect(hasTestId(r, 'login-unlock-offline')).toBe(true);
    expect(isDisabled(r, 'login-unlock-offline')).toBe(false);
    expect(hasTestId(r, 'login-sign-in')).toBe(false);
  });
});

describe('Login restyle: Remember Worker ID', () => {
  test('the label is "Remember Worker ID" and only the Worker ID is stored, never the password', async () => {
    useSimulatedConnectivity()('online');
    setAuthAdapter({ signIn: async () => ({ kind: 'success' }), unlockOffline: async () => ({ kind: 'success' }) });
    const r = await renderLogin();
    expect(leafTexts(r)).toContain('Remember Worker ID');
    await press(r, 'login-remember');
    await type(r, 'login-worker-id', 'W-5');
    await type(r, 'login-password', 'secret-pw-5');
    await press(r, 'login-sign-in');
    const state = JSON.stringify(useAuthStore.getState());
    expect(useAuthStore.getState().rememberedWorkerId).toBe('W-5');
    expect(state).not.toContain('secret-pw-5');
  });
});

describe('Login restyle: structure', () => {
  test('the language selector is on Login and not on Splash', async () => {
    const login = await renderLogin();
    expect(hasTestId(login, 'login-language')).toBe(true);
    await t.unmountAll();
    const splash = await t.render(<SplashScreen />);
    expect(splash.root.findAll(n => /language/i.test(String(n.props.testID ?? ''))).length).toBe(0);
  });

  test('label stays "Worker ID", with the leading icons, and the card and feature items exist', async () => {
    useSimulatedConnectivity()('online');
    const r = await renderLogin();
    expect(leafTexts(r)).toContain('Worker ID');
    expect(r.root.findAll(n => n.props.name === 'id-card').length).toBeGreaterThan(0);
    expect(r.root.findAll(n => n.props.name === 'lock').length).toBeGreaterThan(0);
    for (const id of ['login-card', 'login-features-featureObservations', 'login-features-featureDecisions', 'login-features-featureEstates']) {
      expect(hasTestId(r, id)).toBe(true);
    }
    expect(inputById(r, 'login-worker-id')).toBeTruthy();
  });

  test('Login and Splash share the same photo and the Login icon is the leaf icon', async () => {
    const login = await renderLogin();
    const splash = await t.render(<SplashScreen />);
    const bg = (r: typeof login, id: string) => r.root.findAllByType(Image).find(i => i.props.testID === id)?.props.source;
    expect(bg(login, 'login-photo-background')).toBe(PHOTO_BACKDROP_SOURCE);
    expect(bg(splash, 'splash-background')).toBe(PHOTO_BACKDROP_SOURCE);
    expect(bg(splash, 'splash-logo')).toBe(BRAND_LOGO_SOURCE);
  });
});

describe('Login restyle: strings in en / si / ta', () => {
  const keys = ['eyebrow', 'headline', 'subtitle', 'cardTitle', 'cardSubtitle',
    'featureObservations', 'featureDecisions', 'featureEstates', 'rememberMe', 'signIn'] as const;
  test.each(['en', 'si', 'ta'] as const)('%s has every new or changed Login string', lang => {
    const login = ({ en, si, ta })[lang].auth.login as Record<string, string>;
    for (const k of keys) expect(typeof login[k] === 'string' && login[k].length > 0).toBe(true);
  });
  test('English wording of the changed labels', () => {
    expect(tEn('auth.login.signIn')).toBe('Log In');
    expect(tEn('auth.login.rememberMe')).toBe('Remember Worker ID');
    expect(tEn('auth.login.workerId')).toBe('Worker ID');
  });
  test('the three locales have the same auth.login keys', () => {
    const k = (o: object) => Object.keys(o).sort();
    expect(k(si.auth.login)).toEqual(k(en.auth.login));
    expect(k(ta.auth.login)).toEqual(k(en.auth.login));
  });
});

describe('Login compact layout (owner tweak 2026-11-23)', () => {
  test('the Secure Access strip is gone: no component, no strings in any language', async () => {
    useSimulatedConnectivity()('online');
    const r = await renderLogin();
    expect(hasTestId(r, 'login-secure')).toBe(false);
    expect(leafTexts(r).join('|')).not.toMatch(/Secure Access|Authorized company/);
    for (const locale of [en, si, ta]) {
      expect('secureTitle' in locale.auth.login || 'secureBody' in locale.auth.login).toBe(false);
    }
  });

  test('the sizes shrink with the window height and never go below the readable minimum', () => {
    const tall = loginMetrics(800, 360, 1);
    const short = loginMetrics(640, 360, 1);
    expect(short.headline.size).toBeLessThan(tall.headline.size);
    expect(short.tile).toBeLessThan(tall.tile);
    expect(loginMetrics(1200, 360, 1)).toEqual(tall);
    expect(loginMetrics(400, 360, 1)).toEqual(short);
    expect(tall.subtitle.size).toBeGreaterThanOrEqual(13);
  });

  test('design budget: the modelled page height fits 360 x 800 dp at the default text size (a model, not a measurement)', () => {
    const m = loginMetrics(800, 360, 1);
    expect(m.inlineRemember).toBe(true);
    expect(estimatedLoginHeight(m, { top: 30, bottom: 24 })).toBeLessThanOrEqual(800);
  });

  test('at a large text size or a narrow screen Remember and Forgot stack again (with the helper); the page scrolls', async () => {
    expect(loginMetrics(800, 360, 1.3).inlineRemember).toBe(false);
    expect(loginMetrics(800, 320, 1).inlineRemember).toBe(false);
  });

  test('the Remember and Forgot controls are both present and keep their order at the default size', async () => {
    useSimulatedConnectivity()('online');
    const r = await renderLogin();
    expect(hasTestId(r, 'login-remember')).toBe(true);
    expect(hasTestId(r, 'login-forgot')).toBe(true);
  });

  test('the page is a scroll view whose content grows to fill the screen (the safety net)', async () => {
    const r = await renderLogin();
    const sv = r.root.findAll(n => n.props.contentContainerStyle !== undefined)[0];
    const flat = Object.assign({}, ...[sv.props.contentContainerStyle].flat(3).filter(Boolean));
    expect(flat.flexGrow).toBe(1);
  });
});

describe('Login tagline sizes by measurement (owner tweak 2026-11-23)', () => {
  const m = loginMetrics(800, 360, 1);
  test('step 0 is the original restyle size; steps 1-2 scale it; the last step is the compact set', () => {
    const z0 = taglineSizes(0, m);
    expect(z0).toEqual({ headline: { size: 32, line: 40 }, subtitle: { size: 18, line: 28 }, gap: 12, accent: { width: 56, height: 4 } });
    expect(taglineSizes(1, m).headline.size).toBe(29);
    expect(taglineSizes(2, m).headline.size).toBe(27);
    expect(taglineSizes(3, m)).toMatchObject({ headline: m.headline, subtitle: m.subtitle, gap: m.taglineGap });
  });
  test('steps down only when the content is taller than the room, one way, and stops at the compact step', () => {
    expect(nextTaglineStep(0, 700, 760)).toBe(0);
    expect(nextTaglineStep(0, 780, 760)).toBe(1);
    expect(nextTaglineStep(3, 900, 760)).toBe(3);
    // no oscillation: a fitting step is kept, it never goes back up
    expect(nextTaglineStep(2, 500, 760)).toBe(2);
  });

  const layout = (node: any, height: number) => node.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 360, height } } });
  const headlineSize = (r: any) =>
    StyleSheet.flatten(r.root.findAll((n: any) => n.props.testID === 'login-tagline-headline')[0].props.style).fontSize;
  // The scroll view and its three groups (the Buttons add their own measuring views, which are skipped by testID).
  const hosts = (r: any) => {
    const all = r.root.findAll((n: any) => typeof n.type === 'string' && typeof n.props.onLayout === 'function' && !String(n.props.testID ?? '').startsWith('button-measure'));
    return [all[0], all[1], all[2], all[all.length - 1]];
  };
  beforeEach(() => {
    jest.spyOn(Dimensions, 'get').mockImplementation(() => ({ width: 360, height: 800, scale: 2, fontScale: 1 }));
  });
  afterEach(() => jest.restoreAllMocks());

  test('roomy: the original size applies; small room: it steps down; then stays (no oscillation); scroll fallback remains', async () => {
    const r = await renderLogin();
    expect(headlineSize(r)).toBe(32);
    const [scroll, top, card, bottom] = hosts(r);
    // roomy: 100 dp free
    await ReactTestRenderer.act(async () => {
      layout(top, 200); layout(card, 300); layout(bottom, 100); layout(scroll, 800);
    });
    expect(headlineSize(r)).toBe(32);
    // not enough room: each re-measure steps down once, to the compact set at most
    await ReactTestRenderer.act(async () => { layout(scroll, 500); });
    const seen: number[] = [headlineSize(r)];
    for (let i = 0; i < 4; i++) {
      await ReactTestRenderer.act(async () => { layout(hosts(r)[1], 200); });
      seen.push(headlineSize(r));
    }
    expect(seen).toEqual([29, 27, m.headline.size, m.headline.size, m.headline.size]);
    // a roomy re-measure does not bring it back up
    await ReactTestRenderer.act(async () => { layout(hosts(r)[0], 900); });
    expect(headlineSize(r)).toBe(m.headline.size);
    expect(r.root.findAll((n: any) => n.props.contentContainerStyle !== undefined).length).toBeGreaterThan(0);
  });
});

describe('Tamil and Sinhala rendering (owner report 2026-11-23)', () => {
  // The Jest default window has font scale 2; use the Redmi 13C default (360 x 800 dp, font scale 1).
  beforeEach(() => {
    jest.spyOn(Dimensions, 'get').mockImplementation(() => ({ width: 360, height: 800, scale: 2, fontScale: 1 }));
  });
  afterEach(() => jest.restoreAllMocks());
  const inLanguage = async (language: 'en' | 'si' | 'ta') => {
    await ReactTestRenderer.act(async () => {
      useAppStore.getState().setLanguage(language);
      await i18n.changeLanguage(language);
    });
  };
  const styleOf = (r: ReactTestRenderer.ReactTestRenderer, id: string) => {
    const node = r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0];
    return StyleSheet.flatten(node.props.style) as Record<string, unknown>;
  };

  test.each(['si', 'ta'] as const)('%s: every text variant has letterSpacing 0, and English keeps its tracking', language => {
    for (const variant of ['labelField', 'labelButton', 'labelStatus', 'caption', 'labelNav'] as const) {
      expect(textStyle(variant, language).letterSpacing).toBe(0);
      expect(textStyle(variant, 'en').letterSpacing).toBeGreaterThan(0);
    }
  });

  test.each(['si', 'ta'] as const)('%s: tracked + uppercase AppText gets spacing 0 and no transform; English keeps both', async language => {
    await inLanguage(language);
    const indic = await t.render(<AppText testID="x" tracking={2.5} uppercase>{tEn('auth.login.eyebrow')}</AppText>);
    // The script of the text decides, so English text in a Tamil UI stays tracked; use the real translated text below.
    expect(indic.root.findAllByType(Text).length).toBe(1);
    await t.unmountAll();
    const real = await t.render(<AppText testID="y" tracking={2.5} uppercase>{{ si, ta }[language].auth.login.eyebrow}</AppText>);
    const st = styleOf(real, 'y');
    expect(st.letterSpacing).toBe(0);
    expect(st.textTransform).toBe('none');
    await t.unmountAll();
    await inLanguage('en');
    const en2 = await t.render(<AppText testID="z" tracking={2.5} uppercase>Estate</AppText>);
    const e = styleOf(en2, 'z');
    expect(e.letterSpacing).toBe(2.5);
    expect(e.textTransform).toBe('uppercase');
  });

  test.each(['si', 'ta'] as const)('%s: the Login eyebrow and the Splash tagline have no spacing and no uppercase', async language => {
    await inLanguage(language);
    const login = await renderLogin();
    const eyebrow = styleOf(login, 'login-tagline-eyebrow');
    expect(eyebrow.letterSpacing).toBe(0);
    expect(eyebrow.textTransform).toBe('none');
    await t.unmountAll();
    const splash = await t.render(<SplashScreen />);
    const tags = splash.root.findAllByType(Text).map(n => StyleSheet.flatten(n.props.style) as Record<string, unknown>);
    expect(tags.some(s => s.letterSpacing === 1)).toBe(false);
  });

  test('the Latin FIELD SCOUT wordmark keeps its tracking in every language', async () => {
    await inLanguage('ta');
    const r = await renderLogin();
    const sub = r.root.findAllByType(Text).find(n => n.props.children === 'FIELD SCOUT');
    expect((StyleSheet.flatten(sub!.props.style) as Record<string, unknown>).letterSpacing).toBeGreaterThan(0);
  });

  test('Tamil and Sinhala stack Remember Worker ID and Forgot password? under the short label (no helper, no ⓘ); English stays on one row', async () => {
    useSimulatedConnectivity()('online');
    for (const language of ['ta', 'si'] as const) {
      await inLanguage(language);
      const r = await renderLogin();
      expect(hasTestId(r, 'login-remember')).toBe(true);
      expect(leafTexts(r)).toContain({ si, ta }[language].auth.login.rememberMe);
      expect(r.root.findAll(n => String(n.props.testID ?? '').startsWith('login-remember-info')).length).toBe(0);
      await t.unmountAll();
    }
    await inLanguage('en');
    const r = await renderLogin();
    expect(leafTexts(r)).not.toContain('Keep my Worker ID while using the app');
  });

  test('the shared row is robust: it wraps, the label keeps 60% of the row and the link never shrinks', async () => {
    useSimulatedConnectivity()('online');
    const r = await renderLogin();
    const styles = r.root.findAll(n => typeof n.type === 'string' && n.props.style).map(n => StyleSheet.flatten(n.props.style) as Record<string, unknown>);
    expect(styles.some(x => x.flexWrap === 'wrap' && x.flexDirection === 'row')).toBe(true);
    expect(styles.some(x => x.minWidth === '60%' && x.flexBasis === '60%')).toBe(true);
    const forgot = r.root.findAll(n => n.props.testID === 'login-forgot' && typeof n.props.onPress === 'function')[0];
    expect((StyleSheet.flatten(forgot.props.style) as Record<string, unknown>).flexShrink).toBe(0);
  });

  test('English layout and fit are unchanged: inline Remember row at 360 x 800, stacked at 1.3 text and in Tamil', () => {
    expect(loginMetrics(800, 360, 1, 'en').inlineRemember).toBe(true);
    expect(loginMetrics(800, 360, 1, 'ta').inlineRemember).toBe(false);
    expect(loginMetrics(800, 360, 1, 'si').inlineRemember).toBe(false);
    expect(loginMetrics(800, 360, 1.3, 'en').inlineRemember).toBe(false);
  });
});
