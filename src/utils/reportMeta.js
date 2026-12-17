// Wspólne metadane typów raportów + strefa (v0.42).
// Jedno źródło prawdy dla Start / Raporty / NewReport — wcześniej
// TYPE_LABELS i TYPE_ICONS były powielone w Home.jsx i NewReport.jsx.
//
// v1.24 (człowiek 2026-12-16, decyzja ostateczna): usunięte moduły testów
// prototypu, ticketu z montażu i reklamacji — zostały trzy typy „dla klienta”.
// Raporty usuniętych typów, które leżą jeszcze w pamięci urządzenia, NIE są
// kasowane: nie widać ich na listach, ale jadą w pełnym backupie (nic nie ginie
// bez decyzji człowieka). Import paczki pomija je z komunikatem.

export const TYPE_LABELS = {
  commissioning: 'Uruchomienie / obserwacja maszyny',
  service: 'Serwis na obiekcie',
  satfat: 'SAT / FAT — odbiór maszyny',
}

// Typy usunięte w v1.24 — nazwy tylko do komunikatów (import, pomoc).
export const REMOVED_TYPE_LABELS = {
  prototype: 'Testy prototypu',
  lesson: 'Ticket z montażu',
  complaint: 'Reklamacja',
}

// Czy raport jest typu, który aplikacja jeszcze obsługuje (listy, statystyki).
export function isActiveType(r) {
  return !!r && Object.prototype.hasOwnProperty.call(TYPE_LABELS, r.type)
}

// Trwająca sesja uruchomienia (E6, audyt v1.29, v1.37): 'running' (maszyna
// pracuje), 'stopped' (trwa zatrzymanie) albo null. Karty Startu i listy
// pokazują ją osobnym znacznikiem, a Start przypina ją na górze „Wróć do pracy".
// P14 (v1.40): zatrzymanie z zapisanym „Maszyna ruszyła" (`activeStop.endAt`)
// czeka już tylko na opis — maszyna pracuje, więc 'running', nie „Postój trwa".
export function liveSessionPhase(r) {
  if (r?.type !== 'commissioning') return null
  if (r.phase === 'stopped') return r.activeStop?.endAt ? 'running' : 'stopped'
  return r.phase === 'running' ? 'running' : null
}

// Krótkie etykiety do ciasnych miejsc (skróty „nowy raport" na pulpicie,
// chipy) — pełne TYPE_LABELS są za długie na przycisk szerokości 1/3 ekranu.
export const TYPE_SHORT = {
  commissioning: 'Uruchomienie',
  service: 'Serwis',
  satfat: 'SAT / FAT',
}

export const TYPE_ICONS = {
  commissioning: '▶',
  service: '🔧',
  satfat: '📋',
}

export const CATEGORIES = [
  {
    key: 'client',
    label: 'Dla klienta',
    icon: '🏢',
    desc: 'Dokumenty, które trafiają do klienta',
    types: ['service', 'satfat', 'commissioning'],
  },
]

export function typeCategory(type) {
  return CATEGORIES.find((c) => c.types.includes(type))?.key || ''
}

// === Słowniki wartości pól: klucz zapisany w danych → etykieta ===
// Dodane w v0.52 dla eksportu analitycznego: arkusz musi nazywać wartości tak
// samo jak formularz, a jednocześnie wieźć surowy klucz (etykiety się zmieniają,
// klucze nie). UWAGA: moduły PDF trzymają własne mapy klucz→BADGE (etykieta +
// kolor) — przy zmianie NAZWY zaktualizuj też odpowiedni plik w utils/pdf/.
export const VISIT_STATUS_LABELS = {
  completed: 'Zakończono (maszyna działa)',
  followup: 'Wymaga spotkania / dalszych działań',
  parts: 'Maszyna zatrzymana',
}
export const PART_PRIORITY_LABELS = { urgent: 'Pilne', planned: 'Planowe', watch: 'Obserwacja' }
export const TEST_STATUS_LABELS = { pass: 'Zaliczony', fail: 'Niezaliczony', conditional: 'Warunkowo', na: 'N/A' }
export const PUNCH_PRIORITY_LABELS = { critical: 'Krytyczne', major: 'Istotne', minor: 'Drobne' }
export const SATFAT_FINAL_LABELS = {
  accepted: 'Zaakceptowano',
  conditional: 'Zaakceptowano warunkowo',
  rejected: 'Odrzucono',
}
export const STATUS_LABELS = { draft: 'Roboczy', completed: 'Ukończony' }

// Akcent strefy na kartach listy (kolor lewej krawędzi).
export const CATEGORY_ACCENT = {
  client: 'border-l-4 border-l-sure-blue',
}
