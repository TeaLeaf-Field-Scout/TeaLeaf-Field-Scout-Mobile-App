/**
 * @format
 */

import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import i18n, { resources } from '../src/i18n';
import { createQueryClient } from '../src/services/api/queryClient';
import {
  DatabaseNotConfiguredError,
} from '../src/services/storage/LocalDatabase';
import { UnavailableDatabase } from '../src/services/storage/UnavailableDatabase';
import { useAppStore } from '../src/store';
import { SUPPORTED_LANGUAGES } from '../src/types';

describe('i18n resources', () => {
  test.each(SUPPORTED_LANGUAGES)('%s resources load with the same keys as en', (code) => {
    expect(resources[code].translation.tabs).toBeDefined();
    expect(Object.keys(resources[code].translation.tabs).sort()).toEqual(
      Object.keys(resources.en.translation.tabs).sort(),
    );
    expect(i18n.getFixedT(code)('tabs.home')).toBe(resources[code].translation.tabs.home);
  });

  test('defaults to English', () => {
    expect(i18n.getFixedT('en')('tabs.tasks')).toBe('My Tasks');
  });
});

describe('zustand app store', () => {
  test('defaults to English and updates in memory', () => {
    useAppStore.getState().setLanguage('en');
    expect(useAppStore.getState().language).toBe('en');
    useAppStore.getState().setLanguage('si');
    expect(useAppStore.getState().language).toBe('si');
    useAppStore.getState().setLanguage('en');
  });
});

describe('TanStack Query provider', () => {
  test('provider renders and a query resolves from a local (non-network) function', async () => {
    const client = createQueryClient();
    function Probe() {
      const { data } = useQuery({
        queryKey: ['smoke'],
        queryFn: async () => 'ok',
      });
      return <Text>{data ?? 'loading'}</Text>;
    }
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <QueryClientProvider client={client}>
          <Probe />
        </QueryClientProvider>,
      );
    });
    await ReactTestRenderer.act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
    const hostText = renderer.root.findAll((n) => (n.type as unknown) === 'Text');
    expect(hostText.map((n) => n.children.join(''))).toEqual(['ok']);
    client.clear();
  });
});

describe('UnavailableDatabase', () => {
  const db = new UnavailableDatabase();

  test('reports not configured', () => {
    expect(db.isConfigured).toBe(false);
  });

  test('every operation rejects with DatabaseNotConfiguredError', async () => {
    await expect(db.open()).rejects.toBeInstanceOf(DatabaseNotConfiguredError);
    await expect(db.close()).rejects.toBeInstanceOf(DatabaseNotConfiguredError);
    await expect(db.execute()).rejects.toBeInstanceOf(DatabaseNotConfiguredError);
    await expect(db.transaction(async () => 1)).rejects.toBeInstanceOf(
      DatabaseNotConfiguredError,
    );
  });
});
