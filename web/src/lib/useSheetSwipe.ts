import { useCallback, useEffect, useRef } from 'react'

const CLOSE_DISTANCE = 110 // px nach unten, ab dann schließt das Fenster
const CLOSE_SPEED = 0.6 // px/ms: schnelles Wischen schließt auch bei kürzerer Strecke

/**
 * Bottom-Sheet per Wischen nach unten schließen (Touch, z. B. iPhone).
 * Gibt einen Callback-Ref für das `.sheet`-Element zurück.
 * - In scrollbaren Fenstern greift das Wischen nur, wenn ganz nach oben gescrollt ist.
 * - Auf Eingabefeldern (z. B. dem Einsatz-Regler) passiert nichts.
 * - Seitliche Bewegungen bleiben dem Inhalt überlassen.
 */
export function useSheetSwipe(onClose: () => void) {
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])
  const detach = useRef<(() => void) | null>(null)

  useEffect(() => () => detach.current?.(), [])

  return useCallback((el: HTMLElement | null) => {
    detach.current?.()
    detach.current = null
    if (!el) return

    let state: 'idle' | 'maybe' | 'drag' | 'off' = 'idle'
    let startX = 0
    let startY = 0
    let startT = 0
    let dy = 0

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [data-no-swipe]') || el.scrollTop > 0) {
        state = 'off'
        return
      }
      startX = e.touches[0].clientX
      startY = e.touches[0].clientY
      startT = performance.now()
      dy = 0
      state = 'maybe'
    }

    const onMove = (e: TouchEvent) => {
      if (state !== 'maybe' && state !== 'drag') return
      const x = e.touches[0].clientX - startX
      const y = e.touches[0].clientY - startY
      if (state === 'maybe') {
        if (Math.abs(x) < 6 && Math.abs(y) < 6) return
        if (y <= 0 || Math.abs(x) > Math.abs(y)) {
          state = 'off' // nach oben oder seitlich: normal scrollen
          return
        }
        state = 'drag'
        el.style.animation = 'none'
        el.style.transition = 'none'
      }
      e.preventDefault() // Seite dahinter nicht mitziehen
      dy = Math.max(0, y)
      el.style.transform = `translateY(${dy}px)`
    }

    const onEnd = () => {
      if (state === 'drag') {
        const speed = dy / Math.max(1, performance.now() - startT)
        el.style.transition = 'transform 0.2s ease'
        if (dy > CLOSE_DISTANCE || (speed > CLOSE_SPEED && dy > 30)) {
          el.style.transform = 'translateY(100%)'
          window.setTimeout(() => closeRef.current(), 180)
        } else {
          el.style.transform = ''
        }
      }
      state = 'idle'
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    detach.current = () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [])
}
