# Map phase 2 and 3: manual device checklist

For the owner to run by hand on the Redmi 13C after reloading the app (JS only; no rebuild). The assistant makes no GPS read, map
request, screenshot or UI dump. Every item is **NOT verified on a device** until you tick it. Take notes (not coordinates) of what you see.

Before you start: Metro is serving `C:\TLB`; `adb reverse tcp:8081 tcp:8081` is present; reload the app. Use outdoors for the GPS items
(indoors the accuracy is poor, which is itself a useful low-accuracy test).

## A. Map tab, first use
1. Open the **Map** tab. Expect: the "See where you are" page and a "Show my location" button; **no map, no GPS prompt yet**.
2. Tap **Show my location**. Allow the permission if asked. Expect: a full-height map (it does not scroll the page), a blue ring and dot,
   and a pale blue **accuracy circle** around it. While the tiles load a **"Loading map…"** box is visible (the first load can take 10-20 s).
   The card at the bottom shows the **nearby place name** and the **accuracy as a word** (Excellent / Good / Fair / Poor / Very poor), with
   the refresh and expand buttons and the Follow switch. No "Device GPS" wording, no coordinates while it is collapsed.
3. A short **"© OpenStreetMap"** is always on the map, under the card (never hidden by it), with an **ⓘ** button. Tap the ⓘ: the sheet shows the
   sentence "This map shows your current position. Nothing is recorded.", the **full attribution line**, **both credit links**, the place-data
   credit and the **Map privacy** link. Check this with the card collapsed and expanded.

## B. Accuracy circle and marker
4. The circle's size looks plausible for the "± N m" (larger when N is larger). Zoom in and out: the circle keeps its real-world size.
5. Tap the **update** button (circular arrows) in the card. Expect: the marker, the circle and the camera move to the new position,
   **without leaving the screen** and without the map reloading.
6. With GPS (location services) switched **off** in the phone's quick settings, tap update. Expect: your last position stays on the map, and a
   warning says the update failed with the "location services are off" text. Switch GPS on again, tap update: the warning goes away.
7. Indoors / poor sky view: if the accuracy is large (about 100 m or more) a **low accuracy** warning shows even when the card is collapsed,
   and says the circle is not certainty.

## C. Pan, zoom, re-centre
8. Drag the map: it pans. Pinch and double-tap: it zooms. It does **not** rotate or tilt. The marker and the numbers do not change.
9. Pan away, then tap the **locate** button (top right of the map, a crosshair). Expect: the map eases back to the marker. >= 48 dp.
   The button is **always visible** (before and after a pan); it does not appear only after panning.
10. Open the **Capture** wizard to the Location step: its small map is **not** draggable (the page scrolls normally over it).

## D. Details card
11. Tap the **chevron** button: the card expands, in this order: nearby place name, "Nearby road (from map)" when there is one, latitude and
    longitude (5 decimals), the accuracy in metres, the low-accuracy warning (only for Fair, Poor, Very poor) and, after a permission problem,
    "Open settings". It stays below the top of the map and scrolls **inside** the card. Tap again: it collapses. TalkBack announces
    "Location details shown" / "Location details hidden", and reads the card top to bottom in the same order.
12. Largest font size (Settings > Display) and **Sinhala** and **Tamil**: the expanded card **never covers the page header, the status-bar area
    or the page title** (this overflowed in Tamil and Sinhala in the 2026-11-24 device run), text is not clipped, buttons are easy to tap.
    Only the card content scrolls.

## E. Follow my location
13. The **Follow my location** slide switch is **off** by default (a grey track, the thumb at the left, the word "Off"). Turn it on (a green track, the thumb at the right, the word "On") and walk a few metres: the marker and circle update; the update button
    disappears while following. Turn it off: updates stop.
14. While following: switch to another tab, then back: Follow is **off** again (it never resumes by itself).
15. While following: press Home (app to the background) and return: Follow is **off**.
16. While following: switch GPS off in quick settings. Expect: following stops, the last position stays, the "location services are off"
    message shows with the update button back.
17. While following: sign out (or leave via the profile). Return: Follow is off. (Nothing is saved: no trail, nothing sent.)
18. Battery: leave Follow on for ten minutes and note the battery change (informational).

## F. States
19. Permission **denied**: in the phone's app settings remove the location permission, open Map, tap Show my location: the permission message and
    an **Open settings** button appear (tap it: the system settings open).
20. **No fix / timeout**: from inside a building, tap Show my location; expect the "No location found" message with a retry.
21. **Offline**: switch Wi-Fi/mobile data off with a position shown: the map says it can't load without a connection and "Your position is not
    affected"; the card and numbers stay. (Change connectivity yourself; the assistant will not.)
22. **Slow / failed map**: only if you can reproduce it; "Try again" appears.

## G. Wording
23. On the Map tab no text says "recorded location" (it says "current position" and "Nothing is recorded"); the Capture step still does.
24. Sinhala and Tamil: read every new text for sense and spelling (list in `docs/i18n/NATIVE_REVIEW_MAP_STRINGS.md`).

## H. Not testable by the assistant
Everything above. Also unverified: real rendering of the circle layers, gesture feel on the real map, throttle behaviour with a real watch,
and TalkBack reading order.
