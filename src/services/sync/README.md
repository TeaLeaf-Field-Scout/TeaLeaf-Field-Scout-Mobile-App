# sync

`submissionStore.ts` holds the submission queue behind the `SubmissionStore` interface: append-only revisions, version + 1 for
a correction, one idempotency key per revision, and the queue states (`queued`, `uploading`, `uploaded`, `failed`).

- **Debug builds:** an in-memory store. Everything is lost when the app closes.
- **Release builds:** `unavailable`.
- **Nothing is sent.** There is no transport, retry timer or background work. Those depend on approved Capture API contracts.
- **Nothing is saved.** The local database ([design](../../../docs/LOCAL_DB_DESIGN.md)) is not used here.
