# Project rules

- **Tests, docs, fixtures and commit messages use only synthetic coordinates, place names and road numbers.** Never paste a real recorded
  location (from a device test, a log or a screenshot) anywhere in the repository. Use obviously made-up values (for example a point
  in the sea or a named test fixture). Run the secrets/privacy scan before each commit. (Rule added 2026-11-23 after real coordinates
  reached a local commit and had to be removed and purged from the Git object store.)
- This repository is the source of truth; `C:\TLB` is only a build mirror (`scripts/sync-to-tlb.ps1`). No push without the owner's approval.
- Do not commit secrets, `.env`, keystores, screenshots, logcat or device evidence.
