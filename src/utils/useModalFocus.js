import { useEffect, useRef } from 'react'

// Wspólna obsługa fokusu modali (audyt v1.29, Z34 / audyt-D9, v1.39): fokus
// wchodzi do okna po otwarciu, Tab i Shift+Tab krążą tylko po jego kontrolkach,
// Escape woła `onEscape`, a po zamknięciu fokus wraca tam, skąd przyszedł.
// Okno samo deklaruje role="dialog" i aria-modal="true" — to zasłania stronę
// pod spodem przed czytnikiem ekranu.
//
// Okna mogą leżeć jedno na drugim (edytor zdjęcia → potwierdzenie „Wyczyść”),
// więc klawisze obsługuje tylko okno otwarte najpóźniej: Escape zamyka samo
// potwierdzenie, a nie edytor pod nim.
const stack = []

const FOCUSABLE = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const isShown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'

export const focusablesIn = (node) => (node ? [...node.querySelectorAll(FOCUSABLE)].filter(isShown) : [])

// `initialFocus`: 'container' (samo okno — czytnik czyta jego nazwę, a Enter
// niczego przypadkiem nie kliknie) albo 'last' (ostatni przycisk, np. „Tak”).
export function useModalFocus(ref, { active = true, onEscape, initialFocus = 'container' } = {}) {
  const escRef = useRef(onEscape)
  escRef.current = onEscape

  useEffect(() => {
    if (!active) return undefined
    const node = ref.current
    if (!node) return undefined
    const token = {}
    stack.push(token)
    const prev = document.activeElement

    const enter = () => {
      if (initialFocus === 'last') {
        const f = focusablesIn(node)
        if (f.length) { f[f.length - 1].focus(); return }
      }
      if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1')
      node.focus({ preventScroll: true })
    }
    enter()

    const onKey = (e) => {
      if (stack[stack.length - 1] !== token) return
      if (e.key === 'Escape') {
        // Pole w oknie obsłużyło Escape samo (np. anulowanie wpisywanego tekstu).
        if (e.defaultPrevented || !escRef.current) return
        e.preventDefault()
        escRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const f = focusablesIn(node)
      if (!f.length) { e.preventDefault(); node.focus({ preventScroll: true }); return }
      const first = f[0]
      const last = f[f.length - 1]
      const at = document.activeElement
      if (!node.contains(at) || at === node) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      } else if (e.shiftKey && at === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && at === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)

    return () => {
      document.removeEventListener('keydown', onKey)
      const i = stack.indexOf(token)
      if (i >= 0) stack.splice(i, 1)
      try { if (prev && prev.isConnected) prev.focus?.({ preventScroll: true }) } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])
}
