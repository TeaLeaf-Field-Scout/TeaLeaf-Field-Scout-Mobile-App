# Brand images

Approved brand images for TeaLeaf Field Scout. The files in the first four rows are original, unmodified bytes (not resized, cropped,
recompressed or regenerated). The three files added on 2026-11-23 (the last three rows) are **derived or copied as described below**,
because the owner asked for a phone-sized background and the original 1536 x 1024 icon should stay out of the app bundle.

| File | Format | Size | Bytes | SHA-256 |
|---|---|---|---|---|
| `brand/splash-plantation.png` | PNG | 1080 x 1920 (9:16) | 2,953,845 | `4fc81d55c73134135ccbe4666642a9c0933d5850f8c002a98b5bfd5b995a8c64` |
| `brand/tealeaf-logo.png` | PNG (RGBA) | 256 x 256 | 50,147 | `0de3b7bf45d60518ea12c442fc6787a772b516093c474e376465816b283b9f31` |
| `brand/tealeaf-field-scout-logo.png` | PNG (RGBA) | 1254 x 1254 | 700,603 | `df44f3aa3aed15a15a04d6f04331a12dc9d8c5363cc5af5a887634b12932c567` |
| `brand/tealeaf-field-scout-logo-green.png` | PNG (RGBA) | 1254 x 1254 | 504,069 | `ead4b95cd12e25df8199aabe2baf78d04fe92616c7449b079bf85be9b602cf35` |
| `brand/login-splash-background.jpg` | JPEG | 1080 x 1935 | 192,325 | `a76ca36da188fdc13f6a089f5fdd1e861ac150fb4ce3791c8b52e591d56cfa96` |
| `brand/tealeaf-leaf-icon.png` | PNG (RGBA) | 512 x 512 | 191,980 | `ae875ebb47345c43454709889c7d1919da21db8f4743b7d4a8b5db60e1e6f6ea` |
| `brand/tealeaf-field-scout-wordmark.png` | PNG (RGBA) | 2172 x 724 | 469,810 | `c8e220d6e0c1c58a71213a11ff0a6ec8907a7ae2088b1a536dad347c920ac1e7` |

## Provenance

### `brand/splash-plantation.png`

- An **original AI-generated image** created for TeaLeaf Field Scout. It is not
  a stock photograph and not an image from an external photographer.
- Clean background: no text and no logo.
- Source file, copied byte-for-byte on 16 November 2026 from the project
  owner's local copy (original filename `tealeaf-sri-lanka-tea-estate-dawn.png`;
  the source is not stored in the repository). The source and the copy have the
  same SHA-256, checked with `sha256sum` and `cmp`.
- Use: Splash screen background.
- The composition (a misty hills dawn) is intentionally different from the
  393 x 852 plantation image in the Figma file, and was approved as the
  Splash background by the project owner. Not used: the 393 x 852 Figma image
  and the "Welcome Screen" mock-up.

### `brand/tealeaf-logo.png`

- The official logo: the Figma component "Brand / Logo / Official"
  (file `CzC68HQOWdqcmgtZYcF4UF`, component `11:2`, page
  "04 - Foundations: Brand Assets"), image layer "official transparent PNG,
  256 px lossless export".
- Obtained as the raw source image through the Figma `download_assets` tool.
  Its SHA-1 is `dc181bfd23e5f12bfad87be1a0cb66ede23e2f6f`, which equals the
  Figma image hash of that layer, so these are the original bytes.
- Use: none now. This is the earlier logo, which the Login and Splash brand header
  drew at 72 x 72 dp before the new logo replaced it. It is kept only as a backup,
  and is still the image of the main Figma component `11:2` (pages 00, 04, 05, 10
  and 10b were not changed). Figma page 11 now uses the green logo below instead
  (Figma image hash `33b7eab1ccefc96a3b8bb7f5f16c816273f68b0b`, equal to the
  SHA-1 of `brand/tealeaf-field-scout-logo-green.png`).

### `brand/tealeaf-field-scout-logo.png`

- The new TeaLeaf Field Scout logo: a green leaf inside scan brackets, with
  gradient bars (an icon only, with no wordmark text). Kept untouched as the
  original and as the source of the derived green logo below, which is the file the
  app displays. The old `brand/tealeaf-logo.png` is also kept as a backup.
- Source file, copied byte-for-byte on 16 November 2026 from the project
  owner's local copy (original filename `Leaf Scan Icon with Gradient Bars.png`;
  the source is left untouched and is not stored in the repository). The source
  and the copy have the same SHA-256, checked with `sha256sum`.
- 1254 x 1254, 8-bit RGBA, 700,603 bytes. The four corners are fully
  transparent. About 68% of pixels are fully transparent and about 31% are
  partially transparent. The artwork spans x 141-1100 and y 176-1075, so it has
  about 11-14% empty margin per side and is not centred exactly.
- Embeds a C2PA content-credentials chunk (`caBX`, 21,881 bytes) that names an
  AI tool as the generator. It is an AI-generated image, kept as delivered
  (the chunk is not stripped).
- Known quality notes: stray green specks and a slightly rough edge near the
  brackets and bars. Use it at a modest size (the app draws the logo at 79 dp
  in the header) unless the owner supplies a cleaned version.
- Use: none directly. Screens use the derived `brand/tealeaf-field-scout-logo-green.png`.

### `brand/tealeaf-field-scout-logo-green.png`

- DERIVED from `brand/tealeaf-field-scout-logo.png` (above, kept untouched) on 16
  November 2026. This is the logo the app displays.
- Change: only the bright lime-green highlight regions were recoloured towards the
  Sign in button green (`colors.action.primary`, `#338732`). Each pixel is blended by
  its hue (fully up to 88 degrees, not at all from 118 degrees), keeping a little of
  its original shading. Dark greens are kept, so the logo is not flattened to one colour.
- Preserved: size (1254 x 1254), aspect ratio and the alpha channel (all 1,572,516
  alpha values are byte-identical to the original; fully transparent pixels are
  untouched). After the change no bright-lime opaque pixel remains.
- Not preserved: the C2PA content-credentials chunk of the original is not carried
  into the derived file (it would no longer match the pixels). The file was
  re-encoded, so its size and hash differ from the original.
- Displayed at 79 x 79 dp (72 dp plus about 10%) on Splash and Login.
- Generated with a local, throw-away Node script (no dependency was added to the project).

### Splash and Login images added 2026-11-23 (owner decision: new Splash and Login look)

**Provenance: NOT PROVIDED.** The project owner's request left the provenance line as an unfilled placeholder, so nothing is recorded about who or
what created these images or who owns them. **Owner to complete this line before release:** `Provenance: ______`.

- `brand/login-splash-background.jpg` (used by the Splash and the Login screens, cover, under a dark gradient). **Derived** from the owner's
  file `Login and splash.jpg` (1536 x 2752 JPEG, 2,185,119 bytes, SHA-256 `a4ea9927de4baa478acece6d880f8e9756ff6db03d7e5e372398a764855edff7`):
  resized to 1080 px wide with area averaging (OpenCV `INTER_AREA`), re-encoded as JPEG quality 80 with optimised Huffman tables. The original is
  **not stored in the repository and not in the app bundle**; it stays in the owner's Downloads folder. 2,133 KB became 188 KB.
- `brand/tealeaf-leaf-icon.png` (the glossy leaf icon: Splash logo, Login header icon, and the source of the launcher icons). **Derived** from the
  owner's file `Glossy Green Leaf Analytics Logo.png` (1536 x 1024 RGBA, 1,369,487 bytes, SHA-256
  `c4c333d0448a8475390716171a4cc9f79e11745629aa521d2e62b65dc92f5f91`). The source was checked first: all four corners are fully transparent (alpha 0),
  68.5 % of the pixels are fully transparent and 28 % are solid, with no glow halo, so **no background removal was done**. It was cropped to the tight box
  of the visible artwork (alpha > 8, 993 x 869 px), centred on a square canvas (993 x 993) and scaled to 512 x 512 in premultiplied alpha
  (area averaging). The original is not stored in the repository or the bundle.
- `brand/tealeaf-field-scout-wordmark.png` (horizontal wordmark, dark text, for LIGHT backgrounds only; not used on the Splash or Login screens, which
  draw the name as live text). A **byte-for-byte copy** of the owner's `TeaLeaf Field Scout Logo.png` (the owner's `... Logo (1).png` is identical:
  same SHA-256). 2172 x 724 RGBA with transparent corners.
- `brand/splash-plantation.png` (the earlier Splash background) is **no longer used** by any screen. It is kept as the approved earlier image.
- A reference mock-up of the Login page layout was supplied by the owner as a visual reference only; it is **not an asset and not in the repository**.
- Generated with a throw-away local script (Python, OpenCV and NumPy, which were already installed; no dependency was added to the project).

## Android launcher icon (updated 2026-11-23: the glossy leaf icon)

- The launcher name is **TFS** (`android/app/src/main/res/values/strings.xml`, `app_name`). The full name, TeaLeaf Field Scout,
  stays in the app, and the package / application id (`com.tealeaf.fieldscout`) is unchanged.
- **Updated 2026-11-23:** the icon is now the glossy leaf icon above (`brand/tealeaf-leaf-icon.png`, derived from the owner's
  `Glossy Green Leaf Analytics Logo.png`; leaf in scan brackets with data bars, symbol only). The launcher files are derived by scaling only
  (area-average, premultiplied alpha). Nothing was redrawn or recoloured. The earlier green logo is kept in `brand/`.
- Android 8.0+ (adaptive icon): `mipmap-anydpi-v26/ic_launcher.xml` and `ic_launcher_round.xml`; background = the brand canvas
  colour `#F6F8F4` (`values/ic_launcher_background.xml`); foreground = `drawable-{m,h,xh,xxh,xxxh}dpi/ic_launcher_foreground.png`
  (108 / 162 / 216 / 324 / 432 px, transparent). The symbol is sized so that its **farthest visible pixel lies on the 66 dp safe circle** (33 dp from the
  centre; the artwork is 50 % of the canvas wide), so no round or squircle mask cuts the scan brackets. A square scaled to 66 % of the canvas was
  tried and rejected: its corners reach about 40 dp from the centre and a round mask clips them.
- Android 7.x and launchers that ignore adaptive icons: `mipmap-{m,h,xh,xxh,xxxh}dpi/ic_launcher.png` (rounded square) and
  `ic_launcher_round.png` (circle), 48 / 72 / 96 / 144 / 192 px, the symbol on the same background colour.
- Generated with a local, throw-away script (Python, zlib, numpy; no dependency was added to the project). A monochrome layer for
  Android 13+ themed icons was NOT added: the symbol's detail does not survive a single colour, and it needs a design decision.
- iOS: `ios/.../Images.xcassets/AppIcon.appiconset` now has every size listed in its `Contents.json` (20 to 60 pt at 2x and 3x, and the 1024 px marketing
  icon) as 3-channel PNGs with **no transparency** (the symbol on the same background, 66 % of the width). **Prepared only: iOS was not built.**
- Also added: `values/launch_colors.xml` and an `android:windowBackground` in `AppTheme` (`#214622`, the Splash's root colour) so the app starts
  without a white or black flash. A colour only, no image.
- Verified statically only (sizes, transparency, safe zone, references). It is shown on a device after the debug build.

## Rules

- Do not edit these files in place. Replacing one needs the project owner's
  approval and an update to this table.
- Do not use the indicative `sprout` icon in place of the logo.
