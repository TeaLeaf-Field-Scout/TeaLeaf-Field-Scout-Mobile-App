// DEBUG ONLY. Never imported statically: it is loaded through `require` inside
// `__DEV__` checks, so release bundles do not contain it. The sections it
// composes live in src/dev/sections and are only reachable through this file.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Button } from '../components/buttons/Button';
import { AppText } from '../components/common/AppText';
import { Screen } from '../components/layout/Screen';
import { semanticSpacing } from '../theme';
import { ButtonsSection } from './sections/ButtonsSection';
import { FeedbackSection } from './sections/FeedbackSection';
import { FormFieldsSection } from './sections/FormFieldsSection';
import { SelectionSection } from './sections/SelectionSection';

export const DESIGN_KIT_TITLE = 'Design Kit (debug only)';

export function DesignKitScreen() {
  const navigation = useNavigation();

  return (
    <Screen>
      <View testID="design-kit-screen" style={styles.header}>
        <AppText variant="headingPage">{DESIGN_KIT_TITLE}</AppText>
        <AppText variant="bodySmall" color="secondary">
          Visual comparison with the Figma Screen Kit. Not part of the product.
        </AppText>
        <Button
          label="Back"
          variant="tertiary"
          icon="chevron-left"
          onPress={() => navigation.goBack()}
          testID="design-kit-back"
        />
      </View>

      <ButtonsSection />
      <FormFieldsSection />
      <FeedbackSection />
      <SelectionSection />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: semanticSpacing.fieldGap + 4 },
});
