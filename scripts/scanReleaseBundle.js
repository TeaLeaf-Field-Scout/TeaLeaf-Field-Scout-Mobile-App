#!/usr/bin/env node
/**
 * Release bundle scan (A-5, PROPOSED). Run by the owner, with plain Node, on a bundle the owner made. It reads files and prints COUNTS and
 * BYTE OFFSETS only (never the content of the bundle). It imports nothing from the repository, needs no package, and holds no secret.
 *
 *   node scripts/scanReleaseBundle.js <release.bundle>
 *   node scripts/scanReleaseBundle.js <release.bundle> --control <dev.bundle>
 *   node scripts/scanReleaseBundle.js --self-test
 *
 * The release bundle is the one made with `--dev false --minify true`. The control is a bundle made with `--dev true`: it must contain the
 * terms, so a 0 in the release bundle can be trusted ("positive control").
 *
 * EXIT CODES
 *   0  every failing term is absent from the release bundle (INFO terms may be present)
 *   1  at least one failing term is present in the release bundle
 *   2  usage error, or a file problem: missing, not a file, too small, or not a bundle (the always-present string is missing)
 *   3  the result cannot be trusted: the self-test failed, or --control was given and the control holds none of the strong terms
 *      (1 takes priority over 3: a term that was found is a failure whatever the control says)
 */
'use strict';

const fs = require('fs');
const { Buffer } = require('buffer');

const MIN_BUNDLE_BYTES = 1000000;
// Present in every bundle of this app (a capture wizard string, found once in the release bundle of the 2026-12-25 scan).
const ALWAYS_PRESENT = 'Review & Submit';
const MAX_OFFSETS_SHOWN = 5;

/**
 * strength STRONG: a string literal, which a minifier never shortens, so its absence is strong evidence.
 * strength WEAK: an identifier or module name, which a minifier shortens, so its absence proves little on its own.
 * info: printed as INFO when present and never a failure (D5).
 * after / before: a boundary rule for terms that are short and could sit inside other text.
 */
const TERMS = [
  { term: 'dev-user-', strength: 'STRONG' },
  { term: '/dev/token', strength: 'STRONG' },
  { term: 'demoAuth', strength: 'WEAK' },
  {
    term: 'outbox_entry',
    strength: 'STRONG',
    info: true,
    note: 'INFORMATIONAL: it may come from the migration SQL, which production code carries. Not a failure.',
  },
  { term: 'outboxRunner', strength: 'WEAK' },
  { term: 'DevToolsScreen', strength: 'WEAK' },
  { term: 'workerPreview', strength: 'WEAK' },
  { term: 'Developer only', strength: 'STRONG' },
  { term: '127.0.0.1', strength: 'STRONG' },
  { term: 'localhost', strength: 'STRONG', note: 'a third-party library may carry this word: check the offset before concluding' },
  {
    term: ':3002',
    strength: 'STRONG',
    note: 'a minified object such as {a:3002} would match too: check the offset before concluding',
    before: /[A-Za-z0-9.\]-]/,
    after: /[^0-9]/,
  },
];

const isDigitOrNothing = (byte) => byte === undefined;

/** The spellings of a term in a bundle: as is, and (for a slash) JSON-escaped or written as a unicode or hex escape. */
function variantsOf(term) {
  const out = new Set([term]);
  if (term.includes('/')) {
    out.add(term.split('/').join('\\/'));
    out.add(term.split('/').join('\\u002f'));
    out.add(term.split('/').join('\\u002F'));
    out.add(term.split('/').join('\\x2f'));
    out.add(term.split('/').join('\\x2F'));
  }
  return [...out];
}

/** Every byte offset of every variant of the term (sorted, without repeats), honouring the optional boundary rules. */
function findOffsets(buffer, spec) {
  const offsets = new Set();
  for (const variant of variantsOf(spec.term)) {
    const needle = Buffer.from(variant, 'latin1');
    let from = 0;
    for (;;) {
      const at = buffer.indexOf(needle, from);
      if (at === -1) break;
      from = at + 1;
      if (spec.before) {
        const prev = buffer[at - 1];
        if (isDigitOrNothing(prev) || !spec.before.test(String.fromCharCode(prev))) continue;
      }
      if (spec.after) {
        const next = buffer[at + needle.length];
        if (next !== undefined && !spec.after.test(String.fromCharCode(next))) continue;
      }
      offsets.add(at);
    }
  }
  return [...offsets].sort((a, b) => a - b);
}

function countOf(buffer, needleText) {
  let total = 0;
  const needle = Buffer.from(needleText, 'latin1');
  let from = 0;
  for (;;) {
    const at = buffer.indexOf(needle, from);
    if (at === -1) return total;
    total += 1;
    from = at + needle.length;
  }
}

/** A bundle with long lines and few line breaks is minified. Many breaks mean comments and long names are still there. */
function looksUnminified(buffer) {
  let breaks = 0;
  for (let i = 0; i < buffer.length; i += 1) if (buffer[i] === 10) breaks += 1;
  return buffer.length > 0 && breaks / buffer.length > 0.01;
}

function load(path, label) {
  let stat;
  try {
    stat = fs.statSync(path);
  } catch (error) {
    return { problem: `${label}: cannot read the file (${error && error.code ? error.code : 'error'})` };
  }
  if (!stat.isFile()) return { problem: `${label}: not a file` };
  if (stat.size < MIN_BUNDLE_BYTES) return { problem: `${label}: only ${stat.size} bytes, smaller than the ${MIN_BUNDLE_BYTES} byte minimum for a bundle` };
  let buffer;
  try {
    buffer = fs.readFileSync(path);
  } catch (error) {
    return { problem: `${label}: cannot read the file (${error && error.code ? error.code : 'error'})` };
  }
  if (countOf(buffer, ALWAYS_PRESENT) === 0) return { problem: `${label}: the always-present string was not found, so this is not a complete bundle of this app` };
  return { buffer };
}

function selfTest() {
  const problems = [];
  const pad = Buffer.alloc(2000, 'x');
  for (const spec of TERMS) {
    for (const variant of variantsOf(spec.term)) {
      const text = `${spec.before ? 'host' : ''}${variant}${spec.after ? ' ' : ''}`;
      const found = findOffsets(Buffer.concat([pad, Buffer.from(text, 'latin1'), pad]), spec);
      if (found.length !== 1) problems.push(`term "${spec.term}" (spelling "${variant}") was found ${found.length} times in a buffer that holds it once`);
    }
    if (findOffsets(pad, spec).length !== 0) problems.push(`term "${spec.term}" was found in a clean buffer`);
  }
  const port = TERMS.find((spec) => spec.term === ':3002');
  if (findOffsets(Buffer.from('host:30021 x:3002 '), port).length !== 1) problems.push('the boundary rule of ":3002" is wrong');
  if (findOffsets(Buffer.from(' :3002'), port).length !== 0) problems.push('the "before" rule of ":3002" is wrong');
  if (countOf(Buffer.from(`aa${ALWAYS_PRESENT}bb`), ALWAYS_PRESENT) !== 1) problems.push('the always-present counter is wrong');
  if (looksUnminified(Buffer.alloc(2000, 'x'))) problems.push('a single long line was taken for an unminified bundle');
  if (!looksUnminified(Buffer.from('a\n'.repeat(500)))) problems.push('a bundle with many line breaks was not taken for unminified');
  return problems;
}

function usage(message) {
  if (message) console.error(message);
  console.error('usage: node scripts/scanReleaseBundle.js <release.bundle> [--control <dev.bundle>]\n       node scripts/scanReleaseBundle.js --self-test');
  return 2;
}

function main(argv) {
  const args = argv.slice(2);
  if (args.length === 1 && args[0] === '--self-test') {
    const problems = selfTest();
    if (problems.length > 0) {
      problems.forEach((p) => console.log(`SELF-TEST FAIL  ${p}`));
      return 3;
    }
    console.log(`SELF-TEST OK  ${TERMS.length} terms, their escaped spellings, the boundary rules and the guards behave as described`);
    return 0;
  }
  let releasePath = null;
  let controlPath = null;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--control') {
      if (controlPath !== null || i + 1 >= args.length) return usage('--control needs one file');
      controlPath = args[i + 1];
      i += 1;
    } else if (args[i].startsWith('--')) {
      return usage(`unknown option ${args[i]}`);
    } else if (releasePath === null) {
      releasePath = args[i];
    } else {
      return usage('only one release bundle can be given');
    }
  }
  if (releasePath === null) return usage('no release bundle given');

  const release = load(releasePath, 'release bundle');
  if (release.problem) return usage(release.problem);
  let control = null;
  if (controlPath !== null) {
    control = load(controlPath, 'control bundle');
    if (control.problem) return usage(control.problem);
  }

  console.log(`release bundle: ${release.buffer.length} bytes`);
  if (control) console.log(`control bundle: ${control.buffer.length} bytes`);
  else console.log('no --control given: a count of 0 has no positive control');
  if (looksUnminified(release.buffer)) {
    console.log('WARNING: the release bundle looks unminified (many line breaks). Comments and long names are still in it, so WEAK terms and "Developer only" may match text that is not code.');
  }
  console.log('');

  let failures = 0;
  let strongInControl = 0;
  for (const spec of TERMS) {
    const found = findOffsets(release.buffer, spec);
    const controlCount = control ? findOffsets(control.buffer, spec).length : null;
    if (control && spec.strength === 'STRONG' && !spec.info && controlCount > 0) strongInControl += 1;
    let verdict;
    if (found.length === 0) verdict = 'PASS';
    else if (spec.info) verdict = 'INFO';
    else {
      verdict = 'FAIL';
      failures += 1;
    }
    let control_text = control ? `control=${controlCount}${controlCount === 0 ? ' NO-CONTROL' : ''}` : 'control=n/a';
    console.log(`${verdict.padEnd(5)} ${spec.strength.padEnd(6)} release=${String(found.length).padEnd(4)} ${control_text.padEnd(22)} ${JSON.stringify(spec.term)}`);
    if (found.length > 0) {
      const shown = found.slice(0, MAX_OFFSETS_SHOWN).join(', ');
      console.log(`      offsets: ${shown}${found.length > MAX_OFFSETS_SHOWN ? `, ... (${found.length - MAX_OFFSETS_SHOWN} more)` : ''}`);
      if (spec.note) console.log(`      note: ${spec.note}`);
    }
  }
  console.log('');
  console.log(`failing terms found in the release bundle: ${failures}`);
  if (failures > 0) {
    console.log('RESULT: FAIL');
    return 1;
  }
  if (control && strongInControl === 0) {
    console.log('RESULT: NOT TRUSTED (the control bundle holds none of the strong terms, so it proves nothing)');
    return 3;
  }
  console.log('RESULT: PASS');
  return 0;
}

process.exitCode = main(process.argv);
