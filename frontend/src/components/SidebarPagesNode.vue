<template>
  <li role="treeitem" :aria-expanded="item.isFolder ? isOpen : undefined">
    <div
      class="sidebar-pages-row"
      :class="{
        'is-current': isCurrent,
        'is-dragging': tree.drag.item === item,
        [`is-drop-${dropZone}`]: dropZone
      }"
      :style="{ paddingInlineStart: `${depth * 16 + 4}px` }"
      :draggable="tree.canManage && !renaming"
      @dragstart="onDragStart"
      @dragend="tree.endDrag"
      @dragover="onDragOver"
      @dragleave="dropZone = null"
      @drop="onDrop">
      <button
        type="button"
        class="sidebar-pages-toggle"
        :class="{ 'is-leaf': !item.isFolder }"
        :aria-label="isOpen ? t('common.sidebar.collapse') : t('common.sidebar.expand')"
        :tabindex="item.isFolder ? 0 : -1"
        @click="item.isFolder && emit('toggle', item.path)">
        <w-icon
          v-if="item.isFolder"
          :name="isOpen ? `tabler:chevron-down` : `tabler:chevron-right`"
          size="14px" />
        <span v-else class="sidebar-pages-dot" />
      </button>
      <form v-if="renaming" class="sidebar-pages-rename" @submit.prevent="commitRename">
        <w-icon
          :name="item.isPage ? item.icon || `tabler:file-description` : `tabler:folder`"
          size="16px" />
        <input
          ref="renameEl"
          v-model="draft"
          class="sidebar-pages-rename-input"
          maxlength="255"
          @blur="commitRename"
          @keydown.esc.prevent="renaming = false" />
      </form>
      <!-- -> A folder that is not also a page only opens; one that is both opens AND is a link -->
      <router-link v-else-if="item.isPage" class="sidebar-pages-label" :to="href" draggable="false">
        <w-icon :name="item.icon || `tabler:file-description`" size="16px" />
        <span class="truncate" data-tooltip-anchor>
          {{ label }}
          <w-tooltip anchor="bottom left" self="top left" :offset="[0, 6]" :delay="400">{{
            label
          }}</w-tooltip>
        </span>
        <!-- -> Only once a page has got somewhere: a draft is every page's starting point -->
        <span
          v-if="statusBadge"
          class="sidebar-pages-status"
          :class="`is-${item.status}`"
          role="img"
          :aria-label="t(statusBadge.label)">
          <w-icon :name="statusBadge.icon" size="14px" />
        </span>
      </router-link>
      <button v-else type="button" class="sidebar-pages-label" @click="emit('toggle', item.path)">
        <w-icon :name="isOpen ? `tabler:folder-open` : `tabler:folder`" size="16px" />
        <span class="truncate" data-tooltip-anchor>
          {{ label }}
          <w-tooltip anchor="bottom left" self="top left" :offset="[0, 6]" :delay="400">{{
            label
          }}</w-tooltip>
        </span>
      </button>
      <button
        v-if="!renaming && (item.isPage || tree.canManage || tree.canDelete)"
        type="button"
        class="sidebar-pages-add"
        :aria-label="t('common.sidebar.rowActions', { title: label })">
        <w-icon name="tabler:dots-vertical" size="14px" />
        <w-menu class="sidebar-menu" anchor="bottom left" self="top left" auto-close>
          <w-list padding>
            <w-item v-if="item.isPage" clickable @click="tree.act('copyLink', item)">
              <w-item-section avatar><w-icon name="tabler:link" size="16px" /></w-item-section>
              <w-item-section>{{ t('common.sidebar.copyLink') }}</w-item-section>
            </w-item>
            <w-separator v-if="item.isPage && tree.canManage" class="my-1" />
            <w-item v-if="tree.canManage" clickable @click="startRename">
              <w-item-section avatar><w-icon name="tabler:pencil" size="16px" /></w-item-section>
              <w-item-section>{{ t('common.actions.rename') }}</w-item-section>
            </w-item>
            <w-item v-if="tree.canManage && item.isPage" clickable @click="tree.act('move', item)">
              <w-item-section avatar>
                <w-icon name="tabler:arrow-right-to-arc" size="16px" />
              </w-item-section>
              <w-item-section>{{ t('common.actions.move') }}</w-item-section>
            </w-item>
            <w-item v-if="canCreate && item.isPage" clickable @click="tree.act('duplicate', item)">
              <w-item-section avatar><w-icon name="tabler:copy" size="16px" /></w-item-section>
              <w-item-section>{{ t('common.actions.duplicate') }}</w-item-section>
            </w-item>
            <template v-if="tree.canDelete">
              <w-separator class="my-1" />
              <w-item class="is-danger" clickable @click="tree.act('delete', item)">
                <w-item-section avatar><w-icon name="tabler:trash" size="16px" /></w-item-section>
                <w-item-section>{{ t('common.actions.delete') }}</w-item-section>
              </w-item>
            </template>
          </w-list>
        </w-menu>
      </button>
      <button
        v-if="canCreate && !renaming"
        type="button"
        class="sidebar-pages-add"
        :aria-label="t('common.sidebar.newPageIn', { title: label })">
        <w-icon name="tabler:plus" size="14px" />
        <w-tooltip>{{ t('common.sidebar.newPageIn', { title: label }) }}</w-tooltip>
        <page-new-menu
          plain
          hide-asset-btn
          :base-path="item.path"
          :show-new-folder="item.isFolder"
          @new-folder="tree.act('newFolder', item)" />
      </button>
    </div>
    <ul v-if="item.isFolder && isOpen" class="sidebar-pages-tree" role="group">
      <sidebar-pages-node
        v-for="child of levels[item.path] ?? []"
        :key="child.path"
        :item="child"
        :depth="depth + 1"
        :levels="levels"
        :open="open"
        :current="current"
        :can-create="canCreate"
        @toggle="emit('toggle', $event)" />
    </ul>
  </li>
</template>

<script setup>
import { computed, inject, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { useCommonStore } from '@/stores/common'
import { useSiteStore } from '@/stores/site'

import PageNewMenu from '@/components/PageNewMenu.vue'
import { pageStatusOf } from '@/helpers/pageStatus'

/**
 * One row of `SidebarPages`' tree, and the rows under it while it is open.
 *
 * Dragging a row onto the top or bottom quarter of another places it before or after that one; onto
 * the middle, inside it. `SidebarPages` decides what may land where and does the work.
 */
const props = defineProps({
  item: { type: Object, required: true },
  depth: { type: Number, default: 0 },
  levels: { type: Object, required: true },
  open: { type: Object, required: true },
  current: { type: String, default: '' },
  canCreate: { type: Boolean, default: false }
})

const emit = defineEmits(['toggle'])

const { t } = useI18n()

const commonStore = useCommonStore()
const siteStore = useSiteStore()

const tree = inject('sidebarTree')

const renaming = ref(false)
const draft = ref('')
const renameEl = ref(null)
const dropZone = ref(null)

const label = computed(() => props.item.title || props.item.fileName)
const statusBadge = computed(() =>
  props.item.isPage && props.item.status && props.item.status !== 'draft'
    ? pageStatusOf(props.item.status)
    : null
)
const isOpen = computed(() => Boolean(props.open[props.item.path]))
const isCurrent = computed(() => props.item.isPage && props.item.path === props.current)

const href = computed(() => {
  const prefix = siteStore.localeUrlPrefix(commonStore.locale)
  return props.item.path === 'home' ? prefix || '/' : `${prefix}/${props.item.path}`
})

/** A page's title is edited in place; a folder's name is a path too, so its dialog asks for both. */
async function startRename() {
  draft.value = label.value
  renaming.value = true
  await nextTick()
  renameEl.value?.select()
}

function commitRename() {
  if (!renaming.value) {
    return
  }
  renaming.value = false
  const title = draft.value.trim()
  if (title && title !== label.value) {
    tree.rename(props.item, title)
  }
}

function onDragStart(event) {
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', props.item.path)
  tree.drag.item = props.item
}

function onDragOver(event) {
  const rect = event.currentTarget.getBoundingClientRect()
  const at = (event.clientY - rect.top) / rect.height
  const zone = at < 0.25 ? 'before' : at > 0.75 ? 'after' : 'inside'
  if (!tree.canDrop(props.item, zone)) {
    dropZone.value = null
    return
  }
  event.preventDefault()
  event.dataTransfer.dropEffect = 'move'
  dropZone.value = zone
}

function onDrop(event) {
  event.preventDefault()
  const zone = dropZone.value
  dropZone.value = null
  if (zone) {
    tree.drop(props.item, zone)
  }
}
</script>

<style lang="scss">
.sidebar-pages-row {
  position: relative;
  display: flex;
  align-items: center;
  height: 32px;
  border-radius: 6px;

  &:hover {
    background-color: #e9ecef;

    .sidebar-pages-add {
      opacity: 1;
    }
  }

  &.is-current {
    background-color: #e7ebef;
    font-weight: 500;
  }

  &.is-dragging {
    opacity: 0.45;
  }

  // -> Where a dragged row will land: a line above or below, or the whole row when it goes inside
  &.is-drop-before::before,
  &.is-drop-after::after {
    content: '';
    position: absolute;
    inset-inline: 4px 0;
    height: 2px;
    border-radius: 1px;
    background-color: #228be6;
    pointer-events: none;
  }
  &.is-drop-before::before {
    top: -1px;
  }
  &.is-drop-after::after {
    bottom: -1px;
  }
  &.is-drop-inside {
    background-color: #e7f5ff;
    box-shadow: inset 0 0 0 1px #74c0fc;
  }

  @at-root .body--dark & {
    &:hover,
    &.is-current {
      background-color: rgba(255, 255, 255, 0.07);
    }
    &.is-drop-inside {
      background-color: rgba(34, 139, 230, 0.18);
    }
  }
}

.sidebar-pages-toggle {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: #868e96;
  cursor: pointer;

  &.is-leaf {
    cursor: default;
  }

  &:not(.is-leaf):hover {
    background-color: rgb(0 0 0 / 0.08);
    color: #343a40;
  }

  &:not(.is-leaf):active {
    background-color: rgb(0 0 0 / 0.14);
  }

  @at-root .body--dark & {
    color: rgba(255, 255, 255, 0.55);

    &:not(.is-leaf):hover {
      background-color: rgb(255 255 255 / 0.12);
      color: #fff;
    }

    &:not(.is-leaf):active {
      background-color: rgb(255 255 255 / 0.2);
    }
  }
}

.sidebar-pages-dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background-color: #adb5bd;
}

.sidebar-pages-label,
.sidebar-pages-rename {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: 100%;
  padding: 0 4px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  text-decoration: none;
  cursor: pointer;

  .w-icon {
    flex: none;
    color: #868e96;
  }
}

.sidebar-pages-label .sidebar-pages-status {
  display: inline-flex;
  flex: none;
  margin-inline-start: auto;

  .w-icon {
    color: #e0a800;
  }

  &.is-verified .w-icon {
    color: #1f9d6b;
  }

  @at-root .body--dark & .w-icon {
    color: #ffd666;
  }

  @at-root .body--dark &.is-verified .w-icon {
    color: #79f2c0;
  }
}

.sidebar-pages-rename {
  padding-inline-end: 6px;
  cursor: default;
}

.sidebar-pages-rename-input {
  flex: 1;
  min-width: 0;
  height: 24px;
  padding: 0 6px;
  border: 1px solid #228be6;
  border-radius: 4px;
  outline: 0;
  background: #fff;
  color: inherit;
  font: inherit;

  @at-root .body--dark & {
    background: transparent;
  }
}

.sidebar-pages-add {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  margin-inline-end: 2px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: #495057;
  opacity: 0;
  cursor: pointer;

  &:last-child {
    margin-inline-end: 4px;
  }

  &:hover {
    background-color: #dee2e6;
  }

  &:focus-visible {
    opacity: 1;
  }

  @at-root .body--dark & {
    color: #adb5bd;

    &:hover {
      background-color: rgb(255 255 255 / 0.12);
      color: #fff;
    }
  }
}
</style>
