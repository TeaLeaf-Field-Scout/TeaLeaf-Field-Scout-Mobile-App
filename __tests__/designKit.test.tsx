/**
 * @format
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import App from '../src/app/App';
import { DESIGN_KIT_TITLE } from '../src/dev/DesignKitScreen';
import { useAppStore } from '../src/store';
import { useAuthStore } from '../src/features/auth/authStore';
import { createTestRenderer, hostElements } from '../test-utils/render';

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
declare function require(id: 'path'): { join(...parts: string[]): string; sep: string };
const fs = require('fs');
const path = require('path');

const t = createTestRenderer();

// Phase 3: the app shows the sign-in flow until the user is signed in. These tests are
// about the signed-in app, so they start signed in (the auth store, in memory).
beforeEach(() => {
  useAuthStore.setState({ signedIn: true });
});


afterEach(async () => {
  await t.unmountAll();
  await ReactTestRenderer.act(() => {
    useAppStore.getState().setLanguage('en');
  });
});

const textsOf = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  hostElements(renderer, 'Text').map((n) => n.children.join(''));

/** Composite element with the given testID that is pressable. */
const pressable = (renderer: ReactTestRenderer.ReactTestRenderer, testID: string) => {
  const node = renderer.root.findAll(
    (n) => n.props.testID === testID && typeof n.props.onPress === 'function',
  )[0];
  if (!node) {
    throw new Error(`No pressable with testID "${testID}"`);
  }
  return node;
};

describe('Design Kit is reachable in debug builds', () => {
  test('More has a debug entry that opens the Design Kit, and Back returns', async () => {
    const renderer = await t.render(<App />);

    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'tab-more').props.onPress({});
    });
    // More has ONE developer row (Developer tools); the Design Kit entry is on the screen it opens.
    expect(renderer.root.findAll((n) => n.props.testID === 'open-design-kit').length).toBe(0);
    expect(renderer.root.findAll((n) => n.props.testID === 'open-dev-tools').length).toBeGreaterThan(0);
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'open-dev-tools').props.onPress({});
    });
    expect(renderer.root.findAll((n) => n.props.testID === 'open-design-kit').length).toBeGreaterThan(0);

    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'open-design-kit').props.onPress({});
    });
    expect(textsOf(renderer)).toContain(DESIGN_KIT_TITLE);
    expect(renderer.root.findAll((n) => n.props.testID === 'design-kit-screen').length).toBeGreaterThan(0);

    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'design-kit-back').props.onPress({});
    });
    expect(renderer.root.findAll((n) => n.props.testID === 'open-design-kit').length).toBeGreaterThan(0);
  });

  test('the Buttons section shows all 4 variants in all 4 states', async () => {
    const renderer = await t.render(<App />);
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'tab-more').props.onPress({});
    });
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'open-dev-tools').props.onPress({});
    });
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'open-design-kit').props.onPress({});
    });

    for (const variant of ['primary', 'secondary', 'tertiary', 'destructive']) {
      for (const state of ['default', 'pressed', 'disabled', 'loading']) {
        const id = `kit-button-${variant}-${state}`;
        expect(renderer.root.findAll((n) => n.props.testID === id && typeof n.type === 'string')).toHaveLength(1);
      }
    }
  });
});

describe('Design Kit form fields section', () => {
  const openKit = async () => {
    const renderer = await t.render(<App />);
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'tab-more').props.onPress({});
    });
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'open-dev-tools').props.onPress({});
    });
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'open-design-kit').props.onPress({});
    });
    return renderer;
  };

  test('shows all 4 field types in all 5 states', async () => {
    const renderer = await openKit();
    for (const type of ['text', 'password', 'select', 'multiline']) {
      for (const state of ['default', 'focused', 'error', 'disabled', 'readOnly']) {
        const id = `kit-field-${type}-${state}`;
        expect(renderer.root.findAll((n) => n.props.testID === id && typeof n.type === 'string')).toHaveLength(1);
      }
    }
  });

  test('has live controlled fields, including prefilled Sinhala and Tamil', async () => {
    const renderer = await openKit();
    const ids = ['text', 'password', 'select', 'notes', 'si', 'ta', 'disabled', 'readonly', 'long', 'last'];
    for (const id of ids) {
      expect(
        renderer.root.findAll((n) => n.props.testID === `kit-live-${id}` && typeof n.type === 'string'),
      ).toHaveLength(1);
    }
    const si = renderer.root.findAll((n) => n.props.testID === 'kit-live-si-input')[0];
    expect(si.props.value).toBe('සිංහල නියැදි පෙළ');
  });

  test('the error toggle shows errors without losing typed values', async () => {
    const renderer = await openKit();
    const input = () => renderer.root.findAll((n) => n.props.testID === 'kit-live-text-input')[0];
    await ReactTestRenderer.act(async () => {
      input().props.onChangeText('kept value');
    });
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'kit-toggle-errors').props.onPress({});
    });
    expect(textsOf(renderer)).toContain('Sample error message');
    expect(input().props.value).toBe('kept value');
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'kit-toggle-errors').props.onPress({});
    });
    expect(textsOf(renderer)).not.toContain('Sample error message');
    expect(input().props.value).toBe('kept value');
  });
});

describe('Design Kit feedback section', () => {
  const openKit = async () => {
    const renderer = await t.render(<App />);
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'tab-more').props.onPress({});
    });
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'open-dev-tools').props.onPress({});
    });
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'open-design-kit').props.onPress({});
    });
    return renderer;
  };
  const hostWith = (renderer: ReactTestRenderer.ReactTestRenderer, id: string) =>
    renderer.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');

  test('shows one badge per tone and the wrapping samples in all three languages', async () => {
    const renderer = await openKit();
    for (const tone of ['neutral', 'info', 'success', 'warning', 'error']) {
      expect(hostWith(renderer, `kit-badge-${tone}`)).toHaveLength(1);
    }
    for (const language of ['en', 'si', 'ta']) {
      expect(hostWith(renderer, `kit-badge-long-${language}`)).toHaveLength(1);
      expect(hostWith(renderer, `kit-message-long-${language}`)).toHaveLength(1);
    }
  });

  test('shows every inline message tone, and a message without supporting text', async () => {
    const renderer = await openKit();
    for (const tone of ['info', 'warning', 'error', 'success', 'offline']) {
      expect(hostWith(renderer, `kit-message-${tone}`)).toHaveLength(1);
    }
    expect(hostWith(renderer, 'kit-message-title-only')).toHaveLength(1);
  });

  test('shows the three result tones, a result without supporting text, and the wrapping samples', async () => {
    const renderer = await openKit();
    for (const tone of ['success', 'warning', 'error']) {
      expect(hostWith(renderer, `kit-result-${tone}`)).toHaveLength(1);
    }
    expect(hostWith(renderer, 'kit-result-title-only')).toHaveLength(1);
    for (const language of ['en', 'si', 'ta']) {
      expect(hostWith(renderer, `kit-result-long-${language}`)).toHaveLength(1);
    }
    // Only the approved tones: no info tone, and no Session Locked sample.
    expect(hostWith(renderer, 'kit-result-info')).toHaveLength(0);
    expect(hostWith(renderer, 'kit-result-locked')).toHaveLength(0);
  });
});

describe('Design Kit selection section', () => {
  const openKit = async () => {
    const renderer = await t.render(<App />);
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'tab-more').props.onPress({});
    });
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'open-dev-tools').props.onPress({});
    });
    await ReactTestRenderer.act(async () => {
      pressable(renderer, 'open-design-kit').props.onPress({});
    });
    return renderer;
  };
  type R = ReactTestRenderer.ReactTestRenderer;
  const hostWith = (renderer: R, id: string) =>
    renderer.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
  /** The accessible control with this testID: the Pressable, not the component that wraps it. */
  const control = (renderer: R, id: string) => {
    const node = renderer.root.findAll(
      (n) =>
        n.props.testID === id &&
        typeof n.props.onPress === 'function' &&
        typeof n.props.accessibilityRole === 'string',
    )[0];
    if (!node) {
      throw new Error(`No control with testID "${id}"`);
    }
    return node;
  };
  const group = (renderer: R, id: string) =>
    renderer.root.findAll(
      (n) => n.props.testID === id && n.props.accessibilityRole === 'radiogroup' && typeof n.type === 'string',
    );
  const press = async (renderer: R, id: string) => {
    await ReactTestRenderer.act(async () => {
      control(renderer, id).props.onPress({});
    });
  };
  const checkedOf = (renderer: R, id: string) => control(renderer, id).props.accessibilityState.checked;
  const flatStyle = (node: { props: { style?: unknown } }) =>
    (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;

  test('shows every checkbox, chip and selection row state', async () => {
    const r = await openKit();
    for (const id of ['unchecked', 'checked', 'pressed', 'focused']) {
      expect(hostWith(r, `kit-checkbox-static-${id}`)).toHaveLength(1);
    }
    for (const id of ['default', 'selected', 'disabled', 'pressed', 'focused', 'focused-selected']) {
      expect(hostWith(r, `kit-chip-static-${id}`)).toHaveLength(1);
    }
    for (const id of ['unselected', 'selected', 'title-only', 'title-only-selected', 'pressed', 'focused']) {
      expect(hostWith(r, `kit-row-static-${id}`)).toHaveLength(1);
    }
  });

  test('has the interactive checkboxes, including Remember me and the three languages', async () => {
    const r = await openKit();
    for (const id of ['helper', 'title-only', 'remember', 'long-en', 'long-si', 'long-ta']) {
      expect(control(r, `kit-checkbox-${id}`).props.accessibilityRole).toBe('checkbox');
    }
    expect(textsOf(r)).toContain('Remember me');
  });

  test('a checkbox toggles with local state only, and each one is independent', async () => {
    const r = await openKit();
    expect(checkedOf(r, 'kit-checkbox-remember')).toBe(false);
    await press(r, 'kit-checkbox-remember');
    expect(checkedOf(r, 'kit-checkbox-remember')).toBe(true);
    expect(checkedOf(r, 'kit-checkbox-helper')).toBe(false);
    await press(r, 'kit-checkbox-remember');
    expect(checkedOf(r, 'kit-checkbox-remember')).toBe(false);
  });

  test('has every chip group: wrap, disabled option, equal, multi-word, native scripts and the 280 dp cases', async () => {
    const r = await openKit();
    const expected: Record<string, string[]> = {
      wrap: ['a', 'b', 'c', 'd', 'e'],
      disabled: ['a', 'b', 'c'],
      yesno: ['yes', 'no'],
      language: ['si', 'en', 'ta'],
      multi: ['a', 'b', 'c'],
      native: ['si', 'ta', 'en'],
      'narrow-yesno': ['yes', 'no'],
      'narrow-multi': ['a', 'b'],
      'narrow-language': ['si', 'en', 'ta'],
      'narrow-long': ['a', 'b'],
    };
    for (const [name, values] of Object.entries(expected)) {
      expect(group(r, `kit-chips-${name}`)).toHaveLength(1);
      for (const value of values) {
        expect(control(r, `kit-chips-${name}-${value}`).props.accessibilityRole).toBe('radio');
      }
    }
    for (const label of ['සිංහල', 'English', 'தமிழ்', 'Two words', 'Another label', 'Third one here']) {
      expect(textsOf(r)).toContain(label);
    }
  });

  test('a chip group is single choice: pressing selects it, the previous one clears, the selected one stays', async () => {
    const r = await openKit();
    expect([checkedOf(r, 'kit-chips-wrap-a'), checkedOf(r, 'kit-chips-wrap-b')]).toEqual([false, true]);
    await press(r, 'kit-chips-wrap-d');
    expect(['a', 'b', 'c', 'd', 'e'].map((v) => checkedOf(r, `kit-chips-wrap-${v}`))).toEqual([
      false, false, false, true, false,
    ]);
    await press(r, 'kit-chips-wrap-d');
    expect(checkedOf(r, 'kit-chips-wrap-d')).toBe(true);
  });

  test('a disabled chip cannot be selected', async () => {
    const r = await openKit();
    expect(control(r, 'kit-chips-disabled-b').props.accessibilityState).toEqual({ checked: false, disabled: true });
    await press(r, 'kit-chips-disabled-b');
    expect(checkedOf(r, 'kit-chips-disabled-b')).toBe(false);
    expect(checkedOf(r, 'kit-chips-disabled-a')).toBe(true);
  });

  test('the equal-width demos are equal-width groups, and groups are independent', async () => {
    const r = await openKit();
    for (const equal of ['yesno', 'language', 'multi', 'native']) {
      expect(flatStyle(group(r, `kit-chips-${equal}`)[0]).flexWrap).toBeUndefined();
    }
    expect(flatStyle(group(r, 'kit-chips-wrap')[0]).flexWrap).toBe('wrap');
    await press(r, 'kit-chips-yesno-no');
    expect(checkedOf(r, 'kit-chips-yesno-no')).toBe(true);
    expect(checkedOf(r, 'kit-chips-narrow-yesno-no')).toBe(true);
    expect(checkedOf(r, 'kit-chips-narrow-yesno-yes')).toBe(false);
    await press(r, 'kit-chips-narrow-yesno-yes');
    expect(checkedOf(r, 'kit-chips-yesno-no')).toBe(true);
  });

  test('has every selection row group with its approved item gap', async () => {
    const r = await openKit();
    const gaps: Record<string, number> = { gap12: 12, gap16: 16, gap10: 10, language: 10, long: 12, narrow: 12 };
    for (const [name, gap] of Object.entries(gaps)) {
      const container = group(r, `kit-rows-${name}`);
      expect(container).toHaveLength(1);
      expect(flatStyle(container[0]).gap).toBe(gap);
    }
    for (const label of ['English', 'සිංහල', 'தமிழ்', 'Sinhala', 'Tamil', 'Title only, unselected']) {
      expect(textsOf(r)).toContain(label);
    }
  });

  test('a selection row group is single choice and a selected row is not cleared by tapping it again', async () => {
    const r = await openKit();
    expect(['a', 'b', 'c'].map((v) => checkedOf(r, `kit-rows-gap16-${v}`))).toEqual([false, true, false]);
    await press(r, 'kit-rows-gap16-c');
    expect(['a', 'b', 'c'].map((v) => checkedOf(r, `kit-rows-gap16-${v}`))).toEqual([false, false, true]);
    await press(r, 'kit-rows-gap16-c');
    expect(['a', 'b', 'c'].map((v) => checkedOf(r, `kit-rows-gap16-${v}`))).toEqual([false, false, true]);
    // the same-looking default-gap group is a separate demo with its own state
    expect(['a', 'b', 'c'].map((v) => checkedOf(r, `kit-rows-gap12-${v}`))).toEqual([true, false, false]);
  });

  test('the language row list selects native-script rows', async () => {
    const r = await openKit();
    await press(r, 'kit-rows-language-ta');
    expect(['en', 'si', 'ta'].map((v) => checkedOf(r, `kit-rows-language-${v}`))).toEqual([false, false, true]);
  });

  test('the Selection Kit is only a demonstration: it stores nothing and imports no data layer', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'dev', 'sections', 'SelectionSection.tsx'), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    expect(code).not.toMatch(/\b(fetch|axios|AsyncStorage|useAppStore|navigation|setTimeout|setInterval|SecureStore)\b/);
    // local state only: each live demo owns one useState
    expect(code).toMatch(/useState/);
  });
});

describe('Design Kit stays out of production code', () => {
  const srcRoot = path.join(__dirname, '..', 'src');
  const files: { file: string; text: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        files.push({ file: full, text: fs.readFileSync(full, 'utf8') });
      }
    }
  };
  walk(srcRoot);

  const outsideDev = files.filter((f) => !f.file.includes(`${path.sep}dev${path.sep}`));

  test('no production file imports anything from src/dev statically', () => {
    const offenders = outsideDev
      .filter((f) => /^\s*(import|export)\b[^;]*from\s+['"][^'"]*\/dev\//m.test(f.text))
      .map((f) => f.file);
    expect(offenders).toEqual([]);
  });

  test('every load of src/dev is a require guarded by __DEV__', () => {
    const loaders = outsideDev.filter((f) => /require\(['"][^'"]*\/dev\//.test(f.text));
    expect(loaders.map((f) => path.join(f.file).split(path.sep).slice(-1)[0]).sort()).toEqual([
      // Mobile P0 slice 3: the Review step loads the development harness action (create + receipt) the same way.
      'CaptureStepScreens.tsx',
      // Dashboard D3: the Home screen loads the development-only sample installer the same way.
      'HomeScreen.tsx',
      'MoreScreen.tsx',
      // Dashboard D6: the Profile screen loads it to know whether the Home data is the labelled sample.
      'ProfileScreen.tsx',
      // U1: the two recovery screens load the debug-only "Developer only" wrapper the same way (release gets null).
      'ResetSuccessScreen.tsx',
      'RootNavigator.tsx',
      'VerifyCodeScreen.tsx',
      // Mobile P0 slice 1: the API base URL config loads the debug-only address the same way (release gets null).
      'apiConfig.ts',
      // DB-1: the persistence switch loads the debug workspace wiring the same way (release gets no manager).
      'persistence.ts',
    ]);
    for (const { text } of loaders) {
      // The require must sit inside the true branch of `__DEV__ ? ... : null`.
      expect(text).toMatch(/__DEV__\s*\n?\s*\?\s*\(require\(['"][^'"]*\/dev\//);
      expect(text).toMatch(/:\s*null;/);
    }
  });

  test('src/dev files are only loaded by those guarded requires', () => {
    // The isolated Phase 2E device-trial harness (separate entry, never loaded by the app) is excluded.
    const devFiles = files.filter((f) => f.file.includes(`${path.sep}dev${path.sep}`) && !f.file.includes(`${path.sep}decoderTrial${path.sep}`));
    expect(devFiles.map((f) => path.join(f.file).split(path.sep).slice(-1)[0]).sort()).toEqual([
      // Milestone 1 authentication debug panel (development only).
      'AuthDebugPanel.tsx',
      'AuthDebugPreview.tsx',
      'ButtonsSection.tsx',
      // Batch 8: the debug-only controls for the Review Requests device checks (they drive the labelled fake service).
      'CorrectionsDevEntry.tsx',
      // Mobile P0 slice 3: the debug-only harness action that creates the pending submission and reads its receipt.
      'CreateReceiptDevPanel.tsx',
      // DB-1: the debug-only local database check (synthetic references, debug gate, synthetic migrations).
      'DbDevEntry.tsx',
      'DesignKitEntry.tsx',
      'DesignKitScreen.tsx',
      // U1: the "Developer only" wrapper, the Developer tools list and its More row, all debug-only.
      'DevOnly.tsx',
      'DevToolsEntry.tsx',
      'DevToolsScreen.tsx',
      'FeedbackSection.tsx',
      'FormFieldsSection.tsx',
      'Section.tsx',
      'SelectionSection.tsx',
      // DB-1 debug-only database check files (sorted order: lower-case d, b before e).
      'dbDevActions.ts',
      'debugRuntime.ts',
      // Milestone 1 authentication demo (development only; not yet loaded by any file).
      'demoAuthAdapter.ts',
      'demoConnectivity.ts',
      'demoRecovery.ts',
      // Mobile P0 slice 1: the debug-only API address (loaded only by apiConfig.ts, behind __DEV__).
      'devApiConfig.ts',
      // DB-2 step 10: the debug-only device hooks for the draft and photo stores (counts, 100 autosaves, integrity, storage-full injection, photo-file consistency).
      'draftDevActions.ts',
      // Mobile P0 slice 2: the debug-only sign-in against the development harness (installed by installAuthDemo.ts).
      'harnessAuthAdapter.ts',
      'installAuthDemo.ts',
      // Dashboard D3: the development-only Home sample installer (loaded only by HomeScreen, behind __DEV__).
      'installHomeSample.ts',
      // Outbox O3: the debug-only runner wiring (foreground trigger), loaded only by installPersistence.ts.
      'installOutboxRunner.ts',
      // DB-2 step 6: the debug-only installer that turns local draft persistence on (loaded from index.js under __DEV__).
      'installPersistence.ts',
      // U1: the debug-only, in-memory worker-preview switch.
      'workerPreview.ts',
    ]);
    // The sections are only reached through the Design Kit screen itself.
    for (const name of ['ButtonsSection', 'FeedbackSection', 'FormFieldsSection', 'SelectionSection', 'Section']) {
      const importers = files
        .filter((f) => new RegExp(`from\\s+['"][^'"]*/${name}['"]`).test(f.text))
        .map((f) => path.join(f.file).split(path.sep).slice(-1)[0])
        .sort();
      for (const importer of importers) {
        expect([
          'ButtonsSection.tsx',
          'DesignKitScreen.tsx',
          'FeedbackSection.tsx',
          'FormFieldsSection.tsx',
          'SelectionSection.tsx',
        ]).toContain(importer);
      }
    }
  });
});
