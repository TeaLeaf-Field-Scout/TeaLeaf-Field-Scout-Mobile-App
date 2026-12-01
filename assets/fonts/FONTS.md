# Fonts

Approved font set for TeaLeaf Field Scout (Figma "02 - Foundations: Typography").
All files are static TrueType fonts, copied unmodified from the prepared asset
pack `C:\TLC\TeaLeaf-Asset-Preparation`, with their original file names.

| Family | Use | Files |
|---|---|---|
| Poppins | English headings | Medium (500), SemiBold (600) |
| Inter 18pt | English body, labels, numerals | Regular (400), Medium (500), SemiBold (600) |
| Noto Sans Sinhala | Sinhala text (all styles) | Regular (400), Medium (500), SemiBold (600) |
| Noto Sans Tamil | Tamil text (all styles) | Regular (400), Medium (500), SemiBold (600) |

## Licences

All four families are licensed under the SIL Open Font License 1.1. The
unmodified licence texts are in `licenses/`:
`Inter-OFL.txt`, `Poppins-OFL.txt`, `NotoSansSinhala-OFL.txt`,
`NotoSansTamil-OFL.txt`.

## Checksums (SHA-256)

Machine-readable copy: `checksums.json`.

| File | SHA-256 |
|---|---|
| `Inter/Inter_18pt-Regular.ttf` | `3e5f90a0138b38de4cf4d779ad78391974ea1df776b9164842bdcbb60ce383c5` |
| `Inter/Inter_18pt-Medium.ttf` | `7c7206c451a89a8fa8f38f3c217f67e60b830db9e21645e36155cc62cd1f9903` |
| `Inter/Inter_18pt-SemiBold.ttf` | `a8b276e25bb13dfa39cface35cc92aff9a7d5f1b96143f0df8c66351ccfed2a4` |
| `Poppins/Poppins-Medium.ttf` | `8d909883de81344e0fbcfef30e931872e92d9aeecdf85b6dcf6e0b28c078e98e` |
| `Poppins/Poppins-SemiBold.ttf` | `248c0244b350ec68880996aa6be6d7796274b49992d5fcbbefe251906aa4ea36` |
| `NotoSansSinhala/NotoSansSinhala-Regular.ttf` | `33a77b6965e5245f1bab858ead09e4789aaa8daa918f9e26e924b016a3e1d7bd` |
| `NotoSansSinhala/NotoSansSinhala-Medium.ttf` | `71d3de7740bcf27d62ea0da2f11c15b439c517640aec5a5998311cab2f9a7942` |
| `NotoSansSinhala/NotoSansSinhala-SemiBold.ttf` | `5bfebf96d89ad431c6d35abf006fe06dcead1994598b3e16c343968b0fd2e4da` |
| `NotoSansTamil/NotoSansTamil-Regular.ttf` | `f26d8b66bf6f38dd9af6326a52188fa1a8a0b9b2905c4bd7e07c865f65a85d79` |
| `NotoSansTamil/NotoSansTamil-Medium.ttf` | `f487adb6475e71720fc18bdc55b293941ac249bc8849cb4e01dd995955d46149` |
| `NotoSansTamil/NotoSansTamil-SemiBold.ttf` | `4b9fe16bb719d439d9c6935e6e1ffe502ad5c3d58363f113f73dd5f3e7e1f6ab` |

## Android registration

React Native on Android resolves `fontFamily` from the **file name without
`.ttf`** in `android/app/src/main/assets/fonts/` (one flat folder). Those
copies are byte-identical to the files here; `__tests__/fonts.test.ts`
fails if any copy is missing, extra, or differs from `checksums.json`.

Family names used in code (see `src/theme/fonts.ts`):
`Poppins-Medium`, `Poppins-SemiBold`, `Inter_18pt-Regular`,
`Inter_18pt-Medium`, `Inter_18pt-SemiBold`, `NotoSansSinhala-{Regular,Medium,SemiBold}`,
`NotoSansTamil-{Regular,Medium,SemiBold}`.

Every text style names an exact file. `fontWeight` is **not** set together
with these families: Android does not map weights 500/600 onto custom files.

iOS font registration (`UIAppFonts`) is out of scope for now.

## Script selection (English, Sinhala, Tamil)

Poppins and Inter contain no Sinhala or Tamil glyphs. React Native cannot
declare a font stack, so the font is chosen per piece of text:

1. an explicit `lang` prop on `AppText`, otherwise
2. the script of the text itself (any Sinhala or Tamil character selects
   that script's Noto family), otherwise
3. the app's UI language (English: Poppins/Inter; Sinhala/Tamil: Noto).

Android's system fonts remain the last-resort fallback for any glyph a
selected font lacks.

## Known deviations from Figma

- **Inter optical size.** The supplied Inter files are the "18pt" optical-size
  static instances. Figma uses Inter at its default optical size, which is
  closer to 14pt. Letterforms and spacing differ slightly, most visibly at
  12-14 dp. The supplied files are used as-is; nothing was substituted.
- **Noto Latin glyphs.** In Sinhala and Tamil UI language, Latin characters
  (for example an ID such as "OBS-003") render in the Noto family, not Inter.
