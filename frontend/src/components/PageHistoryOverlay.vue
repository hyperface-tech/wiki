<template>
  <w-layout class="page-history" view="hHh lpR fFf" container>
    <!-- ----------------------------------------------------- -->
    <!-- HEADER -->
    <!-- ----------------------------------------------------- -->
    <w-header class="page-history-header">
      <w-icon name="tabler:history" size="20px" />
      <span class="page-history-heading">{{ t('history.title') }}</span>
      <span class="page-history-page">{{ pageStore.title }}</span>
      <w-space />
      <transition name="syncing">
        <w-spinner v-show="state.loading > 0" class="mr-3" color="primary" size="18px" />
      </transition>
      <w-btn
        class="page-bar-btn"
        icon="tabler:x"
        flat
        dense
        :aria-label="t(`common.actions.close`)"
        @click="close">
        <w-tooltip anchor="bottom middle" self="top middle">{{
          t(`common.actions.close`)
        }}</w-tooltip>
      </w-btn>
    </w-header>

    <!-- ----------------------------------------------------- -->
    <!-- VERSIONS -->
    <!-- ----------------------------------------------------- -->
    <w-drawer class="page-history-sidebar" :model-value="true" :width="300">
      <w-scroll-area :thumb-style="thumb" :bar-style="bar" style="height: 100%">
        <div v-if="state.versions.length > 0" class="page-history-list">
          <div
            v-for="(version, idx) of state.versions"
            :key="version.id"
            class="page-history-item"
            :class="{
              'is-selected': version.id === state.bId,
              'is-compared': version.id === state.aId
            }"
            role="button"
            tabindex="0"
            @click="selectVersion(idx)"
            @keydown.enter="selectVersion(idx)">
            <div class="page-history-body">
              <div class="page-history-date">
                <span>{{ humanizeDate(version.versionDate) }}</span>
                <span v-if="idx === 0" class="page-history-current">{{
                  t('history.current')
                }}</span>
              </div>
              <div class="page-history-author">
                <w-avatar
                  size="20px"
                  :color="avatarColorFor(version.author.id || version.author.name)"
                  text-color="white">
                  <span>{{ initialOf(version.author.name) }}</span>
                </w-avatar>
                <span class="truncate">{{
                  version.author.name || t('history.unknownAuthor')
                }}</span>
                <!-- -> Written by an AI assistant on the author's behalf (`pageHistory.via`) -->
                <w-badge
                  v-if="version.via === `mcp` && siteStore.showAiBadge"
                  color="purple"
                  rounded>
                  {{ t('common.page.aiBadge') }}
                  <w-tooltip>{{ t('common.page.aiBadgeHint') }}</w-tooltip>
                </w-badge>
              </div>
              <div class="page-history-kind">
                {{ actionLabel(version.action) }}
                <!-- Where it went, which is the whole point of telling a move apart from an edit. -->
                <span v-if="version.action === `moved`">· /{{ version.path }}</span>
              </div>
              <!-- Why, in the author's own words, when the site asks for a reason on save. -->
              <div v-if="version.reason" class="page-history-reason">{{ version.reason }}</div>
              <div v-if="version.changedFields.length > 0" class="page-history-fields">
                {{ t('history.changedFields', { fields: version.changedFields.join(', ') }) }}
              </div>
            </div>
            <!-- Stops the click from also reaching the item, which would select it as well. -->
            <div class="page-history-more" @click.stop>
              <w-btn
                class="page-bar-btn"
                flat
                dense
                icon="tabler:dots"
                :aria-label="t(`history.versionActions`)">
                <w-menu class="sidebar-menu" auto-close anchor="bottom right" self="top right">
                  <w-list padding style="min-width: 240px">
                    <w-item clickable @click="pick(`a`, version.id)">
                      <w-item-section avatar>
                        <w-icon name="tabler:arrow-bar-to-left" size="16px" />
                      </w-item-section>
                      <w-item-section>{{ t('history.setAsSource') }}</w-item-section>
                    </w-item>
                    <w-item clickable @click="pick(`b`, version.id)">
                      <w-item-section avatar>
                        <w-icon name="tabler:arrow-bar-to-right" size="16px" />
                      </w-item-section>
                      <w-item-section>{{ t('history.setAsTarget') }}</w-item-section>
                    </w-item>
                    <w-separator class="my-1" />
                    <!--
                      A real link, unlike everything else in this menu: the others act on the version
                      where they stand, while this one LEAVES for a screen of its own, so it should
                      behave like the address it is -- middle-click and ctrl-click open the snapshot in
                      a tab, and the status bar shows where it goes.

                      `leaveForVersion` is only there because this overlay is held open by
                      `siteStore.overlay` and not by the route: navigating with it still set would drop
                      the version view in behind it. It closes on a plain click only, so a click that
                      opens a TAB leaves the timeline where the reader left it.
                    -->
                    <w-item :to="`/_version/${version.id}`" @click="leaveForVersion">
                      <w-item-section avatar
                        ><w-icon name="tabler:eye" size="16px"
                      /></w-item-section>
                      <w-item-section>{{ t('history.viewVersion') }}</w-item-section>
                    </w-item>
                    <w-item clickable @click="viewSource(version)">
                      <w-item-section avatar
                        ><w-icon name="tabler:code" size="16px"
                      /></w-item-section>
                      <w-item-section>{{ t('history.viewSource') }}</w-item-section>
                    </w-item>
                    <w-item clickable @click="downloadVersion(version)">
                      <w-item-section avatar>
                        <w-icon name="tabler:download" size="16px" />
                      </w-item-section>
                      <w-item-section>{{ t('history.downloadVersion') }}</w-item-section>
                    </w-item>
                    <template v-if="userStore.can(`write:pages`)">
                      <w-separator class="my-1" />
                      <w-item clickable @click="restoreVersion(version)">
                        <w-item-section avatar>
                          <w-icon name="tabler:restore" size="16px" />
                        </w-item-section>
                        <w-item-section>{{ t('history.restore') }}</w-item-section>
                      </w-item>
                      <w-item clickable @click="branchFrom(version)">
                        <w-item-section avatar>
                          <w-icon name="tabler:git-branch" size="16px" />
                        </w-item-section>
                        <w-item-section>{{ t('history.branchOff') }}</w-item-section>
                      </w-item>
                    </template>
                  </w-list>
                </w-menu>
              </w-btn>
            </div>
          </div>
        </div>
        <div v-else-if="state.loading < 1" class="page-history-empty">{{ t('history.none') }}</div>
      </w-scroll-area>
    </w-drawer>

    <!-- ----------------------------------------------------- -->
    <!-- THE VERSION -->
    <!-- ----------------------------------------------------- -->
    <w-page-container>
      <w-page class="page-history-main">
        <div v-if="state.notice" class="page-history-empty">{{ state.notice }}</div>
        <template v-else-if="state.versions.length > 0">
          <div class="page-history-bar">
            <div class="page-history-bar-info">
              <div class="page-history-bar-title">{{ sideLabel(sideB) }}</div>
              <div v-if="titleChange" class="page-history-bar-sub">
                {{ t('history.titleChange', { from: titleChange.from, to: titleChange.to }) }}
              </div>
              <div class="page-history-bar-sub">
                {{
                  sideA
                    ? t('history.comparedWith', { date: sideLabel(sideA) })
                    : t('history.firstVersion')
                }}
              </div>
            </div>
            <w-space />
            <div class="page-history-tabs" role="tablist">
              <button
                v-for="mode of VIEWS"
                :key="mode.id"
                type="button"
                role="tab"
                :aria-selected="state.view === mode.id"
                :class="{ 'is-active': state.view === mode.id }"
                @click="state.view = mode.id">
                <w-icon :name="mode.icon" size="15px" />
                {{ t(mode.label) }}
              </button>
            </div>
            <label v-if="state.view === `preview` && sideA" class="page-history-highlight">
              <w-toggle v-model="state.highlight" dense :aria-label="t(`history.highlight`)" />
              <span>{{ t('history.highlight') }}</span>
            </label>
            <w-btn
              v-if="canRestore"
              class="page-edit-btn is-ghost"
              flat
              no-caps
              icon="tabler:restore"
              :label="t('history.restoreThis')"
              @click="restoreVersion(sideB)" />
          </div>
          <!--
            An identical comparison looks like a failure otherwise: a metadata-only edit leaves the
            content untouched, and the list is where what actually changed is written down.
          -->
          <div v-if="state.sameContent" class="page-history-same">
            {{ t('history.sameContent') }}
          </div>
          <div v-if="state.view === `preview` && onlyFormatting" class="page-history-same">
            {{ t('history.onlyFormatting') }}
          </div>
          <w-scroll-area v-show="state.view === `preview`" class="page-history-preview-scroll">
            <div class="page-history-preview">
              <h1 class="page-doc-title">{{ sideB?.title || pageStore.title }}</h1>
              <div class="page-contents history-preview" v-html="previewHtml" />
            </div>
          </w-scroll-area>
          <w-scroll-area v-show="state.view !== `preview`" class="page-history-preview-scroll">
            <div v-if="diffRows.length === 0" class="page-history-empty">
              {{ t('history.noChanges') }}
            </div>
            <table v-else class="gh-diff" :class="{ 'is-split': state.view === `split` }">
              <!-- Fixed layout takes its widths from the first row, which is a fold bar: say them here -->
              <colgroup v-if="state.view === `inline`">
                <col style="width: 52px" />
                <col style="width: 52px" />
                <col style="width: 20px" />
                <col />
              </colgroup>
              <colgroup v-else>
                <col style="width: 52px" />
                <col />
                <col style="width: 52px" />
                <col />
              </colgroup>
              <tbody v-if="state.view === `inline`">
                <tr v-for="(row, i) of diffRows" :key="i" :class="`gh-${row.type}`">
                  <template v-if="row.type === `gap`">
                    <td colspan="4">{{ t('history.unchangedLines', { count: row.hidden }) }}</td>
                  </template>
                  <template v-else>
                    <td class="gh-no">{{ row.oldNo }}</td>
                    <td class="gh-no">{{ row.newNo }}</td>
                    <td class="gh-sign">
                      {{ row.type === `add` ? `+` : row.type === `del` ? `-` : `` }}
                    </td>
                    <td class="gh-text">{{ row.text }}</td>
                  </template>
                </tr>
              </tbody>
              <tbody v-else>
                <tr v-for="(row, i) of splitDiffRows" :key="i" :class="`gh-${row.type}`">
                  <template v-if="row.type === `gap`">
                    <td colspan="4">{{ t('history.unchangedLines', { count: row.hidden }) }}</td>
                  </template>
                  <template v-else-if="row.type === `ctx`">
                    <td class="gh-no">{{ row.oldNo }}</td>
                    <td class="gh-text">{{ row.text }}</td>
                    <td class="gh-no">{{ row.newNo }}</td>
                    <td class="gh-text">{{ row.text }}</td>
                  </template>
                  <template v-else>
                    <td class="gh-no" :class="{ 'gh-del': row.left }">{{ row.left?.oldNo }}</td>
                    <td class="gh-text" :class="{ 'gh-del': row.left }">{{ row.left?.text }}</td>
                    <td class="gh-no" :class="{ 'gh-add': row.right }">{{ row.right?.newNo }}</td>
                    <td class="gh-text" :class="{ 'gh-add': row.right }">{{ row.right?.text }}</td>
                  </template>
                </tr>
              </tbody>
            </table>
          </w-scroll-area>
        </template>
      </w-page>
    </w-page-container>
  </w-layout>
</template>

<script setup>
import { computed, defineAsyncComponent, onMounted, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { avatarColorFor } from '@/helpers/avatarColors'
import { highlightChanges } from '@/helpers/htmlDiff'
import { diffLines, splitRows } from '@/helpers/lineDiff'
import { sanitizeRender } from '@/helpers/sanitizeRender'
import {
  renderVersionSource,
  saveVersionSource,
  versionContentType,
  versionPageProps
} from '@/helpers/pageVersions'

import { confirm, dialog } from '@/composables/dialog'
import { notify } from '@/composables/notify'

import { useEditorStore } from '@/stores/editor'
import { usePageStore } from '@/stores/page'
import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'
import { apiErrorMessage } from '@/helpers/apiError'

/**
 * Everything that ever happened to a page, and the difference between any two moments of it.
 *
 * The timeline is the record; A and B are a pair of cursors over it. They are deliberately not "the
 * selected item" — comparing a version against the one immediately before it is only the most common
 * question, not the only one, so clicking an entry sets that up and the two letters then move
 * independently. What the right-hand side shows is always A on the left and B on the right, whichever
 * way round in time they happen to be.
 */

// STORES

const editorStore = useEditorStore()
const pageStore = usePageStore()
const siteStore = useSiteStore()
const userStore = useUserStore()

// ROUTER

const router = useRouter()

// I18N

const { t } = useI18n()

// DATA

const state = reactive({
  loading: 0,
  /** Newest first, as the API returns them: the first entry is the page as it stands. */
  versions: [],
  /** The left-hand side. Null against the very first version, where there is nothing to compare to. */
  aId: null,
  /** The right-hand side. Never null once there is any history at all. */
  bId: null,
  /** Shown in place of the diff when there is nothing to show one of. */
  notice: '',
  /** Set alongside the models rather than computed: the fetched sources are held outside `state`. */
  sameContent: false,
  /** How the two versions are laid out: the page as it reads, or the source changes in two columns or one. */
  view: 'preview',
  /** Whether the preview marks what changed from A to B. */
  highlight: true,
  /** The two sides as sanitized HTML, which the preview draws and the highlighting compares. */
  rendered: { a: '', b: '' },
  /** The same two sides as source text. */
  sources: { a: '', b: '' }
})

const thumb = {
  right: '2px',
  borderRadius: '5px',
  backgroundColor: '#868e96',
  width: '5px',
  opacity: 0.4
}
const bar = {
  backgroundColor: 'transparent',
  width: '9px',
  opacity: 0
}

/** The kinds of change a version records, which `history.action.<kind>` has a label for. */
const ACTIONS = ['created', 'updated', 'moved', 'deleted', 'restored']

/** The three ways to look at a comparison, in the order the control lists them. */
const VIEWS = [
  { id: 'preview', icon: 'tabler:eye', label: 'history.preview' },
  { id: 'split', icon: 'tabler:layout-columns', label: 'history.sideBySide' },
  { id: 'inline', icon: 'tabler:layout-rows', label: 'history.inline' }
]

// REFS

/** The versions whose source has been fetched, keyed by id. Kept out of `state` for the same reason. */
const contents = new Map()

/** Guards against an out-of-order fetch: only the newest comparison may touch the editor. */
let applyToken = 0

// COMPUTED

const sideA = computed(() => state.versions.find((v) => v.id === state.aId) ?? null)
const sideB = computed(() => state.versions.find((v) => v.id === state.bId) ?? null)

/** The page as B reads, with what changed since A marked on it when asked. */
const previewHtml = computed(() => {
  if (state.highlight && state.aId) {
    return highlightChanges(state.rendered.a, state.rendered.b).html
  }
  return state.rendered.b
})

/** A rename between the two sides, which the body diff alone would never show. */
const titleChange = computed(() =>
  sideA.value && sideB.value && sideA.value.title !== sideB.value.title
    ? { from: sideA.value.title, to: sideB.value.title }
    : null
)

/** The source changes from A to B, as GitHub's history shows them. */
const diffRows = computed(() => diffLines(state.sources.a, state.sources.b))
const splitDiffRows = computed(() => splitRows(diffRows.value))

/** The source differs but the page reads the same: markup, spacing or numbering changed, nothing visible. */
const onlyFormatting = computed(
  () =>
    Boolean(state.aId) &&
    !state.sameContent &&
    !highlightChanges(state.rendered.a, state.rendered.b).changed
)

/** Writing a version back over the page: for a writer, and not for the version that already stands. */
const canRestore = computed(
  () =>
    Boolean(sideB.value) && sideB.value.id !== state.versions[0]?.id && userStore.can('write:pages')
)

// WATCHERS

watch(() => [state.aId, state.bId], applyDiff)

// METHODS

function close() {
  siteStore.$patch({ overlay: '' })
}

function humanizeDate(val) {
  return userStore.formatDateTime(t, val)
}

function actionLabel(action) {
  return ACTIONS.includes(action) ? t(`history.action.${action}`) : action
}

function initialOf(name) {
  return (name || '?').trim().charAt(0).toUpperCase()
}

function sideLabel(version) {
  return version ? humanizeDate(version.versionDate) : t('history.emptyPage')
}

/** Who, and why if they said — the same line the timeline entry carries, on one row. */
function sideCaption(version) {
  if (!version) {
    return ''
  }
  const author = version.author.name || t('history.unknownAuthor')
  return version.reason ? `${author} — ${version.reason}` : author
}

/**
 * What one entry changed: itself as B, and whatever came before it as A.
 *
 * The oldest entry has nothing before it, so A goes empty and the diff shows the page arriving.
 */
function selectVersion(idx) {
  state.bId = state.versions[idx]?.id ?? null
  state.aId = state.versions[idx + 1]?.id ?? null
}

/**
 * Move one of the two letters onto a version.
 *
 * The pair can never land on the same entry, so a letter arriving where the other one sits displaces
 * it: normally to the position being vacated, which is a straight swap. The one case that cannot swap
 * is A landing on B while A is nowhere — comparing against the empty page — and there B steps to the
 * next newer entry instead, or the click does nothing if there is no such entry.
 */
function pick(slot, id) {
  const idx = state.versions.findIndex((v) => v.id === id)
  if (slot === 'a') {
    if (state.bId === id) {
      const displaced = state.aId ?? state.versions[idx - 1]?.id
      if (!displaced) {
        return
      }
      state.bId = displaced
    }
    state.aId = id
  } else {
    if (state.aId === id) {
      state.aId = state.bId
    }
    state.bId = id
  }
}

/**
 * A version's source, fetched once.
 *
 * Cached because the two letters walk back and forth over the same handful of entries, and because a
 * version is immutable — there is no state in which a second fetch would answer differently.
 */
async function loadVersion(id) {
  if (!id) {
    return null
  }
  if (contents.has(id)) {
    return contents.get(id)
  }
  const version = await API_CLIENT.get(
    `sites/${siteStore.id}/pages/${pageStore.id}/history/${id}`
  ).json()
  contents.set(id, version)
  return version
}

/** A version with its source, with the spinner and the error report the menu actions all want. */
async function withVersion(version) {
  state.loading++
  try {
    return await loadVersion(version.id)
  } catch (err) {
    notify({
      type: 'negative',
      message: t('history.loadFailed'),
      caption: apiErrorMessage(err)
    })
    return null
  } finally {
    state.loading--
  }
}

/**
 * The HTML for a version's source, produced here for the same reason every save produces it here:
 * the markdown pipeline is a frontend one, and the server would otherwise have to drive a headless
 * browser — an extension most instances do not install.
 */
async function renderOf(version) {
  // -> The renderer is configured per site (line breaks, typographer, …), and that configuration
  //    arrives with the editor configs rather than on its own
  if (!editorStore.configIsLoaded) {
    await editorStore.fetchConfigs()
  }
  // -> Rendered as the page it is a version OF, so a relative image in it resolves the way it does in
  //    the page view rather than against the site root
  return renderVersionSource(version, {
    markdownConfig: editorStore.editors.markdown,
    asciidocConfig: editorStore.editors.asciidoc,
    pagePath: pageStore.path,
    pageExtensions: siteStore.pageExtensions
  })
}

/**
 * Closing this overlay on the way to a version's own screen.
 *
 * Only for an unmodified left click, which is the one that actually leaves this tab. A ctrl-, meta-,
 * shift- or middle-click opens the snapshot elsewhere and the reader stays here, so the timeline they
 * were reading should still be in front of them -- and `router-link` declines those for the same
 * reason, leaving them to the browser.
 */
function leaveForVersion(ev) {
  if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) {
    return
  }
  close()
}

async function viewSource(version) {
  const full = await withVersion(version)
  if (!full) {
    return
  }
  dialog({
    component: defineAsyncComponent(() => import('./PageVersionSourceDialog.vue')),
    componentProps: {
      content: full.content ?? '',
      date: humanizeDate(full.versionDate)
    }
  })
}

async function downloadVersion(version) {
  // -> The timeline carries no source, so the version has to be fetched before it can be saved
  const full = await withVersion(version)
  if (!full) {
    return
  }
  try {
    await saveVersionSource(full)
  } catch (err) {
    notify({ type: 'negative', message: t('history.downloadFailed'), caption: err.message })
  }
}

/**
 * Put this version's source back on the page.
 *
 * The source only: the page keeps the title, tags and settings it has now. Restoring those too would
 * quietly undo everything done since, and a reader asking for an old version back is asking for the
 * text. Nothing is lost either way — this is an ordinary edit, so it becomes a version of its own
 * with the current state recorded in it.
 */
function restoreVersion(version) {
  confirm({
    title: t('history.restore'),
    message: [
      t('history.restoreConfirm', { date: humanizeDate(version.versionDate) }),
      t('history.restoreConfirmHint')
    ],
    caption: t('history.versionId', { id: version.id }),
    cancel: true,
    color: 'negative',
    okLabel: t('history.restore')
  }).onOk(async () => {
    const full = await withVersion(version)
    if (!full) {
      return
    }
    state.loading++
    try {
      const content = full.content ?? ''
      const resp = await API_CLIENT.patch(`sites/${siteStore.id}/pages/${pageStore.id}`, {
        json: {
          content,
          render: await renderOf(full),
          reasonForChange: t('history.restoreReason', { date: humanizeDate(full.versionDate) })
        }
      }).json()
      if (!resp?.page?.id) {
        throw new Error(resp?.message || 'An unexpected error occured.')
      }
      notify({ type: 'positive', message: t('history.restoreSuccess') })
      // -> The page behind this overlay is now out of date, and so is the timeline: the restore is
      //    itself a version, and it is the one worth landing on
      await pageStore.pageLoad({ id: pageStore.id })
      await load()
    } catch (err) {
      notify({
        type: 'negative',
        message: t('history.restoreFailed'),
        caption: apiErrorMessage(err)
      })
    } finally {
      state.loading--
    }
  })
}

/**
 * Start a new page from this version, leaving this one alone.
 *
 * What to do with an old version that is worth keeping but not worth reverting to. The same path
 * picker as duplicating a page, because that is what this is — a duplicate of a page as it was.
 */
function branchFrom(version) {
  dialog({
    component: defineAsyncComponent(() => import('./TreeBrowserDialog.vue')),
    componentProps: {
      mode: 'duplicatePage',
      folderPath: '',
      itemId: pageStore.id,
      itemTitle: version.title,
      itemFileName: pageStore.path,
      locale: pageStore.locale
    }
  }).onOk(async (target) => {
    const full = await withVersion(version)
    if (!full) {
      return
    }
    state.loading++
    try {
      const content = full.content ?? ''
      const resp = await API_CLIENT.post(`sites/${siteStore.id}/pages`, {
        json: {
          // -> Everything the page was, as far as a new page may be given it; see `versionPageProps`
          ...versionPageProps(full),
          path: target.path,
          title: target.title,
          locale: pageStore.locale,
          editor: full.meta?.editor || pageStore.editor,
          content,
          render: await renderOf(full),
          reasonForChange: t('history.branchReason', { date: humanizeDate(full.versionDate) })
        }
      }).json()
      const page = resp?.page
      if (!page?.id) {
        throw new Error(resp?.message || 'An unexpected error occured.')
      }
      notify({ type: 'positive', message: t('history.branchSuccess') })
      // -> This page went up with the version's tags, so a tag no page carried any more is back; the
      //    tag fields have to hear about it, the same as after a save
      siteStore.staleTags()
      close()
      router.push(`/${page.path}`)
    } catch (err) {
      notify({
        type: 'negative',
        message: t('history.branchFailed'),
        caption: apiErrorMessage(err)
      })
    } finally {
      state.loading--
    }
  })
}

async function applyDiff() {
  const token = ++applyToken
  state.loading++
  try {
    const [a, b] = await Promise.all([loadVersion(state.aId), loadVersion(state.bId)])
    const [renderedA, renderedB] = await Promise.all([a ? renderOf(a) : '', b ? renderOf(b) : ''])
    // -> A newer comparison started while this one was in flight, and owns the screen now
    if (token !== applyToken) {
      return
    }
    // -> Sanitized as every render on screen is: a version's source is whatever its author typed
    state.rendered = { a: sanitizeRender(renderedA), b: sanitizeRender(renderedB) }
    state.sources = { a: a?.content ?? '', b: b?.content ?? '' }
    state.sameContent = Boolean(a && b && a.content === b.content)
  } catch (err) {
    notify({
      type: 'negative',
      message: t('history.loadFailed'),
      caption: apiErrorMessage(err)
    })
  } finally {
    state.loading--
  }
}

async function load() {
  state.loading++
  state.notice = ''
  try {
    state.versions =
      (await API_CLIENT.get(`sites/${siteStore.id}/pages/${pageStore.id}/history`).json()) ?? []
    // -> The timeline says so itself; repeating it in the diff pane would say it twice
    if (state.versions.length < 1) {
      return
    }
    // -> The live version against the one before it: the change the page is carrying right now
    state.bId = state.versions[0].id
    state.aId = state.versions[1]?.id ?? null
  } catch (err) {
    const caption = apiErrorMessage(err)
    state.notice = caption
    notify({
      type: 'negative',
      message: t('history.loadFailed'),
      caption
    })
  } finally {
    state.loading--
  }
}

// MOUNTED

onMounted(load)
</script>

<style lang="scss">
/* Docmost's history screen: a white sheet, a plain list on the left, the version on the right. */
.page-history {
  background-color: #fff;
  color: #212529;

  &-header {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    position: relative;
    padding: 0.6rem 1rem;
    background-color: #fff;
    color: inherit;
    border-bottom: 1px solid #dee2e6;
    box-shadow: none;
  }

  &-heading {
    font-weight: 600;
    font-size: 0.95rem;
  }

  &-page {
    font-size: 0.85rem;
    color: #868e96;
    max-width: 40%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &-sidebar {
    background-color: #fff;
    color: inherit;
    border-right: 1px solid #dee2e6;
  }

  &-list {
    padding: 0.5rem;
  }

  &-item {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    padding: 0.6rem 0.75rem;
    border-radius: 6px;
    cursor: pointer;

    &:hover {
      background-color: #f1f3f5;
    }

    &.is-selected {
      background-color: #e7f5ff;
    }

    &.is-compared:not(.is-selected) {
      background-color: #f8f9fa;
    }
  }

  &-body {
    flex: 1 1 auto;
    min-width: 0;
    font-size: 0.85rem;
    line-height: 1.4;
  }

  &-date {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 500;
  }

  &-current {
    padding: 0 6px;
    border-radius: 9px;
    background-color: #d0ebff;
    color: #1971c2;
    font-size: 0.68rem;
    font-weight: 600;
  }

  &-author {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin-top: 0.25rem;
    color: #495057;
  }

  &-kind,
  &-fields {
    margin-top: 0.2rem;
    font-size: 0.75rem;
    color: #868e96;
    word-break: break-word;
  }

  &-reason {
    margin-top: 0.2rem;
    font-size: 0.78rem;
    font-style: italic;
    color: #495057;
    word-break: break-word;
  }

  &-more {
    flex: 0 0 auto;
    opacity: 0;
  }

  &-item:hover &-more,
  &-item.is-selected &-more,
  &-more:focus-within {
    opacity: 1;
  }

  &-empty {
    padding: 1rem;
    color: #868e96;
    font-size: 0.85rem;
  }

  &-main {
    display: flex;
    flex-direction: column;
    background-color: #fff;
    height: 100%;
    min-height: 0;
  }

  &-bar {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 0.6rem 1.25rem;
    border-bottom: 1px solid #dee2e6;
  }

  &-bar-title {
    font-weight: 600;
    font-size: 0.9rem;
  }

  &-bar-sub {
    font-size: 0.75rem;
    color: #868e96;
  }

  &-tabs {
    display: flex;
    gap: 0.25rem;
    padding: 2px;
    border-radius: 6px;
    background-color: #f1f3f5;

    button {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.25rem 0.75rem;
      border-radius: 4px;
      font-size: 0.8rem;
      font-weight: 500;
      color: #495057;

      &.is-active {
        background-color: #fff;
        color: #212529;
        box-shadow: 0 1px 2px rgba(#000, 0.12);
      }
    }
  }

  &-highlight {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.8rem;
    color: #495057;
    cursor: pointer;
  }

  &-same {
    flex: 0 0 auto;
    padding: 0.5rem 1.25rem;
    font-size: 0.8rem;
    color: #868e96;
    background-color: #f8f9fa;
  }

  &-preview-scroll {
    flex: 1 1 auto;
    min-height: 0;
  }

  &-preview {
    max-width: 860px;
    margin: 0 auto;
    padding: 2.5rem 2rem 4rem;
  }
}

/* GitHub's diff table: numbered rows, green and red lines, a bar where unchanged lines are folded. */
.gh-diff {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font:
    12px/20px ui-monospace,
    SFMono-Regular,
    Menlo,
    monospace;

  .gh-no {
    width: 48px;
    padding: 0 8px;
    text-align: right;
    color: #6e7781;
    user-select: none;
    vertical-align: top;
  }

  .gh-sign {
    width: 18px;
    text-align: center;
    color: #6e7781;
    user-select: none;
    vertical-align: top;
  }

  .gh-text {
    padding: 0 8px;
    white-space: pre-wrap;
    word-break: break-word;
  }

  &.is-split .gh-text:nth-child(2) {
    border-right: 1px solid #d0d7de;
  }

  tr.gh-add,
  td.gh-add {
    background-color: #e6ffec;

    .gh-no {
      background-color: #ccffd8;
    }
  }

  tr.gh-del,
  td.gh-del {
    background-color: #ffebe9;

    .gh-no {
      background-color: #ffd7d5;
    }
  }

  td.gh-no.gh-add {
    background-color: #ccffd8;
  }

  td.gh-no.gh-del {
    background-color: #ffd7d5;
  }

  tr.gh-gap td {
    padding: 4px 12px;
    background-color: #ddf4ff;
    color: #57606a;
  }
}

body.body--dark .gh-diff {
  .gh-no,
  .gh-sign {
    color: #8b8b85;
  }

  &.is-split .gh-text:nth-child(2) {
    border-color: #4a4a46;
  }

  tr.gh-add,
  td.gh-add {
    background-color: #1f3a2a;

    .gh-no {
      background-color: #264a33;
    }
  }

  tr.gh-del,
  td.gh-del {
    background-color: #44262a;

    .gh-no {
      background-color: #5a2f34;
    }
  }

  td.gh-no.gh-add {
    background-color: #264a33;
  }

  td.gh-no.gh-del {
    background-color: #5a2f34;
  }

  tr.gh-gap td {
    background-color: #2f3b47;
    color: #b5b5ae;
  }
}

/* What changed, drawn on the page as Docmost does: green for new, red and struck for gone. */
.history-preview {
  .history-ins {
    background-color: #d3f9d8;
    border-left: 3px solid #2f9e44;
    padding-left: 0.75rem;
    margin: 0.5rem 0;
  }

  .history-del {
    background-color: #ffe3e3;
    border-left: 3px solid #e03131;
    padding-left: 0.75rem;
    margin: 0.5rem 0;
    text-decoration: line-through;
    opacity: 0.85;
  }

  .history-ins-word {
    background-color: #b2f2bb;
    text-decoration: none;
    border-radius: 2px;
  }

  .history-del-word {
    background-color: #ffc9c9;
    text-decoration: line-through;
    border-radius: 2px;
  }
}

body.body--dark .page-history {
  background-color: #2b2b29;
  color: #e0ded9;

  &-header,
  &-sidebar,
  &-main,
  &-bar {
    background-color: #2b2b29;
    border-color: #4a4a46;
  }

  &-item:hover {
    background-color: #323230;
  }

  &-item.is-selected {
    background-color: #34414f;
  }

  &-item.is-compared:not(.is-selected),
  &-same {
    background-color: #323230;
  }

  &-author,
  &-reason {
    color: #adb5bd;
  }

  &-tabs {
    background-color: #323230;

    button {
      color: #adb5bd;

      &.is-active {
        background-color: #4a4a46;
        color: #fff;
      }
    }
  }

  .history-ins {
    background-color: #1b3a22;
  }

  .history-del {
    background-color: #4a1f1f;
  }

  .history-ins-word {
    background-color: #2b5a35;
  }

  .history-del-word {
    background-color: #6b2a2a;
  }
}
</style>
