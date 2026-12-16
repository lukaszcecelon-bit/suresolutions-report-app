import { useMemo } from 'react'
import Header from '../common/Header.jsx'
import MediaUploader from '../common/MediaUploader.jsx'
import ToggleGroup from '../common/ToggleGroup.jsx'
import SectionNav from '../common/SectionNav.jsx'
import EmptyState from '../common/EmptyState.jsx'
import ReportTopBar from '../common/ReportTopBar.jsx'
import SortableList from '../common/SortableList.jsx'
import ReportActionBar, { LockBanner } from '../common/ReportActionBar.jsx'
import NotesList from '../common/NotesList.jsx'
import SectionCard from '../common/SectionCard.jsx'
import { ListItemCard, AddButton } from '../common/ListItemCard.jsx'
import ClientLocationFields from '../common/ClientLocationFields.jsx'
import { MicTextarea, MicInput } from '../common/VoiceMic.jsx'
import SuggestInput from '../common/SuggestInput.jsx'
import { suggestTravelKm, suggestPartNames, suggestPartCatalogNos } from '../../utils/suggestions.js'
import { newId } from '../../utils/storage.js'
import { computeReportNumber } from '../../utils/reportNumber.js'
import { nowHHMM, durationBetweenLabel, todayLocal, minutesBetween, VISIT_SANITY_MINUTES } from '../../utils/time.js'
import { travelKmLabel, travelKmInvalid } from '../../utils/reportFields.js'
import { getDefaultAuthor, getDefaultRole, ROLE_OPTIONS } from '../../utils/settings.js'
import { useReportPage } from '../../utils/useReportPage.js'
import { useReportState, useListField, resolveUpdate } from '../../utils/useReportForm.js'
import { buildServicePackage, buildServicePdf } from '../../utils/pdfGenerator.js'

const PRIORITY_ITEMS = [
  { key: 'urgent',  label: 'Pilne',      icon: '🔴', activeClass: 'bg-red-100 text-red-700 border-red-400 font-semibold dark:bg-red-900/40 dark:text-red-200 dark:border-red-500/50' },
  { key: 'planned', label: 'Planowe',    icon: '🟡', activeClass: 'bg-amber-100 text-amber-800 border-amber-400 font-semibold dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-500/50' },
  { key: 'watch',   label: 'Obserwacja', icon: '🟢', activeClass: 'bg-emerald-100 text-emerald-700 border-emerald-400 font-semibold dark:bg-emerald-900/40 dark:text-emerald-200 dark:border-emerald-500/50' },
]

// Statusy wizyty (klucze zachowane dla kompatybilności danych, etykiety nowe).
const STATUS_ITEMS = [
  { key: 'completed', label: 'Zakończono (maszyna działa)',        icon: '✓',  activeClass: 'bg-emerald-600 text-white border-transparent' },
  { key: 'followup',  label: 'Wymaga spotkania / dalszych działań', icon: '⏳', activeClass: 'bg-amber-500 text-white border-transparent' },
  { key: 'parts',     label: 'Maszyna zatrzymana',                  icon: '🔴', activeClass: 'bg-red-600 text-white border-transparent' },
]

const SECTIONS = [
  { id: 'sec-header',  label: 'Nagłówek' },
  { id: 'sec-a',       label: 'A. Wizyta' },
  { id: 'sec-b',       label: 'B. Czynności' },
  { id: 'sec-c',       label: 'C. Części' },
  { id: 'sec-d',       label: 'D. Obserwacje' },
  { id: 'sec-e',       label: 'E. Rekomendacje' },
  { id: 'sec-f',       label: 'F. Status' },
]

function defaultReport() {
  const now = new Date().toISOString()
  return {
    id: newId(),
    type: 'service',
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    header: {
      projectNumber: '',   // numer projektu (wpisywany)
      reportNumber: '',    // auto: RPT-{projectNumber}-{date}
      projectName: '',
      machineName: '',
      date: todayLocal(),
      author: getDefaultAuthor(),   // domyślny autor z Ustawień (per urządzenie)
      client: '',                   // od v0.52 klient/lokalizacja w header
      location: '',                 // (edytowane w sekcji A — patrz reportFields.js)
    },
    visit: { arrival: '', departure: '', attendees: '', travelKm: '' },
    role: getDefaultRole(),         // domyślna rola z Ustawień
    actions: [],
    parts: [],
    observations: [],       // lista rekordów {id, text, media}
    recommendations: [],    // lista rekordów {id, text, media} (jak obserwacje)
    receivedBy: '',         // kto odebrał prace serwisowe
    visitStatus: 'completed',
  }
}

export default function ServiceReport({ navigate, reportId }) {
  // Migracja string→lista dla observations/recommendations jest centralna
  // (storage.migrateReport, SCHEMA_VERSION 2) — getById zwraca już zmigrowany
  // rekord, więc lokalna kopia była martwa (i mutowała referencję z cache).
  const [report, setReport] = useReportState(reportId, defaultReport)

  // Wspólny szkielet strony raportu: auto-save, paczki, lock ukończonych.
  const page = useReportPage({ report, setReport, buildPackage: buildServicePackage, buildPdf: buildServicePdf })
  const { confirm, locked } = page

  // Źródła autouzupełniania — memoizowane, żeby nie przeliczać całego localStorage
  // przy każdym renderze (a part-suggestions były liczone PER część PER render).
  const kmSug = useMemo(() => suggestTravelKm(report.header.client), [report.header.client])
  const partNameSug = useMemo(() => suggestPartNames(), [])
  const partCatalogSug = useMemo(() => suggestPartCatalogNos(), [])

  // Nagłówek: po każdej zmianie przelicz numer raportu z numeru projektu + daty.
  const updateHeader = (h) => {
    setReport((r) => ({
      ...r,
      header: { ...h, reportNumber: computeReportNumber('RPT', h.projectNumber, h.date, h.reportNumber, r.id) },
    }))
  }
  const updateVisit = (k, v) => setReport((r) => ({ ...r, visit: { ...r.visit, [k]: v } }))
  // Klient i lokalizacja mieszkają w header (v0.52) — zapis idzie przez
  // updateHeader, żeby numer raportu przeliczył się tak samo jak przy resztach.
  const updateHeaderField = (k, v) => updateHeader({ ...report.header, [k]: v })

  // ---- Czynności i elementy do wymiany ----
  const actions = useListField(setReport, 'actions', {
    confirm, removeMessage: 'Usunąć tę czynność?', make: () => ({ description: '', media: [] }),
  })
  const parts = useListField(setReport, 'parts', {
    confirm, removeMessage: 'Usunąć ten element?',
    make: () => ({ name: '', catalogNo: '', qty: '', priority: 'planned', comment: '', media: [] }),
  })

  const totalTime = durationBetweenLabel(report.visit.arrival, report.visit.departure)
  // L3 (v1.12): odjazd przed przyjazdem liczy się jako wizyta przez północ —
  // przy zamienionych godzinach (16:00 → 08:00) wychodziło „16 h" bez słowa.
  const longVisit = (minutesBetween(report.visit.arrival, report.visit.departure) || 0) > VISIT_SANITY_MINUTES
  const kmLabel = travelKmLabel(report)

  return (
    <div className="space-y-4 pb-4">
      <ReportTopBar page={page} report={report} navigate={navigate} />

      <SectionNav sections={SECTIONS} report={report} />

      <LockBanner locked={locked} onUnlock={page.unlock} />

      {/* fieldset disabled = natywna blokada WSZYSTKICH pól/przycisków w środku
          gdy raport jest ukończony. Pasek akcji jest poza — pobieranie działa. */}
      <fieldset disabled={locked} className="space-y-4 min-w-0">

      <div id="sec-header">
        <Header header={report.header} onChange={updateHeader} reportType="service" />
      </div>

      <div id="sec-a" className="card">
        <h3 className="section-title">A. Dane wizyty</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <ClientLocationFields header={report.header} onChange={updateHeaderField}
            clientLabel="Nazwa klienta" locationLabel="Lokalizacja / adres obiektu" />
          <div className="min-w-0">
            <label className="field-label">Rola</label>
            <select
              className="field-input"
              value={report.role || ''}
              onChange={(e) => setReport((r) => ({ ...r, role: e.target.value }))}
            >
              <option value="">— wybierz —</option>
              {ROLE_OPTIONS.map((ro) => <option key={ro} value={ro}>{ro}</option>)}
            </select>
          </div>
          <div className="min-w-0">
            <label className="field-label">Liczba osób obecnych na serwisie</label>
            <input type="number" inputMode="numeric" min="0" className="field-input"
              placeholder="np. 3"
              value={report.visit.attendees ?? ''}
              onChange={(e) => updateVisit('attendees', e.target.value)} />
          </div>
          <div className="min-w-0">
            <label className="field-label">Godzina przyjazdu</label>
            <div className="flex gap-2">
              <input type="time" className="field-input flex-1 min-w-0"
                value={report.visit.arrival}
                onChange={(e) => updateVisit('arrival', e.target.value)} />
              <button type="button" onClick={() => updateVisit('arrival', nowHHMM())}
                className="btn-sm bg-white text-sure-dark border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600 dark:hover:bg-gray-600 shrink-0 whitespace-nowrap"
                title="Wstaw aktualną godzinę">⏱ Teraz</button>
            </div>
          </div>
          <div className="min-w-0">
            <label className="field-label">Godzina odjazdu</label>
            <div className="flex gap-2">
              <input type="time" className="field-input flex-1 min-w-0"
                value={report.visit.departure}
                onChange={(e) => updateVisit('departure', e.target.value)} />
              <button type="button" onClick={() => updateVisit('departure', nowHHMM())}
                className="btn-sm bg-white text-sure-dark border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600 dark:hover:bg-gray-600 shrink-0 whitespace-nowrap"
                title="Wstaw aktualną godzinę">⏱ Teraz</button>
            </div>
          </div>
          {/* Kilometry dojazdu (v0.53). Świadomie POLE, nie suwak: wartość idzie
              do rozliczenia, więc musi być dokładna co do kilometra, a suwak od
              0 do kilkuset km daje na telefonie błąd rzędu ±10 km. Wygodę robią
              chipy z historii — dystans do danego klienta jest stały. */}
          <div className="min-w-0">
            <label className="field-label" htmlFor="visit-travel-km">Kilometry dojazdu (w obie strony)</label>
            {/* L8 (v1.12): pole tekstowe z klawiaturą liczbową — type="number"
                gubił „12,5" z polskiej klawiatury (wartość pusta), a minus
                przechodził. Wpisywać da się tylko cyfry i separator dziesiętny. */}
            <SuggestInput id="visit-travel-km" type="text" inputMode="decimal"
              className="field-input"
              placeholder="np. 128"
              suggestions={kmSug}
              value={report.visit.travelKm ?? ''}
              onChange={(e) => updateVisit('travelKm', e.target.value.replace(/[^\d.,]/g, ''))} />
          </div>
        </div>
        {(totalTime || kmLabel) && (
          <div className="mt-3 text-sm text-gray-600 dark:text-gray-300">
            {totalTime && (
              <>Łączny czas wizyty: <strong className="text-sure-dark dark:text-gray-100">{totalTime}</strong></>
            )}
            {totalTime && kmLabel && <span className="mx-2 text-gray-400 dark:text-gray-500">·</span>}
            {kmLabel && (
              <>Dojazd: <strong className="text-sure-dark dark:text-gray-100">{kmLabel}</strong></>
            )}
            {longVisit && (
              <span className="block mt-1 text-amber-600 dark:text-amber-400">
                Wizyta dłuższa niż 14 h — sprawdź, czy przyjazd i odjazd nie są zamienione.
              </span>
            )}
          </div>
        )}
        {travelKmInvalid(report) && (
          <p className="mt-2 text-sm text-amber-600 dark:text-amber-400">
            Kilometry dojazdu: „{report.visit.travelKm}” to nie jest liczba — nie trafią do PDF-a.
          </p>
        )}
      </div>

      <SectionCard id="sec-b" title="B. Wykonane czynności" count={report.actions.length}>
        <div className="space-y-3">
          {report.actions.length === 0 ? (
            <EmptyState
              icon="🛠️"
              title="Brak czynności"
              hint={'Kliknij „+ Dodaj czynność" poniżej aby dodać pierwszą. Po dodaniu możesz przeciągać ≡ aby zmieniać kolejność.'}
            />
          ) : (
          <SortableList items={report.actions} onReorder={actions.reorder} getId={(a) => a.id}>
            {(a, dragHandle, i) => (
            <ListItemCard index={i} dragHandle={dragHandle}
              summary={a.description} fallback="Nowa czynność"
              onRemove={() => actions.remove(a.id)} removeLabel="Usuń czynność">
              <MicTextarea
                placeholder="Opis czynności…"
                value={a.description}
                onChange={(e) => actions.update(a.id, { description: e.target.value })}
              />
              <div>
                <label className="field-label">Zdjęcia (opcjonalne)</label>
                <MediaUploader
                  photoOnly
                  media={a.media || []}
                  onChange={(v) => actions.updateMedia(a.id, v)}
                />
              </div>
            </ListItemCard>
            )}
          </SortableList>
          )}
        </div>
        <AddButton onClick={actions.add}>+ Dodaj czynność</AddButton>
      </SectionCard>

      <SectionCard id="sec-c" title="C. Elementy do wymiany / uwagi" count={report.parts.length}>
        <div className="space-y-3">
          {report.parts.length === 0 ? (
            <EmptyState
              icon="🔩"
              title="Brak elementów"
              hint="Dodaj części wymagające wymiany lub punkty wymagające obserwacji. ≡ pozwala zmieniać kolejność."
            />
          ) : (
          <SortableList items={report.parts} onReorder={parts.reorder} getId={(p) => p.id}>
            {(p, dragHandle, i) => (
            <ListItemCard index={i} dragHandle={dragHandle}
              onRemove={() => parts.remove(p.id)} removeLabel="Usuń element"
              head={<SuggestInput type="text" className="field-input flex-1 min-w-0"
                  placeholder="Nazwa elementu"
                  suggestions={partNameSug}
                  value={p.name}
                  onChange={(e) => parts.update(p.id, { name: e.target.value })} />}>
              {/* Ilość obok numeru katalogowego — bez niej Pareto zużycia części
                  liczyło tylko wystąpienia, nie sztuki (v0.52). */}
              <div className="flex gap-2">
                <SuggestInput type="text" className="field-input flex-1 min-w-0"
                  placeholder="Numer katalogowy (opcjonalny)"
                  suggestions={partCatalogSug}
                  value={p.catalogNo}
                  onChange={(e) => parts.update(p.id, { catalogNo: e.target.value })} />
                <input type="number" inputMode="numeric" min="0" step="1"
                  className="field-input w-20 shrink-0"
                  placeholder="Szt."
                  title="Ilość (sztuki)"
                  aria-label="Ilość sztuk"
                  value={p.qty ?? ''}
                  onChange={(e) => parts.update(p.id, { qty: e.target.value })} />
              </div>
              <ToggleGroup
                size="sm"
                items={PRIORITY_ITEMS}
                value={p.priority}
                onChange={(k) => parts.update(p.id, { priority: k })}
              />
              <MicInput type="text" className="field-input"
                placeholder="Komentarz (opcjonalny)"
                value={p.comment}
                onChange={(e) => parts.update(p.id, { comment: e.target.value })} />
              <div>
                <label className="field-label">Zdjęcia (opcjonalne)</label>
                <MediaUploader
                  photoOnly
                  media={p.media || []}
                  onChange={(v) => parts.updateMedia(p.id, v)}
                />
              </div>
            </ListItemCard>
            )}
          </SortableList>
          )}
        </div>
        <AddButton onClick={parts.add}>+ Dodaj element</AddButton>
      </SectionCard>

      <SectionCard id="sec-d" title="D. Obserwacje własne" count={report.observations.length}>
        <NotesList
          items={report.observations}
          onChange={(v) => setReport((r) => ({ ...r, observations: resolveUpdate(v, r.observations || []) }))}
          confirm={confirm}
          addLabel="+ Dodaj obserwację"
          placeholder="Co zauważyłeś podczas wizyty?"
          emptyIcon="👁️"
          emptyTitle="Brak obserwacji"
          emptyHint={'Kliknij „+ Dodaj obserwację" poniżej. Każda obserwacja to osobny wpis — możesz dodać zdjęcie i zmieniać kolejność (≡).'}
          removeConfirm="Usunąć tę obserwację?"
          newItemLabel="Nowa obserwacja"
        />
      </SectionCard>

      <SectionCard id="sec-e" title="E. Rekomendacje" count={report.recommendations.length}>
        <NotesList
          items={report.recommendations}
          onChange={(v) => setReport((r) => ({ ...r, recommendations: resolveUpdate(v, r.recommendations || []) }))}
          confirm={confirm}
          addLabel="+ Dodaj rekomendację"
          placeholder="Co rekomendujesz klientowi / dalsze kroki…"
          emptyIcon="💡"
          emptyTitle="Brak rekomendacji"
          emptyHint={'Kliknij „+ Dodaj rekomendację" poniżej. Każda rekomendacja to osobny wpis.'}
          removeConfirm="Usunąć tę rekomendację?"
          newItemLabel="Nowa rekomendacja"
        />
      </SectionCard>

      <div id="sec-f" className="card">
        <h3 className="section-title">F. Status wizyty</h3>
        <ToggleGroup
          items={STATUS_ITEMS}
          value={report.visitStatus}
          onChange={(k) => setReport((r) => ({ ...r, visitStatus: k }))}
        />
        <div className="mt-4 min-w-0">
          <label className="field-label">Odbiór prac — osoba (kto odebrał)</label>
          <input
            type="text"
            className="field-input"
            placeholder="Imię i nazwisko / stanowisko osoby odbierającej"
            value={report.receivedBy || ''}
            onChange={(e) => setReport((r) => ({ ...r, receivedBy: e.target.value }))}
          />
        </div>
      </div>

      </fieldset>

      <ReportActionBar page={page} status={report.status} navigate={navigate} />
    </div>
  )
}
