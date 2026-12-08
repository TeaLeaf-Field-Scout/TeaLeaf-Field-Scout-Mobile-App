import type { CameraFs } from '../src/services/camera/cameraFs';
import { photoDirectoryName } from '../src/services/camera/photoFolder';

/** An in-memory CameraFs for TESTS ONLY. It records every unlink so a test can see exactly what was deleted. */
export class FakeCameraFs implements CameraFs {
  readonly privateRoot = '/data/user/0/synthetic.app/files';
  readonly files = new Map<string, number>();
  readonly unlinked: string[] = [];
  failUnlink: 'throw' | 'ignore' | null = null;

  /** The photo folder in force NOW (the legacy staging folder, or `photos/<workspace_id>` after `setPhotoWorkspace`). */
  get stagingDir(): string {
    return `${this.privateRoot}/${photoDirectoryName()}`;
  }

  /** The `file://` uri a session holds for a staged file name. */
  uriOf = (name: string) => `file://${this.stagingDir}/${name}`;
  pathOf = (name: string) => `${this.stagingDir}/${name}`;
  stage(name: string): void {
    this.files.set(this.pathOf(name), 100_000);
  }
  has = (name: string): boolean => this.files.has(this.pathOf(name));
  names = (): string[] => [...this.files.keys()].map(p => p.slice(this.stagingDir.length + 1)).sort();

  exists = async (path: string) => this.files.has(path);
  size = async (path: string) => {
    const size = this.files.get(path);
    if (size === undefined) throw new Error('no such file');
    return size;
  };
  readBase64 = async (): Promise<string> => {
    throw new Error('not needed');
  };
  mkdir = async () => undefined;
  moveFile = async (from: string, to: string) => {
    const size = this.files.get(from);
    if (size === undefined) throw new Error('no such file');
    this.files.delete(from);
    this.files.set(to, size);
  };
  unlink = async (path: string) => {
    this.unlinked.push(path);
    if (this.failUnlink === 'throw') throw new Error('disk error');
    if (this.failUnlink === 'ignore') return; // claims success, file stays
    this.files.delete(path);
  };
}
