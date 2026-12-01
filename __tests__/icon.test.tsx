/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import { Icon, iconRegistry } from '../src/components/common/Icon';
import type { IconName } from '../src/components/common/Icon';
import { colors, iconSize, iconStrokeWidth } from '../src/theme';

/** The 45 icon symbols in Figma frame "Icon" (node 23:180), page 05. */
const FIGMA_ICONS = [
  'check', 'x', 'chevron-left', 'chevron-right', 'chevron-down', 'plus',
  'camera', 'map-pin', 'home', 'file-text', 'refresh-cw',
  'alert-triangle', 'alert-circle', 'info', 'check-circle', 'wifi-off', 'lock',
  'user', 'eye', 'eye-off', 'clock', 'upload-cloud',
  'shield-alert', 'pencil', 'trash', 'log-out', 'loader', 'image', 'search',
  'locate-fixed', 'inbox', 'rotate-ccw', 'history',
  'hard-drive', 'help-circle', 'send', 'save', 'map', 'sprout', 'bell',
  'languages', 'wifi', 'mic', 'clipboard-list',
  'globe',
] as const;

const ALL_NAMES = Object.keys(iconRegistry) as IconName[];

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

afterEach(async () => {
  await ReactTestRenderer.act(() => {
    while (mounted.length) {
      mounted.pop()!.unmount();
    }
  });
});

async function render(element: React.ReactElement) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(element);
  });
  mounted.push(renderer);
  return renderer;
}

async function renderSvg(element: React.ReactElement) {
  const renderer = await render(element);
  return { renderer, svg: renderer.root.findByType(Svg) };
}

describe('icon registry', () => {
  test('the Figma inventory has exactly 45 icons', () => {
    expect(FIGMA_ICONS).toHaveLength(45);
    expect(new Set(FIGMA_ICONS).size).toBe(45);
  });

  test('every Figma icon is mapped, with no extras except approved additions', () => {
    const figma = ALL_NAMES.filter((n) => iconRegistry[n].source === 'figma').sort();
    expect(figma).toEqual([...FIGMA_ICONS].sort());

    const additions = ALL_NAMES.filter((n) => iconRegistry[n].source === 'approved-addition');
    // ellipsis (More tab) and the six Login additions approved on 2026-11-23.
    expect(additions.sort()).toEqual(['arrow-right', 'chart-column', 'ellipsis', 'heart', 'id-card', 'leaf', 'shield-check']);
    expect(ALL_NAMES).toHaveLength(52);
  });

  test.each(ALL_NAMES)('%s maps to a real Lucide component with a usage note', (name) => {
    const entry = iconRegistry[name];
    expect(entry.component).toBeDefined();
    expect(typeof entry.lucideName).toBe('string');
    expect(entry.lucideName.length).toBeGreaterThan(0);
    expect(entry.usage.length).toBeGreaterThan(0);
    expect(['observed', 'indicative']).toContain(entry.evidence);
  });

  test('no two names share a Lucide component (no silent substitution)', () => {
    const components = new Set(ALL_NAMES.map((n) => iconRegistry[n].component));
    expect(components.size).toBe(ALL_NAMES.length);
  });

  test('glyph corrections verified against the Figma SVG paths stay in place', () => {
    // Figma `check-circle`: check extends past the circle's edge -> CircleCheckBig.
    expect(iconRegistry['check-circle'].lucideName).toBe('CircleCheckBig');
    // Figma `loader`: an open arc -> LoaderCircle (not the spoked Loader).
    expect(iconRegistry.loader.lucideName).toBe('LoaderCircle');
  });

  test('the Lucide name documented for each icon matches the component', () => {
    for (const name of ALL_NAMES) {
      const { component, lucideName } = iconRegistry[name];
      expect((component as { displayName?: string }).displayName).toBe(lucideName);
    }
  });
});

describe('Icon rendering', () => {
  test.each(ALL_NAMES)('%s renders an SVG', async (name) => {
    const { svg } = await renderSvg(<Icon name={name} />);
    expect(svg).toBeDefined();
  });

  test('defaults: 24 dp, text.primary, 2 dp stroke', async () => {
    const { svg } = await renderSvg(<Icon name="home" />);
    expect(svg.props.width).toBe(24);
    expect(svg.props.height).toBe(24);
    expect(svg.props.stroke).toBe(colors.text.primary);
    expect(svg.props.strokeWidth).toBe(2);
    expect(iconStrokeWidth).toBe(2);
  });

  test.each([
    ['sm', 16],
    ['md', 20],
    ['lg', 24],
    ['xl', 32],
  ] as const)('size token %s renders %i dp', async (token, dp) => {
    expect(iconSize[token]).toBe(dp);
    const { svg } = await renderSvg(<Icon name="camera" size={token} />);
    expect(svg.props.width).toBe(dp);
    expect(svg.props.height).toBe(dp);
  });

  test('an exact dp size is supported', async () => {
    const { svg } = await renderSvg(<Icon name="plus" size={26} />);
    expect(svg.props.width).toBe(26);
    expect(svg.props.height).toBe(26);
  });

  test('custom colour is applied to the stroke', async () => {
    const { svg } = await renderSvg(<Icon name="alert-circle" color={colors.status.error} />);
    expect(svg.props.stroke).toBe(colors.status.error);
  });

  test('the stroke width is 2 at every size and for every icon', async () => {
    for (const size of ['sm', 'md', 'lg', 'xl'] as const) {
      const { svg } = await renderSvg(<Icon name="check-circle" size={size} />);
      expect(svg.props.strokeWidth).toBe(2);
    }
    for (const name of ALL_NAMES) {
      const { svg } = await renderSvg(<Icon name={name} />);
      expect(svg.props.strokeWidth).toBe(2);
    }
  });

  test('icons are decorative by default', async () => {
    const { svg } = await renderSvg(<Icon name="info" />);
    expect(svg.props.accessible).toBe(false);
    expect(svg.props.accessibilityElementsHidden).toBe(true);
    expect(svg.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  test('a label makes a standalone icon accessible as an image', async () => {
    const { svg } = await renderSvg(<Icon name="wifi-off" accessibilityLabel="Offline" />);
    expect(svg.props.accessible).toBe(true);
    expect(svg.props.accessibilityRole).toBe('image');
    expect(svg.props.accessibilityLabel).toBe('Offline');
  });

  test('testID is forwarded', async () => {
    const { svg } = await renderSvg(<Icon name="user" testID="icon-user" />);
    expect(svg.props.testID).toBe('icon-user');
  });
});

describe('unknown icon names', () => {
  test('are rejected at compile time', () => {
    // @ts-expect-error "not-an-icon" is not a registered icon name
    const invalid = <Icon name="not-an-icon" />;
    expect(invalid).toBeDefined();
  });

  test('render nothing and warn in development instead of crashing', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const renderer = await render(<Icon name={'not-an-icon' as IconName} />);
    expect(renderer.toJSON()).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('unknown icon name'));
    warn.mockRestore();
  });
});
