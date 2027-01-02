import { expect, test } from 'bun:test'
import { nextTick } from 'vue'
import { useMobileMenu } from './useMobileMenu'

function setup(transitions: Promise<void>[] = []) {
  const state = useMobileMenu()
  const menu = {
    open: false,
    showModal() {
      this.open = true
    },
    close() {
      this.open = false
    },
    getBoundingClientRect() {},
    getAnimations: () => transitions.map((finished) => ({ finished })),
  }
  state.dialog.value = menu as unknown as HTMLDialogElement
  state.showMore()
  return { ...state, menu }
}

test('More releases its native modal after the fade even when navigation also requests close', async () => {
  const fade = Promise.withResolvers<void>()
  const { menu, open, closeMore } = setup([fade.promise])
  expect(open.value).toBeTrue()
  const closing = closeMore()
  await nextTick()
  await closeMore()
  expect(open.value).toBeFalse()
  expect(menu.open).toBeTrue()
  fade.resolve()
  await closing
  expect(menu.open).toBeFalse()
})

test('an interrupted fade and a delayed native close event cannot dismiss a reopened menu', async () => {
  const fade = Promise.withResolvers<void>()
  const { menu, open, closeMore, showMore, onClosed } = setup([fade.promise])
  const closing = closeMore()
  await nextTick()
  fade.reject(new Error('transition interrupted'))
  await closing
  expect(menu.open).toBeFalse()
  showMore()
  onClosed()
  expect(open.value).toBeTrue()
  expect(menu.open).toBeTrue()
})

test('More dismisses without a timer when reduced motion suppresses transitions', async () => {
  const { menu, closeMore } = setup()
  await closeMore()
  expect(menu.open).toBeFalse()
})
