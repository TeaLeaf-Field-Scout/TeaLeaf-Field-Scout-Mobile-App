/**
 * @format
 *
 * Shared disclosure components (UI declutter, batch 1): InfoSheet, CollapsibleDetails and StatusWord. They are generic: no map,
 * location or feature code, and every string is supplied by the caller. Strings here are synthetic.
 */

import React from 'react';
import { AccessibilityInfo, Modal, StyleSheet, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { CollapsibleDetails } from '../src/components/disclosure/CollapsibleDetails';
import { InfoSheet } from '../src/components/disclosure/InfoSheet';
import { StatusWord, statusWordFor } from '../src/components/common/StatusWord';
import { useAppStore } from '../src/store';
import { touchTargetMin } from '../src/theme';
import { createTestRenderer, hostElements } from '../test-utils/render';

// The first render in a cold worker loads the icon and modal modules; give it room.
jest.setTimeout(60000);

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;
let announce: jest.SpyInstance;

beforeEach(() => {
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  announce.mockClear();
});
afterEach(async () => {
  jest.restoreAllMocks();
  await t.unmountAll();
  await ReactTestRenderer.act(() => {
    useAppStore.getState().setLanguage('en');
  });
});

const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const byId = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0];
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
};
const sheetVisible = (r: Renderer) => r.root.findByType(Modal).props.visible as boolean;

function Sheet(props: Partial<React.ComponentProps<typeof InfoSheet>>) {
  return (
    <InfoSheet
      title="About this"
      triggerLabel="More information"
      closeLabel="Close"
      openAnnouncement="Information opened"
      closeAnnouncement="Information closed"
      {...props}
    >
      <Text>Sample body</Text>
    </InfoSheet>
  );
}

describe('InfoSheet', () => {
  test('the ⓘ is a 48 dp button named for screen readers, and the sheet starts closed', async () => {
    const r = await t.render(<Sheet />);
    const trigger = byId(r, 'info-sheet-trigger');
    expect(trigger.props.accessibilityRole).toBe('button');
    expect(trigger.props.accessibilityLabel).toBe('More information');
    expect(trigger.props.accessibilityState).toEqual({ expanded: false });
    expect(flat(trigger).width).toBeGreaterThanOrEqual(touchTargetMin);
    expect(flat(trigger).height).toBeGreaterThanOrEqual(touchTargetMin);
    expect(touchTargetMin).toBeGreaterThanOrEqual(48);
    expect(sheetVisible(r)).toBe(false);
  });

  test('pressing the ⓘ opens the sheet, announces it and shows the title, body and Close', async () => {
    const r = await t.render(<Sheet />);
    await press(r, 'info-sheet-trigger');
    expect(sheetVisible(r)).toBe(true);
    expect(announce).toHaveBeenCalledWith('Information opened');
    expect(byId(r, 'info-sheet-title').props.accessibilityRole).toBe('header');
    expect(hostElements(r, 'Text').some(n => n.children.join('') === 'Sample body')).toBe(true);
    expect(byId(r, 'info-sheet-trigger').props.accessibilityState).toEqual({ expanded: true });
  });

  test.each(['info-sheet-close', 'info-sheet-scrim'])('%s closes the sheet and announces it', async id => {
    const r = await t.render(<Sheet />);
    await press(r, 'info-sheet-trigger');
    await press(r, id);
    expect(sheetVisible(r)).toBe(false);
    expect(announce).toHaveBeenLastCalledWith('Information closed');
  });

  test('the Android back button closes it (onRequestClose)', async () => {
    const r = await t.render(<Sheet />);
    await press(r, 'info-sheet-trigger');
    await ReactTestRenderer.act(async () => {
      r.root.findByType(Modal).props.onRequestClose();
    });
    expect(sheetVisible(r)).toBe(false);
  });

  test('the body scrolls inside the sheet and the sheet is capped below the full window height', async () => {
    const r = await t.render(<Sheet />);
    await press(r, 'info-sheet-trigger');
    const body = byId(r, 'info-sheet-body');
    expect(body.props.style).toBeDefined();
    expect(flat(body).flexShrink).toBe(1);
    const sheet = r.root.findAll(n => n.props.accessibilityViewIsModal === true)[0];
    expect(sheet).toBeDefined();
    const cap = flat(sheet).maxHeight as number;
    expect(cap).toBeGreaterThan(0);
    // The cap leaves room for the dimmed area, so the sheet never fills the whole window.
    expect(cap).toBeLessThan(Math.round(require('react-native').Dimensions.get('window').height));
  });

  test('it can be controlled by the parent, and a controlled parent hears every change', async () => {
    const changes: boolean[] = [];
    const r = await t.render(<Sheet visible={false} onVisibleChange={v => changes.push(v)} />);
    await press(r, 'info-sheet-trigger');
    expect(changes).toEqual([true]);
    expect(sheetVisible(r)).toBe(false); // the parent decides
  });

  test('without announcements nothing is announced', async () => {
    const r = await t.render(<Sheet openAnnouncement={undefined} closeAnnouncement={undefined} />);
    await press(r, 'info-sheet-trigger');
    expect(announce).not.toHaveBeenCalled();
  });
});

function Details(props: Partial<React.ComponentProps<typeof CollapsibleDetails>>) {
  return (
    <CollapsibleDetails label="Details" expandedAnnouncement="Details expanded" collapsedAnnouncement="Details collapsed" {...props}>
      <Text>Inner field</Text>
    </CollapsibleDetails>
  );
}
const innerShown = (r: Renderer) => hostElements(r, 'Text').some(n => n.children.join('') === 'Inner field');

describe('CollapsibleDetails', () => {
  test('starts collapsed: the header says so and the content is not shown', async () => {
    const r = await t.render(<Details />);
    const header = byId(r, 'collapsible-details-header');
    expect(header.props.accessibilityRole).toBe('button');
    expect(header.props.accessibilityState).toEqual({ expanded: false });
    expect(innerShown(r)).toBe(false);
  });

  test('the header is a large touch target', async () => {
    const r = await t.render(<Details />);
    expect(flat(byId(r, 'collapsible-details-header')).minHeight).toBeGreaterThanOrEqual(48);
  });

  test('pressing the header expands it and announces; pressing again collapses it and announces', async () => {
    const r = await t.render(<Details />);
    await press(r, 'collapsible-details-header');
    expect(innerShown(r)).toBe(true);
    expect(byId(r, 'collapsible-details-header').props.accessibilityState).toEqual({ expanded: true });
    expect(announce).toHaveBeenLastCalledWith('Details expanded');
    await press(r, 'collapsible-details-header');
    expect(innerShown(r)).toBe(false);
    expect(announce).toHaveBeenLastCalledWith('Details collapsed');
  });

  test('errorOpen opens it when it turns true, so a field error is never hidden', async () => {
    const r = await t.render(<Details errorOpen={false} />);
    expect(innerShown(r)).toBe(false);
    await ReactTestRenderer.act(async () => {
      r.update(<Details errorOpen />);
    });
    expect(innerShown(r)).toBe(true);
    expect(byId(r, 'collapsible-details-header').props.accessibilityState).toEqual({ expanded: true });
  });

  test('errorOpen already true at the start opens it at once', async () => {
    const r = await t.render(<Details errorOpen />);
    expect(innerShown(r)).toBe(true);
  });

  test('the worker can close it after an error; a NEW error opens it again', async () => {
    const r = await t.render(<Details errorOpen />);
    await press(r, 'collapsible-details-header');
    expect(innerShown(r)).toBe(false);
    await ReactTestRenderer.act(async () => {
      r.update(<Details errorOpen={false} />);
    });
    expect(innerShown(r)).toBe(false);
    await ReactTestRenderer.act(async () => {
      r.update(<Details errorOpen />);
    });
    expect(innerShown(r)).toBe(true);
  });

  test('onToggle reports each change', async () => {
    const seen: boolean[] = [];
    const r = await t.render(<Details onToggle={v => seen.push(v)} />);
    await press(r, 'collapsible-details-header');
    await press(r, 'collapsible-details-header');
    expect(seen).toEqual([true, false]);
  });

  test.each(['en', 'si', 'ta'] as const)('%s: the label wraps beside the chevron and is never cut (no numberOfLines, flexible width)', async language => {
    await ReactTestRenderer.act(() => {
      useAppStore.getState().setLanguage(language);
    });
    const long = 'A long label that must wrap onto several lines at the largest font size instead of being cut off';
    const r = await t.render(<Details label={long} />);
    const label = hostElements(r, 'Text').find(n => n.children.join('') === long)!;
    expect(label.props.numberOfLines).toBeUndefined();
    expect(flat(label).flex).toBe(1);
    expect(flat(label).minWidth).toBe(0);
    if (language !== 'en') {
      // Sinhala and Tamil: no letter spacing and no case transform.
      expect(flat(label).letterSpacing ?? 0).toBe(0);
      expect(flat(label).textTransform ?? 'none').toBe('none');
    }
  });
});

const WORDS = [
  { max: 10, word: 'Excellent' },
  { max: 20, word: 'Good' },
  { max: 50, word: 'Fair' },
  { max: 100, word: 'Poor' },
] as const;

describe('statusWordFor and StatusWord', () => {
  test.each([
    [0.5, 'Excellent', 0],
    [10, 'Excellent', 0],
    [10.0001, 'Good', 1],
    [20, 'Good', 1],
    [20.5, 'Fair', 2],
    [50, 'Fair', 2],
    [75, 'Poor', 3],
    [100, 'Poor', 3],
  ])('%p maps to %s (band %p); the upper bound is inclusive', (value, word, band) => {
    const result = statusWordFor(value, WORDS, 'Not available', 'Very poor');
    expect(result.word).toBe(word);
    expect(result.band).toBe(band);
    expect(result.value).toBe(value); // the raw number is kept for the details
  });

  test('above the last band gives the overflow word; without one, the last word', () => {
    expect(statusWordFor(250, WORDS, 'Not available', 'Very poor').word).toBe('Very poor');
    expect(statusWordFor(250, WORDS, 'Not available').word).toBe('Poor');
  });

  test.each([undefined, null, 0, -3, Number.NaN, Infinity, '5', {}])('%p is unknown, never a band', value => {
    const result = statusWordFor(value, WORDS, 'Not available', 'Very poor');
    expect(result.word).toBe('Not available');
    expect(result.band).toBe(-1);
    expect(result.value).toBeUndefined();
  });

  test('the caller owns the words and thresholds: any other scale works', () => {
    const result = statusWordFor(3, [{ max: 5, word: 'Low' }, { max: 9, word: 'High' }], '-');
    expect(result.word).toBe('Low');
  });

  test('the component renders only the word, and reads the number aloud when a detail label is given', async () => {
    const r = await t.render(<StatusWord value={7.3} thresholds={WORDS} unknownWord="Not available" detailLabel="plus or minus 7 metres" testID="w" />);
    const node = hostElements(r, 'Text').find(n => n.props.testID === 'w')!;
    expect(node.children.join('')).toBe('Excellent');
    expect(node.props.accessibilityLabel).toBe('Excellent. plus or minus 7 metres');
    expect(hostElements(r, 'Text').some(n => n.children.join('').includes('7.3'))).toBe(false);
  });

  test('an unknown value shows the unknown word', async () => {
    const r = await t.render(<StatusWord value={undefined} thresholds={WORDS} unknownWord="Not available" testID="w" />);
    expect(hostElements(r, 'Text').find(n => n.props.testID === 'w')!.children.join('')).toBe('Not available');
  });
});
