# Testing notes

## Jest default timeout is 15 s (was 5 s)

`jest.config.js` sets `testTimeout: 15000`. The occasional failure of the FIRST test in a suite ("Exceeded timeout of 5000 ms") was a
cold-render timeout under load: the first render of a heavy screen compiles and loads many modules, and on a busy machine (full
parallel run, build running) it can pass 5 s. No test logic was changed. A real hang still fails, only after 15 s.

## Test data

Coordinates, place names and road numbers in tests and docs must be synthetic (see `CLAUDE.md`).
