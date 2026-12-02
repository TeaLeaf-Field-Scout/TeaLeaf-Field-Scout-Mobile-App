// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see MoreScreen).
// The device-check controls for Review Requests (Batch 8): they drive the labelled FAKE corrections service, so a device check can
// make the supervisor withdraw or replace a request, or report the fake RevisionApplied. Synthetic ids only. Nothing is sent.
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button } from '../../components/buttons/Button';
import { getFakeCorrections } from '../../features/corrections/mock/fakeCorrections';

const TARGETS = ['COR-SYN-1', 'COR-SYN-2', 'COR-SYN-3'] as const;

export function CorrectionsDevEntry() {
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState('');
  if (!open) {
    return <Button label="Review requests check (debug)" variant="tertiary" icon="sprout" fullWidth testID="open-corrections-dev" onPress={() => setOpen(true)} />;
  }
  const fake = getFakeCorrections();
  const act = (label: string, work: () => void) => (
    <Button
      key={label}
      label={label}
      variant="secondary"
      fullWidth
      testID={`corr-dev-${label.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}`}
      onPress={() => {
        work();
        setLast(label);
      }}
    />
  );
  return (
    <View testID="corrections-dev-panel">
      <Text>Debug only. Synthetic requests from a fake service. Nothing is sent.</Text>
      {TARGETS.map(id => act(`Withdraw ${id}`, () => fake.withdraw(id)))}
      {TARGETS.map(id => act(`Replace ${id}`, () => fake.supersede(id, `Updated instruction for ${id}.`)))}
      {TARGETS.map(id => act(`Apply revision ${id}`, () => fake.applyRevision(id)))}
      {act('Reset requests', () => fake.reset())}
      {last ? <Text testID="corr-dev-last">{`Done: ${last}`}</Text> : null}
    </View>
  );
}
