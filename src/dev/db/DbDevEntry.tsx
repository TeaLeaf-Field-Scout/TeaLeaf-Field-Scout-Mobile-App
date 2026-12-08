// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see MoreScreen).
// The one development entry for the local database foundation (D-19). It uses synthetic references only.
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { Button } from '../../components/buttons/Button';
import type * as ActionsModule from './dbDevActions';
import type * as DraftActionsModule from './draftDevActions';
import type { getDebugRuntime as GetDebugRuntime } from './debugRuntime';

// Loaded only after the panel is opened, so the native database and key modules are not touched when the
// More screen renders (and Jest tests of other screens do not need them).
function load() {
  return {
    actions: require('./dbDevActions') as typeof ActionsModule,
    drafts: require('./draftDevActions') as typeof DraftActionsModule,
    rt: (require('./debugRuntime') as { getDebugRuntime: typeof GetDebugRuntime }).getDebugRuntime(),
  };
}

/** Runs the device checks from the Redmi: create, restart, lock, wrong key, Keystore level, migrations, soak. */
export function DbDevEntry() {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (work: () => Promise<string[]>) => {
    setBusy(true);
    try {
      setLines(await work());
    } catch (error) {
      setLines([`error: ${(error as { code?: string }).code ?? 'unexpected'}`]);
    } finally {
      setBusy(false);
    }
  }, []);

  if (!open) {
    return <Button label="Local database check (debug)" variant="tertiary" icon="sprout" fullWidth testID="open-db-dev" onPress={() => setOpen(true)} />;
  }
  const { actions, drafts, rt } = load();
  const item = (label: string, id: string, work: () => Promise<string[]>) => (
    <Button key={id} label={label} variant="secondary" fullWidth disabled={busy} testID={id} onPress={() => run(work)} />
  );
  return (
    <View testID="db-dev-panel">
      <Text>Debug only. Synthetic references. Nothing here is sent.</Text>
      {item('Open or create workspace', 'db-dev-open', () => actions.openWorkspace(rt))}
      {item('Status', 'db-dev-status', () => actions.status(rt))}
      {item('Lock, refuse use, unlock again', 'db-dev-lock', () => actions.lockAndReuse(rt))}
      {item('Wrong key x20', 'db-dev-wrongkey', () => actions.wrongKey(rt, 20))}
      {item('Keystore level', 'db-dev-keystore', () => actions.keystoreLevel())}
      {item('Synthetic migration v1 (+row)', 'db-dev-mig1', () => actions.migrate(rt, 1, true))}
      {item('Synthetic migration v2 (+row)', 'db-dev-mig2', () => actions.migrate(rt, 2, true))}
      {item('Soak 3 min', 'db-dev-soak3', () => actions.soak(3, line => setLines(previous => [...previous.slice(-6), line])))}
      {item('Soak 15 min', 'db-dev-soak15', () => actions.soak(15, line => setLines(previous => [...previous.slice(-6), line])))}
      {item('Soak 30 min', 'db-dev-soak30', () => actions.soak(30, line => setLines(previous => [...previous.slice(-6), line])))}
      {item('Soak 1 min', 'db-dev-soak1', () => actions.soak(1, line => setLines(previous => [...previous.slice(-6), line])))}
      <Button label="Stop soak" variant="tertiary" fullWidth testID="db-dev-soak-stop" onPress={actions.requestSoakStop} />
      <Text>Drafts and photos (DB-2). Needs a signed-in workspace.</Text>
      {item('Draft and photo counts', 'db-dev-draft-counts', () => drafts.counts())}
      {item('Create a synthetic draft', 'db-dev-draft-create', () => drafts.createDraft())}
      {item('Run 100 autosaves', 'db-dev-draft-100', () => drafts.autosaves(100))}
      {item('Integrity and cipher checks', 'db-dev-draft-integrity', () => drafts.integrity())}
      {item('Inject storage full', 'db-dev-draft-full-on', async () => drafts.storageFull(true))}
      {item('Remove storage full', 'db-dev-draft-full-off', async () => drafts.storageFull(false))}
      {item('Photo files against rows', 'db-dev-draft-photos', () => drafts.photoConsistency())}
      {item('Save status', 'db-dev-draft-status', async () => drafts.saveStatus())}
      {lines.map((line, index) => (
        <Text key={`${index}-${line}`} testID={`db-dev-line-${index}`}>
          {line}
        </Text>
      ))}
    </View>
  );
}
