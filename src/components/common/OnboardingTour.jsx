import { useEffect, useRef, useState } from 'react'
import { useModalFocus } from '../../utils/useModalFocus.js'

// Multi-step intro modal pokazywany przy pierwszym uruchomieniu.
// Klucz v2 (osobny od starej v1 inline-card na Home), żeby istniejący
// użytkownicy dostali świeży tour zamiast nic.
const STORAGE_KEY = 'suresolutions.onboarding.v2.dismissed'

// Kasuje flagę „pominięto" — przewodnik pokaże się ponownie przy następnym
// starcie App. Wołane ze strony Pomocy („Pokaż przewodnik ponownie”).
export function resetOnboarding() {
  try { localStorage.removeItem(STORAGE_KEY) } catch {}
}

const STEPS = [
  {
    icon: '👋',
    title: 'Witaj w Raporty SURE',
    body: 'Aplikacja do raportów serwisowych, uruchomień i odbiorów SAT/FAT. Działa offline, instalujesz na telefonie jak natywną apkę.',
  },
  {
    icon: '📋',
    title: 'Trzy typy raportów',
    body: 'Kliknij „+ Nowy raport" i wybierz: serwis, SAT/FAT albo uruchomienie. Pełna lista raportów czeka w zakładce 🗂 Raporty na dolnym pasku.',
  },
  {
    icon: '📷',
    title: 'Foto z adnotacjami',
    body: 'Dodaj zdjęcie aparatem telefonu. Tap w miniaturę → narysuj strzałkę, kółko, dopisz uwagę. Adnotacje przesuwasz i zmieniasz rozmiar po fakcie.',
  },
  {
    icon: '🎤',
    title: 'Dyktowanie głosem',
    body: 'W każdym dłuższym polu (uwagi, wnioski, opis czynności) jest przycisk 🎤. Wciskasz, mówisz po polsku — appka wpisze za Ciebie.',
  },
  {
    icon: '🌗',
    title: 'Tryb ciemny i instalacja',
    body: 'Przełącznik ☀️/🌙 w prawym górnym rogu. Żeby zainstalować jako appkę — Safari/Chrome → menu → „Dodaj do ekranu głównego". Działa wtedy offline jak natywna.',
  },
]

export default function OnboardingTour() {
  const [show, setShow] = useState(false)
  const [step, setStep] = useState(0)
  const touchStart = useRef(null)

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) !== '1') setShow(true)
    } catch {}
  }, [])

  const dismiss = () => {
    try { localStorage.setItem(STORAGE_KEY, '1') } catch {}
    setShow(false)
  }

  const next = () => {
    if (step < STEPS.length - 1) setStep(step + 1)
    else dismiss()
  }

  const prev = () => {
    if (step > 0) setStep(step - 1)
  }

  // Swipe handlers — przesunięcie w bok zmienia slajd (jak w karuzeli iOS).
  const onTouchStart = (e) => { touchStart.current = e.touches[0].clientX }
  const onTouchEnd = (e) => {
    if (touchStart.current === null) return
    const delta = e.changedTouches[0].clientX - touchStart.current
    if (Math.abs(delta) > 50) {
      if (delta < 0) next()
      else prev()
    }
    touchStart.current = null
  }

  // audyt-D9 (v1.39): okno dialogowe (fokus w oknie, Escape = „Pomiń”).
  const dialogRef = useRef(null)
  useModalFocus(dialogRef, { active: show, onEscape: dismiss, initialFocus: 'last' })

  if (!show) return null

  const isLast = step === STEPS.length - 1

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[130] flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl max-w-sm w-full p-6 fade-in focus:outline-none"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <div className="flex justify-between items-center mb-2">
          <span className="text-xs text-gray-400 dark:text-gray-500">
            {step + 1} / {STEPS.length}
          </span>
          <button
            onClick={dismiss}
            className="text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 px-3 py-1 rounded"
          >
            Pomiń
          </button>
        </div>

        {/* E12: wszystkie kroki w jednej komórce siatki (niewidoczne poza
            bieżącym) — okno ma zawsze wysokość najdłuższego kroku, więc
            przyciski nie skaczą też w pionie, gdy tekst ma więcej linii. */}
        <div className="grid text-center py-2">
          {STEPS.map((st, i) => (
            <div key={i} className={'col-start-1 row-start-1' + (i === step ? '' : ' invisible')}>
              <div className="text-6xl mb-3 leading-none" aria-hidden="true">{st.icon}</div>
              <h2 id={i === step ? 'onboarding-title' : undefined} className="text-xl font-bold text-sure-dark dark:text-gray-100 mb-2">{st.title}</h2>
              <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">{st.body}</p>
            </div>
          ))}
        </div>

        {/* Dots indicator */}
        <div className="flex justify-center gap-1.5 mt-6 mb-4">
          {STEPS.map((_, i) => (
            <button
              key={i}
              onClick={() => setStep(i)}
              className={
                'h-2 rounded-full transition-all ' +
                (i === step ? 'w-6 bg-sure-blue' : 'w-2 bg-gray-300 dark:bg-gray-600 hover:bg-gray-400 dark:hover:bg-gray-500')
              }
              aria-label={`Krok ${i + 1}`}
            />
          ))}
        </div>

        {/* E12 / audyt-D9 (v1.39): „Wstecz” zajmuje miejsce także w kroku 1
            (niewidoczny i nieaktywny) — „Dalej” nie skacze między krokami,
            więc szybkie stukanie nie trafia w „Wstecz”. */}
        <div className="flex gap-2">
          <button
            onClick={prev}
            disabled={step === 0}
            aria-hidden={step === 0 || undefined}
            className={'btn-secondary flex-1' + (step === 0 ? ' invisible' : '')}
          >
            ← Wstecz
          </button>
          <button onClick={next} className="btn-primary flex-1">
            {isLast ? 'Zaczynamy!' : 'Dalej →'}
          </button>
        </div>
      </div>
    </div>
  )
}
