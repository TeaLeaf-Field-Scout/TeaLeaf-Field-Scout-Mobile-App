# Phase 2E: synthetic decoder device trial harness

A separate, removable test app that runs the production Layout C decoder (`src/features/observations/nearby/layoutC`)
under React Native + Hermes on a device, with **synthetic data only**. It does not mount the TeaLeaf application, its
database or any service, and it is not connected to the Location screen. **A passing build is not a passing device trial.**

## What is here

| File | Role |
|---|---|
| `index.js` | The separate entry. Registers `TrialEntry` under the native shell's component name. |
| `TrialEntry.tsx` | Buttons (Run all, one per scenario), status, JS counter and native spinner. |
| `runner.ts` | Runs one scenario at a time; logs JSON lines behind `PHASE2E_TRIAL`. |
| `scenarios.ts` | The 19 scenario definitions and their expected outcomes. |
| `synthetic.ts` | Builds the synthetic cells on the device, plus an independent digest of what they contain. |
| `measure.ts` | Hermes heap statistics, timing summary, JS-thread block monitor. |
| `metro.config.js` | Metro config for debug trial builds (rewrites `/index.bundle` to the trial entry). |
| `android/trial.init.gradle` | Gradle init script: separate application ID and build directory. Used only with `-I`. |
| `scripts/sample-memory.sh` | Samples Android process memory with ADB, from outside the app. |
| `__tests__/decoderTrial.test.ts` | Node-side checks (not a device result). |

Nothing in the repository outside this folder was changed for the harness. To remove it, delete `src/dev/decoderTrial/`.

## Isolation

* Application ID `com.tealeaf.fieldscout.trial`; the TeaLeaf app is `com.tealeaf.fieldscout` and is never touched. Its data lives
  in its own sandbox and is not read or removed by anything here.
* Build outputs go to `android/app/build/trial`, not `android/app/build`.
* The existing `index.js`, `metro.config.js`, `android/app/build.gradle` and signing configuration are unchanged. The release
  build uses the existing debug keystore, exactly as the app's own release build type does.

## Build (release, for measurements)

PowerShell, using the `C:\TLFS-Frontend` junction:

```powershell
cd C:\TLFS-Frontend\android
$env:ENTRY_FILE = 'src/dev/decoderTrial/index.js'
.\gradlew.bat -I ..\src\dev\decoderTrial\android\trial.init.gradle :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
# APK: C:\TLFS-Frontend\android\app\build\trial\outputs\apk\release\app-release.apk
```

Debug build (functional checks only; slower and different memory behaviour, never use its numbers for acceptance):

```powershell
$env:ENTRY_FILE = 'src/dev/decoderTrial/index.js'
.\gradlew.bat -I ..\src\dev\decoderTrial\android\trial.init.gradle :app:assembleDebug -PreactNativeArchitectures=arm64-v8a
cd C:\TLFS-Frontend
npx react-native start --port 8082 --config src/dev/decoderTrial/metro.config.js   # then: adb reverse tcp:8082 tcp:8082
```

## ADB commands (trial app only)

```bash
D=9LHQB6S4XGKFMRXG                       # the Redmi 13C serial seen on this machine
APK=C:/TLFS-Frontend/android/app/build/trial/outputs/apk/release/app-release.apk

adb -s $D install -r $APK                # installs/updates ONLY com.tealeaf.fieldscout.trial
adb -s $D shell pm list packages | grep tealeaf          # both packages should be listed
adb -s $D shell am start -n com.tealeaf.fieldscout.trial/com.tealeaf.fieldscout.MainActivity
adb -s $D logcat -c                      # clear, then collect only the trial lines:
adb -s $D logcat -v time ReactNativeJS:I '*:S' | grep PHASE2E_TRIAL > trial-log.txt
adb -s $D shell dumpsys meminfo com.tealeaf.fieldscout.trial
adb -s $D shell dumpsys activity exit-info com.tealeaf.fieldscout.trial    # why the process last died
adb -s $D shell am force-stop com.tealeaf.fieldscout.trial                 # stop between scenarios for a clean process
bash src/dev/decoderTrial/scripts/sample-memory.sh 1 trial-memory.csv      # process memory, device clock
adb -s $D uninstall com.tealeaf.fieldscout.trial                           # removes ONLY the trial app
```

Never run `adb uninstall com.tealeaf.fieldscout` and never `pm clear` the TeaLeaf package.

## Reading the results

Each line is `PHASE2E_TRIAL {json}`. Events: `startup` (build type and what the engine exposes), `scenario_start` (logged
**before** the input is built: after a crash, the last `scenario_start` without a `result` is the culprit), `checkpoint`
(before/after a scenario, with a settle window so the sampler can read stable process memory), `progress`,
`repeat_samples` (per-run durations and Hermes statistics), `result`, `run_all_start`/`run_all_end`.

Keep three kinds of figure apart:

1. **Hermes / JavaScript heap**: the `hermes*` fields of `result` and `checkpoint`, from `HermesInternal.getInstrumentedStats()`.
   Only what the engine exposes is present; `startup.engine` states what is available.
2. **Android process memory**: PSS, Java heap, native heap and peak resident size from `sample-memory.sh` /
   `dumpsys meminfo`. These are not readable from JavaScript and are never mixed into the Hermes fields.
3. **Estimates**: none are produced by this harness.

`dev: true` in a result means a debug build; do not use its timings or memory for acceptance.

## Provisional targets (trial evaluation only, not final guarantees)

V18 decode under 1 s; longest synchronous block under 2 s; peak Android PSS under 400 MiB; no sustained memory growth across
repeated runs; zero crashes or ANRs. `withinProvisionalTargets` in each result covers the first two; the others are judged from
the sampler output. Missed targets are reported as they are; the production limits are not changed to force a pass.

## Scenarios

A V18 (100,000 point records; this is also the record-count cap). B1/B2: 100,000 named line records, one larger than the
4 MiB cap (expected: controlled `LIMIT_EXCEEDED`), one that fits. C1/C2: G01 (1,000,000 vertices) and G02 (65,535 rings) at the
cap (expected: accepted) and cap plus one (expected: `LIMIT_EXCEEDED`). D: V18 repeated 50 and 200 times. E: truncated, empty,
bad magic, flipped version bit, reserved bit, trailing byte, 65,536-byte name, exactly 4 MiB (accepted) and 4 MiB plus one byte
(`LIMIT_EXCEEDED`). Expected outcomes come from the specification and the provisional limits, not from an assumption that
everything succeeds.

For the cleanest process memory run one scenario per app start (`force-stop` between them). "Run all" is also available; its
later scenarios then start from a process that earlier ones have already grown.
