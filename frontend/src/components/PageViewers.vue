<template>
  <!-- Nothing at all when you are the only one reading, which is the ordinary case -->
  <div
    v-if="others.length > 0"
    class="page-viewers"
    role="group"
    :aria-label="t('common.page.viewers')">
    <div v-for="person of shown" :key="person.id" class="page-viewers-person">
      <w-avatar size="26px" :color="avatarColorFor(person.id)" text-color="white">
        <img v-if="person.hasAvatar" :src="`/_user/${person.id}/avatar`" alt="" />
        <span v-else class="text-xs font-semibold">{{ initial(person.name) }}</span>
      </w-avatar>
      <w-tooltip>{{ person.name }}</w-tooltip>
    </div>
    <div v-if="overflow > 0" class="page-viewers-person page-viewers-more">
      +{{ overflow }}
      <w-tooltip>
        <div v-for="person of others.slice(MAX_SHOWN)" :key="person.id">{{ person.name }}</div>
      </w-tooltip>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { avatarColorFor } from '@/helpers/avatarColors'
import { usePageStore } from '@/stores/page'
import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'

/**
 * Who else is reading this page right now, as a row of small overlapping faces in the page bar, the
 * way Confluence shows it. The browser reports itself every 20 seconds while the tab is visible and
 * the server answers with everyone present, so the row is as fresh as the last beat.
 */

const MAX_SHOWN = 4
const BEAT_MS = 20_000

const { t } = useI18n()
const pageStore = usePageStore()
const siteStore = useSiteStore()
const userStore = useUserStore()

const state = reactive({ viewers: [] })
let timer = null

const others = computed(() => state.viewers.filter((v) => v.id !== userStore.id))
const shown = computed(() => others.value.slice(0, MAX_SHOWN))
const overflow = computed(() => Math.max(0, others.value.length - MAX_SHOWN))

function initial(name) {
  return (name || '?').trim().charAt(0).toUpperCase()
}

async function beat() {
  if (document.hidden || !pageStore.id || !userStore.authenticated) {
    return
  }
  try {
    state.viewers = await API_CLIENT.post(
      `sites/${siteStore.id}/pages/${pageStore.id}/viewing`
    ).json()
  } catch {
    // -> Presence is a nicety: a failed beat leaves the row as it was
  }
}

function stop() {
  clearInterval(timer)
  timer = null
}

watch(
  () => pageStore.id,
  () => {
    stop()
    state.viewers = []
    if (pageStore.id && userStore.authenticated) {
      beat()
      timer = setInterval(beat, BEAT_MS)
    }
  },
  { immediate: true }
)

onBeforeUnmount(stop)
</script>

<style lang="scss">
.page-viewers {
  display: flex;
  align-items: center;
  margin-inline-end: 8px;
  padding-inline-start: 6px;

  &-person {
    margin-inline-start: -6px;
    border-radius: 9999px;
    // -> A ring in the page colour so overlapping faces stay distinct
    box-shadow: 0 0 0 2px #fff;

    @at-root .body--dark & {
      box-shadow: 0 0 0 2px #262624;
    }
  }

  &-more {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 26px;
    height: 26px;
    padding: 0 6px;
    background-color: #e9ecef;
    color: #495057;
    font-size: 11px;
    font-weight: 600;

    @at-root .body--dark & {
      background-color: #3a3a37;
      color: rgb(255 255 255 / 0.8);
    }
  }
}
</style>
