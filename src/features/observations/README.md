# Observation UI data foundation (F2.1)

A small, typed, testable data layer that future Observation screens (History,
Observation Details, Drafts, Sync Center, photo evidence) will read through. It
follows the same pattern as the Home data layer (`src/features/home/`):
view types, a port, an `unavailable` default, and a development-only sample.

## What F2.1 provides

| File | Purpose |
|---|---|
| `types.ts` | UI view types (`ObservationSummary`, `ObservationDetails`, `PhotoEvidence`, `DraftDisplay`, `SyncQueueDisplay`) and the two result types (`ObservationListResult`, `ObservationDetailResult`). |
| `repositories.ts` | Three read-only ports (`ObservationHistoryRepository`, `DraftRepository`, `SyncQueueRepository`), the `unavailable` defaults, and `getObservationRepositories()` / `setObservationRepositories()`. |
| `mock/sampleObservations.ts` | Development-only, in-memory, clearly labelled sample data, in five scenarios (`loaded`, `empty`, `cached`, `error`, `unavailable`). |
| `__tests__/observations.test.ts` | Tests for the above, including the scope and safety rules. |

## Data-access hooks (F2.2)

`hooks.ts` adds read-only React hooks over the ports, in the same shape as
`useHomeSummary`: each returns `{ result, reload }`, where `result` is
`{ kind: 'loading' }` while the request is pending and then exactly what the
repository answered (no mapping). `unavailable` is never turned into an empty
list or into `notFound`; a rejecting or throwing repository becomes `error`.

| Hook | Port method |
|---|---|
| `useObservationHistory()` | `history.listObservations()` |
| `useObservationDetails(observationId)` | `history.getObservation(id)` |
| `useObservationDrafts()` | `drafts.listDrafts()` |
| `useObservationDraftDetails(draftId)` | `drafts.getDraft(id)` |
| `useObservationSyncQueue()` | `syncQueue.listQueue()` |
| `useObservationSyncQueueItem(itemId)` | `syncQueue.getQueueItem(id)` |

A request runs on mount, when the id changes and on `reload`. A superseded or
unmounted request is ignored. The registry has no subscription, so a repository
registered later is used by the next request (reload, new id, or new mount).
Hooks never import or install the sample data.

## Observation History screen (F2.3)

`screens/ObservationHistoryScreen.tsx` is the first screen on this layer. It is
shown by the EXISTING `History` route (More > History); no route was added. It
reads only `useObservationHistory()` and shows loading, loaded, empty, cached
(saved-data banner), unavailable (not the empty state) and error (Try again via
`reload`). Records are plain content: there is no Observation Details route, so
nothing navigates. Upload and review labels are separate neutral chips.

## Development-only preview (F2.4)

In a development build the History screen shows a compact, collapsible "DEV"
panel (dashed amber frame, English only) with the five sample scenarios:
loaded, empty, cached, error, unavailable. Choosing one calls
`setObservationPreviewScenario` (in `mock/sampleObservations.ts`), which
registers the sample set through the normal registry, and the screen then calls
the hook's `reload`, so no earlier answer stays on screen. **Unavailable**
restores the original default (`setObservationRepositories(null)`).

Safeguards: the screen loads `screens/ObservationPreviewPanel.tsx` only through
a `require` inside an `__DEV__` check, so a release bundle contains neither the
panel nor the sample data (checked with a release bundle); the panel and the
setter both refuse when `__DEV__` is false; nothing installs the sample at
startup; and the preview never replaces a source that is already registered, it
hides instead. Nothing is saved, and nothing here touches storage, the network
or any global store.

## Capture foundation (F3.1)

`capture/` holds the in-memory foundation for the future Observation Capture
screens. It has **no UI, no route, no device access and no persistence**, and
nothing imports it yet.

| File | Purpose |
|---|---|
| `capture/session.ts` | The in-memory session model: step (`start`, `location`, `photos`, `details`, `review`), lifecycle (`idle`, `active`, `discarded`), and the location, camera, photo and photo-check states. |
| `capture/captureReducer.ts` | A pure `(state, action) => state` reducer (works with `useReducer`; not a global store). `applyCaptureAction` also reports why an action was rejected. |
| `capture/ports.ts` | `LocationPort`, `CameraPort`, `PhotoCheckPort`, their result types, the `unavailable` defaults, and `getCapturePorts` / `setCapturePorts`. |

**It is not a data model.** The session is UI coordination only: it is not an
observation, a DTO, a schema or an API contract, and it defines no observation
field, status vocabulary, catalogue, validation rule, threshold, timeout or photo
limit. The session id is in-memory identity, not an observation id or an
idempotency key. Nothing survives leaving the screen, closing the app or a
restart, and it must never be presented as saved, a draft or offline capture.

**Supported transitions.** `start` (from `idle` or `discarded`); `goToStep` to a
NEIGHBOURING step only; capability changes (`locationChanged`, `cameraChanged`)
that never touch photos; `photoAdded`, `photoReplaced` (retake, in place),
`photoRemoved`; `photoCheckChanged`; `discard`; `reset`. **Deliberately
unsupported (rejected, state unchanged):** skipping steps, any change without an
active session, a second `start`, duplicate photo ids, unknown photos, and every
business rule (no minimum or maximum photos, no required location, no "complete").

**Ports and answers.** Every port result keeps `unavailable` (no implementation in
this build, the default), `permissionDenied`, `deviceUnavailable` and `failed`
apart, and none of them is the valid empty state ("no photos yet"). The defaults
answer `unavailable` everywhere and never return a position, photo or report. The
photo check is a technical check of a photo only; it has nothing to do with the
removed Task Checklist, and its outcome and guidance are opaque display text.

**Not decided (pending):** the field-level model and the comparison with
requirements v1.8, the photo-check outcome vocabulary and criteria, GPS accuracy
and timeout, photo limits, whether every capture has every step, and persistence.
No development fake exists in production code; tests use test-local fakes.

## Capture UI shell (F3.2)

The Capture tab and the four EXISTING capture routes now show the wizard shell, on
the F3.1 foundation. No route was added.

- **Capture tab** (`features/capture/screens/CaptureScreen.tsx`): the Start content.
  An independent observation is Specialized Tea Leaf Capture only, so there is no
  capture-mode choice. "Start observation" begins an in-memory session and opens
  `CaptureLocation`; with a session already in progress it offers Continue and
  Discard instead.
- **Routes** (`screens/CaptureStepScreens.tsx`): `CaptureLocation`,
  `CapturePhotos`, `CaptureDetails`, `CaptureReview`, each with its existing title,
  a stepper ("Step N of 6 · Name"), honest capability notices, and Next/Back to the
  neighbouring step. Nothing is required to move on.
- **Shared pieces** (`screens/captureWizard.tsx`): the stepper, the capability
  notice, the layout and the step-sync hook (Back keeps the session in step).
- **Session holder** (`capture/useCaptureSession.ts`): a small module-level holder
  around the F3.1 reducer, read with `useSyncExternalStore`. It is in memory only,
  feature-local, and adds no library. It supplies the session id
  (`capture-session-N`, not an observation id) and the time; the reducer is
  unchanged.

**Honest by design.** Nothing is saved, nothing is submitted, and location, camera,
photos, checks and saving are not available in this version; every step says so.
The Figma "Saved as you go" banner is NOT used because it would be untrue. A valid
empty photo list is shown separately from the camera notice, and unavailable,
refused, device-unavailable and failed are described differently.

**Known differences from Figma.** The Figma scope summary is not shown. The route
title "Review & save" is the existing one even though saving is not available yet.

### Six-step wizard (F3.2-R2)

The journey has the six logical steps of requirements v1.8 (section 9.1):
`start`, `location`, `photos`, `details` (Disease & Symptoms), `validation`,
`review` (Review & Submit) (`CAPTURE_STEPS` in `capture/session.ts`). The stepper
derives its count and progress from that list.

| Step | Where it is shown |
|---|---|
| 1 Start | the Capture tab |
| 2 Location | route `CaptureLocation` |
| 3 Photos | route `CapturePhotos` |
| 4 Disease & Symptoms | route `CaptureDetails` |
| 5 Validation | route `CaptureReview`, internal view |
| 6 Review & Submit | route `CaptureReview`, internal view |

No route was added or renamed. Validation and Review & Submit are separate steps
and separate views: Continue and Back between them change only the session step
(no navigation), so the route is never left. Validation says plainly that no
validation rules are available: nothing is checked, and nothing is marked valid,
complete or duplicate. Review & Submit says that draft saving and submitting are
not available and that nothing is saved.

**System Back.** On the Review & Submit view, a Back press (the App Bar, the
footer, the Android system button or the iOS swipe all arrive as `GO_BACK` or
`POP`) is cancelled in `beforeRemove` and moves to Validation. Back on Validation
leaves the route for Disease & Symptoms. Only the screen being removed is asked,
so a blurred or unmounted screen never consumes Back, other removals such as
Discard returning to the Capture tab (`popTo`, so no second tab stack is pushed)
are left alone, and the listener is removed when the view changes or the screen
unmounts.

The Start content states the approved purpose, "Record a suspected tea-leaf disease
observation.": an independent disease observation that opens Specialized Tea Leaf
Capture, with no capture-mode choice and no task link.

## What is intentionally NOT implemented

- Screens, hooks, navigation routes or route params (every new route needs
  separate owner approval).
- Any write: saving, deleting, submitting, retrying or syncing. Their rules are
  pending, so the ports are read-only.
- Storage of any kind (no SQLite/SQLCipher, no key-value store, no files), network
  or backend calls, camera, GPS, maps, or new dependencies.
- Any status vocabulary, tenant/company/hierarchy model, task or checklist model.
  (Task Checklist was removed in Requirements v1.8 and must not be reintroduced.)

## How the ports are meant to be consumed later

A screen (through a small hook, like `useHomeSummary`) calls
`getObservationRepositories().history.listObservations()` and handles each result:

- `loaded`: show the items. An empty list is a real answer: show the empty state.
- `cached`: show the items as saved data, with `lastRefreshed` as supplied.
- `unavailable`: no source exists in this build. Say so. **Never** show the empty
  state for it: unavailable does not mean "no records".
- `error`: a source exists but failed: show the error state with a retry.
- Detail answers add `notFound` (the source looked and has no such record for
  this worker).

Repositories answer only for the signed-in worker and take no worker, company or
scope argument; a detail method takes an opaque id and nothing else.

Production code never imports `mock/`. A real adapter (built on an approved
contract and an approved storage decision) is registered with
`setObservationRepositories`; until then everything is `unavailable`.

## Why these are not database schemas or API contracts

The types describe what a screen displays, not what is stored or sent. They have
no server ids, database keys, field names for the wire, tenant data or status
values; identifiers are opaque strings, statuses are plain display labels, and
times and places are pre-formatted text. The real storage schema and the Capture
API are separate decisions that must not be inferred from this folder.

## Pending team approval (not decided here)

- Observation and sync/queue status vocabularies, and how Upload Status and
  Review Status are exposed (they are kept as separate display labels).
- Draft step model and resume behaviour.
- Location, revision/history and duplicate-flag fields.
- Photo evidence fields (quality-check outcome, upload state) and where a photo
  is loaded from.
- Whether retry/sync/delete are actions on these repositories or separate
  services, and their idempotency and conflict rules.
- The tenant (company) model, the storage schema and the Capture API contract.
- Whether the sample data may later be selected by a dev-only installer outside
  this folder (nothing calls `installSampleObservationRepositories` yet).
