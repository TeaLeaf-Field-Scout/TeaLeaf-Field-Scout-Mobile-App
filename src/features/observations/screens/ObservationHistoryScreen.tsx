import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { StatusBadge } from '../../../components/feedback/StatusBadge';
import { AppScreen } from '../../../components/navigation/AppScreen';
import { semanticSpacing, spacing } from '../../../theme';
import { HomeEmptyState } from '../../home/components/HomeEmptyState';
import { ListRow } from '../../home/components/ListRow';
import { SkeletonCard } from '../../home/components/SkeletonCard';
import { useObservationHistory } from '../hooks';
import type { ObservationSummary } from '../types';

/**
 * Development-only preview panel (F2.4). Loaded with a `require` inside an
 * `__DEV__` check, never imported at the top of this file: Metro folds `__DEV__`
 * to `false` in a release bundle and drops the whole branch, so a release bundle
 * contains neither the panel nor the sample data behind it. In release this is
 * `null` and nothing is rendered.
 */
const ObservationPreviewPanel = __DEV__
  ? (require('./ObservationPreviewPanel') as typeof import('./ObservationPreviewPanel')).ObservationPreviewPanel
  : null;

/** Figma History / Loading: three skeleton cards under the caption. */
const SKELETON_COUNT = 3;

/**
 * Observation History (Figma section 12, "History / List", "Empty", "Loading" and
 * "Error"). It is reached through the existing `History` route (More tab).
 *
 * It reads ONLY through `useObservationHistory()`, so it never names a data
 * source, never imports sample data, and invents nothing. The six states:
 * - loading: a caption and skeleton cards;
 * - loaded with records: the list (title, the supplied date line, and the Upload and Review chips);
 * - loaded and empty: the empty state (a real, successful "nothing yet");
 * - cached: the same list under a "Showing saved data" banner with the refresh
 *   time the source supplied. It is never presented as live;
 * - unavailable: says history is not available. This is NOT the empty state;
 * - error: an error message with "Try again", which asks once through `reload`.
 *
 * Records are plain content (not buttons): there is no Observation Details route
 * yet, so nothing here navigates. Upload and review states are shown as two
 * separate neutral chips with the supplied text; no status vocabulary is
 * assumed, so nothing is coloured or iconed by its meaning. The Figma status
 * filters are not shown: their values are an unapproved vocabulary.
 */
export function ObservationHistoryScreen() {
  const { t } = useTranslation();
  const { result, reload } = useObservationHistory();

  const renderBody = () => {
    switch (result.kind) {
      case 'loading':
        return (
          <View testID="observation-history-loading" style={styles.group}>
            <AppText
              variant="bodySmall"
              color="secondary"
              accessibilityLiveRegion="polite"
              testID="observation-history-loading-caption"
            >
              {t('observationHistory.loading')}
            </AppText>
            {Array.from({ length: SKELETON_COUNT }, (_unused, index) => (
              <SkeletonCard key={index} testID={`observation-history-skeleton-${index}`} />
            ))}
          </View>
        );
      case 'error':
        return (
          <View testID="observation-history-error-group" style={styles.group}>
            <InlineMessage
              testID="observation-history-error"
              tone="error"
              title={t('observationHistory.errorTitle')}
              body={t('observationHistory.errorBody')}
            />
            <Button
              testID="observation-history-try-again"
              variant="secondary"
              icon="refresh-cw"
              label={t('observationHistory.retry')}
              fullWidth
              onPress={reload}
            />
          </View>
        );
      case 'unavailable':
        // No source in this build. This is not "empty": it says only that there is no source.
        return (
          <InlineMessage
            testID="observation-history-unavailable"
            tone="info"
            title={t('observationHistory.unavailableTitle')}
            body={t('observationHistory.unavailableBody')}
          />
        );
      default:
        return (
          <HistoryList
            items={result.items}
            cachedAt={result.kind === 'cached' ? result.lastRefreshed : undefined}
          />
        );
    }
  };

  return (
    <AppScreen title={t('observationHistory.title')} back>
      {/* Development builds only: switch the sample scenario, then ask the hook again. */}
      {ObservationPreviewPanel ? <ObservationPreviewPanel onScenarioChanged={reload} /> : null}
      {renderBody()}
    </AppScreen>
  );
}

interface HistoryListProps {
  items: readonly ObservationSummary[];
  /** Set only when the source said the list is `cached`: when it was last refreshed, as supplied. */
  cachedAt?: string;
}

function HistoryList({ items, cachedAt }: HistoryListProps) {
  const { t } = useTranslation();

  return (
    <>
      {/* Saved data is labelled as saved, with the refresh time the source supplied. */}
      {cachedAt !== undefined ? (
        <InlineMessage
          testID="observation-history-cached-banner"
          tone="info"
          title={t('observationHistory.cachedTitle')}
          body={t('observationHistory.cachedBody', { when: cachedAt })}
        />
      ) : null}

      {items.length === 0 ? (
        <HomeEmptyState
          testID="observation-history-empty"
          title={t('observationHistory.emptyTitle')}
          body={t('observationHistory.emptyBody')}
        />
      ) : (
        <>
          {items.map(item => {
            const hasChips = item.statusLabel !== undefined || item.reviewLabel !== undefined;
            return (
              <ListRow
                key={item.id}
                testID={`observation-history-row-${item.id}`}
                title={item.title}
                subtitle={item.meta || undefined}
                // Upload and review are separate, neutral chips showing the supplied text as is.
                status={
                  hasChips ? (
                    <View style={styles.chips}>
                      {item.statusLabel !== undefined ? (
                        <StatusBadge
                          testID={`observation-history-row-${item.id}-upload`}
                          tone="neutral"
                          icon="help-circle"
                          label={item.statusLabel}
                          accessibilityLabel={`${t('observationHistory.uploadLabel')}: ${item.statusLabel}`}
                        />
                      ) : null}
                      {item.reviewLabel !== undefined ? (
                        <StatusBadge
                          testID={`observation-history-row-${item.id}-review`}
                          tone="neutral"
                          icon="help-circle"
                          label={item.reviewLabel}
                          accessibilityLabel={`${t('observationHistory.reviewLabel')}: ${item.reviewLabel}`}
                        />
                      ) : null}
                    </View>
                  ) : undefined
                }
              />
            );
          })}
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  // Figma Loading and Error: the parts sit directly in the body with the same 16 dp gap.
  group: { gap: semanticSpacing.screenMargin },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[8] },
});
