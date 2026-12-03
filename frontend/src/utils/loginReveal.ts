interface Point {
  x: number
  y: number
}

export function revealCircle(origin?: Point) {
  const x = origin?.x ?? innerWidth / 2
  const y = origin?.y ?? innerHeight / 2
  const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)))
  const circle = (size: number) => `circle(${size}px at ${x}px ${y}px)`
  return { from: circle(0), to: circle(radius) }
}

/** Reveal the dashboard on sign-in and fold it back to the action on sign-out. */
export async function transitionDashboard(
  origin: Point | undefined,
  navigate: () => Promise<void>,
  direction: 'enter' | 'exit',
) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  if (reducedMotion.matches) return navigate()

  const { from, to } = revealCircle(origin)
  if (!document.startViewTransition) {
    if (direction === 'exit') {
      const animation = document.querySelector('#app')?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 150,
        fill: 'forwards',
      })
      try {
        await animation?.finished.catch(() => undefined)
        await navigate()
      } finally {
        animation?.cancel()
      }
      return
    }
    await navigate()
    if (!reducedMotion.matches) {
      document.querySelector('#app')?.animate([{ clipPath: from }, { clipPath: to }], {
        duration: 300,
        easing: 'ease-out',
      })
    }
    return
  }

  const root = document.documentElement
  root.style.setProperty('--iris-from', from)
  root.style.setProperty('--iris-to', to)
  const effect = direction === 'enter' ? 'login-reveal' : 'logout-reveal'
  root.classList.add(effect)
  try {
    await document.startViewTransition(navigate).finished
  } finally {
    root.classList.remove(effect)
    root.style.removeProperty('--iris-from')
    root.style.removeProperty('--iris-to')
  }
}
