import { expect, test } from 'bun:test'
import { useDockDrag } from './useDockDrag'

function pointer(x: number, y = 44, id = 1) {
  return {
    isPrimary: true,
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

test('a tap uses the native link, and a drag previews positions before committing once', () => {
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
