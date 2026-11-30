import { useEffect, useRef, useState } from 'react'
import { saveReport, getById } from './storage.js'
import { isBlankReport } from './reportFields.js'

// Debounced auto-save for report state.
//
// Replaces the inline pattern in each report component:
//   useEffect(() => { if (!isFirst) upsert(report) }, [report])
//
// Improvements:
//   - 300ms debounce: rapid typing in textareas causes JSON.stringify + writes
//     to localStorage to fire ~once per pause instead of once per keystroke.
//     Visibly smoother form input on older phones.
//   - Save-on-unmount: if the user navigates away mid-debounce, the latest
//     in-memory report is still flushed to storage so no edit is lost.
//   - Skips the very first effect (mount) so loading a saved report doesn't
//     immediately re-write it.
//
// ZAPIS PRZY WYJŚCIU (v1.10, przegląd 2026-11-30, W6): iOS zabija PWA w tle bez
// odmontowania komponentów, więc ostatnie ~0,3 s pisania (oczekujący debounce)
// przepadało. Teraz oczekujący zapis idzie od razu przy `pagehide` i przy
// `visibilitychange` → hidden, a SWManager woła flushPendingSaves() przed
// każdym reload() (aktualizacja wersji, „Wymuś odświeżenie").
const pendingFlushes = new Set()
export function flushPendingSaves() {
  for (const fn of pendingFlushes) {
    try { fn() } catch (e) { console.warn('flushPendingSaves', e) }
  }
}

// Returns: { savedAt, saveFailed } — savedAt = timestamp (ms) ostatniego UDANEGO
// zapisu, saveFailed = ostatni zapis się nie powiódł (v1.9, K4). Oba idą do
// <AutoSaveIndicator />, który wtedy pokazuje „NIE ZAPISANO" zamiast „Zapisano".
export function useAutoSave(report, { debounceMs = 300 } = {}) {
  const [savedAt, setSavedAt] = useState(null)
  const [saveFailed, setSaveFailed] = useState(false)
  const isFirst = useRef(true)
  const reportRef = useRef(report)
  // „Brudny" = raport zmienił się PO zamontowaniu (realna edycja użytkownika).
  // Bez tego cleanup na unmount robił bezwarunkowy upsert → samo OTWARCIE i
  // zamknięcie raportu (zero zmian) stemplowało `updatedAt`, przez co raport
  // udawał „ostatnio edytowany" (skakał na górze Start/Reports, mieszał recency
  // podpowiedzi). Teraz flush na unmount zachodzi tylko gdy faktycznie brudny —
  // a nietknięty świeży raport nie zostaje zapisany jako pusty szkic.
  const dirtyRef = useRef(false)
  // Czy ten raport JUŻ jest w bazie. Raport otwarty z listy zachowuje się
  // dokładnie jak dotąd (każda zmiana zapisywana); bramka pustego szkicu dotyczy
  // wyłącznie świeżo utworzonych, jeszcze nigdy nie zapisanych raportów.
  const savedOnceRef = useRef(!!getById(report.id))
  const timerRef = useRef(null)

  // Jeden zapis: ten sam dla debounce, wyjścia ze strony i odmontowania.
  const commitRef = useRef(null)
  commitRef.current = (r) => {
    const res = saveReport(r)
    if (res.ok) {
      savedOnceRef.current = true
      dirtyRef.current = false
      setSaveFailed(false)
      setSavedAt(Date.now())
    } else {
      // Zostaje „brudny" → kolejna edycja albo wyjście ponowią zapis.
      setSaveFailed(true)
    }
    return res
  }

  // Keep the latest report value in a ref so the unmount cleanup can flush it
  // regardless of which render the unmount happens on.
  useEffect(() => { reportRef.current = report }, [report])

  useEffect(() => {
    if (isFirst.current) { isFirst.current = false; return }
    // NOWY, PUSTY raport nie trafia do bazy (v1.2). Wcześniej wystarczyło jedno
    // przypadkowe tapnięcie — np. w przełącznik statusu wizyty — żeby raport bez
    // żadnej treści osiadł w bazie na stałe.
    if (!savedOnceRef.current && isBlankReport(report)) return
    dirtyRef.current = true
    const t = setTimeout(() => {
      timerRef.current = null
      commitRef.current(report)
    }, debounceMs)
    timerRef.current = t
    return () => { clearTimeout(t); if (timerRef.current === t) timerRef.current = null }
  }, [report, debounceMs])

  // Wyjście z aplikacji / przejście w tło / reload → zapisz oczekującą zmianę od
  // razu. Tylko gdy brudny — samo przełączenie karty nie stempluje updatedAt.
  useEffect(() => {
    const flush = () => {
      if (!dirtyRef.current) return
      if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
      commitRef.current(reportRef.current)
    }
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush() }
    pendingFlushes.add(flush)
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      pendingFlushes.delete(flush)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  // Final flush on unmount — tylko gdy jest niezapisana zmiana (pending debounce),
  // żeby nie bumpować updatedAt przy samym podejrzeniu raportu.
  useEffect(() => () => {
    if (dirtyRef.current) saveReport(reportRef.current)
  }, [])

  return { savedAt, saveFailed }
}
