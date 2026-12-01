/**
 * BUG-01: the HD photo target is chosen from the sizes the camera really supports, so HD + 16:9 no longer asks for a size the
 * library rules out (which made it answer a 4:3 photo). The fixture below is the real list of JPEG sizes of the Redmi 13C back
 * camera (camera 0, read with `dumpsys media.camera`).
 */
import {
  HD_MAX_PIXELS,
  hdTargetFromSupported,
  photoMatchesAspect,
  photoTargetFor,
  photoTargetResolutionFor,
} from '../cameraMapping';

const REDMI_13C_BACK = [
  [4080, 3072], [4032, 3024], [3072, 3072], [4080, 2288], [3264, 2448], [4080, 1840], [2560, 1920], [2560, 1440],
  [1920, 1440], [2400, 1080], [2340, 1080], [1920, 1088], [1920, 1080], [1440, 1088], [1440, 1080], [1280, 960],
  [1080, 1080], [1280, 720], [640, 480], [640, 360],
].map(([width, height]) => ({ width, height }));

const LANDSCAPE = { width: 2048, height: 1536 };
const PORTRAIT = { width: 1536, height: 2048 };

describe('photoMatchesAspect', () => {
  test('matches either orientation within 2%', () => {
    expect(photoMatchesAspect('4:3', { width: 3264, height: 2448 })).toBe(true);
    expect(photoMatchesAspect('4:3', { width: 2448, height: 3264 })).toBe(true);
    expect(photoMatchesAspect('16:9', { width: 1088, height: 1920 })).toBe(true); // 1.7647: the hardware's 1920 x 1088
    expect(photoMatchesAspect('16:9', { width: 2560, height: 1440 })).toBe(true);
  });

  test('the measured BUG-01 photo is NOT 16:9, and a square or a wide size is neither ratio', () => {
    expect(photoMatchesAspect('16:9', { width: 2448, height: 3264 })).toBe(false);
    expect(photoMatchesAspect('4:3', { width: 1088, height: 1920 })).toBe(false);
    expect(photoMatchesAspect('4:3', { width: 3072, height: 3072 })).toBe(false);
    expect(photoMatchesAspect('16:9', { width: 2400, height: 1080 })).toBe(false);
  });

  test('a malformed size never matches', () => {
    for (const size of [{ width: 0, height: 100 }, { width: 100, height: 0 }, { width: NaN, height: 100 }, { width: Infinity, height: 100 }, { width: -4, height: -3 }]) {
      expect(photoMatchesAspect('4:3', size)).toBe(false);
      expect(photoMatchesAspect('16:9', size)).toBe(false);
    }
  });
});

describe('hdTargetFromSupported on the Redmi 13C size list', () => {
  test('4:3 picks the largest 4:3 size within the ceiling: 3264 x 2448 (what HD 4:3 already produced)', () => {
    expect(hdTargetFromSupported('4:3', REDMI_13C_BACK, LANDSCAPE)).toEqual({ width: 3264, height: 2448 });
  });

  test('16:9 picks the largest 16:9 size within the ceiling: 2560 x 1440 (4080 x 2288 is above 8 MP)', () => {
    expect(hdTargetFromSupported('16:9', REDMI_13C_BACK, LANDSCAPE)).toEqual({ width: 2560, height: 1440 });
    expect(4080 * 2288).toBeGreaterThan(HD_MAX_PIXELS);
  });

  test('the orientation of the base size is kept', () => {
    expect(hdTargetFromSupported('16:9', REDMI_13C_BACK, PORTRAIT)).toEqual({ width: 1440, height: 2560 });
    expect(hdTargetFromSupported('4:3', REDMI_13C_BACK, PORTRAIT)).toEqual({ width: 2448, height: 3264 });
  });

  test('HD is never lower than what HD Off asks for', () => {
    const normal = photoTargetResolutionFor('16:9', LANDSCAPE, false);
    const hd = hdTargetFromSupported('16:9', REDMI_13C_BACK, LANDSCAPE)!;
    expect(hd.width * hd.height).toBeGreaterThan(normal.width * normal.height);
  });
});

describe('hdTargetFromSupported: edge cases', () => {
  test('no list, no size of the ratio, or only sizes above the ceiling: null (the caller keeps the computed target)', () => {
    expect(hdTargetFromSupported('16:9', [], LANDSCAPE)).toBeNull();
    expect(hdTargetFromSupported('16:9', [{ width: 4000, height: 3000 }], LANDSCAPE)).toBeNull();
    expect(hdTargetFromSupported('4:3', [{ width: 4080, height: 3072 }, { width: 4032, height: 3024 }], LANDSCAPE)).toBeNull();
  });

  test('a ratio whose largest allowed size is below the HD Off target is refused (HD must not be lower)', () => {
    expect(hdTargetFromSupported('16:9', [{ width: 1280, height: 720 }, { width: 640, height: 360 }], LANDSCAPE)).toBeNull();
  });

  test('malformed entries are ignored, not trusted', () => {
    const list = [{ width: NaN, height: 100 }, { width: 0, height: 0 }, { width: 2560, height: 1440 }];
    expect(hdTargetFromSupported('16:9', list, LANDSCAPE)).toEqual({ width: 2560, height: 1440 });
  });

  test('the order of the list does not matter', () => {
    const reversed = [...REDMI_13C_BACK].reverse();
    expect(hdTargetFromSupported('16:9', reversed, LANDSCAPE)).toEqual({ width: 2560, height: 1440 });
    expect(hdTargetFromSupported('4:3', reversed, LANDSCAPE)).toEqual({ width: 3264, height: 2448 });
  });
});

describe('photoTargetFor', () => {
  test('HD Off is exactly the old behaviour, whatever list is given', () => {
    for (const aspect of ['4:3', '16:9'] as const) {
      expect(photoTargetFor(aspect, LANDSCAPE, false, REDMI_13C_BACK)).toEqual(photoTargetResolutionFor(aspect, LANDSCAPE, false));
    }
    expect(photoTargetFor('4:3', LANDSCAPE, false)).toEqual(LANDSCAPE);
    expect(photoTargetFor('16:9', LANDSCAPE, false)).toEqual({ width: 2048, height: 1152 });
  });

  test('HD On with the device list uses the supported size; without a list it keeps the computed HD target', () => {
    expect(photoTargetFor('16:9', LANDSCAPE, true, REDMI_13C_BACK)).toEqual({ width: 2560, height: 1440 });
    expect(photoTargetFor('4:3', LANDSCAPE, true, REDMI_13C_BACK)).toEqual({ width: 3264, height: 2448 });
    expect(photoTargetFor('16:9', LANDSCAPE, true)).toEqual({ width: 4000, height: 2250 });
    expect(photoTargetFor('4:3', LANDSCAPE, true, [])).toEqual({ width: 4000, height: 3000 });
  });
});

/**
 * The library's own ranking (`Sizes+sortedByClosestTo.kt`, vision-camera 5.2.4), copied here to prove WHY the old target failed
 * and the new one works. Candidates are the sizes the library actually considered on the phone (nothing above 3264 x 2448).
 */
describe('the library ranking, on the sizes it considered on the Redmi 13C', () => {
  const penalty = (s: { width: number; height: number }, t: { width: number; height: number }) => {
    const ta = Math.max(t.width, t.height) / Math.min(t.width, t.height);
    const aa = Math.max(s.width, s.height) / Math.min(s.width, s.height);
    const diff = Math.abs(aa - ta) / ta;
    return (diff < 0.02 ? 0 : 3 * diff) + Math.abs(Math.log((s.width * s.height) / (t.width * t.height)));
  };
  const considered = REDMI_13C_BACK.filter(s => s.width * s.height <= 3264 * 2448);
  const best = (target: { width: number; height: number }) => [...considered].sort((a, b) => penalty(a, target) - penalty(b, target))[0];

  test('the OLD HD 16:9 target (4000 x 2250) is answered with a 4:3 size: the bug', () => {
    expect(best({ width: 4000, height: 2250 })).toEqual({ width: 3264, height: 2448 });
  });

  test('the NEW HD 16:9 target is answered with itself: a 16:9 size', () => {
    const target = photoTargetFor('16:9', LANDSCAPE, true, REDMI_13C_BACK);
    expect(best(target)).toEqual(target);
    expect(photoMatchesAspect('16:9', best(target))).toBe(true);
  });

  test('HD On + 4:3 and HD Off in both ratios keep their measured answers', () => {
    expect(best(photoTargetFor('4:3', LANDSCAPE, true, REDMI_13C_BACK))).toEqual({ width: 3264, height: 2448 });
    expect(best(photoTargetFor('4:3', LANDSCAPE, false))).toEqual({ width: 1920, height: 1440 });
    expect(best(photoTargetFor('16:9', LANDSCAPE, false))).toEqual({ width: 1920, height: 1088 });
  });
});
