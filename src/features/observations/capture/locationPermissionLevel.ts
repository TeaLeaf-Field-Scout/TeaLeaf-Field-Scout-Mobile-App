/**
 * What level of location permission the app currently has (Phase 2C, P5): READ-ONLY and PASSIVE.
 *
 * It exists only so the Location screen can show a short, dismissible piece of guidance when the phone has granted
 * APPROXIMATE location only. It never asks for, changes, escalates or repeats a permission request: the reader that is
 * registered here only CHECKS the current status (Android `PermissionsAndroid.check`, which never shows a prompt).
 *
 * - `precise`: precise location is granted;
 * - `approximate`: only approximate location is granted (Android: coarse without fine);
 * - `none`: neither is granted;
 * - `unknown`: nothing could be read (no reader registered, iOS, or the check failed). Guidance is NEVER shown for it.
 *
 * The level says nothing about the accuracy of any fix. Accuracy is always classified from the value the device
 * reported (`locationAccuracy.ts`); this file never classifies or predicts it.
 *
 * The dismissal is IN MEMORY for this run of the app only (no persistence is part of this change): after the worker
 * dismisses the guidance it stays hidden until the app is restarted.
 *
 * PURE module state: no React, native or storage import.
 */

export type LocationPermissionLevel = 'precise' | 'approximate' | 'none' | 'unknown';

export type LocationPermissionLevelReader = () => Promise<LocationPermissionLevel>;

let reader: LocationPermissionLevelReader | null = null;
let dismissed = false;
const listeners = new Set<() => void>();

/** Registers the read-only reader (or removes it with `null`). Only the app start-up wiring and tests call this. */
export function setLocationPermissionLevelReader(next: LocationPermissionLevelReader | null): void {
  reader = next;
}

/** The current level. Never throws and never prompts: anything unexpected is `unknown`. */
export async function readLocationPermissionLevel(): Promise<LocationPermissionLevel> {
  if (reader === null) {
    return 'unknown';
  }
  try {
    const level = await reader();
    return level === 'precise' || level === 'approximate' || level === 'none' ? level : 'unknown';
  } catch {
    return 'unknown';
  }
}

export function isApproximateGuidanceDismissed(): boolean {
  return dismissed;
}

/** The worker dismissed the guidance: it stays hidden for the rest of this run of the app. */
export function dismissApproximateGuidance(): void {
  if (!dismissed) {
    dismissed = true;
    listeners.forEach(listener => listener());
  }
}

/** Shows the guidance again (used by tests; nothing in the app calls it). */
export function resetApproximateGuidance(): void {
  if (dismissed) {
    dismissed = false;
    listeners.forEach(listener => listener());
  }
}

export function subscribeApproximateGuidance(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
