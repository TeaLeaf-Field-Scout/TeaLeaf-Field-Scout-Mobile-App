# Assignment contract: Field Worker app and supervisor web app

**Version 0.5 (draft), 2026-12-01.** Not yet agreed by the web side. Nothing in it is implemented by this document.

Marks used on every item:

| Mark | Meaning |
|---|---|
| CONFIRMED | Seen in the source PDFs named in the Source column ([section 2](#2-sources)). It describes a demonstration web build, not an agreed API |
| ASSUMED | Our default, stated in the item. "Owner ruling" marks a default the project owner has decided; the PDFs do not show it |
| ASSUMED, owner-accepted | An ASSUMED default the project owner has accepted. The web side has not agreed it |
| PARKED | Deliberately not decided or built in this version |

The PDFs show screens, not data formats. Field names, wire values and APIs are not defined by any CONFIRMED item.

## 1. Purpose and change rule

This is the shared description of what passes between the mobile Field Worker app and the supervisor web app: assignments, observations, review results and their statuses.

| # | Rule | Mark | Source or note |
|---|---|---|---|
| 1.1 | The supervisor web side owns definitions and decisions: assignments, catalogues, statuses, review and server IDs | ASSUMED | Owner ruling |
| 1.2 | The mobile app owns capture, drafts and upload | ASSUMED | Owner ruling |
| 1.3 | The app ignores fields it does not know | ASSUMED | Owner ruling |
| 1.4 | The app shows a status or value it does not know as the raw text received, and offers no action that depends on it | ASSUMED | Owner ruling for statuses |
| 1.5 | **Update this file before changing a field, a status or an ID rule.** Raise the version and add a line to the [change log](#12-change-log) | ASSUMED | Owner ruling |
| 1.6 | Versions are `0.x` while any web-side agreement is missing; `1.0` is the first version both sides accept | ASSUMED | |

## 2. Sources

The PDFs are kept outside the repository. All show demonstration data, which is not copied here.

| Key | File | Shows |
|---|---|---|
| 12_1 | `12_1.pdf` | Create assignment, type Task |
| Scout1 | `TeaLeaf_Field_Scout1.pdf` | Observation Review queue |
| Scout2 | `TeaLeaf_Field_Scout2.pdf` | Create assignment, type Inspection, with the observation form |
| Scout3 | `TeaLeaf_Field_Scout3.pdf` | The queue a few minutes later |
| Scout4 | `TeaLeaf_Field_Scout4.pdf` | Observation detail, Flagged |
| Scout5 | `TeaLeaf_Field_Scout5.pdf` | Request Correction form |
| Scout6 | `TeaLeaf_Field_Scout6.pdf` | Observation detail, Verified |
| Scout7 | `TeaLeaf_Field_Scout7.pdf` | Observation detail, Resubmitted (version 2) |
| Scout8 | `TeaLeaf_Field_Scout8.pdf` | Compare Versions |
| Scout9 | `TeaLeaf_Field_Scout9.pdf` | Observation detail, status Decision, referred, with the expert decision |
| Scout10 | `TeaLeaf_Field_Scout10.pdf` | Observation detail, Referred, waiting for the expert |

Where the register mentions "requirements" (v1.3 to v1.9), it means the Field Worker requirements report, also kept outside the repository.

## 3. Assignment

| # | Item | Mark | Source or note |
|---|---|---|---|
| 3.1 | The assignment ID is not typed; the form shows "Generated on save" (labelled Task ID or Inspection ID) | CONFIRMED | 12_1, Scout2 |
| 3.2 | The server generates it, and the Task ID or Inspection ID on the form is the `ASG` ID of [section 10](#10-ids) | ASSUMED | |
| 3.3 | Type is Inspection ("inspects the division and submits an observation") or Task ("performs work and submits completion evidence") | CONFIRMED | 12_1, Scout2 |
| 3.4 | The type decides the capture mode: Inspection uses Specialized Tea Leaf Capture, Task uses Normal Capture. Category does not change it | ASSUMED | Register C-02 |
| 3.5 | Title: one text field | CONFIRMED | 12_1, Scout2 |
| 3.6 | Category: a drop-down on a Task. The Inspection form has none | CONFIRMED | 12_1, Scout2 |
| 3.7 | The web side owns the category list. The app displays the received text and depends on no particular value | ASSUMED | |
| 3.8 | Estate: one choice, shown as `EST-NNN` and a name | CONFIRMED | 12_1, Scout2 |
| 3.9 | Division: one choice, shown as `DIV-NNN` and a name | CONFIRMED | 12_1, Scout2 |
| 3.10 | The app shows the assignment's Division as sent. It never changes the worker's own Division, even if the two differ | ASSUMED | Register C-20 |
| 3.11 | Field workers: one or more can be selected; each is shown with a `USR-NNN` ID | CONFIRMED | 12_1, Scout2 |
| 3.12 | The server creates one assignment record per selected worker. A worker never sees another worker's record | ASSUMED | Register C-19 |
| 3.13 | Supervisor instructions: multi-line text | CONFIRMED | 12_1, Scout2 |
| 3.14 | Priority: a drop-down; the only value seen is `High` | CONFIRMED | 12_1, Scout2 |
| 3.15 | Other priority values are `Medium` and `Low` | ASSUMED, owner-accepted | Rule 1.4 applies |
| 3.16 | Due date: entered as MM/DD/YYYY, shown in the assignment summary as YYYY-MM-DD | CONFIRMED | 12_1, Scout2 |
| 3.17 | Due date is exchanged as an ISO 8601 date, `YYYY-MM-DD`, with no time or time zone | ASSUMED | Register C-06 |
| 3.18 | Title, type, estate, Division, at least one worker, instructions, priority and due date are all present on every assignment | ASSUMED | No required markers are shown |
| 3.19 | Statuses `Assigned` and `In progress` exist | CONFIRMED | 12_1, Scout2 |
| 3.20 | The other statuses are `Completed` and `Cancelled` | ASSUMED, owner-accepted | Register C-05 |
| 3.21 | The server moves `Assigned` to `In progress` when it learns the worker started, and to `Completed` when it accepts the required submission. An offline start reaches the server late | ASSUMED | |
| 3.22 | A worker with an `Assigned` or `In progress` assignment cannot receive another | CONFIRMED | 12_1, Scout2 |
| 3.23 | The web side enforces 3.22. The app still handles a list of assignments | ASSUMED | |
| 3.24 | The assignment summary shows type, Division, field workers, number of assignments, priority and due date; a Task adds category and requirements | CONFIRMED | 12_1, Scout2 |
| 3.25 | The web form offers "Save as draft" | CONFIRMED | 12_1, Scout2 |
| 3.26 | Draft assignments are never sent to the app | ASSUMED | |
| 3.27 | The app lets the worker have one active assignment: while one is active it starts no other. Active means started on this device, or reported `In progress` | ASSUMED | Owner ruling |
| 3.28 | The app offers Start or Continue only when the type is `Inspection` or `Task` and the status is `Assigned` or `In progress` (letter case ignored). Anything else is shown as received, with no action | ASSUMED | Follows rule 1.4 |
| 3.29 | A Task whose completion is queued on the device offers no Start or Continue and no longer counts as the active assignment | ASSUMED | Prevents a second, unrelated submission; the server status arrives later (3.21) |

## 4. Task requirements

| # | Item | Mark | Source or note |
|---|---|---|---|
| 4.1 | A Task has a list of inputs, each with a name and a Required flag; inputs can be added and removed | CONFIRMED | 12_1 |
| 4.2 | Every input is single-line text. There is no unit field; a unit is written inside the name | ASSUMED | Register C-03 |
| 4.3 | Each input has a stable server ID, and answers are sent against that ID | ASSUMED | |
| 4.4 | An empty Required input blocks submission; an empty optional one does not | ASSUMED | |
| 4.5 | The web side may pre-fill inputs, photos and notes from the category. The app renders only what the assignment carries | ASSUMED | Register C-04 |
| 4.6 | Photos mode is Required, Optional or Not required | CONFIRMED | 12_1 |
| 4.7 | A "Minimum photos" number is shown with mode Required | CONFIRMED | 12_1 |
| 4.8 | The minimum applies only when the mode is Required | ASSUMED | Owner ruling |
| 4.9 | The suggested default minimum is 5, set by the web side | ASSUMED | Owner ruling; register C-08 |
| 4.10 | The app enforces only what the assignment says; it adds no minimum of its own to a Task | ASSUMED | Owner ruling |
| 4.11 | The app's photo cap for a Task is 10, or the assignment's minimum if that is higher | ASSUMED | Owner ruling; register C-09 |
| 4.12 | Optional lets the worker add from zero photos up to the cap. Not required means the app does not ask for photos | ASSUMED | |
| 4.13 | Completion notes mode is Required, Optional or Not required | CONFIRMED | 12_1 |
| 4.14 | The summary line reads like `2 required / 1 optional inputs · 1+ photo required · completion notes optional` | CONFIRMED | 12_1 |
| 4.15 | The summary line is display text. The app builds its own from the fields and never parses it | ASSUMED | |
| 4.16 | The Task form sets location with Estate and Division only; it shows no GPS setting | CONFIRMED | 12_1 |
| 4.17 | A Task's location is the assignment's Division only. The app captures no GPS for a Task | ASSUMED | Owner ruling; register C-10 |
| 4.18 | A Task submission carries the assignment ID, input answers, photos, completion notes and completion time, and means the work was completed. There is no partial outcome | ASSUMED | Register C-11 |
| 4.19 | "Could not complete": outcome, reason and effect on the assignment | PARKED | Owner ruling |
| 4.20 | How the web side reviews a Task submission. No PDF shows it, so the review statuses of section 7 are applied to observations only | ASSUMED | |
| 4.21 | A photos or notes mode the app does not know, missing requirements or a missing Division block submitting; the raw value is shown | ASSUMED | Rule 1.4 |
| 4.22 | Photos mode Required with no minimum number asks for at least one photo | ASSUMED | The web form shows a number with Required (4.7) |
| 4.23 | Task photos are taken with the in-app camera in Normal Capture, with no photo quality check | ASSUMED | Register C-02 |
| 4.24 | A Task completion cannot be corrected or resubmitted in the app | ASSUMED, owner-accepted | Owner decision 2026-12-01, follows 4.20 |

## 5. Inspection: the fixed observation form

| # | Section | Captured by the field worker | Mark | Source or note |
|---|---|---|---|---|
| 5.1 | Observation details | Observation date and time | CONFIRMED | Scout2 |
| 5.2 | Location | Division, GPS coordinates, location accuracy | CONFIRMED | Scout2 |
| 5.3 | Disease details | Suspected disease | CONFIRMED | Scout2 |
| 5.4 | Symptoms | Observed symptoms | CONFIRMED | Scout2 |
| 5.5 | Severity | Severity level | CONFIRMED | Scout2 |
| 5.6 | Leaf details | Lesion colour, other description | CONFIRMED | Scout2 |
| 5.7 | Photos | Multiple tea leaf photos | CONFIRMED | Scout2 |
| 5.8 | Additional details | Observation notes | CONFIRMED | Scout2 |
| 5.9 | Submission | Review and submit, or save draft | CONFIRMED | Scout2 |

| # | Item | Mark | Source or note |
|---|---|---|---|
| 5.10 | Required to submit: date and time, Division, location, suspected disease, at least one symptom, severity, at least 5 photos (5.13). "Other description" is required when the lesion colour is Other. Notes are optional | ASSUMED | Photo minimum: owner ruling |
| 5.11 | Disease, symptom, severity and lesion colour choices come from a web-owned catalogue; the app invents none | ASSUMED | |
| 5.12 | The app fills date and time from the device clock and Division read-only | ASSUMED | |
| 5.13 | An Inspection observation, an observation made without an assignment, and every resubmission need at least 5 photos and allow at most 10, counted on the whole photo set of that revision | ASSUMED | Owner ruling; the requirements report gives no count ([decisions log](DECISIONS_LOG.md)). Both numbers are one app configuration value because the count is pending policy approval |
| 5.14 | A device GPS location is saved with `location_source = device` and its reported accuracy | ASSUMED | Register C-22 |
| 5.15 | Inspections only: if GPS fails, the worker may place a pin on the map. It is saved with `location_source = manual`, with no accuracy. Coordinates are never typed | ASSUMED, owner-accepted | Owner approval 2026-12-01; register C-12. The installed map is approved for development and pilot only |
| 5.16 | An observation made without an assignment uses the same form, without the manual pin; with no GPS location it stays a draft | ASSUMED | |
| 5.17 | An Inspection observation carries its assignment ID. One Inspection may have more than one observation | ASSUMED | Register C-13 |

## 6. Observation and revisions

ID patterns are in [section 10](#10-ids).

| # | Item | Mark | Source or note |
|---|---|---|---|
| 6.1 | The detail header shows Division, captured date, a `REV` ID and a version number | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 6.2 | The `REV` ID identifies the review record of the observation, not one revision | ASSUMED | |
| 6.3 | Each revision has an `OBSR` ID whose last part equals its version number; versions start at 1 | CONFIRMED | Scout4, Scout7, Scout8 |
| 6.4 | The latest revision's version number is the current one, whatever the header shows | ASSUMED | Register C-16 |
| 6.5 | Each revision shows its submission date and time and who submitted it | CONFIRMED | Scout8 |
| 6.6 | Times are exchanged in ISO 8601 with a UTC offset | ASSUMED | Register C-06 |
| 6.7 | The observation shows field worker and Division (name and `DIV` ID) | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 6.8 | Location accuracy is shown in metres (`±N m`) | CONFIRMED | Scout4, Scout6, Scout8, Scout9, Scout10 |
| 6.9 | Suspected disease is shown as a name and a `DIS` ID | CONFIRMED | Scout4, Scout6 to Scout10 |
| 6.10 | A catalog version number is stored with the observation | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 6.11 | The app sends the disease ID and symptom IDs from the catalogue, with the catalog version it used | ASSUMED | No symptom IDs are shown |
| 6.12 | Symptoms are a list of labels | CONFIRMED | Scout7, Scout8 |
| 6.13 | A free-text field note | CONFIRMED | Scout7, Scout8 |
| 6.14 | A Source field; the only value seen is "Independent observation" | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 6.15 | The web side derives Source; the value for an Inspection observation is its choice | ASSUMED | Register C-13 |
| 6.16 | A Submission field: "Original submission", or "Resubmission" with the version and `OBSR` ID | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 6.17 | Images have an `IMG` ID and a version | CONFIRMED | Scout7, Scout8 |
| 6.18 | The app sends an ordered list of photos, each with its own local ID; a new picture gets a new local ID. The server assigns `IMG` IDs and versions | ASSUMED | Register C-15 |
| 6.19 | Earlier revisions are preserved and immutable | CONFIRMED | Scout7 |
| 6.20 | A resubmission is the next version of the same observation | CONFIRMED | Scout5, Scout7, Scout8 |
| 6.21 | The correction draft is pre-filled from the revision being corrected; unchanged values are carried over | ASSUMED | |
| 6.22 | A "Division operations" field; the only value seen is "Normal Operations" | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 6.23 | The meaning of "Division operations" is unknown. The app neither sends it nor acts on it; if received, rule 1.4 applies | ASSUMED | Register C-07 |
| 6.24 | A "Mobile sync" field; the only value seen is "Synced" | CONFIRMED | Scout4, Scout6, Scout9, Scout10 |
| 6.25 | Compare Versions compares tea estate, Division, GPS location with accuracy, suspected disease, symptoms, photograph and field notes, marks each Changed or No change, and counts the changes | CONFIRMED | Scout8 |
| 6.26 | Its revision history lists version, revision ID, submitted time, changes, status and decisions on that revision | CONFIRMED | Scout8 |
| 6.27 | The server derives the tea estate from the Division | ASSUMED | |
| 6.28 | The app sends severity, lesion colour, other description and observation time although the detail and compare screens do not show them | ASSUMED | Register C-14 |

## 7. Review statuses and actions

### 7.1 Statuses

| # | Status | Mark | Source |
|---|---|---|---|
| 7.1.1 | `Submitted` | CONFIRMED | Scout1, Scout3 |
| 7.1.2 | `In Review` | CONFIRMED | Scout1, Scout3 |
| 7.1.3 | `Verified` | CONFIRMED | Scout1, Scout3, Scout6 |
| 7.1.4 | `Flagged` | CONFIRMED | Scout1, Scout3, Scout4 |
| 7.1.5 | `Referred` | CONFIRMED | Scout1, Scout3, Scout10 |
| 7.1.6 | `Resubmitted` | CONFIRMED | Scout1, Scout3, Scout7, Scout8 |
| 7.1.7 | `Decision` | CONFIRMED | Scout1, Scout3, Scout9 |
| 7.1.8 | `Correction Requested` | CONFIRMED | Scout1, Scout3, Scout5 (also written "Correction requested": Scout7, Scout8) |

| # | Item | Mark | Source or note |
|---|---|---|---|
| 7.1.9 | The app matches status text without regard to letter case | ASSUMED | Register C-17 |
| 7.1.10 | The status after "End Process" is unknown. No name is assumed; rule 1.4 applies | ASSUMED | Register C-18 |

### 7.2 Reviewer actions and history

| # | Item | Mark | Source or note |
|---|---|---|---|
| 7.2.1 | An observation moved from `Submitted` to `In Review` between two queue captures | CONFIRMED | Scout1, Scout3 |
| 7.2.2 | Flagged offers Request Correction and End Process | CONFIRMED | Scout4 |
| 7.2.3 | Verified offers Refer to Expert and End Process | CONFIRMED | Scout6 |
| 7.2.4 | Resubmitted offers Compare and Start Review | CONFIRMED | Scout7 |
| 7.2.5 | Decision offers View decision history, View Decision and End Process | CONFIRMED | Scout9 |
| 7.2.6 | Referred waits for the expert and offers View decision history | CONFIRMED | Scout10 |
| 7.2.7 | History events: Submitted ("received from mobile"), Claimed for review, Flagged, Verified, Correction requested (on a version), Version 2 resubmitted, Referred to expert, Decision pending | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 7.2.8 | Decision history columns: date, revision, decision, status change, decided by, comment. Decisions seen: Flagged, Verified, Correction requested, Referred | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 7.2.9 | The app performs no reviewer action and computes no status transition; it displays what the server sends | ASSUMED | Rule 1.1 |

### 7.3 Expert referral

| # | Item | Mark | Source or note |
|---|---|---|---|
| 7.3.1 | A referral has a `REF` ID and is linked to a `CASE` ID | CONFIRMED | Scout9, Scout10 |
| 7.3.2 | The expert decision shows confirmed disease (name and `DIS` ID), expert, case and decided date | CONFIRMED | Scout9 |
| 7.3.3 | The decision is read-only for the reviewer and is labelled "Expert-reviewed demo diagnosis; not machine-generated" | CONFIRMED | Scout9 |
| 7.3.4 | The app shows the confirmed disease and decided date read-only, labelled as expert-reviewed, not machine-generated. It does not show the expert's identity | ASSUMED, owner-accepted | |
| 7.3.5 | The app makes no AI diagnosis | ASSUMED | Project rule, not shown as such in the PDFs |

## 8. Correction request

| # | Item | Mark | Source or note |
|---|---|---|---|
| 8.1 | A correction request has a `COR` ID | CONFIRMED | Scout8 |
| 8.2 | It carries the requested revision number (2 when version 1 is being corrected) and refers to the version corrected | CONFIRMED | Scout5, Scout7, Scout8 |
| 8.3 | The requester is recorded on submission; requester and date are shown afterwards | CONFIRMED | Scout5, Scout8 |
| 8.4 | Asked-for options: "Retake a clearer image", "Confirm symptom details", "Correct division", "Other"; more than one can be chosen | CONFIRMED | Scout5, Scout8 |
| 8.5 | A message to the field worker is required | CONFIRMED | Scout5 |
| 8.6 | The resulting status is `Correction Requested` | CONFIRMED | Scout5 |
| 8.7 | The request card shows a status, seen as "Resubmitted" | CONFIRMED | Scout8 |
| 8.8 | That is the observation's status; the request has no status of its own | ASSUMED | |
| 8.9 | At least one option is chosen | ASSUMED | |

What the mobile app lets the worker edit. Options add up. Everything not listed stays read-only.

| # | Option | Editable on mobile | Mark | Note |
|---|---|---|---|---|
| 8.10 | Always | Observation notes | ASSUMED, owner-accepted | |
| 8.11 | Retake a clearer image | Photos: add, retake, remove | ASSUMED, owner-accepted | The flagged photos are replaced, and the whole set must still hold at least the minimum (5.13) |
| 8.12 | Confirm symptom details | Symptoms; the worker may resubmit them unchanged | ASSUMED, owner-accepted | |
| 8.13 | Correct division | Nothing. Show a read-only message: the Division is set by a Supervisor or Administrator | ASSUMED, owner-accepted | **Conflict, register C-01** |
| 8.14 | Other | Suspected disease, symptoms, severity, lesion colour and its description, photos | ASSUMED, owner-accepted | Division, estate, location and observation time stay read-only |
| 8.15 | An option the app does not know | Nothing more; show its raw text and the message | ASSUMED, owner-accepted | Rule 1.4 |

## 9. Status ownership and wording

| # | Item | Mark | Source or note |
|---|---|---|---|
| 9.1 | Upload Status belongs to the mobile app: `draft` (not submitted), `queued` (waiting to send), `uploading`, `uploaded`, `failed` (needs retry) | ASSUMED | Owner ruling; register C-21 |
| 9.2 | `uploaded` only after the server has confirmed the record and all its photos | ASSUMED | |
| 9.3 | Assignment status and review status belong to the server. They are kept apart from Upload Status, and neither is derived from it | ASSUMED | `uploaded` does not mean `In Review` |
| 9.4 | The web side sets its own "Mobile sync: Synced" from what it received | ASSUMED | |

Worker-facing wording, provisional and owner-accepted. It is a display lookup only. Sinhala and Tamil need native review.

| # | Review status | The worker sees | Mark |
|---|---|---|---|
| 9.5 | `Submitted` | Sent. Waiting for review. | ASSUMED, owner-accepted |
| 9.6 | `In Review` | A reviewer is checking it. | ASSUMED, owner-accepted |
| 9.7 | `Verified` | Verified by a reviewer. | ASSUMED, owner-accepted |
| 9.8 | `Flagged` | Marked by a reviewer. Nothing to do yet. | ASSUMED, owner-accepted |
| 9.9 | `Referred` | Sent to a disease expert. Waiting for an answer. | ASSUMED, owner-accepted |
| 9.10 | `Resubmitted` | New version received. Waiting for review. | ASSUMED, owner-accepted |
| 9.11 | `Decision` | The expert has answered. | ASSUMED, owner-accepted |
| 9.12 | `Correction Requested` | Correction needed. Open the request. | ASSUMED, owner-accepted |
| 9.13 | Any other | The raw status text. | ASSUMED, owner-accepted |

## 10. IDs

`N` is a digit. Three digits are seen everywhere.

| # | Pattern | Identifies | Mark | Source |
|---|---|---|---|---|
| 10.1 | `ASG-NNN` | Assignment | CONFIRMED | 12_1, Scout2 |
| 10.2 | `OBS-NNN` | Observation | CONFIRMED | Scout1, Scout3 to Scout10 |
| 10.3 | `REV-NNN` | Review record (meaning: 6.2) | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 10.4 | `OBSR-NNN-V` | Observation revision; `V` is the version | CONFIRMED | Scout4, Scout6 to Scout10 |
| 10.5 | `COR-NNN` | Correction request | CONFIRMED | Scout8 |
| 10.6 | `REF-NNN` | Expert referral | CONFIRMED | Scout9, Scout10 |
| 10.7 | `CASE-NNN` | Case | CONFIRMED | Scout9, Scout10 |
| 10.8 | `IMG-NNN` | Image | CONFIRMED | Scout7, Scout8 |
| 10.9 | `DIV-NNN` | Division | CONFIRMED | 12_1, Scout2, Scout4 to Scout10 |
| 10.10 | `EST-NNN` | Estate | CONFIRMED | 12_1, Scout1 to Scout3, Scout8 |
| 10.11 | `USR-NNN` | User (field worker) | CONFIRMED | 12_1, Scout2 |
| 10.12 | `DIS-NNN` | Disease | CONFIRMED | Scout4, Scout6 to Scout10 |

| # | Rule | Mark | Source or note |
|---|---|---|---|
| 10.13 | All IDs above are server-owned. The app never creates one, and treats each as an opaque string: no parsing, no fixed length, no link inferred from equal digits | ASSUMED | |
| 10.14 | The app gives each new record and photo a local ID (random UUID) that never changes | ASSUMED | |
| 10.15 | Each upload operation has an idempotency key, created once, reused on every retry with the same content; a new revision gets new keys | ASSUMED | As in the [local database proposal](LOCAL_DB_DESIGN.md) |
| 10.16 | The server answers a repeated key with the same result and creates no duplicate | ASSUMED | Needed from the web side |
| 10.17 | The server returns its IDs with the upload result, linked to the local ID. Until then the app shows "ID pending" | ASSUMED | |
| 10.18 | The signed-in worker is identified by the `USR` ID | ASSUMED | The app's "Worker ID" has no agreed format |

## 11. Conflicts and open items

Each default repeats the item named in the last column; marks are on those items.

| ID | Conflict or open item | Default we build on | Item |
|---|---|---|---|
| C-01 | The web can ask "Correct division"; requirements v1.8 fix one Division per worker, which the worker cannot change | Read-only message. Who corrects the record, and how the request then closes, is open | 8.13 |
| C-02 | Requirements v1.8 and v1.9: Task Category (Field Work or Disease Observation) decides the capture mode. The web has Assignment type (Inspection or Task) and a separate category. The local database proposal also puts capture mode on the category | Type decides the capture mode | 3.4 |
| C-03 | Input types and units are not shown | Single-line text; unit inside the name | 4.2 |
| C-04 | Unknown whether the category pre-fills the task template | Web side's choice; the app renders the assignment only | 4.5 |
| C-05 | Full assignment status list unknown | Add `Completed`, `Cancelled` (owner-accepted); others shown raw | 3.20 |
| C-06 | Date formats differ: MM/DD/YYYY, YYYY-MM-DD, and day-month-year with or without time; no time zone shown | ISO 8601 | 3.17, 6.6 |
| C-07 | Meaning of "Division operations" unknown | Not sent, not acted on | 6.23 |
| C-08 | The Task demo shows minimum 1; the ruling suggests 5 | Enforce the assignment's number | 4.9, 4.10 |
| C-09 | Requirements v1.7 set no photo count | Task cap 10 or the minimum if higher; Inspection 5 to 10 | 4.11, 5.13 |
| C-10 | Requirements v1.8 keep a configurable GPS requirement for tasks, and the local database proposal has one per category. The web Task form has none | Division only | 4.17 |
| C-11 | Requirements v1.9 list Completed, Partially Completed and Unable to Complete; the local database proposal stores them. No PDF shows an outcome | Completion only; "could not complete" parked | 4.18, 4.19 |
| C-12 | Requirements v1.3 require a manual pin generally; the ruling limits it to Inspections | **Approved 2026-12-01 for Inspections only**: offered when GPS fails, source `manual`, no accuracy; map approved for development and pilot only | 5.15 |
| C-13 | Every observation seen is "Independent observation"; none shows an assignment link | **ASSUMED** (not confirmed by web or Review): the app sends the assignment ID; web sets Source | 5.17, 6.15 |
| C-14 | The form collects severity, lesion colour and time; detail and compare screens do not show them | **ASSUMED** (not confirmed by web or Review): send them anyway | 6.28 |
| C-15 | A retake was requested and image versions 1 and 2 exist, yet Compare Versions marks the photograph "No change" with the same `IMG` ID | Server decides IDs and change marks | 6.18 |
| C-16 | A resubmitted observation's header says version 1 while its latest revision is version 2 | Latest revision wins; web side to check | 6.4 |
| C-17 | "Correction Requested" and "Correction requested" both appear | Case-insensitive match | 7.1.9 |
| C-18 | Result of "End Process" not shown | Unknown status, shown raw | 7.1.10 |
| C-19 | Requirements v1.5 describe one shared Team Task; the summary counts assignments | One record per worker | 3.12 |
| C-20 | Not shown whether workers are limited to the chosen Division | Show as sent | 3.10 |
| C-21 | Resolved in 0.2: the local database proposal used other upload status names | The five values here | 9.1 |
| C-22 | Resolved in 0.2: the local database proposal stored `auto` for a device location | `device` or `manual` | 5.14, 5.15 |
| C-23 | Resolved in 0.2: the local database proposal expected Review to send the editable fields; the web sends options and a message | The app maps options to fields | 8.10 to 8.15 |
| C-24 | Resolved in 0.2: the local database proposal said server status text is never branched on | Lookup for wording and for opening a correction only; unknown text is shown raw | 9.5 to 9.13 |

## 12. Change log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-28 | First draft from the eleven web PDFs and the owner's rulings |
| 0.2 | 2026-11-28 | Owner accepted the defaults in 3.15, 3.20, 7.3.4, 8.10 to 8.15 and 9.5 to 9.13. Inspection photos set to 5 to 10 (5.10, 5.13). Local database proposal aligned (C-13, C-21 to C-24) |
| 0.3 | 2026-11-28 | Owner ruling: the photo minimum and maximum (5.13) also apply to observations without an assignment and to resubmissions, counted on the whole set; a "Retake a clearer image" correction keeps at least the minimum (8.11) |
| 0.4 | 2026-11-28 | App behaviour added: one active assignment (3.27) and when Start or Continue is offered (3.28) |
| 0.5 | 2026-12-01 | Owner approved the manual pin for Inspections (C-12, 5.15) and limited corrections to Inspection observations; C-13 and C-14 marked ASSUMED; app behaviour added for Task completion (3.29, 4.21 to 4.24) |
