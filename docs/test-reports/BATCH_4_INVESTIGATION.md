# Batch 4 — Preferences & UI Quality Investigation (INVESTIGATION ONLY)

Date: 2026-11-22 · App `.c68` · Working dir `C:\TLB`
Method: read-only source, test, translation and report review plus a translation script run from the scratchpad (nothing written to the project). No device interaction, no screenshots, no Metro/ADB action, no source or test edits. The only file created is this report.
Evidence from earlier device runs (Batches 2 and 3) is cited as such; nothing in this batch was newly verified on the device. Anything marked UNVERIFIED needs a device check in an approved later step.

Line numbers refer to `C:\TLB\src` unless stated.

---

## 1. Executive summary

- The language preference works (Login, Home and Settings can change it, it updates the UI at once, and it works before sign-in and offline) but is **never remembered**: the app always starts in English. For a Sinhala or Tamil worker this means re-selecting the language on every launch, before sign-in.
- **Remember Me** keeps only a Worker ID, in memory only, and no password. It does not survive an app restart. It also remembers whatever is typed on every keystroke, even if sign-in fails or is never attempted, and the Profile then shows that text as "Signed in as". That is a misleading identity claim (BUG-16).
- Settings is honest: it contains only the language and says so. Profile, Security and Help are read-only/unavailable and labelled.
- Translations are structurally sound: 0 missing keys, 0 duplicates, 0 empty values, no user-visible hardcoded strings outside DEV-only panels. Wording problems remain: "Review & save" titles a screen where nothing can be saved, and some copy claims capabilities that do not exist (saved work, saved sign-in).
- **LogoutDialog hook audit: no source-level defect.** All hooks run unconditionally in a fixed order. The Fast Refresh error is explained by hooks being added to a mounted component and did not recur after a restart.
- Nothing Critical was found. Two High items (language not remembered; the "Signed in as" claim), the rest Medium/Low.

## 2. Current application state

- Batches 1–3 accepted. 169 suites / 5,164 tests passing at the end of Batch 3 (not re-run here).
- All data shown on Home, Tasks, Profile and Sync Center is labelled sample or unavailable. There is no persistence layer; auth, tasks, history, drafts and sync are backend-dependent.
- Preferences available: language only (in memory).

## 3. Language preference findings

How it works: `store/appStore.ts:6-12` holds `language` in a zustand store (comment: "In-memory only: NOT persisted in Phase 1"); `app/providers/AppProviders.tsx:25` calls `i18n.changeLanguage(language)` when it changes; `i18n/index.ts:11,22` starts in `DEFAULT_LANGUAGE` with `fallbackLng` English. Selectors: Login (`features/auth/screens/LoginScreen.tsx:70,340` via `LanguageSheet`), Home app bar (`features/home/screens/HomeScreen.tsx:133,238`), Settings radios (`features/settings/screens/SettingsScreen.tsx:20-34`). Language names are not translated (`components/common/languageOptions.ts`), so a worker can always find their language.

| ID | Sev | Finding |
|---|---|---|
| BUG-17 (details in §10) | High | Language is not persisted; resets to English each launch. |
| UI-01 | Low | The selector exists only on Login, Home and Settings. Tasks, Capture, Map, More, Profile have no shortcut (they can change it through More → Settings). Acceptable; a design decision. |
| UI-02 | Low | Settings states the limit honestly ("isn't remembered after the app closes yet"), but Login and Home give no such hint. |

Verified (earlier device runs): changing language updates the UI in place; works signed out; works with no extra network (resources are bundled). Not verified here: crash-free switching on every screen (UNVERIFIED; `homeLanguage.test.tsx`, `languageSelector.test.tsx` and `localeParity.test.ts` cover part of it).
Sinhala/Tamil overflow: **UNVERIFIED on the device** (no device access this batch). Source facts: only the three photo-quality headers use `wrapTitle` (`components/navigation/AppBar.tsx:26-29,80`); every other App Bar title is single-line and truncates; 90 si/ta strings are more than 1.6× the English length (worst: `photoQuality.checking.spinner` ta 35 vs 15 characters, `home.offlineTitle` ta 30 vs 14).

## 4. Remember Me findings

Source: `features/auth/authStore.ts:20-53`, `features/auth/screens/LoginScreen.tsx:73-80,168-171,205-215`, `features/profile/screens/ProfileScreen.tsx:52,63-64`, `i18n/locales/en.json:349-350`.

- The checkbox stores **only a Worker ID string**; no password (the password is cleared after use, `LoginScreen.tsx:127-129`) and no token. Storage is the in-memory store, so it is gone when the app closes. Not secure storage; nothing is written to disk. Security risk is low today; if persisted later it needs the Keychain rules.
- Label "Remember me" suggests it survives restarts; the helper "Keep my Worker ID while using the app" is accurate. Restart behaviour: **does not survive** (by source; not re-run).
- The ID is saved on every keystroke while the box is ticked (`LoginScreen.tsx:168-171`) and when the box is ticked (`:213`), not when sign-in succeeds. A mistyped or rejected ID is "remembered".
- The Profile reads this value as "Signed in as" (`ProfileScreen.tsx:52,63`). The demo sign-in accepts any input, so the shown name is just what was typed.
- Sign-out does not clear it (intended for "remember"), so the next worker on a shared phone sees the previous Worker ID pre-filled. Product decision.
- It is a frontend/demo implementation: the demo adapter (`dev/auth/demoAuthAdapter.ts`) accepts any input.

## 5. Profile and settings findings

Screens: More (`features/more/screens/MoreScreen.tsx`), Settings, Security, Help & about, Profile, Change password, Storage & network help.

| Item | State |
|---|---|
| Language | Functional (in memory) |
| Other settings | None; screen says "No other settings yet" (honest) |
| Security: session | Static "Active on this device" (true) |
| Security: offline unlock | "Not available" (honest) |
| Security: change password | UI only; adapter answers "unavailable"; screen says so |
| Sign out | Functional (shared dialog, Batch 3) |
| Profile identity / role | Worker = remembered text (see BUG-16); role "Not available" |
| Profile scope, unsent | Sample data, labelled |
| Duplicates | Change password and Storage help appear in both Profile and Security/Help (Change password twice, Storage help twice): consistent targets, low severity (UI-05) |

Language preference appears in Settings and the Home bar, not on Profile (no duplication problem).

## 6. UI quality findings (source-based; device behaviour UNVERIFIED unless stated)

| ID | Sev | Finding |
|---|---|---|
| UI-03 | Medium | Capture start: the Start button sits below the long "What you'll do" card and the "Not saved" notice, so it needs a scroll on the Redmi 13C (**seen on the device in Batch 3**). The primary action is not visible on first view. |
| UI-04 | Low | Titles are inconsistent: More row "History" opens a screen titled "Observation History" (`en.json:462`, `ObservationHistoryScreen.tsx:112`); Tasks tab "My Tasks" opens "Task"; the wizard step 4 route key says "Details" while the stepper says "Disease & Symptoms". |
| UI-05 | Low | Duplicate entry points: Change password (Profile and Security), Storage & network help (Profile and Help & about), Sign out (Home, Profile, Security). All consistent, shared dialog. |
| UI-06 | Medium | The App Bar title is single-line with an ellipsis everywhere except three photo-quality screens; longer Sinhala/Tamil titles (e.g. "Storage & network help") may truncate. Full title is the accessibility label. UNVERIFIED. |
| UI-07 | Low | Back at the Home root exits the app; no exit confirmation. The app has no `BackHandler` code; modals use `onRequestClose` (10 modals), which behaves consistently. |
| UI-08 | Low | Loading indicators: Spinner component used by Tasks/History/Home skeletons; consistent by source, not verified visually. |
| UI-09 | Low | Dead end: Task Details has no onward action (by decision, Batch 3). Not a defect. |

Keyboard covering controls: the Login form is handled by `components/layout/Screen.tsx` (`keyboardOverlap`, `KEYBOARD_GAP`); it worked in Batch 3's portrait sign-in. In landscape the form was hidden behind the keyboard (observed in Batch 3 when the phone rotated; auto-rotate was on). Orientation is not locked (UI-10, Medium: landscape makes the Login and Capture forms hard to use; needs a product decision on locking portrait).

## 7. Translation audit findings

Script results over `src/i18n/locales`:
- Keys: 697 in each language; **0 missing, 0 extra, 0 duplicate keys, 0 empty values, 0 placeholder mismatches** (also enforced by `localeParity.test.ts`).
- Statically used keys: 484, none missing in English. 32 dynamic key patterns (for example `photoQuality.confirm.${kind}.*`, `details.errors.${reason}`) cannot be checked statically; they rely on the parity test.
- Fallback: `fallbackLng: 'en'` (`i18n/index.ts:23`); missing keys would show English silently and no test fails on a runtime miss other than parity.
- Identical to English in si and ta: `profile.unsentValue`, `photoQuality.checking.rowLabel`, `camera.hdChip`, `camera.zoomOption`, `details.review.percent` (numbers/units/placeholders; fine). `meta.reviewStatus` is English-only on purpose (a developer note).
- Hardcoded user-visible strings: **none in release code.** Hits are in `src/dev/**` (debug panels) and `ObservationPreviewPanel.tsx:70,92` ("Developer preview of sample data", "Preview scenario"), which is `__DEV__`-only.
- Potentially dead keys: about 126 English keys are not referenced by any static `t('…')` call or dynamic prefix (for example `capture.introTitle`, `capture.takePhoto`, `routes.captureLocation`, `tasks.notConnected`, `more.language`, `auth.verify.pausedTitle`). Some may be used through variables; needs a manual pass before removal (UI-11, Low).
- Wording problems (English source, flows into si/ta):
  - `routes.captureReview` = "Review & save" (`en.json:29`): the Review/Validation bar title promises saving, but nothing can be saved (BUG-18, Medium).
  - `auth.splash.errorBody` = "…Your saved work is not affected" (`en.json:330`): there is no saved work (BUG-19, Medium).
  - `auth.login.offlineBody` = "You can unlock with your saved sign-in on this device if offline unlock is still valid" (`en.json:363`) while Profile/Security say offline unlock is not available (BUG-19, Medium; the offline Login state cannot appear on a real device today because connectivity is unknown).
  - `profile.logoutBody` "does not delete drafts or unsent records" (known; deferred from Batch 2).
- Translations needing native-speaker review: **all Sinhala and Tamil strings are provisional** (`meta.reviewStatus`). Priority: Batch 3 strings (`profile.logoutActive*`, `logoutDiscard*`, `logoutContinue`, `workerUnavailable`, `tasks.statusNotAvailable`), Batch 1–2 strings (`photoQuality.*`, `camera.*`, `profile.unsent*`, `drafts.*`, `sync.*`) and technical terms such as "Worker ID", "Sync", "GPS" and "Drafts". No translations were rewritten.

## 8. Accessibility findings

- Touch targets: App Bar actions are 48 dp (`APP_BAR_ACTION_SIZE`), tab items have `TAB_ITEM_MIN_HEIGHT`, buttons and rows measured ≥ 78 px tall in earlier device dumps. Smallest controls (checkbox rows, chips) were not measured this batch (UNVERIFIED).
- Labels: icon-only controls (language, profile, logout, back, close) have accessibility labels from translations; App Bar titles use `accessibilityRole="header"`. Sample-data and unavailable values carry text, not colour alone.
- Text scaling: `maxFontSizeMultiplier` is capped only on the brand wordmark (`BrandWordmark.tsx:48,66`); everything else scales with the system font size. Large font sizes with Sinhala/Tamil may break fixed-height pieces; UNVERIFIED (needs a device test with font scale changed, which is a settings change and was not authorised).
- Colour contrast: secondary text uses `neutral700`; no computed contrast check exists in the tests (`tokens.test.ts` covers values only) (UI-12, Low).
- Android back: handled by React Navigation and modal `onRequestClose`; no custom handlers.
- Screen reader: not exercised on the device this or earlier batches (TalkBack never used). Recommended as a Batch 4 device step.

## 9. Batch 3 `LogoutDialog` hook-order audit (read-only)

File `features/profile/components/LogoutDialog.tsx`. Hook order in the function body (lines 44-80): `useTranslation`, `useAuthStore`, `useRef`, `useState` (failed), `useState` (confirmingDiscard), `useCaptureState()` (a `useSyncExternalStore` hook), `useEffect`. All are at the top level, before any condition, early return or JSX; `unsentLineText(t, unsent)` is a plain function, not a hook. Conditional rendering happens only in the returned JSX (`activeObservation ? … : …`), which does not affect hook order. There is no early return. **No Rules-of-Hooks violation exists in the source.**

Cause of the logged error: the Batch 3 edit added `useState` and `useCaptureState` to a component already mounted in the running app (Home). Fast Refresh keeps the old hook list for a mounted component, which produces "Should have a queue… calling Hooks conditionally". After a full restart there were no JS errors and the dialog worked on Home, Profile and Security (Batch 3 device report). Conclusion: a development-only hot-reload artifact, not a persistent defect.

Active-session sequencing (`:61-75`): `signOut()` runs first; only if it does not throw is `discardCaptureSession()` called; a throw keeps the session and shows the failure message. After `signOut()` sets `signedIn=false`, the navigator unmounts the signed-in screens and the dialog; the discard runs synchronously in the same call, so it still executes. The discard triggers the existing photo cleanup watcher (`features/observations/camera/cameraCaptureSink.ts:270`), the same path as the normal Discard. No unwanted data loss: the loss is the intended, confirmed discard. Residual watch item: the discard after sign-out runs while the component is unmounting (works in tests and on the device with no photos; **not device-tested with photos in the session**, because photo capture was out of scope). Recommend one approved device test with a staged photo before relying on it (WATCH-1).

## 10. Confirmed bugs

| ID | Sev | Description | Evidence (file:line) | Expected | Actual | Fix | Risk | Frontend-only? |
|---|---|---|---|---|---|---|---|---|
| BUG-16 | High | Profile "Signed in as" shows the remembered text, not an authenticated identity; a rejected or mistyped ID is saved on each keystroke | `ProfileScreen.tsx:52,63`; `LoginScreen.tsx:168-171,213`; `authStore.ts:50-54` | An identity is shown only if a service supplied it | Shows what was typed, once "Remember me" is ticked | Relabel the row ("Worker ID entered at sign-in") or hide it; save the ID only after a successful sign-in | Low | Yes |
| BUG-17 | High | Language is not remembered; app starts in English every launch | `store/appStore.ts:6-12`; `i18n/index.ts:11,22` | A worker's language persists across launches | Resets to English | Persist the language preference. **Needs a storage decision** (see §17): non-secret preference, but the project has no approved storage yet | Medium | Frontend, but needs an approved local store |
| BUG-18 | Medium | "Review & save" screen title promises saving that does not exist | `en.json:29`; `captureWizard.tsx` (`STEP_TITLE_KEYS`) | Title matches what happens ("Review") | Says "Review & save" | Change the string in all three languages | Low | Yes |
| BUG-19 | Medium | Copy claims capabilities that do not exist: "Your saved work is not affected", "unlock with your saved sign-in" | `en.json:330,363`; `SplashScreen.tsx:207`; `LoginScreen.tsx:306` | Copy true to this version | Implies saved work/offline unlock | Reword (wording needs your approval; also review si/ta) | Low | Yes |
| BUG-20 | Medium | Start-observation button is below the fold on the Capture tab | `features/capture/screens/CaptureScreen.tsx:59-100` | Primary action visible without scrolling | Needs a scroll (device, Batch 3) | Move the action above the long card or pin it | Low-medium (touches the Capture start layout; not the wizard) | Yes |
| BUG-21 | Medium | Orientation is not locked; landscape hides the Login form behind the keyboard | Batch 3 device observation; no orientation lock in `android/app/src/main/AndroidManifest.xml` (not edited) | Usable layout or portrait lock | Form hidden in landscape | Product decision; a lock needs a native manifest change (not allowed without approval) | Medium | No (native change) |

## 11. Potential improvements

| ID | Sev | Item |
|---|---|---|
| UI-03 to UI-10 | see §6 | Layout/title/back items above |
| UI-11 | Low | Remove about 126 apparently unused translation keys after a manual check |
| UI-12 | Low | Add an automated contrast check for text/background tokens |
| UI-13 | Low | Sinhala/Tamil long strings: shorten or allow wrapping on the App Bar for the longest titles |
| UI-14 | Low | Add TalkBack and large-font passes to the device checklist |
| UI-15 | Low | Show a one-line "language not remembered yet" hint on Login/Home or hide it once persistence exists |
| WATCH-1 | Low | One approved device test of sign-out discard with a staged photo in the session |

## 12. Severity summary
Critical: none. High: BUG-16, BUG-17. Medium: BUG-18, BUG-19, BUG-20, BUG-21, UI-06, UI-10. Low: remaining UI items, WATCH-1.

## 13. Recommended Batch 4 implementation plan

1. **Stage A (copy and labels, frontend only):** BUG-18, BUG-19, BUG-16 (relabel or hide the identity row; save the Worker ID only after a successful sign-in), UI-04 titles.
2. **Stage B (layout):** BUG-20 (Capture start action visibility); UI-06/UI-13 longest Sinhala/Tamil App Bar titles after a device check.
3. **Stage C (persistence, after your decision):** BUG-17 language persistence on an approved, non-secret local store; Remember Me persistence only if you want it (Worker ID only, never the password).
4. **Stage D (verification):** device pass with Sinhala and Tamil on every screen, large font, TalkBack, WATCH-1.
5. **Deferred / decisions:** BUG-21 orientation, native-speaker review.

## 14. Files that would change per fix

| Fix | Files |
|---|---|
| BUG-16 | `features/profile/screens/ProfileScreen.tsx`, `features/auth/authStore.ts`, `features/auth/screens/LoginScreen.tsx`, `i18n/locales/*.json` |
| BUG-17 | `store/appStore.ts`, `i18n/index.ts`, `app/providers/AppProviders.tsx`, a new storage helper (storage package must be approved) |
| BUG-18/19 | `i18n/locales/en.json`, `si.json`, `ta.json` |
| BUG-20 | `features/capture/screens/CaptureScreen.tsx` |
| BUG-21 | `android/app/src/main/AndroidManifest.xml` (native; not without approval) |
| UI-04 | `i18n/locales/*.json`, possibly `routes.ts` |

## 15. Tests required per fix

- BUG-16: Profile shows no identity when none was authenticated; the Worker ID is stored only after a successful sign-in; failed sign-in stores nothing; existing `authLogin.test.tsx` remember tests (lines 296-324) updated.
- BUG-17: language survives a simulated restart (store re-hydrate); a missing or invalid stored value falls back to English; persistence failure does not crash; no secret stored.
- BUG-18/19: copy tests for en/si/ta; parity test stays green; a guard test that "save" claims do not appear on the Review route.
- BUG-20: Start action present and reachable without scroll in the rendered tree (layout test limited; device check required).
- All: full suite, `tsc`, ESLint, parity, staging SHA-256 unchanged.

## 16. Risks and dependencies

- BUG-17 depends on an approved storage mechanism (the project's rules restrict storage and the encrypted DB is blocked by the op-sqlite crash); a plain preferences store is not yet approved.
- Copy changes need native-speaker review before release.
- Capture start layout is close to the wizard; keep the change to the start screen only.
- Cannot verify Sinhala/Tamil layout without a device pass (not authorised in this batch).

## 17. Decisions needed from you

1. Persist language now? If yes, which approved store (a new dependency needs approval).
2. Remember Me: keep in-memory (relabel only), persist the Worker ID, or remove the feature until authentication exists?
3. Profile "Signed in as": hide until a real identity exists, or relabel it?
4. New wording for BUG-18/19 and the known `profile.logoutBody`/Storage Help items.
5. Orientation: lock to portrait (native change) or leave?
6. Capture start screen: move Start above the card, or pin it at the bottom?
7. Approve a device pass (Sinhala/Tamil, large font, TalkBack, sign-out discard with a photo) for the end of Batch 4.

## 18. Must remain unavailable until the backend exists

Real worker identity and role; authentication, offline unlock, password change and recovery; credential storage; server-backed preferences; task assignments and status; observation persistence and drafts; History; synchronization and Sync Center data; real connectivity status; division list. Sample and unavailable labelling must stay.

## 19. Tests and reports reviewed

Reports: Batches 1–3 reports. Tests relevant to this area: `localeParity.test.ts`, `homeLanguage.test.tsx`, `languageSelector.test.tsx`, `authLogin.test.tsx` (remember me), `authTranslations.test.ts`, `completedScreens.test.tsx` (Settings/Security/Help), `homeProfile.test.tsx`, `batch3Workflow.test.tsx`, `fonts.test.tsx`.
Gaps: no test that the language is applied on every screen after switching; no test for text scaling or long Sinhala/Tamil layout (layout cannot be checked by the React test renderer); the remember-me tests assert the current in-memory behaviour, not the "when is the ID saved" rule; several tests check source text with regular expressions (implementation details, for example the production-safety allow-lists) rather than user-visible behaviour; no accessibility tests beyond label presence. No failing tests are documented (last full run: 169/169 suites).

## 20. Confirmation
No file in the project was modified, created, deleted or moved; no dependency, Git, Metro, ADB or device action; no screenshots. Only this report was written.
