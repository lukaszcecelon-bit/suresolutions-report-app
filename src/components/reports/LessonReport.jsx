import { useMemo, useState } from 'react'
import Header from '../common/Header.jsx'
import MediaUploader from '../common/MediaUploader.jsx'
import ToggleGroup from '../common/ToggleGroup.jsx'
import SectionNav from '../common/SectionNav.jsx'
import ReportTopBar from '../common/ReportTopBar.jsx'
import ReportActionBar, { LockBanner } from '../common/ReportActionBar.jsx'
import NotesList from '../common/NotesList.jsx'
import { MicTextarea } from '../common/VoiceMic.jsx'
import SuggestInput from '../common/SuggestInput.jsx'
import { suggestPartCatalogNos, suggestProjectNumbers } from '../../utils/suggestions.js'
import { lessonPoints } from '../../utils/reportFields.js'
import { getById, newId } from '../../utils/storage.js'
import { computeReportNumber } from '../../utils/reportNumber.js'
import { getDefaultAuthor, getLessonCategories, LESSON_STAGES } from '../../utils/settings.js'
import { useReportPage } from '../../utils/useReportPage.js'
import { buildLessonPackage, buildLessonPdf } from '../../utils/pdfGenerator.js'
import { todayLocal } from '../../utils/time.js'

// Istotność błędu (klucz zapisywany w danych; kolory jak w reszcie apki).
const SEVERITY_ITEMS = [
  { key: 'critical', label: 'Krytyczny', icon: '🔴', activeClass: 'bg-red-100 text-red-700 border-red-400 font-semibold dark:bg-red-900/40 dark:text-red-200 dark:border-red-500/50' },
  { key: 'major',    label: 'Poważny',   icon: '🟠', activeClass: 'bg-amber-100 text-amber-800 border-amber-400 font-semibold dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-500/50' },
  { key: 'minor',    label: 'Drobny',    icon: '⚪', activeClass: 'bg-gray-200 text-gray-700 border-gray-400 font-semibold dark:bg-gray-600 dark:text-gray-100 dark:border-gray-400/50' },
]

// Szybki ticket (v1.21): nagłówek → punkty → zwinięte szczegóły. Monter na hali
// zgłasza, CO jest źle (zdjęcie + opis głosem + istotność), a klasyfikację,
// skutek i wnioski może dopisać konstrukcja — dlatego są opcjonalne i schowane.
const SECTIONS = [
  { id: 'sec-header', label: 'Nagłówek' },
  { id: 'sec-points', label: 'Punkty' },
  { id: 'sec-more',   label: 'Szczegóły' },
]

const newPoint = () => ({ id: newId(), text: '', media: [], severity: '' })

const todayISO = todayLocal
const nowISO = () => new Date().toISOString()

function defaultReport() {
  return {
    id: newId(),
    type: 'lesson',
    status: 'draft',
    createdAt: nowISO(),
    updatedAt: nowISO(),
    header: {
      projectNumber: '',   // numer projektu (wpisywany)
      reportNumber: '',    // auto: LL-{projectNumber}-{date}
      projectName: '',
      machineName: '',
      date: todayISO(),
      author: getDefaultAuthor(),
    },
    partNos: [],        // numery części, których dotyczy ticket — [{id, no}]
    drawingNo: '',      // nr rysunku / DTR (opcjonalny)
    stage: 'Montaż',    // etap, na którym wykryto błąd (ticket z montażu → domyślnie Montaż)
    category: '',       // kategoria błędu (klasyfikacja rejestru)
    points: [newPoint()], // punkty do poprawy (v1.21) — {id, text, media, severity}
    // problem / problemMedia / severity — format sprzed v1.21 (jeden opis);
    // czyta je lessonPoints(), pierwsza edycja punktów przepisuje je na punkt.
    impact: '',         // skutek / wpływ
    lessons: [],        // wnioski/rekomendacje — rekordy {id, text, media}
  }
}

export default function LessonReport({ navigate, reportId }) {
  const [report, setReport] = useState(() => {
    if (reportId) {
      const existing = getById(reportId)
      if (existing) return existing
    }
    return defaultReport()
  })

  const page = useReportPage({ report, setReport, buildPackage: buildLessonPackage, buildPdf: buildLessonPdf })
  const { confirm, locked } = page

  const categories = useMemo(() => [...getLessonCategories(), 'Inne'], [])

  // Nagłówek: po każdej zmianie przelicz numer raportu z numeru projektu + daty.
  const updateHeader = (h) => {
    setReport((r) => ({
      ...r,
      header: { ...h, reportNumber: computeReportNumber('LL', h.projectNumber, h.date, h.reportNumber, r.id) },
    }))
  }
  const setField = (k, v) => setReport((r) => ({ ...r, [k]: v }))

  // Numery części, których dotyczy ticket (v1.3) — lista, bo jedno zgłoszenie z
  // montażu potrafi obejmować kilka pozycji. Rekordy z `id`, nie same stringi:
  // przy usuwaniu ze środka listy klucz po indeksie przenosiłby wartości między
  // polami. Podpowiedzi z numerów katalogowych używanych w serwisie i reklamacjach.
  // Operacje na liście idą przez updater `setReport((r) => …)`, a NIE przez
  // `partNos` z domknięcia — dwa szybkie tapnięcia „+ Dodaj" trafiają w ten sam
  // render i wersja z domknięciem dawała jeden wiersz zamiast dwóch.
  const partNoSug = useMemo(() => suggestPartCatalogNos(), [])
  const partNos = report.partNos || []
  const addPartNo = () => setReport((r) => ({ ...r, partNos: [...(r.partNos || []), { id: newId(), no: '' }] }))
  const updatePartNo = (id, no) => setReport((r) => ({
    ...r, partNos: (r.partNos || []).map((p) => (p.id === id ? { ...p, no } : p)),
  }))
  const removePartNo = (id) => setReport((r) => ({
    ...r, partNos: (r.partNos || []).filter((p) => p.id !== id),
  }))

  // Punkty (v1.21). Stary ticket bez `points` pokazuje swój opis jako punkt
  // (lessonPoints); pierwsza zmiana zapisuje listę i czyści stare pola — bez
  // przepisywania danych przy samym otwarciu (ukończony ticket zostaje nietknięty).
  const points = lessonPoints(report)
  const setPoints = (fn) => setReport((r) => ({
    ...r, points: fn(lessonPoints(r)), problem: '', problemMedia: [], severity: '',
  }))
  const updatePoint = (id, patch) => setPoints((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)))
  const addPoint = () => setPoints((list) => [...list, newPoint()])
  const removePoint = async (p) => {
    const hasContent = (p.text || '').trim() || (p.media || []).length
    if (hasContent && !(await confirm('Usunąć ten punkt razem z opisem i zdjęciami?', { title: 'Usuń punkt', confirmLabel: 'Usuń' }))) return
    setPoints((list) => list.filter((x) => x.id !== p.id))
  }

  // Ostatnie numery projektów jako przyciski — na hali szybciej niż pisanie.
  const recentProjects = useMemo(() => suggestProjectNumbers().slice(0, 3), [])

  // Szczegóły rozwinięte, gdy coś w nich już jest (np. starsze, pełne tickety).
  // Liczone RAZ przy otwarciu — inaczej wyczyszczenie pola zwijałoby sekcję
  // pod palcem.
  const [hasDetails] = useState(() => !!(report.drawingNo || report.category || (report.impact || '').trim() ||
    (report.lessons || []).length || (report.stage && report.stage !== 'Montaż')))

  return (
    <div className="space-y-4 pb-4">
      <ReportTopBar page={page} report={report} navigate={navigate} />

      <SectionNav sections={SECTIONS} report={report} />

      <LockBanner locked={locked} onUnlock={page.unlock} />

      <fieldset disabled={locked} className="space-y-4 min-w-0">

      <div id="sec-header">
        {/* Chudy nagłówek (v1.3): numer projektu + opcjonalne numery części.
            Bez nazwy projektu, maszyny i klienta — ticket zgłasza się w biegu na
            hali, a te dane i tak wynikają z numeru projektu. */}
        <Header
          header={report.header}
          onChange={updateHeader}
          reportType="lesson"
          requiredFields={['reportNumber', 'date', 'author']}
          showProject={false}
          showMachine={false}
          extra={(
            <div className="min-w-0 space-y-3">
              {!report.header.projectNumber && recentProjects.length > 0 && (
                <div>
                  <span className="text-xs text-gray-500 dark:text-gray-400 mr-2">Ostatnie projekty:</span>
                  {recentProjects.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => updateHeader({ ...report.header, projectNumber: n })}
                      className="btn-sm mr-2 mb-1 bg-white text-sure-dark border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600"
                    >{n}</button>
                  ))}
                </div>
              )}
              <div className="min-w-0">
              <label className="field-label">Numery części (opcjonalnie)</label>
              {partNos.length === 0 && (
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
                  Dodaj, jeśli ticket dotyczy konkretnych pozycji.
                </p>
              )}
              {partNos.map((p) => (
                <div key={p.id} className="flex gap-2 mb-2">
                  <SuggestInput
                    type="text"
                    className="field-input flex-1 min-w-0"
                    placeholder="np. 25-104-03"
                    suggestions={partNoSug}
                    value={p.no}
                    onChange={(e) => updatePartNo(p.id, e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => removePartNo(p.id)}
                    className="btn-icon bg-red-600 hover:bg-red-700 focus:ring-red-500/40 shrink-0"
                    aria-label="Usuń numer części"
                  >✕</button>
                </div>
              ))}
              <button
                type="button"
                onClick={addPartNo}
                className="btn-sm w-full bg-white text-sure-dark border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600 dark:hover:bg-gray-600"
              >
                + Dodaj numer części
              </button>
              </div>
            </div>
          )}
        />
      </div>

      <div id="sec-points" className="card">
        <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-100 dark:border-gray-700">
          <h3 className="text-lg font-semibold text-sure-dark dark:text-gray-100 mb-0">Co jest do poprawy?</h3>
          <span className="text-xs text-gray-500 dark:text-gray-400">{points.length}</span>
        </div>
        <div className="space-y-4">
          {points.map((p, i) => (
            <div key={p.id} className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 space-y-3" data-testid="lesson-point">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sure-dark dark:text-gray-100">Punkt {i + 1}</span>
                {points.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removePoint(p)}
                    className="btn-icon bg-red-600 hover:bg-red-700 focus:ring-red-500/40"
                    aria-label={`Usuń punkt ${i + 1}`}
                  >✕</button>
                )}
              </div>
              <MediaUploader
                photoOnly
                media={p.media || []}
                onChange={(m) => updatePoint(p.id, { media: m })}
              />
              <MicTextarea
                placeholder="Co jest źle? Powiedz albo wpisz — np. „otwór pod czujnik 5 mm za nisko”."
                value={p.text}
                onChange={(e) => updatePoint(p.id, { text: e.target.value })}
              />
              <ToggleGroup
                size="sm"
                items={SEVERITY_ITEMS}
                value={p.severity}
                onChange={(k) => updatePoint(p.id, { severity: p.severity === k ? '' : k })}
              />
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={addPoint}
          className="btn-sm w-full mt-3 bg-white text-sure-dark border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600 dark:hover:bg-gray-600"
        >
          + Dodaj kolejny punkt
        </button>
      </div>

      <details id="sec-more" className="card" open={hasDetails}>
        <summary className="cursor-pointer text-lg font-semibold text-sure-dark dark:text-gray-100">
          Więcej szczegółów (opcjonalnie)
        </summary>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 mb-3">
          Etap, rysunek, kategoria, skutek i wnioski — może je uzupełnić konstrukcja.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className="field-label">Etap, na którym wykryto błąd</label>
            <select
              className="field-input"
              value={report.stage || ''}
              onChange={(e) => setField('stage', e.target.value)}
            >
              <option value="">— wybierz —</option>
              {LESSON_STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
          </div>
          <div className="min-w-0">
            <label className="field-label">Nr rysunku / DTR</label>
            <input
              type="text"
              className="field-input"
              placeholder="np. RYS-25-104-03"
              value={report.drawingNo || ''}
              onChange={(e) => setField('drawingNo', e.target.value)}
            />
          </div>
        </div>

        <div className="mt-4 min-w-0">
          <label className="field-label">Kategoria błędu</label>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => {
              const active = report.category === c
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setField('category', active ? '' : c)}
                  className={'btn-sm border ' + (active
                    ? 'bg-sure-blue text-white border-transparent'
                    : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600')}
                >{c}</button>
              )
            })}
          </div>
        </div>

        <div className="mt-4">
          <label className="field-label">Skutek / wpływ</label>
          <MicTextarea
            placeholder="Co ten błąd spowodował? (przestój, przeróbka, opóźnienie, koszt, ryzyko…)"
            value={report.impact}
            onChange={(e) => setField('impact', e.target.value)}
          />
        </div>

        <div className="mt-4">
          <label className="field-label">Wnioski / rekomendacje dla konstrukcji</label>
          <NotesList
            items={report.lessons}
            onChange={(v) => setField('lessons', v)}
            confirm={confirm}
            addLabel="+ Dodaj wniosek"
            placeholder="Co zmienić w projekcie / procesie, żeby błąd się nie powtórzył?"
            emptyIcon="🎓"
            emptyTitle="Brak wniosków"
            emptyHint="Opcjonalne — wnioski może dopisać konstrukcja."
            removeConfirm="Usunąć ten wniosek?"
            newItemLabel="Nowy wniosek"
          />
        </div>
      </details>

      </fieldset>

      <ReportActionBar page={page} status={report.status} navigate={navigate} ticket />
    </div>
  )
}
