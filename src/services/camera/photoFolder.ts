/**
 * Where new photo files go (DB-2 step 7, ruling D2-1).
 *
 * With a workspace open (persistence on, debug builds): `photos/<workspace_id>/`. Otherwise (release builds, and the moments
 * when no workspace is open) the legacy `photos/staging/`. Files that are already in `photos/staging/` are never moved or
 * deleted by this change; the start-up dry run reports them. A photo row stores the file NAME only, so a draft's files are
 * looked up in the folder of the workspace that owns the draft.
 *
 * The workspace id is validated with `WORKSPACE_ID_PATTERN` (32 lower-case hex characters, made by the workspace manager) before it
 * becomes part of a path. Anything else is refused, so a workspace id can never put a file outside `photos/`.
 */
import { WORKSPACE_ID_PATTERN } from '../workspace/workspaceTypes';

export const LEGACY_PHOTO_DIRECTORY = 'photos/staging';

/** The same pattern the workspace manager uses for an id (32 lower-case hex characters). Anything else never becomes part of a path. */
export const isWorkspaceFolderId = (id: unknown): id is string => typeof id === 'string' && WORKSPACE_ID_PATTERN.test(id);

let workspaceId: string | null = null;

/** Called when a workspace is opened (its id) and when it is locked or closed (null). An invalid id selects the legacy folder. */
export function setPhotoWorkspace(id: string | null): void {
  workspaceId = isWorkspaceFolderId(id) ? id : null;
}

export function currentPhotoWorkspace(): string | null {
  return workspaceId;
}

/** The folder new photos are written to and looked up in, relative to the app-private root. */
export function photoDirectoryName(): string {
  return workspaceId === null ? LEGACY_PHOTO_DIRECTORY : `photos/${workspaceId}`;
}
