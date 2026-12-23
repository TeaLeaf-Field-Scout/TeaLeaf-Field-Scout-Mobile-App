import type React from 'react';

/**
 * What the Submit controller hands to the Review layout. TYPES ONLY: this file imports nothing at run time, so the Review screen can
 * name the shape without importing the API layer.
 */
export interface SubmitUi {
  /** A submit is running: Back (footer, App Bar and the Android system button) and Discard are blocked. */
  locked: boolean;
  /** After a confirmed success the secondary Back is hidden; only Done is offered. */
  hideBack: boolean;
  /** The primary footer action (Submit, Try again or Done), or null. */
  primaryAction: React.ReactNode;
  /** The progress, success or error content shown in the step body. */
  body: React.ReactNode;
}
