/**
 * What a page's status looks like, as Confluence's content status does: a small uppercase lozenge, grey
 * while the page is being written, amber while it waits for somebody to look it over, green once it has
 * been checked. The server holds the same three values (`PAGE_STATUSES` in `models/pages.ts`).
 *
 * Every icon is written out literally: the build inlines the ones it can find in the source (see
 * `scripts/generate-icons.mjs`), and one assembled at runtime would not be among them.
 */
export const PAGE_STATUSES = [
  { value: 'draft', icon: 'tabler:pencil', label: 'common.status.draft' },
  { value: 'readyForReview', icon: 'tabler:eye-check', label: 'common.status.readyForReview' },
  { value: 'verified', icon: 'tabler:rosette-discount-check', label: 'common.status.verified' }
]

/** The status with this value, the first (draft) for anything else. */
export function pageStatusOf(value) {
  return PAGE_STATUSES.find((status) => status.value === value) ?? PAGE_STATUSES[0]
}
