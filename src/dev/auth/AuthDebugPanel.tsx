// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see RootNavigator).
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../../components/buttons/Button';
import { AppText } from '../../components/common/AppText';
import { Icon } from '../../components/common/Icon';
import { InlineMessage } from '../../components/feedback/InlineMessage';
import { ChoiceChipGroup } from '../../components/selection/ChoiceChipGroup';
import type { VerifyCodeState } from '../../features/auth/screens/VerifyCodeScreen';
import { useConnectivity } from '../../services/connectivity';
import type { ConnectivityState } from '../../services/connectivity';
import { colors, radius, semanticSpacing, spacing } from '../../theme';
import { AuthDebugPreview } from './AuthDebugPreview';
import type { DebugPreview } from './AuthDebugPreview';
import {
  getDemoSignInOutcome,
  resetDemoSignInOutcome,
  setDemoSignInOutcome,
} from './demoAuthAdapter';
import type { DemoSignInOutcome } from './demoAuthAdapter';
import { getDemoConnectivity, resetDemoConnectivity, setDemoConnectivity } from './demoConnectivity';
import { useWorkerPreview } from '../workerPreview';
import {
  DEMO_RECOVERY_DEFAULTS,
  getDemoRecoveryOutcomes,
  resetDemoRecoveryOutcomes,
  setDemoRecoveryOutcomes,
} from './demoRecovery';

/**
 * Marker text. A release bundle must NOT contain it: the release-security
 * check searches the bundle for this exact string.
 */
export const DEBUG_PANEL_MARKER = 'TEALEAF_AUTH_DEBUG_PANEL_DEV_ONLY';

/**
 * Development-only testing panel for the authentication flow. It is English
 * only on purpose: it is a developer tool, not product text, and it is never
 * part of a release build.
 *
 * What it does: changes the SIMULATED connection, the SIMULATED sign-in result
 * and the SIMULATED recovery results, and opens full-screen previews of screen
 * states that are hard to reach otherwise. What it does not do:
 * - it holds no credential, code or password, and stores nothing (all state is
 *   in memory, and the demo modules reset with the app);
 * - it does not sign anyone in, navigate or change the auth store: closing it
 *   only hides it;
 * - it does not exist in release builds (loaded only through a guarded
 *   `__DEV__` require in the root navigator, and only shown while signed out).
 */

const CONNECTION_OPTIONS = [
  { value: 'device', label: 'Device (real)' },
  { value: 'online', label: 'Online' },
  { value: 'offline', label: 'Offline' },
  { value: 'unknown', label: 'Unknown' },
] as const;

const SIGN_IN_OPTIONS = [
  { value: 'success', label: 'Success' },
  { value: 'failed', label: 'Failed' },
  { value: 'unavailable', label: 'Unavailable' },
] as const;

const SEND_OPTIONS = [
  { value: 'sent', label: 'Sent' },
  { value: 'unavailable', label: 'Unavailable' },
] as const;

const VERIFY_OPTIONS = [
  { value: 'accepted', label: 'Accepted' },
  { value: 'notAccepted', label: 'Not accepted' },
  { value: 'paused', label: 'Paused' },
  { value: 'unavailable', label: 'Unavailable' },
] as const;

const RESEND_OPTIONS = [
  { value: 'wait', label: 'Please wait' },
  { value: 'sent', label: 'Sent' },
  { value: 'unavailable', label: 'Unavailable' },
] as const;

const RESET_OPTIONS = [
  { value: 'done', label: 'Done' },
  { value: 'unavailable', label: 'Unavailable' },
] as const;

const VERIFY_STATE_OPTIONS: readonly { value: VerifyCodeState; label: string }[] = [
  { value: 'default', label: 'Default' },
  { value: 'notAccepted', label: 'Code not accepted' },
  { value: 'paused', label: 'Paused' },
  { value: 'resendWait', label: 'Resend wait' },
  { value: 'unavailable', label: 'Service unavailable' },
];

/**
 * How far above the bottom inset the button floats. Every authentication screen pins its
 * actions at the bottom: up to two 48 dp buttons (12 dp above, 8 dp between, 8 dp below, plus
 * the bottom inset), about 124 dp. 136 dp keeps the button 12 dp above the tallest footer, so
 * it never covers Sign in or the other actions. While the keyboard is open it stays where it
 * is and the keyboard covers it.
 */
export const PILL_BOTTOM_CLEARANCE = 136;
export const PILL_SIDE_MARGIN = 16;

/** The DEV pill and its panel. Draws nothing at all while the worker preview is on (see `workerPreview.ts`). */
export function AuthDebugPanel() {
  const preview = useWorkerPreview();
  return preview ? null : <AuthDebugPanelContent />;
}

function AuthDebugPanelContent() {
  const insets = useSafeAreaInsets();
  const connectivity = useConnectivity();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<DebugPreview | null>(null);
  const [verifyPreview, setVerifyPreview] = useState<VerifyCodeState>('default');
  const [signIn, setSignIn] = useState<DemoSignInOutcome>(getDemoSignInOutcome());
  const [recovery, setRecovery] = useState(getDemoRecoveryOutcomes());

  // `connectivity` re-renders the panel on every change; `override` is what the panel itself chose (null: the real device state).
  const override = getDemoConnectivity();
  const simulating =
    override !== null ||
    signIn !== 'success' ||
    (Object.keys(DEMO_RECOVERY_DEFAULTS) as (keyof typeof DEMO_RECOVERY_DEFAULTS)[]).some(
      key => recovery[key] !== DEMO_RECOVERY_DEFAULTS[key],
    );

  const summary = simulating
    ? `connection ${override ?? `device (${connectivity})`}, sign-in ${signIn}`
    : 'defaults';

  const restoreDefaults = () => {
    resetDemoConnectivity();
    resetDemoSignInOutcome();
    resetDemoRecoveryOutcomes();
    setSignIn(getDemoSignInOutcome());
    setRecovery({ ...getDemoRecoveryOutcomes() });
  };

  const openPreview = (next: DebugPreview) => {
    setOpen(false);
    setPreview(next);
  };

  const closePreview = () => {
    setPreview(null);
    // Back to the panel it was opened from; closing it again returns to the screen.
    setOpen(true);
  };

  const setRecoveryOutcome = (patch: Partial<typeof DEMO_RECOVERY_DEFAULTS>) => {
    setDemoRecoveryOutcomes(patch);
    setRecovery({ ...getDemoRecoveryOutcomes() });
  };

  return (
    <>
      <View pointerEvents="box-none" style={styles.overlay}>
        <Pressable
          testID="dev-panel-pill"
          accessibilityRole="button"
          accessibilityLabel={`Open the development testing panel. Simulations: ${summary}.`}
          onPress={() => setOpen(true)}
          hitSlop={12}
          style={[
            styles.pill,
            // Bottom-right, above the pinned footer and the bottom inset. Not in the status bar
            // (taps there never reach the app) and not over titles or the language control.
            { bottom: insets.bottom + PILL_BOTTOM_CLEARANCE, right: PILL_SIDE_MARGIN },
            simulating && styles.pillActive,
          ]}
        >
          <AppText variant="labelNav" style={styles.pillText}>
            {simulating ? 'DEV · SIMULATING' : 'DEV'}
          </AppText>
        </Pressable>
      </View>

      <Modal
        transparent
        visible={open}
        animationType="slide"
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
        navigationBarTranslucent
      >
        <View style={styles.root} testID="dev-panel">
          <Pressable
            testID="dev-panel-scrim"
            accessibilityRole="button"
            accessibilityLabel="Close the development testing panel"
            onPress={() => setOpen(false)}
            style={styles.scrim}
          />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing[8] }]}>
            <View style={styles.header}>
              <View style={styles.headerText}>
                <AppText variant="headingCard" accessibilityRole="header">
                  DEVELOPMENT ONLY
                </AppText>
                <AppText variant="caption" color="secondary" testID="dev-panel-marker">
                  {DEBUG_PANEL_MARKER}
                </AppText>
              </View>
              <Pressable
                testID="dev-panel-close"
                accessibilityRole="button"
                accessibilityLabel="Close the development testing panel"
                onPress={() => setOpen(false)}
                hitSlop={12}
                style={styles.closeButton}
              >
                <Icon name="x" size="lg" color={colors.text.primary} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
            >
              <InlineMessage
                tone="warning"
                title="Simulated states for testing"
                body="These controls are not part of the app and do not exist in release builds. They store nothing and never sign anyone in by themselves."
              />
              {simulating ? (
                <InlineMessage
                  testID="dev-panel-active"
                  tone="info"
                  title={`A simulation is active: ${summary}`}
                />
              ) : null}

              <ChoiceChipGroup
                testID="dev-connection"
                label="Connection (simulated)"
                options={CONNECTION_OPTIONS}
                value={override ?? 'device'}
                onValueChange={value => setDemoConnectivity(value === 'device' ? null : (value as ConnectivityState))}
                layout="wrap"
              />
              <ChoiceChipGroup
                testID="dev-sign-in"
                label="Sign-in result (simulated)"
                options={SIGN_IN_OPTIONS}
                value={signIn}
                onValueChange={value => {
                  setDemoSignInOutcome(value as DemoSignInOutcome);
                  setSignIn(value as DemoSignInOutcome);
                }}
                layout="wrap"
              />

              <AppText variant="headingCard" accessibilityRole="header">
                Password recovery (simulated results)
              </AppText>
              <ChoiceChipGroup
                testID="dev-recovery-request"
                label="Send verification code"
                options={SEND_OPTIONS}
                value={recovery.request}
                onValueChange={value =>
                  setRecoveryOutcome({ request: value as typeof recovery.request })
                }
                layout="wrap"
              />
              <ChoiceChipGroup
                testID="dev-recovery-verify"
                label="Verify code"
                options={VERIFY_OPTIONS}
                value={recovery.verify}
                onValueChange={value =>
                  setRecoveryOutcome({ verify: value as typeof recovery.verify })
                }
                layout="wrap"
              />
              <ChoiceChipGroup
                testID="dev-recovery-resend"
                label="Resend code"
                options={RESEND_OPTIONS}
                value={recovery.resend}
                onValueChange={value =>
                  setRecoveryOutcome({ resend: value as typeof recovery.resend })
                }
                layout="wrap"
              />
              <ChoiceChipGroup
                testID="dev-recovery-reset"
                label="Reset password"
                options={RESET_OPTIONS}
                value={recovery.reset}
                onValueChange={value =>
                  setRecoveryOutcome({ reset: value as typeof recovery.reset })
                }
                layout="wrap"
              />

              <AppText variant="headingCard" accessibilityRole="header">
                Screen previews
              </AppText>
              <Button
                testID="dev-preview-splash-error"
                variant="secondary"
                label="Splash initialization error"
                fullWidth
                onPress={() => openPreview({ kind: 'splashError' })}
              />
              <Button
                testID="dev-preview-forgot-offline"
                variant="secondary"
                label="Forgot Worker ID, offline"
                fullWidth
                onPress={() => openPreview({ kind: 'forgotOffline' })}
              />
              <ChoiceChipGroup
                testID="dev-preview-verify-state"
                label="Verify code state"
                options={VERIFY_STATE_OPTIONS}
                value={verifyPreview}
                onValueChange={value => setVerifyPreview(value as VerifyCodeState)}
                layout="wrap"
              />
              <Button
                testID="dev-preview-verify"
                variant="secondary"
                label="Open Verify code preview"
                fullWidth
                onPress={() => openPreview({ kind: 'verify', state: verifyPreview })}
              />
              <Button
                testID="dev-preview-reset-success"
                variant="secondary"
                label="Reset success (demonstration)"
                fullWidth
                onPress={() => openPreview({ kind: 'resetSuccess' })}
              />

              <Button
                testID="dev-restore-defaults"
                variant="tertiary"
                label="Restore simulation defaults"
                fullWidth
                onPress={restoreDefaults}
              />
              <Button
                testID="dev-panel-done"
                label="Close"
                fullWidth
                onPress={() => setOpen(false)}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <AuthDebugPreview preview={preview} onClose={closePreview} />
    </>
  );
}

const styles = StyleSheet.create({
  // A full-screen layer that lets every touch through except on the pill itself.
  overlay: { ...StyleSheet.absoluteFill },
  pill: {
    position: 'absolute',
    paddingVertical: 2,
    paddingHorizontal: spacing[8],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border.strong,
    backgroundColor: colors.background.surfaceRaised,
  },
  pillActive: {
    borderColor: colors.status.warningGraphic,
    backgroundColor: colors.status.warningSurface,
  },
  pillText: { color: colors.text.primary },
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(33, 70, 34, 0.5)',
  },
  sheet: {
    maxHeight: '88%',
    paddingTop: spacing[16],
    borderTopLeftRadius: radius.dialog,
    borderTopRightRadius: radius.dialog,
    backgroundColor: colors.background.surfaceRaised,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: semanticSpacing.screenMargin,
    paddingBottom: spacing[8],
  },
  headerText: { flex: 1, gap: 2 },
  closeButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { flexGrow: 0 },
  content: {
    gap: spacing[16],
    paddingHorizontal: semanticSpacing.screenMargin,
    paddingBottom: spacing[16],
  },
});
