<template>
  <div class="sidebar-pages">
    <!-- -> Docmost's quick links over the tree -->
    <nav class="sidebar-pages-links" :aria-label="t('common.sidebar.quickLinks')">
      <router-link class="sidebar-pages-link" :to="homeHref">
        <w-icon name="tabler:home" size="16px" />
        <span>{{ t('common.sidebar.home') }}</span>
      </router-link>
      <button
        v-if="glossaryStore.isAvailable"
        type="button"
        class="sidebar-pages-link"
        @click="siteStore.openGlossary()">
        <w-icon name="tabler:book-2" size="16px" />
        <span>{{ t('common.sidebar.glossary') }}</span>
      </button>
      <button type="button" class="sidebar-pages-link" @click="openSearch">
        <w-icon name="tabler:search" size="16px" />
        <span>{{ t('common.sidebar.search') }}</span>
      </button>
      <button v-if="canCreate" type="button" class="sidebar-pages-link">
        <w-icon name="tabler:plus" size="16px" />
        <span>{{ t('common.sidebar.newPage') }}</span>
        <page-new-menu plain hide-asset-btn show-new-folder @new-folder="newFolder(null)" />
      </button>
    </nav>
    <!-- -> The site's own menu, where it has one: what an administrator put there still comes first -->
    <template v-if="siteStore.nav.items.length > 0">
      <div class="sidebar-pages-head">{{ t('common.sidebar.menu') }}</div>
      <nav-sidebar class="sidebar-pages-menu" />
    </template>
    <div class="sidebar-pages-head">
      <span>{{ t('common.sidebar.pages') }}</span>
      <button
        v-if="canCreate"
        type="button"
        class="sidebar-pages-icon"
        :aria-label="t('common.sidebar.newPage')">
        <w-icon name="tabler:plus" size="14px" />
        <w-tooltip>{{ t('common.sidebar.newPage') }}</w-tooltip>
        <page-new-menu plain hide-asset-btn show-new-folder @new-folder="newFolder(null)" />
      </button>
    </div>
    <w-scroll-area class="sidebar-pages-scroll">
      <ul
        class="sidebar-pages-tree"
        role="tree"
        :aria-label="t('common.sidebar.pages')"
        @dragend="endDrag">
        <sidebar-pages-node
          v-for="item of state.levels['']"
          :key="item.path"
          :item="item"
          :depth="0"
          :levels="state.levels"
          :open="state.open"
          :current="currentPath"
          :can-create="canCreate"
          @toggle="toggle" />
      </ul>
      <div v-if="state.loaded && (state.levels[''] ?? []).length < 1" class="sidebar-pages-empty">
        {{ t('common.sidebar.noPages') }}
      </div>
    </w-scroll-area>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, provide, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { dialog } from '@/composables/dialog'
import { notify } from '@/composables/notify'
import { copyToClipboard } from '@/helpers/clipboard'

import { useCommonStore } from '@/stores/common'
import { useGlossaryStore } from '@/stores/glossary'
import { usePageStore } from '@/stores/page'
import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'

import NavSidebar from '@/components/NavSidebar.vue'
import PageNewMenu from '@/components/PageNewMenu.vue'
import SidebarPagesNode from '@/components/SidebarPagesNode.vue'

/**
 * The sidebar as Docmost draws it: Home, Search and New page, then the site's pages as a tree.
 *
 * One folder level at a time from `tree/browse`, the same listing the Browse menu reads, so the tree
 * holds only what this reader may see. A level is fetched the first time it is opened and kept; the
 * folders along the path of the page being read open by themselves.
 *
 * Each row's ⋯ menu renames, moves and deletes, through the same dialogs the page's own menu uses.
 * Dragging a row places it among its siblings (`tree/order`, saved for everybody), or moves a page
 * that has nothing under it into another folder.
 */
const { t } = useI18n()
const router = useRouter()

const commonStore = useCommonStore()
const pageStore = usePageStore()
const siteStore = useSiteStore()
const glossaryStore = useGlossaryStore()
const userStore = useUserStore()

const state = reactive({
  /** Each folder's children by its path, `''` for the site root; absent until first opened. */
  levels: {},
  /** Which folders are open, by path. */
  open: {},
  loaded: false
})

const currentPath = computed(() => pageStore.path)

const homeHref = computed(() => siteStore.localeUrlPrefix(commonStore.locale) || '/')

const canCreate = computed(() => userStore.can('write:pages'))

async function loadLevel(path) {
  if (state.levels[path]) {
    return
  }
  try {
    const data = await API_CLIENT.get(`sites/${siteStore.id}/tree/browse`, {
      searchParams: { path, locale: commonStore.locale }
    }).json()
    // -> In the server's order: where they were dragged to, then folders first and by title
    state.levels[path] = data.items ?? []
  } catch {
    state.levels[path] = []
  }
}

/** Every level read again, for after a change that may have touched any of them. */
async function reloadTree() {
  const opened = Object.keys(state.open).filter((path) => state.open[path])
  state.levels = {}
  await loadLevel('')
  for (const path of opened.toSorted((a, b) => a.split('/').length - b.split('/').length)) {
    await loadLevel(path)
  }
}

/** A new folder at the top of the tree, or inside `parent` (a folder row). */
function newFolder(parent) {
  dialog({
    component: defineAsyncComponent(() => import('./FolderCreateDialog.vue')),
    componentProps: { parentId: parent?.folderId ?? null, locale: commonStore.locale }
  }).onOk(async () => {
    if (parent) {
      state.open[parent.path] = true
    }
    await reloadTree()
  })
}

function parentOf(path) {
  return path.split('/').slice(0, -1).join('/')
}

function childPath(parent, fileName) {
  return parent ? `${parent}/${fileName}` : fileName
}

function fail(err) {
  notify({ type: 'negative', message: err?.message || String(err) })
}

/** The API client resolves on a refusal too, with the error as the body. */
function unwrap(resp) {
  if (resp?.ok === false) {
    throw new Error(resp.message)
  }
  return resp
}

/**
 * Rename a row in place: the page's title, or a folder's. A folder's name in the URL is left alone --
 * asking for the one it has changes only its title and moves nothing under it; renaming the path is
 * Move's job.
 */
async function rename(item, title) {
  const previous = item.title
  item.title = title
  try {
    if (item.isPage) {
      await pageStore.pageRename({ id: item.pageId, title })
    } else {
      unwrap(
        await API_CLIENT.patch(`sites/${siteStore.id}/tree/folders/${item.folderId}`, {
          json: { pathName: item.fileName, title }
        }).json()
      )
    }
  } catch (err) {
    item.title = previous
    fail(err)
  }
}

function hrefOf(item) {
  const prefix = siteStore.localeUrlPrefix(commonStore.locale)
  return item.path === 'home' ? prefix || '/' : `${prefix}/${item.path}`
}

async function act(kind, item) {
  if (kind === 'copyLink') {
    try {
      await copyToClipboard(new URL(hrefOf(item), window.location.origin).href)
      notify({ type: 'positive', message: t('common.page.linkCopied') })
    } catch (err) {
      fail(err)
    }
  } else if (kind === 'duplicate') {
    dialog({
      component: defineAsyncComponent(() => import('./TreeBrowserDialog.vue')),
      componentProps: {
        mode: 'duplicatePage',
        folderPath: '',
        itemId: item.pageId,
        // -> Proposed beside the original rather than on top of it, which could only be refused
        itemTitle: t('common.sidebar.copyTitle', { title: item.title }),
        itemFileName: `${item.path}-copy`,
        locale: commonStore.locale
      }
    }).onOk(async (opts) => {
      try {
        const copy = await pageStore.pageCopy({
          sourcePageId: item.pageId,
          path: opts.path,
          title: opts.title,
          locale: opts.locale
        })
        await reloadTree()
        router.push(hrefOf(copy))
      } catch (err) {
        fail(err)
      }
    })
  } else if (kind === 'newFolder') {
    newFolder(item)
  } else if (kind === 'move') {
    dialog({
      component: defineAsyncComponent(() => import('./TreeBrowserDialog.vue')),
      componentProps: {
        mode: 'renamePage',
        folderPath: '',
        itemId: item.pageId,
        itemTitle: item.title,
        itemFileName: item.path,
        locale: commonStore.locale
      }
    }).onOk(async (opts) => {
      try {
        await pageStore.pageMove({
          id: item.pageId,
          path: opts.path,
          title: opts.title,
          locale: opts.locale,
          updateLinks: opts.updateLinks
        })
        notify({ type: 'positive', message: t('common.sidebar.moved') })
      } catch (err) {
        fail(err)
      }
      await reloadTree()
    })
  } else if (kind === 'delete') {
    const wasCurrent = item.path === pageStore.path
    dialog(
      item.isPage
        ? {
            component: defineAsyncComponent(() => import('./PageDeleteDialog.vue')),
            componentProps: { pageId: item.pageId, pageName: item.title }
          }
        : {
            component: defineAsyncComponent(() => import('./FolderDeleteDialog.vue')),
            componentProps: { folderId: item.folderId, folderName: item.title }
          }
    ).onOk(async () => {
      if (wasCurrent) {
        router.replace('/')
      }
      await reloadTree()
    })
  }
}

// -> Dragging

const drag = reactive({ item: null })

function endDrag() {
  drag.item = null
}

/** Whether the row being dragged may land at `zone` of `target`: anywhere but inside itself. */
function canDrop(target, zone) {
  const source = drag.item
  return Boolean(source) && source !== target && !target.path.startsWith(`${source.path}/`)
}

/**
 * Move an entry to another folder: the folder with everything under it, and then the page at its
 * path, since a page and its folder are one entry here and are two rows to the server.
 */
async function moveEntry(source, parent) {
  if (source.isFolder) {
    unwrap(
      await API_CLIENT.put(`sites/${siteStore.id}/tree/folders/${source.folderId}/path`, {
        json: { folderPath: parent }
      }).json()
    )
  }
  if (source.isPage) {
    await pageStore.pageMove({ id: source.pageId, path: childPath(parent, source.fileName) })
  }
}

async function drop(target, zone) {
  const source = drag.item
  drag.item = null
  if (!source) {
    return
  }
  const parent = zone === 'inside' ? target.path : parentOf(target.path)
  const moving = parent !== parentOf(source.path)
  try {
    if (moving) {
      await moveEntry(source, parent)
      // -> Reading a page under a folder that moved: follow it, as `pageMove` does for the page itself
      const current = pageStore.path ?? ''
      if (source.isFolder && current.startsWith(`${source.path}/`)) {
        const moved = childPath(parent, source.fileName) + current.slice(source.path.length)
        router.replace(hrefOf({ path: moved }))
      }
      delete state.levels[parent]
      await loadLevel(parent)
    }
    if (zone !== 'inside') {
      const siblings = (state.levels[parent] ?? []).filter(
        (item) => item.fileName !== source.fileName
      )
      siblings.splice(
        siblings.indexOf(target) + (zone === 'after' ? 1 : 0),
        0,
        moving ? { ...source, path: childPath(parent, source.fileName) } : source
      )
      state.levels[parent] = siblings
      unwrap(
        await API_CLIENT.put(`sites/${siteStore.id}/tree/order`, {
          json: {
            path: parent,
            locale: commonStore.locale,
            fileNames: siblings.map((item) => item.fileName)
          }
        }).json()
      )
    }
  } catch (err) {
    fail(err)
  }
  if (moving) {
    state.open[parent] = true
    await reloadTree()
  }
}

const canManage = computed(() => userStore.can('manage:pages'))
const canDelete = computed(() => userStore.can('delete:pages'))

provide(
  'sidebarTree',
  reactive({ drag, canManage, canDelete, act, rename, canDrop, drop, endDrag })
)

async function toggle(path) {
  if (state.open[path]) {
    state.open[path] = false
    return
  }
  await loadLevel(path)
  state.open[path] = true
}

/** Every folder above the page being read, opened so the reader sees where they are. */
async function revealCurrent() {
  const segments = (pageStore.path || '').split('/').slice(0, -1)
  let path = ''
  for (const segment of segments) {
    path = path ? `${path}/${segment}` : segment
    await loadLevel(path)
    state.open[path] = true
  }
}

function openSearch() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
}

// -> A new site or locale is a new tree
watch(
  () => [siteStore.id, commonStore.locale],
  async () => {
    state.levels = {}
    state.open = {}
    await loadLevel('')
    state.loaded = true
    await revealCurrent()
  },
  { immediate: true }
)

watch(() => pageStore.path, revealCurrent)

// -> Asked again whenever the answer could have changed: see `accessKey`
watch(
  () => glossaryStore.accessKey,
  () => {
    glossaryStore.ensureAccess()
  },
  { immediate: true }
)

// -> The page being read changed its status -- by the pill, or by a save that took it back to a draft
watch(
  () => pageStore.status,
  (status) => {
    for (const level of Object.values(state.levels)) {
      const row = level.find((item) => item.pageId && item.pageId === pageStore.id)
      if (row) {
        row.status = status
      }
    }
  }
)
</script>

<style lang="scss">
.sidebar-pages {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  color: #343a40;
  font-size: 14px;

  @at-root .body--dark & {
    color: rgba(255, 255, 255, 0.85);
  }
}

.sidebar-pages-links {
  display: flex;
  flex-direction: column;
  padding: 10px 8px;
  border-bottom: 1px solid #e9ecef;

  @at-root .body--dark & {
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }
}

.sidebar-pages-link {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 30px;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  text-decoration: none;
  cursor: pointer;

  .w-icon {
    color: #868e96;
  }

  &:hover {
    background-color: #e9ecef;
  }

  @at-root .body--dark & {
    &:hover {
      background-color: rgba(255, 255, 255, 0.06);
    }
  }
}

.sidebar-pages-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px 6px;
  color: #868e96;
  font-size: 12.5px;
  font-weight: 500;
}

.sidebar-pages-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: #495057;
  cursor: pointer;

  &:hover {
    background-color: #e9ecef;
  }

  @at-root .body--dark & {
    color: #adb5bd;

    &:hover {
      background-color: rgb(255 255 255 / 0.12);
      color: #fff;
    }
  }
}

.sidebar-pages-menu {
  flex: none !important;
  max-height: 40%;
}

.sidebar-pages-scroll {
  flex: 1;
  min-height: 0;
}

.sidebar-pages-tree {
  margin: 0;
  padding: 0 8px 16px;
  list-style: none;
}

// -> A folder's own rows sit straight under it; only the outermost list has the room at the bottom
.sidebar-pages-tree .sidebar-pages-tree {
  padding: 0;
}

.sidebar-pages-empty {
  padding: 4px 16px;
  color: #868e96;
  font-size: 13px;
}
.w-menu.sidebar-menu {
  min-width: 200px;
  padding: 0;
  border: 1px solid #dee2e6;
  border-radius: 8px;
  background: #fff;
  box-shadow:
    0 1px 3px rgba(0, 0, 0, 0.05),
    0 10px 15px -5px rgba(0, 0, 0, 0.05),
    0 7px 7px -5px rgba(0, 0, 0, 0.04);

  > .w-list {
    padding: 4px;
  }

  .w-item {
    min-height: 32px;
    padding: 0 10px;
    border-radius: 4px;
    color: #212529;
    font-size: 14px;
  }

  .w-item-section--avatar {
    min-width: 0;
    padding-inline-end: 10px;
    color: #495057;
  }

  .w-item.is-danger {
    color: #fa5252;

    .w-icon {
      color: #fa5252;
    }
  }

  @at-root .body--dark & {
    border-color: #373a40;
    background: #25262b;

    .w-item {
      color: #c1c2c5;
    }
  }
}
</style>
