/**
 * Frontend UI visibility feature flags.
 *
 * Flags are explicitly typed as `boolean` (rather than literal `false`) so
 * guarded JSX branches and helper references remain intact, type-checked,
 * and free of `@typescript-eslint/no-unnecessary-condition` warnings.
 */

/**
 * Controls visibility of caregiver credential, certification, training, and
 * compliance status UI surfaces.
 *
 * Hidden for 1.6.0 (wdvf3aeeyv) until caregiver verification workflows are
 * implemented in wdvf3aeeyu. Underlying routes, types, hooks, and components
 * remain intact for clean re-enablement.
 */
export const SHOW_CAREGIVER_CREDENTIALS: boolean = false;
