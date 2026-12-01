import { colors } from '../../theme';

/**
 * Colour tones shared by the feedback components (Figma Screen Kit: the
 * Status/* badge families, node 24:401 and siblings, and Banner, 24:530).
 *
 * A tone is only a colour treatment. It carries no meaning of its own: which
 * tone a given upload, review or task state uses is decided where that state
 * is mapped, never here.
 */
export type FeedbackTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

export interface ToneColors {
  /** Fill of the badge or panel. */
  surface: string;
  /** Border of the badge or panel. */
  border: string;
  /** Text and icon colour. Figma strokes the icon in the same colour as the text. */
  foreground: string;
}

/**
 * Verified against the Figma components (variables and the icon SVG strokes):
 * the border, text and icon of a tone share one colour, except `warning`,
 * whose border is the lighter amber `warningGraphic` while its text and icon
 * stay on `status.warning`.
 *
 * DESIGN-OWNER REVIEW: Figma's Status/Task "In progress" badge draws its
 * border in `status.warning` instead of `status.warningGraphic`, unlike every
 * other warning badge (Sync, Quarantine, Correction, Review) and the Banner.
 * There is deliberately one consistent warning tone here and no per-badge
 * border override, so "In progress" will differ from Figma by that one border
 * colour until the design owner decides which is intended.
 *
 * The neutral, info, warning and error-surface colours alias provisional
 * supplementary primitives (see `PROVISIONAL_SEMANTIC_COLORS`), so these tones
 * are provisional until the palette is approved. So are the two text colours
 * used alongside them: `text.inverse` (white), which InlineMessage's offline
 * tone uses for its title, text and icon on the brand-derived
 * `background.inverse` panel, and `text.primary`, which InlineMessage uses for
 * its supporting text.
 */
export const feedbackTones: Record<FeedbackTone, ToneColors> = {
  neutral: {
    surface: colors.status.neutralSurface,
    border: colors.status.neutral,
    foreground: colors.status.neutral,
  },
  info: {
    surface: colors.status.infoSurface,
    border: colors.status.info,
    foreground: colors.status.info,
  },
  success: {
    surface: colors.status.successSurface,
    border: colors.status.success,
    foreground: colors.status.success,
  },
  warning: {
    surface: colors.status.warningSurface,
    border: colors.status.warningGraphic,
    foreground: colors.status.warning,
  },
  error: {
    surface: colors.status.errorSurface,
    border: colors.status.error,
    foreground: colors.status.error,
  },
};
