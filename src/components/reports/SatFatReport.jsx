import { useMemo } from 'react'
import Header from '../common/Header.jsx'
import MediaUploader from '../common/MediaUploader.jsx'
import ToggleGroup from '../common/ToggleGroup.jsx'
import SectionNav from '../common/SectionNav.jsx'
import EmptyState from '../common/EmptyState.jsx'
import ReportTopBar from '../common/ReportTopBar.jsx'
import SortableList from '../common/SortableList.jsx'
import ReportActionBar, { LockBanner } from '../common/ReportActionBar.jsx'
import { MicTextarea, MicInput } from '../common/VoiceMic.jsx'
import NotesList from '../common/NotesList.jsx'
import SectionCard from '../common/SectionCard.jsx'
import { ListItemCard, AddButton } from '../common/ListItemCard.jsx'
import ClientLocationFields from '../common/ClientLocationFields.jsx'
import { newId } from '../../utils/storage.js'
import { computeReportNumber } from '../../utils/reportNumber.js'
import { nowHHMM, durationBetweenLabel, todayLocal } from '../../utils/time.js'
import { getDefaultAuthor } from '../../utils/settings.js'
import { useReportPage } from '../../utils/useReportPage.js'
import { useReportState, useListField, resolveUpdate } from '../../utils/useReportForm.js'
import { buildSatFatPackage, buildSatFatPdf } from '../../utils/pdfGenerator.js'

// FAT (Factory Acceptance Test) vs SAT (Site Acceptance Test): identyczna
// struktura raportu, tylko inna etykieta i miejsce. Jeden komponent obsługuje oba,
// rozróżnienie idzie przez `report.testType`.
const TEST_TYPE_ITEMS = [
  { key: 'fat', label: 'FAT (u producenta)', icon: '🏭', activeClass: 'bg-sure-blue text-white border-transparent font-semibold' },
  { key: 'sat', label: 'SAT (na obiekcie)',  icon: '🏗️', activeClass: 'bg-sure-blue text-white border-transparent font-semibold' },
]

// Statusy wyniku pojedynczego testu — 4-state. Kolory dobrane mocno
// kontrastowo żeby w pełnym słońcu na placu też było widać który wybrałeś.
const TEST_STATUS_ITEMS = [
  { key: 'pass',        label: 'Zaliczony',    icon: '✓', activeClass: 'bg-emerald-600 text-white border-transparent font-semibold' },
  { key: 'fail',        label: 'Niezaliczony', icon: '✗', activeClass: 'bg-red-600 text-white border-transparent font-semibold' },
  { key: 'conditional', label: 'Warunkowo',    icon: '~', activeClass: 'bg-amber-500 text-white border-transparent font-semibold' },
  { key: 'na',          label: 'N/A',          icon: '—', activeClass: 'bg-gray-500 text-white border-transparent font-semibold' },
]

const PUNCHLIST_PRIORITY_ITEMS = [
  { key: 'critical', label: 'Krytyczne', icon: '🔴', activeClass: 'bg-red-100 text-red-700 border-red-400 font-semibold dark:bg-red-900/40 dark:text-red-200 dark:border-red-500/50' },
  { key: 'major',    label: 'Istotne',   icon: '🟡', activeClass: 'bg-amber-100 text-amber-800 border-amber-400 font-semibold dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-500/50' },
  { key: 'minor',    label: 'Drobne',    icon: '🟢', activeClass: 'bg-emerald-100 text-emerald-700 border-emerald-400 font-semibold dark:bg-emerald-900/40 dark:text-emerald-200 dark:border-emerald-500/50' },
]

const FINAL_STATUS_ITEMS = [
  { key: 'accepted',    label: 'Zaakceptowano',          icon: '✓', activeClass: 'bg-emerald-600 text-white border-transparent font-semibold' },
  { key: 'conditional', label: 'Zaakceptowano warunkowo', icon: '~', activeClass: 'bg-amber-500 text-white border-transparent font-semibold' },
  { key: 'rejected',    label: 'Odrzucono',              icon: '✗', activeClass: 'bg-red-600 text-white border-transparent font-semibold' },
]

const SECTIONS = [
  { id: 'sec-header', label: 'Nagłówek' },
  { id: 'sec-a',      label: 'A. Typ odbioru' },
  { id: 'sec-b',      label: 'B. Uczestnicy' },
  { id: 'sec-c',      label: 'C. Testy' },
  { id: 'sec-d',      label: 'D. Usterki' },
  { id: 'sec-e',      label: 'E. Status' },
  { id: 'sec-f',      label: 'F. Wnioski' },
  { id: 'sec-g',      label: 'G. Podpisy' },
  { id: 'sec-h',      label: 'H. Foto' },
]

// Prefiks numeru zależny od typu odbioru: FAT-… lub SAT-…
const satfatPrefix = (testType) => (testType || 'fat').toUpperCase()

function defaultReport() {
  const now = new Date().toISOString()
  return {
    id: newId(),
    type: 'satfat',
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    header: {
      projectNumber: '',
      reportNumber: '',
      projectName: '',
      machineName: '',
      date: todayLocal(),
      author: getDefaultAuthor(),
      client: '',                  // od v0.52 w header (wspólne dla typów)
      location: '',
    },
    testType: 'fat',
    info: {
      referenceDoc: '',
      startTime: '',               // v0.52 — czas trwania odbioru do analizy
      endTime: '',
    },
    participants: {
      client: [],
      vendor: [],
    },
    tests: [],
    punchlist: [],
    // Audyt v1.29 D1 (decyzja D21): wynik odbioru startuje jako „nie oceniono".
    // Domyślne „Zaakceptowano" dawało pozytywny odbiór bez świadomej decyzji.
    finalStatus: '',
    conclusions: [],   // lista rekordów {id, text, media} (jak w serwisie)
    signatures: {
      clientName: '',
      clientDate: '',
      vendorName: '',
      vendorDate: '',
    },
    media: [],
  }
}

export default function SatFatReport({ navigate, reportId }) {
  const [report, setReport] = useReportState(reportId, defaultReport)

  // Wspólny szkielet strony raportu: auto-save, paczki, lock ukończonych.
  const page = useReportPage({ report, setReport, buildPackage: buildSatFatPackage, buildPdf: buildSatFatPdf })
  const { confirm, locked } = page

  // Numer raportu auto z numeru projektu + daty; prefiks zależny od FAT/SAT.
  // Pusty numer projektu → zachowaj ręczny numer starszych raportów.
  const updateHeader = (h) => setReport((r) => ({
    ...r,
    header: { ...h, reportNumber: computeReportNumber(satfatPrefix(r.testType), h.projectNumber, h.date, h.reportNumber, r.id) },
  }))
  const updateInfo = (k, v) => setReport((r) => ({ ...r, info: { ...r.info, [k]: v } }))
  // Klient/lokalizacja są w header (v0.52) — przez updateHeader, żeby numer
  // raportu przeliczał się identycznie jak przy zmianie projektu/daty.
  const updateHeaderField = (k, v) => updateHeader({ ...report.header, [k]: v })
  const updateSignature = (k, v) => setReport((r) => ({ ...r, signatures: { ...r.signatures, [k]: v } }))

  // ---------- Listy: uczestnicy (klient / wykonawca), testy, usterki ----------
  const participantOps = (side) => useListField(setReport, ['participants', side], {
    confirm, removeMessage: 'Usunąć tę osobę z listy?', make: () => ({ name: '', role: '' }),
  })
  // D21: nowy test bez wyniku („nie oceniono") — wcześniej domyślnie „pass",
  // więc nieprzeklikany test trafiał do PDF jako zaliczony.
  const tests = useListField(setReport, 'tests', {
    confirm, removeMessage: 'Usunąć ten test?',
    make: () => ({ description: '', criterion: '', status: '', notes: '', media: [] }),
  })
  const punch = useListField(setReport, 'punchlist', {
    confirm, removeMessage: 'Usunąć tę usterkę?',
    make: () => ({ description: '', priority: 'major', notes: '', media: [] }),
  })

  // Quick stats for the C section header (memo — nie licz przy każdym klawiszu)
  const { passCount, failCount, condCount, unratedCount } = useMemo(() => ({
    passCount: report.tests.filter((t) => t.status === 'pass').length,
    failCount: report.tests.filter((t) => t.status === 'fail').length,
    condCount: report.tests.filter((t) => t.status === 'conditional').length,
    unratedCount: report.tests.filter((t) => !t.status).length,
  }), [report.tests])

  const typeBadge = report.testType === 'fat'
    ? <span className="text-xs px-2 py-0.5 rounded-full bg-sure-blue/10 text-sure-blue dark:bg-sure-blue/30 dark:text-sky-200 font-semibold">FAT</span>
    : <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-200 font-semibold">SAT</span>

  return (
    <div className="space-y-4 pb-4">
      <ReportTopBar page={page} report={report} navigate={navigate}>
        {typeBadge}
      </ReportTopBar>

      <SectionNav sections={SECTIONS} report={report} />

      <LockBanner locked={locked} onUnlock={page.unlock} />

      {/* fieldset disabled = natywna blokada WSZYSTKICH pól/przycisków w środku
          gdy raport jest ukończony. Pasek akcji jest poza — pobieranie działa. */}
      <fieldset disabled={locked} className="space-y-4 min-w-0">

      <div id="sec-header">
        <Header header={report.header} onChange={updateHeader} reportType="satfat" />
      </div>

      <div id="sec-a" className="card">
        <h3 className="section-title">A. Typ odbioru i kontekst</h3>
        <ToggleGroup
          items={TEST_TYPE_ITEMS}
          value={report.testType}
          onChange={(k) => setReport((r) => ({
            ...r,
            testType: k,
            header: { ...r.header, reportNumber: computeReportNumber(satfatPrefix(k), r.header.projectNumber, r.header.date, r.header.reportNumber, r.id) },
          }))}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
          <ClientLocationFields header={report.header} onChange={updateHeaderField}
            clientLabel="Klient / Zamawiający"
            locationLabel={report.testType === 'fat' ? 'Lokalizacja (fabryka)' : 'Lokalizacja (obiekt)'} />
        </div>
        <div className="mt-3 min-w-0">
          <label className="field-label">Dokument referencyjny / procedura testowa</label>
          <input
            type="text"
            className="field-input"
            placeholder="np. Specyfikacja techniczna v1.2, FAT Protocol PRJ-001"
            value={report.info.referenceDoc}
            onChange={(e) => updateInfo('referenceDoc', e.target.value)}
          />
        </div>
        {/* Godziny odbioru (v0.52) — bez nich nie dało się zmierzyć, ile trwa
            odbiór ani porównać tego między maszynami/projektami. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
          <div className="min-w-0">
            <label className="field-label">Start odbioru</label>
            <div className="flex gap-2">
              <input type="time" className="field-input flex-1 min-w-0"
                value={report.info.startTime || ''}
                onChange={(e) => updateInfo('startTime', e.target.value)} />
              <button type="button" onClick={() => updateInfo('startTime', nowHHMM())}
                className="btn-sm bg-white text-sure-dark border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600 dark:hover:bg-gray-600 shrink-0 whitespace-nowrap"
                title="Wstaw aktualną godzinę">⏱ Teraz</button>
            </div>
          </div>
          <div className="min-w-0">
            <label className="field-label">Koniec odbioru</label>
            <div className="flex gap-2">
              <input type="time" className="field-input flex-1 min-w-0"
                value={report.info.endTime || ''}
                onChange={(e) => updateInfo('endTime', e.target.value)} />
              <button type="button" onClick={() => updateInfo('endTime', nowHHMM())}
                className="btn-sm bg-white text-sure-dark border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600 dark:hover:bg-gray-600 shrink-0 whitespace-nowrap"
                title="Wstaw aktualną godzinę">⏱ Teraz</button>
            </div>
          </div>
        </div>
        {durationBetweenLabel(report.info.startTime, report.info.endTime) && (
          <div className="mt-3 text-sm text-gray-600 dark:text-gray-300">
            Czas odbioru: <strong className="text-sure-dark dark:text-gray-100">{durationBetweenLabel(report.info.startTime, report.info.endTime)}</strong>
          </div>
        )}
      </div>

      <div id="sec-b" className="card">
        <h3 className="section-title">B. Uczestnicy odbioru</h3>

        <ParticipantsList
          title="Strona klienta"
          icon="👥"
          items={report.participants.client}
          ops={participantOps('client')}
        />

        <div className="mt-4">
          <ParticipantsList
            title="Strona wykonawcy (SureSolutions)"
            icon="🔧"
            items={report.participants.vendor}
            ops={participantOps('vendor')}
          />
        </div>
      </div>

      <SectionCard id="sec-c" title="C. Testy odbiorowe" aside={
        <div className="flex items-center gap-2 text-xs">
          {report.tests.length > 0 ? (
            <>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-200 tabular-nums">{passCount} ✓</span>
              {condCount > 0 && <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200 tabular-nums">{condCount} ~</span>}
              {failCount > 0 && <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-200 tabular-nums">{failCount} ✗</span>}
              {unratedCount > 0 && <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300 tabular-nums" title="Testy bez wyniku">{unratedCount} ?</span>}
            </>
          ) : (
            <span className="text-gray-500 dark:text-gray-400">{report.tests.length}</span>
          )}
        </div>
      }>
        <div className="space-y-3">
          {report.tests.length === 0 ? (
            <EmptyState
              icon="🧪"
              title="Brak testów"
              hint={'Kliknij „+ Dodaj test" poniżej. Listę budujesz na bieżąco — opis + kryterium + wynik. Po dodaniu możesz przeciągać ≡ aby zmieniać kolejność.'}
            />
          ) : (
          <SortableList items={report.tests} onReorder={tests.reorder} getId={(t) => t.id}>
            {(t, dragHandle, i) => (
            <ListItemCard index={i} dragHandle={dragHandle}
              summary={t.description} fallback="Nowy test"
              onRemove={() => tests.remove(t.id)} removeLabel="Usuń test">
              <div>
                <label className="field-label">Opis testu / co testowane</label>
                <MicTextarea
                  placeholder="Co testujemy w tym kroku…"
                  value={t.description}
                  onChange={(e) => tests.update(t.id, { description: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Kryterium akceptacji</label>
                <MicInput
                  type="text"
                  className="field-input"
                  placeholder="np. Czujnik zwraca 4-20mA przy 0-100% wypełnienia"
                  value={t.criterion}
                  onChange={(e) => tests.update(t.id, { criterion: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Wynik</label>
                <ToggleGroup
                  size="sm"
                  items={TEST_STATUS_ITEMS}
                  value={t.status}
                  onChange={(k) => tests.update(t.id, { status: k })}
                />
                {!t.status && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">Nie oceniono — wybierz wynik testu.</p>
                )}
              </div>
              <div>
                <label className="field-label">Uwagi (opcjonalnie)</label>
                <MicTextarea
                  placeholder="Co warto odnotować — pomiary, kontekst, dlaczego warunkowo…"
                  value={t.notes}
                  onChange={(e) => tests.update(t.id, { notes: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Media (zdjęcie HMI, pomiar, wideo)</label>
                <MediaUploader
                  media={t.media || []}
                  onChange={(v) => tests.updateMedia(t.id, v)}
                />
              </div>
            </ListItemCard>
            )}
          </SortableList>
          )}
        </div>
        <AddButton onClick={tests.add}>+ Dodaj test</AddButton>
      </SectionCard>

      <SectionCard id="sec-d" title="D. Lista usterek (punchlist)" count={report.punchlist.length}>
        <div className="space-y-3">
          {report.punchlist.length === 0 ? (
            <EmptyState
              icon="📝"
              title="Brak usterek"
              hint="Dodawaj uwagi do naprawy/uzupełnienia przed finalnym odbiorem (krytyczne / istotne / drobne)."
            />
          ) : (
          <SortableList
            items={report.punchlist}
            onReorder={punch.reorder}
            getId={(p) => p.id}
          >
            {(p, dragHandle, i) => (
            <ListItemCard index={i} dragHandle={dragHandle}
              onRemove={() => punch.remove(p.id)} removeLabel="Usuń usterkę"
              head={<input
                  type="text"
                  className="field-input flex-1 min-w-0"
                  placeholder="Krótki opis usterki"
                  value={p.description}
                  onChange={(e) => punch.update(p.id, { description: e.target.value })}
                />}>
              <ToggleGroup
                size="sm"
                items={PUNCHLIST_PRIORITY_ITEMS}
                value={p.priority}
                onChange={(k) => punch.update(p.id, { priority: k })}
              />
              <input
                type="text"
                className="field-input"
                placeholder="Dodatkowe uwagi (opcjonalne)"
                value={p.notes}
                onChange={(e) => punch.update(p.id, { notes: e.target.value })}
              />
              <div>
                <label className="field-label">Media (zdjęcie usterki, wideo)</label>
                <MediaUploader
                  media={p.media || []}
                  onChange={(v) => punch.updateMedia(p.id, v)}
                />
              </div>
            </ListItemCard>
            )}
          </SortableList>
          )}
        </div>
        <AddButton onClick={punch.add}>+ Dodaj usterkę</AddButton>
      </SectionCard>

      <div id="sec-e" className="card">
        <h3 className="section-title">E. Status końcowy odbioru</h3>
        <ToggleGroup
          items={FINAL_STATUS_ITEMS}
          value={report.finalStatus}
          onChange={(k) => setReport((r) => ({ ...r, finalStatus: k }))}
        />
        {!report.finalStatus && (
          <p className="text-sm text-amber-600 dark:text-amber-400 mt-2">Nie oceniono — wybierz status końcowy odbioru.</p>
        )}
      </div>

      <SectionCard id="sec-f" title="F. Wnioski i komentarze ogólne" count={(report.conclusions || []).length}>
        <NotesList
          items={report.conclusions}
          onChange={(v) => setReport((r) => ({ ...r, conclusions: resolveUpdate(v, r.conclusions || []) }))}
          confirm={confirm}
          addLabel="+ Dodaj wniosek / komentarz"
          placeholder="Podsumowanie odbioru — kluczowe ustalenia, dalsze kroki, harmonogram…"
          emptyIcon="💡"
          emptyTitle="Brak wniosków"
          emptyHint={'Kliknij „+ Dodaj wniosek / komentarz" poniżej. Każdy wpis jest osobny.'}
          removeConfirm="Usunąć ten wpis?"
          newItemLabel="Nowy wniosek"
        />
      </SectionCard>

      <div id="sec-g" className="card">
        <h3 className="section-title">G. Podpisy stron</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
          Pola na imiona/funkcje uczestniczących osób z obu stron — pojawią się w PDF
          jako miejsce na fizyczny podpis.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 font-semibold">Strona klienta</div>
            <div>
              <label className="field-label">Imię i nazwisko</label>
              <input
                type="text"
                className="field-input"
                value={report.signatures.clientName}
                onChange={(e) => updateSignature('clientName', e.target.value)}
              />
            </div>
            <div>
              <label className="field-label">Data podpisu</label>
              <input
                type="date"
                className="field-input"
                value={report.signatures.clientDate}
                onChange={(e) => updateSignature('clientDate', e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <div className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 font-semibold">Strona wykonawcy</div>
            <div>
              <label className="field-label">Imię i nazwisko</label>
              <input
                type="text"
                className="field-input"
                value={report.signatures.vendorName}
                onChange={(e) => updateSignature('vendorName', e.target.value)}
              />
            </div>
            <div>
              <label className="field-label">Data podpisu</label>
              <input
                type="date"
                className="field-input"
                value={report.signatures.vendorDate}
                onChange={(e) => updateSignature('vendorDate', e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      <div id="sec-h" className="card">
        <h3 className="section-title">H. Dokumentacja fotograficzna (ogólna)</h3>
        <MediaUploader
          media={report.media}
          onChange={(v) => setReport((r) => ({ ...r, media: resolveUpdate(v, r.media || []) }))}
        />
      </div>

      </fieldset>

      <ReportActionBar page={page} status={report.status} navigate={navigate} />
    </div>
  )
}

// Sub-component for one side of the participants list (client or vendor).
// Both sides share identical structure — just a different title/icon.
function ParticipantsList({ title, icon, items, ops }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <div className="text-sm font-medium text-gray-700 dark:text-gray-200 flex items-center gap-2">
          <span>{icon}</span>
          <span>{title}</span>
        </div>
        <span className="text-xs text-gray-500 dark:text-gray-400">{items.length}</span>
      </div>
      <div className="space-y-2">
        {items.length === 0 && (
          <div className="text-xs text-gray-500 dark:text-gray-400 italic py-2">
            Brak wpisów. Dodaj osoby uczestniczące w odbiorze.
          </div>
        )}
        {items.map((p, i) => (
          // Mobile: dwa rzędy (imię + delete na górze, funkcja pod spodem).
          // Desktop (sm+): wszystko w jednej linii. Przycisk usuń wyrenderowany
          // dwa razy z `sm:hidden` / `hidden sm:inline-flex` — sprzęga dwa różne
          // layouty bez zewnętrznych helperów, klik z każdej kopii woła ops.remove.
          <div key={p.id} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 sm:flex-1">
              <span className="index-badge shrink-0">{i + 1}</span>
              <input
                type="text"
                className="field-input flex-1 min-w-0"
                placeholder="Imię i nazwisko"
                value={p.name}
                onChange={(e) => ops.update(p.id, { name: e.target.value })}
              />
              <button
                onClick={() => ops.remove(p.id)}
                className="btn-icon bg-red-600 hover:bg-red-700 focus:ring-red-500/40 shrink-0 sm:hidden"
                aria-label="Usuń osobę"
              >✕</button>
            </div>
            <input
              type="text"
              className="field-input min-w-0 sm:flex-1"
              placeholder="Funkcja / stanowisko"
              value={p.role}
              onChange={(e) => ops.update(p.id, { role: e.target.value })}
            />
            <button
              onClick={() => ops.remove(p.id)}
              className="btn-icon bg-red-600 hover:bg-red-700 focus:ring-red-500/40 shrink-0 hidden sm:inline-flex"
              aria-label="Usuń osobę"
            >✕</button>
          </div>
        ))}
      </div>
      <AddButton onClick={ops.add} className="mt-2">+ Dodaj osobę</AddButton>
    </div>
  )
}
