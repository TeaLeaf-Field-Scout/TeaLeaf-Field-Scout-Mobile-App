# UI patterns for a shorter screen

Why: a field worker (outdoors, sun glare, one hand, often large font, English / Sinhala / Tamil) should see fewer details per
screen. The audit is `docs/test-reports/UI_DECLUTTER_AUDIT.md`. These three shared components are how a screen gets shorter
without losing anything. They are generic: no map, location or feature code, and every string comes from the caller.

| Component | File | Use it for |
|---|---|---|
| `InfoSheet` | `src/components/disclosure/InfoSheet.tsx` | A longer explanation, credits, a notice or a legal text that the worker needs only now and then. A 48 dp ⓘ opens a bottom sheet. |
| `CollapsibleDetails` | `src/components/disclosure/CollapsibleDetails.tsx` | A block of secondary fields or rows that belongs to the screen (coordinates, extra form fields, technical values). A "Details" row opens it in place. |
| `StatusWord` / `statusWordFor` | `src/components/common/StatusWord.tsx` | A number that is better read as a word ("Good", "Fair", "Poor"). The caller passes the thresholds and the words; the number goes under Details. |

## One switch

Every on/off setting uses `Switch` (`src/components/common/Switch.tsx`): a visible track in both states (OFF neutral with at least 3:1 contrast, ON green), a state
word ("On" / "Off") so the state is not colour-only, a 48 dp target, role "switch". Do not use the stock React Native `Switch` (a test fails if it is used).

## When to use which

- **A sentence or two that explains something** (why, how, who can see it): `InfoSheet`. The screen keeps a short label or nothing.
- **Fields or rows the worker may want to check or edit**: `CollapsibleDetails`. It opens in place, so the worker keeps their place.
- **A raw number** (metres, a count, an age): `StatusWord` for the word; the exact number is shown inside `CollapsibleDetails`.
- **Never both for the same content.** If it is a field the worker fills in, it is Details (never an ⓘ). If it is only read, it may be an ⓘ.
- **Errors open Details.** Pass `errorOpen` to `CollapsibleDetails` whenever a field inside has a validation error. This is a rule for every screen: an error must never sit behind a collapsed header.

## Never hide (these stay visible, or one tap away only where stated)

Never move these under a collapsed expander. Where the audit says "ⓘ", the content is reachable in **one tap** and the visible
label stays on screen.

1. **Legal and attribution:** the map credit text, both credit links, place-data credits (GeoNames, Wikidata). A short credit stays visible on the map; the full line and links are in an `InfoSheet` that is one tap away and always reachable.
2. **Privacy links:** Map privacy (reachable in one tap from the map).
3. **Safety and permission warnings:** low or missing accuracy, location failed (with "your last position is still shown"), permission denied with its settings shortcut, GPS off, camera access off.
4. **PDF v1.9 mandatory fields and controls:** Division (read-only), Task Category (read-only), the camera controls (Flash, Aspect Ratio, HD, Blur, Leaf Guide, Zoom), the password-requirements checklist, the language control, Offline Login only while offline, Remember Me.
5. **Errors:** every validation and failure message.
6. **Offline state:** the offline indicator and banner.
7. **Upload Status and Review Status chips:** always two separately labelled chips on a record.

## Rules for every change

- **Move elements, never rename existing testIDs.** Tests and device scripts find things by testID. If an element moves into a
  sheet or an expander, keep its testID. A new element gets a new testID.
- **Keep the three language files identical.** Same keys in `en.json`, `si.json` and `ta.json`. New Sinhala and Tamil text is
  provisional: add it to the native-review list (`docs/i18n/`).
- **Indic text:** no letter spacing and no upper-case for Sinhala or Tamil (use `AppText`, which enforces it). Rows must stack at the
  largest font size (1.3): labels wrap, they are never cut or ellipsized.
- **Touch targets:** 48 dp minimum (`touchTargetMin`).
- **Reading order equals visual order** (TalkBack).
- **Log every changed screen in `docs/DEVIATIONS.md`** (what moved, what is now behind an ⓘ or Details, which strings are new).
- **Do not change the Capture step or other screens as a side effect.** Shared code used by two screens needs a flag, not a change to the other screen.

## Using the components

```tsx
<InfoSheet
  title={t('x.infoTitle')}
  triggerLabel={t('x.infoOpen')}
  closeLabel={t('x.close')}
  openAnnouncement={t('x.infoOpened')}
  closeAnnouncement={t('x.infoClosed')}
>
  <AppText>{t('x.longText')}</AppText>
</InfoSheet>

<CollapsibleDetails label={t('x.details')} errorOpen={hasFieldError}>
  {/* secondary fields */}
</CollapsibleDetails>

<StatusWord value={meters} thresholds={WORDS} unknownWord={t('x.unknown')} detailLabel={t('x.exact', { meters })} />
```

`StatusWord` owns no thresholds. Pass a constant (for example the existing provisional accuracy bands) and the translated words;
do not invent a new threshold inside a screen.
