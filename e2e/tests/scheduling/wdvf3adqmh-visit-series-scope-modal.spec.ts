import { test } from '@playwright/test';

/**
 * wdvf3adqmh — Visit Cancel/Delete: series scope modal.
 *
 * Component and page-level behaviour (modal text, default selection, THIS_VISIT /
 * ALL_FUTURE payloads, non-series bypass, null patternId treated as standalone) is
 * covered by Vitest:
 *   - VisitSeriesScopeModal.test.tsx
 *   - VisitDetailPage.test.tsx
 *
 * The end-to-end flow needs a seeded recurring-series visit AND the confirmation
 * dialogs from sibling tickets wdvf3adqmf (Cancel) and wdvf3adqmg (Delete), neither of
 * which is merged yet. Marked fixme (not skipped silently) so it surfaces in reports
 * and is enabled when those tickets land.
 *
 * Selectors for the follow-up implementation:
 *   cancel-visit-button / delete-visit-button -> series-scope-prompt
 *   scope-option-this-visit (default) / scope-option-all-future
 *   series-scope-continue-button / series-scope-back-button
 */
test.describe('Visit series scope modal (wdvf3adqmh)', () => {
  test.fixme(
    'series visit: Cancel shows scope modal before the confirm dialog',
    async () => {
      // TODO(wdvf3adqmf): seed a visit with pattern_id, open /scheduling/visits/:id,
      // click cancel-visit-button, expect series-scope-prompt, choose ALL_FUTURE,
      // continue, expect cancel-visit-confirm-dialog.
    },
  );

  test.fixme(
    'series visit: Delete shows scope modal before the confirm dialog',
    async () => {
      // TODO(wdvf3adqmg): same flow with delete-visit-button.
    },
  );

  test.fixme(
    'standalone visit: Cancel/Delete skip the scope modal',
    async () => {
      // TODO(wdvf3adqmf, wdvf3adqmg): seed visit with pattern_id NULL, expect no
      // series-scope-prompt and the confirm dialog directly.
    },
  );
});
