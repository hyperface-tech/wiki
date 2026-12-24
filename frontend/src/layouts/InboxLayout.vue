<template>
  <w-layout>
    <w-header>
      <header-nav />
    </w-header>
    <w-page-container class="layout-inbox">
      <div class="layout-inbox-card">
        <!--
          Below 900px the section list is a disclosure above the content rather than a column beside it,
          as in the profile layout: a 300px rail left a phone nothing for the lists. The bar names the
          section being read, and carries the unread count so it is not hidden behind a closed list.
        -->
        <w-btn
          v-if="isNavCollapsed"
          class="layout-inbox-navbtn"
          flat
          no-caps
          :icon="currentSection.icon"
          :label="currentSection.label"
          :aria-expanded="state.navOpen"
          @click="toggleNav">
          <template #append>
            <span class="inline-flex items-center gap-2">
              <w-badge
                v-if="notificationsStore.badge"
                color="negative"
                rounded
                :label="notificationsStore.badge" />
              <w-icon
                class="layout-inbox-navchevron"
                :class="{ 'is-open': state.navOpen }"
                name="mdi:chevron-down" />
            </span>
          </template>
        </w-btn>
        <div class="layout-inbox-sd" v-show="!isNavCollapsed || state.navOpen">
          <w-list>
            <w-item
              v-for="navItem of sidenav"
              :key="navItem.key"
              clickable
              :to="`/_inbox/` + navItem.key"
              active-class="is-active">
              <w-item-section side>
                <w-icon :name="navItem.icon" />
              </w-item-section>
              <w-item-section>
                <w-item-label>{{ navItem.label }}</w-item-label>
              </w-item-section>
              <w-item-section v-if="navItem.badge" side>
                <w-badge color="negative" rounded :label="navItem.badge" />
              </w-item-section>
            </w-item>
          </w-list>
        </div>
        <router-view />
      </div>
    </w-page-container>
    <main-overlay-dialog />
  </w-layout>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { computed, reactive, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'

import { useMeta } from '@/composables/meta'
import { useMinWidth } from '@/composables/screen'
import { loginLocation } from '@/helpers/loginRedirect'

import { useNotificationsStore } from '@/stores/notifications'
import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'

import HeaderNav from '@/components/HeaderNav.vue'
import MainOverlayDialog from '@/components/MainOverlayDialog.vue'

/**
 * The inbox: what has come in for this user, what they are following, and what is waiting on them.
 *
 * Same shape as the profile layout -- dark backdrop, one card, a rail down its left -- but the card
 * fills the viewport rather than sitting in a column, since these sections are lists to work through
 * rather than a form to read.
 */

// STORES

const notificationsStore = useNotificationsStore()
const siteStore = useSiteStore()
const userStore = useUserStore()

// ROUTER

const router = useRouter()
const route = useRoute()

// I18N

const { t } = useI18n()

// META

// -> The site's own name rather than the literal `Wiki.js`, as the page view does. A getter, so the
//    template is recomputed when the site config arrives -- see the note in `MainLayout`.
useMeta(() => {
  const siteTitle = siteStore.title
  return {
    titleTemplate: (title) => `${title} - ${t('inbox.title')} - ${siteTitle}`
  }
})

// DATA

/*
  Computed, not a plain array: the locale strings are fetched after the app mounts (`App.vue` ->
  `applyLocale`), so a `t()` called once during `setup()` can resolve before they land and leave
  the section list showing raw keys for the life of the page — which is what a direct load of this
  screen does, as opposed to a navigation to it. Inside a computed it re-evaluates when
  `setLocaleMessage` fills the strings in.
*/
const sidenav = computed(() => [
  {
    key: 'messages',
    label: t('inbox.inbox'),
    icon: 'mdi:inbox-full',
    badge: notificationsStore.badge
  },
  {
    key: 'watching',
    label: t('inbox.watching'),
    icon: 'la:bell'
  },
  {
    key: 'review',
    label: t('inbox.pendingReview'),
    icon: 'la:clipboard-check'
  }
])

const state = reactive({
  /** Whether the section list is open. Only consulted below 900px, where it is a disclosure. */
  navOpen: false
})

// COMPUTED

/**
 * Below 900px, where the rail becomes a disclosure above the content. The same boundary as the profile
 * layout's, for the same reason; `$nav-collapse-max` in the stylesheet is this from the other side.
 */
const isAtLeast900 = useMinWidth(900)
const isNavCollapsed = computed(() => !isAtLeast900.value)

/** The section being read, which the collapsed bar is labelled with. The inbox for anything else. */
const currentSection = computed(
  () => sidenav.value.find((item) => route.path === `/_inbox/${item.key}`) ?? sidenav.value[0]
)

// WATCHERS

// -> There is nothing in here for somebody with no account, and every section is about them
watch(
  () => route.path,
  (newValue) => {
    // -> Picking a section is what the open list is for, so arriving at one puts it away again
    state.navOpen = false
    if (newValue.startsWith('/_inbox') && !userStore.authenticated) {
      router.replace(loginLocation(route.fullPath))
    }
  },
  { immediate: true }
)

// METHODS

function toggleNav() {
  state.navOpen = !state.navOpen
}
</script>

<style lang="scss">
/*
  The backdrop and the rail are the profile layout's, deliberately: these are the two places in the
  app a signed in person manages their own things, and they should read as the same place.

  What differs is the card. The profile card is a centred column of forms; this one is a workspace of
  lists, so it takes the whole viewport less a margin.

  `$nav-collapse-max` has to agree with the 900px `useMinWidth` above, which decides whether the
  disclosure button is rendered at all.
*/
$nav-collapse-max: 899.98px;
$nav-shrink-max: 1199.98px;

.layout-inbox {
  // -> Dark in both themes, unlike the profile layout: there is no light half here for a light theme
  //    to own, so the surface is the same either way
  background-color: $dark-6;

  /*
    The profile layout's gradient, stretched over the whole viewport instead of a band across the top.
    There it fades into a light page below it, which is what the 350px height and the border were for;
    with nothing to fade into, both go.
  */
  &:before {
    content: '';
    position: fixed;
    inset: 0;
    background: radial-gradient(ellipse at bottom, $dark-3, $dark-6);
  }

  &:after {
    content: '';
    height: 1px;
    position: fixed;
    top: 64px;
    width: 100%;
    background: linear-gradient(
      to right,
      transparent 0%,
      rgba(255, 255, 255, 0.1) 50%,
      transparent 100%
    );
  }

  &-card {
    position: relative;
    margin: 16px;
    box-shadow: $shadow-2;
    border-radius: 7px;
    display: flex;
    align-items: stretch;
    // -> No height of its own: the scrolling page container grows this into what is left beside the
    //    16px margins above, and lets its content take it past that. See `.layout-profile-card`.

    @at-root .body--light & {
      background-color: #fff;
      color: var(--color-black);
    }
    @at-root .body--dark & {
      background-color: $dark-3;
      color: var(--color-white);
    }
  }

  &-sd {
    flex: 0 0 300px;
    border-radius: 8px 0 0 8px;
    overflow: hidden;

    @at-root .body--light & {
      background-color: $grey-1;
      border-right: 1px solid rgba($dark-3, 0.1);
      box-shadow: inset -1px 0 0 #fff;
    }
    @at-root .body--dark & {
      background-color: $dark-4;
      border-right: 1px solid rgba(#fff, 0.12);
      box-shadow: inset -1px 0 0 rgba($dark-6, 0.5);
    }

    .w-list .w-item {
      font-weight: 500;
      color: $grey-9;

      @at-root .body--dark & {
        color: rgba(255, 255, 255, 0.75);
      }

      &.is-active {
        background: linear-gradient(to bottom, rgba($primary, 0.25), rgba($primary, 0.1));
        color: $primary;

        // -> WIcon draws an Iconify reference as <iconify-icon> and anything else via q-icon
        .w-icon,
        iconify-icon {
          color: $primary;
        }

        @at-root .body--dark & {
          color: var(--color-primary-light);

          .w-icon,
          iconify-icon {
            color: var(--color-primary-light);
          }
        }
      }
    }
  }

  .w-page {
    flex: 1 1;

    @at-root .body--light & {
      border-left: 1px solid #fff;
    }
    @at-root .body--dark & {
      border-left: 1px solid rgba($dark-6, 0.75);
    }
  }

  /*
    NARROWER LAYOUTS
    ================

    The profile layout's three steps, less the gutters: this card already sits 16px from the edges.

      below 1200px   the rail shrinks from 300px to the width of its own labels
      below 900px    the rail becomes a disclosure above the content
      below 600px    the card stops being a sheet and becomes the screen

    Narrowest last, so each block overrides the one above it.
  */

  @media (max-width: $nav-shrink-max) {
    &-sd {
      flex: 0 0 auto;
    }
  }

  @media (max-width: $nav-collapse-max) {
    &-card {
      flex-direction: column;
    }

    // -> The top of the card now, so it takes the card's top corners; the count and chevron sit at the
    //    far end from the label
    &-navbtn {
      justify-content: space-between;
      border-radius: 7px 7px 0 0;

      @at-root .body--light & {
        background-color: $grey-1;
        border-bottom: 1px solid $grey-3;
      }
      @at-root .body--dark & {
        background-color: $dark-4;
        border-bottom: 1px solid $dark-2;
      }
    }

    &-navchevron {
      transition: transform 0.2s var(--ease-standard);

      &.is-open {
        transform: rotate(180deg);
      }
    }

    // -> Per theme, because that is where the rules being replaced are declared
    &-sd {
      flex: none;
      width: 100%;
      border-radius: 0;

      @at-root .body--light & {
        border-right: 0;
        border-bottom: 1px solid $grey-3;
        box-shadow: none;
      }
      @at-root .body--dark & {
        border-right: 0;
        border-bottom: 1px solid rgba(#fff, 0.12);
        box-shadow: none;
      }
    }

    .w-page {
      @at-root .body--light & {
        border-left: 0;
      }
      @at-root .body--dark & {
        border-left: 0;
      }
    }
  }

  @media (max-width: $breakpoint-xs-max) {
    &-card {
      margin: 0;
      border-radius: 0;
      box-shadow: none;
    }

    &-navbtn {
      border-radius: 0;
    }
  }
}

body.body--dark {
  background-color: $dark-6;
}

/*
  Flat, as the rest of the app now is: the page's own background rather than a dark backdrop with a
  floating card, a hairline instead of a shadow, and the active row a quiet tint instead of a blue
  gradient. Declared last so it replaces what the layout above set, and the narrow-screen rules (which
  only move things around) keep working.
*/
.layout-inbox {
  background-color: #fff;

  @at-root .body--dark & {
    background-color: #262624;
  }

  &:before,
  &:after {
    display: none;
  }

  &-card {
    margin: 0;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    min-height: 100%;

    @at-root .body--light & {
      background-color: #fff;
    }
    @at-root .body--dark & {
      background-color: #262624;
    }
  }

  &-sd {
    flex: 0 0 240px;
    border-radius: 0;
    padding: 12px 8px;
    box-shadow: none;

    @at-root .body--light & {
      background-color: #f8f9fa;
      border-right: 1px solid #e9ecef;
    }
    @at-root .body--dark & {
      background-color: #2b2b29;
      border-right: 1px solid #3a3a37;
    }

    .w-list .w-item {
      min-height: 34px;
      margin-bottom: 2px;
      border-radius: 6px;
      font-size: 14px;
      font-weight: 400;
      transition: background-color 0.15s var(--ease-standard);

      &:hover {
        background-color: rgb(0 0 0 / 0.05);

        @at-root .body--dark & {
          background-color: rgb(255 255 255 / 0.08);
        }
      }

      &:active {
        background-color: rgb(0 0 0 / 0.09);

        @at-root .body--dark & {
          background-color: rgb(255 255 255 / 0.14);
        }
      }

      &.is-active {
        background: #e7f5ff;
        color: #1971c2;
        font-weight: 500;

        @at-root .body--dark & {
          background: rgb(77 171 247 / 0.16);
          color: #74c0fc;
        }

        .w-icon,
        iconify-icon {
          color: inherit;
        }
      }
    }
  }

  .w-page {
    border-left: 0;
    max-width: 980px;
    padding: 24px 32px;
  }

  // -> The section title: plain and large, over a hairline, not a blue gradient band
  .w-section-header,
  .w-page .w-section-header {
    margin: 0 0 16px;
    padding: 0 0 12px;
    border-bottom: 1px solid #e9ecef;
    background: none;
    color: inherit;
    font-size: 20px;
    font-weight: 600;

    &::before,
    &::after {
      display: none;
    }

    @at-root .body--dark & {
      border-bottom-color: #3a3a37;
    }
  }
}

/* -> What the inbox's sections list: day headings, rows, the unread mark, and the empty state */
.layout-inbox {
  .inbox-day {
    margin: 20px 0 8px;
    padding: 0 4px;
    color: #868e96;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;

    @at-root .body--dark & {
      color: rgb(255 255 255 / 0.5);
    }
  }

  .inbox-list {
    border: 1px solid #e9ecef;
    border-radius: 10px;
    overflow: hidden;

    @at-root .body--dark & {
      border-color: #3a3a37;
    }

    .w-item {
      position: relative;
      align-items: flex-start;
      padding: 12px 16px;
      border-top: 1px solid #f1f3f5;
      transition: background-color 0.15s var(--ease-standard);

      @at-root .body--dark & {
        border-top-color: #323230;
      }

      &:first-child {
        border-top: 0;
      }

      &.q-item--clickable,
      &.w-item--clickable,
      &[role='link'],
      &[tabindex='0'] {
        &:hover {
          background-color: #f8f9fa;

          @at-root .body--dark & {
            background-color: rgb(255 255 255 / 0.05);
          }
        }
      }
    }

    // -> Unread: a blue dot at the left edge and a faint tint, instead of only a bright icon
    .inbox-entry--unread {
      background-color: #f3f9ff;

      @at-root .body--dark & {
        background-color: rgb(77 171 247 / 0.07);
      }

      &::before {
        content: '';
        position: absolute;
        top: 24px;
        left: 6px;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background-color: #228be6;
      }
    }
  }

  .inbox-entry-icon {
    background-color: #e7f5ff !important;
    color: #1971c2 !important;

    &.is-read {
      background-color: #f1f3f5 !important;
      color: #868e96 !important;
    }

    @at-root .body--dark & {
      background-color: rgb(77 171 247 / 0.18) !important;
      color: #74c0fc !important;

      &.is-read {
        background-color: rgb(255 255 255 / 0.08) !important;
        color: rgb(255 255 255 / 0.5) !important;
      }
    }
  }

  .inbox-excerpt {
    margin-top: 2px;
    padding-left: 10px;
    border-left: 2px solid #dee2e6;
    color: #495057;

    @at-root .body--dark & {
      border-left-color: #4a4a46;
      color: rgb(255 255 255 / 0.7);
    }
  }

  // -> Actions appear with the row's hover or focus, and stay on touch screens
  .inbox-entry-action {
    color: #868e96 !important;
    border-radius: 6px !important;

    &:hover {
      background-color: #e9ecef !important;
      color: #212529 !important;
    }

    @at-root .body--dark & {
      color: rgb(255 255 255 / 0.55) !important;

      &:hover {
        background-color: rgb(255 255 255 / 0.12) !important;
        color: #fff !important;
      }
    }
  }

  @media (hover: hover) {
    .inbox-list .w-item .inbox-entry-action {
      opacity: 0;
      transition: opacity 0.12s;
    }

    .inbox-list .w-item:hover .inbox-entry-action,
    .inbox-list .w-item:focus-within .inbox-entry-action {
      opacity: 1;
    }
  }

  .inbox-empty {
    padding: 40px 16px;
    border: 1px dashed #dee2e6;
    border-radius: 10px;
    background: none !important;
    color: #868e96 !important;
    text-align: center;

    @at-root .body--dark & {
      border-color: #4a4a46;
      color: rgb(255 255 255 / 0.55) !important;
    }

    .inbox-empty-title {
      color: #343a40;
      font-size: 15px;
      font-weight: 500;

      @at-root .body--dark & {
        color: rgb(255 255 255 / 0.85);
      }
    }
  }
}
</style>
