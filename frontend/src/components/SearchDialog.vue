<template>
  <w-dialog v-model="dialogVisible" @hide="onDialogHide">
    <w-card class="search-dialog">
      <div class="search-dialog-head">
        <w-input
          v-model="state.query"
          class="search-dialog-input"
          dense
          clearable
          hide-bottom-space
          autofocus
          :placeholder="t('common.header.search')"
          :aria-label="t('common.header.search')"
          @keydown="onKeydown">
          <template #prepend>
            <w-circular-progress
              v-if="isSearching"
              indeterminate
              rounded
              color="primary"
              size="18px" />
            <w-icon v-else name="tabler:search" />
          </template>
        </w-input>
        <w-btn
          class="search-dialog-filterbtn"
          flat
          no-caps
          :label="t('search.filters')"
          :aria-expanded="state.filtersOpen"
          @click="toggleFilters">
          <span v-if="activeFilterCount > 0" class="search-dialog-badge">{{
            activeFilterCount
          }}</span>
          <w-icon
            class="search-dialog-chevron"
            :class="{ 'is-open': state.filtersOpen }"
            name="mdi:chevron-down" />
        </w-btn>
      </div>

      <div v-show="state.filtersOpen" class="search-dialog-filters">
        <w-input
          dense
          prefix="/"
          :placeholder="t('search.filterPath')"
          :aria-label="t('search.filterPath')"
          v-model="state.filters.path">
          <template #prepend><w-icon name="la:caret-square-right" size="xs" /></template>
        </w-input>
        <w-select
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
          v-model="state.filters.editor"
          emit-value
          map-options
          dense
          :aria-label="t('search.filterEditor')"
          :options="editors">
          <template #prepend><w-icon name="la:pen-nib" size="xs" /></template>
        </w-select>
        <w-select
          v-model="state.filters.publishState"
          emit-value
          map-options
          dense
          :aria-label="t('search.filterPublishState')"
          :options="publishStates">
          <template #prepend><w-icon name="la:traffic-light" size="xs" /></template>
        </w-select>
        <w-select
          v-model="state.filters.orderBy"
          emit-value
          map-options
          dense
          :aria-label="t('search.sortBy')"
          :options="orderByOptions">
          <template #prepend><w-icon name="la:sort" size="xs" /></template>
        </w-select>
        <div class="search-dialog-filteractions">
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

      <div
        class="search-dialog-progress"
        :class="{ 'is-active': isSearching }"
        aria-hidden="true" />

      <div
        class="search-dialog-list relative"
        :class="{ 'is-searching': isSearching }"
        :aria-busy="isSearching">
        <div v-if="state.results.length < 1 && isSearching" class="search-dialog-skeleton">
          <div v-for="n of 3" :key="n" class="search-dialog-skeleton-row">
            <span class="search-dialog-skeleton-tile" />
            <span class="search-dialog-skeleton-lines">
              <span />
              <span />
            </span>
          </div>
        </div>
        <div v-else-if="!hasCriteria" class="search-dialog-empty">
          <em>{{ t('search.dialogEmpty') }}</em>
        </div>
        <div v-else-if="state.results.length < 1" class="search-dialog-empty">
          <i18n-t v-if="state.query" keypath="search.noResults" tag="span">
            <strong>{{ state.query }}</strong>
          </i18n-t>
          <span v-else>{{ t('search.noResultsFilters') }}</span>
        </div>
        <div v-else class="search-dialog-group">{{ t('search.groupPages') }}</div>
        <ul v-if="state.results.length > 0" class="search-dialog-results" role="listbox">
          <li v-for="(item, idx) of state.results" :key="`${item.locale}:${item.id}`" role="none">
            <router-link
              :id="`search-dialog-result-${idx}`"
              class="search-dialog-result"
              :class="{ 'is-active': idx === state.activeIndex }"
              :to="pageUrl(item)"
              role="option"
              :aria-selected="idx === state.activeIndex"
              @mouseenter="state.activeIndex = idx"
              @click="onDialogCancel">
              <span class="search-dialog-result-icon">
                <w-icon :name="item.icon || defaultPageIcon" />
              </span>
              <span class="search-dialog-result-body">
                <span class="search-dialog-result-title">{{ item.title }}</span>
                <span class="search-dialog-result-meta">
                  <template v-for="(crumb, ci) of crumbsOf(item)" :key="ci">
                    <w-icon
                      v-if="ci > 0"
                      class="search-dialog-result-sep"
                      name="mdi:chevron-right" />
                    <span>{{ crumb }}</span>
                  </template>
                  <span class="search-dialog-result-dot" aria-hidden="true">·</span>
                  <span>{{ humanizeDate(item.updatedAt) }}</span>
                </span>
                <span
                  v-if="item.highlight"
                  class="search-dialog-result-snippet"
                  v-html="item.highlight" />
                <span v-else-if="item.description" class="search-dialog-result-snippet">{{
                  item.description
                }}</span>
              </span>
            </router-link>
          </li>
        </ul>
      </div>

      <w-separator />
      <div class="search-dialog-foot">
        <i18n-t
          v-if="hasCriteria && !isSearching"
          class="text-caption"
          keypath="search.totalResults"
          tag="span"
          :plural="state.total">
          <strong>{{ state.total }}</strong>
        </i18n-t>
        <w-space />
        <w-btn
          flat
          no-caps
          size="sm"
          icon="tabler:external-link"
          :label="t('search.openFull')"
          @click="openFullSearch" />
      </div>
    </w-card>
  </w-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { debounce } from 'es-toolkit/function'

import { dialogComponentEmits, useDialogComponent } from '@/composables/dialog'
import { notify } from '@/composables/notify'
import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'
import { DEFAULT_PAGE_ICON } from '@/stores/page'
import { apiErrorMessage } from '@/helpers/apiError'
import { pageIconColorToken } from '@/helpers/pageIconColors'

/** Where the query and its filters are kept, so the next time the dialog opens it is as it was left. */
const STORAGE_KEY = 'search-dialog'

/** One search's depth. The API caps it at 100. */
const RESULTS_LIMIT = 50

const props = defineProps({
  /** A query to open with, in place of the one left behind last time. The filters are kept either way. */
  query: {
    type: String,
    default: null
  }
})

defineEmits([...dialogComponentEmits])

const { dialogVisible, onDialogHide, onDialogCancel } = useDialogComponent()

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
      return {
        query: typeof saved.query === 'string' ? saved.query : '',
        filters: { ...defaultFilters(), ...saved.filters }
      }
    }
  } catch {
    // -> An unreadable value is the same as none
  }
  return { query: '', filters: defaultFilters() }
}

const restored = restore()

const state = reactive({
  query: props.query ?? restored.query,
  filters: restored.filters,
  filtersOpen: false,
  results: [],
  total: 0,
  /** The result the keyboard is on, or -1 for none. */
  activeIndex: -1,
  loading: 0,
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
    state.query.trim().length > 0 ||
    state.filters.path !== '' ||
    state.filters.tags.length > 0 ||
    state.filters.editor !== '' ||
    state.filters.publishState !== ''
)

let abort = null

const runSearch = debounce(async () => {
  abort?.abort()
  state.pending = false
  if (!hasCriteria.value) {
    state.results = []
    state.total = 0
    return
  }
  abort = new AbortController()
  const f = state.filters
  state.loading++
  try {
    const resp = await API_CLIENT.get(`sites/${siteStore.id}/pages/search`, {
      signal: abort.signal,
      searchParams: {
        ...(state.query.trim() ? { query: state.query.trim() } : {}),
        ...(f.path ? { path: f.path } : {}),
        ...(f.tags.length > 0 ? { tags: f.tags.join(',') } : {}),
        ...(f.locales.length > 0 ? { locales: f.locales.join(',') } : {}),
        ...(f.editor ? { editor: f.editor } : {}),
        ...(f.publishState ? { publishState: f.publishState } : {}),
        orderBy: f.orderBy,
        orderByDirection: f.orderByDirection,
        limit: RESULTS_LIMIT
      }
    }).json()
    state.results = resp?.results ?? []
    state.activeIndex = -1
    state.total = resp?.totalHits ?? 0
  } catch (err) {
    if (err?.name !== 'AbortError') {
      state.results = []
      state.total = 0
      notify({ type: 'negative', message: t('search.failed'), caption: apiErrorMessage(err) })
    }
  } finally {
    state.loading--
  }
}, 300)

function persist() {
  try {
    globalThis.localStorage?.setItem(
      STORAGE_KEY,
      JSON.stringify({ query: state.query, filters: state.filters })
    )
  } catch {
    // -> Storage blocked: the dialog still works, it just starts fresh next time
  }
}

watch(
  () => [state.query, state.filters],
  () => {
    persist()
    state.pending = hasCriteria.value
    runSearch()
  },
  { deep: true, immediate: true }
)

onBeforeUnmount(() => {
  runSearch.cancel()
  state.pending = false
  abort?.abort()
})

function pageUrl(item) {
  return `${siteStore.localeUrlPrefix(item.locale)}/${item.path}`
}

/** Arrows move through the results and Enter opens the one on, or the full search when none is. */
function onKeydown(ev) {
  const count = state.results.length
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    if (count < 1) {
      return
    }
    ev.preventDefault()
    const step = ev.key === 'ArrowDown' ? 1 : -1
    state.activeIndex = (state.activeIndex + step + count) % count
    document.getElementById(`search-dialog-result-${state.activeIndex}`)?.scrollIntoView({
      block: 'nearest'
    })
  } else if (ev.key === 'Enter') {
    const item = state.results[state.activeIndex]
    if (item) {
      onDialogCancel()
      router.push(pageUrl(item))
    } else {
      openFullSearch()
    }
  }
}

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
  const query = [state.query.trim(), ...state.filters.tags.map((tag) => `#${tag}`)]
    .filter(Boolean)
    .join(' ')
  onDialogCancel()
  router.push({ path: '/_search', query: { q: query } })
}
</script>

<style lang="scss">
.search-dialog {
  width: 680px;
  max-width: 94vw;
  max-height: 88dvh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.search-dialog-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 12px 8px;

  .search-dialog-input {
    flex: 1 1 auto;
    min-width: 0;
  }
}

.search-dialog-badge {
  margin-inline: 6px 2px;
  padding: 0 6px;
  border-radius: 9px;
  background: var(--color-primary, #228be6);
  color: #fff;
  font-size: 11px;
  line-height: 18px;
}

.search-dialog-chevron {
  transition: transform 0.15s;

  &.is-open {
    transform: rotate(180deg);
  }
}

.search-dialog-filters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 4px 12px 12px;

  > :first-child,
  > .search-dialog-filteractions {
    grid-column: 1 / -1;
  }

  @media (max-width: 520px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.search-dialog-filteractions {
  display: flex;
  align-items: center;
}

/* A thin bar under the filters that sweeps while a search is pending or running, and rests as a hairline. */
.search-dialog-progress {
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
    animation: search-dialog-sweep 1s var(--ease-standard, ease-in-out) infinite;
  }
}

@keyframes search-dialog-sweep {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(250%);
  }
}

.search-dialog-list {
  transition: opacity 0.15s;

  &.is-searching {
    opacity: 0.6;
  }
}

.search-dialog-skeleton {
  padding: 6px 16px;
}

.search-dialog-skeleton-row {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 10px 0;
}

.search-dialog-skeleton-tile,
.search-dialog-skeleton-lines span {
  display: block;
  border-radius: 6px;
  background: linear-gradient(
    90deg,
    rgb(128 128 128 / 0.12) 25%,
    rgb(128 128 128 / 0.24) 50%,
    rgb(128 128 128 / 0.12) 75%
  );
  background-size: 200% 100%;
  animation: search-dialog-shimmer 1.2s linear infinite;
}

.search-dialog-skeleton-tile {
  flex: none;
  width: 40px;
  height: 40px;
}

.search-dialog-skeleton-lines {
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

@keyframes search-dialog-shimmer {
  from {
    background-position: 200% 0;
  }
  to {
    background-position: -200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .search-dialog-progress.is-active::after,
  .search-dialog-skeleton-tile,
  .search-dialog-skeleton-lines span {
    animation-duration: 3s;
  }
}

.search-dialog-list {
  flex: 1 1 auto;
  min-height: 160px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.search-dialog-empty {
  padding: 32px 16px;
  text-align: center;
  color: var(--color-grey-6, #868e96);
}

.search-dialog-foot {
  display: flex;
  align-items: center;
  padding: 6px 12px;
}

/*
  Flat, as the search page is: hairlines and a tint on hover rather than relief, the icon tiles light
  blue, and plain fields in the filter block. The same palette as `pages/Search.vue`.
*/
.search-dialog {
  border-radius: 10px;
  box-shadow: 0 12px 40px rgb(0 0 0 / 0.25);

  @at-root .body--light & {
    background-color: #fff;
  }
  @at-root .body--dark & {
    background-color: #262624;
  }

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

  .w-select-trigger {
    font-weight: 400;
  }

  .search-dialog-filters {
    @at-root .body--light & {
      background-color: #f8f9fa;
    }
    @at-root .body--dark & {
      background-color: #2b2b29;
    }
    padding-top: 12px;
  }

  .search-dialog-results {
    margin: 0;
    padding: 6px;
    list-style: none;
  }

  /*
    Compact, as Docmost's search is: a plain icon, the title and its address on one line, and a
    two-line excerpt under it. Selected -- by the pointer or the keyboard -- is a blue wash.
  */
  .search-dialog-group {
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
  .search-dialog-result {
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

  .search-dialog-result-icon {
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

  .search-dialog-result-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .search-dialog-result-title {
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

  .search-dialog-result-meta {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    overflow: hidden;
    color: #868e96;
    font-size: 12px;
    white-space: nowrap;

    > span:not(.search-dialog-result-dot) {
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .search-dialog-result-sep {
    flex: none;
    font-size: 14px;
  }

  .search-dialog-result-dot {
    margin-inline: 4px;
  }

  .search-dialog-result-snippet {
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
</style>
