/**
 * @format
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import * as resultStateModule from '../src/components/feedback/ResultState';
import {
  RESULT_ICON_CIRCLE,
  RESULT_ICON_SIZE,
  ResultState,
} from '../src/components/feedback/ResultState';
import type { ResultStateProps } from '../src/components/feedback/ResultState';
import { useAppStore } from '../src/store';
import { colors, textStyle } from '../src/theme';
import { byTestId, createTestRenderer, hostElements } from '../test-utils/render';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare const __dirname: string;
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string };
const fs = require('fs');
const path = require('path');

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

function Result(props: Partial<ResultStateProps>) {
  return (
    <ResultState
      tone="error"
      icon="alert-circle"
      title="Title"
      body="Supporting text"
      testID="r"
      {...props}
    />
  );
}

const container = (r: ReactTestRenderer.ReactTestRenderer) => byTestId(r, 'r');
const text = (r: ReactTestRenderer.ReactTestRenderer, content: string) =>
  hostElements(r, 'Text').find((n) => n.children.join('') === content)!;
const circles = (r: ReactTestRenderer.ReactTestRenderer) =>
  r.root.findAll(
    (n) => typeof n.type === 'string' && flat(n).width === 72 && flat(n).height === 72,
  );

/**
 * The surface of the circle and the stroke of the icon per tone, written out
 * from the theme tokens. They were read from the Figma Result blocks: the icon
 * is drawn in the tone's text colour on the tone's surface.
 */
const TONES = {
  success: { surface: colors.status.successSurface, icon: colors.status.success },
  warning: { surface: colors.status.warningSurface, icon: colors.status.warning },
  error: { surface: colors.status.errorSurface, icon: colors.status.error },
} as const;

describe('ResultState: anatomy', () => {
  test('is centred, fills the width, with a 12 dp gap and 16 dp top padding', async () => {
    const r = await t.render(<Result />);
    const style = flat(container(r));
    expect(style.alignItems).toBe('center');
    expect(style.alignSelf).toBe('stretch');
    expect(style.gap).toBe(12);
    expect(style.paddingTop).toBe(16);
  });

  test('has a 72 dp icon circle that is round, with a 36 dp icon inside it', async () => {
    const r = await t.render(<Result />);
    expect(RESULT_ICON_CIRCLE).toBe(72);
    expect(RESULT_ICON_SIZE).toBe(36);

    const found = circles(r);
    expect(found).toHaveLength(1);
    const circle = flat(found[0]);
    // A radius of at least half the side is a circle (React Native clamps it).
    expect(circle.borderRadius as number).toBeGreaterThanOrEqual(36);
    expect(circle.alignItems).toBe('center');
    expect(circle.justifyContent).toBe('center');

    const svgs = r.root.findAllByType(Svg);
    expect(svgs).toHaveLength(1);
    expect(svgs[0].props.width).toBe(36);
    expect(svgs[0].props.height).toBe(36);
  });

  test('the title is Type/Heading/Page (Poppins SemiBold 24/32) in text.primary, centred', async () => {
    const r = await t.render(<Result title="Title" />);
    const style = flat(text(r, 'Title'));
    const expected = textStyle('headingPage', 'en');
    expect(style.fontFamily).toBe(expected.fontFamily);
    expect(style.fontSize).toBe(24);
    expect(style.lineHeight).toBe(32);
    expect(style.letterSpacing).toBe(0);
    expect(lower(style.color)).toBe(lower(colors.text.primary));
    expect(style.textAlign).toBe('center');
    expect(style.alignSelf).toBe('stretch');
  });

  test('the supporting text is Type/Body/Default (Inter 16/24) in text.secondary, centred', async () => {
    const r = await t.render(<Result body="Supporting text" />);
    const style = flat(text(r, 'Supporting text'));
    const expected = textStyle('bodyDefault', 'en');
    expect(style.fontFamily).toBe(expected.fontFamily);
    expect(style.fontSize).toBe(16);
    expect(style.lineHeight).toBe(24);
    expect(lower(style.color)).toBe(lower(colors.text.secondary));
    expect(style.textAlign).toBe('center');
    expect(style.alignSelf).toBe('stretch');
  });

  test('is laid out as circle, then title, then supporting text', async () => {
    const r = await t.render(<Result />);
    const json = r.toJSON() as { children: { type: string }[] };
    expect(json.children.map((child) => child.type)).toEqual(['View', 'Text', 'Text']);
    expect(hostElements(r, 'Text').map((n) => n.children.join(''))).toEqual(['Title', 'Supporting text']);
  });

  test('the supporting text is optional', async () => {
    const r = await t.render(<Result body={undefined} />);
    const json = r.toJSON() as { children: { type: string }[] };
    expect(json.children.map((child) => child.type)).toEqual(['View', 'Text']);
    expect(hostElements(r, 'Text').map((n) => n.children.join(''))).toEqual(['Title']);
  });
});

describe('ResultState: tones', () => {
  for (const [tone, expected] of Object.entries(TONES)) {
    test(`${tone}: circle surface and icon colour; the title stays primary`, async () => {
      const r = await t.render(<Result tone={tone as ResultStateProps['tone']} />);
      expect(lower(flat(circles(r)[0]).backgroundColor)).toBe(lower(expected.surface));
      expect(lower(r.root.findAllByType(Svg)[0].props.stroke)).toBe(lower(expected.icon));
      expect(lower(flat(text(r, 'Title')).color)).toBe(lower(colors.text.primary));
      expect(lower(flat(text(r, 'Supporting text')).color)).toBe(lower(colors.text.secondary));
    });
  }

  test('the success surface is the green surface Figma uses for the Result block', () => {
    expect(lower(colors.status.successSurface)).toBe(lower(colors.background.surface));
  });

  test('any icon from the registry can be used with any tone (the glyph is the caller\'s)', async () => {
    const r = await t.render(<Result tone="success" icon="save" />);
    expect(r.root.findAllByType(Svg)).toHaveLength(1);
  });
});

describe('ResultState: wrapping and language', () => {
  test('long text wraps: no line limit and no fixed height', async () => {
    const long = 'A long sentence that wraps onto several lines so nothing is cut off at all';
    const r = await t.render(<Result title={long} body={long} />);
    for (const node of hostElements(r, 'Text')) {
      expect(node.props.numberOfLines).toBeUndefined();
      expect(node.props.ellipsizeMode).toBeUndefined();
      expect(node.props.allowFontScaling).not.toBe(false);
    }
    const style = flat(container(r));
    expect(style.height).toBeUndefined();
    expect(style.minHeight).toBeUndefined();
    expect(style.maxHeight).toBeUndefined();
  });

  test('Sinhala text uses Noto Sans Sinhala for the title and the supporting text', async () => {
    const r = await t.render(<Result title="සිංහල නියැදි පෙළ" body="සිංහල නියැදි පෙළ සහ තවත්" />);
    expect(flat(text(r, 'සිංහල නියැදි පෙළ')).fontFamily).toBe(textStyle('headingPage', 'si').fontFamily);
    expect(flat(text(r, 'සිංහල නියැදි පෙළ සහ තවත්')).fontFamily).toBe(textStyle('bodyDefault', 'si').fontFamily);
  });

  test('Tamil text uses Noto Sans Tamil for the title and the supporting text', async () => {
    const r = await t.render(<Result title="தமிழ் மாதிரி உரை" body="தமிழ் மாதிரி உரை மற்றும்" />);
    expect(flat(text(r, 'தமிழ் மாதிரி உரை')).fontFamily).toBe(textStyle('headingPage', 'ta').fontFamily);
    expect(flat(text(r, 'தமிழ் மாதிரி உரை மற்றும்')).fontFamily).toBe(textStyle('bodyDefault', 'ta').fontFamily);
  });
});

describe('ResultState: accessibility', () => {
  test('the title has the header role, and the supporting text has none', async () => {
    const r = await t.render(<Result />);
    expect(text(r, 'Title').props.accessibilityRole).toBe('header');
    expect(text(r, 'Supporting text').props.accessibilityRole).toBeUndefined();
  });

  test('the icon is decorative and hidden from screen readers', async () => {
    const r = await t.render(<Result />);
    const svg = r.root.findAllByType(Svg)[0];
    expect(svg.props.accessible).toBe(false);
    expect(svg.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  test('the container is a polite live region around the title and the supporting text', async () => {
    const r = await t.render(<Result />);
    expect(container(r).props.accessibilityLiveRegion).toBe('polite');

    const regions = r.root.findAll(
      (n) => typeof n.type === 'string' && n.props.accessibilityLiveRegion === 'polite',
    );
    expect(regions).toHaveLength(1);
    expect(regions[0].findAll((n) => n === text(r, 'Title'))).toHaveLength(1);
    expect(regions[0].findAll((n) => n === text(r, 'Supporting text'))).toHaveLength(1);
  });

  test('the container does not group its children, so the header role is reachable', async () => {
    const r = await t.render(<Result />);
    const props = container(r).props;
    expect(props.accessible).toBeUndefined();
    expect(props.accessibilityRole).toBeUndefined();
    expect(props.accessibilityLabel).toBeUndefined();
  });

  test('the result is not interactive: no action, press or dismiss handler', async () => {
    const r = await t.render(<Result />);
    const props = container(r).props;
    expect(props.onPress).toBeUndefined();
    expect(props.onStartShouldSetResponder).toBeUndefined();
    expect(r.root.findAll((n) => typeof n.props.onPress === 'function')).toHaveLength(0);
  });
});

describe('ResultState type contracts', () => {
  test('only success, warning and error, a registry icon and a title are accepted', () => {
    const cases = [
      // @ts-expect-error there is no info tone
      <ResultState tone="info" icon="info" title="x" />,
      // @ts-expect-error there is no neutral tone
      <ResultState tone="neutral" icon="info" title="x" />,
      // @ts-expect-error there is no offline tone
      <ResultState tone="offline" icon="wifi-off" title="x" />,
      // @ts-expect-error the icon is required
      <ResultState tone="error" title="x" />,
      // @ts-expect-error the icon must be in the registry
      <ResultState tone="error" icon="not-an-icon" title="x" />,
      // @ts-expect-error the title is required
      <ResultState tone="error" icon="alert-circle" />,
      // @ts-expect-error the result takes no actions or children
      <ResultState tone="error" icon="alert-circle" title="x">
        <></>
      </ResultState>,
      // @ts-expect-error the result takes no press handler
      <ResultState tone="error" icon="alert-circle" title="x" onPress={() => undefined} />,
      <ResultState tone="success" icon="check-circle" title="x" />,
      <ResultState tone="warning" icon="alert-triangle" title="x" body="y" testID="z" />,
    ];
    expect(cases).toHaveLength(10);
  });
});

describe('ResultState is one generic component', () => {
  const root = path.join(__dirname, '..', 'src');

  test('the module exports ResultState and no ErrorState or SuccessState', () => {
    expect(typeof resultStateModule.ResultState).toBe('function');
    const names = Object.keys(resultStateModule);
    expect(names.filter((name) => /ErrorState|SuccessState/i.test(name))).toEqual([]);
  });

  test('no ErrorState or SuccessState file exists anywhere in the source', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          walk(path.join(dir, entry.name));
        } else if (/ErrorState|SuccessState/i.test(entry.name)) {
          offenders.push(entry.name);
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});

describe('feedback components do only presentation', () => {
  const files: { name: string; text: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        files.push({ name: entry.name, text: fs.readFileSync(full, 'utf8') });
      }
    }
  };
  walk(path.join(__dirname, '..', 'src', 'components', 'feedback'));

  // Calls to an API or the network, connectivity checks, navigation, dismissal,
  // timers, hooks that keep state or effects, storage, translation and press
  // handling. None belongs in a presentational component.
  const FORBIDDEN =
    /\b(fetch|axios|XMLHttpRequest|NetInfo|netinfo|isConnected|connectivity|navigation|useNavigation|navigate|dismiss|onDismiss|onPress|Pressable|Touchable\w*|setTimeout|setInterval|requestAnimationFrame|useEffect|useState|useRef|useCallback|useReducer|AsyncStorage|useTranslation|i18n|queryClient|useQuery|useAppStore|http|https)\b/;

  const code = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  test('all four component sources are checked, including ResultState', () => {
    expect(files.map((f) => f.name).sort()).toEqual([
      'InlineMessage.tsx',
      'ResultState.tsx',
      'StatusBadge.tsx',
      'feedbackTones.ts',
    ]);
  });

  test('none of them contains API, network, navigation, timer, state or action logic', () => {
    const offenders = files
      .map((f) => ({ name: f.name, hit: FORBIDDEN.exec(code(f.text))?.[0] }))
      .filter((f) => f.hit !== undefined);
    expect(offenders).toEqual([]);
  });

  test('the check itself recognises what it is meant to catch', () => {
    for (const snippet of ['fetch(url)', 'useNavigation()', 'setTimeout(fn, 1)', 'onPress={go}', 'useState(0)']) {
      expect(FORBIDDEN.test(snippet)).toBe(true);
    }
    expect(FORBIDDEN.test('accessibilityLiveRegion="polite"')).toBe(false);
  });
});
