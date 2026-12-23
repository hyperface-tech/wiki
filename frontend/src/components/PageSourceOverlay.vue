<template>
  <w-layout class="page-source" view="hHh lpR fFf" container>
    <w-header class="page-source-header">
      <w-icon name="tabler:code" size="20px" />
      <span class="page-source-heading">{{ t('pageSource.title') }}</span>
      <span class="page-source-page">{{ pageStore.title }}</span>
      <w-space />
      <transition name="syncing">
        <w-spinner v-show="state.loading > 0" class="mr-3" color="primary" size="18px" />
      </transition>
      <w-btn
        class="page-edit-btn is-ghost mr-2"
        flat
        no-caps
        icon="tabler:copy"
        :label="t(`common.actions.copy`)"
        :disable="!state.content"
        @click="copy" />
      <w-btn
        class="page-edit-btn is-ghost mr-2"
        flat
        no-caps
        icon="tabler:download"
        :label="t(`common.actions.download`)"
        :disable="!state.content"
        @click="download" />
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
    <w-page-container>
      <w-page class="page-source-main">
        <div v-if="state.notice" class="page-source-empty">{{ state.notice }}</div>
        <template v-else-if="state.content">
          <div class="page-source-bar">
            {{ t('pageSource.stats', { lines: lines.length, size: sizeLabel }) }}
            <span v-if="state.contentType" class="page-source-type">{{ state.contentType }}</span>
          </div>
          <w-scroll-area
            :thumb-style="thumb"
            :bar-style="bar"
            :horizontal-thumb-style="{ height: `5px` }"
            class="page-source-scroll">
            <table class="page-source-code">
              <tbody>
                <tr v-for="(line, i) of lines" :key="i">
                  <td class="page-source-no">{{ i + 1 }}</td>
                  <td class="page-source-text">{{ line }}</td>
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
import { useI18n } from 'vue-i18n'
import { computed, onBeforeUnmount, onMounted, reactive } from 'vue'

import { loading } from '@/composables/loading'
import { notify } from '@/composables/notify'

import { usePageStore } from '@/stores/page'
import { useSiteStore } from '@/stores/site'

import { copyToClipboard } from '@/helpers/clipboard'
import { fileSave } from 'browser-fs-access'
import { apiErrorMessage } from '@/helpers/apiError'

// STORES

const pageStore = usePageStore()
const siteStore = useSiteStore()

// I18N

const { t } = useI18n()

// DATA

const state = reactive({
  loading: 0,
  content: '',
  contentType: '',
  notice: ''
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

// COMPUTED

const lines = computed(() => state.content.replace(/\n$/, '').split('\n'))

const sizeLabel = computed(() => {
  const bytes = new Blob([state.content]).size
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`
})

const contentTypes = {
  markdown: {
    ext: 'md',
    mime: 'text/markdown'
  },
  html: {
    ext: 'html',
    mime: 'text/html'
  }
}

// METHODS

function download() {
  const fileType = contentTypes[state.contentType] ?? { ext: 'txt', mime: 'text/plain' }
  // -> No `;charset=` on the type: the save picker uses it as an `accept` key and rejects a type
  //    with parameters. A Blob built from a JS string is UTF-8 regardless.
  fileSave(new Blob([state.content], { type: fileType.mime }), {
    fileName: `page.${fileType.ext}`,
    extensions: [`.${fileType.ext}`]
  })
}

async function copy() {
  try {
    await copyToClipboard(state.content)
    notify({ type: 'positive', message: t('pageSource.copied') })
  } catch (err) {
    notify({ type: 'negative', message: err.message })
  }
}

function close() {
  siteStore.$patch({ overlay: '' })
}

async function load() {
  state.loading++
  loading.show()
  try {
    // -> The source is not part of an ordinary page load, so it has to be asked for
    const pageData = await API_CLIENT.get(`sites/${siteStore.id}/pages/${pageStore.id}`, {
      searchParams: { withContent: true }
    }).json()
    if (!pageData?.id) {
      throw new Error(t('pageSource.notFound'))
    }
    // -> The source is withheld from a reader whose rules do not grant `read:source` here, the field
    //    being left out entirely rather than blanked — an empty string is a page with no content
    if (pageData.content === undefined) {
      state.notice = t('pageSource.unavailable')
      return
    }
    state.content = pageData.content
    // -> Falls back to the editor, which is what identifies the format for anything written before
    //    contentType was stored
    state.contentType = pageData.contentType || pageData.editor || ''
  } catch (err) {
    const message = err.response?.status === 404 ? t('pageSource.notFound') : apiErrorMessage(err)
    state.notice = message
    notify({
      type: 'negative',
      message
    })
  } finally {
    loading.hide()
    state.loading--
  }
}

onMounted(() => {
  load()
})

onBeforeUnmount(() => {
  siteStore.overlayOpts = {}
})
</script>

<style lang="scss">
/* The source as a GitHub file view, on the same sheet as the page history. */
.page-source {
  background-color: #fff;
  color: #212529;

  &-header {
    display: flex;
    align-items: center;
    gap: 0.6rem;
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

  &-main {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background-color: #fff;
  }

  &-bar {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem 1.25rem;
    border-bottom: 1px solid #dee2e6;
    background-color: #f8f9fa;
    font-size: 0.8rem;
    color: #495057;
  }

  &-type {
    padding: 0 8px;
    border-radius: 9px;
    background-color: #e7f5ff;
    color: #1971c2;
    font-size: 0.72rem;
    font-weight: 600;
    text-transform: uppercase;
  }

  &-scroll {
    flex: 1 1 auto;
    min-height: 0;
    width: 100%;
    height: calc(100vh - 140px);
  }

  &-code {
    width: 100%;
    border-collapse: collapse;
    font:
      12.5px/20px ui-monospace,
      SFMono-Regular,
      Menlo,
      monospace;
  }

  &-no {
    width: 56px;
    padding: 0 12px;
    text-align: right;
    vertical-align: top;
    color: #868e96;
    user-select: none;
  }

  &-text {
    padding: 0 12px;
    white-space: pre-wrap;
    word-break: break-word;
  }

  &-empty {
    padding: 1rem 1.25rem;
    color: #868e96;
    font-size: 0.85rem;
  }
}

body.body--dark .page-source {
  background-color: #262624;
  color: #e0ded9;

  &-header,
  &-main {
    background-color: #262624;
    border-color: #4a4a46;
  }

  &-bar {
    background-color: #2b2b29;
    border-color: #4a4a46;
    color: #adb5bd;
  }

  &-type {
    background-color: #34414f;
    color: #8ec5ff;
  }

  &-no {
    color: #8b8b85;
  }
}
</style>
