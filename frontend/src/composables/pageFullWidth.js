import { ref, watch } from 'vue'

/**
 * Whether pages are read and edited at the full width of the window rather than in a centred column --
 * Docmost's Full width switch, from the page bar's menu. A reader's preference about every page rather
 * than a setting of one, so it is kept in this browser and applies wherever they go.
 */
const STORAGE_KEY = 'wiki.pageFullWidth'

/** On unless this reader has switched it off. */
const fullWidth = ref(localStorage.getItem(STORAGE_KEY) !== '0')

watch(fullWidth, (value) => localStorage.setItem(STORAGE_KEY, value ? '1' : '0'))

export function usePageFullWidth() {
  return fullWidth
}
