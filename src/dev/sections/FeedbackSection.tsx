// DEBUG ONLY (part of the Design Kit; see DesignKitScreen).
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../components/common/AppText';
import type { IconName } from '../../components/common/Icon';
import { InlineMessage } from '../../components/feedback/InlineMessage';
import type { InlineMessageTone } from '../../components/feedback/InlineMessage';
import { ResultState } from '../../components/feedback/ResultState';
import type { ResultTone } from '../../components/feedback/ResultState';
import { StatusBadge } from '../../components/feedback/StatusBadge';
import type { FeedbackTone } from '../../components/feedback/feedbackTones';
import { layout, semanticSpacing } from '../../theme';
import { Section } from './Section';

/**
 * Sample badges: one per tone, with neutral sample text only. The real
 * upload, review and task values are not part of this stage, so no Figma
 * status name appears here; only the tone and icon treatment is shown.
 */
const BADGE_SAMPLES: { tone: FeedbackTone; icon: IconName; label: string }[] = [
  { tone: 'neutral', icon: 'file-text', label: 'Neutral sample' },
  { tone: 'info', icon: 'clock', label: 'Info sample' },
  { tone: 'success', icon: 'check-circle', label: 'Success sample' },
  { tone: 'warning', icon: 'lock', label: 'Warning sample' },
  { tone: 'error', icon: 'alert-circle', label: 'Error sample' },
];

const MESSAGE_TONES: InlineMessageTone[] = ['info', 'warning', 'error', 'success', 'offline'];
const SUPPORTING = 'Supporting text for the sample message.';

/** Samples only, in the three languages. Sinhala and Tamil are provisional. */
const LONG = {
  en: 'A long sample label that has to wrap onto a second line',
  si: 'සිංහල නියැදි පෙළ සහ සිංහල නියැදි පෙළ',
  ta: 'தமிழ் மாதிரி உரை மற்றும் தமிழ் மாதிரி உரை',
} as const;

const LONG_BODY = {
  en: 'A long supporting sentence that also wraps onto several lines, so nothing is ever cut off, even with large system fonts.',
  si: 'සිංහල නියැදි පෙළ සහ සිංහල නියැදි පෙළ, පේළි කිහිපයකට බෙදෙන දිගු නියැදියක්.',
  ta: 'தமிழ் மாதிரி உரை மற்றும் தமிழ் மாதிரி உரை, பல வரிகளாகப் பிரியும் நீண்ட மாதிரி.',
} as const;

const LANGUAGES = ['en', 'si', 'ta'] as const;

/** Result samples: only the three approved tones, with neutral sample text. */
const RESULT_SAMPLES: { tone: ResultTone; icon: IconName; title: string }[] = [
  { tone: 'success', icon: 'check-circle', title: 'Success sample' },
  { tone: 'warning', icon: 'alert-triangle', title: 'Warning sample' },
  { tone: 'error', icon: 'alert-circle', title: 'Error sample' },
];
const RESULT_BODY = 'Supporting explanation for the sample result.';

/** The same note is in the StatusBadge documentation. */
const RADIUS_NOTE =
  'PROVISIONAL RESPONSIVE ADAPTATION, not an approved Figma change. Figma specifies radius 999 on a one-line, no-wrap badge and has no wrapped state. 16 dp (radius.card) renders the identical pill on one line; the design owner should confirm the wrapped appearance.';

/** The same note is in the ResultState documentation. */
const STROKE_NOTE =
  'PROVISIONAL VISUAL DEVIATION — approved for this implementation stage only. Figma specifies a fixed 2 dp icon stroke. The shared Icon scales its 24-unit stroke, producing approximately 3 dp at 36 dp. The shared Icon component remains unchanged. Record this discrepancy for future shared icon-system review; it is not an approved change to the Figma specification.';

export function FeedbackSection() {
  return (
    <>
      <Section
        title="Status badge"
        figma="Status/* badges 24:401, 24:428, 24:460, 24:486, 92:581 (anatomy only)"
      >
        <View style={styles.group}>
          {BADGE_SAMPLES.map((sample) => (
            <StatusBadge
              key={sample.tone}
              tone={sample.tone}
              icon={sample.icon}
              label={sample.label}
              accessibilityLabel={`Sample badge, ${sample.tone} tone`}
              testID={`kit-badge-${sample.tone}`}
            />
          ))}
        </View>

        <AppText variant="headingCard">Wrapping (280 dp wide)</AppText>
        <View style={styles.narrow}>
          {LANGUAGES.map((language) => (
            <StatusBadge
              key={language}
              tone="info"
              icon="clock"
              label={LONG[language]}
              accessibilityLabel={`Sample badge, long ${language} label`}
              testID={`kit-badge-long-${language}`}
            />
          ))}
        </View>
      </Section>

      <Section title="Inline message" figma="Banner 24:530 (5 tones)">
        <View style={styles.group}>
          {MESSAGE_TONES.map((tone) => (
            <InlineMessage
              key={tone}
              tone={tone}
              title={`${tone.charAt(0).toUpperCase()}${tone.slice(1)} sample`}
              body={SUPPORTING}
              testID={`kit-message-${tone}`}
            />
          ))}
          <InlineMessage tone="info" title="Title only, no supporting text" testID="kit-message-title-only" />
        </View>

        <AppText variant="headingCard">Wrapping (280 dp wide)</AppText>
        <View style={styles.narrow}>
          {LANGUAGES.map((language) => (
            <InlineMessage
              key={language}
              tone="warning"
              title={LONG[language]}
              body={LONG_BODY[language]}
              testID={`kit-message-long-${language}`}
            />
          ))}
        </View>
      </Section>

      <Section
        title="Result state"
        figma="Result block, no Screen Kit component: 98:6408, 31:1942, 31:1004 and 7 more"
      >
        <View style={styles.results}>
          {RESULT_SAMPLES.map((sample) => (
            <ResultState
              key={sample.tone}
              tone={sample.tone}
              icon={sample.icon}
              title={sample.title}
              body={RESULT_BODY}
              testID={`kit-result-${sample.tone}`}
            />
          ))}
          <ResultState
            tone="error"
            icon="alert-circle"
            title="Title only, no supporting text"
            testID="kit-result-title-only"
          />
        </View>

        <AppText variant="headingCard">Wrapping (280 dp wide)</AppText>
        <View style={styles.narrow}>
          {LANGUAGES.map((language) => (
            <ResultState
              key={language}
              tone="warning"
              icon="alert-triangle"
              title={LONG[language]}
              body={LONG_BODY[language]}
              testID={`kit-result-long-${language}`}
            />
          ))}
        </View>
      </Section>

      <Section title="Feedback: provisional / assumptions" figma="not specified in Figma">
        <AppText variant="bodySmall" color="secondary">
          These are presentational only: no status names, no values and no
          translations. Badge labels wrap and the badge grows (Figma: no-wrap, 30
          dp). The warning tone uses one border colour; Figma's Task badge uses a
          different amber for its border, to be reviewed by the design owner.
          Sinhala and Tamil samples are provisional text, not product strings.
        </AppText>
        <AppText variant="bodySmall" color="secondary">
          {RADIUS_NOTE}
        </AppText>
        <AppText variant="bodySmall" color="secondary">
          Result state shows only success, warning and error. Figma's Session
          Locked result uses the green surface but is not a success, so it is
          deferred until its meaning is confirmed. Two other Figma results use a
          blue info surface, which is not implemented.
        </AppText>
        <AppText variant="bodySmall" color="secondary">
          {STROKE_NOTE}
        </AppText>
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: semanticSpacing.listItemGap, alignItems: 'flex-start' },
  results: { gap: semanticSpacing.sectionGap },
  // The minimum tested component width (page 6:4), to prove wrapping.
  narrow: { width: layout.minComponentWidth, gap: semanticSpacing.listItemGap },
});
