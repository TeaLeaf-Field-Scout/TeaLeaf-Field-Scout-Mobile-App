import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../theme';
import { Screen } from '../layout/Screen';
import { AppBar } from './AppBar';

export interface AppScreenProps {
  /** Already translated by the caller. */
  title: string;
  /**
   * Show the back button (a screen pushed above the tabs). Tab screens do not:
   * they are Root screens and the bottom bar is their navigation.
   */
  back?: boolean;
  /** No scrolling page: the body fills the space under the App Bar (the Map tab, where the map must be panned without a page scroll). */
  bare?: boolean;
  /** Passed to the scrolling body: see `Screen`. */
  revealEnd?: number;
  children?: React.ReactNode;
}

/**
 * The standard screen of the app: the App Bar, then the scrolling body. A
 * screen above the tabs has no bottom bar, so it adds the bottom safe-area
 * inset itself.
 */
export function AppScreen({ title, back = false, bare = false, revealEnd, children }: AppScreenProps) {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <AppBar
        title={title}
        onBack={back ? () => navigation.goBack() : undefined}
        backLabel={back ? t('nav.back') : undefined}
        testID="app-bar"
        wrapTitle
      />
      {bare ? (
        <View style={styles.bare}>{children}</View>
      ) : (
        <Screen withTopInset={false} revealEnd={revealEnd} style={back ? { paddingBottom: insets.bottom + 16 } : undefined}>
          {children}
        </Screen>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background.canvas },
  bare: { flex: 1 },
});
