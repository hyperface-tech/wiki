import { computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'

import { notify } from '@/composables/notify'
import { useDark } from '@/composables/dark'
import { apiErrorMessage } from '@/helpers/apiError'
import { useUserStore } from '@/stores/user'

/**
 * Flip between the light and the dark theme from anywhere in the interface, as the profile's Site
 * Appearance setting does -- which is what it writes, so the choice outlasts the tab. The app shell
 * watches `userStore.appearance`, so the change is on screen as the store moves.
 *
 * A reader with no account keeps it for as long as the page is open: there is no profile to hold it.
 */
export function useAppearanceToggle() {
  const { t } = useI18n()
  const dark = useDark()
  const userStore = useUserStore()

  async function toggle() {
    const previous = userStore.appearance
    userStore.appearance = dark.isActive ? 'light' : 'dark'
    if (!userStore.authenticated) {
      return
    }
    try {
      const resp = await API_CLIENT.put('users/profile', {
        json: { appearance: userStore.appearance }
      }).json()
      if (!resp?.ok) {
        throw new Error(resp?.message)
      }
    } catch (err) {
      userStore.appearance = previous
      notify({
        type: 'negative',
        message: t('common.header.appearanceFailed'),
        caption: apiErrorMessage(err)
      })
    }
  }

  return reactive({ isDark: computed(() => dark.isActive), toggle })
}
