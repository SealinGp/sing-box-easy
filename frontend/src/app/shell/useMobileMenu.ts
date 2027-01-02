import { nextTick, ref } from 'vue'

export function useMobileMenu() {
  const dialog = ref<HTMLDialogElement>()
  const open = ref(false)

  function showMore() {
    const menu = dialog.value
    if (!menu || menu.open) return
    menu.showModal()
    // Establish the transparent frame before Vue toggles the enter classes.
    // The dialog stays in the top layer until the reverse transition finishes.
    menu.getBoundingClientRect()
    open.value = true
  }

  async function closeMore() {
    const menu = dialog.value
    if (!menu?.open || !open.value) return
    open.value = false
    await nextTick()
    // Interrupted transitions reject finished. Reduced motion has none to await.
    await Promise.allSettled(menu.getAnimations().map((motion) => motion.finished))
    if (menu.open && !open.value) menu.close()
  }

  function onClosed() {
    // A delayed native close event may belong to the previous opening.
    if (!dialog.value?.open) open.value = false
  }

  return { dialog, open, showMore, closeMore, onClosed }
}
