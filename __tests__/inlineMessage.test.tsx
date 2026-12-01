/**
 * @format
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import {
  INLINE_MESSAGE_ICON,
  InlineMessage,
  spokenMessage,
} from '../src/components/feedback/InlineMessage';
import type { InlineMessageProps } from '../src/components/feedback/InlineMessage';
import { useAppStore } from '../src/store';
import { colors, textStyle } from '../src/theme';
import { byTestId, createTestRenderer, hostElements } from '../test-utils/render';

const t = createTestRenderer();
afterEach(async () => {
  await t.unmountAll();
  await ReactTestRenderer.act(() => {
    useAppStore.getState().setLanguage('en');
  });
});

const flat = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const lower = (v: unknown) => String(v).toLowerCase();

function Message(props: Partial<InlineMessageProps>) {
  return <InlineMessage tone="info" title="Title" body="Supporting text" testID="m" {...props} />;
}

const panel = (r: ReactTestRenderer.ReactTestRenderer) => byTestId(r, 'm');
const text = (r: ReactTestRenderer.ReactTestRenderer, content: string) =>
  hostElements(r, 'Text').find((n) => n.children.join('') === content)!;

/** Colours written out from the theme tokens, independent of the component. */
const TONES = {
  info: { surface: colors.status.infoSurface, border: colors.status.info, title: colors.status.info },
  // The border is the lighter amber; the title and icon stay on status.warning.
  warning: { surface: colors.status.warningSurface, border: colors.status.warningGraphic, title: colors.status.warning },
  error: { surface: colors.status.errorSurface, border: colors.status.error, title: colors.status.error },
  success: { surface: colors.status.successSurface, border: colors.status.success, title: colors.status.success },
} as const;

describe('InlineMessage: anatomy', () => {
  test('is a 12 dp radius panel with a 1 dp border, 16 / 12 dp padding and a 12 dp gap', async () => {
    const r = await t.render(<Message />);
    const style = flat(panel(r));
    expect(style.flexDirection).toBe('row');
    expect(style.borderRadius).toBe(12);
    expect(style.borderWidth).toBe(1);
    expect(style.paddingHorizontal).toBe(16);
    expect(style.paddingVertical).toBe(12);
    expect(style.gap).toBe(12);
    expect(style.alignItems).toBe('flex-start');
  });

  test('has a 24 dp icon and a 2 dp gap between the title and the supporting text', async () => {
    const r = await t.render(<Message />);
    const svgs = r.root.findAllByType(Svg);
    expect(svgs).toHaveLength(1);
    expect(svgs[0].props.width).toBe(24);

    const column = r.root.findAll((n) => typeof n.type === 'string' && flat(n).gap === 2 && flat(n).flex === 1);
    expect(column).toHaveLength(1);
  });

  test('the title is Label/Field and the supporting text is Body/Small', async () => {
    const r = await t.render(<Message title="Title" body="Supporting text" />);
    const title = flat(text(r, 'Title'));
    const titleStyle = textStyle('labelField', 'en');
    expect(title.fontFamily).toBe(titleStyle.fontFamily);
    expect(title.fontSize).toBe(14);
    expect(title.lineHeight).toBe(20);
    expect(title.letterSpacing).toBe(0.1);

    const body = flat(text(r, 'Supporting text'));
    expect(body.fontFamily).toBe(textStyle('bodySmall', 'en').fontFamily);
    expect(body.fontSize).toBe(14);
    expect(body.lineHeight).toBe(20);
  });

  test('the supporting text is optional', async () => {
    const r = await t.render(<Message body={undefined} />);
    expect(hostElements(r, 'Text').map((n) => n.children.join(''))).toEqual(['Title']);
  });
});

describe('InlineMessage: tones', () => {
  for (const [tone, expected] of Object.entries(TONES)) {
    test(`${tone}: surface, border, title and icon colours; supporting text stays primary`, async () => {
      const r = await t.render(<Message tone={tone as InlineMessageProps['tone']} />);
      const style = flat(panel(r));
      expect(lower(style.backgroundColor)).toBe(lower(expected.surface));
      expect(lower(style.borderColor)).toBe(lower(expected.border));
      expect(lower(flat(text(r, 'Title')).color)).toBe(lower(expected.title));
      expect(lower(r.root.findAllByType(Svg)[0].props.stroke)).toBe(lower(expected.title));
      expect(lower(flat(text(r, 'Supporting text')).color)).toBe(lower(colors.text.primary));
    });
  }

  test('offline: dark inverse panel with inverse title, text and icon', async () => {
    const r = await t.render(<Message tone="offline" />);
    const style = flat(panel(r));
    expect(lower(style.backgroundColor)).toBe(lower(colors.background.inverse));
    expect(lower(style.borderColor)).toBe(lower(colors.background.inverse));
    expect(lower(flat(text(r, 'Title')).color)).toBe(lower(colors.text.inverse));
    expect(lower(flat(text(r, 'Supporting text')).color)).toBe(lower(colors.text.inverse));
    expect(lower(r.root.findAllByType(Svg)[0].props.stroke)).toBe(lower(colors.text.inverse));
  });

  test('each tone has its own icon, as in the Figma Banner variants', () => {
    expect(INLINE_MESSAGE_ICON).toEqual({
      info: 'info',
      warning: 'alert-triangle',
      error: 'alert-circle',
      success: 'check-circle',
      offline: 'wifi-off',
    });
  });
});

describe('InlineMessage: wrapping and language', () => {
  test('long text wraps and the panel grows: no line limit and no fixed height', async () => {
    const long = 'A long sentence that wraps onto several lines so nothing is cut off at all';
    const r = await t.render(<Message title={long} body={long} />);
    for (const node of hostElements(r, 'Text')) {
      expect(node.props.numberOfLines).toBeUndefined();
      expect(node.props.allowFontScaling).not.toBe(false);
    }
    const style = flat(panel(r));
    expect(style.height).toBeUndefined();
    expect(style.minHeight).toBeUndefined();
    expect(style.maxHeight).toBeUndefined();
  });

  test('the text column can shrink, so it wraps beside the icon', async () => {
    const r = await t.render(<Message />);
    const column = r.root.findAll((n) => typeof n.type === 'string' && flat(n).gap === 2)[0];
    expect(flat(column).flex).toBe(1);
  });

  test('Sinhala and Tamil text use their own fonts', async () => {
    const si = await t.render(<Message title="සිංහල නියැදි පෙළ" body="සිංහල නියැදි පෙළ" />);
    expect(flat(text(si, 'සිංහල නියැදි පෙළ')).fontFamily).toBe(textStyle('labelField', 'si').fontFamily);
    const ta = await t.render(<Message title="தமிழ் மாதிரி உரை" body="தமிழ் மாதிரி உரை" />);
    expect(flat(text(ta, 'தமிழ் மாதிரி உரை')).fontFamily).toBe(textStyle('labelField', 'ta').fontFamily);
  });
});

describe('InlineMessage: accessibility', () => {
  test('error and warning are announced as alerts; the other tones are plain text', async () => {
    for (const tone of ['error', 'warning'] as const) {
      const r = await t.render(<Message tone={tone} />);
      expect(panel(r).props.accessibilityRole).toBe('alert');
    }
    for (const tone of ['info', 'success', 'offline'] as const) {
      const r = await t.render(<Message tone={tone} />);
      expect(panel(r).props.accessibilityRole).toBe('text');
    }
  });

  test('is one accessible element that speaks the title and the supporting text', async () => {
    const r = await t.render(<Message title="Title" body="Supporting text" />);
    const props = panel(r).props;
    expect(props.accessible).toBe(true);
    expect(props.accessibilityLabel).toBe('Title. Supporting text');
  });

  test('speaks only the title when there is no supporting text', async () => {
    const r = await t.render(<Message title="Title" body={undefined} />);
    expect(panel(r).props.accessibilityLabel).toBe('Title');
  });

  test('does not double the punctuation when the title already ends a sentence', () => {
    expect(spokenMessage('Title.', 'Body')).toBe('Title. Body');
    expect(spokenMessage('Why?', 'Body')).toBe('Why? Body');
    expect(spokenMessage('Title', 'Body')).toBe('Title. Body');
    expect(spokenMessage('Title')).toBe('Title');
  });

  test('the icon is decorative and hidden from screen readers', async () => {
    const r = await t.render(<Message />);
    const svg = r.root.findAllByType(Svg)[0];
    expect(svg.props.accessible).toBe(false);
    expect(svg.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  test('the message is not interactive: no action, dismiss or press handler', async () => {
    const r = await t.render(<Message />);
    const props = panel(r).props;
    expect(props.onPress).toBeUndefined();
    expect(props.onStartShouldSetResponder).toBeUndefined();
  });
});

describe('InlineMessage type contracts', () => {
  test('a title and a valid tone are required, and there is no action or dismiss prop', () => {
    const cases = [
      // @ts-expect-error title is required
      <InlineMessage tone="info" />,
      // @ts-expect-error unknown tone
      <InlineMessage tone="neutral" title="x" />,
      // @ts-expect-error the message takes no press handler
      <InlineMessage tone="info" title="x" onPress={() => undefined} />,
      // @ts-expect-error the message takes no dismiss handler
      <InlineMessage tone="info" title="x" onDismiss={() => undefined} />,
      <InlineMessage tone="offline" title="x" />,
      <InlineMessage tone="success" title="x" body="y" testID="z" />,
    ];
    expect(cases).toHaveLength(6);
  });
});
