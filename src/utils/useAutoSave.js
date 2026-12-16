import { useEffect, useRef, useState } from 'react'
import { saveReport, getById, readStoredReport, invalidateReportCache } from './storage.js'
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

// DWIE KARTY (v1.17, przegląd 2026-11-30, W7): ten sam raport otwarty w dwóch
// kartach/oknach — ostatni zapis nadpisywał CAŁY raport bez słowa. Teraz karta
// pamięta `updatedAt` wersji, na której pracuje (baseRef), i przed każdym
// zapisem porównuje ją z dyskiem:
//   - dysk bez zmian → zapis jak dotąd;
//   - dysk zmieniony gdzie indziej, a tu nic nie czeka na zapis → karta po cichu
//     wczytuje nowszą wersję (zdarzenie 'storage' albo powrót karty z tła);
//   - dysk zmieniony, a tu jest niezapisana edycja → NIE nadpisujemy; `conflict`
//     idzie do banera, gdzie człowiek wybiera wersję.
//   - raport usunięty w innej karcie → zapis go nie wskrzesza bez pytania.
//
// Returns: { savedAt, saveFailed, conflict, keepMine, takeTheirs, reloadedAt }
// savedAt = timestamp (ms) ostatniego UDANEGO zapisu, saveFailed = ostatni zapis
// się nie powiódł (v1.9, K4) — oba idą do <AutoSaveIndicator />. conflict =
// null | { theirs: raport z dysku albo null, gdy usunięty }. reloadedAt = czas
// cichego wczytania wersji z innej karty (strona mówi o tym komunikatem).
export function useAutoSave(report, { debounceMs = 300, setReport } = {}) {
  const [savedAt, setSavedAt] = useState(null)
  const [saveFailed, setSaveFailed] = useState(false)
  const [conflict, setConflict] = useState(null)
  const [reloadedAt, setReloadedAt] = useState(null)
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
  // W7: `updatedAt` wersji z dysku, na której ta karta pracuje.
  const baseRef = useRef(savedOnceRef.current ? (report.updatedAt ?? null) : null)
  // Raport wczytany z innej karty — jego pojawienie się w stanie to nie edycja.
  const adoptedRef = useRef(null)

  // Czy dysk ma inną wersję niż ta, na której pracujemy? Zwraca
  // { theirs } (null = usunięty) albo null, gdy zmian nie ma albo nie wiadomo.
  const changedElsewhere = () => {
    if (!savedOnceRef.current) return null // świeży szkic — innej wersji nie ma
    const disk = readStoredReport(reportRef.current.id)
    if (disk === undefined) return null    // nieczytelny wpis — nie blokujemy zapisu
    const diskAt = disk ? (disk.updatedAt ?? null) : null
    if (disk && diskAt === baseRef.current) return null
    return { theirs: disk }
  }

  const adopt = (theirs) => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
    invalidateReportCache()
    baseRef.current = theirs.updatedAt ?? null
    dirtyRef.current = false
    adoptedRef.current = theirs
    setConflict(null)
    setSaveFailed(false)
    setReport(theirs)
  }

  // Inna karta zapisała albo karta wraca z tła: bez niezapisanej edycji bierzemy
  // nowszą wersję po cichu, z edycją — baner wyboru.
  const checkDiskRef = useRef(null)
  checkDiskRef.current = () => {
    const c = changedElsewhere()
    if (!c) return
    if (!dirtyRef.current && c.theirs && setReport) {
      adopt(c.theirs)
      setReloadedAt(Date.now())
    } else {
      setConflict(c)
    }
  }

  // Jeden zapis: ten sam dla debounce, wyjścia ze strony i odmontowania.
  // `force` = człowiek wybrał „Zachowaj moją" — nadpisujemy świadomie.
  const commitRef = useRef(null)
  commitRef.current = (r, { force = false } = {}) => {
    if (!force) {
      const c = changedElsewhere()
      if (c) {
        setConflict(c)
        return { ok: false, conflict: true, report: r, error: null }
      }
    }
    const res = saveReport(r)
    if (res.ok) {
      savedOnceRef.current = true
      dirtyRef.current = false
      baseRef.current = res.report.updatedAt
      setConflict(null)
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
    if (adoptedRef.current === report) { adoptedRef.current = null; return }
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
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
      else checkDiskRef.current() // powrót z tła: uśpiona karta mogła przegapić 'storage'
    }
    // Inna karta zapisała/usunęła TEN raport (zdarzenie nie przychodzi do karty,
    // która sama zapisała). e.key === null → ktoś wyczyścił całą pamięć.
    const onStorage = (e) => {
      if (e.key === null || e.key.endsWith(':' + reportRef.current.id)) checkDiskRef.current()
    }
    pendingFlushes.add(flush)
    window.addEventListener('pagehide', flush)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      pendingFlushes.delete(flush)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  // Final flush on unmount — tylko gdy jest niezapisana zmiana (pending debounce),
  // żeby nie bumpować updatedAt przy samym podejrzeniu raportu. Przez commit,
  // żeby wyjście z raportu też nie nadpisało wersji z innej karty (W7).
  useEffect(() => () => {
    if (dirtyRef.current) commitRef.current(reportRef.current)
  }, [])

  // Wybory z banera konfliktu.
  const keepMine = () => { commitRef.current(reportRef.current, { force: true }) }
  const takeTheirs = () => {
    const disk = readStoredReport(reportRef.current.id)
    if (disk && setReport) adopt(disk)
  }

  // D6 (audyt v1.29, Z9): jawny zapis TERAZ, z wynikiem — dla „Zapisz i wyjdź".
  // Zapis przy odmontowaniu nie ma komu zgłosić konfliktu kart (baner ginie
  // razem ze stroną), więc wyjście gubiło edycję po cichu. Nic do zapisania → ok.
  const flushNow = () => {
    if (!dirtyRef.current) return { ok: true, conflict: false }
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
    return commitRef.current(reportRef.current)
  }

  return { savedAt, saveFailed, conflict, keepMine, takeTheirs, reloadedAt, flushNow }
}
