<template>
  <w-layout>
    <!-- -> Gives way to the article as the page is scrolled, below desktop width, and comes back for
            focus arriving in it from the keyboard -- see `composables/collapsingChrome.js` -->
    <w-header
      ref="siteHeader"
      class="site-header-wrap chrome-collapsible"
      :class="{ 'is-collapsed': isSiteHeaderCollapsed }"
      @focusin="expandChrome">
      <header-nav />
    </w-header>
    <!--
      In the interface's language and direction. Which edge of the window the drawer sits on is the
      theme's `sidebarPosition` and is placed in physical terms, so `dir` does not move it -- what runs
      the other way on a right-to-left interface is what is inside it. The theme can still swap the
      side for a right-to-left interface (`invertPositionsForRtl`), which `sidebarSide` answers.
    -->
    <w-drawer
      class="bg-sidebar"
      :lang="commonStore.locale"
      :dir="siteStore.localeDir(commonStore.locale)"
      v-model="isSidebarOpen"
      :width="sidebarWidth"
      :overlay-below="SIDEBAR_OVERLAY_BELOW"
      :side="sidebarSide === `right` ? `right` : `left`">
      <div v-if="isSidebarRail" class="sidebar-rail">
        <button
          type="button"
          class="sidebar-toggle-btn sidebar-toggle-btn--rail"
          :aria-label="t(`common.sidebar.show`)"
          @click="toggleCollapsed">
          <w-icon
            :name="
              sidebarSide === `right`
                ? `tabler:layout-sidebar-right-expand`
                : `tabler:layout-sidebar-left-expand`
            "
            size="18px" />
          <w-tooltip
            :anchor="sidebarSide === `right` ? `center left` : `center right`"
            :self="sidebarSide === `right` ? `center right` : `center left`">
            {{ t('common.sidebar.show') }}
          </w-tooltip>
        </button>
      </div>
      <div v-else-if="isSidebarMini" class="sidebar-mini flex flex-col items-stretch">
        <w-btn
          v-if="siteStore.locales.showMenu"
          class="py-4"
          flat
          icon="la:globe"
          color="white"
          aria-label="Switch Locale">
          <locale-selector-menu anchor="top right" self="top left" />
          <w-tooltip anchor="center right" self="center left">Switch Locale</w-tooltip>
        </w-btn>
        <w-btn
          v-if="canBrowse"
          class="py-4"
          flat
          icon="la:sitemap"
          color="white"
          :aria-label="t(`common.sidebar.browse`)">
          <nav-browse-menu anchor="top right" self="top left" />
          <w-tooltip anchor="center right" self="center left">
            {{ t('common.sidebar.browse') }}
          </w-tooltip>
        </w-btn>
      </div>
      <template v-else>
        <!-- -> Docmost's sidebar: the site and its language, quick links, the site's own menu where it
             has one, then the page tree -->
        <sidebar-pages />
        <div
          v-if="isWideViewport"
          class="sidebar-resize-handle"
          :class="{ 'is-dragging': isResizing, 'is-right': sidebarSide === `right` }"
          role="separator"
          aria-orientation="vertical"
          :aria-valuenow="sidebarFullWidth"
          :aria-valuemin="SIDEBAR_WIDTH_MIN"
          :aria-valuemax="SIDEBAR_WIDTH_MAX"
          @pointerdown="startResize"
          @dblclick="resetWidth" />
        <button
          v-if="isWideViewport"
          type="button"
          class="sidebar-toggle-btn"
          :class="{ 'is-right': sidebarSide === `right` }"
          :aria-label="t(`common.sidebar.hide`)"
          @click="toggleCollapsed">
          <w-icon
            :name="
              sidebarSide === `right`
                ? `tabler:layout-sidebar-right-collapse`
                : `tabler:layout-sidebar-left-collapse`
            "
            size="18px" />
          <w-tooltip>{{ t('common.sidebar.hide') }}</w-tooltip>
        </button>
      </template>
    </w-drawer>
    <!--
      The way back to the sidebar on a narrow viewport, where it overlays the page instead of taking a
      column of its own: closed to start with, so it is not sitting over the article on arrival, and
      nothing else on that screen opens it -- the header is full of page actions and has no room for a
      menu button.

      Bottom LEFT whichever side the sidebar is on, because the opposite corner belongs to
      scroll-to-top: on a narrow viewport that button is in the corner too (`scrollerAnchorX` is null),
      so one that followed the sidebar to the right would land on top of it.

      The position goes on a wrapper rather than on the button, as `WPageScroller` does it: `WBtn` is
      `relative` from its own class list, and Tailwind emits `relative` after `fixed`, so a `fixed`
      alongside it loses.

      Hard into the corner, with the corner facing the page rounded and the other three square -- see
      `.corner-btn`. No margin, so the button is not a disc hovering near the edge of a small screen but
      a piece of the screen's own corner, and every pixel of it is inside the viewport.
    -->
    <transition name="corner-btn">
      <div v-if="showSidebarBtn" class="fixed bottom-0 left-0 z-30">
        <w-btn
          class="corner-btn corner-btn--left"
          icon="la:bars"
          color="primary"
          round
          size="md"
          :aria-label="t(`common.sidebar.mainMenu`)"
          @click="openSidebar" />
      </div>
    </transition>
    <!--
      No `<w-footer>` here, unlike every other layout: this one only ever holds the page view, and
      there the article column scrolls inside a shell that holds still, so a footer at this level
      would be pinned to the window no matter which row it took. The page view puts it at the end of
      that scrolling column instead -- see `pages/Index.vue`.
    -->
    <w-page-container>
      <router-view />
      <!--
        -> `.page-container-scrl` is the page view's article column, which is what scrolls

        The mirror of the sidebar button in the opposite corner while the layout is in its narrow mode:
        flush to the edge, and rounded on the top LEFT, since this is the corner it is tucked into from
        the other side.

        On a wide screen it is the same button in a corner of its own -- the bottom of the sidebar's
        column, ending where that column ends (`scrollerAnchorX`). Flush there too, so it is unelevated:
        a shadow is what a disc floating over the page needs, and this one is not floating over anything.
        And it is filled in the sidebar's own colour a shade lighter (`--color-sidebar-light`), since
        there it is part of that column rather than an accent laid over the page.

        And it stands down below 750px, where the page view's contents panel takes this corner for its own
        opener -- one button per corner, and there the contents are the more useful of the two. See
        `showTocPanelBtn` in `pages/Index.vue`, which is what fills the gap.
      -->
      <w-page-scroller
        v-if="isAtLeastTocPanelWidth"
        :scroll-offset="150"
        :anchor-x="null"
        target=".page-container-scrl">
        <w-btn
          class="scroll-top-btn"
          icon="tabler:arrow-up"
          :aria-label="t(`common.page.scrollToTop`)"
          flat
          round
          size="sm" />
      </w-page-scroller>
    </w-page-container>
    <main-overlay-dialog />
  </w-layout>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'

import { exposeChromeHeight, useCollapsingChrome } from '@/composables/collapsingChrome'
import { useMeta } from '@/composables/meta'
import { useMinWidth } from '@/composables/screen'
import { useI18n } from 'vue-i18n'

import { useCommonStore } from '@/stores/common'
import { useEditorStore } from '@/stores/editor'
import { useFlagsStore } from '@/stores/flags'
import { usePageStore } from '@/stores/page'
import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'

// COMPONENTS

import HeaderNav from '@/components/HeaderNav.vue'
import LocaleSelectorMenu from '@/components/LocaleSelectorMenu.vue'
import NavBrowseMenu from '@/components/NavBrowseMenu.vue'
import SidebarPages from '@/components/SidebarPages.vue'
import MainOverlayDialog from '@/components/MainOverlayDialog.vue'

// STORES

const commonStore = useCommonStore()
const editorStore = useEditorStore()
const flagsStore = useFlagsStore()
const pageStore = usePageStore()
const siteStore = useSiteStore()
const userStore = useUserStore()

// ROUTER

const router = useRouter()
const route = useRoute()

// I18N

const { t } = useI18n()

// META

/*
  A getter that READS the site title, so `watchEffect` has something to track: the site config is
  fetched, so a template closing over `siteStore.title` and registered once would keep whatever the
  store held at mount. The page title alone no longer forces a recompute either, now that a page with
  no title of its own -- the welcome screen, a path with no page -- has to fall back to the site name
  rather than leaving the tab reading " - Site".
*/
useMeta(() => {
  const siteTitle = siteStore.title
  return {
    titleTemplate: (title) => (title ? `${title} - ${siteTitle}` : siteTitle)
  }
})

// REFS

const siteHeader = ref(null)

// COLLAPSING CHROME

const { isSiteHeaderCollapsed, expand: expandChrome } = useCollapsingChrome()
exposeChromeHeight(() => siteHeader.value?.$el)

// DATA

/**
 * Whether the reader has opened the overlaying sidebar. Only consulted on a narrow viewport, where
 * the drawer is the only thing over the page and closing it is a state of its own; on a wide one the
 * sidebar is a column that is simply there.
 */
const isNarrowSidebarOpen = ref(false)

/** Whether the reader has put the sidebar away on a wide viewport; kept in the browser. */
function storedCollapsed() {
  try {
    return localStorage.getItem('sidebarCollapsed') === '1'
  } catch {
    return false
  }
}

const isSidebarCollapsed = ref(storedCollapsed())

// COMPUTED

/**
 * Where this sidebar stops overlaying the page and takes its own column of its own.
 *
 * 1200 rather than `WDrawer`'s default of 1024: this sidebar is 255px, and the page beside it gives up a
 * contents column of its own before this point — so by ~1150px the article is the narrowest of the three
 * things sharing the window. Passed INTO the drawer rather than changed there, so the admin area's drawer
 * keeps the 1024 it was written against.
 *
 * `NavSidebar` has to agree with it too: the dent marking the current page is only meaningful while the
 * sidebar is beside the content. See `$sidebar-overlay-max` there.
 */
const SIDEBAR_OVERLAY_BELOW = 1200

/**
 * The same boundary as a reactive flag, for everything in this layout that has to know which mode the
 * drawer is in — the scroll-to-top button's anchor and shape, and whether the sidebar needs an opener.
 */
const isWideViewport = useMinWidth(SIDEBAR_OVERLAY_BELOW)

/**
 * At or above 750px, which is where scroll-to-top keeps the bottom-right corner: below it the page view
 * turns its contents column into a panel and puts the opener there instead. The page view owns that
 * threshold (`$toc-overlay-max` and the 750px `useMinWidth` in `pages/Index.vue`); this is the same number
 * from the side that has to get out of the way.
 */
const isAtLeastTocPanelWidth = useMinWidth(750)

/** Whether this site, page and mode have a sidebar at all — before asking whether it is open. */
const isSidebarAvailable = computed(() => {
  return (
    siteStore.showSideNav &&
    !siteStore.sideNavIsDisabled &&
    !(editorStore.isActive && editorStore.hideSideNav)
  )
})

/**
 * Whether the sidebar is on screen: always on a wide viewport, where it has a column of its own, and
 * only once asked for on a narrow one, where it overlays the page.
 *
 * It used to be `isSidebarAvailable` on its own, bound one-way — so on a phone the sidebar came up
 * over the article on every page load and there was no way to put it away: the drawer asks to be
 * closed when its scrim is tapped, and with no listener for that the request went nowhere.
 */
const isSidebarOpen = computed({
  get: () => isSidebarAvailable.value && (isWideViewport.value || isNarrowSidebarOpen.value),
  // -> Only ever reached from the scrim, which exists only while overlaying
  set: (val) => {
    isNarrowSidebarOpen.value = val
  }
})

/*
  Shown only where the sidebar is something to open: a narrow viewport, on a site and a page that have
  one. Not while it is already open -- the scrim is what closes it, and the button would be behind the
  panel in any case.
*/
const showSidebarBtn = computed(() => {
  return isSidebarAvailable.value && !isWideViewport.value && !isNarrowSidebarOpen.value
})

/** Put away on a wide viewport: the drawer shrinks to a rail holding only the way back. */
const isSidebarRail = computed(() => isWideViewport.value && isSidebarCollapsed.value)

const isSidebarMini = computed(() => {
  return ['hide', 'hideExact'].includes(pageStore.navigationMode) || !pageStore.navigationId
})

/** Sidebar widths, in px: the full nav, and the icon rail it collapses to. */
const SIDEBAR_WIDTH = 280
const SIDEBAR_WIDTH_MINI = 56
const SIDEBAR_WIDTH_RAIL = 44
const SIDEBAR_WIDTH_MIN = 220
const SIDEBAR_WIDTH_MAX = 480

// -> The reader's own width, kept in the browser; a blocked store just means it is not remembered
function storedSidebarWidth() {
  try {
    const stored = Number.parseInt(localStorage.getItem('sidebarWidth'), 10)
    return Number.isFinite(stored)
      ? Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, stored))
      : SIDEBAR_WIDTH
  } catch {
    return SIDEBAR_WIDTH
  }
}

const sidebarFullWidth = ref(storedSidebarWidth())
const isResizing = ref(false)

const sidebarWidth = computed(() =>
  isSidebarRail.value
    ? SIDEBAR_WIDTH_RAIL
    : isSidebarMini.value
      ? SIDEBAR_WIDTH_MINI
      : sidebarFullWidth.value
)

function saveSidebarWidth() {
  try {
    localStorage.setItem('sidebarWidth', String(sidebarFullWidth.value))
  } catch {
    // -> Not remembered, still resized
  }
}

function startResize(ev) {
  ev.preventDefault()
  isResizing.value = true
  const onRight = sidebarSide.value === 'right'
  const move = (e) => {
    const next = onRight ? window.innerWidth - e.clientX : e.clientX
    sidebarFullWidth.value = Math.round(
      Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, next))
    )
  }
  const stop = () => {
    isResizing.value = false
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', stop)
    saveSidebarWidth()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', stop)
}

function resetWidth() {
  sidebarFullWidth.value = SIDEBAR_WIDTH
  saveSidebarWidth()
}

/** The edge of the window the sidebar is on, for the interface's locale -- see `siteStore.sidebarSide`. */
const sidebarSide = computed(() => siteStore.sidebarSide(commonStore.locale))

/*
  The scroll-to-top button ENDS where the sidebar's column does, tucked into the bottom of it: the
  sidebar's own width on the left, or the window's right edge when the site puts its sidebar there,
  since that is the side that column ends on.

  Null puts it back in the corner, for every case where there is no sidebar beside it: a narrow
  viewport (the drawer overlays the page), a site with no sidebar, and the editor, which closes the
  sidebar to take the full width. That is the corner button, and it is left exactly as it was.
*/
const scrollerAnchorX = computed(() => {
  // -> No separate test for `sidebarPosition === 'off'`: that IS `sideNavIsDisabled`, which
  //    `isSidebarAvailable` already asks
  if (!isWideViewport.value || !isSidebarAvailable.value) {
    return null
  }
  return sidebarSide.value === 'right' ? '100%' : `${sidebarWidth.value}px`
})

// -> The "Allow Browsing" site feature (admin/general): with it off the tree browser is not something
//    a reader can reach, so the button that opens it does not render
const canBrowse = computed(() => siteStore.features.browse)

// -> The action bar holds only the locale menu and Browse; with both off it would be an empty strip

// WATCHERS

/*
  Following a link out of the overlaying sidebar puts it away, since what the reader asked for is
  behind it. On a wide viewport there is nothing to close and the flag is not consulted anyway.
*/
watch(
  () => route.path,
  () => {
    isNarrowSidebarOpen.value = false
  }
)

// METHODS

function toggleCollapsed() {
  isSidebarCollapsed.value = !isSidebarCollapsed.value
  try {
    localStorage.setItem('sidebarCollapsed', isSidebarCollapsed.value ? '1' : '0')
  } catch {
    // -> Not remembered, still toggled
  }
}

function openSidebar() {
  isNarrowSidebarOpen.value = true
}
</script>

<style lang="scss">
// -> The drag handle on the sidebar's inner edge: a thin strip that shows a blue line on hover
.w-drawer.bg-sidebar:not(.w-drawer--overlay) {
  position: relative;
}

.sidebar-toggle-btn {
  position: absolute;
  top: 6px;
  right: 8px;
  z-index: 6;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #868e96;
  cursor: pointer;
  transition:
    background-color 0.15s var(--ease-standard),
    color 0.15s var(--ease-standard);

  &.is-right {
    right: auto;
    left: 8px;
  }

  &:hover {
    background-color: rgb(128 128 128 / 0.16);
    color: inherit;
  }

  // -> In the rail: in flow at the top, centred in its column
  &--rail {
    position: static;
    margin: 8px auto 0;
  }
}

.sidebar-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.sidebar-resize-handle {
  position: absolute;
  top: 0;
  bottom: 0;
  right: -3px;
  z-index: 5;
  width: 6px;
  cursor: col-resize;
  touch-action: none;

  &.is-right {
    right: auto;
    left: -3px;
  }

  &::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 2px;
    width: 2px;
    background-color: transparent;
    transition: background-color 0.15s var(--ease-standard);
  }

  &:hover::after,
  &.is-dragging::after {
    background-color: #339af0;
  }
}

body:has(.sidebar-resize-handle.is-dragging) {
  cursor: col-resize;
  user-select: none;
}

/*
  The bar's bottom edge is a dark line over a light one, drawn here as a hairline pair rather than as
  this bar's border plus `.sidebar-nav`'s top border: a border stays a whole CSS pixel on a scaled
  display, which put it at twice the weight of the separator between the buttons. The light half has
  to be drawn from this side because the nav below is its own scroll container, and anything it
  drew would scroll away with the list. 39px is the old 38px bar plus the nav's 1px border, so the
  list does not move.

  The padding is exactly the pair's height -- two DEVICE pixels -- rather than a fixed 2px. At 2px the
  pair, thinned towards the top, left the rest of the padding showing the bar's own colour beneath it
  on a scaled display: a fractional strip that read as a heavier light line wherever what follows is
  darker than the bar (the nav's "In this folder" band). Sized to the pair, the light hairline is the
  last thing the bar paints, and the buttons, and the separator running down to the pair, take up the
  fraction of a pixel instead.
*/
.sidebar-actions {
  position: relative;
  background: linear-gradient(to bottom, rgba(255, 255, 255, 0.1) 0%, rgba(0, 0, 0, 0.05) 100%);
  height: 39px;
  padding-bottom: calc(2px / var(--w-dpr, 1));

  &::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background: linear-gradient(to bottom, rgba(0, 0, 0, 0.2) 50%, rgba(255, 255, 255, 0.15) 50%);
    transform: scaleY(calc(1 / var(--w-dpr, 1)));
    transform-origin: top left;
    pointer-events: none;
  }

  // -> The nav keeps its own light top border for when there is no bar above it, under the header
  + .sidebar-nav {
    border-top: none;
  }

  // -> Where the two buttons above get their colour, so neither carries a `color` prop: `WBtn` emits
  //    an inline `color`, which would outrank this rule
  .w-btn {
    color: rgba(255, 255, 255, 0.8);
  }

  /*
    The rule between the two buttons is the same dark-then-light hairline pair as the bar's bottom
    edge, drawn as ONE separator two lines wide so the hairline transform thins both halves alike.
    Colours are pinned rather than left to `--w-hairline-color`, which flips to white in dark mode,
    and the sidebar is dark in both.
  */
  .sidebar-actions-sep {
    width: 2px;

    &::after {
      background: linear-gradient(to right, rgba(0, 0, 0, 0.2) 50%, rgba(255, 255, 255, 0.15) 50%);
    }
  }
}

.sidebar-mini {
  height: 100%;
}

body.body--dark {
  background-color: $dark-6;
}

// -> The `.q-footer .q-bar` rule that used to sit here never matched: FooterNav renders
//    `.site-footer`, never a q-bar. Its colours live in FooterNav's own scoped style.

.syncing-enter-active {
  animation: syncing-anim 0.1s;
}
.syncing-leave-active {
  animation: syncing-anim 1s reverse;
}
@keyframes syncing-anim {
  0% {
    opacity: 0;
  }
  100% {
    opacity: 1;
  }
}
</style>
