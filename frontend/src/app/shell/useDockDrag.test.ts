import { expect, test } from 'bun:test'
import { useDockDrag } from './useDockDrag'

function pointer(x: number, y = 44, id = 1, pointerType = 'mouse') {
  return {
    isPrimary: true,
    pointerType,
    button: 0,
    pointerId: id,
    clientX: x,
    clientY: y,
    currentTarget: {
      setPointerCapture() {},
      getBoundingClientRect: () => ({ top: 20, bottom: 68, left: 120, width: 50 }),
    },
  } as unknown as PointerEvent
}

function click(dock: ReturnType<typeof useDockDrag>, detail = 1) {
  let prevented = false
  dock.guardClick({
    detail,
    preventDefault() {
      prevented = true
    },
    stopPropagation() {},
  } as MouseEvent)
  return prevented
}

test('a mouse click uses the native link, and a drag previews positions before committing once', () => {
  const dock = useDockDrag()
  dock.press(pointer(145), 1)
  expect(dock.release(pointer(149), 4)).toBeUndefined()
  expect(click(dock)).toBeFalse()
  dock.press(pointer(145), 1)
  dock.move(pointer(185), 4)
  expect(dock.position.value).toBeCloseTo(1.8)
  expect(dock.release(pointer(245), 4)).toBe(3)
  expect(dock.position.value).toBeNull()
  expect(click(dock)).toBeTrue()
  expect(click(dock)).toBeFalse()
})

test('an interrupted gesture or a second finger cannot navigate', () => {
  const dock = useDockDrag()
  dock.press(pointer(145), 1)
  dock.move(pointer(82), 4)
  expect(dock.position.value).toBe(0)
  expect(dock.release(pointer(95, 44, 2), 4)).toBeUndefined()
  expect(dock.dragging.value).toBeTrue()
  dock.cancel(pointer(85))
  expect(dock.position.value).toBeNull()
  expect(dock.dragging.value).toBeFalse()
  expect(dock.release(pointer(85), 4)).toBeUndefined()
})

test('releasing outside the dock cancels the drag and never swallows keyboard activation', () => {
  for (const point of [pointer(0), pointer(285), pointer(180, -20)]) {
    const dock = useDockDrag()
    dock.press(pointer(145), 1)
    expect(dock.release(point, 4)).toBeUndefined()
    expect(click(dock, 0)).toBeFalse()
  }
})

test('touch commits once on release, holding the target until the route settles', async () => {
  const dock = useDockDrag()
  const tap = pointer(145, 44, 1, 'touch')
  dock.press(tap, 1)
  expect(dock.preview.value).toBe(1)
  const route = Promise.withResolvers<void>()
  const target = dock.release(tap, 4)
  expect(target).toBe(1)
  const done = dock.activate(target!, route.promise)
  dock.cancel(tap) // implicit lostpointercapture
  expect(dock.position.value).toBeNull()
  expect(dock.preview.value).toBe(1)
  expect(click(dock)).toBeTrue()
  await Promise.resolve()
  expect(dock.preview.value).toBe(1)
  route.resolve()
  await done
  expect(dock.preview.value).toBeNull()
})

test('a stale navigation cannot undo a new drag or its destination', async () => {
  const dock = useDockDrag()
  const first = Promise.withResolvers<void>()
  const second = Promise.withResolvers<void>()
  const stale = dock.activate(1, first.promise)
  dock.press(pointer(145), 1)
  dock.move(pointer(185), 4)
  expect(dock.preview.value).toBeCloseTo(1.8)
  const target = dock.release(pointer(245), 4)!
  const done = dock.activate(target, second.promise)
  expect(click(dock)).toBeTrue()
  first.resolve()
  await stale
  expect(dock.preview.value).toBe(3)
  second.resolve()
  await done
  expect(dock.preview.value).toBeNull()
})

test('failed or blocked navigation hands control back to the actual route', async () => {
  const dock = useDockDrag()
  await dock.activate(2, Promise.resolve({ type: 'aborted' }))
  expect(dock.preview.value).toBeNull()
  await expect(dock.activate(3, Promise.reject(new Error('offline')))).rejects.toThrow('offline')
  expect(dock.preview.value).toBeNull()
})

test('missing compatibility click does not swallow the next tap or a keyboard click', () => {
  const dock = useDockDrag()
  const tap = pointer(145, 44, 1, 'touch')
  dock.press(tap, 1)
  expect(dock.release(tap, 4)).toBe(1)
  dock.press(tap, 1)
  expect(dock.release(tap, 4)).toBe(1)
  expect(click(dock, 0)).toBeFalse()
  dock.press(tap, 1)
  dock.cancel(tap)
  expect(dock.release(tap, 4)).toBeUndefined()
  expect(dock.preview.value).toBeNull()
})
