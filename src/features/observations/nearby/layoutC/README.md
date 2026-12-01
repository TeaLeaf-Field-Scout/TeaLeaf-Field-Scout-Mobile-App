# Layout C v2 decoder (Phase 2B)

A pure TypeScript decoder for the compact per-cell binary files of the TeaLeaf OSM "Layout C" format, **format version 2**
(specification 1.3, candidate revision rev2.2). It is **not wired into the application**: no screen, session or service imports
it, and it never reads a file or the network. It decodes bytes it is given.

## Data and licensing

- **Synthetic data only.** This folder, `../fixtures/` and `../testing/` contain no OpenStreetMap data, no real names, coordinates,
  ids or geometries. The tests use synthetic vectors only.
- OpenStreetMap-derived data (ODbL) is under legal review. Real cells and the real manifest must not be added here, copied into the
  repository, bundled, or used in tests, builds or demos until that review allows it.

## Status of the limits and of the evidence

- The five resource limits in `limits.ts` (4 MiB cell, 100,000 records, 1,000,000 vertices per ring, 65,535 rings, 65,535 string
  bytes) are **PROVISIONAL**. They are not format constraints and have **not** been validated on the Redmi 13C. Do not raise them silently.
- All tests run in Node (V8) under Jest. **Nothing here has been run on Hermes or on a phone.** Memory figures in the planning
  documents are estimates, not measurements, and the decoder is not claimed safe on the device.

## Modules

| File | Role |
|---|---|
| `errors.ts` | the 18 stable error codes, the result type and the internal failure signal (no messages, no names) |
| `limits.ts` | the PROVISIONAL limits (injectable per call) and the structural bounds derived from the format |
| `reader.ts` | the bounded byte reader: strict varint (at most 8 bytes, minimal, at most 2^53 - 1), zigzag, bounded strings |
| `utf8.ts` | hand-written strict UTF-8 (no `TextDecoder`) |
| `manifest.ts` | manifest validation in the specified order; unknown fields are rejected; the narrow `{classes, subs}` context |
| `cellKey.ts` | `floorDiv(roundHalfAwayFromZero(deg * 100000), 10000)`, key parsing, cell origin, cell selection |
| `types.ts` | the decoded record and geometry types |
| `decodeCell.ts` | the one-pass, fail-closed, all-or-nothing cell decoder |
| `cellSource.ts` | the `CellSource` interface, an in-memory source and `createCellLoader` |
| `index.ts` | the public barrel |

## Decoded geometry

One flat `Int32Array` per record: `coords` holds every vertex of every ring back to back, x and y interleaved, in absolute quanta
of 1e-5 degree; `ringOffsets` (ringCount + 1 entries, vertex indices) marks the rings (the first ring of a polygon is the outer ring;
rings are stored open). A point is `[0, 1]`, a line `[0, n]`. Treat the arrays as read-only.

## Behaviour in brief

- **Strict, fail-closed, all-or-nothing:** any error discards the whole cell; a partial result is never returned. Errors carry a code,
  a byte offset and a record index, never a feature name.
- **Loader (`createCellLoader(manifestInput, source, options?)`):** validates the manifest first (`INVALID_MANIFEST`,
  `UNSUPPORTED_VERSION`) and returns a loader or that error. `load(coord)` gives `records`, `empty`, `unavailable` or `error`.
  An unlisted cell expects 0 records; a listed cell whose file is missing, or a source that fails, is `unavailable` (the decoder is
  not called). The loader passes the decoder only `{classes, subs}` and a plain `expectedCount`; the decoder checks the count right
  after it reads and bounds the record count, before any record, which preserves the specified error precedence.
- **Allocation:** every array is allocated only after the cap and the structural bound have passed, so a rejected input allocates
  no geometry. A single ring is allocated exactly; a polygon with several rings grows by doubling, never beyond the structural
  bound, and is trimmed once.
- **Iterative:** loops only; no recursion; no spread-argument calls.

## Not in this folder

No `Buffer`, `BigInt`, `TextDecoder`, `TextEncoder`, `fetch`, file access or React Native import is used in production code
(a guard test enforces this). Tests and helpers live in `__tests__/` and `../testing/`; the synthetic fixtures are in `../fixtures/`.
