import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import { useAppStore } from '../src/store';
import { hostElements } from './render';

/** Helpers for the Review Requests screen tests (Batch 8): render, find, press, change language. */
export type Renderer = ReactTestRenderer.ReactTestRenderer;

export const flush = async () => {
  for (let i = 0; i < 8; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};

export const wrap = (element: React.ReactElement) => <SafeAreaProvider>{element}</SafeAreaProvider>;
export const texts = (r: Renderer) => hostElements(r, 'Text').map(node => node.children.join(''));
export const has = (r: Renderer, id: string) => r.root.findAll(node => node.props.testID === id && typeof node.type === 'string').length > 0;
export const textOf = (r: Renderer, id: string) => {
  const node = r.root.findAll(item => item.props.testID === id && typeof item.type === 'string')[0];
  if (!node) throw new Error(`No element "${id}"`);
  const inner = (n: ReactTestRenderer.ReactTestInstance): string => n.children.map(child => (typeof child === 'string' ? child : inner(child))).join('');
  return inner(node);
};

export async function press(r: Renderer, id: string) {
  const found = r.root.findAll(node => node.props.testID === id && typeof node.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
}

export async function setLanguage(language: 'en' | 'si' | 'ta') {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
}
