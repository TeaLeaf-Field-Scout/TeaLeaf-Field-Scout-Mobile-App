import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { AppScreen } from '../../../components/navigation/AppScreen';
import type { RootStackParamList } from '../../../navigation/types';
import { borderWidth, colors, radius, spacing } from '../../../theme';
import { useRevisionPhotos } from '../../observations/camera/revisionPhotos';
import { OTHER_CODE, AFFECTED_AREA_INPUT_MAX_LENGTH, NOTES_MAX_LENGTH, OTHER_DESCRIPTION_MAX_LENGTH } from '../../observations/capture/stepDetails';
import type { DetailsPatch } from '../../observations/capture/stepDetails';
import { summarizeDetails } from '../../observations/capture/stepDetailsSummary';
import { validateDetails } from '../../observations/capture/stepDetailsValidation';
import { DetailsForm } from '../../observations/screens/details/DetailsForm';
import { buildDetailsFormText, buildFormCatalogues } from '../../observations/screens/details/detailsFormModel';
import { inlineErrors, itemsToFix, photoCounterText, summaryItems } from '../../observations/screens/details/detailsReviewText';
import type { Translate } from '../../observations/screens/details/detailsReviewText';
import { SummaryCard } from '../../observations/screens/details/DetailsReviewViews';
import { changedFields, currencyOf } from '../correctionRules';
import { RevisionPhotosSection } from '../components/RevisionPhotosSection';
import { changeDetails, keptOriginals, refreshHeld, useReviseDraft } from '../reviseDraft';
import { submitCorrection } from '../submitCorrection';
import type { SubmitResult } from '../submitCorrection';
import { useCorrection } from '../useCorrections';

const toTranslate =
  (t: ReturnType<typeof useTranslation>['t']): Translate =>
  (key, options) =>
    (options ? t(key, options as never) : t(key)) as string;

/**
 * Revise observation (Batch 8). A copy of the submitted values, edited in memory only (the screen says so). Only what the request
 * opens is editable (`editableFor`); the rest is shown read-only, and the Division always is (contract 8.21). Nothing is saved to
 * the draft store, and the autosave never sees this (it listens to the observation session only).
 *
 * "Submit Corrected Observation" re-checks the request first (`submitCorrection`). While the request is no longer the one the
 * worker is answering (withdrawn, replaced or closed) the button is off and the draft and the new photos are KEPT (contract 8.23).
 */
export function ReviseObservationScreen() {
  const { t } = useTranslation();
  const route = useRoute<RouteProp<RootStackParamList, 'ReviseObservation'>>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const draft = useReviseDraft();
  const photoState = useRevisionPhotos();
  const live = useCorrection(draft?.correctionId);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<SubmitResult | null>(null);
  const translate = toTranslate(t);

  if (draft === null || draft.correctionId !== route.params?.correctionId) {
    return (
      <AppScreen title={t('routes.reviseObservation')} back>
        <InlineMessage testID="revise-no-draft" tone="info" title={t('corrections.revise.noDraftTitle')} body={t('corrections.revise.noDraftBody')} />
        <Button testID="revise-to-request" variant="secondary" label={t('corrections.revise.toRequest')} onPress={() => navigation.goBack()} fullWidth />
      </AppScreen>
    );
  }

  const latest = live.result.kind === 'found' ? live.result.correction : null;
  const currency = latest ? currencyOf({ correctionVersion: draft.heldVersion }, latest) : 'current';
  const added = photoState.kind === 'active' ? photoState.session.photos.items.length : 0;
  const total = keptOriginals(draft).length + added;

  // Only what the worker can fix counts: a problem in a value this request does not open is the server's to decide.
  const validation = validateDetails(draft.details);
  const mine = { ...validation, blocking: validation.blocking.filter(issue => (draft.editable.fields as readonly string[]).includes(issue.field)) };
  const fix = itemsToFix(translate, mine, total);
  const errors = inlineErrors(translate, mine, () => true);

  const changed = changedFields(draft.original.details, draft.details);
  const readOnlyRows = summaryItems(
    translate,
    summarizeDetails(draft.details).filter(row => !(draft.editable.fields as readonly string[]).includes(row.field)),
  );

  const blocked = currency !== 'current' || draft.editable.divisionOnly || fix.any || busy;

  const submit = async () => {
    if (blocked) return;
    setBusy(true);
    setFailure(null);
    const result = await submitCorrection();
    setBusy(false);
    if (result.kind === 'queued') {
      navigation.goBack();
      return;
    }
    setFailure(result);
  };

  return (
    <AppScreen title={t('routes.reviseObservation')} back>
      <InlineMessage testID="revise-memory-only" tone="warning" title={t('corrections.revise.memoryOnlyTitle')} body={t('corrections.revise.memoryOnlyBody')} />

      {currency !== 'current' ? (
        <View style={styles.group}>
          <InlineMessage
            testID="revise-stale"
            tone="warning"
            title={t(`corrections.stale.${currency}Title`)}
            body={t(`corrections.stale.${currency}Body`)}
          />
          {currency === 'superseded' && latest ? (
            <Button testID="revise-use-updated" variant="secondary" label={t('corrections.stale.update')} onPress={() => refreshHeld(latest)} fullWidth />
          ) : null}
        </View>
      ) : null}

      <View testID="revise-request" style={styles.card}>
        <AppText variant="headingCard" color="primary" accessibilityRole="header">
          {t('corrections.details.items')}
        </AppText>
        {(latest?.items ?? []).map((item, index) => (
          <AppText key={`${index}-${item}`} variant="bodyDefault" color="primary" testID={`revise-item-${index}`}>
            {`• ${item}`}
          </AppText>
        ))}
        <AppText variant="bodyDefault" color="primary" testID="revise-message">
          {latest?.message ?? ''}
        </AppText>
      </View>

      <View testID="revise-division" accessible accessibilityLabel={`${t('corrections.revise.division')}: ${draft.original.division}. ${t('corrections.revise.readOnly')}`} style={styles.card}>
        <AppText variant="labelField" color="secondary">
          {`${t('corrections.revise.division')} · ${t('corrections.revise.readOnly')}`}
        </AppText>
        <AppText variant="bodyDefault" color="primary">
          {draft.original.division}
        </AppText>
        {draft.editable.divisionNote ? (
          <AppText variant="bodySmall" color="secondary" testID="revise-division-note">
            {t('corrections.division.body')}
          </AppText>
        ) : null}
      </View>

      <View testID="revise-form-card" style={styles.group}>
        <AppText variant="headingCard" color="primary" accessibilityRole="header">
          {t('corrections.revise.editTitle')}
        </AppText>
        <DetailsForm
          testID="revise-form"
          values={draft.details}
          catalogues={buildFormCatalogues(translate)}
          otherCode={OTHER_CODE}
          limits={{ otherDescription: OTHER_DESCRIPTION_MAX_LENGTH, notes: NOTES_MAX_LENGTH, affectedAreaInput: AFFECTED_AREA_INPUT_MAX_LENGTH }}
          text={buildDetailsFormText(translate)}
          errors={errors}
          fields={draft.editable.fields}
          onChange={patch => {
            changeDetails(patch as DetailsPatch);
          }}
        />
      </View>

      {draft.editable.photos !== 'none' ? <RevisionPhotosSection draft={draft} targetPhotoIds={latest?.targetPhotoIds} /> : null}

      {readOnlyRows.length > 0 ? <SummaryCard testID="revise-readonly" title={t('corrections.revise.submittedValues')} rows={readOnlyRows} /> : null}

      <View testID="revise-changes" style={styles.card}>
        <AppText variant="headingCard" color="primary" accessibilityRole="header">
          {t('corrections.revise.changesTitle')}
        </AppText>
        <AppText variant="bodyDefault" color="primary" testID="revise-changes-text">
          {changed.length === 0
            ? t('corrections.revise.noChanges')
            : t('corrections.revise.changedFields', { fields: changed.map(field => t(`details.fields.${field}`)).join(', ') })}
        </AppText>
        <AppText variant="bodySmall" color="secondary" testID="revise-photo-counter">
          {photoCounterText(translate, total)}
        </AppText>
      </View>

      {draft.editable.divisionOnly ? (
        <InlineMessage testID="revise-division-only" tone="info" title={t('corrections.division.title')} body={t('corrections.revise.divisionOnlyHint')} />
      ) : null}

      {fix.any && !draft.editable.divisionOnly ? (
        <InlineMessage
          testID="revise-fix"
          tone="error"
          title={t('corrections.revise.fixTitle')}
          body={fix.items.map(item => item.text).join('\n')}
        />
      ) : null}

      {failure && failure.kind !== 'queued' && failure.kind !== 'stale' && failure.kind !== 'invalid' ? (
        <InlineMessage testID="revise-failure" tone="error" title={t(`corrections.revise.errors.${failure.kind}`)} />
      ) : null}

      <Button testID="revise-submit" label={t('corrections.revise.submit')} disabled={blocked} onPress={submit} fullWidth />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing[12] },
  card: {
    alignSelf: 'stretch',
    gap: spacing[8],
    padding: spacing[16],
    borderRadius: radius.control,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
  },
});
