<template>
  <!-- -> Docmost's: the account as a small round avatar, its initial where there is no picture -->
  <w-btn class="account-avbtn header-icon-btn" flat round dense>
    <w-avatar
      v-if="!userStore.hasAvatar"
      size="26px"
      :color="avatarColorFor(userStore.id)"
      text-color="white">
      <span class="text-xs font-semibold">{{ initial }}</span>
    </w-avatar>
    <w-avatar v-else size="26px"><img :src="`/_user/current/avatar`" /></w-avatar>
    <w-menu class="account-menu" auto-close>
      <w-card flat style="width: 300px">
        <!--
          -> The two greys are pitched for the light menu and go muddy on the dark one, where the
             surface is nearly black: the name takes white and the address a light grey, keeping the
             same relationship between them -- the name reads first, the address supports it
        -->
        <w-card-section align="center">
          <div class="account-menu-name">{{ userStore.name }}</div>
          <div class="account-menu-email">{{ userStore.email }}</div>
        </w-card-section>
        <w-separator />
        <w-card-actions align="center">
          <!--
            -> `.stop` keeps the menu open: it auto-closes on any click inside it, and the point of
               cycling through the three is to see each one land before picking
          -->
          <w-btn
            flat
            round
            dense
            :icon="appearanceIcon"
            :aria-label="appearanceTooltip"
            @click.stop="cycleAppearance">
            <w-tooltip>{{ appearanceTooltip }}</w-tooltip>
          </w-btn>
          <w-separator vertical inset />
          <w-btn
            flat
            :label="t(`common.header.profile`)"
            icon="la:user-alt"
            to="/_profile"
            no-caps />
          <w-separator vertical inset />
          <w-btn
            flat
            :label="t(`common.header.logout`)"
            icon="la:sign-out-alt"
            class="account-menu-logout"
            @click="userStore.logout()"
            no-caps />
        </w-card-actions>
      </w-card>
    </w-menu>
    <w-tooltip>{{ t('common.header.account') }}</w-tooltip>
  </w-btn>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { notify } from '@/composables/notify'
import { apiErrorMessage } from '@/helpers/apiError'
import { avatarColorFor } from '@/helpers/avatarColors'
import { useUserStore } from '@/stores/user'

// STORES

const userStore = useUserStore()

const initial = computed(() => (userStore.name || '?').trim().charAt(0).toUpperCase())

// I18N

const { t } = useI18n()

// APPEARANCE

/*
  The same preference as Profile → Info's Site Appearance, in the order a click walks through it.
  Icons are literals so `scripts/generate-icons.mjs` inlines them.
*/
const APPEARANCES = [
  { value: 'site', icon: 'la:adjust', label: 'profile.appearanceDefault' },
  { value: 'dark', icon: 'la:moon', label: 'profile.appearanceDark' },
  { value: 'light', icon: 'la:sun', label: 'profile.appearanceLight' }
]

const currentAppearance = computed(
  () => APPEARANCES.find((a) => a.value === userStore.appearance) ?? APPEARANCES[0]
)
const appearanceIcon = computed(() => currentAppearance.value.icon)
const appearanceTooltip = computed(() =>
  t('common.header.appearance', { mode: t(currentAppearance.value.label) })
)

/**
 * Applied at once and saved behind it — `App.vue` watches `userStore.appearance`, so the theme flips
 * on the click rather than on the reply. A save that fails puts the previous choice back, so the
 * screen never shows a preference the next load will not.
 */
async function cycleAppearance() {
  const previous = userStore.appearance
  const idx = APPEARANCES.findIndex((a) => a.value === previous)
  const next = APPEARANCES[(idx + 1) % APPEARANCES.length].value
  userStore.appearance = next
  try {
    const resp = await API_CLIENT.put('users/profile', { json: { appearance: next } }).json()
    if (!resp?.ok) {
      throw new Error(resp?.message || 'An unexpected error occured')
    }
  } catch (err) {
    // -> Only if nothing else has changed it since: a second click already in flight wins
    if (userStore.appearance === next) {
      userStore.appearance = previous
    }
    notify({
      type: 'negative',
      message: t('profile.saveFailed'),
      caption: apiErrorMessage(err)
    })
  }
}
</script>

<style lang="scss">
// -> Where the button gets its colour, so it carries no `color` prop: `WBtn` emits an inline
//    `color`, which would outrank this rule
.account-avbtn {
  color: rgba(255, 255, 255, 0.6);
}

// -> The menu as a flat sheet like the other popovers: page surface, hairline border, no glass
.account-menu {
  border-radius: 8px;
  background-image: none !important;
  backdrop-filter: none;
  border: 1px solid #dee2e6;
  box-shadow: 0 6px 20px rgb(0 0 0 / 0.1) !important;

  @at-root .body--light & {
    background-color: #fff !important;
  }
  @at-root .body--dark & {
    background-color: #2b2b29 !important;
    border-color: #4a4a46;
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.4) !important;
  }

  .account-menu-name {
    font-size: 14px;
    font-weight: 600;
  }

  .account-menu-email {
    margin-top: 2px;
    font-size: 12.5px;
    color: #868e96;
  }

  .w-separator {
    background-color: #e9ecef;

    @at-root .body--dark & {
      background-color: #3a3a37;
    }
  }

  .w-btn {
    border-radius: 6px;
    font-size: 13px;
    font-weight: 500;
    color: #495057 !important;
    background: none !important;
    box-shadow: none !important;

    @at-root .body--dark & {
      color: rgb(255 255 255 / 0.8) !important;
    }

    &:hover {
      background-color: rgb(128 128 128 / 0.12) !important;
    }
  }

  .w-btn.account-menu-logout {
    color: #e03131 !important;

    @at-root .body--dark & {
      color: #ff8787 !important;
    }
  }
}
</style>
