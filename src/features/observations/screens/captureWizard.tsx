import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { AppBar } from '../../../components/navigation/AppBar';
import type { RootStackParamList } from '../../../navigation/types';
import { colors, spacing } from '../../../theme';
import { AuthLayout } from '../../auth/components/AuthLayout';
import { dispatchCapture, getCaptureState, startCaptureSession, useCaptureState } from '../capture/useCaptureSession';
import { CAPTURE_STEPS } from '../capture/session';
import { NotSavedNotice } from './SaveStatusNotice';
import type { CaptureStep } from '../capture/session';

/**
 * The capture wizard shell (F3.2, aligned to six steps in F3.2-R2): the pieces the
 * four capture routes share.
 *
 * The wizard has the six logical steps of the approved journey (Start, Location,
 * Photos, Disease & Symptoms, Validation, Review & Submit). It uses the EXISTING
 * routes only; no route was added. Validation and Review & Submit are two separate
 * steps that share the one `CaptureReview` route, as two internal views. The steps
 * and their order are the F3.1 session's, and nothing here decides which steps a
 * capture needs, what is required, or when anything is complete.
 */

/** The existing route that shows each step after Start. `start` is the Capture tab itself. Two steps may share a route. */
export const CAPTURE_STEP_ROUTES = {
  location: 'CaptureLocation',
  photos: 'CapturePhotos',
  details: 'CaptureDetails',
  validation: 'CaptureReview',
  review: 'CaptureReview',
} as const satisfies Partial<Record<CaptureStep, keyof RootStackParamList>>;

/**
 * The ONE way an observation is begun or continued FROM THE CAPTURE GUIDANCE (the Capture tab's Start screen).
 * An Inspection assignment is begun from its Task Details with `assignmentId`; the caller makes sure no other observation
 * is in progress, because an active session is resumed as it is and never re-labelled.
 * Everything here is synchronous against the in-memory store, so rapid repeated taps cannot race.
 * - No session: start one; navigate only if the reducer accepted it, after moving it to Location.
 * - Active at `start`: reuse it and move it to Location.
 * - Active at a later step: change nothing and resume at that step's route.
 */
export function beginObservation(
  navigation: { navigate: (route: (typeof CAPTURE_STEP_ROUTES)[WizardStep]) => void },
  assignmentId?: string,
): void {
  if (getCaptureState().kind !== 'active' && !startCaptureSession(assignmentId).accepted) {
    return;
  }
  const current = getCaptureState();
  if (current.kind !== 'active') {
    return;
  }
  const step = current.session.step;
  if (step === 'start') {
    if (!dispatchCapture({ type: 'goToStep', step: 'location', now: Date.now() }).accepted) {
      return;
    }
    navigation.navigate(CAPTURE_STEP_ROUTES.location);
    return;
  }
  navigation.navigate(CAPTURE_STEP_ROUTES[step as WizardStep]);
}

/**
 * Opens an observation that was just brought back (Resume on the Drafts screens) at the step it was saved on: the route of that step,
 * with the step left exactly as it is. It does NOT go through the Capture tab's Start screen, because that screen asks for the step
 * `start` and a session on the location step would be moved back to it (and saved that way). A session still on `start` opens the
 * Capture tab, where it belongs.
 */
export function openResumedObservation(navigation: {
  navigate: {
    (route: (typeof CAPTURE_STEP_ROUTES)[WizardStep]): void;
    (route: 'MainTabs', params: { screen: 'Capture' }): void;
  };
}): void {
  const current = getCaptureState();
  if (current.kind !== 'active') {
    return;
  }
  const step = current.session.step;
  if (step === 'start') {
    navigation.navigate('MainTabs', { screen: 'Capture' });
    return;
  }
  navigation.navigate(CAPTURE_STEP_ROUTES[step as WizardStep]);
}

/** Whether an observation is in progress, and for which assignment, for screens outside the wizard (Task Details). */
export function useObservationInProgress(): { active: boolean; assignmentId?: string } {
  const state = useCaptureState();
  return state.kind === 'active' ? { active: true, assignmentId: state.session.assignmentId } : { active: false };
}

/**
 * Home "New observation": opens the Capture GUIDANCE (the Capture tab's Start screen) and NOTHING else. It creates no
 * session: a session exists only after the worker taps Start there (`beginObservation`). An already-active session is
 * left exactly as it is, and the guidance offers to continue or discard it.
 */
export function startObservationFromHome(navigation: { navigate: (route: 'MainTabs', params: { screen: 'Capture' }) => void }): void {
  navigation.navigate('MainTabs', { screen: 'Capture' });
}

/** The existing route title of each wizard route (unchanged): the App Bar keeps it for every view of the route. */
const STEP_TITLE_KEYS = {
  location: 'routes.captureLocation',
  photos: 'routes.capturePhotos',
  // Step 4's bar title is the step's own name, "Disease & Symptoms" (the stepper keeps the same name).
  details: 'capture.steps.details',
  validation: 'routes.captureReview',
  review: 'routes.captureReview',
} as const;

export type WizardStep = keyof typeof CAPTURE_STEP_ROUTES;

type Navigation = NativeStackNavigationProp<RootStackParamList>;

/** Every step the given step's route shows, in order (for example Validation and Review share `CaptureReview`). */
function stepsOfSameRoute(step: WizardStep): WizardStep[] {
  return CAPTURE_STEPS.filter(
    (candidate): candidate is WizardStep => candidate !== 'start' && CAPTURE_STEP_ROUTES[candidate] === CAPTURE_STEP_ROUTES[step],
  );
}

/**
 * Keeps the session's step in step with the route on view, on arrival and every
 * time the screen regains focus (so a Back press, the system Back button
 * included, moves the session back too). A route that shows several steps (the
 * review route) accepts any of them as already aligned and otherwise asks for its
 * FIRST step. Only a neighbouring step is accepted by the reducer; anything else
 * is ignored, so a screen reached some other way never corrupts the session.
 * Navigation stays out of the reducer.
 */
export function useCaptureStepSync(steps: CaptureStep | readonly CaptureStep[]) {
  const navigation = useNavigation();
  // Held in a ref so the effect runs once per screen, not whenever the navigation object is recreated.
  const navigationRef = useRef(navigation);
  navigationRef.current = navigation;
  const list = (Array.isArray(steps) ? steps : [steps]) as readonly CaptureStep[];
  const key = list.join(',');
  useEffect(() => {
    const own = key.split(',') as CaptureStep[];
    const alignStep = () => {
      const current = getCaptureState();
      if (current.kind === 'active' && !own.includes(current.session.step)) {
        dispatchCapture({ type: 'goToStep', step: own[0], now: Date.now() });
      }
    };
    alignStep();
    const target = navigationRef.current as unknown as { addListener?: (type: 'focus', listener: () => void) => () => void };
    const unsubscribe = typeof target.addListener === 'function' ? target.addListener('focus', alignStep) : undefined;
    return () => {
      unsubscribe?.();
    };
  }, [key]);
}

export interface CaptureStepperProps {
  step: CaptureStep;
  testID?: string;
}

/**
 * Figma "Capture Stepper": "Step N of M · Name" over a row of segments, the
 * current and earlier ones filled. The step count and the progress come from the
 * session's step list (`CAPTURE_STEPS`), never from a number written here.
 */
export function CaptureStepper({ step, testID = 'capture-stepper' }: CaptureStepperProps) {
  const { t } = useTranslation();
  const index = CAPTURE_STEPS.indexOf(step);
  const total = CAPTURE_STEPS.length;
  const text = t('capture.progress', { current: index + 1, total, name: t(`capture.steps.${step}`) });

  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={text}
      accessibilityValue={{ min: 1, max: total, now: index + 1, text }}
      style={styles.stepper}
    >
      <AppText variant="labelField" testID={`${testID}-text`} importantForAccessibility="no">
        {text}
      </AppText>
      <View style={styles.segments}>
        {CAPTURE_STEPS.map((name, position) => (
          <View
            key={name}
            testID={`${testID}-segment-${name}`}
            style={[styles.segment, position <= index ? styles.segmentDone : null]}
          />
        ))}
      </View>
    </View>
  );
}

/** The heading of a view that shares a route with another (Validation, Review & Submit). */
export function CaptureViewHeading({ step }: { step: CaptureStep }) {
  const { t } = useTranslation();
  return (
    <AppText variant="headingSection" accessibilityRole="header" testID="capture-view-title">
      {t(`capture.steps.${step}`)}
    </AppText>
  );
}

export type CapabilityName = 'location' | 'camera';

export interface CapabilityNoticeProps {
  capability: CapabilityName;
  /** Which F3.1 answer to describe. Every one is described differently; none is mistaken for another. */
  kind: 'notInitialized' | 'checking' | 'requesting' | 'unavailable' | 'permissionDenied' | 'deviceUnavailable' | 'failed';
  testID?: string;
}

/**
 * Says honestly why a capability cannot be used. `unavailable` (and not yet
 * checked) means this build has no such capability, which is NOT the same as a
 * refused permission, a phone that cannot provide it, or an attempt that failed.
 */
export function CapabilityNotice({ capability, kind, testID = `capture-${capability}-notice` }: CapabilityNoticeProps) {
  const { t } = useTranslation();
  const name = t(`capture.capability.${capability}`);
  const tone = kind === 'unavailable' || kind === 'notInitialized' ? 'info' : kind === 'checking' || kind === 'requesting' ? 'info' : 'warning';
  const key =
    kind === 'permissionDenied'
      ? 'denied'
      : kind === 'deviceUnavailable'
        ? 'device'
        : kind === 'failed'
          ? 'failed'
          : kind === 'checking' || kind === 'requesting'
            ? 'requesting'
            : 'unavailable';
  return (
    <InlineMessage
      testID={`${testID}-${kind}`}
      tone={tone}
      title={t(`capture.capability.${key}Title`, { name })}
      body={key === 'requesting' ? undefined : t(`capture.capability.${key}Body`, { name })}
    />
  );
}

/** Shown on a capture route reached with no session in progress. */
export function NoCaptureSession() {
  const { t } = useTranslation();
  const navigation = useNavigation<Navigation>();
  return (
    <>
      <InlineMessage
        testID="capture-no-session"
        tone="info"
        title={t('capture.noSessionTitle')}
        body={t('capture.noSessionBody')}
      />
      <Button
        testID="capture-go-to-capture"
        variant="secondary"
        label={t('capture.goToCapture')}
        fullWidth
        onPress={() => navigation.popTo('MainTabs', { screen: 'Capture' })}
      />
    </>
  );
}

/** The action types React Navigation uses for a Back press (the App Bar, the system button and the swipe all produce them). */
const BACK_ACTIONS = ['GO_BACK', 'POP'];

export interface CaptureWizardLayoutProps {
  step: WizardStep;
  /** The step's own content. Only shown while a session is in progress. */
  children: React.ReactNode;
  /** Extra footer actions shown below Next and Back (for example "Discard observation" on the last step). */
  extraFooter?: React.ReactNode;
  /** True on the last step: there is no Next. */
  last?: boolean;
  /**
   * Next is shown but disabled (and announced as disabled) because the step cannot be left yet, for example while the
   * photos' quality review is unfinished. `nextNote` then says why, above the buttons.
   */
  nextDisabled?: boolean;
  nextNote?: React.ReactNode;
  /** Replaces the text of the primary action (default: "Next"), already translated. */
  nextLabel?: string;
  /**
   * The primary footer action of the LAST step, where Next would be (the real Submit action, mobile P0 Submit slice). Ignored on
   * the other steps.
   */
  primaryAction?: React.ReactNode;
  /**
   * A submit is running: the footer Back, the App Bar Back and the Android system Back (and the iOS swipe) do nothing until it
   * ends. The extra footer actions are the caller's to disable.
   */
  locked?: boolean;
  /** Hides the footer Back (after a confirmed submit only Done is offered). */
  hideBack?: boolean;
}

/**
 * The layout every capture route shares: the existing route title, the stepper, the
 * "Not saved yet" line, the step content, and a footer with Next and Back. The footer
 * Back is the one Back on screen; the App Bar arrow shows only when it is not there (no
 * session, or the keyboard is open). Next and Back only
 * move between neighbouring steps and never require anything: no field, photo
 * count or location is required here, because those rules are not decided.
 *
 * STEPS THAT SHARE A ROUTE. When the next (or previous) step is shown by the SAME
 * route (Validation <-> Review & Submit), moving there changes only the session
 * step, with no navigation, so the route is never left and the stack stays valid.
 * Back from the first view of a route goes back as usual.
 *
 * SYSTEM BACK. On a view whose previous step is on the same route, a Back press
 * that would pop the route (the App Bar, the footer, the Android system button
 * and the iOS swipe all arrive as GO_BACK or POP) is cancelled in `beforeRemove`
 * and moves to the previous view instead. Only this screen, while it is the
 * route being removed, is asked, so a blurred or unmounted screen never consumes
 * Back. Removals that are not a Back press (for example Discard returning to the
 * Capture tab) are left alone. The listener is removed when the screen or the step
 * changes or the screen unmounts.
 */
export function CaptureWizardLayout({ step, children, extraFooter, last = false, nextDisabled = false, nextNote, nextLabel, primaryAction, locked = false, hideBack = false }: CaptureWizardLayoutProps) {
  const { t } = useTranslation();
  const navigation = useNavigation<Navigation>();
  const state = useCaptureState();
  useCaptureStepSync(stepsOfSameRoute(step));

  const navigationRef = useRef(navigation);
  navigationRef.current = navigation;
  const lockedRef = useRef(locked);
  lockedRef.current = locked;

  const index = CAPTURE_STEPS.indexOf(step);
  const previousStep = CAPTURE_STEPS[index - 1] as CaptureStep | undefined;
  const nextStep = CAPTURE_STEPS[index + 1] as CaptureStep | undefined;
  const inProgress = state.kind === 'active';
  const route = CAPTURE_STEP_ROUTES[step];
  const previousOnSameRoute =
    !!previousStep && previousStep !== 'start' && CAPTURE_STEP_ROUTES[previousStep as WizardStep] === route;
  const nextOnSameRoute = !!nextStep && CAPTURE_STEP_ROUTES[nextStep as WizardStep] === route;

  const goNext = () => {
    // A step that cannot be left yet (for example unreviewed photos) never moves on, even if a press reaches this handler.
    if (!nextStep || nextDisabled) {
      return;
    }
    dispatchCapture({ type: 'goToStep', step: nextStep, now: Date.now() });
    if (!nextOnSameRoute) {
      navigation.navigate(CAPTURE_STEP_ROUTES[nextStep as WizardStep]);
    }
  };

  /** One Back, from the footer or the App Bar: the previous view of this route, or the previous route. */
  const goBack = () => {
    if (lockedRef.current) {
      return; // a submit is running
    }
    if (previousOnSameRoute && previousStep) {
      dispatchCapture({ type: 'goToStep', step: previousStep, now: Date.now() });
      return;
    }
    navigation.goBack();
  };

  useEffect(() => {
    if ((!previousOnSameRoute || !previousStep) && !locked) {
      return undefined;
    }
    const target = navigationRef.current as unknown as {
      addListener?: (
        type: 'beforeRemove',
        listener: (event: { data?: { action?: { type?: string } }; preventDefault: () => void }) => void,
      ) => () => void;
    };
    if (typeof target.addListener !== 'function') {
      return undefined;
    }
    const unsubscribe = target.addListener('beforeRemove', event => {
      const actionType = event.data?.action?.type;
      const current = getCaptureState();
      // Only a Back press, only while a session is in progress and this view is the one on screen.
      if (!actionType || !BACK_ACTIONS.includes(actionType) || current.kind !== 'active' || current.session.step !== step) {
        return;
      }
      event.preventDefault();
      // While a submit runs a Back press is swallowed: it neither leaves the route nor changes the step.
      if (lockedRef.current || !previousOnSameRoute || !previousStep) {
        return;
      }
      dispatchCapture({ type: 'goToStep', step: previousStep, now: Date.now() });
    });
    return () => {
      unsubscribe();
    };
  }, [previousOnSameRoute, previousStep, step, locked]);

  return (
    <AuthLayout
      testID={`capture-${step}`}
      renderHeader={({ keyboardOpen }) => {
        // One Back on screen: the arrow appears only when the footer Back is not there (no session, or typing).
        const arrow = !inProgress || (keyboardOpen && !last);
        return (
          <AppBar
            title={t(STEP_TITLE_KEYS[step])}
            onBack={!arrow ? undefined : inProgress ? goBack : () => navigation.goBack()}
            backLabel={arrow ? t('nav.back') : undefined}
            testID="app-bar"
            wrapTitle
          />
        );
      }}
      renderFooter={({ keyboardOpen }) =>
        inProgress ? (
          <>
            {nextNote}
            {!last ? (
              <Button testID="capture-next" label={nextLabel ?? t('capture.next')} fullWidth disabled={nextDisabled} onPress={goNext} />
            ) : (
              primaryAction ?? null
            )}
            {/* While the keyboard is open the footer sits on top of it, so only the main action stays: the secondary actions
                come back when it closes, and the App Bar shows its Back arrow meanwhile. This gives the form the room it needs. */}
            {keyboardOpen && !last ? null : (
              <>
                {hideBack ? null : <Button testID="capture-back" variant="secondary" label={t('nav.back')} fullWidth disabled={locked} onPress={goBack} />}
                {extraFooter}
              </>
            )}
          </>
        ) : undefined
      }
    >
      {inProgress ? (
        <>
          <CaptureStepper step={step} />
          <NotSavedNotice />
          {children}
        </>
      ) : (
        <NoCaptureSession />
      )}
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  stepper: { gap: spacing[8] },
  // Figma: 6 dp high segments, 4 dp apart, 3 dp radius, filled with the brand colour up to the current step.
  segments: { flexDirection: 'row', gap: spacing[4] },
  segment: {
    flex: 1,
    minWidth: 0,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.border.default,
  },
  segmentDone: { backgroundColor: colors.brand.primary },
});

// The notice moved to SaveStatusNotice.tsx (DB-2 step 9); it is still exported from here for the Capture tab and the tests.
export { NotSavedNotice };
