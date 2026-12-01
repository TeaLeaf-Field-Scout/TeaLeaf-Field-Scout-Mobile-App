import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import { CaptureScreen } from '../features/capture/screens/CaptureScreen';
import { HomeScreen } from '../features/home/screens/HomeScreen';
import { MapScreen } from '../features/map/screens/MapScreen';
import { MoreScreen } from '../features/more/screens/MoreScreen';
import { TasksScreen } from '../features/tasks/screens/TasksScreen';
import { BottomTabBar } from '../components/navigation/BottomTabBar';
import { useAppStore } from '../store';
import type { MainTabParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();

/** Defined once, outside the component, so the bar is not re-created on every render. */
const renderTabBar = (props: BottomTabBarProps) => <BottomTabBar {...props} />;

export function MainTabNavigator() {
  // Re-renders when the language changes so tab labels update.
  const { t } = useTranslation();
  // Subscribing re-renders the navigator when the language changes, so the tab titles update.
  useAppStore((s) => s.language);

  return (
    <Tab.Navigator
      // The Figma Bottom Nav, with the requirements-document tabs.
      tabBar={renderTabBar}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{ title: t('tabs.home'), tabBarButtonTestID: 'tab-home' }}
      />
      <Tab.Screen
        name="Capture"
        component={CaptureScreen}
        options={{ title: t('tabs.capture'), tabBarButtonTestID: 'tab-capture' }}
      />
      <Tab.Screen
        name="Tasks"
        component={TasksScreen}
        options={{ title: t('tabs.tasks'), tabBarButtonTestID: 'tab-tasks' }}
      />
      <Tab.Screen
        name="Map"
        component={MapScreen}
        options={{ title: t('tabs.map'), tabBarButtonTestID: 'tab-map' }}
      />
      <Tab.Screen
        name="More"
        component={MoreScreen}
        options={{ title: t('tabs.more'), tabBarButtonTestID: 'tab-more' }}
      />
    </Tab.Navigator>
  );
}
