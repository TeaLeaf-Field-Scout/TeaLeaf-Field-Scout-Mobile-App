import React, { useContext, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { CollapsibleDetails } from '../../../components/disclosure/CollapsibleDetails';
import { photoRequirementFor } from '../../../app/config/photoPolicy';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { HomeEmptyState } from '../../home/components/HomeEmptyState';
import { getCapturePorts } from '../capture/ports';
import { emptyDetails, AFFECTED_AREA_INPUT_MAX_LENGTH, NOTES_MAX_LENGTH, OTHER_CODE, OTHER_DESCRIPTION_MAX_LENGTH } from '../capture/stepDetails';
import { getCatalogues, isCatalogueAvailable } from '../capture/stepDetailsCatalogue';
import type { DetailsPatch } from '../capture/stepDetails';
import { summarizeCaptureContext, summarizeDetails } from '../capture/stepDetailsSummary';
import { validateDetails } from '../capture/stepDetailsValidation';
import type { Catalogue } from '../capture/stepDetailsCatalogue';
import { DetailsForm } from './details/DetailsForm';
import type { DetailsBlurField, DetailsFormCatalogue, DetailsFormText } from './details/DetailsForm';
import { captureItems, inlineErrors, itemsToFix, noticeItems, photoCounterText, summaryItems } from './details/detailsReviewText';
import type { Translate } from './details/detailsReviewText';
import { SummaryCard, ValidationResultView } from './details/DetailsReviewViews';
import { discardCaptureSession, dispatchCapture, useCaptureState } from '../capture/useCaptureSession';
import { needsQualityReview, reviewItems, summarizeReview } from '../capture/photoReviewModel';
import { DiscardObservationDialog } from './DiscardObservationDialog';
import { LocationStepFromSession, useRecordedLocationLine } from './LocationStep';
import { CapabilityNotice, CaptureViewHeading, CaptureWizardLayout } from './captureWizard';
import { NavigationRouteContext, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../navigation/types';

/**
 * The four capture routes (F3.2), as the wizard shell. Each shows the stepper and
 * says plainly what this version can and cannot do at that step. NOTHING is
 * simulated: no location, photo, quality result, save or submission is shown as
 * done, and no field, count or rule is required.
 *
 * Capability status comes from the F3.1 ports and session, never from a guess:
 * - Location: the session's location state (nothing asks for a location here, so
 *   no permission is requested). Until a real location exists it is
 *   "not checked", which is shown as "not available yet" in this build;
 * - Photos: the camera's availability, checked through `CameraPort` (a check
 *   that captures nothing). The default answers `unavailable`. A session with no
 *   photos is a normal empty list ("No photos yet"), shown separately from the
 *   camera notice, never as a camera failure. C6.4 adds the ENTRY to the camera
 *   (see `CapturePhotosScreen`): the camera screen itself, its capture and its
 *   delivery of a photo into the session are the camera module's.
 * - Details and Review: the steps are not built. Review says the observation is
 *   not saved and not submitted.
 */

/** Location step (route `CaptureLocation`): evidence and the latest attempt (see `LocationStep.tsx`). */
export function CaptureLocationScreen() {
  return (
    <CaptureWizardLayout step="location">
      <LocationStepFromSession />
    </CaptureWizardLayout>
  );
}

/** Photos step (route `CapturePhotos`). */
export function CapturePhotosScreen() {
  const { t } = useTranslation();
  const state = useCaptureState();
  const active = state.kind === 'active';

  // Ask the camera port whether the camera can be used. This only checks: it captures nothing.
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    let live = true;
    dispatchCapture({ type: 'cameraChanged', camera: { kind: 'checking' }, now: Date.now() });
    Promise.resolve()
      .then(() => getCapturePorts().camera.checkAvailability())
      .then(result => {
        if (live) dispatchCapture({ type: 'cameraChanged', camera: result, now: Date.now() });
      })
      .catch(() => {
        if (live) dispatchCapture({ type: 'cameraChanged', camera: { kind: 'failed' }, now: Date.now() });
      });
    return () => {
      live = false;
    };
  }, [active]);

  const camera = active ? state.session.photos.camera : { kind: 'notInitialized' as const };
  const photos = active ? state.session.photos.items : [];

  // The entry to the camera (C6.4). It works only when the camera check answered `ready`, so the worker is never
  // sent into a capture flow that cannot work. The lock below stops a double tap from opening the camera twice; it is
  // released when this screen gets focus back (after the camera closes). Opening the camera changes nothing in the
  // session: the Specialized capture is what an observation opens (the intro says so), and the camera module delivers
  // any photo into the session itself.
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const opening = useRef(false);
  useEffect(() => {
    const target = navigation as unknown as { addListener?: (type: 'focus', listener: () => void) => (() => void) | undefined };
    if (typeof target.addListener !== 'function') {
      return undefined;
    }
    const unsubscribe = target.addListener('focus', () => {
      opening.current = false;
    });
    return typeof unsubscribe === 'function' ? unsubscribe : undefined;
  }, [navigation]);
  const cameraReady = camera.kind === 'ready';
  const atMaximum = photos.length >= photoRequirementFor().max;
  // Step 3 cannot be left while photos exist whose quality review is not finished. The photo MINIMUM does not lock this step: the
  // Validation view says how many are missing.
  const reviewRequired = active && needsQualityReview(state.session);
  const reviewSummary = active ? summarizeReview(reviewItems(state.session)) : null;
  const openCamera = () => {
    if (!cameraReady || atMaximum || opening.current) {
      return;
    }
    opening.current = true;
    navigation.navigate('Camera', { mode: 'specialized' });
  };

  return (
    <CaptureWizardLayout
      step="photos"
      nextDisabled={reviewRequired}
      nextNote={
        reviewRequired && reviewSummary ? (
          // Why Next is locked, and how far the review has got: together, next to the button.
          <View>
            <AppText variant="bodySmall" color="secondary" testID="capture-quality-required" accessibilityLiveRegion="polite">
              {t('photoQuality.gate.required')}
            </AppText>
            <AppText variant="bodySmall" color="secondary" testID="capture-quality-progress" accessibilityLiveRegion="polite">
              {t('photoQuality.gallery.progress', { reviewed: reviewSummary.reviewed, total: reviewSummary.total })}
            </AppText>
          </View>
        ) : undefined
      }
    >
      {camera.kind !== 'ready' ? <CapabilityNotice capability="camera" kind={camera.kind} /> : null}
      {/* The session's photos, counted against the minimum. */}
      <AppText variant="headingSubsection" testID="capture-photos-count" accessibilityLiveRegion="polite">
        {photoCounterText(toTranslate(t), photos.length)}
      </AppText>
      {photos.length === 0 ? (
        // A valid, empty list: it is NOT a camera problem.
        <HomeEmptyState testID="capture-photos-empty" title={t('capture.photosEmptyTitle')} body={t('capture.photosEmptyBody')} />
      ) : null}
      <Button
        testID="capture-open-camera"
        variant="secondary"
        label={t(photos.length === 0 ? 'capture.takePhoto' : 'capture.takeAnotherPhoto')}
        accessibilityHint={t('capture.takePhotoHint')}
        fullWidth
        disabled={!cameraReady || atMaximum}
        onPress={openCamera}
      />
      {atMaximum ? (
        <AppText variant="bodySmall" color="secondary" testID="capture-photos-max">
          {t('capture.photosMax', { max: photoRequirementFor().max })}
        </AppText>
      ) : null}
      {photos.length > 0 ? (
        // The review of the photos taken so far (C6.8): reachable from here at any time, not only through the camera. While photos are
        // still unreviewed it is THE action of this step: a primary button, with how far the review has got (Step 3, Image Quality Check).
        <>
          <Button
            testID="capture-review-photos"
            variant={reviewRequired ? 'primary' : 'tertiary'}
            label={t(reviewRequired ? 'photoQuality.gate.action' : 'capture.reviewPhotos')}
            accessibilityHint={t(reviewRequired ? 'photoQuality.gate.hint' : 'capture.reviewPhotosHint')}
            fullWidth
            onPress={() => navigation.navigate('CapturedPhotos')}
          />
        </>
      ) : null}
    </CaptureWizardLayout>
  );
}

/** The translation function as the review text helpers take it (a key and optional values). */
const toTranslate =
  (t: ReturnType<typeof useTranslation>['t']): Translate =>
  (key, options) =>
    (options ? t(key, options as never) : t(key)) as string;

/**
 * Disease & Symptoms step (route `CaptureDetails`): the form over the session's Step 4 entries. The session is the ONE source
 * of truth: the form reads `session.details` and every change goes through the `detailsChanged` action, so the entries survive
 * moving between steps. Nothing is validated or required here, and nothing is saved.
 *
 * The words of this step are the `details.*` translations (English text in all three languages for now: the Sinhala and Tamil
 * translations are a later phase). Catalogue labels come from each entry's `labelKey`; only the stable codes are ever stored.
 */
export function CaptureDetailsScreen() {
  const { t } = useTranslation();
  const state = useCaptureState();
  const details = state.kind === 'active' ? state.session.details : emptyDetails();
  const catalogues = getCatalogues();

  // Messages: calculated from the entries every time, never stored. Required-field messages show only after Edit from the
  // Validation view (the route param); the messages of the text fields show once the field has been left. Both are temporary
  // screen state: which fields were left. Continue is never blocked.
  const showRequired = (useContext(NavigationRouteContext)?.params as { showErrors?: boolean } | undefined)?.showErrors === true;
  const [left, setLeft] = useState<Partial<Record<DetailsBlurField, boolean>>>({});
  const errors = inlineErrors(toTranslate(t), validateDetails(details), field => showRequired || left[field as DetailsBlurField] === true);

  const asForm = (catalogue: Catalogue): DetailsFormCatalogue => ({
    available: isCatalogueAvailable(catalogue),
    options: catalogue.entries.map(entry => ({ code: entry.code, label: t(entry.labelKey) })),
  });
  const text: DetailsFormText = {
    requiredLabel: t('auth.common.required'),
    select: t('details.select'),
    suspectedIssue: t('details.fields.suspectedIssue'),
    suspectedIssueOther: t('details.fields.suspectedIssueOther'),
    severity: t('details.fields.severity'),
    symptoms: t('details.fields.symptoms'),
    symptomsUnavailableTitle: t('details.symptomsUnavailableTitle'),
    symptomsUnavailableBody: t('details.symptomsUnavailableBody'),
    leafSurface: t('details.fields.leafSurface'),
    spreadPattern: t('details.fields.spreadPattern'),
    lesionColour: t('details.fields.lesionColour'),
    lesionColourOther: t('details.fields.lesionColourOther'),
    affectedArea: t('details.fields.affectedArea'),
    notes: t('details.fields.notes'),
    provisionalNote: t('details.provisionalNote'),
    moreDetails: t('details.moreDetails'),
    pickerConfirm: t('details.picker.confirm'),
    pickerCancel: t('details.picker.cancel'),
    pickerClose: t('details.picker.close'),
    pickerEmpty: t('details.picker.empty'),
    pickerClear: t('details.picker.clear'),
    characterCount: (current, max) => t('details.characterCount', { current, max }),
  };

  return (
    <CaptureWizardLayout step="details" nextLabel={t('details.continue')}>
      <DetailsForm
        values={details}
        catalogues={{
          suspectedIssue: asForm(catalogues.suspectedIssue),
          severity: asForm(catalogues.severity),
          symptoms: asForm(catalogues.symptoms),
          leafSurface: asForm(catalogues.leafSurface),
          spreadPattern: asForm(catalogues.spreadPattern),
          lesionColour: asForm(catalogues.lesionColour),
        }}
        otherCode={OTHER_CODE}
        limits={{
          otherDescription: OTHER_DESCRIPTION_MAX_LENGTH,
          notes: NOTES_MAX_LENGTH,
          affectedAreaInput: AFFECTED_AREA_INPUT_MAX_LENGTH,
        }}
        text={text}
        errors={errors}
        onFieldBlur={field => setLeft(previous => (previous[field] ? previous : { ...previous, [field]: true }))}
        onChange={patch => {
          // The form works with plain codes; the reducer accepts only well-formed ones and rejects anything else whole.
          dispatchCapture({ type: 'detailsChanged', patch: patch as DetailsPatch, now: Date.now() });
        }}
      />
    </CaptureWizardLayout>
  );
}

/**
 * Validation and Review & Submit (route `CaptureReview`). They are two separate
 * steps of the six-step journey, shown as two internal views of this one route:
 * the view follows the session's step, so Continue and Back between them change
 * only the session step (no navigation), and the route is never left.
 *
 * Validation checks the Disease & Symptoms entries and the photo count (the 5-photo
 * minimum); location and duplicates are not checked, and it says so. Review & Submit
 * shows one summary sentence with every entry under "All entries" (open by itself while
 * something is missing), and says that nothing is saved or submitted. Both keep the same
 * session.
 */
export function CaptureReviewScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const state = useCaptureState();
  const view = state.kind === 'active' && state.session.step === 'review' ? 'review' : 'validation';

  const session = state.kind === 'active' ? state.session : null;
  const translate = toTranslate(t);
  const [discardOpen, setDiscardOpen] = useState(false);
  const recordedLine = useRecordedLocationLine(session?.locationEvidence ?? null);
  const photoCount = session?.photos.items.length ?? 0;
  // The Disease & Symptoms entries and the photo count are checked (nothing about location or duplicates), and the results
  // are calculated from the session. Continue stays available whatever they say.
  const result = session ? validateDetails(session.details) : null;
  const toFix = result ? itemsToFix(translate, result, photoCount) : null;

  if (view === 'validation') {
    return (
      <CaptureWizardLayout step="validation">
        <CaptureViewHeading step="validation" />
        {result ? (
          <AppText variant="headingSubsection" testID="capture-validation-photos">
            {photoCounterText(translate, photoCount)}
          </AppText>
        ) : null}
        {result ? (
          <ValidationResultView
            blocking={toFix?.items ?? []}
            blockingTitle={t('details.validation.itemsTitle')}
            noneTitle={t('details.validation.okTitle')}
            notices={noticeItems(translate, result)}
            noticesTitle={t('details.validation.noticesTitle')}
            editLabel={t('details.validation.edit')}
            onEdit={() => {
              // One neighbouring step back: the Disease & Symptoms route is already in the stack.
              dispatchCapture({ type: 'goToStep', step: 'details', now: Date.now() });
              navigation.popTo('CaptureDetails', { showErrors: true });
            }}
            notCheckedBody={t('details.validation.notCheckedBody')}
          />
        ) : null}
      </CaptureWizardLayout>
    );
  }

  // The review in one sentence; every entry is under "All entries".
  const entries = session ? summaryItems(translate, summarizeDetails(session.details)) : [];
  const entry = (id: string) => entries.find(row => row.id === id)?.text ?? '';
  const summaryLine = session
    ? [
        t('capture.summaryIssue', { value: entry('suspectedIssue') }),
        t('capture.summarySeverity', { value: entry('severity') }),
        photoCounterText(translate, photoCount),
        session.locationEvidence ? recordedLine : t('details.review.locationNotRecorded'),
      ].join(' · ')
    : '';

  return (
    <CaptureWizardLayout
      step="review"
      last
      extraFooter={
        <Button
          testID="capture-discard"
          variant="secondary"
          label={t('capture.discard')}
          fullWidth
          onPress={() => setDiscardOpen(true)}
        />
      }
    >
      <CaptureViewHeading step="review" />
      <InlineMessage testID="capture-review-notice" tone="info" title={t('capture.reviewShort')} />
      {session ? (
        <>
          <AppText variant="bodyDefault" testID="capture-review-summary">
            {summaryLine}
          </AppText>
          <CollapsibleDetails testID="capture-review-all" label={t('capture.allEntries')} errorOpen={toFix?.any}>
            <AppText variant="bodySmall" color="secondary" testID="capture-review-body">
              {t('capture.reviewBody')}
            </AppText>
            <SummaryCard title={t('details.review.sectionDetails')} rows={entries} />
            <SummaryCard
              testID="capture-summary"
              title={t('details.review.sectionCapture')}
              rows={captureItems(translate, summarizeCaptureContext(session))}
            />
          </CollapsibleDetails>
        </>
      ) : null}
      <DiscardObservationDialog
        visible={discardOpen}
        onCancel={() => setDiscardOpen(false)}
        onConfirm={() => {
          discardCaptureSession();
          setDiscardOpen(false);
          navigation.popTo('MainTabs', { screen: 'Capture' });
        }}
      />
    </CaptureWizardLayout>
  );
}
