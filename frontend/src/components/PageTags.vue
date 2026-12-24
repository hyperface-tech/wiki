<template>
  <div>
    <!--
      The gap was on the outer element, which is a plain block and has nothing to space: the chips ran
      into each other. Its own wrapping flex row, so the field below still starts on a line of its own.
    -->
    <div class="flex flex-wrap items-center gap-1" v-if="pageStore.tags?.length > 0">
      <w-chip
        class="page-tag-chip"
        dense
        :clickable="!props.edit"
        :removable="props.edit"
        @click="browseTag(tag)"
        @remove="removeTag(tag)"
        v-for="tag of pageStore.tags"
        :key="`tag-` + tag">
        <w-icon class="me-1 opacity-60" name="la:hashtag" size="12px" />
        <span class="text-caption">{{ tag }}</span>
      </w-chip>
    </div>
    <!--
      Entry only: no `use-chips`, because the selection is already shown as the chips above and having
      it in the field as well said the same thing twice. `create` is what lets a tag that does not
      exist yet be typed in; the suggestions are filtered by WSelect itself, from what is typed.
    -->
    <w-select
      class="mt-4"
      v-if="props.edit"
      v-model="pageStore.tags"
      :options="sortedTags"
      dense
      options-dense
      menu-class="page-tag-menu"
      :menu-up="props.menuUp"
      use-input
      create
      multiple
      hide-dropdown-icon
      @create="createTag"
      :placeholder="t(`editor.props.tagsPlaceholder`)"
      :aria-label="t(`editor.props.tags`)"
      :loading="state.loading" />
  </div>
</template>

<script setup>
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { notify } from '@/composables/notify'

import { useEditorStore } from '@/stores/editor'
import { isSavedFieldMutation, usePageStore } from '@/stores/page'
import { useSiteStore } from '@/stores/site'
import { apiErrorMessage } from '@/helpers/apiError'
import { tagBrowserRoute } from '@/helpers/tagBrowser'
import { parseTypedTags } from '@/helpers/tags'

// PROPS

const props = defineProps({
  edit: {
    type: Boolean,
    default: false
  },
  /** Opens the suggestions above the field, for the one at the foot of the editor. */
  menuUp: {
    type: Boolean,
    default: false
  }
})

// ROUTER

const router = useRouter()

// STORES

const editorStore = useEditorStore()
const pageStore = usePageStore()
const siteStore = useSiteStore()

// I18N

const { t } = useI18n()

// DATA

const state = reactive({
  /** Every tag on the site, as suggestions. WSelect narrows these against what is typed. */
  tags: [],
  loading: false
})

// COMPUTED

/**
 * The suggestions in the order they are offered: alphabetical.
 *
 * `GET /sites/:siteId/tags` answers most-used first, and deliberately -- that ordering is what makes
 * a `limit` mean the tags a wiki is actually about. It is the wrong order to pick from, though: with
 * a few hundred tags in the list, WSelect narrows it as you type but never reorders it, so scanning
 * the remaining suggestions meant reading them in an order nothing on screen explains. Sorted here
 * rather than in the store, because usage order is the answer another caller may want.
 *
 * `localeCompare`, not a plain `sort()`, which would order by code unit and scatter every
 * non-ASCII tag -- tags are page-authored words, in whatever language the wiki is written in.
 */
const sortedTags = computed(() => [...state.tags].sort((a, b) => a.localeCompare(b)))

// WATCHERS

// -> Not for the edit lock, applied by its own request: see `isSavedFieldMutation`
pageStore.$subscribe((mutation) => {
  if (props.edit && isSavedFieldMutation(mutation)) {
    editorStore.$patch({
      lastChangeTimestamp: Temporal.Now.instant()
    })
  }
})

watch(
  () => props.edit,
  async (newValue) => {
    if (!newValue) {
      return
    }
    state.loading = true
    try {
      await siteStore.fetchTags()
      state.tags = siteStore.tags.map((t) => t.tag)
    } catch (err) {
      // -> Suggestions are a convenience: without them the field still adds tags, so this is a warning
      //    rather than a failure, and the spinner must not be left running either way
      notify({
        type: 'warning',
        message: t('editor.props.tagsFailed'),
        caption: apiErrorMessage(err)
      })
    } finally {
      state.loading = false
    }
  },
  { immediate: true }
)

// METHODS

/**
 * Add whatever was typed, as one tag or as several.
 *
 * A comma or a semicolon separates tags, so a list can be pasted in one go. Each new one joins the
 * suggestions too, so re-typing it offers a match rather than looking unknown. One the server would
 * refuse is not added, and the author is told which and why.
 */
function createTag(val) {
  const { valid: tags, invalid } = parseTypedTags(val)
  if (invalid.length > 0) {
    notify({
      type: 'negative',
      message: t('editor.props.tagInvalid', { tags: invalid.join(', ') })
    })
  }
  if (tags.length === 0) {
    return
  }

  const nextSelection = pageStore.tags.slice()
  for (const tag of tags) {
    if (!state.tags.includes(tag)) {
      state.tags.push(tag)
    }
    if (!nextSelection.includes(tag)) {
      nextSelection.push(tag)
    }
  }
  pageStore.tags = nextSelection
}

/**
 * Search the site for everything carrying this tag.
 *
 * As a `#tag` token in the query rather than as a parameter of its own, because that is how the search
 * page states a tag filter: it reads them back out of `q` to fill its own tag selector, so arriving
 * this way leaves the reader on a search they can widen or narrow from there.
 *
 * Only reachable in view mode -- WChip emits `click` only while `clickable`, which the editing chips
 * are not, their control being the remove button instead.
 */
/**
 * Open the tag browser on this tag.
 *
 * It used to push `/_search?q=#tag`, which answered the question by running a search for nothing but
 * a filter -- the results screen then showed an empty query box above a list it could not explain,
 * and offered no way to narrow the set except by typing more tags into that box. The browser is the
 * screen for this: the tag arrives ticked, every other tag on the wiki is beside it to add or swap,
 * and the address says what is being looked at.
 */
function browseTag(tag) {
  router.push(tagBrowserRoute([tag]))
}

function removeTag(tag) {
  pageStore.tags = pageStore.tags.filter((t) => t !== tag)
}
</script>

<style lang="scss">
/* -> A soft pill rather than a filled block: tags are metadata, not the loudest thing in the column */
.page-tag-chip.w-chip {
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 999px;
  background-color: #fff;
  color: #334155;

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.12);
    background-color: rgba(255, 255, 255, 0.05);
    color: rgba(255, 255, 255, 0.8);
  }
}

/*
  The list of suggestions, as a plain raised panel: a hairline, a soft shadow, rows that tint under the
  pointer, and the tag's own # in front of each -- rather than the control's relief and lit selection.
*/
.w-select-menu.page-tag-menu {
  padding: 4px;
  border: 1px solid #dee2e6;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 6px 20px rgb(0 0 0 / 0.12);

  @at-root .body--dark & {
    border-color: #4a4a46;
    background: #323230;
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.5);
  }

  .w-select-list {
    gap: 1px;
    max-height: 240px;
  }

  .w-select-option {
    min-height: 30px;
    padding: 2px 10px;
    border-radius: 5px;
    box-shadow: none;
    font-size: 13px;
    font-weight: 400;

    &::before {
      content: '#';
      margin-right: 8px;
      color: #adb5bd;
    }

    > span {
      flex: 1;
    }
  }

  .w-select-option--active,
  .w-select-option--active[aria-selected='true'] {
    background: #f1f3f5;
    box-shadow: none;

    @at-root .body--dark & {
      background: rgb(255 255 255 / 0.1);
    }
  }

  .w-select-option--keyboard {
    outline: 0;
  }

  .w-select-option[aria-selected='true'] {
    background: #e7f5ff;
    box-shadow: none;
    color: #1971c2;
    font-weight: 500;

    @at-root .body--dark & {
      background: rgb(77 171 247 / 0.16);
      color: #74c0fc;
    }
  }
}
</style>
