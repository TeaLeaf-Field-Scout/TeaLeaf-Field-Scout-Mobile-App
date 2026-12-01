/**
 * Phase 2E trial harness: the screen of the separate trial app.
 *
 * Plain React Native primitives only. It does not mount the TeaLeaf application, its navigation, database, i18n or any
 * service. Individual scenario buttons, Run all, a status line, and one responsiveness indicator: a spinner driven by the
 * native animation driver. The harness is completely idle (no timers, no animation, no re-rendering) until a scenario runs;
 * the spinner turns only while one is running, so a spinner that keeps turning during a decode shows the UI thread is not
 * blocked even though the JS thread is.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { logStartup, TrialRunner } from './runner';
import type { ResultRecord } from './runner';
import { CASES } from './scenarios';

export function TrialEntry() {
  const [status, setStatus] = useState('idle');
  const [results, setResults] = useState<ResultRecord[]>([]);
  const running = status !== 'idle';
  const spin = useRef(new Animated.Value(0)).current;

  const runner = useMemo(
    () =>
      new TrialRunner({
        status: setStatus,
        result: record => setResults(previous => previous.filter(r => r.id !== record.id).concat(record)),
      }),
    [],
  );

  useEffect(() => {
    logStartup();
  }, []);

  // The spinner loop exists only while a scenario is running; when idle nothing animates.
  useEffect(() => {
    if (!running) {
      return undefined;
    }
    spin.setValue(0);
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => {
      loop.stop();
    };
  }, [running, spin]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const byId = (id: string): ResultRecord | undefined => results.find(r => r.id === id);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} testID="trial-root">
      <Text style={styles.title}>Phase 2E decoder trial</Text>
      <Text style={styles.note}>Synthetic data only. {__DEV__ ? 'DEBUG build: timings are not valid for acceptance.' : 'Release build.'}</Text>

      <View style={styles.row}>
        <View style={styles.spinnerSlot}>{running ? <Animated.View style={[styles.spinner, { transform: [{ rotate }] }]} /> : null}</View>
        <Text style={styles.mono} testID="status">
          status: {status}
        </Text>
      </View>

      <Pressable accessibilityRole="button" style={styles.runAll} onPress={() => runner.runAll()} testID="run-all">
        <Text style={styles.buttonText}>Run all</Text>
      </Pressable>

      {CASES.map(item => {
        const result = byId(item.id);
        return (
          <View key={item.id} style={styles.card}>
            <Pressable accessibilityRole="button" style={styles.run} onPress={() => runner.runOne(item.id)} testID={'run-' + item.id}>
              <Text style={styles.buttonText}>{item.id}</Text>
            </Pressable>
            <Text style={styles.small}>{item.title}</Text>
            {result ? (
              <Text style={[styles.mono, result.match ? styles.ok : styles.bad]}>
                {result.match ? 'matches expectation' : 'DOES NOT MATCH'} | {result.actual.outcome}
                {result.actual.code ? ' ' + result.actual.code : ''}
                {result.actual.records !== undefined ? ' ' + result.actual.records + ' records' : ''} | {result.decodeMs} ms | block {result.maxBlockMs} ms | {result.inputBytes} bytes
              </Text>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'white' },
  content: { padding: 16, paddingTop: 48, gap: 8 },
  title: { fontSize: 20, fontWeight: '700', color: 'black' },
  note: { fontSize: 13, color: 'dimgray' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  spinnerSlot: { width: 24, height: 24 },
  spinner: { width: 24, height: 24, borderWidth: 3, borderColor: 'seagreen', borderTopColor: 'white', borderRadius: 12 },
  mono: { fontFamily: 'monospace', fontSize: 12, color: 'black' },
  small: { fontSize: 12, color: 'rgb(51,51,51)' },
  runAll: { backgroundColor: 'darkgreen', padding: 12, borderRadius: 6, alignItems: 'center' },
  run: { backgroundColor: 'slategray', padding: 8, borderRadius: 6 },
  buttonText: { color: 'white', fontWeight: '600' },
  card: { borderWidth: 1, borderColor: 'lightgray', borderRadius: 6, padding: 8, gap: 4 },
  ok: { color: 'darkgreen' },
  bad: { color: 'firebrick' },
});
