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
import { travelKmInvalid, lessonPoints } from './reportFields.js'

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

  // Reklamacja — własna, minimalna walidacja (lean form, bez wspólnego nagłówka).
  if (report.type === 'complaint') {
    req(report.header?.projectNumber, 'Numer projektu', 'sec-ident', noNumber)
    req(report.partNo, 'Numer / nazwa części', 'sec-ident')
    req(report.header?.author, 'Zgłaszający', 'sec-ident')
    const hasPhoto = Array.isArray(report.media) && report.media.some((m) => m.kind === 'image')
    checks.push({ ok: hasPhoto, label: 'Co najmniej 1 zdjęcie wady', sectionId: 'sec-photos', hard: false })
    return checks
  }

  // Identyfikator raportu — serwis/uruchomienie/prototyp/SAT-FAT wpisują NUMER
  // PROJEKTU, z którego auto-generuje się numer raportu.
  req(report.header?.projectNumber, 'Numer projektu', 'sec-header', noNumber)
  // Ticket z montażu ma świadomie chudy nagłówek (v1.3): nazwa projektu i maszyna
  // nie są ani wpisywane, ani wymagane — zostają data i autor zgłoszenia.
  const headerFields = report.type === 'lesson'
    ? COMMON_HEADER.filter((c) => c.field === 'header.date' || c.field === 'header.author')
    : COMMON_HEADER
  for (const r of headerFields) req(get(report, r.field), r.label, r.sectionId, !!r.hard)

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
    checks.push({ ok: !!report.sessionStartAt, label: 'Start sesji nie został rozpoczęty', sectionId: 'sec-header', hard: true })
    checks.push({ ok: !!report.sessionEndAt, label: 'Sesja nie została zakończona (godzina zakończenia)', sectionId: 'sec-header', hard: true })
    if (report.sessionStartAt && report.sessionEndAt) {
      const ms = new Date(report.sessionEndAt) - new Date(report.sessionStartAt)
      checks.push({ ok: ms > 0, label: 'Zakończenie sesji wcześniejsze niż rozpoczęcie', sectionId: 'sec-header', hard: true })
    }
  }
  if (report.type === 'prototype') {
    req(report.info?.component, 'Podzespół testowany', 'sec-a')
    req(report.info?.goal, 'Cel testu', 'sec-a')
    req(report.points, 'Co najmniej 1 punkt kontrolny (sekcja C)', 'sec-c')
  }
  if (report.type === 'satfat') {
    req(report.header?.client, 'Klient / Zamawiający', 'sec-a')
    req(report.header?.location, 'Lokalizacja', 'sec-a')
    req(report.tests, 'Co najmniej 1 test (sekcja C)', 'sec-c')
  }
  if (report.type === 'lesson') {
    // Szybki ticket (v1.21): monter zgłasza, CO jest źle — wymagany jest tylko
    // jeden punkt z opisem albo zdjęciem. Kategoria, skutek i wnioski są
    // opcjonalne: to analiza, którą może dopisać konstrukcja.
    const filled = lessonPoints(report).some((p) => (p.text || '').trim() || (p.media || []).length)
    checks.push({ ok: filled, label: 'Co najmniej 1 punkt z opisem lub zdjęciem', sectionId: 'sec-points', hard: false })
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

function scrollTo(sectionId) {
  if (!sectionId) return
  const el = document.getElementById(sectionId)
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// Helper do uruchomienia walidacji + interakcji UI. Braki krytyczne → okno bez
// możliwości pominięcia; pozostałe braki i ostrzeżenia → confirm „mimo to".
// Wraca true, gdy można kontynuować. `action` — co blokujemy (tekst w oknie).
export async function ensureValidOrConfirm(report, confirm, {
  action = 'pobrać raport', proceedLabel = 'Pobierz mimo to', blockedTitle = 'Nie można wysłać raportu',
} = {}) {
  const v = validateReport(report)

  if (v.blocking.length > 0) {
    const list = v.blocking.map((m) => '• ' + m.label).join('\n')
    const fix = await confirm(
      `Bez tych danych raport dla klienta jest niepełny:\n\n${list}\n\nUzupełnij je, żeby ${action}. ` +
      'Podgląd i „Przenieś na inne urządzenie" działają bez tego.',
      { title: blockedTitle, confirmLabel: 'Uzupełnij', cancelLabel: 'Zamknij' },
    )
    if (fix) scrollTo(v.blocking[0].sectionId)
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
    scrollTo((v.missing[0] || v.warnings[0])?.sectionId)
    return false
  }
  return true
}
