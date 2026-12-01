# Native-speaker review: map strings (Sinhala and Tamil)

Every new or changed map string, in English, Sinhala and Tamil. **The Sinhala and Tamil texts are PROVISIONAL**: they were written by the
developer assistant, not by a native speaker, and have not been reviewed. Please check each one for meaning, tone, spelling and that the
words fit a small phone screen. Placeholders such as `{{meters}}`, `{{source}}`, `{{provider}}` and `{{cdn}}` must stay exactly as written.

Notes for the reviewer:
- "Device GPS" / "Manual Selection" come from the existing `capture.location.source.*` strings (not part of this list).
- The accuracy is a distance the phone reports, in metres; the circle is described as "how far off the position could be".
- "Nothing is saved or sent" (follow text) is a privacy promise: please keep its meaning exact.
- Letter spacing is off for Sinhala and Tamil by design.

Generated from `src/i18n/locales/{en,si,ta}.json`; the keys are the exact JSON paths.

## New in this task (Map tab, accuracy circle, follow, details card)

| Key | English | Sinhala (provisional) | Tamil (provisional) |
| --- | --- | --- | --- |
| `map.recenter` | Centre the map on my location | සිතියම මගේ ස්ථානයට මධ්‍යගත කරන්න | வரைபடத்தை என் இருப்பிடத்தில் மையப்படுத்து |
| `map.summary` | ± {{meters}} m · {{source}} | ± {{meters}} m · {{source}} | ± {{meters}} m · {{source}} |
| `map.summaryUnknown` | Accuracy not reported · {{source}} | නිරවද්‍යතාවය වාර්තා නොවීය · {{source}} | துல்லியம் தெரிவிக்கப்படவில்லை · {{source}} |
| `map.expand` | Show location details | ස්ථාන විස්තර පෙන්වන්න | இருப்பிட விவரங்களைக் காட்டு |
| `map.collapse` | Hide location details | ස්ථාන විස්තර සඟවන්න | இருப்பிட விவரங்களை மறை |
| `map.follow` | Follow my location | මගේ ස්ථානය අනුගමනය කරන්න | என் இருப்பிடத்தைப் பின்தொடர் |
| `map.followHint` | Updates your position while this tab is open. Nothing is saved or sent. | මෙම ටැබය විවෘතව ඇති තුරු ඔබගේ ස්ථානය යාවත්කාලීන කරයි. කිසිවක් සුරකින හෝ යවන්නේ නැත. | இந்தத் தாவல் திறந்திருக்கும் வரை உங்கள் நிலையைப் புதுப்பிக்கும். எதுவும் சேமிக்கப்படாது, அனுப்பப்படாது. |
| `map.refreshFailedTitle` | Couldn’t update your location | ඔබගේ ස්ථානය යාවත්කාලීන කළ නොහැකි විය | உங்கள் இருப்பிடத்தைப் புதுப்பிக்க முடியவில்லை |
| `map.refreshFailedBody` | Your last position is still shown. | ඔබගේ අවසාන ස්ථානය තවමත් පෙන්වයි. | உங்கள் கடைசி நிலை இன்னும் காட்டப்படுகிறது. |
| `map.openSettings` | Open settings | සැකසුම් විවෘත කරන්න | அமைப்புகளைத் திற |
| `map.noAccuracyTitle` | Accuracy not reported | නිරවද්‍යතාවය වාර්තා නොවීය | துல்லியம் தெரிவிக்கப்படவில்லை |
| `map.noAccuracyBody` | Your phone did not say how accurate this position is, so no accuracy circle is drawn. | මෙම ස්ථානය කෙතරම් නිරවද්‍යදැයි ඔබගේ දුරකථනය නොකීවෙන් නිරවද්‍යතා වෘත්තයක් අඳිනු නොලැබේ. | இந்த நிலை எவ்வளவு துல்லியமானது என்பதை உங்கள் தொலைபேசி கூறவில்லை, எனவே துல்லிய வட்டம் வரையப்படவில்லை. |
| `map.accuracyCircleNote` | The circle shows the accuracy reported by your phone. Your real position can be anywhere inside it, or beyond. | වෘත්තය පෙන්වන්නේ ඔබගේ දුරකථනය වාර්තා කළ නිරවද්‍යතාවයයි. ඔබගේ සැබෑ ස්ථානය එහි ඇතුළත හෝ ඉන් ඔබ්බෙන් විය හැක. | வட்டம் உங்கள் தொலைபேசி தெரிவித்த துல்லியத்தைக் காட்டுகிறது. உங்கள் உண்மையான நிலை அதற்குள் அல்லது அதற்கு அப்பால் எங்கும் இருக்கலாம். |

## Map tab wording (nothing is recorded there)

| Key | English | Sinhala (provisional) | Tamil (provisional) |
| --- | --- | --- | --- |
| `map.tab.markerCaption` | The marker shows your current position ({{source}}). Nothing is recorded. | සලකුණ ඔබගේ වත්මන් ස්ථානය ({{source}}) පෙන්වයි. කිසිවක් වාර්තා නොවේ. | குறிப்பான் உங்கள் தற்போதைய நிலையை ({{source}}) காட்டுகிறது. எதுவும் பதிவு செய்யப்படாது. |
| `map.tab.mapLabel` | Map showing your current position | ඔබගේ වත්මන් ස්ථානය පෙන්වන සිතියම | உங்கள் தற்போதைய நிலையைக் காட்டும் வரைபடம் |
| `map.tab.offline` | The map can’t load without an internet connection. Your position is not affected. | අන්තර්ජාල සම්බන්ධතාවයකින් තොරව සිතියම පූරණය කළ නොහැක. ඔබගේ ස්ථානයට බලපෑමක් නැත. | இணைய இணைப்பு இல்லாமல் வரைபடத்தை ஏற்ற முடியாது. உங்கள் நிலை பாதிக்கப்படாது. |
| `map.tab.failedBody` | The map service isn’t available right now. Your position is not affected. | සිතියම් සේවාව දැනට ලබාගත නොහැක. ඔබගේ ස්ථානයට බලපෑමක් නැත. | வரைபடச் சேவை இப்போது கிடைக்கவில்லை. உங்கள் நிலை பாதிக்கப்படாது. |
| `map.tab.slowBody` | The map may not be available without an internet connection. Your position is not affected. | අන්තර්ජාල සම්බන්ධතාවයකින් තොරව සිතියම ලබාගත නොහැකි විය හැක. ඔබගේ ස්ථානයට බලපෑමක් නැත. | இணைய இணைப்பு இல்லாமல் வரைபடம் கிடைக்காமல் போகலாம். உங்கள் நிலை பாதிக்கப்படாது. |
| `map.tab.invalidLocation` | This position can’t be shown on the map. | මෙම ස්ථානය සිතියමේ පෙන්විය නොහැක. | இந்த நிலையை வரைபடத்தில் காட்ட முடியாது. |

## Changed in this task

| Key | English | Sinhala (provisional) | Tamil (provisional) |
| --- | --- | --- | --- |
| `map.lowAccuracyBody` | Your phone reported a position with low accuracy. The circle shows how far off it could be; your real position may be anywhere inside it or beyond. It is shown here only and is not recorded. | ඔබගේ දුරකථනය අඩු නිරවද්‍යතාවයකින් ස්ථානයක් වාර්තා කළේය. වෘත්තය පෙන්වන්නේ එය කොපමණ දුරට වැරදි විය හැකිදැයි යන්නයි. එය මෙහි පමණක් පෙන්වන අතර වාර්තා නොකෙරේ. | உங்கள் தொலைபேசி குறைந்த துல்லியத்துடன் ஒரு நிலையைத் தெரிவித்தது. வட்டம் அது எவ்வளவு தவறாக இருக்கலாம் என்பதைக் காட்டுகிறது. இது இங்கு மட்டுமே காட்டப்படும்; பதிவு செய்யப்படாது. |

## Changed earlier on 2026-11-23 (place card wording)

| Key | English | Sinhala (provisional) | Tamil (provisional) |
| --- | --- | --- | --- |
| `capture.location.place.explanation` | Approximate nearby place based on your current location reading. This is not a verified address. | ඔබගේ වත්මන් ස්ථාන කියවීම මත පදනම්ව ආසන්නතම ස්ථානයකි. මෙය සත්‍යාපනය කළ ලිපිනයක් නොවේ. | உங்கள் தற்போதைய இருப்பிட அளவீட்டின் அடிப்படையில் அருகிலுள்ள தோராயமான இடம். இது சரிபார்க்கப்பட்ட முகவரி அல்ல. |
| `capture.location.place.noNearby` | No known village or town is close to this location. Your location reading is not affected. | මෙම ස්ථානයට ආසන්නව දන්නා ගමක් හෝ නගරයක් නැත. ඔබගේ ස්ථාන කියවීම වෙනස් නොවේ. | இந்த இடத்திற்கு அருகில் அறியப்பட்ட கிராமம் அல்லது நகரம் இல்லை. உங்கள் இருப்பிட அளவீடு மாறாது. |
| `capture.location.place.unavailable` | The nearby place name couldn’t be found. Your location reading is not affected. | ආසන්න ස්ථානයේ නම සොයාගත නොහැකි විය. ඔබගේ ස්ථාන කියවීම වෙනස් නොවේ. | அருகிலுள்ள இடத்தின் பெயரைக் கண்டறிய முடியவில்லை. உங்கள் இருப்பிட அளவீடு மாறாது. |

## Added earlier on 2026-11-23 (Map privacy, nearby road), listed so they are reviewed together

| Key | English | Sinhala (provisional) | Tamil (provisional) |
| --- | --- | --- | --- |
| `capture.location.map.privacyLink` | Map privacy | සිතියමේ පෞද්ගලිකත්වය | வரைபடத் தனியுரிமை |
| `capture.location.map.privacyClose` | Close | වසන්න | மூடு |
| `capture.location.map.privacy` | This map loads tiles from {{provider}}, a third party, and its content-delivery network ({{cdn}}). They can see your phone’s IP address and the area you are viewing. Your name, Worker ID and photos are not sent, and neither are your GPS coordinates. | මෙම සිතියම තෙවන පාර්ශවයක් වන {{provider}} වෙතින් සහ එහි අන්තර්ගත බෙදාහැරීමේ ජාලය ({{cdn}}) වෙතින් සිතියම් කොටස් පූරණය කරයි. ඔවුන්ට ඔබේ දුරකථනයේ IP ලිපිනය සහ ඔබ නරඹන ප්‍රදේශය දැකිය හැක. ඔබේ නම, සේවක හැඳුනුම් අංකය සහ ඡායාරූප යවනු නොලැබේ; ඔබේ GPS ඛණ්ඩාංකද යවනු නොලැබේ. | இந்த வரைபடம் மூன்றாம் தரப்பான {{provider}}-இடமிருந்தும் அதன் உள்ளடக்க விநியோக வலையமைப்பிலிருந்தும் ({{cdn}}) வரைபடத் துண்டுகளை ஏற்றுகிறது. உங்கள் தொலைபேசியின் IP முகவரியையும் நீங்கள் பார்க்கும் பகுதியையும் அவர்கள் காண முடியும். உங்கள் பெயர், பணியாளர் அடையாள எண், புகைப்படங்கள் அனுப்பப்படுவதில்லை; உங்கள் GPS ஆயத்தொலைவுகளும் அனுப்பப்படுவதில்லை. |
| `capture.location.map.nearbyRoad` | Nearby road (from map) | අවට මාර්ගය (සිතියමෙන්) | அருகிலுள்ள சாலை (வரைபடத்திலிருந்து) |

## Changed on 2026-11-24 (Map tab declutter, UI batch 1)

All Sinhala and Tamil text below is PROVISIONAL and needs native-speaker review. `map.readyBody` changed: it no longer says the map "never changes a recorded location".

| Key | English | Sinhala (provisional) | Tamil (provisional) |
| --- | --- | --- | --- |
| `map.readyBody` | Choose “Show my location” to see your position on the map. The map loads when a location is shown. Nothing is recorded. | සිතියමේ ඔබේ ස්ථානය බැලීමට “මගේ ස්ථානය පෙන්වන්න” තෝරන්න. ස්ථානයක් පෙන්වන විට සිතියම පූරණය වේ. කිසිවක් වාර්තා නොවේ. | வரைபடத்தில் உங்கள் இருப்பிடத்தைக் காண “என் இருப்பிடத்தைக் காட்டு” என்பதைத் தேர்ந்தெடுக்கவும். இருப்பிடம் காட்டப்படும்போது வரைபடம் ஏற்றப்படும். எதுவும் பதிவு செய்யப்படாது. |
| `map.creditShort` | © OpenStreetMap | © OpenStreetMap | © OpenStreetMap |
| `map.creditInfoLabel` | Map credits and privacy | සිතියමේ පිළිගැනීම් සහ පෞද්ගලිකත්වය | வரைபட ஆதாரங்கள் மற்றும் தனியுரிமை |
| `map.creditInfoTitle` | Map credits | සිතියමේ පිළිගැනීම් | வரைபட ஆதாரங்கள் |
| `map.creditInfoClose` | Close | වසන්න | மூடு |
| `map.creditInfoOpened` | Map credits opened | සිතියමේ පිළිගැනීම් විවෘතයි | வரைபட ஆதாரங்கள் திறக்கப்பட்டன |
| `map.creditInfoClosed` | Map credits closed | සිතියමේ පිළිගැනීම් වසා ඇත | வரைபட ஆதாரங்கள் மூடப்பட்டன |
| `map.creditSentence` | This map shows your current position. Nothing is recorded. | මෙම සිතියම ඔබේ වත්මන් ස්ථානය පෙන්වයි. කිසිවක් වාර්තා නොවේ. | இந்த வரைபடம் உங்கள் தற்போதைய நிலையைக் காட்டுகிறது. எதுவும் பதிவு செய்யப்படாது. |
| `map.accuracyLabel` | Accuracy | නිරවද්‍යතාව | துல்லியம் |
| `map.accuracyWords.excellent` | Excellent | විශිෂ්ට | சிறந்தது |
| `map.accuracyWords.good` | Good | හොඳයි | நன்று |
| `map.accuracyWords.fair` | Fair | මධ්‍යස්ථ | சராசரி |
| `map.accuracyWords.poor` | Poor | දුර්වල | மோசம் |
| `map.accuracyWords.veryPoor` | Very poor | ඉතා දුර්වල | மிக மோசம் |
| `map.accuracyWords.unknown` | Not reported | වාර්තා කර නැත | தெரிவிக்கப்படவில்லை |
| `map.expandedAnnouncement` | Location details shown | ස්ථාන විස්තර පෙන්වයි | இருப்பிட விவரங்கள் காட்டப்படுகின்றன |
| `map.collapsedAnnouncement` | Location details hidden | ස්ථාන විස්තර සඟවා ඇත | இருப்பிட விவரங்கள் மறைக்கப்பட்டன |
| `map.loadingHint` | The first load can take up to 20 seconds. | පළමු පූරණය තත්පර 20ක් පමණ ගත විය හැක. | முதல் ஏற்றம் 20 வினாடி வரை ஆகலாம். |
