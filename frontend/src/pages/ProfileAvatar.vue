<template>
  <w-page class="py-4">
    <div class="w-section-header">{{ t('profile.avatar') }}</div>
    <!--
      -> `min-w-*` on both columns is what lets `flex-wrap` actually wrap them: `flex-1` is
         `flex: 1 1 0%`, and an item whose basis is zero never overflows its line, so on a narrow screen
         the two just squeezed instead -- the 180px avatar spilling off the left edge and the upload
         column's text off the right. With a floor on each, two of them no longer fit side by side in a
         column this narrow and the second takes its own line.
    -->
    <!-- -> `px-4` only while stacked: beside the avatar this column has the card's width around it, but
            on its own line it starts at the very edge of the screen -->
    <div class="profile-avatar-row">
      <w-avatar
        class="profile-avatar-circ"
        size="96px"
        :color="userStore.hasAvatar ? `dark-1` : `primary`"
        text-color="white"
        :class="userStore.hasAvatar ? `is-image` : ``">
        <img v-if="userStore.hasAvatar" :src="`/_user/current/avatar?` + state.assetTimestamp" />
        <w-icon v-else name="la:user" />
      </w-avatar>
      <div v-if="canEdit" class="min-w-60 flex-1">
        <div class="profile-avatar-title">{{ t('profile.avatarUploadTitle') }}</div>
        <div class="profile-avatar-hint">{{ t('profile.avatarUploadHint') }}</div>
        <div class="profile-avatar-actions">
          <w-btn
            class="profile-avatar-btn"
            icon="la:upload"
            flat
            no-caps
            :label="t(`profile.uploadNewAvatar`)"
            @click="uploadImage" />
          <w-btn
            class="profile-avatar-btn"
            icon="la:times"
            flat
            no-caps
            :label="t(`common.actions.clear`)"
            :disable="!userStore.hasAvatar"
            @click="clearImage" />
        </div>
      </div>
      <div v-else class="min-w-60 flex-1">
        <div class="text-caption text-negative">{{ t('profile.avatarUploadDisabled') }}</div>
      </div>
    </div>

    <w-inner-loading :showing="state.loading > 0" />
  </w-page>
</template>

<script setup>
import { useI18n } from 'vue-i18n'

import { dialog } from '@/composables/dialog'
import { useMeta } from '@/composables/meta'
import { notify } from '@/composables/notify'
import { computed, reactive } from 'vue'

import AvatarCropDialog from '@/components/AvatarCropDialog.vue'

import { useAuthConfigStore } from '@/stores/authConfig'
import { useUserStore } from '@/stores/user'

// STORES

const authConfigStore = useAuthConfigStore()
const userStore = useUserStore()

// I18N

const { t } = useI18n()

// META

useMeta(() => ({
  title: t('profile.avatar')
}))

// DATA

const state = reactive({
  loading: 0,
  assetTimestamp: new Date().toISOString()
})

/** What the upload endpoint accepts. */
const acceptedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

const canEdit = computed(() => authConfigStore.allowProfileEditing)

// METHODS

async function uploadImage() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = acceptedTypes.join(',')

  input.onchange = (e) => {
    const file = e.target.files?.[0]
    if (!file) {
      return
    }
    // -> The file picker's filter is a suggestion the user can override, and the server checks the
    //    bytes anyway; saying so here beats a 415 with nothing to explain it
    if (!acceptedTypes.includes(file.type)) {
      notify({
        type: 'negative',
        message: t('profile.avatarUploadFailed'),
        caption: t('profile.avatarUploadInvalidType')
      })
      return
    }
    // -> What is uploaded is the crop, never the file itself
    dialog({
      component: AvatarCropDialog,
      componentProps: { file }
    }).onOk(saveImage)
  }

  input.click()
}

async function saveImage(image) {
  state.loading++
  try {
    // -> The image is the request body itself: the endpoint takes the raw file, not a form
    const resp = await API_CLIENT.put('users/profile/avatar', {
      body: image,
      headers: {
        'content-type': image.type
      }
    }).json()
    if (!resp?.ok) {
      throw new Error(resp?.message || 'An unexpected error occured.')
    }
    notify({
      type: 'positive',
      message: t('profile.avatarUploadSuccess')
    })
    state.assetTimestamp = new Date().toISOString()
    userStore.$patch({
      hasAvatar: true
    })
  } catch (err) {
    notify({
      type: 'negative',
      message: t('profile.avatarUploadFailed'),
      caption: err.message
    })
  }
  state.loading--
}

async function clearImage() {
  state.loading++
  try {
    const resp = await API_CLIENT.delete('users/profile/avatar').json()
    if (!resp?.ok) {
      throw new Error(resp?.message || 'An unexpected error occured.')
    }
    notify({
      type: 'positive',
      message: t('profile.avatarClearSuccess')
    })
    state.assetTimestamp = new Date().toISOString()
    userStore.$patch({
      hasAvatar: false
    })
  } catch (err) {
    notify({
      type: 'negative',
      message: t('profile.avatarClearFailed'),
      caption: err.message
    })
  }
  state.loading--
}
</script>

<style lang="scss">
.profile-avatar {
  &-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 24px;
    margin: 24px 16px 0;
  }

  // -> A plain round picture: no glow, no ring
  &-circ {
    box-shadow: none !important;
  }

  &-title {
    font-size: 15px;
    font-weight: 600;
  }

  &-hint {
    margin-top: 2px;
    font-size: 13px;
    color: #868e96;
  }

  &-actions {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }

  // -> The same quiet bordered buttons the rest of the flat pages use
  &-btn {
    min-height: 32px !important;
    border: 1px solid #dee2e6;
    border-radius: 6px;
    background: none !important;
    box-shadow: none !important;
    font-size: 13px;
    font-weight: 500;
    color: #495057 !important;

    @at-root .body--dark & {
      border-color: #4a4a46;
      color: rgb(255 255 255 / 0.85) !important;
    }

    &:hover:not([disabled]) {
      background-color: rgb(128 128 128 / 0.12) !important;
    }
  }
}
</style>
