// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see RootNavigator).
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../components/common/AppText';
import { Icon } from '../../components/common/Icon';
import { ForgotWorkerIdScreen } from '../../features/auth/screens/ForgotWorkerIdScreen';
import { ResetSuccessScreen } from '../../features/auth/screens/ResetSuccessScreen';
import { SplashScreen } from '../../features/auth/screens/SplashScreen';
import type { SplashStatus } from '../../features/auth/screens/SplashScreen';
import { VerifyCodeScreen } from '../../features/auth/screens/VerifyCodeScreen';
import type { VerifyCodeState } from '../../features/auth/screens/VerifyCodeScreen';
import { colors, radius, spacing } from '../../theme';
import { getDemoConnectivity, setDemoConnectivity } from './demoConnectivity';

/**
 * Which Phase 2 screen to show, in which presentation state. A preview shows
 * the REAL screen component full-screen, so what is checked is what ships. It
 * is not part of the navigation: opening or closing one never changes the
 * route, the signed-in state or any port.
 */
export type DebugPreview =
  | { kind: 'splashError' }
  | { kind: 'forgotOffline' }
  | { kind: 'verify'; state: VerifyCodeState }
  | { kind: 'resetSuccess' };

export interface AuthDebugPreviewProps {
  preview: DebugPreview | null;
  onClose: () => void;
}

const nothing = () => undefined;

/** The Splash error state, with its retry action: "Try again" shows the loading state again. */
function SplashErrorPreview() {
  const [status, setStatus] = useState<SplashStatus>('error');
  // No `onFinished`: the preview never moves on by itself.
  return <SplashScreen status={status} onRetry={() => setStatus('loading')} />;
}

/**
 * Forgot Worker ID while the simulated connection is offline. It switches the
 * simulation to offline while it is open and puts the previous state back when
 * it closes, so nothing is left changed by looking.
 */
function ForgotOfflinePreview({ onClose }: { onClose: () => void }) {
  const previous = useRef(getDemoConnectivity());
  useEffect(() => {
    const before = previous.current;
    setDemoConnectivity('offline');
    return () => setDemoConnectivity(before);
  }, []);
  // Nothing is sent: the callbacks do nothing, or only close the preview.
  return (
    <ForgotWorkerIdScreen
      onSend={nothing}
      onBackToSignIn={onClose}
      onBack={onClose}
    />
  );
}

function renderPreview(preview: DebugPreview, onClose: () => void) {
  switch (preview.kind) {
    case 'splashError':
      return <SplashErrorPreview />;
    case 'forgotOffline':
      return <ForgotOfflinePreview onClose={onClose} />;
    case 'verify':
      return (
        <VerifyCodeScreen
          state={preview.state}
          onVerify={nothing}
          onResend={nothing}
          onTryAgain={nothing}
          onBackToSignIn={onClose}
          onBack={onClose}
        />
      );
    case 'resetSuccess':
      return <ResetSuccessScreen onBackToSignIn={onClose} onBack={onClose} />;
  }
}

/**
 * Full-screen preview of one authentication screen state, with an always
 * visible "Close preview" pill. DEVELOPMENT ONLY.
 */
export function AuthDebugPreview({ preview, onClose }: AuthDebugPreviewProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      transparent={false}
      visible={preview !== null}
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View testID="dev-preview" style={styles.root}>
        {preview ? renderPreview(preview, onClose) : null}
        <Pressable
          testID="dev-preview-close"
          accessibilityRole="button"
          accessibilityLabel="Close development preview"
          onPress={onClose}
          hitSlop={8}
          style={[styles.pill, { top: insets.top + spacing[8] }]}
        >
          <Icon name="x" size="sm" color={colors.text.primary} />
          <AppText variant="labelStatus">DEV PREVIEW · Close</AppText>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background.canvas },
  pill: {
    position: 'absolute',
    right: spacing[8],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[4],
    paddingVertical: spacing[4],
    paddingHorizontal: spacing[8],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.status.warningGraphic,
    backgroundColor: colors.status.warningSurface,
  },
});
