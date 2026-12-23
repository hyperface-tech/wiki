<template>
  <div class="search-results">
    <div class="search-results-head">
      <w-btn
        class="search-results-filterbtn"
        flat
        no-caps
        size="sm"
        :label="t('search.filters')"
        :aria-expanded="state.filtersOpen"
        @mousedown.prevent
        @click="toggleFilters">
        <span v-if="activeFilterCount > 0" class="search-results-badge">{{
          activeFilterCount
        }}</span>
        <w-icon
          class="search-results-chevron"
          :class="{ 'is-open': state.filtersOpen }"
          name="mdi:chevron-down" />
      </w-btn>
      <w-space />
      <i18n-t
        v-if="hasCriteria && !isSearching"
        class="text-caption"
        keypath="search.totalResults"
        tag="span"
        :plural="state.total">
        <strong>{{ state.total }}</strong>
      </i18n-t>
    </div>

    <div v-show="state.filtersOpen" class="search-results-filters">
      <w-input
        dense
        prefix="/"
        :placeholder="t('search.filterPath')"
        :aria-label="t('search.filterPath')"
        v-model="state.filters.path">
        <template #prepend><w-icon name="la:caret-square-right" size="xs" /></template>
      </w-input>
      <w-select
        menu-class="search-results-menu"
        v-model="state.filters.tags"
        :options="tags"
        dense
        options-dense
        use-input
        use-chips
        multiple
        hide-dropdown-icon
        :aria-label="t('search.filterTags')"
        :placeholder="state.filters.tags.length < 1 ? t('search.filterTags') : ''">
        <template #prepend><w-icon name="la:hashtag" size="xs" /></template>
      </w-select>
      <w-select
        menu-class="search-results-menu"
        v-if="hasMultipleLocales"
        v-model="state.filters.locales"
        emit-value
        map-options
        dense
        multiple
        options-dense
        option-value="code"
        option-label="name"
        :aria-label="t('search.filterLocale')"
        :options="siteStore.locales.active"
        :display-value="localeFilterLabel">
        <template #prepend><w-icon name="la:language" size="xs" /></template>
      </w-select>
      <w-select
        menu-class="search-results-menu"
        v-model="state.filters.editor"
        emit-value
        map-options
        dense
        :aria-label="t('search.filterEditor')"
        :options="editors">
        <template #prepend><w-icon name="la:pen-nib" size="xs" /></template>
      </w-select>
      <w-select
        menu-class="search-results-menu"
        v-model="state.filters.publishState"
        emit-value
        map-options
        dense
        :aria-label="t('search.filterPublishState')"
        :options="publishStates">
        <template #prepend><w-icon name="la:traffic-light" size="xs" /></template>
      </w-select>
      <w-select
        menu-class="search-results-menu"
        v-model="state.filters.orderBy"
        emit-value
        map-options
        dense
        :aria-label="t('search.sortBy')"
        :options="orderByOptions">
        <template #prepend><w-icon name="la:sort" size="xs" /></template>
      </w-select>
      <div class="search-results-filteractions">
        <w-btn
          flat
          no-caps
          size="sm"
          :icon="
            state.filters.orderByDirection === 'desc' ? 'mdi:transfer-down' : 'mdi:transfer-up'
          "
          :label="
            state.filters.orderByDirection === 'desc'
              ? t('search.descending')
              : t('search.ascending')
          "
          @click="flipDirection" />
        <w-space />
        <w-btn
          flat
          no-caps
          size="sm"
          icon="tabler:filter-off"
          :label="t('search.resetFilters')"
          :disable="activeFilterCount < 1"
          @click="resetFilters" />
      </div>
    </div>

    <div class="search-results-progress" :class="{ 'is-active': isSearching }" aria-hidden="true" />

    <div
      ref="listEl"
      class="search-results-list relative"
      :class="{ 'is-searching': isSearching }"
      :aria-busy="isSearching">
      <div v-if="state.results.length < 1 && isSearching" class="search-results-skeleton">
        <div v-for="n of 3" :key="n" class="search-results-skeleton-row">
          <span class="search-results-skeleton-tile" />
          <span class="search-results-skeleton-lines">
            <span />
            <span />
          </span>
        </div>
      </div>
      <div v-else-if="!hasCriteria" class="search-results-empty">
        <em>{{ t('search.dialogEmpty') }}</em>
      </div>
      <div v-else-if="state.results.length < 1" class="search-results-empty">
        <i18n-t v-if="props.query" keypath="search.noResults" tag="span">
          <strong>{{ props.query }}</strong>
        </i18n-t>
        <span v-else>{{ t('search.noResultsFilters') }}</span>
      </div>
      <div v-else class="search-results-group">{{ t('search.groupPages') }}</div>
      <ul v-if="state.results.length > 0" class="search-results-results" role="listbox">
        <li v-for="(item, idx) of state.results" :key="`${item.locale}:${item.id}`" role="none">
          <router-link
            :id="`search-results-result-${idx}`"
            class="search-results-result"
            :class="{ 'is-active': idx === state.activeIndex }"
            :to="pageUrl(item)"
            role="option"
            :aria-selected="idx === state.activeIndex"
            @mouseenter="state.activeIndex = idx"
            @click="emit('navigate')">
            <span class="search-results-result-icon">
              <w-icon :name="item.icon || defaultPageIcon" />
            </span>
            <span class="search-results-result-body">
              <span class="search-results-result-title">{{ item.title }}</span>
              <span class="search-results-result-meta">
                <template v-for="(crumb, ci) of crumbsOf(item)" :key="ci">
                  <w-icon
                    v-if="ci > 0"
                    class="search-results-result-sep"
                    name="mdi:chevron-right" />
                  <span>{{ crumb }}</span>
                </template>
                <span class="search-results-result-dot" aria-hidden="true">·</span>
                <span>{{ humanizeDate(item.updatedAt) }}</span>
              </span>
              <span
                v-if="item.highlight"
                class="search-results-result-snippet"
                v-html="item.highlight" />
              <span v-else-if="item.description" class="search-results-result-snippet">{{
                item.description
              }}</span>
            </span>
          </router-link>
        </li>
        <li v-if="hasMore" ref="sentinel" class="search-results-more" role="none">
          <w-circular-progress v-if="state.loadingMore" indeterminate rounded size="16px" />
          <button v-else type="button" @mousedown.prevent @click="loadMore">
            {{ t('search.loadMore') }}
          </button>
        </li>
      </ul>
    </div>

    <div class="search-results-foot">
      <w-btn
        flat
        no-caps
        size="sm"
        icon="tabler:external-link"
        :label="t('search.openFull')"
        @mousedown.prevent
        @click="openFullSearch" />
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { debounce } from 'es-toolkit/function'

import { notify } from '@/composables/notify'
import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'
import { DEFAULT_PAGE_ICON } from '@/stores/page'
import { apiErrorMessage } from '@/helpers/apiError'
import { pageIconColorToken } from '@/helpers/pageIconColors'

/** Where the query and its filters are kept, so the next time the dialog opens it is as it was left. */
const STORAGE_KEY = 'search-results'

/** One search's depth. The API caps it at 100. */
const PAGE_SIZE = 25

const props = defineProps({
  /** What the header's field holds. Typing there is what searches; the filters are this panel's own. */
  query: {
    type: String,
    default: ''
  }
})

/** A result was chosen, or the full search opened: the panel has done its job and can be put away. */
const emit = defineEmits(['navigate'])

const { t } = useI18n()
const router = useRouter()
const siteStore = useSiteStore()
const userStore = useUserStore()

const defaultPageIcon = DEFAULT_PAGE_ICON

/** What a filter reads when nothing has been chosen. Empty locales is "every locale", as on the wire. */
function defaultFilters() {
  return {
    path: '',
    tags: [],
    locales: siteStore.defaultLocaleFilter ? [siteStore.defaultLocaleFilter] : [],
    editor: '',
    publishState: '',
    orderBy: 'relevancy',
    orderByDirection: 'desc'
  }
}

/** The saved query and filters, or the defaults when there are none or the browser will not say. */
function restore() {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? 'null')
    if (saved && typeof saved === 'object') {
      return { ...defaultFilters(), ...saved.filters }
    }
  } catch {
    // -> An unreadable value is the same as none
  }
  return defaultFilters()
}

const restored = restore()

const state = reactive({
  filters: restored,
  filtersOpen: false,
  results: [],
  total: 0,
  /** The result the keyboard is on, or -1 for none. */
  activeIndex: -1,
  loading: 0,
  loadingMore: false,
  /** A change has been made and its search is waiting out the debounce, so the reader sees it coming. */
  pending: false
})

const isSearching = computed(() => state.pending || state.loading > 0)

const hasMultipleLocales = computed(() => siteStore.locales.active.length > 1)

const tags = computed(() => siteStore.tags.map((tag) => tag.tag).sort((a, b) => a.localeCompare(b)))

const orderByOptions = computed(() => [
  { label: t('search.sortByRelevance'), value: 'relevancy' },
  { label: t('search.sortByTitle'), value: 'title' },
  { label: t('search.sortByLastUpdated'), value: 'updatedAt' }
])

const editors = computed(() => [
  { label: t('search.editorAny'), value: '' },
  ...siteStore.activeEditors.map((id) => ({ label: t(`admin.editors.${id}Name`), value: id }))
])

const publishStates = computed(() => [
  { label: t('search.publishStateAny'), value: '' },
  { label: t('search.publishStateDraft'), value: 'draft' },
  { label: t('search.publishStatePublished'), value: 'published' },
  { label: t('search.publishStateScheduled'), value: 'scheduled' }
])

const localeFilterLabel = computed(() => {
  const picked = state.filters.locales
  return t(
    'search.filterLocaleDisplay',
    { n: picked.length > 0 ? siteStore.localeAlias(picked[0]).toUpperCase() : picked.length },
    picked.length
  )
})

/** How many filters differ from the defaults, for the badge on the Filters button. */
const activeFilterCount = computed(() => {
  const base = defaultFilters()
  const f = state.filters
  return [
    f.path !== base.path,
    f.tags.length > 0,
    f.locales.join() !== base.locales.join(),
    f.editor !== base.editor,
    f.publishState !== base.publishState,
    f.orderBy !== base.orderBy || f.orderByDirection !== base.orderByDirection
  ].filter(Boolean).length
})

/**
 * Whether there is anything to ask the server. The locale and the order narrow an answer rather than
 * ask for one, so an empty box with only those set stays empty, as on the search page.
 */
const hasCriteria = computed(
  () =>
    props.query.trim().length > 0 ||
    state.filters.path !== '' ||
    state.filters.tags.length > 0 ||
    state.filters.editor !== '' ||
    state.filters.publishState !== ''
)

let abort = null

/** One page of the search, from `offset`, under the query and filters as they stand. */
function fetchPage(offset, signal) {
  const f = state.filters
  return API_CLIENT.get(`sites/${siteStore.id}/pages/search`, {
    signal,
    searchParams: {
      ...(props.query.trim() ? { query: props.query.trim() } : {}),
      ...(f.path ? { path: f.path } : {}),
      ...(f.tags.length > 0 ? { tags: f.tags.join(',') } : {}),
      ...(f.locales.length > 0 ? { locales: f.locales.join(',') } : {}),
      ...(f.editor ? { editor: f.editor } : {}),
      ...(f.publishState ? { publishState: f.publishState } : {}),
      orderBy: f.orderBy,
      orderByDirection: f.orderByDirection,
      offset,
      limit: PAGE_SIZE
    }
  }).json()
}

function failed(err) {
  if (err?.name !== 'AbortError') {
    notify({ type: 'negative', message: t('search.failed'), caption: apiErrorMessage(err) })
  }
}

const runSearch = debounce(async () => {
  abort?.abort()
  state.pending = false
  state.loadingMore = false
  if (!hasCriteria.value) {
    state.results = []
    state.total = 0
    return
  }
  abort = new AbortController()
  state.loading++
  try {
    const resp = await fetchPage(0, abort.signal)
    state.results = resp?.results ?? []
    state.activeIndex = -1
    state.total = resp?.totalHits ?? 0
  } catch (err) {
    if (err?.name !== 'AbortError') {
      state.results = []
      state.total = 0
    }
    failed(err)
  } finally {
    state.loading--
  }
}, 300)

const hasMore = computed(() => state.results.length < state.total)

/** The next page, added under what is showing. A newer search aborts it, and its answer is dropped. */
async function loadMore() {
  if (state.loadingMore || state.loading > 0 || !hasMore.value) {
    return
  }
  const signal = abort?.signal
  state.loadingMore = true
  try {
    const resp = await fetchPage(state.results.length, signal)
    if (!signal?.aborted) {
      state.results.push(...(resp?.results ?? []))
      state.total = resp?.totalHits ?? state.total
    }
  } catch (err) {
    failed(err)
  } finally {
    if (!signal?.aborted) {
      state.loadingMore = false
    }
  }
}

/** Asks for the next page when the end of the list scrolls into view, so a long list reads as one. */
const listEl = ref(null)
const sentinel = ref(null)
let observer = null

watch(sentinel, (el) => {
  observer?.disconnect()
  observer = null
  if (el) {
    observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && loadMore(), {
      root: listEl.value,
      rootMargin: '0px 0px 160px 0px'
    })
    observer.observe(el)
  }
})

function persist() {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify({ filters: state.filters }))
  } catch {
    // -> Storage blocked: the dialog still works, it just starts fresh next time
  }
}

watch(
  () => [props.query, state.filters],
  () => {
    persist()
    state.pending = hasCriteria.value
    runSearch()
  },
  { deep: true, immediate: true }
)

onBeforeUnmount(() => {
  runSearch.cancel()
  observer?.disconnect()
  state.pending = false
  abort?.abort()
})

function pageUrl(item) {
  return `${siteStore.localeUrlPrefix(item.locale)}/${item.path}`
}

/**
 * The header field's keys, handed here while this panel is up: arrows move through the results and
 * Enter opens the one they are on, or the full search when they are on none. Whether the key was
 * used is the answer, so the field knows to leave it alone.
 */
function handleKey(ev) {
  const count = state.results.length
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    if (count < 1) {
      return false
    }
    const step = ev.key === 'ArrowDown' ? 1 : -1
    state.activeIndex = (state.activeIndex + step + count) % count
    document.getElementById(`search-results-result-${state.activeIndex}`)?.scrollIntoView({
      block: 'nearest'
    })
    return true
  }
  if (ev.key === 'Enter') {
    const item = state.results[state.activeIndex]
    if (item) {
      emit('navigate')
      router.push(pageUrl(item))
    } else {
      openFullSearch()
    }
    return true
  }
  return false
}

defineExpose({ handleKey })

/** The folders above a page, as a trail: `engineering/api/overview` is `engineering › api`. */
function crumbsOf(item) {
  const folders = item.path.split('/').slice(0, -1)
  return folders.length > 0 ? folders : [t('search.groupPages')]
}

function humanizeDate(value) {
  return userStore.formatDateTime(t, value)
}

function toggleFilters() {
  state.filtersOpen = !state.filtersOpen
}

function flipDirection() {
  state.filters.orderByDirection = state.filters.orderByDirection === 'desc' ? 'asc' : 'desc'
}

function resetFilters() {
  state.filters = defaultFilters()
}

/** The same search on the full page, for a reader who wants the sidebar and the longer list. */
function openFullSearch() {
  const query = [props.query.trim(), ...state.filters.tags.map((tag) => `#${tag}`)]
    .filter(Boolean)
    .join(' ')
  emit('navigate')
  router.push({ path: '/_search', query: { q: query } })
}
</script>

<style lang="scss">
.search-results {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  /* The surface and the corners are the header panel's; this fills it and scrolls its own list. */
  text-align: start;
}

.search-results-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 12px 8px;

  .search-results-input {
    flex: 1 1 auto;
    min-width: 0;
  }
}

.search-results-badge {
  margin-inline: 6px 2px;
  padding: 0 6px;
  border-radius: 9px;
  background: var(--color-primary, #228be6);
  color: #fff;
  font-size: 11px;
  line-height: 18px;
}

.search-results-chevron {
  transition: transform 0.15s;

  &.is-open {
    transform: rotate(180deg);
  }
}

.search-results-filters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 4px 12px 12px;

  > :first-child,
  > .search-results-filteractions {
    grid-column: 1 / -1;
  }

  @media (max-width: 520px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.search-results-filteractions {
  display: flex;
  align-items: center;
}

/* The end of a long list: a button that is also what the scroll watches for, then the spinner while the next page loads. */
.search-results-more {
  display: flex;
  justify-content: center;
  padding: 10px 0 14px;
  list-style: none;

  button {
    padding: 4px 12px;
    border-radius: 14px;
    color: #868e96;
    font-size: 12.5px;
    font-weight: 500;

    &:hover {
      background-color: rgb(128 128 128 / 0.14);
      color: inherit;
    }
  }
}

/* A thin bar under the filters that sweeps while a search is pending or running, and rests as a hairline. */
.search-results-progress {
  position: relative;
  flex: none;
  height: 2px;
  overflow: hidden;

  @at-root .body--light & {
    background-color: #e9ecef;
  }
  @at-root .body--dark & {
    background-color: #3a3a37;
  }

  &.is-active::after {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    width: 40%;
    background: var(--color-primary, #228be6);
    animation: search-results-sweep 1s var(--ease-standard, ease-in-out) infinite;
  }
}

@keyframes search-results-sweep {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(250%);
  }
}

.search-results-list {
  transition: opacity 0.15s;

  &.is-searching {
    opacity: 0.6;
  }
}

.search-results-skeleton {
  padding: 6px 16px;
}

.search-results-skeleton-row {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 10px 0;
}

.search-results-skeleton-tile,
.search-results-skeleton-lines span {
  display: block;
  border-radius: 6px;
  background: linear-gradient(
    90deg,
    rgb(128 128 128 / 0.12) 25%,
    rgb(128 128 128 / 0.24) 50%,
    rgb(128 128 128 / 0.12) 75%
  );
  background-size: 200% 100%;
  animation: search-results-shimmer 1.2s linear infinite;
}

.search-results-skeleton-tile {
  flex: none;
  width: 40px;
  height: 40px;
}

.search-results-skeleton-lines {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;

  span:first-child {
    width: 45%;
    height: 12px;
  }

  span:last-child {
    width: 80%;
    height: 10px;
  }
}

@keyframes search-results-shimmer {
  from {
    background-position: 200% 0;
  }
  to {
    background-position: -200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .search-results-progress.is-active::after,
  .search-results-skeleton-tile,
  .search-results-skeleton-lines span {
    animation-duration: 3s;
  }
}

.search-results-list {
  flex: 1 1 auto;
  min-height: 120px;
  max-height: min(56dvh, 460px);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.search-results-empty {
  padding: 32px 16px;
  text-align: center;
  color: var(--color-grey-6, #868e96);
}

.search-results-foot {
  display: flex;
  align-items: center;
  padding: 6px 12px;
}

/*
  Flat, as the search page is: hairlines and a tint on hover rather than relief, the icon tiles light
  blue, and plain fields in the filter block. The same palette as `pages/Search.vue`.
*/
.search-results {
  .w-separator {
    @at-root .body--light & {
      background-color: #e9ecef;
    }
    @at-root .body--dark & {
      background-color: #3a3a37;
    }
  }

  .w-field,
  .w-field * {
    box-shadow: none !important;
    background-image: none !important;
  }

  .w-field * {
    background-color: transparent !important;
  }

  .w-field {
    border: 1px solid #dee2e6 !important;
    border-radius: 6px;
    background-color: #fff !important;

    @at-root .body--dark & {
      border-color: #4a4a46 !important;
      background-color: #262624 !important;
    }
  }

  /*
    Compact fields, as the rest of the flat interface: 32px, 13px type, a blue edge on focus in place of
    the old inset ring, and the glyphs and placeholders quiet.
  */
  .w-field {
    min-height: 32px !important;
    font-size: 13px;
    transition:
      border-color 0.15s,
      box-shadow 0.15s;

    &:hover {
      border-color: #adb5bd !important;

      @at-root .body--dark & {
        border-color: #6b6b66 !important;
      }
    }

    &:focus-within {
      border-color: #339af0 !important;
      box-shadow: 0 0 0 2px rgb(51 154 240 / 0.25) !important;
    }

    input,
    .w-select-trigger {
      font-size: 13px;
    }

    ::placeholder {
      color: #868e96;
      opacity: 1;
    }

    .w-icon,
    .w-select-chevron {
      color: #868e96;
    }
  }

  .w-select-trigger {
    min-height: 30px;
    font-weight: 400;
  }

  .search-results-filterbtn {
    min-height: 28px !important;
    padding: 0 10px !important;
    border: 1px solid #dee2e6;
    border-radius: 14px !important;
    font-size: 12.5px;
    font-weight: 500;

    @at-root .body--dark & {
      border-color: #4a4a46;
    }
  }

  .search-results-filteractions .w-btn {
    min-height: 26px !important;
    padding: 0 8px !important;
    border-radius: 6px !important;
    color: #868e96;
    font-size: 12.5px;
    font-weight: 500;

    &:hover:not([disabled]) {
      color: inherit;
    }
  }

  .search-results-filters {
    @at-root .body--light & {
      background-color: #f8f9fa;
    }
    @at-root .body--dark & {
      background-color: #2b2b29;
    }
    padding-top: 12px;
  }

  .search-results-results {
    margin: 0;
    padding: 6px;
    list-style: none;
  }

  /*
    Compact, as Docmost's search is: a plain icon, the title and its address on one line, and a
    two-line excerpt under it. Selected -- by the pointer or the keyboard -- is a blue wash.
  */
  .search-results-group {
    padding: 10px 16px 2px;
    color: #868e96;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  /*
    As Confluence's search lists a page: a blue page tile, the title on its own line, then where it
    sits and when it last changed in grey, and the matching excerpt with the hit in bold.
  */
  .search-results-result {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 9px 10px;
    border-radius: 4px;
    color: inherit;
    text-decoration: none;

    &:hover,
    &.is-active {
      background-color: #f1f3f5;

      @at-root .body--dark & {
        background-color: rgb(255 255 255 / 0.07);
      }
    }
  }

  .search-results-result-icon {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    margin-top: 1px;
    border-radius: 4px;
    background: #1971c2;
    color: #fff;
    font-size: 16px;
  }

  .search-results-result-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .search-results-result-title {
    overflow: hidden;
    color: #1971c2;
    font-size: 14px;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;

    @at-root .body--dark & {
      color: #74c0fc;
    }
  }

  .search-results-result-meta {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    overflow: hidden;
    color: #868e96;
    font-size: 12px;
    white-space: nowrap;

    > span:not(.search-results-result-dot) {
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .search-results-result-sep {
    flex: none;
    font-size: 14px;
  }

  .search-results-result-dot {
    margin-inline: 4px;
  }

  .search-results-result-snippet {
    display: -webkit-box;
    overflow: hidden;
    color: #495057;
    font-size: 13px;
    line-height: 1.45;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;

    @at-root .body--dark & {
      color: rgb(255 255 255 / 0.7);
    }

    b,
    strong,
    mark,
    .highlight {
      background: none;
      color: inherit;
      font-weight: 700;
    }
  }
}

/*
  The dropdowns the filters open, flat as the rest: the page's surface with a hairline instead of the
  raised key, quiet options with a tint under the pointer, and the chosen one a blue wash with its tick.
  They are teleported to the body, so none of this can be nested under `.search-results`.
*/
.w-select-menu.search-results-menu {
  padding: 4px;
  border-radius: 8px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.18);

  @at-root .body--light & {
    background: #fff;
    color: #212529;
    border: 1px solid #dee2e6;
  }
  @at-root .body--dark & {
    background: #2b2b29;
    color: #ececed;
    border: 1px solid #4a4a46;
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.5);
  }

  .w-select-list {
    gap: 1px;
  }

  .w-select-option {
    min-height: 30px;
    padding: 4px 10px;
    border-radius: 6px;
    color: inherit;
    font-size: 13px;
    font-weight: 400;

    &.w-select-option--active {
      box-shadow: none;
      background: #f1f3f5;

      @at-root .body--dark & {
        background: rgb(255 255 255 / 0.07);
      }
    }

    &.w-select-option--keyboard {
      outline: none;
    }

    &[aria-selected='true'] {
      background: #e7f5ff;
      color: #1971c2;
      font-weight: 500;
      box-shadow: none;

      @at-root .body--dark & {
        background: rgb(77 171 247 / 0.16);
        color: #74c0fc;
      }
    }
  }

  .w-select-empty {
    font-size: 13px;
  }
}
</style>
