<template>
  <w-layout ref="rootEl" class="glossary" view="hHh lpR fFf" container>
    <!--
      The File Manager's header, toolbar for toolbar (`FileManager.vue`): the title, then the locale and
      the filter in the middle, then the help and Close at the end. Below 900px the three wrap onto two
      lines, the filter's on the second; see the stylesheet.
    -->
    <w-header class="card-header">
      <w-toolbar class="glossary-hdr-title" dark>
        <w-icon name="img:/_assets/icons/ultraviolet-parchment.svg" left size="md" />
        <span>{{ t('glossary.title') }}</span>
      </w-toolbar>
      <w-toolbar class="glossary-hdr-search" dark>
        <!-- -> Only where there is a choice to make, as in the link picker -->
        <w-btn
          v-if="siteStore.locales.active.length > 1"
          class="glossary-locale mr-2 acrylic-btn"
          flat
          color="white"
          :label="siteStore.localeAlias(state.locale)"
          :aria-label="siteStore.localeAlias(state.locale)"
          style="height: 40px">
          <locale-selector-menu :selected="state.locale" :navigate="false" @select="switchLocale" />
        </w-btn>
        <!-- -> The File Manager's search pill, matching names and aliases. See `.glossary-search` -->
        <div class="glossary-search" :class="{ 'is-focused': state.filterIsFocused }">
          <w-icon class="glossary-search-lead" name="la:search" />
          <input
            v-model="state.filter"
            type="text"
            class="glossary-search-input"
            :placeholder="t(`glossary.filter`)"
            :aria-label="t(`glossary.filter`)"
            autocomplete="off"
            @focus="state.filterIsFocused = true"
            @blur="state.filterIsFocused = false" />
          <button
            v-if="state.filter.length > 0"
            type="button"
            class="glossary-search-clear"
            :aria-label="t(`common.actions.clear`)"
            @click="state.filter = ``">
            <w-icon name="la:times" />
          </button>
        </div>
      </w-toolbar>
      <w-toolbar class="glossary-hdr-actions" dark>
        <w-space />
        <transition name="syncing">
          <w-spinner class="mr-4" v-show="state.loading > 0" color="accent" size="20px" />
        </transition>
        <w-btn
          class="mr-2"
          flat
          rounded
          color="white"
          :aria-label="t(`common.actions.viewDocs`)"
          icon="la:question-circle"
          :href="siteStore.docsBase + `/guide/glossary`"
          target="_blank">
          <w-tooltip>{{ t(`common.actions.viewDocs`) }}</w-tooltip>
        </w-btn>
        <!--
          -> The pushed Close the File Manager and the editing overlays put themselves away with, and
             New Term joined to it the way the group editor joins its actions to Close
        -->
        <w-btn-group push>
          <w-btn
            v-if="canManage && !state.forbidden"
            push
            color="primary"
            text-color="white"
            icon="la:plus"
            :label="t(`glossary.newTerm`)"
            @click="newTerm" />
          <w-btn
            push
            color="white"
            text-color="grey-7"
            :label="t(`common.actions.close`)"
            :aria-label="t(`common.actions.close`)"
            icon="la:times"
            @click="close" />
        </w-btn-group>
      </w-toolbar>
    </w-header>

    <!-- ----------------------------------------------------- -->
    <!-- THE LIST: every term, with all its details -->
    <!-- ----------------------------------------------------- -->
    <w-page-container>
      <w-page class="glossary-main">
        <div class="glossary-list-view">
          <div class="glossary-list-bar">
            <w-btn-toggle
              class="glossary-grouping"
              v-model="state.grouping"
              push
              no-caps
              toggle-color="primary"
              :options="groupingOptions"
              :aria-label="t(`glossary.grouping`)" />
            <span class="glossary-count">{{ filteredTerms.length }}</span>
          </div>

          <div class="glossary-note" v-if="state.forbidden">{{ t('glossary.forbidden') }}</div>
          <div class="glossary-note" v-else-if="state.loadFailed">
            {{ t('glossary.loadFailed') }}
          </div>
          <div class="glossary-empty" v-else-if="isListEmpty">
            <w-icon name="img:/_assets/icons/ultraviolet-parchment.svg" size="64px" />
            <div class="text-body1 text-grey-7 mt-4">
              {{ state.terms.length < 1 ? t('glossary.empty') : t('glossary.noMatch') }}
            </div>
            <w-btn
              v-if="canManage && state.terms.length < 1"
              class="glossary-empty-cta"
              flat
              no-caps
              icon="la:plus"
              :label="t(`glossary.newTerm`)"
              @click="newTerm" />
          </div>

          <ul v-else class="glossary-cards">
            <template v-for="row of pageRows" :key="row.term.id">
              <li v-if="row.heading" class="glossary-card-heading" :data-group="row.groupKey">
                {{ row.heading }}
              </li>
              <li
                class="glossary-card"
                :class="{ 'is-focus': state.focusId === row.term.id }"
                :data-term-id="row.term.id">
                <div class="glossary-card-head">
                  <div class="min-w-0 flex-1">
                    <h3 class="glossary-card-name">{{ row.term.term }}</h3>
                    <div v-if="row.term.expansion" class="glossary-card-expansion">
                      {{ row.term.expansion }}
                    </div>
                  </div>
                  <template v-if="canManage">
                    <w-btn
                      class="glossary-icon-btn"
                      flat
                      dense
                      icon="la:pen"
                      :aria-label="t(`common.actions.edit`)"
                      @click="editTerm(row.term)">
                      <w-tooltip>{{ t('common.actions.edit') }}</w-tooltip>
                    </w-btn>
                    <w-btn
                      class="glossary-icon-btn is-danger"
                      flat
                      dense
                      icon="la:trash"
                      :aria-label="t(`common.actions.delete`)"
                      @click="deleteTerm(row.term)">
                      <w-tooltip>{{ t('common.actions.delete') }}</w-tooltip>
                    </w-btn>
                  </template>
                </div>

                <!--
                  -> Safe to hand to v-html: `renderers/glossary.js` renders with raw HTML disabled, and
                     nothing stored is HTML. See `renderers/comment.js`, where that is the whole boundary.
                -->
                <div
                  v-if="detailOf(row.term).definition"
                  class="glossary-definition"
                  v-html="renderDefinition(detailOf(row.term).definition)"
                  @click="onDefinitionClick" />
                <div v-else class="glossary-card-none">{{ t('glossary.noDefinition') }}</div>

                <dl class="glossary-facts">
                  <template v-if="row.term.aliases.length > 0">
                    <dt>{{ t('glossary.aliases') }}</dt>
                    <dd class="flex flex-wrap gap-1">
                      <w-chip
                        v-for="alias of row.term.aliases"
                        :key="alias"
                        class="glossary-chip"
                        dense
                        square
                        :label="alias" />
                    </dd>
                  </template>
                  <template v-if="detailOf(row.term).relatedTerms?.length > 0">
                    <dt>{{ t('glossary.related') }}</dt>
                    <dd class="flex flex-wrap gap-1">
                      <w-chip
                        v-for="related of detailOf(row.term).relatedTerms"
                        :key="related.id"
                        class="glossary-chip is-link"
                        dense
                        square
                        clickable
                        :label="related.term"
                        @click="focusTerm(related.id)" />
                    </dd>
                  </template>
                  <template v-if="detailOf(row.term).documentation">
                    <dt>{{ t('glossary.documentation') }}</dt>
                    <dd>
                      <a
                        v-if="detailOf(row.term).documentation.exists"
                        class="glossary-link"
                        :href="documentationHref(row.term)"
                        @click.prevent="openDocumentation(row.term)">
                        {{ detailOf(row.term).documentation.label || t('glossary.readMore') }}
                        <w-icon name="la:book-open" size="xs" class="ml-1" />
                      </a>
                      <span v-else class="text-grey-6">
                        {{
                          t('glossary.documentationMissing', {
                            path: detailOf(row.term).documentation.path
                          })
                        }}
                      </span>
                    </dd>
                  </template>
                  <template v-if="detailOf(row.term).references?.length > 0">
                    <dt>{{ t('glossary.references') }}</dt>
                    <dd>
                      <ul class="glossary-references">
                        <li v-for="(ref, idx) of detailOf(row.term).references" :key="idx">
                          <a class="glossary-link" :href="ref.url" target="_blank" rel="noopener">
                            {{ ref.label || ref.url }}
                            <w-icon name="la:external-link-alt" size="xs" class="ml-1" />
                          </a>
                        </li>
                      </ul>
                    </dd>
                  </template>
                  <template v-if="row.term.category">
                    <dt>{{ t('glossary.category') }}</dt>
                    <dd class="flex">
                      <w-chip
                        class="glossary-chip"
                        dense
                        square
                        clickable
                        icon="la:tag"
                        :label="row.term.category"
                        @click="showCategory(row.term.category)" />
                    </dd>
                  </template>
                </dl>

                <!--
                  -> Who edited it only where the site shows that for pages (General → Features, "Last
                     Edited By"); the date either way. Decided here, as the page view decides it in `Index.vue`.
                -->
                <div v-if="detailOf(row.term).updatedAt" class="glossary-meta">
                  {{
                    showAuthor(detailOf(row.term))
                      ? t('glossary.lastEdited', {
                          name: detailOf(row.term).author.name,
                          date: userStore.formatDateTime(t, detailOf(row.term).updatedAt)
                        })
                      : t('glossary.lastEditedNoAuthor', {
                          date: userStore.formatDateTime(t, detailOf(row.term).updatedAt)
                        })
                  }}
                </div>
              </li>
            </template>
          </ul>

          <div v-if="pageCount > 1" class="glossary-pager">
            <w-btn
              class="glossary-icon-btn"
              flat
              dense
              icon="la:angle-left"
              :disable="state.page < 1"
              :aria-label="t(`glossary.previousPage`)"
              @click="state.page--" />
            <span class="glossary-pages">{{ state.page + 1 }} / {{ pageCount }}</span>
            <w-btn
              class="glossary-icon-btn"
              flat
              dense
              icon="la:angle-right"
              :disable="state.page >= pageCount - 1"
              :aria-label="t(`glossary.nextPage`)"
              @click="state.page++" />
          </div>
        </div>
      </w-page>
    </w-page-container>

    <!-- ----------------------------------------------------- -->
    <!-- THE FORM: editing and creating happen in a dialog over the list -->
    <!-- ----------------------------------------------------- -->
    <w-dialog
      class="glossary-dialog"
      :model-value="state.mode === `form`"
      persistent
      max-width="760px"
      @keydown.esc.stop="cancelForm">
      <div
        class="glossary-panel glossary-panel--form"
        @keydown.ctrl.enter="save"
        @keydown.meta.enter="save">
        <div class="flex items-center gap-4 mb-6">
          <h2 class="glossary-term-name min-w-0 flex-1">
            {{ state.editingId ? t('glossary.editTermTitle') : t('glossary.newTermTitle') }}
          </h2>
          <div class="flex shrink-0 gap-2">
            <w-btn flat no-caps :label="t(`common.actions.cancel`)" @click="cancelForm" />
            <w-btn
              unelevated
              no-caps
              color="primary"
              icon="la:check"
              :label="state.editingId ? t(`common.actions.save`) : t(`common.actions.create`)"
              :loading="state.saving"
              :disable="!canSave"
              @click="save" />
          </div>
        </div>

        <!-- -> Somebody saved this term while it was open here; spec §5.2 -->
        <w-banner v-if="state.stale" class="glossary-stale mb-6" rounded>
          <template #avatar>
            <w-icon name="la:exclamation-triangle" class="text-warning" />
          </template>
          <div class="font-bold">{{ t('glossary.form.staleTitle') }}</div>
          <div class="text-body2">
            {{
              state.stale.author
                ? t('glossary.form.staleMessage', {
                    name: state.stale.author.name,
                    date: userStore.formatDateTime(t, state.stale.updatedAt)
                  })
                : t('glossary.form.staleMessageNoAuthor', {
                    date: userStore.formatDateTime(t, state.stale.updatedAt)
                  })
            }}
          </div>
          <template #action>
            <w-btn flat no-caps :label="t(`glossary.form.staleReload`)" @click="reloadStale" />
            <w-btn
              flat
              no-caps
              color="negative"
              :label="t(`glossary.form.staleOverwrite`)"
              @click="overwriteStale" />
          </template>
        </w-banner>

        <!--
            Two columns where the panel has room: what the term IS on the left, what it points at and
            how it behaves on the right. One column, in that order, where it has not -- see
            `.glossary-form` below. The actions are up beside the title, in reach however long the
            form runs.
          -->
        <div class="glossary-form">
          <div class="glossary-form-col">
            <!-- TERM -->
            <div>
              <w-input
                ref="iptTerm"
                v-model="state.form.term"
                required
                hide-bottom-space
                :placeholder="t(`glossary.form.term`)"
                :label="t(`glossary.form.term`)" />
              <div v-if="termError" class="glossary-field-error">{{ termError }}</div>
              <w-checkbox
                v-if="isRenaming"
                class="mt-2"
                v-model="state.keepOldAsAlias"
                :label="t(`glossary.form.keepOldAsAlias`, { name: state.originalName })" />
            </div>

            <!-- EXPANSION -->
            <w-input
              v-model="state.form.expansion"
              :placeholder="t(`glossary.form.expansion`)"
              :label="t(`glossary.form.expansion`)"
              :hint="t(`glossary.form.expansionHint`)" />

            <!-- DEFINITION -->
            <div>
              <div class="flex items-center mb-2">
                <div class="text-subtitle2">{{ t('glossary.form.definition') }}</div>
                <w-space />
                <w-btn-toggle
                  class="glossary-toggle"
                  v-model="state.definitionTab"
                  push
                  no-caps
                  toggle-color="primary"
                  :options="definitionTabs"
                  :aria-label="t(`glossary.form.definition`)" />
              </div>
              <w-input
                v-if="state.definitionTab === `write`"
                v-model="state.form.definition"
                type="textarea"
                :rows="8"
                :aria-label="t(`glossary.form.definition`)"
                :hint="t(`glossary.form.definitionHint`)" />
              <div v-else class="glossary-definition glossary-preview">
                <div v-if="state.form.definition.trim()" v-html="previewDefinition" />
                <div v-else class="text-grey-6">{{ t('glossary.noDefinition') }}</div>
              </div>
            </div>

            <!-- ALIASES -->
            <div>
              <w-select
                v-model="state.form.aliases"
                multiple
                use-input
                use-chips
                create
                hide-dropdown-icon
                :options="state.form.aliases"
                :label="t(`glossary.form.aliases`)"
                :hint="t(`glossary.form.aliasesHint`)"
                @create="addAlias" />
              <div v-if="aliasError" class="glossary-field-error">{{ aliasError }}</div>
            </div>

            <!-- RELATED TERMS -->
            <w-select
              v-model="state.form.relatedTerms"
              multiple
              use-input
              use-chips
              emit-value
              map-options
              option-value="id"
              option-label="term"
              :options="relatedOptions"
              :label="t(`glossary.form.relatedTerms`)"
              :hint="t(`glossary.form.relatedTermsHint`)" />

            <!-- CATEGORY -->
            <!--
              -> Chips even for one value: with `use-input` the field is the filter box, and a single
                 selection shows nowhere else. The chip's own remove button clears it.
            -->
            <w-select
              v-model="state.form.category"
              use-input
              use-chips
              create
              :options="state.categories"
              :label="t(`glossary.form.category`)"
              :hint="t(`glossary.form.categoryHint`)"
              @create="setCategory" />
          </div>

          <div class="glossary-form-col">
            <!-- DOCUMENTATION -->
            <div>
              <div class="text-subtitle2">{{ t('glossary.form.documentation') }}</div>
              <div class="text-caption text-grey-7 mb-2">
                {{ t('glossary.form.documentationHint') }}
              </div>
              <div class="glossary-doc-picker">
                <w-icon name="la:file-alt" class="text-grey-7" />
                <span
                  class="flex-1 truncate font-robotomono text-body2"
                  :class="{ 'text-grey-6': !state.form.documentationPath }">
                  {{
                    state.form.documentationPath
                      ? `/${state.form.documentationPath}`
                      : t('glossary.form.documentationNone')
                  }}
                </span>
                <w-btn
                  v-if="state.form.documentationPath"
                  flat
                  round
                  dense
                  icon="la:times"
                  :aria-label="t(`common.actions.clear`)"
                  @click="clearDocumentation" />
                <w-btn
                  flat
                  no-caps
                  color="primary"
                  :label="t(`glossary.form.selectPage`)"
                  @click="pickDocumentation" />
              </div>
              <w-input
                class="mt-5"
                v-model="state.form.documentationLabel"
                dense
                :disable="!state.form.documentationPath"
                :label="t(`glossary.form.documentationLabel`)"
                :placeholder="t(`glossary.readMore`)" />
            </div>

            <!-- REFERENCES -->
            <div>
              <div class="text-subtitle2 mb-2">{{ t('glossary.form.references') }}</div>
              <div
                v-for="(ref, idx) of state.form.references"
                :key="ref.key"
                class="glossary-reference-row">
                <w-input
                  class="flex-1"
                  v-model="ref.url"
                  dense
                  hide-bottom-space
                  placeholder="https://"
                  :aria-label="t(`glossary.form.referenceUrl`)"
                  :rules="[urlRule]" />
                <w-input
                  class="flex-1"
                  v-model="ref.label"
                  dense
                  hide-bottom-space
                  :placeholder="t(`glossary.form.referenceLabel`)"
                  :aria-label="t(`glossary.form.referenceLabel`)" />
                <w-btn
                  flat
                  round
                  dense
                  icon="la:trash"
                  color="negative"
                  :aria-label="t(`common.actions.delete`)"
                  @click="removeReference(idx)" />
              </div>
              <w-btn
                v-if="state.form.references.length < REFERENCES_MAX"
                flat
                no-caps
                color="primary"
                icon="la:plus"
                :label="t(`glossary.form.addReference`)"
                @click="addReference" />
            </div>

            <!-- FLAGS -->
            <w-list class="glossary-flags">
              <w-item tag="label">
                <w-item-section>
                  <w-item-label>{{ t('glossary.form.caseSensitive') }}</w-item-label>
                  <w-item-label caption>{{ t('glossary.form.caseSensitiveHint') }}</w-item-label>
                </w-item-section>
                <w-item-section avatar>
                  <w-toggle
                    v-model="state.form.caseSensitive"
                    :aria-label="t(`glossary.form.caseSensitive`)" />
                </w-item-section>
              </w-item>
              <!--
                  -> The term's own say in auto-linking (spec §9). The site's is General -> Features,
                     and a page's its properties; this only ever narrows what those allow
                -->
              <w-item tag="label">
                <w-item-section>
                  <w-item-label>{{ t('glossary.form.autoLink') }}</w-item-label>
                  <w-item-label caption>{{ t('glossary.form.autoLinkHint') }}</w-item-label>
                </w-item-section>
                <w-item-section avatar>
                  <w-toggle
                    v-model="state.form.autoLink"
                    :aria-label="t(`glossary.form.autoLink`)" />
                </w-item-section>
              </w-item>
            </w-list>
          </div>
        </div>
      </div>
    </w-dialog>
  </w-layout>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'

import { confirm, dialog } from '@/composables/dialog'
import { notify } from '@/composables/notify'
import { apiErrorMessage } from '@/helpers/apiError'
import {
  glossaryFromRoute,
  glossaryLinkTarget,
  withGlossary,
  withoutGlossary
} from '@/helpers/glossaryUrl'
import { renderDefinition } from '@/renderers/glossary'

import { useCommonStore } from '@/stores/common'
import { useGlossaryStore } from '@/stores/glossary'
import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'

import LinkPickerDialog from './LinkPickerDialog.vue'
import LocaleSelectorMenu from './LocaleSelectorMenu.vue'

/**
 * The glossary of a site, in one locale at a time: terms in a sidebar, the selected term (or the form
 * that creates or edits one) in the main panel. See `dev/specs/glossary.md` §6.
 *
 * Opened by `siteStore.openGlossary()`; reading is `read:glossary` and editing `manage:glossary`, both
 * page permissions granted per locale, as `stores/glossary.js` reports them. The terms are fetched when the overlay opens and after every
 * write, which is comfortable to a few thousand per locale.
 *
 * The URL follows it: `?glossary=<name>` names the term on screen, so a link to it can be copied from
 * the address bar, and is followed in turn when it changes under it (spec §7, `helpers/glossaryUrl.js`).
 * Always with `router.replace`, so browsing terms does not leave one history entry per term.
 */

/** Matches `GLOSSARY_REFERENCES_MAX` in `backend/models/glossary.ts`. */
const REFERENCES_MAX = 20

/** Where the A–Z / Category choice is remembered, per browser. */
const GROUPING_STORAGE_KEY = 'glossary.grouping'

// STORES

const commonStore = useCommonStore()
const glossaryStore = useGlossaryStore()
const siteStore = useSiteStore()
const userStore = useUserStore()

// ROUTER

const router = useRouter()
const route = useRoute()

// I18N

const { t } = useI18n()

// REFS

const rootEl = ref(null)
const iptTerm = ref(null)

// DATA

/** A form with nothing in it, which is what New Term opens on. */
function blankForm() {
  return {
    term: '',
    expansion: '',
    definition: '',
    aliases: [],
    relatedTerms: [],
    documentationPath: '',
    documentationLabel: '',
    references: [],
    caseSensitive: false,
    autoLink: true,
    category: null
  }
}

let referenceKey = 0

const state = reactive({
  locale: initialLocale(),
  terms: [],
  loading: 0,
  forbidden: false,
  loadFailed: false,
  filter: '',
  /** The page of the list on screen, from 0. */
  page: 0,
  /** The term just jumped to, marked for a moment. */
  focusId: null,
  /** Terms in full, by id: the list asks for each page's as it is shown. */
  details: {},
  /** Whether the filter in the header has focus, which turns it to ink-on-white as the File Manager's does. */
  filterIsFocused: false,
  grouping: storedGrouping(),
  /** Which term the sidebar marks. Kept through the form, so cancelling goes back to it. */
  selectedId: null,
  /** The selected term in full. */
  term: null,
  /** `list`, or `form` while the dialog is open. */
  mode: 'list',
  form: blankForm(),
  /** The form as it was opened, to tell whether anything has changed. */
  formSnapshot: '',
  editingId: null,
  expectedUpdatedAt: null,
  originalName: '',
  keepOldAsAlias: false,
  fieldErrors: { term: '', aliases: '' },
  /** The term as somebody else saved it while the form was open. */
  stale: null,
  categories: [],
  definitionTab: 'write',
  saving: false,
  /** The term name the URL was last given -- empty for the list -- so following it does not loop. */
  urlName: '',
  /** Set once the overlay has opened on whatever it was asked for, after which the URL is followed. */
  ready: false
})

// COMPUTED

const groupingOptions = computed(() => [
  { value: 'latest', label: t('glossary.groupLatest') },
  { value: 'az', label: t('glossary.groupAz') },
  { value: 'category', label: t('glossary.groupCategory') }
])

const definitionTabs = computed(() => [
  { value: 'write', label: t('glossary.form.write') },
  { value: 'preview', label: t('glossary.form.preview') }
])

/** A name as the server compares it: NFC, trimmed, inner whitespace collapsed, case folded. */
function nameKey(value) {
  return (value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase(state.locale)
}

/** The terms the filter leaves, matching a name or an alias. */
const filteredTerms = computed(() => {
  const query = nameKey(state.filter)
  if (!query) {
    return state.terms
  }
  return state.terms.filter(
    (term) =>
      nameKey(term.term).includes(query) ||
      term.aliases.some((alias) => nameKey(alias).includes(query))
  )
})

const isListEmpty = computed(() => filteredTerms.value.length < 1)

function compareNames(a, b) {
  return a.localeCompare(b, state.locale, { sensitivity: 'base' })
}

/**
 * The list as the sidebar draws it, under headings.
 *
 * A–Z by the term's first character, upper-cased in the locale, with everything that is not a letter
 * under `#` at the top. Category by name, with the terms that have none last.
 */
const groups = computed(() => {
  const terms = [...filteredTerms.value].sort((a, b) => compareNames(a.term, b.term))
  const byKey = new Map()
  for (const term of terms) {
    let key
    let label
    if (state.grouping === 'category') {
      key = term.category ? `c:${term.category}` : 'none'
      label = term.category || t('glossary.uncategorized')
    } else {
      const first = [...term.term][0] ?? ''
      const isLetter = /\p{L}/u.test(first)
      key = isLetter ? first.toLocaleUpperCase(state.locale) : '#'
      label = key
    }
    if (!byKey.has(key)) {
      byKey.set(key, { key, label, terms: [] })
    }
    byKey.get(key).terms.push(term)
  }
  return [...byKey.values()].sort((a, b) => {
    if (a.key === b.key) {
      return 0
    }
    // -> `#` opens the A–Z list and "Uncategorized" closes the category one
    if (a.key === '#' || b.key === 'none') {
      return -1
    }
    if (b.key === '#' || a.key === 'none') {
      return 1
    }
    return compareNames(a.label, b.label)
  })
})

const PAGE_SIZE = 10

/** Every term the filter leaves, in the order the chosen grouping lists them. */
const orderedRows = computed(() => {
  if (state.grouping === 'latest') {
    return [...filteredTerms.value]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
      .map((term) => ({ term, groupKey: 'latest', label: '' }))
  }
  return groups.value.flatMap((group) =>
    group.terms.map((term) => ({ term, groupKey: group.key, label: group.label }))
  )
})

const pageCount = computed(() => Math.max(1, Math.ceil(orderedRows.value.length / PAGE_SIZE)))

/** The page on screen, with a heading where a group starts -- or continues at the top of a page. */
const pageRows = computed(() => {
  const start = Math.min(state.page, pageCount.value - 1) * PAGE_SIZE
  return orderedRows.value.slice(start, start + PAGE_SIZE).map((row, idx, rows) => ({
    ...row,
    heading: row.label && (idx === 0 || rows[idx - 1].groupKey !== row.groupKey) ? row.label : ''
  }))
})

/** Whether this session may edit the glossary in the locale on screen. */
const canManage = computed(() => glossaryStore.canManageIn(state.locale))

/** Whether the term view names its last editor: the site's `lastEditedBy` feature, and an editor known. */
const showAuthor = (term) => Boolean(siteStore.features.lastEditedBy && term?.author)

const previewDefinition = computed(() => renderDefinition(state.form.definition))

function documentationHref(term) {
  const documentation = detailOf(term).documentation
  return documentation ? `${siteStore.localeUrlPrefix(state.locale)}/${documentation.path}` : ''
}

/** A term as far as it is known: in full once fetched, as the list gave it until then. */
function detailOf(term) {
  return state.details[term.id] ?? term
}

/** Every other term of the locale, which is what a term may be related to. */
const relatedOptions = computed(() =>
  state.terms
    .filter((term) => term.id !== state.editingId)
    .map((term) => ({ id: term.id, term: term.term }))
)

/** Whether the form has anything in it that was not there when it opened. */
const isDirty = computed(
  () => state.mode === 'form' && JSON.stringify(state.form) !== state.formSnapshot
)

/** Whether an existing term's name has been changed, which is when keeping the old one is offered. */
const isRenaming = computed(
  () =>
    Boolean(state.editingId && state.originalName) &&
    nameKey(state.form.term).length > 0 &&
    nameKey(state.form.term) !== nameKey(state.originalName)
)

/**
 * The term another entry of the list already holds a name under, or null.
 *
 * Checked as the user types, which catches most collisions before a save. The server's answer is the
 * one that counts (it also sees terms created since the list was fetched), and lands in `fieldErrors`.
 */
function holderOf(name) {
  const key = nameKey(name)
  if (!key) {
    return null
  }
  return (
    state.terms.find(
      (term) =>
        term.id !== state.editingId &&
        (nameKey(term.term) === key || term.aliases.some((alias) => nameKey(alias) === key))
    ) ?? null
  )
}

const termError = computed(() => {
  if (state.fieldErrors.term) {
    return state.fieldErrors.term
  }
  const holder = holderOf(state.form.term)
  return holder
    ? t('glossary.form.nameTaken', { name: state.form.term.trim(), holder: holder.term })
    : ''
})

const aliasError = computed(() => {
  if (state.fieldErrors.aliases) {
    return state.fieldErrors.aliases
  }
  for (const alias of state.form.aliases) {
    const holder = holderOf(alias)
    if (holder) {
      return t('glossary.form.nameTaken', { name: alias, holder: holder.term })
    }
  }
  return ''
})

const canSave = computed(
  () =>
    nameKey(state.form.term).length > 0 &&
    !termError.value &&
    !aliasError.value &&
    state.form.references.every((ref) => urlRule(ref.url) === true)
)

// WATCHERS

watch(
  () => state.grouping,
  (grouping) => {
    try {
      localStorage.setItem(GROUPING_STORAGE_KEY, grouping)
    } catch {
      // -> A remembered tab is a convenience; a browser that refuses to store it loses nothing else
    }
  }
)

// -> A new filter or grouping is a new list, from its first page
watch(
  () => [state.filter, state.grouping],
  () => {
    state.page = 0
  }
)

// -> Each page's terms are fetched in full as they come on screen
watch(
  pageRows,
  (rows) => {
    for (const { term } of rows) {
      if (!state.details[term.id]) {
        loadDetail(term.id)
      }
    }
  },
  { immediate: true }
)

// -> A server-side refusal is about what was sent; editing the field is the answer to it
watch(
  () => state.form.term,
  () => {
    state.fieldErrors.term = ''
  }
)
watch(
  () => state.form.aliases,
  () => {
    state.fieldErrors.aliases = ''
  },
  { deep: true }
)

// METHODS

function initialLocale() {
  const readable = glossaryStore.readableLocales
  const wanted = siteStore.overlayOpts?.locale || commonStore.desiredLocale
  if (readable.includes(wanted)) {
    return wanted
  }
  return readable[0] ?? wanted ?? siteStore.locales.primary
}

function storedGrouping() {
  try {
    const stored = localStorage.getItem(GROUPING_STORAGE_KEY)
    return ['az', 'category', 'latest'].includes(stored) ? stored : 'latest'
  } catch {
    return 'latest'
  }
}

function urlRule(value) {
  return /^https?:\/\/\S+$/i.test((value ?? '').trim()) || t('glossary.form.referenceUrlInvalid')
}

/**
 * Run `action` now, or once the user has agreed to throw away the changes in the form.
 *
 * @param {Function} action
 * @param {Function} [onCancel] Run instead when they keep the changes.
 */
function guardUnsaved(action, onCancel) {
  if (!isDirty.value) {
    action()
    return
  }
  confirm({
    title: t('glossary.unsavedTitle'),
    message: t('glossary.unsavedMessage'),
    okLabel: t('common.actions.discard'),
    color: 'negative',
    cancel: true
  })
    .onOk(() => action())
    .onCancel(() => onCancel?.())
}

/**
 * Put the term on screen -- its name, or null for the list -- into the URL, with the locale where it
 * is not the page's own.
 */
function syncUrl(name = null) {
  state.urlName = name ?? ''
  router.replace({
    query: withGlossary(route.query, {
      name,
      locale: state.locale,
      pageLocale: commonStore.desiredLocale
    }),
    hash: route.hash
  })
}

/**
 * Show the term a name or an alias belongs to, as a `?glossary=` link names it. The list already on
 * screen answers most of these; the server is asked only for what it does not hold.
 *
 * A name nothing answers to opens the list with a notice rather than an error (spec §7).
 */
async function showTermByName(name) {
  const key = nameKey(name)
  let id = state.terms.find(
    (term) => nameKey(term.term) === key || term.aliases.some((alias) => nameKey(alias) === key)
  )?.id
  if (!id && !state.forbidden) {
    try {
      const found = await API_CLIENT.get(`sites/${siteStore.id}/glossary/lookup`, {
        searchParams: { locale: state.locale, name }
      }).json()
      id = found?.id
    } catch {
      id = null
    }
  }
  if (!id) {
    notify({ type: 'warning', message: t('glossary.notFoundByName', { name }) })
    clearSelection()
    return false
  }
  return focusTerm(id)
}

async function loadTerms() {
  state.loading++
  state.loadFailed = false
  try {
    state.terms = await API_CLIENT.get(`sites/${siteStore.id}/glossary`, {
      searchParams: { locale: state.locale }
    }).json()
    state.forbidden = false
  } catch (err) {
    state.terms = []
    if (err?.response?.status === 403) {
      state.forbidden = true
    } else {
      state.loadFailed = true
      notify({ type: 'negative', message: apiErrorMessage(err, t('glossary.loadFailed')) })
    }
  } finally {
    state.loading--
  }
}

async function loadCategories() {
  try {
    state.categories = await API_CLIENT.get(`sites/${siteStore.id}/glossary/categories`, {
      searchParams: { locale: state.locale }
    }).json()
  } catch {
    // -> Suggestions only: the field still takes whatever is typed
    state.categories = []
  }
}

/** Fetch a term in full and show it. False when it could not be had. */
const detailRequests = new Set()

async function loadDetail(id) {
  if (detailRequests.has(id)) {
    return null
  }
  detailRequests.add(id)
  try {
    const term = await API_CLIENT.get(`sites/${siteStore.id}/glossary/${id}`).json()
    state.details[id] = term
    return term
  } catch {
    // -> The list's own copy stays on screen; the card just has no extras
    return null
  } finally {
    detailRequests.delete(id)
  }
}

/** Bring a term into view in the list -- past the filter and onto its page -- and mark it a moment. */
async function focusTerm(id) {
  if (!state.terms.some((term) => term.id === id)) {
    return false
  }
  state.filter = ''
  await nextTick()
  const idx = orderedRows.value.findIndex((row) => row.term.id === id)
  state.page = Math.max(0, Math.floor(idx / PAGE_SIZE))
  state.focusId = id
  await nextTick()
  const root = rootEl.value?.$el ?? rootEl.value
  root
    ?.querySelector(`[data-term-id="${CSS.escape(id)}"]`)
    ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  setTimeout(() => {
    if (state.focusId === id) {
      state.focusId = null
    }
  }, 2500)
  return true
}

function clearSelection() {
  state.focusId = null
  state.mode = 'list'
}

/** Put a form on screen, and remember it as it opened so that leaving it can ask about changes. */
function openForm(form, { editingId = null, updatedAt = null, name = '' } = {}) {
  state.form = form
  state.formSnapshot = JSON.stringify(form)
  state.editingId = editingId
  state.expectedUpdatedAt = updatedAt
  state.originalName = name
  state.keepOldAsAlias = false
  state.fieldErrors = { term: '', aliases: '' }
  state.stale = null
  state.definitionTab = 'write'
  state.mode = 'form'
  loadCategories()
}

/** The form for an existing term, filled from it. */
function formFrom(term) {
  return {
    term: term.term,
    expansion: term.expansion ?? '',
    definition: term.definition,
    aliases: [...term.aliases],
    relatedTerms: term.relatedTerms.map((related) => related.id),
    documentationPath: term.documentation?.path ?? '',
    documentationLabel: term.documentation?.label ?? '',
    references: term.references.map((ref) => ({ ...ref, key: referenceKey++ })),
    caseSensitive: term.caseSensitive,
    autoLink: term.autoLink,
    category: term.category
  }
}

/*
  -> Focused here rather than with `autofocus`, which fires on mount: New Term from a form already
     open (an edit, or another new term) reuses the same field, so nothing would mount.
*/
function newTerm() {
  guardUnsaved(async () => {
    openForm(blankForm())
    await nextTick()
    iptTerm.value?.focus()
  })
}

async function editTerm(summary) {
  const term = state.details[summary.id] ?? (await loadDetail(summary.id))
  if (!term) {
    return
  }
  openForm(formFrom(term), {
    editingId: term.id,
    updatedAt: term.updatedAt,
    name: term.term
  })
}

function cancelForm() {
  guardUnsaved(() => {
    state.mode = 'list'
  })
}

function addAlias(value) {
  const name = value.trim()
  if (name && !state.form.aliases.some((alias) => nameKey(alias) === nameKey(name))) {
    state.form.aliases.push(name)
  }
}

function setCategory(value) {
  const name = value.trim()
  if (!name) {
    return
  }
  if (!state.categories.includes(name)) {
    state.categories.push(name)
  }
  state.form.category = name
}

function addReference() {
  state.form.references.push({ url: '', label: '', key: referenceKey++ })
}

function removeReference(idx) {
  state.form.references.splice(idx, 1)
}

function pickDocumentation() {
  dialog({
    component: LinkPickerDialog,
    componentProps: {
      title: t('glossary.form.documentation'),
      okLabel: t('common.actions.select'),
      initialHref: state.form.documentationPath
        ? `${siteStore.localeUrlPrefix(state.locale)}/${state.form.documentationPath}`
        : '',
      newTabOption: false,
      pagesOnly: true,
      locale: state.locale,
      lockLocale: true
    }
  }).onOk(({ path }) => {
    state.form.documentationPath = path
  })
}

function clearDocumentation() {
  state.form.documentationPath = ''
  state.form.documentationLabel = ''
}

/** What the API is sent, from the form. */
function payloadFrom(form) {
  const aliases = [...form.aliases]
  if (isRenaming.value && state.keepOldAsAlias) {
    aliases.push(state.originalName)
  }
  return {
    term: form.term,
    expansion: form.expansion || null,
    definition: form.definition,
    aliases,
    relatedTerms: form.relatedTerms,
    documentationPath: form.documentationPath || null,
    documentationLabel: form.documentationLabel || null,
    references: form.references
      .filter((ref) => ref.url.trim())
      .map((ref) => ({ url: ref.url.trim(), label: ref.label.trim() })),
    caseSensitive: form.caseSensitive,
    autoLink: form.autoLink,
    category: form.category || null
  }
}

async function save() {
  if (!canSave.value || state.saving) {
    return
  }
  state.saving = true
  const isNew = !state.editingId
  try {
    const payload = payloadFrom(state.form)
    const saved = isNew
      ? await API_CLIENT.post(`sites/${siteStore.id}/glossary`, {
          json: { ...payload, locale: state.locale }
        }).json()
      : await API_CLIENT.put(`sites/${siteStore.id}/glossary/${state.editingId}`, {
          json: { ...payload, expectedUpdatedAt: state.expectedUpdatedAt }
        }).json()
    // -> Leaving the form for the term it produced: nothing unsaved is left to ask about
    state.formSnapshot = JSON.stringify(state.form)
    state.details[saved.id] = saved
    state.mode = 'list'
    state.stale = null
    // -> And the page behind the overlay re-links with the term as it now stands
    glossaryStore.invalidate()
    notify({
      type: 'positive',
      message: isNew ? t('glossary.createSuccess') : t('glossary.saveSuccess')
    })
    await loadTerms()
    focusTerm(saved.id)
  } catch (err) {
    await handleSaveError(err)
  } finally {
    state.saving = false
  }
}

async function handleSaveError(err) {
  const status = err?.response?.status
  const body = err?.data ?? {}
  if (status === 409 && body.reason === 'nameTaken') {
    state.fieldErrors[body.field === 'aliases' ? 'aliases' : 'term'] = t(
      'glossary.form.nameTaken',
      { name: body.name, holder: body.holder?.term ?? '' }
    )
    // -> Somebody else's new term, most likely: the list should know about it too
    await loadTerms()
  } else if (status === 409 && body.reason === 'stale') {
    state.stale = body.current
  } else if (status === 404) {
    notify({ type: 'negative', message: t('glossary.form.notFound') })
    state.formSnapshot = JSON.stringify(state.form)
    clearSelection()
    await loadTerms()
  } else if (status === 400 && /related/i.test(body.message ?? '')) {
    notify({ type: 'negative', message: t('glossary.form.invalidRelated') })
    const known = new Set()
    await loadTerms()
    state.terms.forEach((term) => known.add(term.id))
    state.form.relatedTerms = state.form.relatedTerms.filter((id) => known.has(id))
  } else {
    notify({ type: 'negative', message: apiErrorMessage(err) })
  }
}

/** Throw the draft away and edit the term as it now stands. */
function reloadStale() {
  const current = state.stale
  if (!current) {
    return
  }
  state.details[current.id] = current
  openForm(formFrom(current), {
    editingId: current.id,
    updatedAt: current.updatedAt,
    name: current.term
  })
}

/** Keep the draft and save it over the newer version. */
function overwriteStale() {
  if (!state.stale) {
    return
  }
  state.expectedUpdatedAt = state.stale.updatedAt
  state.stale = null
  save()
}

function deleteTerm(term) {
  confirm({
    title: t('glossary.deleteConfirmTitle'),
    icon: 'img:/_assets/icons/fluent-delete-bin.svg',
    message: t('glossary.deleteConfirm', { term: term.term }),
    okLabel: t('common.actions.delete'),
    color: 'negative',
    cancel: true
  }).onOk(async () => {
    state.loading++
    try {
      await API_CLIENT.delete(`sites/${siteStore.id}/glossary/${term.id}`)
      glossaryStore.invalidate()
      notify({ type: 'positive', message: t('glossary.deleteSuccess') })
      delete state.details[term.id]
      await loadTerms()
    } catch (err) {
      notify({ type: 'negative', message: apiErrorMessage(err) })
    } finally {
      state.loading--
    }
  })
}

/** Switch the list to categories and bring this one's heading into view. */
async function showCategory(category) {
  state.grouping = 'category'
  state.filter = ''
  await nextTick()
  const root = rootEl.value?.$el ?? rootEl.value
  root
    ?.querySelector(`[data-group="${CSS.escape(`c:${category}`)}"]`)
    ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

/**
 * Leave for the documentation page. The overlay is held open by `siteStore.overlay`, not by the route,
 * so it has to be put away or the page would load behind it. Not through `close()`: opened from a link
 * in the article, that steps back in history, and the asynchronous back would land after the push and
 * undo it. The push alone takes the `?glossary=` parameter off, and leaves its entry behind it, so
 * stepping back returns to the term.
 */
function openDocumentation(term) {
  const href = documentationHref(term)
  guardUnsaved(() => {
    siteStore.$patch({ overlay: '' })
    router.push(href)
  })
}

function switchLocale(locale) {
  if (locale === state.locale) {
    return
  }
  guardUnsaved(async () => {
    state.locale = locale
    state.filter = ''
    state.formSnapshot = JSON.stringify(state.form)
    clearSelection()
    await loadTerms()
  })
}

/**
 * Put the overlay away, and the parameter with it. Opened by following a link in the article, the
 * entry before this one is the page without it, and stepping back to it is what leaves the history as
 * it was; opened any other way, the parameter is simply taken off.
 */
function close() {
  guardUnsaved(() => {
    const without = router.resolve({ query: withoutGlossary(route.query), hash: route.hash })
    if (window.history.state?.back === without.fullPath) {
      router.back()
    } else {
      router.replace(without)
    }
    siteStore.$patch({ overlay: '' })
  })
}

/**
 * A link in a definition to another term -- `[REST](?glossary=REST)` -- moves the panel to it rather
 * than loading the page again underneath. Any other link is left to the browser.
 */
function onDefinitionClick(ev) {
  if (
    ev.defaultPrevented ||
    ev.button !== 0 ||
    ev.metaKey ||
    ev.ctrlKey ||
    ev.shiftKey ||
    ev.altKey
  ) {
    return
  }
  const target = glossaryLinkTarget(ev.target.closest?.('a'))
  if (!target) {
    return
  }
  ev.preventDefault()
  showTermByName(target.name)
}

/*
  The URL changing under the overlay -- the reader stepping back or forward -- moves it to what the URL
  now says. What the overlay wrote itself it already shows, which is what `urlName` tells apart.
*/
watch(
  () => glossaryFromRoute(route),
  (wanted) => {
    if (!wanted || !state.ready) {
      return
    }
    const locale = wanted.locale || commonStore.desiredLocale
    const sameLocale = locale === state.locale || !glossaryStore.readableLocales.includes(locale)
    if (sameLocale && nameKey(wanted.name) === nameKey(state.urlName)) {
      return
    }
    guardUnsaved(
      async () => {
        state.formSnapshot = JSON.stringify(state.form)
        if (!sameLocale) {
          state.locale = locale
          state.filter = ''
          await loadTerms()
        }
        if (wanted.name) {
          await showTermByName(wanted.name)
        } else {
          clearSelection()
        }
      },
      // -> Kept the draft: the URL goes back to saying what is on screen
      () => syncUrl(state.urlName || null)
    )
  }
)

// MOUNTED

onMounted(async () => {
  await glossaryStore.ensureAccess()
  // -> Chosen again now the answer is current: the one the state was built from may have predated a
  //    locale being turned on, and would send the overlay to a locale it did list
  state.locale = initialLocale()
  await loadTerms()
  const { termId, name } = siteStore.overlayOpts ?? {}
  if (termId) {
    if (!(await focusTerm(termId))) {
      syncUrl(null)
    }
  } else if (name) {
    await showTermByName(name)
  } else {
    syncUrl(null)
  }
  state.ready = true
})
</script>

<style lang="scss">
/* -> Where the header wraps onto two lines, as `$fileman-hdr-wrap-max` does -- and where the list and the term start taking turns */
$glossary-hdr-wrap-max: 899.98px;

.glossary {
  /*
    The ink, stated: the dialog panel draws no text colour of its own, and an overlay that is not built
    out of cards (which colour themselves) otherwise reads black on the dark panel -- term names, the
    heading, even what is typed into the inputs.
  */
  color: rgba(0, 0, 0, 0.87);

  @at-root .body--dark & {
    color: #fff;
  }

  /*
    THE HEADER, as the File Manager's (`FileManager.vue`, "THE HEADER ON A NARROW SCREEN"): three
    toolbars sharing one row, and below 900px two lines -- the title with the help and Close at its
    end, then the locale and the filter. Close stays on the first line, where it cannot be pushed off
    the side of a phone.
  */
  @media (max-width: $glossary-hdr-wrap-max) {
    > .card-header {
      flex-wrap: wrap;
    }

    &-hdr-title {
      width: auto;
      flex: 1 1 auto;
      white-space: nowrap;
    }

    &-hdr-actions {
      width: auto;
      flex: 0 0 auto;
    }

    &-hdr-search {
      order: 1;
    }
  }

  /* -> Cut to the filter's 7px, as `.fileman-locale` is, and unlayered for the reason given there */
  &-locale {
    border-radius: 7px;
  }

  /*
    The filter: `.fileman-search` in `FileManager.vue`, rule for rule -- the File Manager states its
    field rather than borrowing the site header's, and this does the same rather than reaching into
    another overlay's stylesheet. The reasons for the fill and the corners are written there; keep the
    two in step.
  */
  &-search {
    display: flex;
    flex: 1 1;
    min-width: 0;
    align-items: center;
    gap: 8px;
    height: 40px;
    padding: 0 8px 0 12px;
    border-radius: 7px;
    background-color: $dark-2;
    color: rgba(255, 255, 255, 0.85);
    transition:
      background-color 0.25s var(--ease-standard),
      color 0.25s var(--ease-standard);

    &.is-focused {
      background-color: #fff;
      color: rgba(0, 0, 0, 0.87);
    }

    &-lead {
      flex-shrink: 0;
      font-size: 20px;
      opacity: 0.7;
    }

    &-input {
      flex: 1;
      min-width: 0;
      height: 100%;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      outline: none;

      &::placeholder {
        color: currentColor;
        opacity: 0.55;
      }
    }

    &-clear {
      flex-shrink: 0;
      display: inline-flex;
      padding: 4px;
      border-radius: 9999px;
      border: 0;
      background: none;
      color: inherit;
      opacity: 0.6;
      cursor: pointer;

      &:hover {
        opacity: 1;
      }
    }
  }

  &-sidebar {
    background-color: #f5f7fa;
    border-right: 1px solid rgba(0, 0, 0, 0.08);

    @at-root .body--dark & {
      background-color: $dark-5;
      border-right-color: rgba(255, 255, 255, 0.08);
    }
  }

  /* -> Three classes deep, to outrank the drawer's own scoped `.w-drawer[data-v-…]` width */
  & .glossary-sidebar.glossary-sidebar--full {
    grid-column: 1 / -1;
    width: 100%;

    /*
      -> No slide: the list and the panel share the cell here, and the panel is shown the moment the
         list starts leaving, so the drawer's margin slide dragged the list's controls across the
         term underneath. A swap is what a list → detail flow does anyway. Without a transition Vue
         ends the enter and leave at once.
    */
    &.w-drawer-enter-active,
    &.w-drawer-leave-active {
      transition: none;
    }
  }

  &-sidebar-inner {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  /*
    A shade darker than the list under it, setting the switch apart: the File Manager's tree colour
    (`.fileman-left`) in light mode. Not in dark mode, where that is `$dark-4` -- lighter than the list,
    and the main panel's own colour, so the strip read as a piece of the panel. One step down the ramp
    instead.
  */
  &-sidebar-tools {
    padding: 1rem;
    border-bottom: 1px solid rgba(0, 0, 0, 0.08);
    background-color: $blue-grey-1;

    @at-root .body--dark & {
      border-bottom-color: rgba(255, 255, 255, 0.08);
      background-color: $dark-6;
    }
  }

  /*
    -> The switch spans the column, its two halves sharing it evenly. The width is stated because
       WBtnToggle is otherwise as wide as its segments (`w-fit`), wherever it sits.
  */
  &-grouping {
    display: flex;
    width: 100%;

    > * {
      flex: 1;
      text-align: center;
    }
  }

  /*
    -> An unselected segment has no fill of its own, so on the sidebar's and the panel's grey it read as
       a gap rather than a button. White in light mode; in dark mode a translucent white, which lands a
       step lighter than whichever of the two dark surfaces (`dark-5` sidebar, `dark-3` panel) is
       underneath.
  */
  &-toggle {
    @at-root .body--light & > [aria-checked='false'] {
      background-color: #fff;
    }

    @at-root .body--dark & > [aria-checked='false'] {
      background-color: rgba(255, 255, 255, 0.1);
    }
  }

  &-sidebar-list {
    flex: 1;
    min-height: 0;
  }

  /* -> Sticky, so it needs the sidebar's own colour: transparent, the terms would scroll through it */
  /*
    -> Fainter than a list header's usual 54% / 70%, so the letters and categories stay out of the way
       of the terms. The colour and not `opacity`, which would let the terms show through the sticky
       background as they scroll under it.
  */
  &-group {
    position: sticky;
    top: 0;
    z-index: 1;
    background-color: #f5f7fa;
    color: rgb(0 0 0 / 0.38);
    font-weight: 600;

    @at-root .body--dark & {
      background-color: $dark-5;
      color: rgb(255 255 255 / 0.45);
    }
  }

  &-term-active {
    background-color: rgba(25, 118, 210, 0.12);
    color: $primary;

    @at-root .body--dark & {
      background-color: rgba(255, 255, 255, 0.08);
      color: #fff;
    }
  }

  &-main {
    display: flex;
    flex-direction: column;

    /* -> The File Manager's toolbar colour (`.fileman-toolbar`), so the two overlays read as a pair */
    @at-root .body--light & {
      background-color: $grey-1;
    }
  }

  &-empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 2rem;
    text-align: center;
    opacity: 0.85;
  }

  &-panel {
    width: 100%;
    max-width: 760px;
    margin: 0 auto;
    padding: 2rem 1.5rem 3rem;

    /*
      -> The form takes two columns, so it is allowed nearly twice the reading width a term is. A
         container, so the columns answer to the PANEL's width -- the sidebar beside it takes 320px of
         the window, which a viewport breakpoint would not know.
    */
    &--form {
      max-width: 1280px;
      container-type: inline-size;
    }
  }

  /* -> No `margin` here: preflight already zeroes a heading's, and the form's spacing is on the row around it */
  &-term-name {
    font-size: 1.75rem;
    font-weight: 600;
    line-height: 1.25;
    word-break: break-word;
  }

  &-term-expansion {
    margin-top: 0.25rem;
    font-size: 1.05rem;
    opacity: 0.7;
  }

  /*
    A definition's typography: prose at a reading size, and nothing an article has that a definition
    cannot (`renderers/glossary.js` renders no headings, images or tables). The same choices as a
    comment's body, a step larger.
  */
  &-definition {
    font-size: 15px;
    line-height: 1.65;
    word-break: break-word;

    > *:first-child,
    > div > *:first-child {
      margin-top: 0;
    }

    > *:last-child,
    > div > *:last-child {
      margin-bottom: 0;
    }

    p,
    ul,
    ol,
    blockquote,
    pre {
      margin: 0 0 12px;
    }

    ul,
    ol {
      padding-left: 24px;
      list-style: revert;
    }

    blockquote {
      padding: 2px 0 2px 12px;
      border-left: 3px solid rgba(0, 0, 0, 0.12);
      color: rgba(0, 0, 0, 0.66);

      @at-root .body--dark & {
        border-left-color: rgba(255, 255, 255, 0.18);
        color: rgba(255, 255, 255, 0.7);
      }
    }

    code {
      font-family: var(--font-mono, monospace);
      font-size: 0.9em;
    }

    :not(pre) > code {
      padding: 1px 4px;
      border-radius: 3px;
      background-color: rgba(0, 0, 0, 0.06);

      @at-root .body--dark & {
        background-color: rgba(255, 255, 255, 0.1);
      }
    }

    pre {
      padding: 8px 10px;
      border-radius: 4px;
      overflow-x: auto;
      background-color: rgba(0, 0, 0, 0.06);

      @at-root .body--dark & {
        background-color: rgba(255, 255, 255, 0.08);
      }
    }

    a {
      color: $primary;
    }
  }

  &-preview {
    min-height: 10rem;
    padding: 12px 14px;
    border: 1px solid rgba(0, 0, 0, 0.18);
    border-radius: 4px;

    @at-root .body--dark & {
      border-color: rgba(255, 255, 255, 0.2);
    }
  }

  /* Label, then value, in two columns that fold into one on a phone. */
  /*
    -> The gap above is set here, not with a `mt-*` utility on the element: the utilities live in a
       cascade layer, which this unlayered rule's own `margin` would beat -- which is how the facts
       came to sit right under the definition.
  */
  /*
    -> The label column is as wide as its longest label, capped so that a long translation wraps
       rather than pushing the values over.
    -> Rows align on the baseline: a label is smaller than its value, and a value's line can be taller
       than its text (the 18px link icons), so lining up the tops never put the two on one line.
  */
  &-facts {
    display: grid;
    grid-template-columns: fit-content(10rem) 1fr;
    align-items: baseline;
    gap: 0.75rem 1rem;
    margin: 2rem 0 0;

    dt {
      font-size: 0.8rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      opacity: 0.6;
    }

    dd {
      margin: 0;
      min-width: 0;
    }

    @media (max-width: $breakpoint-xs-max) {
      grid-template-columns: 1fr;
      gap: 0.25rem;

      dd {
        margin-bottom: 0.75rem;
      }
    }
  }

  &-link {
    color: $primary;
    text-decoration: none;

    @at-root .body--dark & {
      color: var(--color-primary-light);
    }

    &:hover {
      text-decoration: underline;
    }
  }

  &-references {
    margin: 0;
    padding: 0;
    list-style: none;

    li + li {
      margin-top: 0.25rem;
    }
  }

  &-meta {
    font-size: 0.8rem;
    opacity: 0.55;
  }

  /*
    One column until the panel can give each of two about 380px, which is what the references row --
    a URL and a label side by side, and a delete button -- needs to stay usable.
  */
  &-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem 2rem;
    align-items: start;

    @container (min-width: 800px) {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }
  }

  /* -> Tight, because most fields bring a hint line of their own that already separates them */
  &-form-col {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-width: 0;
  }

  &-field-error {
    margin-top: 0.25rem;
    font-size: 0.8rem;
    color: $negative;
  }

  &-doc-picker {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 4px 4px 4px 12px;
    border: 1px solid rgba(0, 0, 0, 0.18);
    border-radius: 4px;
    min-width: 0;

    @at-root .body--dark & {
      border-color: rgba(255, 255, 255, 0.2);
    }
  }

  &-reference-row {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    margin-bottom: 0.5rem;

    @media (max-width: $breakpoint-xs-max) {
      flex-wrap: wrap;
    }
  }

  /* -> A card on the panel: white on its light grey, a step below its `dark-3` in dark mode */
  &-flags {
    border: 1px solid rgba(0, 0, 0, 0.12);
    border-radius: 4px;
    background-color: #fff;

    @at-root .body--dark & {
      border-color: rgba(255, 255, 255, 0.14);
      background-color: var(--color-dark-4);
    }
  }
}

/* Flat and polished, as the rest of the app: a light header, a quiet term list, a roomy reading pane, plain buttons */
.glossary {
  @at-root .body--light & {
    background-color: #fff;
  }
  @at-root .body--dark & {
    background-color: #262624;
  }

  // -> HEADER
  > .card-header {
    min-height: 60px;
    border-radius: 0;

    .w-toolbar {
      background: none !important;
      color: inherit !important;
    }
  }

  .glossary-hdr-title {
    font-size: 16px;
    font-weight: 600;
  }

  .glossary-search {
    height: 36px;
    border: 1px solid #dee2e6;
    background-color: #f8f9fa;
    color: #212529;

    @at-root .body--dark & {
      border-color: #4a4a46;
      background-color: #2b2b29;
      color: rgb(255 255 255 / 0.85);
    }

    &.is-focused {
      border-color: #339af0;
      box-shadow: 0 0 0 2px rgb(51 154 240 / 0.25);
      background-color: #fff;
      color: #212529;

      @at-root .body--dark & {
        background-color: #262624;
        color: #fff;
      }
    }
  }

  // -> Every header button: sentence case, no relief
  > .card-header .w-btn,
  > .card-header .w-btn-group,
  > .card-header .w-btn-group * {
    box-shadow: none !important;
    text-shadow: none !important;
  }

  > .card-header .w-btn {
    color: inherit !important;
    text-transform: none;
    font-size: 13px;
    font-weight: 500;
  }

  > .card-header .w-btn-group {
    gap: 8px;
  }

  > .card-header .w-btn-group .w-btn {
    min-height: 34px;
    padding: 0 14px;
    border: 1px solid #dee2e6 !important;
    border-bottom-width: 1px !important;
    border-radius: 6px;
    background: none !important;
    transform: none !important;

    &::before,
    &::after {
      display: none !important;
    }

    @at-root .body--dark & {
      border-color: #4a4a46 !important;
    }

    &:hover {
      background-color: rgb(128 128 128 / 0.12) !important;
    }

    // -> New Term: the one filled button
    &:first-child:not(:last-child) {
      border-color: #1c7ed6 !important;
      background-color: #1c7ed6 !important;
      color: #fff !important;

      &:hover {
        background-color: #1971c2 !important;
      }
    }
  }

  // -> SIDEBAR
  .glossary-sidebar,
  .glossary-sidebar-inner {
    box-shadow: none !important;

    @at-root .body--light & {
      background-color: #f8f9fa !important;
      border-color: #e9ecef !important;
    }
    @at-root .body--dark & {
      background-color: #2b2b29 !important;
      border-color: #3a3a37 !important;
    }
  }

  .glossary-sidebar-tools {
    padding: 12px;
  }

  .glossary-grouping {
    width: 100%;
    border: 1px solid #dee2e6;
    border-radius: 6px;
    box-shadow: none !important;
    overflow: hidden;

    @at-root .body--dark & {
      border-color: #4a4a46;
    }

    .w-btn-toggle__segment {
      flex: 1;
      background: none !important;
      box-shadow: none !important;
      color: inherit !important;
      font-size: 13px;

      &[aria-checked='true'] {
        background-color: #e7f5ff !important;
        color: #1971c2 !important;

        @at-root .body--dark & {
          background-color: rgb(77 171 247 / 0.16) !important;
          color: #74c0fc !important;
        }
      }
    }
  }

  // -> A letter above its terms: small, uppercase, quiet
  .glossary-group {
    padding: 14px 20px 4px;
    background: none !important;
    color: #868e96 !important;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .glossary-sidebar .w-item {
    min-height: 34px;
    margin: 1px 8px;
    border-radius: 6px;
    font-size: 14px;
    transition: background-color 0.15s var(--ease-standard);

    &:hover {
      background-color: rgb(128 128 128 / 0.12);
    }

    &.glossary-term-active {
      background-color: #e7f5ff !important;
      color: #1971c2 !important;
      font-weight: 500;

      @at-root .body--dark & {
        background-color: rgb(77 171 247 / 0.16) !important;
        color: #74c0fc !important;
      }
    }
  }

  // -> READING PANE
  .w-page-container {
    @at-root .body--light & {
      background-color: #fff !important;
    }
    @at-root .body--dark & {
      background-color: #262624 !important;
    }
  }

  .glossary-panel {
    max-width: 720px;
    margin: 0 auto;
    padding-top: 36px;
  }

  .glossary-term-name {
    font-size: 30px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }

  .glossary-term-expansion {
    margin-top: 2px;
    color: #868e96;
    font-size: 15px;
  }

  .glossary-definition {
    font-size: 15.5px;
    line-height: 1.65;
  }

  .glossary-facts {
    margin-top: 28px;
    padding-top: 20px;
    border-top: 1px solid #e9ecef;

    @at-root .body--dark & {
      border-top-color: #3a3a37;
    }
  }

  .glossary-meta {
    color: #868e96;
    font-size: 12.5px;
  }

  .glossary-icon-btn {
    min-height: 34px !important;
    min-width: 34px !important;
    border: 1px solid #dee2e6;
    border-radius: 6px;
    background: none !important;
    box-shadow: none !important;
    color: #495057 !important;

    @at-root .body--dark & {
      border-color: #4a4a46;
      color: rgb(255 255 255 / 0.85) !important;
    }

    &:hover {
      background-color: rgb(128 128 128 / 0.12) !important;
    }

    &.is-danger {
      color: #e03131 !important;

      @at-root .body--dark & {
        color: #ff8787 !important;
      }
    }
  }

  // -> Tags and chips: grey tiles, the linked ones with a blue wash
  .glossary-chip,
  .glossary-facts .w-chip {
    border-radius: 6px;
    background-color: #f1f3f5 !important;
    color: #495057 !important;

    @at-root .body--dark & {
      background-color: rgb(255 255 255 / 0.1) !important;
      color: rgb(255 255 255 / 0.85) !important;
    }

    &.is-link {
      background-color: #e7f5ff !important;
      color: #1971c2 !important;

      @at-root .body--dark & {
        background-color: rgb(77 171 247 / 0.16) !important;
        color: #74c0fc !important;
      }
    }
  }

  // -> Empty state: an icon, a line, one clear button
  .glossary-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }

  .glossary-empty-cta {
    margin-top: 16px;
    min-height: 34px;
    padding: 0 16px;
    border: 1px solid #1c7ed6;
    border-radius: 6px;
    background-color: #1c7ed6 !important;
    box-shadow: none !important;
    color: #fff !important;
    font-size: 13px;
    font-weight: 500;

    &:hover {
      background-color: #1971c2 !important;
    }
  }
}

.glossary {
  .glossary-latest {
    width: 100%;
    max-width: 720px;
    margin: 0 auto;
    padding-top: 36px;
  }

  .glossary-latest-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 16px;
  }

  .glossary-latest-title {
    margin: 0;
    font-size: 22px;
    font-weight: 700;
  }

  .glossary-latest-head .glossary-empty-cta {
    margin-top: 0;
  }

  .glossary-latest-list {
    margin: 0;
    padding: 0;
    list-style: none;
    border: 1px solid #e9ecef;
    border-radius: 8px;
    overflow: hidden;

    @at-root .body--dark & {
      border-color: #3a3a37;
    }

    li + li {
      border-top: 1px solid #f1f3f5;

      @at-root .body--dark & {
        border-top-color: #323230;
      }
    }
  }

  .glossary-latest-row {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 12px 16px;
    background: none;
    color: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color 0.15s var(--ease-standard);

    &:hover {
      background-color: rgb(128 128 128 / 0.08);
    }
  }

  .glossary-latest-name {
    flex: none;
    font-size: 14.5px;
    font-weight: 600;
  }

  .glossary-latest-expansion {
    flex: 1;
    min-width: 0;
    color: #868e96;
    font-size: 13.5px;
  }

  .glossary-latest-category {
    flex: none;
    margin-left: auto;
    padding: 1px 8px;
    border-radius: 6px;
    background-color: #f1f3f5;
    color: #495057;
    font-size: 12px;

    @at-root .body--dark & {
      background-color: rgb(255 255 255 / 0.1);
      color: rgb(255 255 255 / 0.85);
    }
  }

  .glossary-latest-date {
    flex: none;
    color: #868e96;
    font-size: 12px;
  }

  .glossary-latest-pager {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 12px;
    margin-top: 12px;
  }

  .glossary-latest-pages {
    color: #868e96;
    font-size: 13px;
  }
}

// -> Docmost's type scale: the system font stack at 12 / 14 / 16 / 20, weights 500 and 600, no tracking
.glossary {
  .glossary-hdr-title {
    font-size: 16px;
    font-weight: 600;
  }

  > .card-header .w-btn,
  .glossary-empty-cta,
  .glossary-latest-head .w-btn {
    font-size: 14px;
    font-weight: 500;
  }

  .glossary-search input {
    font-size: 14px;
  }

  .glossary-group {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
  }

  .glossary-sidebar .w-item {
    font-size: 14px;
    font-weight: 500;
  }

  .glossary-grouping .w-btn-toggle__segment {
    font-size: 14px;
    font-weight: 500;
  }

  .glossary-term-name {
    font-size: 28px;
    font-weight: 600;
    line-height: 1.3;
    letter-spacing: 0;
  }

  .glossary-term-expansion {
    font-size: 16px;
  }

  .glossary-definition {
    font-size: 16px;
    line-height: 1.6;
  }

  .glossary-facts dt {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
  }

  .glossary-facts,
  .glossary-chip,
  .glossary-link {
    font-size: 14px;
  }

  .glossary-meta {
    font-size: 12px;
    opacity: 1;
  }

  .glossary-latest-title {
    font-size: 20px;
    font-weight: 600;
  }

  .glossary-latest-name {
    font-size: 14px;
    font-weight: 600;
  }

  .glossary-latest-expansion {
    font-size: 14px;
  }

  .glossary-latest-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .glossary-latest-line {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }

  .glossary-latest-description {
    display: -webkit-box;
    overflow: hidden;
    color: #868e96;
    font-size: 13px;
    line-height: 1.45;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .glossary-latest-category,
  .glossary-latest-date,
  .glossary-latest-pages {
    font-size: 12px;
  }

  // -> Editing in place: the form sits where the term was read, one column, the name as the title
  .glossary-panel--form.is-inline {
    max-width: 720px;
    margin: 0 auto;
    padding-top: 36px;

    .glossary-form {
      grid-template-columns: minmax(0, 1fr);
    }

    .glossary-form-col:first-child > div:first-child .w-field__native,
    .glossary-form-col:first-child > div:first-child input {
      font-size: 28px;
      font-weight: 600;
    }
  }
}

// -> Inline editing: every control reads as the text it edits, and shows its box only on hover or focus
.glossary .glossary-panel--form.is-inline {
  .w-field,
  .glossary-doc-picker {
    border-color: transparent !important;
    border-radius: 6px;
    background: none !important;
    box-shadow: none !important;
    transition:
      border-color 0.15s var(--ease-standard),
      box-shadow 0.15s var(--ease-standard);

    &:hover {
      border-color: #dee2e6 !important;

      @at-root .body--dark & {
        border-color: #4a4a46 !important;
      }
    }

    &:focus-within {
      border-color: #339af0 !important;
      box-shadow: 0 0 0 2px rgb(51 154 240 / 0.25) !important;
    }
  }

  // -> Section captions as the read view draws them: small, bold, grey
  .text-subtitle2 {
    color: #868e96;
    font-size: 12px;
    font-weight: 600;
  }

  .glossary-form-col:first-child > div:nth-child(2) input {
    font-size: 16px;
    color: #868e96;
  }

  // -> The details start under a hairline, as the read view's do
  .glossary-form-col:first-child > div:nth-child(4) {
    margin-top: 12px;
    padding-top: 20px;
    border-top: 1px solid #e9ecef;

    @at-root .body--dark & {
      border-top-color: #3a3a37;
    }
  }

  .glossary-flags {
    border: 0 !important;
    background: none !important;
  }
}

// -> Moving between reading and editing a term is one surface changing, not a page being replaced:
//    the lead fields trade their labels for placeholders so nothing jumps, and every view fades in
.glossary {
  .glossary-panel,
  .glossary-latest {
    animation: glossary-fade-in 0.18s var(--ease-standard);
  }

  .glossary-panel--form.is-inline {
    // -> Name, expansion and definition sit exactly where the read view draws them
    .glossary-form-col:first-child > div:nth-child(1) .w-field-label,
    .glossary-form-col:first-child > div:nth-child(2) .w-field-label,
    .glossary-form-col:first-child > div:nth-child(2) .w-field-help,
    .glossary-form-col:first-child > div:nth-child(3) > div:first-child > .text-subtitle2 {
      display: none;
    }

    .glossary-form-col:first-child > div:nth-child(1) input {
      padding: 0;
      font-size: 28px;
      font-weight: 600;
      line-height: 1.3;
    }

    .glossary-form-col:first-child > div:nth-child(2) input {
      padding: 0;
      font-size: 16px;
    }

    .glossary-form-col:first-child > div:nth-child(1) .w-field,
    .glossary-form-col:first-child > div:nth-child(2) .w-field {
      padding: 0;
    }
  }
}

@keyframes glossary-fade-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .glossary .glossary-panel,
  .glossary .glossary-latest {
    animation: none;
  }
}

// -> The edit actions take the place of the pencil and bin, so the title does not move
.glossary .glossary-panel--form.is-inline {
  position: relative;

  > div:first-child {
    position: absolute;
    top: 36px;
    right: 0;
    margin: 0;
    z-index: 2;
  }

  .glossary-form-col:first-child > div:nth-child(1) .w-field-well,
  .glossary-form-col:first-child > div:nth-child(2) .w-field-well {
    padding-left: 0;
    padding-right: 0;
  }
}

// -> The latest terms beside the term: a column on the left, the term filling the rest
.glossary {
  .glossary-main > .q-page,
  .glossary-main {
    display: flex;
    flex-direction: row;
    align-items: stretch;
  }

  .glossary-detail {
    flex: 1;
    min-width: 0;
  }

  .glossary-latest.is-column {
    flex: none;
    width: 340px;
    max-width: none;
    margin: 0;
    padding: 24px 12px 0 20px;
    border-right: 1px solid #e9ecef;
    overflow-y: auto;

    @at-root .body--dark & {
      border-right-color: #3a3a37;
    }

    .glossary-latest-head {
      margin-bottom: 12px;
    }

    .glossary-latest-title {
      font-size: 14px;
    }

    .glossary-empty-cta {
      display: none;
    }

    .glossary-latest-list {
      border: 0;
      border-radius: 0;
      overflow: visible;
    }

    .glossary-latest-row {
      border-radius: 6px;
      padding: 8px 10px;
    }

    .glossary-latest-category,
    .glossary-latest-date {
      display: none;
    }

    li + li {
      border-top: 0;
    }

    li.is-active .glossary-latest-row {
      background-color: #e7f5ff;
      color: #1971c2;

      @at-root .body--dark & {
        background-color: rgb(77 171 247 / 0.16);
        color: #74c0fc;
      }
    }
  }

  .glossary-latest:not(.is-column) {
    margin: 0 auto;
  }
}

// -> THE LIST: one card per term, every detail on it, Docmost's flat look
.glossary {
  .glossary-main {
    display: block;
    overflow-y: auto;
  }

  .glossary-list-view {
    max-width: 820px;
    margin: 0 auto;
    padding: 24px 24px 48px;
  }

  .glossary-list-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 16px;
  }

  .glossary-list-bar .glossary-grouping {
    width: auto;
    min-width: 260px;
  }

  .glossary-count {
    color: #868e96;
    font-size: 12px;
    font-weight: 600;
  }

  .glossary-note {
    padding: 24px 0;
    color: #868e96;
    font-size: 14px;
  }

  .glossary-cards {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .glossary-card-heading {
    margin-top: 12px;
    color: #868e96;
    font-size: 12px;
    font-weight: 600;
  }

  .glossary-card {
    padding: 16px 20px;
    border: 1px solid #e9ecef;
    border-radius: 8px;
    background-color: #fff;
    transition:
      border-color 0.15s var(--ease-standard),
      box-shadow 0.15s var(--ease-standard);

    @at-root .body--dark & {
      border-color: #3a3a37;
      background-color: #2b2b29;
    }

    &:hover {
      border-color: #dee2e6;

      @at-root .body--dark & {
        border-color: #4a4a46;
      }
    }

    &.is-focus {
      border-color: #339af0;
      box-shadow: 0 0 0 2px rgb(51 154 240 / 0.25);
    }
  }

  .glossary-card-head {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }

  .glossary-card-name {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    line-height: 1.3;
  }

  .glossary-card-expansion {
    color: #868e96;
    font-size: 14px;
  }

  .glossary-card-none {
    margin-top: 8px;
    color: #868e96;
    font-size: 14px;
  }

  .glossary-card .glossary-definition {
    margin-top: 8px;
    font-size: 14px;
    line-height: 1.6;
  }

  .glossary-card .glossary-facts {
    margin-top: 12px;
    padding-top: 12px;
  }

  .glossary-card .glossary-meta {
    margin-top: 12px;
  }

  .glossary-pager {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 12px;
    margin-top: 16px;
  }

  .glossary-pages {
    color: #868e96;
    font-size: 13px;
  }
}

// -> THE DIALOG: the form over the list, flat like every dialog
.glossary-dialog .w-dialog-panel {
  width: 100%;
  max-height: calc(100vh - 48px);
  border: 1px solid #dee2e6;
  border-radius: 10px;
  background-color: #fff;
  color: #212529;

  @at-root .body--dark & {
    border-color: #4a4a46;
    background-color: #262624;
    color: rgb(255 255 255 / 0.9);
  }

  .glossary-panel--form {
    padding: 24px;
  }

  .glossary-term-name {
    font-size: 20px;
    font-weight: 600;
  }

  .glossary-form {
    grid-template-columns: minmax(0, 1fr);
  }
}

// -> Fields in the dialog: the label above, the box around the control alone, the hint beneath
.glossary-dialog .w-dialog-panel {
  .w-field {
    padding: 0 !important;
    border: 0 !important;
    background: none !important;
    box-shadow: none !important;
  }

  .w-field-label {
    display: block;
    margin-bottom: 4px;
    color: #495057;
    font-size: 13px;
    font-weight: 500;

    @at-root .body--dark & {
      color: rgb(255 255 255 / 0.75);
    }
  }

  .w-field-well {
    min-height: 36px;
    padding: 0 12px;
    border: 1px solid #dee2e6;
    border-radius: 6px;
    background-color: #fff;

    @at-root .body--dark & {
      border-color: #4a4a46;
      background-color: #2b2b29;
    }

    &:focus-within {
      border-color: #339af0;
      box-shadow: 0 0 0 2px rgb(51 154 240 / 0.25);
    }
  }

  .w-field-help {
    margin-top: 4px;
    color: #868e96;
    font-size: 12px;
  }
}

// -> Only the control's own box takes the focus ring, never the whole field with its label and hint
.glossary-dialog .w-dialog-panel .w-field,
.glossary-dialog .w-dialog-panel .w-field:focus-within,
.glossary-dialog .w-dialog-panel .w-field.w-field--focused {
  border-color: transparent !important;
  box-shadow: none !important;
  outline: none !important;
}

// -> The rest of the dialog, flat: captions as the field labels, a hairline page picker, quiet switches
.glossary-dialog .w-dialog-panel {
  // -> The title row stays put, a hairline under it
  .glossary-panel--form > div:first-child {
    position: sticky;
    top: 0;
    z-index: 3;
    margin: -24px -24px 16px;
    padding: 16px 24px;
    border-bottom: 1px solid #e9ecef;
    background-color: #fff;

    @at-root .body--dark & {
      border-bottom-color: #3a3a37;
      background-color: #262624;
    }
  }

  .text-subtitle2 {
    color: #495057;
    font-size: 13px;
    font-weight: 500;

    @at-root .body--dark & {
      color: rgb(255 255 255 / 0.75);
    }
  }

  .text-caption {
    color: #868e96 !important;
    font-size: 12px;
  }

  .glossary-doc-picker {
    min-height: 36px;
    padding: 0 8px 0 12px;
    border: 1px solid #dee2e6 !important;
    border-radius: 6px;
    background-color: #fff !important;

    @at-root .body--dark & {
      border-color: #4a4a46 !important;
      background-color: #2b2b29 !important;
    }

    .font-robotomono {
      font-family: inherit;
      font-size: 14px;
    }
  }

  .glossary-reference-row {
    gap: 8px;
  }

  .glossary-toggle {
    border-radius: 6px;
    overflow: hidden;

    .w-btn,
    .w-btn-toggle__segment {
      min-height: 28px;
      padding: 0 12px !important;
      font-size: 13px;
    }
  }

  .glossary-flags {
    border: 0 !important;
    border-top: 1px solid #e9ecef !important;
    border-radius: 0;
    margin-top: 8px;

    @at-root .body--dark & {
      border-top-color: #3a3a37 !important;
    }

    .w-item {
      padding: 12px 0;
    }

    .w-item + .w-item {
      border-top: 1px solid #f1f3f5;

      @at-root .body--dark & {
        border-top-color: #323230;
      }
    }

    .w-item-label {
      font-size: 14px;
      font-weight: 500;
    }

    .w-item-label--caption {
      font-size: 12px;
      font-weight: 400;
    }
  }
}
</style>
