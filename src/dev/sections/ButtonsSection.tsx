// DEBUG ONLY (part of the Design Kit; see DesignKitScreen).
import React, { useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { AppButton } from '../../components/buttons/AppButton';
import { Button, ButtonView } from '../../components/buttons/Button';
import type {
  ButtonVariant,
  ButtonVisualState,
} from '../../components/buttons/Button';
import { AppText } from '../../components/common/AppText';
import { semanticSpacing } from '../../theme';
import { Section } from './Section';

const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'tertiary', 'destructive'];
const STATES: ButtonVisualState[] = ['default', 'pressed', 'disabled', 'loading'];

/** Every variant in every state, as static presentational buttons. */
function ButtonMatrix() {
  return (
    <>
      {VARIANTS.map((variant) => (
        <View key={variant} style={styles.group}>
          <AppText variant="headingCard">{variant}</AppText>
          {STATES.map((state) => (
            <View key={state} style={styles.stateRow}>
              <AppText variant="caption" color="secondary">
                {state}
              </AppText>
              <ButtonView
                label="Save draft"
                loadingLabel="Saving…"
                variant={variant}
                state={state}
                style={styles.hug}
                testID={`kit-button-${variant}-${state}`}
              />
            </View>
          ))}
        </View>
      ))}
    </>
  );
}

/**
 * A live button whose Loading state changes its content. The measured width
 * of the button is shown so a stable width can be verified on a device.
 */
function LoadingWidthProbe() {
  const [loading, setLoading] = useState(false);
  const [widths, setWidths] = useState<{ idle?: number; loading?: number }>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const width = Math.round(e.nativeEvent.layout.width * 10) / 10;
    setWidths((prev) => ({ ...prev, [loading ? 'loading' : 'idle']: width }));
  };

  const press = () => {
    setLoading(true);
    timer.current = setTimeout(() => setLoading(false), 2500);
  };

  return (
    <View style={styles.group}>
      <View onLayout={onLayout} style={styles.probe}>
        {loading ? (
          <Button label="Save draft" loading loadingLabel="Saving…" onPress={press} />
        ) : (
          <Button label="Save draft" loadingLabel="Saving…" onPress={press} />
        )}
      </View>
      <AppText variant="caption" color="secondary" testID="kit-width-readout">
        Width, idle: {widths.idle ?? '–'} dp · loading: {widths.loading ?? '–'} dp
      </AppText>
      <AppText variant="caption" color="muted">
        Tap the button: it should keep the same width while it shows Saving…
      </AppText>
    </View>
  );
}

export function ButtonsSection() {
  return (
    <>
      <Section title="Buttons: variants and states" figma="Button 23:271">
        <ButtonMatrix />
      </Section>

      <Section title="Buttons: live" figma="Button 23:271 (Loading: spinner + label)">
        <LoadingWidthProbe />
        <Button label="Take photo" icon="camera" />
        <Button label="Full width" variant="secondary" fullWidth />
        <Button label="Disabled" disabled fullWidth />
        <Button label="Delete draft" variant="destructive" fullWidth />
      </Section>

      <Section title="Buttons: wrapping" figma="long labels wrap, never truncate">
        <Button
          label="A long English button label that has to wrap onto a second line"
          variant="secondary"
          fullWidth
        />
        <Button label="සටහන් කරන්න" variant="secondary" fullWidth />
        <Button label="பதிவு செய்" variant="secondary" fullWidth />
      </Section>

      <Section title="AppButton (deprecated adapter)" figma="Phase 1 compatibility">
        <AppButton label="Primary" />
        <AppButton label="Secondary" variant="secondary" />
      </Section>

      <Section title="Buttons: provisional / assumptions" figma="not specified in Figma">
        <AppText variant="bodySmall" color="secondary">
          Spinner rotation (Figma shows a static icon; reduced motion keeps it
          still). Width stability is implemented by measuring both contents.
          Focus ring follows the Foundations page (2 dp Forest 900, 2 dp offset).
          12 dp vertical padding is added so wrapped labels keep space; a single
          line is still exactly 48 dp.
        </AppText>
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: semanticSpacing.fieldGap + 4 },
  stateRow: { gap: semanticSpacing.fieldGap, alignItems: 'flex-start' },
  probe: { alignSelf: 'flex-start' },
  // Static ButtonView stretches by default; hug the label like Figma.
  hug: { alignSelf: 'flex-start' },
});
