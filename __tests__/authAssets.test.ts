/**
 * @format
 */

// A module marker: without an import or export this file would be a global
// script, and its `require` typings below would leak into the whole project.
export {};

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
interface Bytes {
  length: number;
  readUInt32BE(offset: number): number;
}
declare const __dirname: string;
declare function require(id: 'fs'): {
  readFileSync(file: string): Bytes;
  readFileSync(file: string, encoding: 'utf8'): string;
  existsSync(file: string): boolean;
};
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: 'crypto'): {
  createHash(algorithm: string): { update(data: Bytes): { digest(encoding: 'hex'): string } };
};
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BRAND = path.join(__dirname, '..', 'assets', 'images', 'brand');
const sha256 = (file: string) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const sha1 = (file: string) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
/** PNG width and height live in the IHDR chunk at byte 16 and 20. */
const pngSize = (file: string) => {
  const bytes = fs.readFileSync(file);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
};

describe('approved brand images are present and unmodified', () => {
  test('the Splash plantation background is the original 1080 x 1920 PNG', () => {
    const file = path.join(BRAND, 'splash-plantation.png');
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.readFileSync(file).length).toBe(2953845);
    expect(pngSize(file)).toEqual({ width: 1080, height: 1920 });
    expect(sha256(file)).toBe('4fc81d55c73134135ccbe4666642a9c0933d5850f8c002a98b5bfd5b995a8c64');
  });

  test('the logo is the original Figma 256 x 256 PNG', () => {
    const file = path.join(BRAND, 'tealeaf-logo.png');
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.readFileSync(file).length).toBe(50147);
    expect(pngSize(file)).toEqual({ width: 256, height: 256 });
    expect(sha256(file)).toBe('0de3b7bf45d60518ea12c442fc6787a772b516093c474e376465816b283b9f31');
    // Figma's image hash for the logo layer is the SHA-1 of the original bytes.
    expect(sha1(file)).toBe('dc181bfd23e5f12bfad87be1a0cb66ede23e2f6f');
  });

  test('the new TeaLeaf Field Scout logo is the original 1254 x 1254 RGBA PNG, copied byte-for-byte', () => {
    const file = path.join(BRAND, 'tealeaf-field-scout-logo.png');
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.readFileSync(file).length).toBe(700603);
    expect(pngSize(file)).toEqual({ width: 1254, height: 1254 });
    expect(sha256(file)).toBe('df44f3aa3aed15a15a04d6f04331a12dc9d8c5363cc5af5a887634b12932c567');
  });

  test('the green derived logo is a 1254 x 1254 PNG, separate from the untouched original', () => {
    const file = path.join(BRAND, 'tealeaf-field-scout-logo-green.png');
    expect(fs.existsSync(file)).toBe(true);
    expect(pngSize(file)).toEqual({ width: 1254, height: 1254 });
    expect(sha256(file)).toBe('ead4b95cd12e25df8199aabe2baf78d04fe92616c7449b079bf85be9b602cf35');
    expect(sha256(file)).not.toBe(sha256(path.join(BRAND, 'tealeaf-field-scout-logo.png')));
  });

  test('ASSETS.md records all files, their hashes and the AI-generated provenance', () => {
    const doc = fs.readFileSync(path.join(__dirname, '..', 'assets', 'images', 'ASSETS.md'), 'utf8');
    for (const needle of [
      'brand/splash-plantation.png',
      'brand/tealeaf-logo.png',
      'brand/tealeaf-field-scout-logo.png',
      'df44f3aa3aed15a15a04d6f04331a12dc9d8c5363cc5af5a887634b12932c567',
      '1254 x 1254',
      'brand/tealeaf-field-scout-logo-green.png',
      'ead4b95cd12e25df8199aabe2baf78d04fe92616c7449b079bf85be9b602cf35',
      '4fc81d55c73134135ccbe4666642a9c0933d5850f8c002a98b5bfd5b995a8c64',
      '0de3b7bf45d60518ea12c442fc6787a772b516093c474e376465816b283b9f31',
      'original AI-generated image',
      '1080 x 1920',
      '256 x 256',
    ]) {
      expect(doc).toContain(needle);
    }
  });
});

describe('Splash and Login images (2026-11-23): derived or copied, sized for a phone, not shipped as originals', () => {
  const RES = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');
  /** JPEG size: the first start-of-frame marker (0xFFC0..0xFFC2) holds height then width. */
  const jpegSize = (file: string) => {
    const bytes = fs.readFileSync(file) as unknown as { length: number; [i: number]: number };
    for (let i = 2; i < bytes.length - 9; ) {
      if (bytes[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = bytes[i + 1];
      if (marker >= 0xc0 && marker <= 0xc2) {
        return { width: bytes[i + 7] * 256 + bytes[i + 8], height: bytes[i + 5] * 256 + bytes[i + 6] };
      }
      i += 2 + bytes[i + 2] * 256 + bytes[i + 3];
    }
    return { width: 0, height: 0 };
  };
  const size = (file: string) => (fs.readFileSync(file) as unknown as { length: number }).length;

  test('the background is the optimised 1080 x 1935 JPEG (under 300 KB), and the 2 MB original is not in the repository', () => {
    const file = path.join(BRAND, 'login-splash-background.jpg');
    expect(jpegSize(file)).toEqual({ width: 1080, height: 1935 });
    expect(size(file)).toBeLessThan(300 * 1024);
    expect(sha256(file)).toBe('a76ca36da188fdc13f6a089f5fdd1e861ac150fb4ce3791c8b52e591d56cfa96');
    for (const name of ['Login and splash.jpg', 'Login screen reference image.jpg', 'Glossy Green Leaf Analytics Logo.png']) {
      expect(fs.existsSync(path.join(BRAND, name))).toBe(false);
    }
  });

  test('the leaf icon is the derived 512 x 512 PNG', () => {
    const file = path.join(BRAND, 'tealeaf-leaf-icon.png');
    expect(pngSize(file)).toEqual({ width: 512, height: 512 });
    expect(sha256(file)).toBe('ae875ebb47345c43454709889c7d1919da21db8f4743b7d4a8b5db60e1e6f6ea');
    expect(size(file)).toBeLessThan(300 * 1024);
  });

  test('the wordmark is a byte-for-byte copy of the owner file', () => {
    const file = path.join(BRAND, 'tealeaf-field-scout-wordmark.png');
    expect(pngSize(file)).toEqual({ width: 2172, height: 724 });
    expect(sha256(file)).toBe('c8e220d6e0c1c58a71213a11ff0a6ec8907a7ae2088b1a536dad347c920ac1e7');
  });

  test('every launcher icon file exists at its size: adaptive foregrounds, legacy and round mipmaps', () => {
    const adaptive: Record<string, number> = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
    const legacy: Record<string, number> = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
    for (const [density, px] of Object.entries(adaptive)) {
      expect(pngSize(path.join(RES, `drawable-${density}`, 'ic_launcher_foreground.png'))).toEqual({ width: px, height: px });
    }
    for (const [density, px] of Object.entries(legacy)) {
      for (const name of ['ic_launcher.png', 'ic_launcher_round.png']) {
        expect(pngSize(path.join(RES, `mipmap-${density}`, name))).toEqual({ width: px, height: px });
      }
    }
  });

  test('the launch window is dark green (a colour, no image), so the app starts without a flash', () => {
    const colors = fs.readFileSync(path.join(RES, 'values', 'launch_colors.xml'), 'utf8');
    expect(colors).toContain('#214622');
    const styles = fs.readFileSync(path.join(RES, 'values', 'styles.xml'), 'utf8');
    expect(styles).toContain('android:windowBackground">@color/launch_window_background');
  });

  test('the iOS icon set lists a file for every entry, and no icon has an alpha channel (colour type 2, not 6)', () => {
    const dir = path.join(__dirname, '..', 'ios', 'TeaLeafFieldScoutFoundation', 'Images.xcassets', 'AppIcon.appiconset');
    const contents = JSON.parse(fs.readFileSync(path.join(dir, 'Contents.json'), 'utf8')) as { images: { filename?: string; size: string; scale: string }[] };
    expect(contents.images.length).toBeGreaterThan(8);
    for (const entry of contents.images) {
      expect(typeof entry.filename).toBe('string');
      const file = path.join(dir, entry.filename as string);
      const px = Math.round(parseFloat(entry.size) * parseInt(entry.scale, 10));
      expect(pngSize(file)).toEqual({ width: px, height: px });
      const colorType = (fs.readFileSync(file) as unknown as { [i: number]: number })[25];
      expect(colorType).toBe(2);
    }
  });

  test('ASSETS.md records the new files, the original hashes and settings, and does not invent a provenance', () => {
    const doc = fs.readFileSync(path.join(__dirname, '..', 'assets', 'images', 'ASSETS.md'), 'utf8');
    for (const needle of [
      'brand/login-splash-background.jpg',
      'a4ea9927de4baa478acece6d880f8e9756ff6db03d7e5e372398a764855edff7',
      'JPEG quality 80',
      'brand/tealeaf-leaf-icon.png',
      'c4c333d0448a8475390716171a4cc9f79e11745629aa521d2e62b65dc92f5f91',
      'no background removal',
      'brand/tealeaf-field-scout-wordmark.png',
      'Provenance: NOT PROVIDED',
      'Owner to complete this line',
    ]) {
      expect(doc.toLowerCase()).toContain(needle.toLowerCase());
    }
  });
});
