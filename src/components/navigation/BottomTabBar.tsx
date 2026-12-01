import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { borderWidth, colors, radius, spacing } from '../../theme';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';
import { FocusRing } from '../selection/FocusRing';

/** Figma Bottom Nav (Screen Kit 23:468): items are 63 dp high above the safe area. */
export const TAB_ITEM_MIN_HEIGHT = 63;
/** Figma indicator: a 56 x 32 pill behind the 24 dp icon. */
export const TAB_INDICATOR_WIDTH = 56;
export const TAB_INDICATOR_HEIGHT = 32;

/**
 * The icon of each tab. All are registered Lucide icons: `ellipsis` is the
 * registered "More tab" icon. The tab NAMES are the requirements-document
 * tabs (Home, Capture, My Tasks, Map, More); Figma's own Bottom Nav has a
 * different set, so only its visual treatment is used here.
 */
export const TAB_ICONS: Record<string, IconName> = {
  Home: 'home',
  Capture: 'camera',
  Tasks: 'clipboard-list',
  Map: 'map',
  More: 'ellipsis',
};

interface ItemProps {
  label: string;
  icon: IconName;
  active: boolean;
  onPress: () => void;
  onLongPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
}

function TabItem({ label, icon, active, onPress, onLongPress, testID, accessibilityLabel }: ItemProps) {
  const [focused, setFocused] = useState(false);
  const [pressed, setPressed] = useState(false);

  // Active: surface fill and a 1 dp brand ring (Figma). Pressed (provisional, no Figma state):
  // the surface fill, as the other selection components do.
  const indicator = active
    ? { backgroundColor: colors.background.surface, borderColor: colors.brand.primary, borderWidth: borderWidth.default }
    : pressed
      ? { backgroundColor: colors.background.surface, borderColor: 'transparent', borderWidth: borderWidth.default }
      : { backgroundColor: 'transparent', borderColor: 'transparent', borderWidth: borderWidth.default };

  return (
    <Pressable
      testID={testID}
      accessibilityRole="tab"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={styles.item}
    >
      <View style={[styles.indicator, indicator]}>
        <Icon name={icon} size="lg" color={active ? colors.text.brand : colors.text.secondary} />
        {focused ? (
          <FocusRing
            testID={`${testID ?? 'tab'}-focus-ring`}
            controlRadius={radius.full}
            borderWidth={borderWidth.default}
          />
        ) : null}
      </View>
      {/* The label wraps instead of truncating: Sinhala, Tamil and large system fonts stay readable. */}
      <AppText
        variant="labelNav"
        color={active ? 'brand' : 'secondary'}
        style={styles.label}
        testID={testID ? `${testID}-label` : undefined}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

/**
 * Figma Bottom Nav as the React Navigation tab bar: five equal items, each a
 * 24 dp icon in a 56 x 32 pill and a Type/Label/Nav label (12/16), on a
 * `surfaceRaised` bar with a 1 dp `border.default` above. The bottom safe-area
 * inset is added under the items (Figma's 34 dp home-indicator area).
 *
 * Accessibility: each item is `accessibilityRole="tab"` with
 * `accessibilityState {selected}`, named by the full tab title. Selection is
 * never colour alone: the active tab also has the ring and the fill.
 */
export function BottomTabBar({ state, descriptors, navigation, insets: _insets }: BottomTabBarProps) {
  const safe = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: safe.bottom }]}>
      <View style={styles.items}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label = typeof options.title === 'string' ? options.title : route.name;
          const active = state.index === index;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!active && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };
          const onLongPress = () => {
            navigation.emit({ type: 'tabLongPress', target: route.key });
          };

          return (
            <TabItem
              key={route.key}
              label={label}
              icon={TAB_ICONS[route.name] ?? 'home'}
              active={active}
              onPress={onPress}
              onLongPress={onLongPress}
              testID={options.tabBarButtonTestID}
              accessibilityLabel={options.tabBarAccessibilityLabel}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.background.surfaceRaised,
    borderTopColor: colors.border.default,
    borderTopWidth: borderWidth.default,
  },
  items: { flexDirection: 'row', alignItems: 'flex-start' },
  item: {
    flex: 1,
    minWidth: 0,
    minHeight: TAB_ITEM_MIN_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[4],
    paddingVertical: spacing[4],
    paddingHorizontal: 2,
  },
  indicator: {
    width: TAB_INDICATOR_WIDTH,
    height: TAB_INDICATOR_HEIGHT,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { textAlign: 'center' },
});
