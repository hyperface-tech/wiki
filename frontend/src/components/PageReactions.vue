<template>
  <div v-if="state.loaded" class="page-reactions">
    <page-comment-reactions
      :comment="{ id: pageStore.id, reactions: state.reactions }"
      :url="`sites/${siteStore.id}/pages/${pageStore.id}/reactions`"
      :allow="userStore.authenticated" />
  </div>
</template>

<script setup>
import { reactive, watch } from 'vue'

import PageCommentReactions from '@/components/PageCommentReactions.vue'

import { usePageStore } from '@/stores/page'
import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'

/**
 * The emoji under the article, for the page as a whole. The same control a comment has, pointed at the
 * page's own reactions: any signed-in reader who may read the page may react, and nobody else sees
 * the add button.
 */

const pageStore = usePageStore()
const siteStore = useSiteStore()
const userStore = useUserStore()

const state = reactive({ loaded: false, reactions: [] })

async function load() {
  state.loaded = false
  try {
    state.reactions = await API_CLIENT.get(
      `sites/${siteStore.id}/pages/${pageStore.id}/reactions`
    ).json()
    state.loaded = true
  } catch {
    // -> A row of emoji is not worth an error: without them the page simply has none to show
  }
}

watch(() => pageStore.id, load, { immediate: true })
</script>

<style lang="scss">
.page-reactions {
  margin-top: 32px;
}
</style>
