import React, { useEffect, useRef, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { LanguageSelector } from '../../../components/common/LanguageSelector';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { TextField } from '../../../components/forms/TextField';
import type { TextInputHandle } from '../../../components/forms/TextField';
import { useKeyboardOverlap } from '../../../components/layout/useKeyboardOverlap';
import { Checkbox } from '../../../components/selection/Checkbox';
import { useConnectivity } from '../../../services/connectivity';
import { useAppStore } from '../../../store';
import { colors, radius, spacing } from '../../../theme';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { LanguageSheet } from '../components/LanguageSheet';
import { LoginBrandHeader, LoginFeatures, LoginTagline } from '../components/LoginBrandBlocks';
import { nextTaglineStep, useLoginMetrics } from '../components/loginMetrics';
import { PhotoBackdrop } from '../components/PhotoBackdrop';
import { getRememberedWorkerIdPort } from '../../../services/preferences/rememberedWorkerId';
import { useAuthStore } from '../authStore';

/** The estate and last-sync line under the form. Supplied by the caller; never invented here. */
export interface LoginScopeSummary {
  estate: string;
  division: string;
  /** Already formatted for display. */
  lastSync: string;
}

export interface LoginScreenProps {
  /** Shown as the footer line when given. Without it no footer is drawn. */
  scope?: LoginScopeSummary;
  onForgotPassword: () => void;
  /**
   * "Back to online login" in the offline layout. The button is drawn only when
   * this is provided; what it does (for example in a debug build) is wired later.
   */
  onBackToOnlineLogin?: () => void;
  testID?: string;
}

type Status = 'idle' | 'loading' | 'failed' | 'unavailable' | 'restartRequired';

/**
 * Login (Figma 353:12075 Online, 353:12126 Offline, and the Validation,
 * Loading, Authentication Failed and Keyboard Open states), RESTYLED on 2026-11-23 by owner decision: a photo background under a dark
 * gradient, the leaf icon and live-text wordmark, a tagline block, a white card with the form, and three feature items. This is an
 * intentional deviation from the Figma Login (docs/DEVIATIONS.md); behaviour is unchanged.
 *
 * - The layout follows the connection state from the connectivity port:
 *   `offline` shows the Offline Login layout (banner, Offline Login button); every
 *   other state shows the online layout. "Offline login" is NOT rendered at all
 *   while online: no node, no disabled button, no reserved space. `unknown`
 *   (the release default) shows the online layout with no connection badge.
 * - Sign-in goes through the auth port. The release default answers
 *   `unavailable`, so nothing can sign in without a registered adapter.
 * - The password lives only in this component's state: it is never stored,
 *   logged or passed anywhere except the auth port, and it is gone when the
 *   screen unmounts. The Worker ID is kept in memory only while Remember Me is on.
 * - The language control opens the language sheet. It never changes the
 *   language by itself.
 */
export function LoginScreen({
  scope,
  onForgotPassword,
  onBackToOnlineLogin,
  testID = 'login',
}: LoginScreenProps) {
  const { t } = useTranslation();
  const connectivity = useConnectivity();
  const offline = connectivity === 'offline';

  const language = useAppStore(s => s.language);
  const setLanguage = useAppStore(s => s.setLanguage);
  const [sheetOpen, setSheetOpen] = useState(false);

  const rememberMe = useAuthStore(s => s.rememberMe);
  const rememberedWorkerId = useAuthStore(s => s.rememberedWorkerId);
  const setRememberMe = useAuthStore(s => s.setRememberMe);
  const rememberWorkerId = useAuthStore(s => s.rememberWorkerId);
  const signIn = useAuthStore(s => s.signIn);
  const unlockOffline = useAuthStore(s => s.unlockOffline);

  const [workerId, setWorkerId] = useState(rememberedWorkerId);
  // A remembered Worker ID restored after the screen opened (start-up restore) pre-fills an empty field; it never overwrites typing.
  useEffect(() => {
    if (rememberedWorkerId !== '') {
      setWorkerId(current => (current === '' ? rememberedWorkerId : current));
    }
  }, [rememberedWorkerId]);
  const [password, setPassword] = useState('');
  // Turning Remember OFF forgets the stored Worker ID at once (AT-03); turning it ON stores nothing until a sign-in succeeds.
  const onRememberChange = (value: boolean) => {
    setRememberMe(value);
    if (!value) {
      getRememberedWorkerIdPort().clear().catch(() => undefined);
    }
  };
  const [submitted, setSubmitted] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const passwordRef = useRef<TextInputHandle>(null);
  const mounted = useRef(true);
  const insets = useSafeAreaInsets();
  // The same keyboard measuring as the other authentication screens: the page above the keyboard shrinks and scrolls.
  const { ref, overlap, scrollProps } = useKeyboardOverlap();
  const keyboardOpen = overlap > 0;
  const m = useLoginMetrics();
  const { width: winW, height: winH, fontScale } = useWindowDimensions();

  // Tagline size step, decided by measurement: start at the original sizes, step down (never up) until the page fits without
  // scrolling. The step resets to 0 only when the window, font scale, language, offline state or a banner changes.
  const bannerShown = offline || status === 'failed' || status === 'unavailable' || status === 'restartRequired';
  const fitKey = `${winW}|${winH}|${fontScale}|${language}|${bannerShown}`;
  const [fit, setFit] = useState({ key: fitKey, step: 0 });
  if (fit.key !== fitKey) {
    setFit({ key: fitKey, step: 0 });
  }
  const sizes = useRef({ top: -1, card: -1, bottom: -1, viewport: -1 });
  const measure = (part: 'top' | 'card' | 'bottom' | 'viewport') => (e: LayoutChangeEvent) => {
    sizes.current[part] = e.nativeEvent.layout.height;
    const { top, card, bottom, viewport } = sizes.current;
    if (keyboardOpen || fit.key !== fitKey || Math.min(top, card, bottom, viewport) < 0) {
      return;
    }
    const natural = top + card + bottom + 2 * m.gap + insets.top + spacing[4] + insets.bottom + m.gap;
    const next = nextTaglineStep(fit.step, natural, viewport);
    if (next !== fit.step) {
      setFit({ key: fitKey, step: next });
    }
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // An old sign-in result ("failed" or "unavailable") described the connection at that time. When the
  // connection state changes it no longer applies, so the banner is cleared. Field validation errors
  // (`submitted`) are not touched, and a sign-in that is still running is left alone.
  const firstConnectivity = useRef(true);
  useEffect(() => {
    if (firstConnectivity.current) {
      firstConnectivity.current = false;
      return;
    }
    setStatus(current => (current === 'failed' || current === 'unavailable' || current === 'restartRequired' ? 'idle' : current));
  }, [connectivity]);

  const loading = status === 'loading';
  const workerIdMissing = submitted && workerId.trim() === '';
  const passwordMissing = submitted && password === '';

  const submit = async () => {
    if (loading) {
      return;
    }
    setSubmitted(true);
    if (workerId.trim() === '' || password === '') {
      setStatus('idle');
      return;
    }
    setStatus('loading');
    const result = offline
      ? await unlockOffline()
      : await signIn({ workerId: workerId.trim(), password });
    // The Worker ID is kept (only with Remember Me) only once sign-in succeeded, never while typing; this never
    // makes it a verified identity. The offline unlock has no typed ID, so it keeps nothing. This runs BEFORE the mounted
    // check: a successful sign-in moves the app to Home and unmounts this screen, and the ID must still be kept then.
    if (result.kind === 'success' && !offline) {
      rememberWorkerId(workerId.trim());
      // Remember ON: keep ONLY the Worker ID on the phone (AT-03). A failed sign-in never reaches here, so it changes nothing stored.
      if (useAuthStore.getState().rememberMe) {
        getRememberedWorkerIdPort().save(workerId.trim()).catch(() => undefined);
      }
    }
    if (!mounted.current) {
      return;
    }
    if (result.kind === 'success') {
      // The password is never kept after it has been used.
      setPassword('');
      setSubmitted(false);
      setStatus('idle');
      return;
    }
    setStatus(result.kind === 'failed' ? 'failed' : result.kind === 'restartRequired' ? 'restartRequired' : 'unavailable');
  };

  const banner =
    status === 'failed' ? (
      <InlineMessage
        testID={`${testID}-failed`}
        tone="error"
        title={t('auth.login.failedTitle')}
        body={t('auth.login.failedBody')}
      />
    ) : status === 'restartRequired' ? (
      <InlineMessage
        testID={`${testID}-restart-required`}
        tone="warning"
        title={t('localData.restartRequired.title')}
        body={t('localData.restartRequired.body')}
      />
    ) : status === 'unavailable' ? (
      <InlineMessage
        testID={`${testID}-unavailable`}
        tone="info"
        title={t('auth.login.unavailable')}
      />
    ) : null;

  const forgot = (
    <Button
      testID={`${testID}-forgot`}
      variant="tertiary"
      label={t('auth.login.forgotPassword')}
      // Figma: right-aligned. The Button hugs its label on the left by default, so say where it goes.
      style={styles.forgotButton}
      // Recovery needs a connection: while offline the link is muted and inert.
      disabled={offline || loading}
      onPress={onForgotPassword}
    />
  );

  const form = (
    <>
      <TextField
        testID={`${testID}-worker-id`}
        label={t('auth.login.workerId')}
        leadingIcon="id-card"
        placeholder={t('auth.login.workerIdPlaceholder')}
        value={workerId}
        onChangeText={setWorkerId}
        error={workerIdMissing ? t('auth.login.workerIdRequired') : undefined}
        disabled={loading}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        // Keep Android from offering to save or fill credentials (the password is never persisted).
        importantForAutofill="no"
        autoComplete="off"
        textContentType="none"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <TextField
        ref={passwordRef}
        testID={`${testID}-password`}
        label={t('auth.login.password')}
        leadingIcon="lock"
        value={password}
        onChangeText={setPassword}
        error={passwordMissing ? t('auth.login.passwordRequired') : undefined}
        disabled={loading}
        secure
        showPasswordLabel={t('auth.common.showPassword')}
        hidePasswordLabel={t('auth.common.hidePassword')}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        importantForAutofill="no"
        autoComplete="off"
        textContentType="none"
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      {/* The Remember row shows ONLY its short label and its checkbox, in every language and at every font size: no helper line and no
          info button. Default text size on a normal-width phone (English): the label and Forgot password? share one row. Otherwise
          (Sinhala, Tamil, large text) the label wraps and Forgot password? sits under it. */}
      {m.inlineRemember ? (
        <View style={styles.rememberRow}>
          <View style={styles.rememberBox}>
            <Checkbox
              testID={`${testID}-remember`}
              label={t('auth.login.rememberMe')}
              checked={rememberMe}
              onCheckedChange={onRememberChange}
            />
          </View>
          {forgot}
        </View>
      ) : (
        <View>
          <Checkbox
            testID={`${testID}-remember`}
            label={t('auth.login.rememberMe')}
            checked={rememberMe}
            onCheckedChange={onRememberChange}
          />
          <View style={styles.forgotRow}>{forgot}</View>
        </View>
      )}
    </>
  );

  const scopeFooter = scope ? (
    <View testID={`${testID}-scope`} accessible style={styles.scope}>
      <AppText variant="caption" color="inverse" style={styles.scopeText}>
        {t('auth.login.estateDivision', {
          estate: scope.estate,
          division: scope.division,
        })}
      </AppText>
      <AppText variant="caption" color="inverse" style={styles.scopeText}>
        {t('auth.login.lastSync', { time: scope.lastSync })}
      </AppText>
    </View>
  ) : null;

  // The Log In button sits INSIDE the card and the whole page scrolls above the keyboard (the same keyboard measuring as the other
  // authentication screens), so it stays reachable while typing. Online it is "Log In"; the Offline Login button replaces it ONLY
  // while offline and is not rendered at all online.
  const action = offline ? (
    <Button
      testID={`${testID}-unlock-offline`}
      label={t('auth.login.unlockOffline')}
      trailingIcon="arrow-right"
      fullWidth
      loading={loading}
      loadingLabel={t('auth.login.unlocking')}
      onPress={submit}
    />
  ) : (
    <Button
      testID={`${testID}-sign-in`}
      label={t('auth.login.signIn')}
      trailingIcon="arrow-right"
      fullWidth
      loading={loading}
      loadingLabel={t('auth.login.signingIn')}
      onPress={submit}
    />
  );

  return (
    <>
      <View ref={ref} testID={testID} style={styles.root}>
        {/* The photo and its dark gradient stay still when the keyboard opens: only the content above it resizes. */}
        <PhotoBackdrop prefix={`${testID}-photo`} scrimOpacity={0.42} topHeight={480} topOpacity={0.55} bottomHeight={520} bottomOpacity={0.9} />
        <View style={[styles.page, { paddingBottom: overlap }]}>
          <ScrollView
            {...scrollProps}
            style={styles.scroll}
            onLayout={measure('viewport')}
            // flexGrow: the content fills the screen when it fits (the groups below spread over the free space) and scrolls only
            // when it does not (large text, Sinhala/Tamil, a small phone, the offline banner, the keyboard).
            contentContainerStyle={[
              styles.content,
              { gap: m.gap, paddingTop: insets.top + spacing[4], paddingBottom: keyboardOpen ? spacing[8] : insets.bottom + m.gap },
            ]}
            keyboardShouldPersistTaps="handled"
          >
            <View onLayout={measure('top')} style={[styles.group, { gap: m.gap }]}>
            <View style={styles.topRow}>
              <ConnectionBadge
                testID={`${testID}-connection`}
                state={connectivity}
                onlineLabel={t('auth.connection.online')}
                offlineLabel={t('auth.connection.offline')}
                onlineAccessibilityLabel={t('auth.connection.onlineA11y')}
                offlineAccessibilityLabel={t('auth.connection.offlineA11y')}
              />
              <View style={styles.language}>
                <LanguageSelector
                  testID={`${testID}-language`}
                  value={language}
                  tone="onDark"
                  onPress={() => setSheetOpen(true)}
                  accessibilityLabel={t('auth.language.selector')}
                />
              </View>
            </View>

            {offline ? (
              <InlineMessage
                testID={`${testID}-offline-banner`}
                tone="offline"
                title={t('auth.login.offlineTitle')}
                body={t('auth.login.offlineBody')}
              />
            ) : null}
            {banner}

            <LoginBrandHeader testID={`${testID}-brand`} />
            {/* While the keyboard is open the marketing blocks make room, so the card and the Log In button stay in view. */}
            {keyboardOpen ? null : <LoginTagline testID={`${testID}-tagline`} step={fit.step} />}
            </View>

            <View testID={`${testID}-card`} onLayout={measure('card')} style={[styles.card, { padding: m.cardPadding, gap: m.cardGap }]}>
              <View style={styles.cardHeading}>
                <AppText testID={`${testID}-card-title`} variant="headingSection" accessibilityRole="header" style={styles.centered}>
                  {t('auth.login.cardTitle')}
                </AppText>
                <AppText variant="bodySmall" color="secondary" style={styles.centered}>
                  {t('auth.login.cardSubtitle')}
                </AppText>
              </View>
              <View testID={`${testID}-form`} style={[styles.form, { gap: m.formGap }]}>
                {form}
              </View>
              {action}
              {offline && onBackToOnlineLogin ? (
                <Button
                  testID={`${testID}-back-online`}
                  variant="tertiary"
                  label={t('auth.login.backToOnline')}
                  fullWidth
                  onPress={onBackToOnlineLogin}
                />
              ) : null}
            </View>

            <View onLayout={measure('bottom')} style={[styles.group, { gap: m.gap }]}>
              {scopeFooter}
              {keyboardOpen ? null : <LoginFeatures testID={`${testID}-features`} />}
            </View>
          </ScrollView>
        </View>
      </View>

      <LanguageSheet
        testID={`${testID}-language-sheet`}
        visible={sheetOpen}
        selected={language}
        onSelect={setLanguage}
        onClose={() => setSheetOpen(false)}
        title={t('auth.language.sheetTitle')}
        closeLabel={t('auth.language.closeSheet')}
        note={t('auth.language.sheetNote')}
      />
    </>
  );
}

/** Kept for the tests that pin it: the earlier layout lowered the form by this much (dp). The restyled layout does not use it. */
export const FORM_SHIFT_DOWN = spacing[24];

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.brand.forest },
  page: { flex: 1 },
  scroll: { flex: 1 },
  // space-between: the three groups (top, card, features) spread over any free height.
  content: { flexGrow: 1, justifyContent: 'space-between', paddingHorizontal: spacing[16] },
  group: {},
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  // Keeps the language control on the right even when there is no badge.
  language: { marginLeft: 'auto' },
  card: {
    borderRadius: radius.dialog,
    backgroundColor: colors.background.surfaceRaised,
  },
  cardHeading: { gap: spacing[4] },
  centered: { textAlign: 'center' },
  form: {},
  // Never let the label get narrower than 60% of the row; the link keeps its size and wraps to its own line when there is no room.
  rememberRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing[8] },
  rememberBox: { flexGrow: 1, flexShrink: 1, flexBasis: '60%', minWidth: '60%' },
  forgotRow: { alignItems: 'flex-end' },
  forgotButton: { alignSelf: 'flex-end', flexShrink: 0 },
  scope: { alignItems: 'center' },
  scopeText: { textAlign: 'center' },
});
