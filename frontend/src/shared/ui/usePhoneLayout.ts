import { onMounted, onUnmounted, ref } from 'vue'

export function usePhoneLayout() {
  const media = window.matchMedia(
    '(max-width: 767px), (max-width: 960px) and (max-height: 500px) and (pointer: coarse)',
  )
  const phone = ref(media.matches)
  function sync() {
    phone.value = media.matches
  }
  onMounted(() => {
    media.addEventListener('change', sync)
    sync()
  })
  onUnmounted(() => media.removeEventListener('change', sync))
  return phone
}
