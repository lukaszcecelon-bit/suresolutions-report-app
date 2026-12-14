// Eksport REJESTRU TICKETÓW Z MONTAŻU (Lesson Learned) do XLSX — jeden wiersz
// = jeden PUNKT ticketu (v1.21; wcześniej ticket = jeden opis = jeden wiersz).
// Ticket z kilkoma punktami daje kilka wierszy „LL-… #1”, „#2”, żeby konstrukcja
// rozliczała każdą rzecz osobno. Pola wspólne (projekt, kategoria…) się powtarzają.
// To jest odpowiedź na „kategoryzację": PDF to karta pojedynczego ticketu, a ten
// arkusz to filtrowalna baza — sortowanie/filtry/tabela przestawna w Excelu lub
// Power BI. SheetJS (xlsx) ładowany LENIWIE (ciężki) — dopiero przy eksporcie.
import { LESSON_SEVERITIES } from './settings.js'
import { reportClient, partNosLabel, lessonPoints } from './reportFields.js'
import { todayLocal, localDateOf } from './time.js'

const SEV_LABEL = Object.fromEntries(LESSON_SEVERITIES.map((s) => [s.key, s.label]))

// Liczba zdjęć punktu — przydatna kolumna w rejestrze.
const countPhotos = (p) => (p?.media || []).filter((m) => m?.kind === 'image').length

// Wiersze rejestru: ticket × punkt. `r` = ticket, `p` = punkt (pusty obiekt,
// gdy ticket nie ma jeszcze żadnego punktu — szkic też ma być w rejestrze).
function rowsOf(report) {
  const pts = lessonPoints(report)
  if (pts.length === 0) return [{ r: report, p: {}, n: 0, total: 0 }]
  return pts.map((p, i) => ({ r: report, p, n: i + 1, total: pts.length }))
}

// Kolejność i nagłówki kolumn arkusza. Klucz = nagłówek widoczny w Excelu.
// Projekt/Klient/Maszyna zostają dla ticketów sprzed v1.3 — od okrojenia
// nagłówka nowe wpisy mają tu pusto (konwencja: puste = „nie dotyczy").
const COLUMNS = [
  { key: 'Numer',         width: 20, get: ({ r, n, total }) => (r.header?.reportNumber || '') + (total > 1 ? ` #${n}` : '') },
  { key: 'Data',          width: 11, get: ({ r }) => r.header?.date || '' },
  { key: 'Nr projektu',   width: 12, get: ({ r }) => r.header?.projectNumber || '' },
  { key: 'Numery części', width: 22, get: ({ r }) => partNosLabel(r) },
  { key: 'Projekt',       width: 22, get: ({ r }) => r.header?.projectName || '' },
  { key: 'Klient',        width: 18, get: ({ r }) => reportClient(r) },
  { key: 'Maszyna',       width: 20, get: ({ r }) => r.header?.machineName || '' },
  { key: 'Nr rysunku',    width: 14, get: ({ r }) => r.drawingNo || '' },
  { key: 'Etap wykrycia', width: 14, get: ({ r }) => r.stage || '' },
  { key: 'Kategoria',     width: 18, get: ({ r }) => r.category || '' },
  { key: 'Istotność',     width: 11, get: ({ p }) => SEV_LABEL[p.severity] || '' },
  { key: 'Opis błędu',    width: 45, get: ({ p }) => p.text || '' },
  { key: 'Skutek',        width: 30, get: ({ r }) => r.impact || '' },
  { key: 'Wnioski',       width: 45, get: ({ r }) => (r.lessons || []).map((l) => l.text).filter(Boolean).join(' | ') },
  { key: 'Zdjęcia',       width: 8,  get: ({ p }) => countPhotos(p) },
  { key: 'Autor',         width: 18, get: ({ r }) => r.header?.author || '' },
  { key: 'Status',        width: 11, get: ({ r }) => (r.status === 'completed' ? 'Ukończony' : 'Roboczy') },
]

// Buduje arkusz XLSX z listy raportów typu 'lesson'. Zwraca { blob, filename, count }.
// Rzuca wyjątkiem, gdy brak ticketów — caller pokazuje toast.
export async function buildLessonRegisterXlsx(reports) {
  const lessons = (reports || [])
    .filter((r) => r.type === 'lesson')
    .sort((a, b) => {
      const da = a.header?.date || localDateOf(a.createdAt || '')
      const db = b.header?.date || localDateOf(b.createdAt || '')
      return da < db ? 1 : da > db ? -1 : 0   // najnowsze na górze
    })

  if (lessons.length === 0) {
    const err = new Error('Brak ticketów z montażu do wyeksportowania')
    err.code = 'EMPTY'
    throw err
  }

  // Interop CJS/ESM: xlsx bywa udostępniany jako namespace ALBO pod .default.
  const mod = await import('xlsx')
  const XLSX = mod.utils ? mod : (mod.default || mod)
  const rows = lessons.flatMap(rowsOf).map((row) => {
    const o = {}
    for (const c of COLUMNS) o[c.key] = c.get(row)
    return o
  })

  const ws = XLSX.utils.json_to_sheet(rows, { header: COLUMNS.map((c) => c.key) })
  ws['!cols'] = COLUMNS.map((c) => ({ wch: c.width }))
  // Autofiltr na całym zakresie — od razu klikalne filtry w Excelu.
  if (ws['!ref']) ws['!autofilter'] = { ref: ws['!ref'] }

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Tickety z montażu')

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const date = todayLocal()
  return { blob, filename: `rejestr-ticketow_${date}.xlsx`, count: lessons.length }
}
