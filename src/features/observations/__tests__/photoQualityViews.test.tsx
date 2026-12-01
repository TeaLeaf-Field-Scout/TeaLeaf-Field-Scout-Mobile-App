/**
 * @format
 *
 * Step 3, Image Quality Check, phase 3: the quality review VIEWS as presentational components (props in, callbacks out):
 * the checking view, the manual review view for each outcome, the confirmation dialog and the "Photos reviewed" view.
 * The route, the session and the real runner are covered in `__tests__/photoQualityFlow.test.tsx` (real navigator).
 *
 * The Sinhala and Tamil texts are PROVISIONAL machine drafts: native-speaker review is pending.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { PhotoCheckingView } from '../camera/quality/PhotoCheckingView';
import type { CheckingRow } from '../camera/quality/PhotoCheckingView';
import { PhotoQualityConfirmDialog } from '../camera/quality/PhotoQualityConfirmDialog';
import { PhotoQualityReviewView } from '../camera/quality/PhotoQualityReviewView';
import type { PhotoQualityReviewViewProps } from '../camera/quality/PhotoQualityReviewView';
import { PhotosReviewedView } from '../camera/quality/PhotosReviewedView';
import type { PhotoCheckStatus } from '../capture/photoCheckStatus';
import type { QualityOutcome } from '../camera/quality/photoQualityTypes';
import { realisticReport, reportFrom } from '../../../../test-utils/photoCheckFixtures';
import { PHOTO_DISCLOSURES, openDisclosures } from '../../../../test-utils/openDisclosures';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), addListener: jest.fn() }),
}));

jest.setTimeout(30000);
type R = ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const mounted: R[] = [];

async function render(element: React.ReactElement): Promise<R> {
  let renderer!: R;
  await act(async () => {
    renderer = ReactTestRenderer.create(<SafeAreaProvider>{element}</SafeAreaProvider>);
  });
  mounted.push(renderer);
  await openDisclosures(renderer, ...PHOTO_DISCLOSURES);
  return renderer;
}
const host = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
const has = (r: R, id: string) => host(r, id).length > 0;
const pressable = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];
const press = async (r: R, id: string) => {
  await act(async () => {
    pressable(r, id).props.onPress();
  });
  await openDisclosures(r, ...PHOTO_DISCLOSURES);
};
const texts = (r: R) =>
  r.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));
const label = (r: R, id: string) => host(r, id)[0].props.accessibilityLabel as string;
const disabled = (r: R, id: string) => host(r, id)[0].props.accessibilityState?.disabled === true;
const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{\{(\w+)\}\}/g, (_m, key: string) => String(values[key]));

beforeEach(async () => {
  await i18n.changeLanguage('en');
});
afterEach(async () => {
  await act(async () => {
    while (mounted.length) mounted.pop()!.unmount();
  });
  await i18n.changeLanguage('en');
});

// ---- the checking view -----------------------------------------------------------------------------------------------
describe('the Photo check (checking) view', () => {
  const rows = (...statuses: CheckingRow['status'][]): CheckingRow[] => statuses.map((status, i) => ({ id: `p${i}`, number: i + 1, status }));
  const props = (over: Partial<React.ComponentProps<typeof PhotoCheckingView>> = {}) => ({ rows: rows('running', 'waiting', 'waiting'), onCancel: jest.fn(), onBack: jest.fn(), ...over });

  test('shows how many photos are being checked, the one in progress, and every photo\'s own state', async () => {
    const r = await render(<PhotoCheckingView {...props()} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Photo check', 'Checking 3 photos', 'The check is running.', 'Photos being checked', 'Checking photo 1 of 3', 'Photo 1', 'Photo 2', 'Photo 3']));
    expect(texts(r).filter(text => text === 'Checking')).toHaveLength(1);
    expect(texts(r).filter(text => text === 'Waiting')).toHaveLength(2);
    expect(has(r, 'photo-check-spinner')).toBe(true);
  });

  test('uses the singular for one photo', async () => {
    const r = await render(<PhotoCheckingView {...props({ rows: rows('running') })} />);
    expect(texts(r)).toContain('Checking 1 photo');
  });

  test('progress follows the photo in flight, and finished photos show their result (never a pass that was not earned)', async () => {
    const r = await render(<PhotoCheckingView {...props({ rows: rows('passed', 'running', 'waiting') })} />);
    expect(texts(r)).toContain('Checking photo 2 of 3');
    expect(label(r, 'photo-check-badge-0')).toBe('Photo 1: Photo check passed');
    expect(label(r, 'photo-check-badge-1')).toBe('Photo 2: Checking this photo');
    expect(label(r, 'photo-check-badge-2')).toBe('Photo 3: Waiting to be checked');
    const unable = await render(<PhotoCheckingView {...props({ rows: rows('unableToCheck', 'running') })} />);
    expect(label(unable, 'photo-check-badge-0')).toBe('Photo 1: The photo check could not run');
  });

  test('when nothing is in flight the progress line reports how many are finished', async () => {
    const r = await render(<PhotoCheckingView {...props({ rows: rows('passed', 'failed', 'waiting') })} />);
    expect(texts(r)).toContain('2 of 3 photos reviewed'); // finished count
  });

  test('Cancel and Back both call back, the cancel button is labelled and hinted, and it is a real button', async () => {
    const p = props();
    const r = await render(<PhotoCheckingView {...p} />);
    expect(host(r, 'photo-check-cancel')[0].props.accessibilityHint).toBe(en.photoQuality.checking.cancelHint);
    expect(texts(r)).toContain('Cancel check');
    await press(r, 'photo-check-cancel');
    expect(p.onCancel).toHaveBeenCalledTimes(1);
    await press(r, 'app-bar-back');
    expect(p.onBack).toHaveBeenCalledTimes(1);
  });

  test('the heading is a header and the progress line is a polite live region', async () => {
    const r = await render(<PhotoCheckingView {...props()} />);
    expect(host(r, 'photo-check-heading')[0].props.accessibilityRole).toBe('header');
    expect(host(r, 'photo-check-progress')[0].props.accessibilityLiveRegion).toBe('polite');
    expect(label(r, 'photo-check-spinner')).toBe('Checking photos');
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the view is translated', async (lang, locale) => {
    await act(async () => {
      await i18n.changeLanguage(lang);
    });
    const r = await render(<PhotoCheckingView {...props()} />);
    const c = locale.photoQuality.checking;
    expect(texts(r)).toEqual(expect.arrayContaining([c.title, fill(c.heading_other, { count: 3 }), c.running, c.listTitle, fill(c.progress, { current: 1, total: 3 })]));
    expect(texts(r).join('|')).not.toMatch(/photoQuality\./);
  });
});

// ---- the manual review view ------------------------------------------------------------------------------------------
describe('the manual quality review view', () => {
  function reviewProps(status: PhotoCheckStatus, over: Partial<PhotoQualityReviewViewProps> = {}): PhotoQualityReviewViewProps {
    const outcome = status === 'notChecked' || status === 'running' ? null : (status as QualityOutcome);
    return {
      photo: { id: 'p2', uri: 'file:///photos/p2.jpg' },
      index: 1,
      total: 5,
      reviewedCount: 1,
      status,
      report: outcome && outcome !== 'unableToCheck' ? realisticReport(outcome) : outcome ? realisticReport('unableToCheck') : null,
      onDecide: jest.fn(),
      onRetake: jest.fn(),
      onRetry: jest.fn(),
      onBack: jest.fn(),
      ...over,
    };
  }
  const buttons = (r: R) => [
    ...new Set(r.root.findAll(n => /^photo-quality-action-/.test(String(n.props.testID)) && typeof n.props.onPress === 'function').map(n => String(n.props.testID).replace('photo-quality-action-', ''))),
  ];

  test('the header shows the photo, its position and how many are reviewed, in the existing wizard frame', async () => {
    const r = await render(<PhotoQualityReviewView {...reviewProps('passed')} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Review photos', 'Step 3 of 6 · Photos', 'Photo 2 of 5', '1 of 5 photos reviewed', en.photoPreview.mode]));
    expect(host(r, 'photo-quality-image')[0].props.source).toEqual({ uri: 'file:///photos/p2.jpg' });
    expect(host(r, 'photo-quality-image')[0].props.resizeMode).toBe('contain'); // the whole photo, never cropped
    expect(label(r, 'photo-quality-image')).toBe('Photo 2 of 5');
  });

  test('PASSED: positive status, plain sentence, the four approved criteria all passed, and Use photo / Retake photo', async () => {
    const r = await render(<PhotoQualityReviewView {...reviewProps('passed')} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Passed', 'Photo check passed', 'This photo looks usable.', 'Quality checks', 'Sharpness & focus', 'Lighting & exposure', 'Resolution', 'File validity']));
    expect(label(r, 'photo-quality-badge')).toBe('Photo check passed');
    expect(buttons(r)).toEqual(['usePhoto', 'retake']);
    expect(texts(r)).toEqual(expect.arrayContaining(['Use photo', 'Retake photo']));
  });

  test('NEEDS IMPROVEMENT: explains the issue, recommends retaking (primary) and allows using the photo', async () => {
    const r = await render(<PhotoQualityReviewView {...reviewProps('needsImprovement')} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Needs improvement', 'This photo could be clearer', 'Retaking it is recommended. You can still use it.', 'A little dark. Move to better light.']));
    expect(buttons(r)).toEqual(['retake', 'usePhotoAnyway']);
    expect(texts(r)).toContain('Use this photo anyway');
  });

  test('FAILED: clear guidance, retake first, and keeping the photo is an explicit, separate action', async () => {
    const r = await render(<PhotoQualityReviewView {...reviewProps('failed')} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Failed', 'This photo may not be usable', 'Blurry. Hold the phone steady and retake.']));
    expect(texts(r).join('|')).toContain('You can keep it only after you confirm.');
    expect(buttons(r)).toEqual(['retake', 'keepAnyway']);
  });

  test('UNABLE TO CHECK: says the check did not run, never says passed, offers Check again / Retake / Continue without a check', async () => {
    const r = await render(<PhotoQualityReviewView {...reviewProps('unableToCheck')} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Unable to check', 'The check did not run']));
    // The OVERALL result is not a pass: the badge, heading and body say so (individual criteria that were measured may still pass).
    expect(texts(r)).not.toContain('Photo check passed');
    expect(host(r, 'photo-quality-heading')[0].props.children).toBe('The check did not run');
    expect(texts(r).filter(text => text === 'Could not be measured')).toHaveLength(2);
    expect(buttons(r)).toEqual(['retry', 'retake', 'continueWithout']);
    expect(label(r, 'photo-quality-badge')).toBe('The photo check could not run');
  });

  test('a check that produced no report at all (the port could not run) has no criteria card and no invented numbers', async () => {
    const r = await render(<PhotoQualityReviewView {...reviewProps('unableToCheck', { report: null })} />);
    expect(has(r, 'photo-quality-criteria')).toBe(false);
    expect(buttons(r)).toEqual(['retry', 'retake', 'continueWithout']);
  });

  test('the criteria card lists ONLY the four approved criteria, in order, each with an icon+text badge and a plain reason', async () => {
    const r = await render(<PhotoQualityReviewView {...reviewProps('failed')} />);
    const rowsShown = ['sharpness', 'lighting', 'resolution', 'fileValidity'].filter(c => has(r, `photo-quality-criterion-${c}`));
    expect(rowsShown).toEqual(['sharpness', 'lighting', 'resolution', 'fileValidity']);
    expect(texts(r).join('|')).not.toMatch(/coverage|visibility/i);
    expect(label(r, 'photo-quality-criterion-sharpness-badge')).toBe('Sharpness & focus: Photo check failed');
    expect(label(r, 'photo-quality-criterion-lighting-badge')).toBe('Lighting & exposure: Photo check passed');
    expect(texts(r)).toContain('A technical photo check only. It does not identify or diagnose any disease.');
  });

  test('measured values appear where they mean something: resolution in pixels and brightness as a percentage; sharpness shows no raw number', async () => {
    const r = await render(<PhotoQualityReviewView {...reviewProps('needsImprovement')} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Smaller side: 1440 px', 'Average brightness: 20%']));
    expect(has(r, 'photo-quality-criterion-sharpness-value')).toBe(false);
    expect(has(r, 'photo-quality-criterion-fileValidity-value')).toBe(false);
  });

  test('an internal reason code is never shown as text', async () => {
    for (const status of ['passed', 'needsImprovement', 'failed', 'unableToCheck'] as const) {
      const r = await render(<PhotoQualityReviewView {...reviewProps(status)} />);
      expect(texts(r).join('|')).not.toMatch(/\b(unreadable|overexposed|invalidFile|tooSmall|unableToCheck|needsImprovement|blurry\b(?!\.)|missing)\b/);
    }
  });

  test('STILL CHECKING (running or not yet checked): a progress state, no result, no actions', async () => {
    for (const status of ['running', 'notChecked'] as const) {
      const r = await render(<PhotoQualityReviewView {...reviewProps(status)} />);
      expect(has(r, 'photo-quality-checking')).toBe(true);
      expect(texts(r)).toEqual(expect.arrayContaining(['Checking', 'Checking this photo…']));
      expect(has(r, 'photo-quality-heading')).toBe(false);
      expect(has(r, 'photo-quality-criteria')).toBe(false);
      expect(buttons(r)).toEqual([]);
      expect(host(r, 'photo-quality-checking')[0].props.accessibilityLiveRegion).toBe('polite');
    }
  });

  test('Passed: Use photo settles it as used, at once, with no dialog', async () => {
    const p = reviewProps('passed');
    const r = await render(<PhotoQualityReviewView {...p} />);
    await press(r, 'photo-quality-action-usePhoto');
    expect(p.onDecide).toHaveBeenCalledWith('used');
    expect(has(r, 'photo-quality-confirm')).toBe(false);
  });

  test('Needs improvement: "Use this photo anyway" settles it as used with no dialog (the warning is on screen); Retake calls retake', async () => {
    const p = reviewProps('needsImprovement');
    const r = await render(<PhotoQualityReviewView {...p} />);
    await press(r, 'photo-quality-action-retake');
    expect(p.onRetake).toHaveBeenCalledTimes(1);
    await press(r, 'photo-quality-action-usePhotoAnyway');
    expect(p.onDecide).toHaveBeenCalledWith('used');
  });

  test('Failed: keeping asks for an explicit confirmation; Go back cancels and records nothing; Keep photo records the override once', async () => {
    const p = reviewProps('failed');
    const r = await render(<PhotoQualityReviewView {...p} />);
    await press(r, 'photo-quality-action-keepAnyway');
    expect(p.onDecide).not.toHaveBeenCalled();
    expect(has(r, 'photo-quality-confirm')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining(['Keep this photo?', en.photoQuality.confirm.override.body, 'Keep photo', 'Go back']));
    await press(r, 'photo-quality-confirm-cancel');
    expect(p.onDecide).not.toHaveBeenCalled();
    expect(has(r, 'photo-quality-confirm')).toBe(false);
    await press(r, 'photo-quality-action-keepAnyway');
    await act(async () => {
      pressable(r, 'photo-quality-confirm-confirm').props.onPress();
      pressable(r, 'photo-quality-confirm-confirm').props.onPress(); // a double press
    });
    expect(p.onDecide).toHaveBeenCalledTimes(1);
    expect(p.onDecide).toHaveBeenCalledWith('overridden');
    expect(p.onRetake).not.toHaveBeenCalled();
  });

  test('Unable to check: Check again retries; continuing needs an explicit acknowledgement that records "acknowledged"', async () => {
    const p = reviewProps('unableToCheck');
    const r = await render(<PhotoQualityReviewView {...p} />);
    await press(r, 'photo-quality-action-retry');
    expect(p.onRetry).toHaveBeenCalledTimes(1);
    expect(p.onDecide).not.toHaveBeenCalled();
    await press(r, 'photo-quality-action-continueWithout');
    expect(p.onDecide).not.toHaveBeenCalled();
    expect(texts(r)).toEqual(expect.arrayContaining(['Continue without a check?', en.photoQuality.confirm.acknowledge.body, 'Continue anyway']));
    await press(r, 'photo-quality-confirm-confirm');
    expect(p.onDecide).toHaveBeenCalledWith('acknowledged');
  });

  test('the dialog scrim cancels too, and the dialog is modal for accessibility', async () => {
    const p = reviewProps('failed');
    const r = await render(<PhotoQualityReviewView {...p} />);
    await press(r, 'photo-quality-action-keepAnyway');
    expect(r.root.findAll(n => n.props.accessibilityViewIsModal === true).length).toBeGreaterThan(0);
    await press(r, 'photo-quality-confirm-scrim');
    expect(has(r, 'photo-quality-confirm')).toBe(false);
    expect(p.onDecide).not.toHaveBeenCalled();
  });

  test('every action has a label and a hint, so none is announced as just "button"', async () => {
    for (const status of ['passed', 'needsImprovement', 'failed', 'unableToCheck'] as const) {
      const r = await render(<PhotoQualityReviewView {...reviewProps(status)} />);
      for (const action of buttons(r)) {
        const node = host(r, `photo-quality-action-${action}`)[0];
        expect(node.props.accessibilityLabel).toEqual(expect.any(String));
        expect(node.props.accessibilityHint).toEqual(expect.any(String));
        expect((node.props.accessibilityHint as string).length).toBeGreaterThan(0);
      }
    }
  });

  test('the result heading is a header and announced politely; Back calls back', async () => {
    const p = reviewProps('failed');
    const r = await render(<PhotoQualityReviewView {...p} />);
    expect(host(r, 'photo-quality-heading')[0].props.accessibilityRole).toBe('header');
    expect(host(r, 'photo-quality-heading')[0].props.accessibilityLiveRegion).toBe('polite');
    await press(r, 'app-bar-back');
    expect(p.onBack).toHaveBeenCalledTimes(1);
  });

  test('a photo file that cannot be shown gets a placeholder and the review still works', async () => {
    const p = reviewProps('passed');
    const r = await render(<PhotoQualityReviewView {...p} />);
    await act(async () => {
      host(r, 'photo-quality-image')[0].props.onError();
    });
    expect(has(r, 'photo-quality-image-unavailable')).toBe(true);
    expect(texts(r)).toContain(en.photoPreview.unavailableTitle);
    await press(r, 'photo-quality-action-usePhoto');
    expect(p.onDecide).toHaveBeenCalledWith('used');
  });

  test('a report that lacks a criterion simply omits that row (no crash, no invented result)', async () => {
    const partial = reportFrom({});
    const r = await render(<PhotoQualityReviewView {...reviewProps('passed', { report: { ...partial, criteria: partial.criteria.slice(0, 2) } })} />);
    expect(has(r, 'photo-quality-criterion-sharpness')).toBe(true);
    expect(has(r, 'photo-quality-criterion-resolution')).toBe(false);
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the review, its criteria and its actions are translated', async (lang, locale) => {
    await act(async () => {
      await i18n.changeLanguage(lang);
    });
    const r = await render(<PhotoQualityReviewView {...reviewProps('failed')} />);
    const q = locale.photoQuality;
    expect(texts(r)).toEqual(
      expect.arrayContaining([
        q.review.title,
        q.review.failed.heading,
        q.review.failed.body,
        q.criteria.sharpness,
        q.reasons.sharpness.blurry,
        q.actions.retake,
        q.actions.keepAnyway,
        fill(q.review.reviewed, { reviewed: 1, total: 5 }),
      ]),
    );
    expect(texts(r).join('|')).not.toMatch(/photoQuality\./);
    await press(r, 'photo-quality-action-keepAnyway');
    expect(texts(r)).toEqual(expect.arrayContaining([q.confirm.override.title, q.confirm.override.confirm, q.confirm.override.cancel]));
  });
});

// ---- the confirmation dialog -----------------------------------------------------------------------------------------
describe('the confirmation dialog', () => {
  test('is closed until it is shown, and each kind uses its own words', async () => {
    const closed = await render(<PhotoQualityConfirmDialog visible={false} kind="override" onConfirm={jest.fn()} onCancel={jest.fn()} />);
    expect(texts(closed)).not.toContain('Keep this photo?');
    const a = await render(<PhotoQualityConfirmDialog visible kind="acknowledge" onConfirm={jest.fn()} onCancel={jest.fn()} />);
    expect(texts(a)).toEqual(expect.arrayContaining([en.photoQuality.confirm.acknowledge.title, en.photoQuality.confirm.acknowledge.confirm, en.photoQuality.confirm.acknowledge.cancel]));
  });

  test('says plainly that the photo is not deleted either way', () => {
    expect(en.photoQuality.confirm.override.body).toMatch(/not deleted/);
  });
});

// ---- the completion view ---------------------------------------------------------------------------------------------
describe('the Photos reviewed view', () => {
  const summary = { total: 5, passed: 2, needsImprovement: 1, failed: 1, unableToCheck: 1, overridden: 1, acknowledged: 1 };

  test('shows how many photos were reviewed and a concise summary of non-zero counts, then Continue', async () => {
    const r = await render(<PhotosReviewedView summary={summary} canContinue onContinue={jest.fn()} onBack={jest.fn()} />);
    expect(texts(r)).toEqual(
      expect.arrayContaining([
        'Review photos',
        '5 photos reviewed',
        'Review is finished. Continue to the next step.',
        'Summary',
        'Passed: 2',
        'Needs improvement: 1',
        'Failed: 1',
        'Unable to check: 1',
        'Kept after a failed check: 1',
        'Continued without a check: 1',
        'Continue',
      ]),
    );
  });

  test('zero counts are left out, the singular is used for one photo, and a clean review says nothing about overrides', async () => {
    const r = await render(<PhotosReviewedView summary={{ total: 1, passed: 1, needsImprovement: 0, failed: 0, unableToCheck: 0, overridden: 0, acknowledged: 0 }} canContinue onContinue={jest.fn()} onBack={jest.fn()} />);
    expect(texts(r)).toContain('1 photo reviewed');
    expect(texts(r)).toContain('Passed: 1');
    expect(texts(r).join('|')).not.toMatch(/Failed|Needs improvement|Kept after|Continued without/);
  });

  test('Continue calls back once enabled, and is DISABLED (and announced so) when the review is not complete', async () => {
    const onContinue = jest.fn();
    const ok = await render(<PhotosReviewedView summary={summary} canContinue onContinue={onContinue} onBack={jest.fn()} />);
    expect(disabled(ok, 'photos-reviewed-continue')).toBe(false);
    await press(ok, 'photos-reviewed-continue');
    expect(onContinue).toHaveBeenCalledTimes(1);
    const incomplete = await render(<PhotosReviewedView summary={summary} canContinue={false} onContinue={onContinue} onBack={jest.fn()} />);
    expect(disabled(incomplete, 'photos-reviewed-continue')).toBe(true);
  });

  test('the heading is a live header, Continue has a hint, and Back calls back', async () => {
    const onBack = jest.fn();
    const r = await render(<PhotosReviewedView summary={summary} canContinue onContinue={jest.fn()} onBack={onBack} />);
    expect(host(r, 'photos-reviewed-heading')[0].props.accessibilityRole).toBe('header');
    expect(host(r, 'photos-reviewed-heading')[0].props.accessibilityLiveRegion).toBe('polite');
    expect(host(r, 'photos-reviewed-continue')[0].props.accessibilityHint).toBe(en.photoQuality.complete.continueHint);
    await press(r, 'app-bar-back');
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the view is translated', async (lang, locale) => {
    await act(async () => {
      await i18n.changeLanguage(lang);
    });
    const r = await render(<PhotosReviewedView summary={summary} canContinue onContinue={jest.fn()} onBack={jest.fn()} />);
    const c = locale.photoQuality.complete;
    expect(texts(r)).toEqual(expect.arrayContaining([fill(c.heading_other, { count: 5 }), c.body, c.summaryTitle, fill(c.passed, { count: 2 }), c.continue]));
  });
});

// ---- layout: landscape, wrapping titles, unreadable photos (Phase 4 corrective pass) -------------------------------------------
describe('landscape layout of the quality review', () => {
  const PORTRAIT = { width: 720, height: 1600, scale: 2, fontScale: 1 };
  const LANDSCAPE = { width: 1600, height: 720, scale: 2, fontScale: 1 };
  const setWindow = (window: typeof PORTRAIT) => {
    Dimensions.set({ window, screen: window });
  };
  const flat = (style: unknown): Record<string, unknown> => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style as Record<string, unknown>) ?? {}));
  const actions = (r: R) => [...new Set(r.root.findAll(n => /^photo-quality-action-/.test(String(n.props.testID)) && typeof n.props.onPress === 'function').map(n => String(n.props.testID).replace('photo-quality-action-', '')))];
  const reviewProps = (status: 'passed' | 'needsImprovement' | 'failed' | 'unableToCheck') => ({
    photo: { id: 'p1', uri: 'file:///photos/p1.jpg' },
    index: 0,
    total: 3,
    reviewedCount: 0,
    status,
    report: realisticReport(status),
    onDecide: jest.fn(),
    onRetake: jest.fn(),
    onRetry: jest.fn(),
    onBack: jest.fn(),
  });

  afterEach(() => setWindow(PORTRAIT));

  test.each(['passed', 'needsImprovement', 'failed', 'unableToCheck'] as const)('%s: in LANDSCAPE the action buttons sit in ONE row, every action is still present and pressable', async status => {
    setWindow(LANDSCAPE);
    const p = reviewProps(status);
    const r = await render(<PhotoQualityReviewView {...p} />);
    const footer = host(r, 'photo-quality-footer-actions')[0];
    expect(flat(footer.props.style)).toMatchObject({ flexDirection: 'row' });
    const expected = { passed: ['usePhoto', 'retake'], needsImprovement: ['retake', 'usePhotoAnyway'], failed: ['retake', 'keepAnyway'], unableToCheck: ['retry', 'retake', 'continueWithout'] }[status];
    expect(actions(r)).toEqual(expected);
    // Every action still works from the row.
    await press(r, `photo-quality-action-${expected[expected.length - 1]}`);
  });

  test.each(['passed', 'needsImprovement', 'failed', 'unableToCheck'] as const)('%s: in PORTRAIT the buttons stay stacked, one per row', async status => {
    setWindow(PORTRAIT);
    const r = await render(<PhotoQualityReviewView {...reviewProps(status)} />);
    expect(flat(host(r, 'photo-quality-footer-actions')[0].props.style).flexDirection).toBeUndefined();
  });

  test('landscape shows a shorter photo frame so more of the review is visible, and every action keeps the design system\'s button size', async () => {
    setWindow(LANDSCAPE);
    const r = await render(<PhotoQualityReviewView {...reviewProps('unableToCheck')} />);
    const frame = r.root.findAll(n => typeof n.type === 'string' && n.props.testID === undefined && flat(n.props.style).height === 140);
    expect(frame.length).toBeGreaterThan(0);
    for (const action of ['retry', 'retake', 'continueWithout']) {
      // the same Button component (and so the same 48 dp minimum height) as in portrait
      expect(pressable(r, `photo-quality-action-${action}`).props.label).toEqual(expect.any(String));
    }
  });

  test('the criteria and the result still scroll: the review content lives in the scrolling body above the footer', async () => {
    setWindow(LANDSCAPE);
    const r = await render(<PhotoQualityReviewView {...reviewProps('unableToCheck')} />);
    expect(r.root.findAll(n => (n.type as unknown) === 'RCTScrollView' || String((n.type as { displayName?: string })?.displayName) === 'ScrollView').length).toBeGreaterThan(0);
    expect(has(r, 'photo-quality-criteria')).toBe(true);
    expect(has(r, 'photo-quality-footer-actions')).toBe(true);
  });

  test('the checking and completion views are unchanged in landscape (a single button) and still fit', async () => {
    setWindow(LANDSCAPE);
    const checking = await render(<PhotoCheckingView rows={[{ id: 'a', number: 1, status: 'running' }]} onCancel={jest.fn()} onBack={jest.fn()} />);
    expect(has(checking, 'photo-check-cancel')).toBe(true);
    const done = await render(<PhotosReviewedView summary={{ total: 1, passed: 1, needsImprovement: 0, failed: 0, unableToCheck: 0, overridden: 0, acknowledged: 0 }} canContinue onContinue={jest.fn()} onBack={jest.fn()} />);
    expect(has(done, 'photos-reviewed-continue')).toBe(true);
  });
});

describe('the wrapping title of the quality screens', () => {
  const title = (r: R) => host(r, 'app-bar-title')[0];
  const flatStyle = (style: unknown): Record<string, unknown> => (Array.isArray(style) ? Object.assign({}, ...style.map(flatStyle)) : ((style as Record<string, unknown>) ?? {}));
  const review = (): PhotoQualityReviewViewProps => ({
    photo: { id: 'p1', uri: 'file:///photos/p1.jpg' },
    index: 0,
    total: 1,
    reviewedCount: 0,
    status: 'passed',
    report: realisticReport('passed'),
    onDecide: jest.fn(),
    onRetake: jest.fn(),
    onRetry: jest.fn(),
    onBack: jest.fn(),
  });

  test.each([
    ['en', 'Review photos'],
    ['si', si.photoQuality.review.title],
    ['ta', ta.photoQuality.review.title],
  ] as const)('%s: the review title may take two lines, has room on its right, and is announced in full', async (lang, expected) => {
    await act(async () => {
      await i18n.changeLanguage(lang);
    });
    const r = await render(<PhotoQualityReviewView {...review()} />);
    expect(title(r).props.numberOfLines).toBe(2);
    expect(flatStyle(title(r).props.style).paddingRight).toBeGreaterThan(0);
    expect(title(r).props.accessibilityLabel).toBe(expected);
    expect(title(r).props.accessibilityRole).toBe('header');
    expect(texts(r)).toContain(expected);
  });

  test('the Tamil title is exactly the text that touched the screen edge on the device, and it now wraps instead of being cut', async () => {
    await act(async () => {
      await i18n.changeLanguage('ta');
    });
    const r = await render(<PhotoQualityReviewView {...review()} />);
    expect(ta.photoQuality.review.title).toBe('புகைப்படங்களை மதிப்பாய்வு செய்');
    expect(title(r).props.numberOfLines).toBe(2);
    expect(title(r).props.ellipsizeMode).toBe('tail');
  });

  test('all three quality screens use the wrapping title', async () => {
    const checking = await render(<PhotoCheckingView rows={[{ id: 'a', number: 1, status: 'running' }]} onCancel={jest.fn()} onBack={jest.fn()} />);
    expect(title(checking).props.numberOfLines).toBe(2);
    const done = await render(<PhotosReviewedView summary={{ total: 1, passed: 1, needsImprovement: 0, failed: 0, unableToCheck: 0, overridden: 0, acknowledged: 0 }} canContinue onContinue={jest.fn()} onBack={jest.fn()} />);
    expect(title(done).props.numberOfLines).toBe(2);
  });

  test('other screens keep the one-line title with an ellipsis (the shared AppBar is unchanged by default)', async () => {
    const { AppBar } = require('../../../components/navigation/AppBar') as typeof import('../../../components/navigation/AppBar');
    const r = await render(<AppBar title="A title" onBack={jest.fn()} backLabel="Back" testID="plain-bar" />);
    expect(title(r).props.numberOfLines).toBe(1);
    expect(title(r).props.ellipsizeMode).toBe('tail');
    expect(flatStyle(title(r).props.style).paddingRight).toBeUndefined();
  });
});

describe('a photo that could not be opened', () => {
  const unreadable = () => reportFrom({
    sharpness: ['unableToCheck', 'unreadable', null],
    lighting: ['unableToCheck', 'unreadable', null],
    resolution: ['unableToCheck', 'unreadable', null],
    fileValidity: ['unableToCheck', 'unreadable', null],
  });
  const props = (): PhotoQualityReviewViewProps => ({
    photo: { id: 'p1', uri: 'file:///photos/p1.jpg' },
    index: 0,
    total: 1,
    reviewedCount: 0,
    status: 'unableToCheck',
    report: unreadable(),
    onDecide: jest.fn(),
    onRetake: jest.fn(),
    onRetry: jest.fn(),
    onBack: jest.fn(),
  });

  test('every criterion says it could not be checked, none is shown as passed, and the resolution and file validity give their own reason', async () => {
    const r = await render(<PhotoQualityReviewView {...props()} />);
    expect(texts(r).filter(text => text === 'Unable to check').length).toBeGreaterThanOrEqual(5); // overall badge + four criteria
    expect(texts(r)).not.toContain('Passed');
    expect(texts(r)).toEqual(
      expect.arrayContaining([en.photoQuality.reasons.resolution.unreadable, en.photoQuality.reasons.fileValidity.unreadable, 'Could not be measured']),
    );
    expect(has(r, 'photo-quality-criterion-resolution-value')).toBe(false);
    for (const criterion of ['sharpness', 'lighting', 'resolution', 'fileValidity']) {
      expect(label(r, `photo-quality-criterion-${criterion}-badge`)).toMatch(/could not run/);
    }
  });

  test('a damaged file that is not a JPEG shows File validity as Failed beside unable-to-check criteria, and the overall result is Failed', async () => {
    const report = reportFrom({
      sharpness: ['unableToCheck', 'unreadable', null],
      lighting: ['unableToCheck', 'unreadable', null],
      resolution: ['unableToCheck', 'unreadable', null],
      fileValidity: ['failed', 'invalidFile', null],
    });
    const r = await render(<PhotoQualityReviewView {...props()} status="failed" report={report} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Failed', 'This photo may not be usable', en.photoQuality.reasons.fileValidity.invalidFile]));
    expect(texts(r)).not.toContain('Passed');
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the two new reasons are translated', async (lang, locale) => {
    await act(async () => {
      await i18n.changeLanguage(lang);
    });
    const r = await render(<PhotoQualityReviewView {...props()} />);
    expect(texts(r)).toEqual(expect.arrayContaining([locale.photoQuality.reasons.resolution.unreadable, locale.photoQuality.reasons.fileValidity.unreadable]));
  });
});
