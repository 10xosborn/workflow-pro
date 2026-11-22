// The crew's way in before the first check-in (PLAN.md section 14; DS-14): consent in plain words,
// a location explainer ("Keep 'Precise' on"), the phone's prompt, a camera explainer, then the
// phone's prompt. Each step shows only while it has something to ask, so a phone that has asked
// before goes straight to measuring, and a reinstalled app asks only for the phone's permissions.

export type WayInStep = 'consent' | 'location' | 'camera';

/** A phone permission as the app sees it: granted, denied or not asked yet; null while it's read. */
export type Permission = 'granted' | 'denied' | 'undetermined' | null;

export type WayInState = {
  /** Location and photo consent, on now (contract_overview). */
  consents: { location: boolean; photos: boolean };
  /** Location consent given at some point; undefined while that's still being read. */
  locationGiven: boolean | undefined;
  location: Permission;
  camera: Permission;
};

/**
 * The step still to come, 'reading' while what decides it loads, or null once there's none. Consent
 * never given is asked for here; consent withdrawn since is the check-in's own row, which points to
 * the consent settings (section 14's table). The camera's step comes only with photo consent on.
 */
export function wayInStep(state: WayInState): WayInStep | 'reading' | null {
  if (!state.consents.location) {
    if (state.locationGiven === undefined) return 'reading';
    return state.locationGiven ? null : 'consent';
  }
  if (state.location === null) return 'reading';
  if (state.location === 'undetermined') return 'location';
  if (!state.consents.photos) return null;
  if (state.camera === null) return 'reading';
  return state.camera === 'undetermined' ? 'camera' : null;
}
