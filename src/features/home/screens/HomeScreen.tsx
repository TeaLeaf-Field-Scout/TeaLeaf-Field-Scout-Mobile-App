import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import type { IconName } from '../../../components/common/Icon';
import { InfoSheet } from '../../../components/disclosure/InfoSheet';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { StatusBadge } from '../../../components/feedback/StatusBadge';
import { Screen } from '../../../components/layout/Screen';
import { FocusRing } from '../../../components/selection/FocusRing';
import { startObservationFromHome } from '../../observations/screens/captureWizard';
import { LanguageSheet } from '../../auth/components/LanguageSheet';
import { LogoutDialog } from '../../profile/components/LogoutDialog';
import { unsentFromHome } from '../../profile/profileInfo';
import type { RootStackParamList } from '../../../navigation/types';
import { useConnectivity } from '../../../services/connectivity';
import { useAppStore } from '../../../store';
import { borderWidth, colors, radius, semanticSpacing, spacing } from '../../../theme';
import { HomeAppBar } from '../components/HomeAppBar';
import { HomeEmptyState } from '../components/HomeEmptyState';
import { ListRow } from '../components/ListRow';
import { SampleNotice } from '../components/SampleNotice';
import { ScopeSummary } from '../components/ScopeSummary';
import { SkeletonCard } from '../components/SkeletonCard';
import { StatTile } from '../components/StatTile';
import type { HomeSummary } from '../types';
import { useHomeSummary } from '../useHomeSummary';

/**
 * Development-only: puts the labelled SAMPLE Home data in use and tells this
 * screen when it is active (for the "Sample data" banner). Same guarded load as
 * the authentication demo: Metro folds `__DEV__` to `false` in a release build
 * and drops the whole branch, so a release bundle contains no sample data and the
 * Home source stays at its `unavailable` default. This screen never imports the
 * sample data itself; it only reads the result of `useHomeSummary()`.
 */
const homeSampleDev = __DEV__
  ? (require('../../../dev/home/installHomeSample') as typeof import('../../../dev/home/installHomeSample'))
  : null;
homeSampleDev?.installHomeSample();

/** The brand name on the Home App Bar (Figma: "Field Scout"). A name, not translated text. */
const APP_BAR_TITLE = 'Field Scout';

/** Figma Loading frame: four skeleton cards under the caption. */
const SKELETON_COUNT = 4;

/** "Recent on this device" shows the newest records only; History lists them all. */
const RECENT_SHOWN = 2;

interface CounterLinkProps {
  testID: string;
  icon: IconName;
  value: number;
  label: string;
  onPress: () => void;
  alert?: boolean;
}

/**
 * One counter tile that opens a screen. `StatTile` itself is not interactive, so
 * the tile sits inside a pressable that is the single button: the whole tile is
 * the target, its spoken label is "<name>: <number>", and the inner tile is
 * hidden from screen readers so it is not read twice.
 */
function CounterLink({ testID, icon, value, label, onPress, alert }: CounterLinkProps) {
  const [focused, setFocused] = useState(false);

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={styles.counter}
    >
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={styles.counterTile}
      >
        <StatTile testID={`${testID}-tile`} icon={icon} value={value} label={label} alert={alert} compact />
      </View>
      {focused ? (
        <FocusRing
          testID={`${testID}-focus-ring`}
          controlRadius={radius.control}
          borderWidth={borderWidth.default}
        />
      ) : null}
    </Pressable>
  );
}

/**
 * Home (Figma section 02, frames 353:12484 Default, 353:12502 Empty, 353:12515
 * Loading, 353:12537 Error, 353:12544 Offline cached, 353:12563 Offline).
 *
 * THREE SEPARATE SIGNALS decide what is shown, and none stands in for another:
 * - the data source's answer (`useHomeSummary()`): loading, loaded, cached,
 *   unavailable or error;
 * - the device connection (`useConnectivity()`): `offline` shows the offline
 *   banner; `online` and `unknown` show nothing (the release default is
 *   `unknown`, because there is no connectivity detection);
 * - the data's own `lastRefreshed` metadata on a `cached` answer.
 *
 * So: OFFLINE = the connectivity port says `offline` while the data is available.
 * OFFLINE CACHED = the same, and the source says the data is `cached`, which adds
 * the "Showing saved data" banner and the last-refreshed time the source supplied.
 * `unavailable` is NEVER read as offline, and `cached` data is never shown as live.
 *
 * Loading shows skeleton cards, never counters or records. Empty (a summary with
 * no records) is different from unavailable. Error offers "Try again", which only
 * asks the source again once, through the hook's `reload`.
 *
 * The language selector opens the existing `LanguageSheet` (D5). Choosing a
 * language calls the one existing `appStore.setLanguage`; `AppProviders` then
 * switches i18next, so every mounted screen re-renders. The choice is in memory
 * only (there is no persistence yet).
 *
 * SHORT SCREEN: the counters are one strip, "Recent" shows two records (title and supplied status), and the longer
 * explanations (sample data, last verification, what the counts mean) are behind information buttons. Offline, the
 * last-verification line stays visible.
 *
 * Profile opens the existing `Profile` route (D6). Logout opens the sign-out
 * confirmation, which uses the existing `authStore.signOut` and deletes nothing.
 *
 * Not connected yet (documented limits): the Scope Summary does not open
 * anything (its Figma destination, "My Division", has no route yet and the
 * existing `ScopeSelect` route is the read-only "My Division" screen); the
 * "Server reachable" line is never shown because there is no reachability source
 * or timestamp.
 */
export function HomeScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const language = useAppStore(s => s.language);
  const setLanguage = useAppStore(s => s.setLanguage);
  const [languageSheetOpen, setLanguageSheetOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const { result, reload } = useHomeSummary();
  const offline = useConnectivity() === 'offline';
  const sampleActive = homeSampleDev?.isHomeSampleActive() ?? false;

  const renderBody = () => {
    switch (result.kind) {
      case 'loading':
        return (
          <View testID="home-loading" style={styles.group}>
            <AppText
              variant="bodySmall"
              color="secondary"
              accessibilityLiveRegion="polite"
              testID="home-loading-caption"
            >
              {t('home.loading')}
            </AppText>
            {Array.from({ length: SKELETON_COUNT }, (_unused, index) => (
              <SkeletonCard key={index} testID={`home-skeleton-${index}`} />
            ))}
          </View>
        );
      case 'error':
        return (
          <View testID="home-error-group" style={styles.group}>
            <InlineMessage
              testID="home-error"
              tone="error"
              title={t('home.errorTitle')}
              body={t('home.errorBody')}
            />
            <Button
              testID="home-try-again"
              variant="secondary"
              icon="refresh-cw"
              label={t('home.retry')}
              fullWidth
              onPress={reload}
            />
          </View>
        );
      case 'unavailable':
        // No source in this build. This is not "offline" and not "empty": it says only that there is no data source.
        return (
          <InlineMessage
            testID="home-unavailable"
            tone="info"
            title={t('home.unavailableTitle')}
            body={t('home.unavailableBody')}
          />
        );
      default:
        return (
          <HomeContent
            summary={result.summary}
            sample={sampleActive}
            offline={offline}
            cachedAt={result.kind === 'cached' ? result.lastRefreshed : undefined}
            onNewObservation={() => startObservationFromHome(navigation)}
            onDrafts={() => navigation.navigate('Drafts')}
            onSyncCenter={() => navigation.navigate('SyncCenter')}
            onMyTasks={() => navigation.navigate('MainTabs', { screen: 'Tasks' })}
            onRecord={observationId => navigation.navigate('ObservationDetails', { observationId })}
          />
        );
    }
  };

  return (
    <View style={styles.root}>
      <HomeAppBar
        testID="home-app-bar"
        title={APP_BAR_TITLE}
        language={language}
        onLanguagePress={() => setLanguageSheetOpen(true)}
        languageLabel={t('home.languageLabel')}
        onProfilePress={() => navigation.navigate('Profile')}
        profileLabel={t('home.profileLabel')}
        onLogoutPress={() => setLogoutOpen(true)}
        logoutLabel={t('home.logoutLabel')}
      />
      <Screen withTopInset={false} style={styles.body}>
        {sampleActive ? <SampleNotice testID="home-sample-banner" /> : null}
        {renderBody()}
      </Screen>
      <LogoutDialog
        testID="home-logout-dialog"
        visible={logoutOpen}
        unsent={unsentFromHome(result)}
        onCancel={() => setLogoutOpen(false)}
      />
      <LanguageSheet
        testID="home-language-sheet"
        visible={languageSheetOpen}
        selected={language}
        onSelect={setLanguage}
        onClose={() => setLanguageSheetOpen(false)}
        title={t('home.languageSheetTitle')}
        closeLabel={t('home.languageCloseSheet')}
        note={t('home.languageSheetNote')}
      />
    </View>
  );
}

interface HomeContentProps {
  summary: HomeSummary;
  sample: boolean;
  /** The connectivity port says the device is offline. */
  offline: boolean;
  /** Set only when the source said the data is `cached`: when it was last refreshed, as supplied. */
  cachedAt?: string;
  onNewObservation: () => void;
  onDrafts: () => void;
  onSyncCenter: () => void;
  onMyTasks: () => void;
  onRecord: (observationId: string) => void;
}

/** The Default, Empty, Offline and Offline cached designs: one layout, with the parts each state adds. */
function HomeContent({
  summary,
  sample,
  offline,
  cachedAt,
  onNewObservation,
  onDrafts,
  onSyncCenter,
  onMyTasks,
  onRecord,
}: HomeContentProps) {
  const { t } = useTranslation();
  const { scope, counters, recent } = summary;
  const cached = cachedAt !== undefined;
  // "No observations yet" is only said when there is truly nothing: no records AND every counter is zero.
  const empty = recent.length === 0 && counters.drafts === 0 && counters.pendingSync === 0 && counters.failed === 0;
  // The scope cannot be rechecked while offline (Figma: "offline — not rechecked").
  const scopeMeta = scope.lastVerified
    ? t(offline ? 'home.scopeLastVerifiedOffline' : 'home.scopeLastVerified', { time: scope.lastVerified })
    : undefined;

  return (
    <>
      {offline ? (
        <InlineMessage
          testID="home-offline-banner"
          tone="offline"
          title={t('home.offlineTitle')}
          body={t('home.offlineBody')}
        />
      ) : null}

      <View style={styles.withInfo}>
        <View style={styles.grow}>
          <ScopeSummary
            testID="home-scope"
            summary={t('home.scopeSummary', { estate: scope.estate, division: scope.division })}
            // Offline, "not rechecked" is part of the offline state and stays on screen.
            meta={offline ? scopeMeta : undefined}
          />
        </View>
        {!offline && scopeMeta ? (
          <InfoSheet testID="home-scope-info" title={t('home.scopeInfo')} triggerLabel={t('home.scopeInfo')} closeLabel={t('home.infoClose')}>
            <AppText variant="bodyDefault" testID="home-scope-meta">
              {scopeMeta}
            </AppText>
          </InfoSheet>
        ) : null}
      </View>

      <Button
        testID="home-new-observation"
        variant="primary"
        icon="camera"
        label={t('home.newObservation')}
        fullWidth
        onPress={onNewObservation}
      />

      <View style={styles.counters}>
        <CounterLink
          testID="home-drafts"
          icon="file-text"
          value={counters.drafts}
          label={t('home.drafts')}
          onPress={onDrafts}
        />
        <CounterLink
          testID="home-sync"
          icon="clock"
          value={counters.pendingSync}
          label={t('home.pendingSync')}
          onPress={onSyncCenter}
        />
        <CounterLink
          testID="home-failed"
          icon="alert-circle"
          value={counters.failed}
          label={t('home.failed')}
          alert={counters.failed > 0}
          onPress={onSyncCenter}
        />
      </View>

      {/* Saved data is labelled as saved, with the refresh time the source supplied. It is never shown as live. */}
      {cached ? (
        <InlineMessage
          testID="home-cached-banner"
          tone="info"
          title={t('home.cachedTitle')}
          body={t('home.cachedBody', { when: cachedAt })}
        />
      ) : null}

      <ListRow
        testID="home-tasks"
        title={t('tabs.tasks')}
        subtitle={cached ? t('home.myTasksSavedSubtitle', { when: cachedAt }) : t('home.myTasksSubtitle')}
        onPress={onMyTasks}
      />

      {empty ? (
        <HomeEmptyState title={t('home.emptyTitle')} body={t('home.emptyBody')} />
      ) : null}

      {recent.length > 0 ? (
        <>
          <View style={styles.withInfo}>
            <AppText variant="headingSubsection" color="primary" accessibilityRole="header" testID="home-recent-title" style={styles.grow}>
              {t('home.recentTitle')}
            </AppText>
            {/* The Figma disclaimer says the numbers come from records on this device, which sample data is not (the
                sample label says so instead). */}
            {sample ? null : (
              <InfoSheet testID="home-disclaimer-info" title={t('home.countsInfo')} triggerLabel={t('home.countsInfo')} closeLabel={t('home.infoClose')}>
                <AppText variant="bodyDefault" testID="home-disclaimer">
                  {t('home.disclaimer')}
                </AppText>
              </InfoSheet>
            )}
          </View>
          {recent.slice(0, RECENT_SHOWN).map(record => (
            <ListRow
              key={record.id}
              testID={`home-record-${record.id}`}
              title={record.title}
              hideChevron
              // The date and note are not drawn, but a screen reader still gets them.
              accessibilityLabel={
                record.id
                  ? [record.title, record.meta, record.statusLabel ? `${t('home.statusLabel')}: ${record.statusLabel}` : undefined]
                      .filter(Boolean)
                      .join(', ')
                  : undefined
              }
              // The supplied label, shown as is in a NEUTRAL chip: no meaning, tone or icon is inferred from it.
              status={
                record.statusLabel ? (
                  <StatusBadge
                    testID={`home-record-${record.id}-status`}
                    tone="neutral"
                    icon="help-circle"
                    label={record.statusLabel}
                    accessibilityLabel={`${t('home.statusLabel')}: ${record.statusLabel}`}
                  />
                ) : undefined
              }
              // Only a record with an identifier can open its details.
              onPress={record.id ? () => onRecord(record.id) : undefined}
            />
          ))}
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background.canvas },
  // Figma body: 16 dp margins and gap (the Screen defaults), 24 dp at the bottom.
  body: { paddingBottom: spacing[24] },
  // Figma Loading and Error: the parts sit directly in the body with the same 16 dp gap.
  group: { gap: semanticSpacing.screenMargin },
  // Each counter is as wide as its own text and the strip wraps, so a long Sinhala or Tamil name is not broken mid-word.
  counters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[8] },
  withInfo: { flexDirection: 'row', alignItems: 'center', gap: spacing[4] },
  grow: { flex: 1, minWidth: 0 },
  counter: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  counterTile: { flex: 1 },
});
