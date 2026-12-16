// Walidacja raportu przed pobraniem paczki — wykrywa puste wymagane pola
// i pozwala pokazać użytkownikowi listę braków zanim wygeneruje "puste" PDF-y.
// Zwraca listę braków + sectionId do scroll-into-view.
//
// L4 (v1.12, decyzja człowieka 2026-11-30: „Blokada krytycznych"): braki
// KRYTYCZNE (`hard`) blokują PDF dla klienta, mail i „Ukończ" — zostaje tylko
// „Uzupełnij". Pozostałe braki nadal pytają „Pobierz mimo to". Podgląd i
// „Przenieś na inne urządzenie" nie przechodzą przez tę bramkę.
// Krytyczne = bez nich dokument dla klienta jest błędny: identyfikacja (numer
// projektu → numer raportu, data), w serwisie godziny i odbiór prac, w
// uruchomieniu poprawny przedział sesji.
import { minutesBetween, durationLabel, VISIT_SANITY_MINUTES } from './time.js'
import { travelKmInvalid } from './reportFields.js'

function get(obj, path) {
  return path.split('.').reduce((acc, k) => acc?.[k], obj)
}

function isEmpty(v) {
  if (v === null || v === undefined) return true
  if (typeof v === 'string') return v.trim() === ''
  if (Array.isArray(v)) return v.length === 0
  return false
}

// Pola nagłówka wspólne dla wszystkich typów (bez identyfikatora — ten jest
// per-typ: serwis używa numeru projektu, reszta numeru raportu).
const COMMON_HEADER = [
  { field: 'header.projectName',  label: 'Nazwa projektu',       sectionId: 'sec-header' },
  { field: 'header.machineName',  label: 'Nazwa / numer maszyny', sectionId: 'sec-header' },
  { field: 'header.date',         label: 'Data',                 sectionId: 'sec-header', hard: true },
  { field: 'header.author',       label: 'Autor',                sectionId: 'sec-header' },
]

// Buduje pełną listę WYMAGANYCH pól z flagą spełnienia — jedno źródło dla
// walidacji przy pobieraniu (missing) ORAZ dla live-wskaźnika kompletności
// (filled/total). Dzięki temu % i lista braków nigdy się nie rozjadą.
function buildChecks(report) {
  const checks = []
  const req = (val, label, sectionId, hard = false) => checks.push({ ok: !isEmpty(val), label, sectionId, hard })
  // Numer projektu krytyczny tylko, gdy raport nie ma żadnego numeru — stare
  // raporty mają ręczny numer raportu bez numeru projektu i to wystarcza.
  const noNumber = isEmpty(report.header?.reportNumber)

  // Identyfikator raportu — serwis/uruchomienie/SAT-FAT wpisują NUMER
  // PROJEKTU, z którego auto-generuje się numer raportu.
  req(report.header?.projectNumber, 'Numer projektu', 'sec-header', noNumber)
  for (const r of COMMON_HEADER) req(get(report, r.field), r.label, r.sectionId, !!r.hard)

  if (report.type === 'service') {
    // Klient/lokalizacja od v0.52 w header (edytowane w sekcji A) — sectionId
    // celowo zostaje 'sec-a', bo tam użytkownik je wpisuje.
    req(report.header?.client, 'Nazwa klienta', 'sec-a')
    req(report.header?.location, 'Lokalizacja', 'sec-a')
    req(report.visit?.arrival, 'Godzina przyjazdu', 'sec-a', true)
    req(report.visit?.departure, 'Godzina odjazdu', 'sec-a', true)
    req(report.actions, 'Co najmniej 1 czynność (sekcja B)', 'sec-b')
    req(report.receivedBy, 'Odbiór prac — kto odebrał (sekcja F)', 'sec-f', true)
  }
  if (report.type === 'commissioning') {
    // D4: 'sec-session' = start (faza 1), licznik (faza 2), godziny sesji (podsumowanie).
    checks.push({ ok: !!report.sessionStartAt, label: 'Start sesji nie został rozpoczęty', sectionId: 'sec-session', hard: true })
    checks.push({ ok: !!report.sessionEndAt, label: 'Sesja nie została zakończona (godzina zakończenia)', sectionId: 'sec-session', hard: true })
    if (report.sessionStartAt && report.sessionEndAt) {
      const ms = new Date(report.sessionEndAt) - new Date(report.sessionStartAt)
      checks.push({ ok: ms > 0, label: 'Zakończenie sesji wcześniejsze niż rozpoczęcie', sectionId: 'sec-session', hard: true })
    }
  }
  if (report.type === 'satfat') {
    req(report.header?.client, 'Klient / Zamawiający', 'sec-a')
    req(report.header?.location, 'Lokalizacja', 'sec-a')
    req(report.tests, 'Co najmniej 1 test (sekcja C)', 'sec-c')
  }
  return checks
}

// Ostrzeżenia sensowności (L3, L8) — dane są, ale wyglądają na pomyłkę.
// Nie liczą się do kompletności i nie blokują; pokazujemy je w pytaniu.
function buildWarnings(report) {
  const out = []
  if (report.type === 'service') {
    const mins = minutesBetween(report.visit?.arrival, report.visit?.departure)
    if (mins !== null && mins > VISIT_SANITY_MINUTES) {
      out.push({
        label: `Czas wizyty ${durationLabel(mins)} — czy przyjazd i odjazd nie są zamienione?`,
        sectionId: 'sec-a',
      })
    }
    if (travelKmInvalid(report)) {
      out.push({ label: `Kilometry dojazdu „${report.visit.travelKm}” to nie liczba — nie trafią do PDF-a`, sectionId: 'sec-a' })
    }
  }
  // Audyt v1.29 D1 (decyzja D21): test i odbiór bez wyniku = ostrzeżenie
  // „mimo to", nie brak krytyczny. W PDF wychodzą jako „nie oceniono".
  if (report.type === 'satfat') {
    const tests = Array.isArray(report.tests) ? report.tests : []
    const unrated = tests.filter((t) => !t.status).length
    if (unrated > 0) {
      out.push({ label: `Testy bez wyniku: ${unrated} — w PDF „nie oceniono”`, sectionId: 'sec-c' })
    }
    const noDesc = tests.filter((t) => !String(t.description || '').trim()).length
    if (noDesc > 0) {
      out.push({ label: `Testy bez opisu: ${noDesc}`, sectionId: 'sec-c' })
    }
    if (!report.finalStatus) {
      out.push({ label: 'Status końcowy odbioru nie wybrany — w PDF „nie oceniono”', sectionId: 'sec-e' })
    }
  }
  // D22: zatrzymanie bez powodu (np. okno edycji zamknięte przeładowaniem).
  if (report.type === 'commissioning') {
    const noReason = (report.stops || []).filter((s) => !s.reason).length
    if (noReason > 0) out.push({ label: `Zatrzymania bez powodu: ${noReason}`, sectionId: null })
  }
  return out
}

export function validateReport(report) {
  const checks = buildChecks(report)
  const missing = checks.filter((c) => !c.ok).map(({ label, sectionId, hard }) => ({ label, sectionId, hard }))
  const blocking = missing.filter((m) => m.hard)
  return {
    ok: missing.length === 0,
    missing,
    blocking,
    warnings: buildWarnings(report),
    total: checks.length,
    filled: checks.length - missing.length,
  }
}

// D4 (audyt v1.29, Z32): sekcja może się jeszcze renderować (raport otwarty
// przed chwilą z listy) — próbujemy przez ~2 s, zamiast poddać się od razu.
function scrollTo(sectionId, tries = 20) {
  if (!sectionId) return
  const el = document.getElementById(sectionId)
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  else if (tries > 0) setTimeout(() => scrollTo(sectionId, tries - 1), 100)
}

// „Uzupełnij" poza stroną raportu (lista raportów): sekcja do pokazania czeka
// w sessionStorage, strona raportu odbiera ją po otwarciu (useReportPage).
const FOCUS_KEY = 'suresolutions.focusSection'
export function requestSectionFocus(sectionId) {
  try { sessionStorage.setItem(FOCUS_KEY, sectionId || '') } catch { /* tryb prywatny */ }
}
export function consumeSectionFocus() {
  let id = null
  try { id = sessionStorage.getItem(FOCUS_KEY); sessionStorage.removeItem(FOCUS_KEY) } catch { /* tryb prywatny */ }
  if (id) scrollTo(id)
}

// Helper do uruchomienia walidacji + interakcji UI. Braki krytyczne → okno bez
// możliwości pominięcia; pozostałe braki i ostrzeżenia → confirm „mimo to".
// Wraca true, gdy można kontynuować. `action` — co blokujemy (tekst w oknie).
// `onFix(sectionId)` — co robi „Uzupełnij" (domyślnie przewija do sekcji na tej stronie).
export async function ensureValidOrConfirm(report, confirm, {
  action = 'pobrać raport', proceedLabel = 'Pobierz mimo to', blockedTitle = 'Nie można wysłać raportu',
  onFix = scrollTo,
} = {}) {
  const v = validateReport(report)

  if (v.blocking.length > 0) {
    const list = v.blocking.map((m) => '• ' + m.label).join('\n')
    const fix = await confirm(
      `Bez tych danych raport dla klienta jest niepełny:\n\n${list}\n\nUzupełnij je, żeby ${action}. ` +
      'Podgląd i „Przenieś na inne urządzenie" działają bez tego.',
      { title: blockedTitle, confirmLabel: 'Uzupełnij', cancelLabel: 'Zamknij' },
    )
    if (fix) onFix(v.blocking[0].sectionId)
    return false
  }

  if (v.ok && v.warnings.length === 0) return true

  const parts = []
  if (v.missing.length) parts.push('Brakuje następujących pól:\n\n' + v.missing.map((m) => '• ' + m.label).join('\n'))
  if (v.warnings.length) parts.push('Sprawdź:\n\n' + v.warnings.map((m) => '• ' + m.label).join('\n'))
  const proceed = await confirm(
    `${parts.join('\n\n')}\n\nCzy ${action} mimo to?`,
    {
      title: v.missing.length ? 'Niekompletny raport' : 'Sprawdź raport',
      confirmLabel: proceedLabel,
      cancelLabel: 'Uzupełnij',
    }
  )

  if (!proceed) {
    onFix((v.missing[0] || v.warnings[0])?.sectionId)
    return false
  }
  return true
}
