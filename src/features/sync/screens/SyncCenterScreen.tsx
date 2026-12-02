import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { InfoSheet } from '../../../components/disclosure/InfoSheet';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { StatusBadge } from '../../../components/feedback/StatusBadge';
import { AppScreen } from '../../../components/navigation/AppScreen';
import { useConnectivity } from '../../../services/connectivity';
import { useSubmissions } from '../../../services/sync/submissionStore';
import type { Submission } from '../../../services/sync/submissionStore';
import { semanticSpacing } from '../../../theme';
import { HomeEmptyState } from '../../home/components/HomeEmptyState';
import { ListRow } from '../../home/components/ListRow';
import { SkeletonCard } from '../../home/components/SkeletonCard';
import { useHomeSummary } from '../../home/useHomeSummary';
import { useObservationSyncQueue } from '../../observations/hooks';
import type { SyncQueueDisplay } from '../../observations/types';
import { ProfileCard } from '../../profile/components/ProfileCard';
import type { ProfileRow } from '../../profile/components/ProfileCard';
import { unsentFromHome } from '../../profile/profileInfo';
import { unsentValueText } from '../../profile/unsentText';

/**
 * Sync Center (Figma section 13: Queue, Empty queue, Loading, Couldn't Load, Offline). It reads the queue ONLY through
 * `useObservationSyncQueue()`, so it names no data source and invents nothing.
 *
 * Syncing is not built: nothing is uploaded, queued or retried here, and the port is read-only. So the screen has no "Retry"
 * or "Sync now" action, shows no progress, and never maps a queue state to a colour or icon (the state text is the source's,
 * shown in a neutral chip, like History). Retry, upload progress, sign-in-required and receipt states need the sync protocol.
 * With no source the screen says so (`unavailable`), which is not the same as an empty queue.
 */
export function SyncCenterScreen() {
  const { t } = useTranslation();
  const { result, reload } = useObservationSyncQueue();
  const offline = useConnectivity() === 'offline';
  const queued = useSubmissions();

  const body = () => {
    switch (result.kind) {
      case 'loading':
        return (
          <View testID="sync-loading" style={styles.group}>
            <AppText variant="bodySmall" color="secondary" accessibilityLiveRegion="polite">
              {t('sync.loading')}
            </AppText>
            {[0, 1, 2].map(i => (
              <SkeletonCard key={i} testID={`sync-skeleton-${i}`} />
            ))}
          </View>
        );
      case 'error':
        return (
          <View style={styles.group}>
            <InlineMessage testID="sync-error" tone="error" title={t('sync.errorTitle')} body={t('sync.errorBody')} />
            <Button testID="sync-try-again" variant="secondary" icon="refresh-cw" label={t('sync.retry')} fullWidth onPress={reload} />
          </View>
        );
      case 'unavailable':
        return <SyncUnavailable />;
      default:
        return <SyncQueue items={result.items} cachedAt={result.kind === 'cached' ? result.lastRefreshed : undefined} />;
    }
  };

  return (
    <AppScreen title={t('routes.syncCenter')} back>
      {offline ? (
        <View style={styles.withInfo}>
          <View style={styles.grow}>
            <InlineMessage testID="sync-offline" tone="offline" title={t('sync.offlineTitle')} />
          </View>
          <InfoSheet testID="sync-offline-info" title={t('sync.offlineTitle')} triggerLabel={t('sync.offlineInfo')} closeLabel={t('capture.infoClose')}>
            <AppText variant="bodyDefault" testID="sync-offline-body">
              {t('sync.offlineBody')}
            </AppText>
          </InfoSheet>
        </View>
      ) : null}
      {queued.length > 0 ? <PhoneQueue items={queued} /> : null}
      {/* With nothing behind the read port, "nothing is queued" would be false while this phone holds submissions. */}
      {queued.length > 0 && result.kind === 'unavailable' ? null : body()}
    </AppScreen>
  );
}

/** No queue source in this build: the unsent count when Home supplies one, "Not available" for what the app cannot know. */
function SyncUnavailable() {
  const { t } = useTranslation();
  const { result } = useHomeSummary();
  const unsent = unsentFromHome(result);
  const na = t('profile.notAvailable');

  const rows: ProfileRow[] = [
    { testID: 'sync-unsent', label: t('profile.unsent'), value: unsentValueText(t, unsent), unavailable: unsent.kind === 'unavailable' },
    { testID: 'sync-last', label: t('sync.lastSync'), value: na, unavailable: true },
  ];

  return (
    <>
      <InlineMessage testID="sync-unavailable" tone="info" title={t('sync.unavailableTitle')} body={t('sync.unavailableBody')} />
      <ProfileCard testID="sync-status" title={t('sync.statusTitle')} rows={rows} />
    </>
  );
}

/** Submissions held in memory on this phone. Nothing is sent, so there is no retry or progress. */
function PhoneQueue({ items }: { items: readonly Submission[] }) {
  const { t } = useTranslation();
  return (
    <View testID="sync-phone-queue" style={styles.group}>
      <InlineMessage testID="sync-phone-queue-note" tone="warning" title={t('sync.phoneTitle')} body={t('sync.phoneBody')} />
      {items.map((item, index) => {
        const latest = item.revisions[item.revisions.length - 1];
        const state = t(`sync.status.${latest.status}`);
        return (
          <ListRow
            key={item.localId}
            testID={`sync-phone-row-${index}`}
            title={item.title}
            subtitle={
              // A revision that answers a review request is a REVISION SUBMITTED, never verified or approved (contract 8.20).
              (latest.payload as { correctionId?: string } | null)?.correctionId
                ? `${t('sync.version', { version: latest.version })} · ${t('corrections.status.submitted')}`
                : t('sync.version', { version: latest.version })
            }
            status={<StatusBadge tone="neutral" icon="help-circle" label={state} accessibilityLabel={`${t('sync.stateLabel')}: ${state}`} />}
          />
        );
      })}
    </View>
  );
}

function SyncQueue({ items, cachedAt }: { items: readonly SyncQueueDisplay[]; cachedAt?: string }) {
  const { t } = useTranslation();

  if (items.length === 0) {
    return <HomeEmptyState testID="sync-empty" icon="upload-cloud" title={t('sync.emptyTitle')} body={t('sync.emptyBody')} />;
  }

  return (
    <>
      {cachedAt !== undefined ? (
        <InlineMessage testID="sync-cached" tone="info" title={t('sync.cachedTitle')} body={t('sync.cachedBody', { when: cachedAt })} />
      ) : null}
      <View style={styles.withInfo}>
        <View style={styles.grow} />
        <InfoSheet testID="sync-caption-info" title={t('sync.captionInfo')} triggerLabel={t('sync.captionInfo')} closeLabel={t('capture.infoClose')}>
          <AppText variant="bodyDefault" testID="sync-caption">
            {t('sync.caption')}
          </AppText>
        </InfoSheet>
      </View>
      {items.map(item => {
        return (
          <View key={item.id} style={styles.item}>
            <ListRow
              testID={`sync-row-${item.id}`}
              title={item.title}
              subtitle={item.meta || undefined}
              status={
                item.stateLabel !== undefined ? (
                  <StatusBadge
                    testID={`sync-row-${item.id}-state`}
                    tone="neutral"
                    icon="help-circle"
                    label={item.stateLabel}
                    accessibilityLabel={`${t('sync.stateLabel')}: ${item.stateLabel}`}
                  />
                ) : undefined
              }
            />
            {item.message !== undefined ? (
              <AppText variant="bodySmall" color="secondary" testID={`sync-row-${item.id}-message`}>
                {item.message}
              </AppText>
            ) : null}
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: semanticSpacing.screenMargin },
  item: { gap: 4 },
  withInfo: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  grow: { flex: 1, minWidth: 0 },
});
