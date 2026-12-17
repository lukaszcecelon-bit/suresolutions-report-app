import { useEffect, useMemo, useRef, useState } from 'react'
import Header from '../common/Header.jsx'
import MediaUploader from '../common/MediaUploader.jsx'
import ReportTopBar from '../common/ReportTopBar.jsx'
import ReportActionBar from '../common/ReportActionBar.jsx'
import { MicTextarea } from '../common/VoiceMic.jsx'
import { AddButton } from '../common/ListItemCard.jsx'
import StopsTable from './commissioning/StopsTable.jsx'
import NotesSection from './commissioning/NotesSection.jsx'
import Stat from './commissioning/Stat.jsx'
import EditStopModal from './commissioning/EditStopModal.jsx'
import { newId, queueMediaDelete } from '../../utils/storage.js'
import { computeReportNumber } from '../../utils/reportNumber.js'
import { getDefaultAuthor, getStopReasons } from '../../utils/settings.js'
import { useReportPage } from '../../utils/useReportPage.js'
import { useReportState, resolveUpdate } from '../../utils/useReportForm.js'
import { useWakeLock } from '../../utils/useWakeLock.js'
import { buildCommissioningPackage, buildCommissioningPdf } from '../../utils/pdfGenerator.js'
import { todayLocal, localDateOf } from '../../utils/time.js'
import {
  timeHHMM, setTimeOnISO, isoOnDate, addDays, dayOffset, clampOffset,
  moveKeepingOffset, stopOnSessionDay, formatDuration, formatDurationShort, endOffsetOk,
  availabilityPct, formatPct,
} from '../../utils/commissioningTime.js'

const nowISO = () => new Date().toISOString()

// Sesja i zatrzymania przeniesione na `dateISO` (D3/D26). L2: wpisy po północy
// (koniec zmiany nocnej, zatrzymania o 01:00) zostają w dniu następnym
// względem nowej daty. Dzień odniesienia: data z nagłówka, a gdy pole jest
// puste (wyczyszczone w trakcie wpisywania) — dzień startu sesji.
function withSessionOn(r, dateISO) {
  const from = r.header?.date || (r.sessionStartAt ? localDateOf(r.sessionStartAt) : '')
  if (!dateISO || !from || from === dateISO) return r
  const move = (iso) => moveKeepingOffset(iso, from, dateISO)
  return {
    ...r,
    sessionStartAt: move(r.sessionStartAt),
    sessionEndAt: move(r.sessionEndAt),
    stops: (r.stops || []).map((s) => {
      const startAt = move(s.startAt)
      return { ...s, startAt, endAt: new Date(new Date(startAt).getTime() + (s.durationMs || 0)).toISOString() }
    }),
  }
}

function defaultReport() {
  return {
    id: newId(),
    type: 'commissioning',
    status: 'draft',
    createdAt: nowISO(),
    updatedAt: nowISO(),
    header: {
      projectNumber: '',   // numer projektu (wpisywany) — jak w raporcie serwisowym
      reportNumber: '',     // auto: URU-{projectNumber}-{date}
      projectName: '',
      machineName: '',
      date: todayLocal(),
      author: getDefaultAuthor(),   // domyślny autor z Ustawień
    },
    phase: 'setup', // setup | running | stopped | finished
    manual: false,  // true = raport wypełniany ręcznie (tryb awaryjny, v1.0)
    sessionStartAt: null,
    sessionEndAt: null,
    // Szkic trwającego zatrzymania — TRZYMANY W RAPORCIE, nie w stanie
    // komponentu. Przedtem powód/komentarz/media siedziały w useState modala,
    // więc powrót do raportu (przeładowanie PWA, wejście z listy) gubił modal i
    // maszyny NIE DAŁO SIĘ wznowić — jedyny przycisk „Zapisz i wznów" był w tym
    // modalu. { id, startAt, endAt?, reason, customReason, comment, media }
    // `endAt` = chwila „Maszyna ruszyła" (P14, v1.40) — przestój już zmierzony,
    // trwa tylko opis.
    activeStop: null,
    stops: [], // { id, startAt, endAt, durationMs, reason, customReason, comment, media: [] }
    observations: [], // lista rekordów {id, text, media} (jak obserwacje w serwisie)
    conclusions: [],  // lista rekordów {id, text, media} — wnioski/rekomendacje
    generalMedia: [], // ogólna dokumentacja foto/video w Fazie 3
  }
}

export default function CommissioningReport({ navigate, reportId }) {
  const [report, setReport] = useReportState(reportId, defaultReport)

  // tick for live timer rendering
  const [, setTick] = useState(0)
  useEffect(() => {
    if (report.phase !== 'running' && report.phase !== 'stopped') return
    const t = setInterval(() => setTick((x) => x + 1), 1000)
    return () => clearInterval(t)
  }, [report.phase])

  // Ekran nie gaśnie podczas trwającej sesji (running/stopped) — inżynier
  // obserwuje maszynę i live-timer, nie dotykając telefonu.
  useWakeLock(report.phase === 'running' || report.phase === 'stopped')

  // D5 (audyt v1.29, E4, v1.35): przyklejony był tylko stoper — przycisk
  // „ZATRZYMANIE MASZYNY" znikał przy przewijaniu do obserwacji, a to on jest
  // potrzebny w każdej chwili. Gdy duży stoper z przyciskiem schowa się pod
  // nagłówkiem apki (64 px), pokazujemy niski pasek: stoper + „⏸ ZATRZYMAJ".
  // Pasek jest `fixed`, a nie `sticky`, żeby jego pojawienie się nie przesuwało
  // treści pod palcem.
  const liveTopRef = useRef(null)
  const [liveTopHidden, setLiveTopHidden] = useState(false)
  const live = report.phase === 'running' || report.phase === 'stopped'
  useEffect(() => {
    const el = liveTopRef.current
    if (!live || !el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      ([e]) => setLiveTopHidden(!e.isIntersecting),
      { rootMargin: '-64px 0px 0px 0px' },
    )
    io.observe(el)
    return () => { io.disconnect(); setLiveTopHidden(false) }
  }, [live])

  // Samo-naprawa raportów ręcznych zapisanych przez v1.0: tamta wersja mogła
  // dosunąć koniec sesji o dobę (patrz komentarz przy setSessionTime), co dawało
  // czasy pracy w rodzaju 31:25:00. Raport ręczny trwa jeden dzień, więc
  // sprowadzamy znaczniki na datę z nagłówka — bez ruszania sesji mierzonych na
  // żywo, gdzie przełom doby jest prawdziwy.
  // L2 (v1.12): koniec w następnym dniu jest prawidłowy, gdy godzina końca
  // wypada PRZED godziną startu (zmiana nocna). Błąd v1.0 dawał koniec dobę
  // później przy godzinie późniejszej niż start (> 24 h) — tylko to naprawiamy.
  useEffect(() => {
    if (!report.manual) return
    const date = report.header?.date
    if (!date) return
    const startDrifted = !!report.sessionStartAt && localDateOf(report.sessionStartAt) !== date
    const drifted = startDrifted
      || (report.sessionEndAt && !endOffsetOk(report.sessionStartAt, report.sessionEndAt, date))
    if (!drifted) return
    setReport((r) => {
      // Audyt v1.12: przesunięcie końca liczymy względem STAREGO dnia startu,
      // nie nowej daty. Inaczej zmiana daty w nagłówku o +1 dzień zostawiała
      // koniec nocy w miejscu (start D+1 22:00, koniec D+1 06:00 → 0 h).
      const ref = r.sessionStartAt ? localDateOf(r.sessionStartAt) : date
      const endOff = r.sessionEndAt && endOffsetOk(r.sessionStartAt, r.sessionEndAt, ref)
        ? dayOffset(ref, r.sessionEndAt) : 0
      return {
        ...r,
        sessionStartAt: r.sessionStartAt ? isoOnDate(date, timeHHMM(r.sessionStartAt)) : r.sessionStartAt,
        sessionEndAt: r.sessionEndAt ? isoOnDate(addDays(date, endOff), timeHHMM(r.sessionEndAt)) : r.sessionEndAt,
      }
    })
  }, [report.manual, report.header?.date, report.sessionStartAt, report.sessionEndAt])

  const [attemptedStart, setAttemptedStart] = useState(false)

  // Wspólny szkielet strony raportu (auto-save, paczki). Uruchomienie NIE
  // używa locka ukończonych — obserwacje/wnioski i edycja zatrzymań muszą
  // pozostać dostępne także po zakończeniu sesji, a blokada odcięłaby te pola.
  const page = useReportPage({
    report, setReport, buildPackage: buildCommissioningPackage, buildPdf: buildCommissioningPdf, lockOnFinish: false,
  })
  const { toast, confirm } = page

  // Powody zatrzymań z Ustawień (edytowalne) + zawsze „Inne" na końcu (custom).
  const STOP_REASONS = useMemo(() => [...getStopReasons(), 'Inne'], [])

  // Numer raportu liczony automatycznie z numeru projektu + daty (jak w serwisie).
  // Gdy numer projektu pusty, zachowujemy ewentualny ręczny numer starszych
  // raportów (sprzed tej zmiany), by ich nie skasować.
  // D3 (audyt v1.29, Z29; D26): data w nagłówku to ta sama data co w sesji —
  // jej zmiana przesuwa sesję i zatrzymania o tyle samo dni, jak pole „Data"
  // w podsumowaniu. Przedtem nagłówek zmieniał tylko siebie, a PDF pokazywał
  // datę raportu inną niż godziny sesji i zatrzymań.
  const updateHeader = (h) => setReport((r) => {
    const moved = h.date && h.date !== r.header?.date ? withSessionOn(r, h.date) : r
    return {
      ...moved,
      header: { ...h, reportNumber: computeReportNumber('URU', h.projectNumber, h.date, h.reportNumber, r.id) },
    }
  })

  // ==== PHASE 1: START ====
  const canStart = useMemo(() => {
    const h = report.header
    return !!(h.reportNumber && h.projectName && h.machineName && h.date && h.author)
  }, [report.header])

  const startSession = () => {
    if (!canStart) {
      setAttemptedStart(true)
      toast.error('Uzupełnij wszystkie pola nagłówka oznaczone *')
      return
    }
    setReport((r) => ({
      ...r,
      phase: 'running',
      sessionStartAt: nowISO(),
    }))
  }

  // ==== PHASE 2: STOPPAGE LOG (tworzenie nowego zatrzymania na żywo) ====
  // Modal jest POCHODNĄ danych raportu (`phase === 'stopped' && activeStop`),
  // a nie osobnym stanem — dzięki temu odtwarza się po każdym powrocie do
  // raportu i nie da się utknąć na czerwonym ekranie bez przycisku wznowienia.
  const activeStop = report.activeStop
  const patchActiveStop = (patch) =>
    setReport((r) => ({ ...r, activeStop: { ...r.activeStop, ...patch } }))

  // A16 (audyt v1.29, Z7): zdjęcia zatrzymania trafiają do zatrzymania o tym
  // ID, a nie do „bieżącego". Import trwa kilka sekund; po „Zapisz i wznów"
  // przedtem tworzył widmowe zatrzymanie (gubione przy następnym) albo
  // dopisywał zdjęcia do zatrzymania B rozpoczętego w tym czasie. Teraz:
  // nadal otwarte → do niego; już zapisane → do jego wpisu na liście;
  // anulowane → nigdzie (pliki bez właściciela sprząta sweepOrphanedMedia).
  // Zatrzymanie otwarte przed v1.33 nie ma `id` — wtedy wiąże brak id.
  const patchStopMedia = (stopId, v) => setReport((r) => {
    const as = r.activeStop
    if (as && (stopId ? as.id === stopId : !as.id)) {
      return { ...r, activeStop: { ...as, media: resolveUpdate(v, as.media || []) } }
    }
    if (stopId && (r.stops || []).some((s) => s.id === stopId)) {
      return { ...r, stops: r.stops.map((s) => (s.id === stopId ? { ...s, media: resolveUpdate(v, s.media || []) } : s)) }
    }
    return r
  })

  // Audyt v1.29 D2 (decyzja D22): powód startuje PUSTY i jest wymagany.
  // Wcześniej okno miało z góry wybrany pierwszy powód z Ustawień, więc szybkie
  // „Zapisz i wznów" dawało błędny powód w analityce przestojów.
  const [reasonMissing, setReasonMissing] = useState(false)

  const openStop = () => {
    setReasonMissing(false)
    setReport((r) => ({
      ...r,
      phase: 'stopped',
      // `id` od początku — ten sam przechodzi na wpis po „Zapisz i wznów" (A16).
      activeStop: { id: newId(), startAt: nowISO(), reason: '', customReason: '', comment: '', media: [] },
    }))
  }

  // Audyt v1.29 A4 (E11): „Anuluj zatrzymanie" bez pytania gubił komentarz
  // i zdjęcia. Pusty szkic znika od razu; z treścią — dopiero po potwierdzeniu.
  // Pliki idą do kolejki kasowania (D9), nie są kasowane od razu.
  const cancelStop = async () => {
    const as = report.activeStop || {}
    const media = as.media || []
    const hasContent = media.length > 0 || !!(as.comment || '').trim() || !!(as.customReason || '').trim()
    if (hasContent) {
      const parts = []
      if ((as.comment || '').trim() || (as.customReason || '').trim()) parts.push('komentarz')
      if (media.length) parts.push(`${media.length} ${media.length === 1 ? 'plik' : 'pliki'} foto/wideo`)
      if (!(await confirm(
        `Anulować to zatrzymanie? Zostanie usunięte razem z wpisanymi danymi (${parts.join(' i ')}). Tej operacji nie można cofnąć.`,
        { title: 'Anuluj zatrzymanie', confirmLabel: 'Anuluj zatrzymanie', cancelLabel: 'Wróć', variant: 'danger' },
      ))) return
      queueMediaDelete({
        photos: media.map((m) => m.photoId),
        originals: media.flatMap((m) => [m.originalId, m.editBaseId]),
        videos: media.map((m) => m.videoId),
      })
    }
    setReasonMissing(false)
    setReport((r) => ({ ...r, phase: 'running', activeStop: null }))
  }

  // P14 (audyt v1.29, D27, v1.40): koniec przestoju to chwila, w której maszyna
  // ruszyła, nie chwila zapisu opisu. Przedtem `endAt` brał się z „Zapisz
  // i wznów", więc czas robienia zdjęć i pisania komentarza wchodził do przestoju
  // (i zaniżał dostępność). „Maszyna ruszyła" zapisuje koniec od razu i niczego
  // nie wymaga; powód, komentarz i zdjęcia uzupełnia się potem, a zapis bierze
  // zapamiętany koniec. „Cofnij" — na wypadek dotknięcia przez pomyłkę.
  const markResumed = () => setReport((r) => (r.activeStop && !r.activeStop.endAt
    ? { ...r, activeStop: { ...r.activeStop, endAt: nowISO() } }
    : r))
  const undoResumed = () => setReport((r) => {
    if (!r.activeStop?.endAt) return r
    const { endAt: _drop, ...rest } = r.activeStop
    return { ...r, activeStop: rest }
  })

  const saveStopAndResume = () => {
    const as = report.activeStop || {}
    // Zatrzymania rozpoczęte przed v1.0 miały w `activeStop` samą godzinę —
    // też muszą dostać świadomie wybrany powód.
    const reason = as.reason || ''
    if (!reason) {
      setReasonMissing(true)
      toast.error(as.endAt
        ? 'Wybierz powód zatrzymania, zanim je zapiszesz'
        : 'Wybierz powód zatrzymania, zanim wznowisz maszynę')
      document.getElementById('stop-reason')?.focus()
      return
    }
    setReasonMissing(false)
    const now = nowISO()
    const fallbackId = newId()
    // Wpis z NAJNOWSZEGO szkicu (A16): zdjęcia dodane tuż przed kliknięciem
    // nie mogą przepaść przez szkic z chwili renderu.
    setReport((r) => {
      const cur = r.activeStop || as
      const endAt = cur.endAt || now
      const startAt = cur.startAt || endAt
      const stop = {
        id: cur.id || fallbackId,
        startAt,
        endAt,
        durationMs: Math.max(0, new Date(endAt) - new Date(startAt)),
        reason: cur.reason || reason,
        customReason: (cur.reason || reason) === 'Inne' ? (cur.customReason || '') : '',
        comment: cur.comment || '',
        media: cur.media || [],
      }
      return { ...r, phase: 'running', activeStop: null, stops: [...(r.stops || []), stop] }
    })
  }

  // ==== TRYB RĘCZNY (awaryjny) ====
  // Wejście świadomie dyskretne: domyślną ścieżką ma zostać pomiar na żywo.
  // Sesja ląduje od razu w podsumowaniu, gdzie godziny i zatrzymania wpisuje
  // się z ręki (np. gdy telefon padł albo obserwację prowadzono na kartce).
  const startManual = async () => {
    if (!(await confirm(
      'Godziny pracy maszyny i wszystkie zatrzymania wpiszesz ręcznie — bez pomiaru na żywo. ' +
      'Raport zostanie oznaczony jako wypełniony ręcznie. Używaj tego tylko awaryjnie.',
      { title: 'Tryb ręczny', confirmLabel: 'Wypełniam ręcznie' }
    ))) return
    setReport((r) => ({ ...r, manual: true, phase: 'finished' }))
  }

  // Godziny sesji wpisywane z ręki. Trzymamy pełne znaczniki ISO (jak przy
  // pomiarze), więc PDF, statystyki i eksport liczą się tą samą ścieżką.
  //
  // ZASADA: cała sesja mieszka w JEDNYM dniu — tym z pola daty. Dzień nigdy nie
  // dziedziczy się po poprzedniej wartości pola. Wcześniejsza wersja dosuwała
  // koniec o dobę, gdy wypadł przed startem („sesja przez północ"), a pole
  // czasu przechodzi w trakcie pisania przez stany pośrednie: wpisując „14:50"
  // mijasz „01:50", które jest przed startem. Efekt: koniec lądował na kolejnym
  // dniu i czas pracy wychodził 31:25:00 zamiast 07:25:00 — bez widocznej daty
  // nie było tego jak zauważyć ani poprawić.
  //
  // Wyjątek (L2, v1.12): zmiana nocna. Koniec może leżeć w NASTĘPNYM dniu, ale
  // tylko po jawnym zaznaczeniu „następnego dnia" (setEndNextDay). Korekta
  // godziny zachowuje to przesunięcie — wcześniej każda korekta sprowadzała
  // koniec na dzień startu i raport liczył się jako 0 h.
  const setSessionTime = (which, hhmm) => {
    if (!hhmm) return
    setReport((r) => {
      const date = r.header?.date
      if (which === 'start') return { ...r, sessionStartAt: isoOnDate(date, hhmm) }
      const off = clampOffset(dayOffset(date, r.sessionEndAt))
      return { ...r, sessionEndAt: isoOnDate(addDays(date, off), hhmm) }
    })
  }
  const setEndNextDay = (nextDay) => {
    setReport((r) => {
      if (!r.sessionEndAt) return r
      const date = r.header?.date
      return { ...r, sessionEndAt: isoOnDate(addDays(date, nextDay ? 1 : 0), timeHHMM(r.sessionEndAt)) }
    })
  }

  // Zmiana daty przenosi CAŁĄ sesję: godziny sesji i wszystkie zatrzymania
  // (zakładamy jeden dzień, więc rozjazd dat nie ma prawa powstać). Data to
  // to samo pole co w nagłówku, dlatego numer raportu przelicza się jak przy
  // edycji nagłówka.
  const setSessionDate = (dateISO) => {
    if (!dateISO) return
    setReport((r) => ({
      ...withSessionOn(r, dateISO),
      header: {
        ...r.header,
        date: dateISO,
        reportNumber: computeReportNumber('URU', r.header?.projectNumber, dateISO, r.header?.reportNumber, r.id),
      },
    }))
  }

  // Ręczne dodanie zatrzymania — gdy inżynier zapomniał kliknąć „ZATRZYMANIE"
  // na żywo. Tworzy rekord z domyślnym czasem i od razu otwiera modal edycji,
  // gdzie koryguje godzinę, czas trwania i powód (reużycie całej maszynerii
  // edycji — zero nowego kodu formularza).
  const addManualStop = () => {
    // Punkt odniesienia = początek sesji, nie „teraz". Przy raporcie
    // uzupełnianym po fakcie (tryb ręczny) „teraz" wsadziłoby zatrzymanie w
    // dzisiejszą datę, a korekta w modalu zmienia tylko godzinę, nie dzień.
    const startAt = report.sessionStartAt || nowISO()
    // Powód pusty jak w oknie na żywo (D22) — okno edycji nie zamknie się bez wyboru.
    const stop = {
      id: newId(), startAt, endAt: startAt, durationMs: 0,
      reason: '', customReason: '', comment: '', media: [],
    }
    setReport((r) => ({ ...r, stops: [...(r.stops || []), stop] }))
    setEditStopId(stop.id)
  }

  // ==== EDYCJA istniejącego zatrzymania ====
  // Edycja działa "na żywo" (każda zmiana auto-zapisywana), spójnie z resztą
  // aplikacji. Dzięki temu MediaUploader operuje wprost na rekordzie — nie ma
  // rozjazdu draft/commit ani osieroconych blobów przy "Anuluj".
  const [editStopId, setEditStopId] = useState(null)
  const editStop = (report.stops || []).find((s) => s.id === editStopId) || null

  // `patch` — obiekt albo funkcja zatrzymania (najnowszego) → zmiany (A16).
  const patchStop = (id, patch) =>
    setReport((r) => ({
      ...r,
      stops: (r.stops || []).map((s) => (s.id === id ? { ...s, ...resolveUpdate(patch, s) } : s)),
    }))

  // Korekta godziny rozpoczęcia: zachowujemy czas trwania, przeliczamy koniec.
  const patchStopStart = (id, hhmm) =>
    setReport((r) => ({
      ...r,
      stops: (r.stops || []).map((s) => {
        if (s.id !== id) return s
        const startAt = stopOnSessionDay(setTimeOnISO(s.startAt, hhmm), r.sessionStartAt, r.sessionEndAt)
        const endAt = new Date(new Date(startAt).getTime() + (s.durationMs || 0)).toISOString()
        return { ...s, startAt, endAt }
      }),
    }))

  // Korekta czasu trwania: zachowujemy start, przeliczamy koniec.
  const patchStopDuration = (id, durationMs) =>
    setReport((r) => ({
      ...r,
      stops: (r.stops || []).map((s) => {
        if (s.id !== id) return s
        const endAt = new Date(new Date(s.startAt).getTime() + durationMs).toISOString()
        return { ...s, durationMs, endAt }
      }),
    }))

  const deleteStop = async (id) => {
    if (!(await confirm('Usunąć ten rekord zatrzymania? Tej operacji nie można cofnąć.', {
      title: 'Usuń zatrzymanie', confirmLabel: 'Usuń', variant: 'danger'
    }))) return
    const s = (report.stops || []).find((x) => x.id === id)
    // Audyt v1.29 A3 (Z1): pliki do kolejki — znikną po UDANYM zapisie raportu
    // bez tego zatrzymania (D9). Wcześniej kasowane od razu (zapis mógł paść,
    // zostawiając zatrzymanie bez zdjęć) i z pominięciem czystej bazy edycji.
    const media = s?.media || []
    queueMediaDelete({
      photos: media.map((m) => m.photoId),
      originals: media.flatMap((m) => [m.originalId, m.editBaseId]),
      videos: media.map((m) => m.videoId),
    })
    setReport((r) => ({ ...r, stops: (r.stops || []).filter((x) => x.id !== id) }))
    setEditStopId(null)
    toast.success('Zatrzymanie usunięte')
  }

  // ==== PHASE 3: FINISH ====
  const finishSession = async () => {
    if (!(await confirm('Zakończyć sesję? Po zakończeniu nie można dodawać kolejnych zatrzymań (obserwacje, wnioski i edycję rekordów możesz nadal uzupełniać).', {
      title: 'Zakończenie sesji', confirmLabel: 'Zakończ', variant: 'danger'
    }))) return
    setReport((r) => ({
      ...r,
      phase: 'finished',
      sessionEndAt: nowISO(),
      status: 'completed',
    }))
    toast.success('Sesja zakończona')
  }

  // ==== STATS ====
  const stats = useMemo(() => {
    const start = report.sessionStartAt ? new Date(report.sessionStartAt) : null
    const end = report.sessionEndAt ? new Date(report.sessionEndAt) : new Date()
    const totalRunMs = start ? end - start : 0
    const totalStopMs = report.stops.reduce((s, st) => s + (st.durationMs || 0), 0)
    const longestStop = report.stops.reduce((m, st) => Math.max(m, st.durationMs || 0), 0)
    return {
      totalRunMs,
      totalStopMs,
      availability: availabilityPct(totalRunMs, totalStopMs),
      stopCount: report.stops.length,
      longestStop,
    }
  }, [report.sessionStartAt, report.sessionEndAt, report.stops])

  // live timer
  const liveMs = report.sessionStartAt
    ? (new Date(report.sessionEndAt || Date.now()) - new Date(report.sessionStartAt))
    : 0

  // Po „Maszyna ruszyła" (P14) przestój stoi w miejscu, a paski sesji wracają
  // do „Czas pracy" — maszyna pracuje, otwarty jest tylko opis zatrzymania.
  const resumedAt = report.activeStop?.endAt || null
  const machineDown = report.phase === 'stopped' && !resumedAt
  const activeStopMs = report.activeStop
    ? (new Date(resumedAt || Date.now()) - new Date(report.activeStop.startAt))
    : 0

  // ============ RENDER ============
  return (
    <div className="space-y-4 pb-4">
      <ReportTopBar page={page} report={report} navigate={navigate}>
        <div className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
          {report.phase === 'setup' && 'Faza 1: Start sesji'}
          {report.phase === 'running' && 'Faza 2: Logowanie na żywo'}
          {report.phase === 'stopped' && (resumedAt ? 'Faza 2: Opis zatrzymania' : 'Faza 2: Zatrzymanie maszyny')}
          {report.phase === 'finished' && 'Faza 3: Podsumowanie'}
        </div>
      </ReportTopBar>

      {/* FAZA 1 */}
      {report.phase === 'setup' && (
        <>
          {/* D4 (audyt v1.29, Z32): cele przycisku „Uzupełnij" — sec-header i sec-session. */}
          <div id="sec-header">
            <Header
              header={report.header}
              onChange={updateHeader}
              reportType="commissioning"
              showErrors={attemptedStart}
              showClient
            />
          </div>
          <div id="sec-session" className="card text-center">
            <p className="text-gray-600 dark:text-gray-300 mb-4">
              Po uzupełnieniu nagłówka kliknij <strong>START MASZYNY</strong> — uruchomi się timer
              i będziesz mógł logować zatrzymania na żywo.
            </p>
            <button
              onClick={startSession}
              className={
                'w-full text-2xl font-bold py-8 rounded-xl shadow-lg transition ' +
                (canStart
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white active:scale-[0.98]'
                  : 'bg-emerald-600/60 text-white/90 hover:bg-emerald-600/70')
              }
            >
              ▶ START MASZYNY
            </button>
            {!canStart && (
              <p className="text-sm text-amber-600 mt-3">Uzupełnij wszystkie pola nagłówka oznaczone *</p>
            )}
          </div>

          {/* Wejście awaryjne — celowo małe i na końcu, żeby domyślną ścieżką
              został pomiar na żywo. Potrzebne, gdy telefon padł w trakcie sesji
              albo obserwację prowadzono na kartce. */}
          <button
            type="button"
            onClick={startManual}
            className="w-full text-left px-4 py-3 rounded-lg border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition"
          >
            <span className="text-sm font-medium">⌨ Wypełnij ręcznie (tryb awaryjny)</span>
            <span className="block text-xs mt-0.5">
              Bez pomiaru na żywo — godziny pracy i zatrzymania wpisujesz z ręki.
            </span>
          </button>
        </>
      )}

      {/* FAZA 2 — live */}
      {(report.phase === 'running' || report.phase === 'stopped') && (
        <>
          {/* Big timer + main action. Po schowaniu pod nagłówkiem zastępuje je
              niski pasek poniżej (D5/E4). */}
          <div ref={liveTopRef} className="space-y-4">
            <div id="sec-session" className={
              'rounded-xl shadow-lg p-6 text-center ' +
              (machineDown ? 'bg-red-600 text-white' : 'bg-sure-dark text-white')
            }>
              <div className="text-xs uppercase tracking-wider opacity-80">
                {machineDown ? 'MASZYNA ZATRZYMANA' : 'Czas pracy maszyny'}
              </div>
              <div className="font-mono text-5xl sm:text-6xl font-bold mt-1 tabular-nums">
                {formatDuration(liveMs)}
              </div>
              {report.phase === 'stopped' && (
                <div className="mt-2 text-sm opacity-90">
                  {machineDown
                    ? <>Bieżące zatrzymanie: {formatDurationShort(activeStopMs)}</>
                    : <>Przestój zakończony ({formatDurationShort(activeStopMs)}) — dokończ opis zatrzymania</>}
                </div>
              )}
            </div>

            {report.phase === 'running' && (
              <button
                onClick={openStop}
                className="w-full bg-red-600 hover:bg-red-700 text-white font-bold text-2xl py-8 rounded-xl shadow-lg active:scale-[0.98] transition"
              >
                ⏸ ZATRZYMANIE MASZYNY
              </button>
            )}
          </div>

          {/* `!mt-0`: rodzic ma space-y-4, a margines przesuwałby pasek
              o 16 px pod nagłówkiem (treść prześwitywała nad nim). */}
          {liveTopHidden && (
            <div className="fixed top-16 inset-x-0 z-20 !mt-0 bg-white/95 dark:bg-gray-900/95 backdrop-blur border-b border-gray-200 dark:border-gray-700 shadow-sm">
              <div className="max-w-5xl mx-auto px-4 py-2">
                <div
                  role="region"
                  aria-label="Pasek sesji"
                  className={
                    'rounded-xl pl-4 pr-2 py-1.5 flex items-center justify-between gap-3 text-white dark:ring-1 dark:ring-white/10 ' +
                    (machineDown ? 'bg-red-600' : 'bg-sure-dark')
                  }
                >
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider opacity-80 leading-tight">
                      {machineDown ? 'Maszyna zatrzymana' : 'Czas pracy'}
                    </div>
                    <div className="font-mono text-2xl font-bold tabular-nums leading-tight">
                      {formatDuration(liveMs)}
                    </div>
                  </div>
                  {report.phase === 'running' && (
                    <button
                      onClick={openStop}
                      className="shrink-0 bg-red-600 hover:bg-red-700 text-white font-bold text-base px-4 py-3 rounded-lg shadow ring-1 ring-white/30 active:scale-[0.98] transition"
                    >
                      ⏸ ZATRZYMAJ
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Stops log */}
          <div className="card">
            <h3 className="section-title">Log zatrzymań ({report.stops.length})</h3>
            {report.stops.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400 italic">Maszyna pracuje bez przestojów — brak zatrzymań do zalogowania.</p>
            ) : (
              <StopsTable stops={report.stops} onEdit={setEditStopId} />
            )}
            {/* Ręczne dodanie zatrzymania (dostępne poza aktywnym zatrzymaniem) */}
            {report.phase === 'running' && (
              <AddButton onClick={addManualStop}>+ Dodaj zatrzymanie ręcznie</AddButton>
            )}
          </div>

          {/* Obserwacje i wnioski — dostępne NA BIEŻĄCO, nie tylko po sesji.
              Inżynier może zapisywać spostrzeżenia w trakcie obserwacji maszyny. */}
          <NotesSection report={report} setReport={setReport} confirm={confirm} />

          {/* Finish */}
          {report.phase === 'running' && (
            <button
              onClick={finishSession}
              className="w-full btn-secondary text-base py-4 border-2 border-sure-dark"
            >
              ⏹ STOP — ZAKOŃCZ SESJĘ
            </button>
          )}

          {/* Stop modal (nowe zatrzymanie na żywo) — sterowany danymi raportu,
              więc wraca po każdym ponownym otwarciu raportu. */}
          {report.phase === 'stopped' && activeStop && (
            <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-4 overflow-y-auto">
              <div className="bg-white dark:bg-gray-800 rounded-xl w-full max-w-md p-5 space-y-4 my-4 max-h-[calc(100vh-2rem)] overflow-y-auto">
                <div>
                  <h3 className="text-lg font-bold dark:text-gray-100">Zatrzymanie maszyny</h3>
                  {/* P14: pomiar przestoju kończy „Maszyna ruszyła", nie zapis opisu. */}
                  {resumedAt ? (
                    <div role="status" className="mt-2 rounded-lg border border-emerald-300 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-900/30 p-3 text-sm text-emerald-900 dark:text-emerald-100">
                      <p>
                        <strong>Przestój zakończony</strong> o <span className="font-mono">{timeHHMM(resumedAt)}</span>
                        {' — trwał '}<span className="font-mono">{formatDurationShort(activeStopMs)}</span>.
                      </p>
                      <p className="mt-0.5">Pomiar zatrzymany. Dokończ opis i zapisz zatrzymanie.</p>
                      <button
                        type="button"
                        onClick={undoResumed}
                        className="mt-1 min-h-[44px] text-sm font-medium underline underline-offset-2"
                      >
                        Cofnij — maszyna nadal stoi
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm text-gray-600 dark:text-gray-300">
                        Godzina: <span className="font-mono">{timeHHMM(activeStop.startAt)}</span>
                        {' · Trwa: '}
                        <span className="font-mono">{formatDurationShort(activeStopMs)}</span>
                      </p>
                      <button
                        type="button"
                        onClick={markResumed}
                        className="mt-3 w-full min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-lg py-3 rounded-lg shadow active:scale-[0.98] transition"
                      >
                        <span aria-hidden="true">▶ </span>Maszyna ruszyła
                      </button>
                      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                        Kończy pomiar przestoju w tej chwili — powód, komentarz i zdjęcia uzupełnisz potem.
                      </p>
                    </>
                  )}
                </div>
                <div>
                  <label className="field-label" htmlFor="stop-reason">Powód zatrzymania *</label>
                  <select
                    id="stop-reason"
                    className={'field-input' + (reasonMissing && !activeStop.reason ? ' border-red-500 ring-2 ring-red-500/30' : '')}
                    value={activeStop.reason || ''}
                    aria-invalid={reasonMissing && !activeStop.reason}
                    onChange={(e) => { setReasonMissing(false); patchActiveStop({ reason: e.target.value }) }}
                  >
                    <option value="" disabled>— wybierz powód —</option>
                    {STOP_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                  {reasonMissing && !activeStop.reason && (
                    <p className="text-sm text-red-600 mt-1" role="alert">
                      {resumedAt
                        ? 'Wybierz powód — bez niego nie można zapisać zatrzymania.'
                        : 'Wybierz powód — bez niego nie można wznowić maszyny.'}
                    </p>
                  )}
                </div>
                {activeStop.reason === 'Inne' && (
                  <div>
                    <label className="field-label">Opisz powód</label>
                    <input
                      type="text"
                      className="field-input"
                      value={activeStop.customReason || ''}
                      onChange={(e) => patchActiveStop({ customReason: e.target.value })}
                    />
                  </div>
                )}
                <div>
                  <label className="field-label">Komentarz</label>
                  <MicTextarea
                    value={activeStop.comment || ''}
                    onChange={(e) => patchActiveStop({ comment: e.target.value })}
                    placeholder="Krótki opis sytuacji…"
                  />
                </div>
                <div>
                  <label className="field-label">Dokumentacja foto / wideo</label>
                  <MediaUploader
                    media={activeStop.media || []}
                    onChange={(v) => patchStopMedia(activeStop.id, v)}
                  />
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <button onClick={cancelStop} className="btn-secondary flex-1">
                    Anuluj zatrzymanie
                  </button>
                  <button onClick={saveStopAndResume} className="btn-success flex-1">
                    {resumedAt ? 'Zapisz zatrzymanie' : 'Zapisz i wznów maszynę'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* FAZA 3 */}
      {report.phase === 'finished' && (
        <>
          <div className="card bg-sure-dark text-white">
            <h3 className="text-lg font-semibold mb-4">
              Podsumowanie sesji
              {report.manual && (
                <span className="ml-2 align-middle text-xs font-normal bg-white/15 rounded-full px-2 py-0.5">
                  wypełniony ręcznie
                </span>
              )}
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Całkowity czas pracy" value={formatDuration(stats.totalRunMs)} mono />
              <Stat label="Dostępność" value={formatPct(stats.availability)} />
              <Stat label="Liczba zatrzymań" value={String(stats.stopCount)} />
              <Stat label="Łączny czas przestojów" value={formatDurationShort(stats.totalStopMs)} />
              <Stat label="Najdłuższe zatrzymanie" value={formatDurationShort(stats.longestStop)} />
            </div>
          </div>

          {/* Godziny sesji do wpisania/korekty. Dostępne także dla sesji
              mierzonych na żywo — po awarii telefonu koniec sesji bywa zapisany
              w złym momencie i musi dać się poprawić. */}
          <div id="sec-session" className="card">
            <h3 className="section-title">Czas pracy maszyny</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Data JAWNIE w formularzu — bez niej rozjazd dnia był
                  niewidoczny i nie do poprawienia. To ta sama data co w
                  nagłówku raportu. */}
              <div className="min-w-0">
                <label className="field-label" htmlFor="sess-date">Data</label>
                <input id="sess-date" type="date" className="field-input"
                  value={report.header?.date || ''}
                  onChange={(e) => setSessionDate(e.target.value)} />
              </div>
              <div className="min-w-0">
                <label className="field-label" htmlFor="sess-start">Rozpoczęcie</label>
                <input id="sess-start" type="time" className="field-input"
                  value={report.sessionStartAt ? timeHHMM(report.sessionStartAt) : ''}
                  onChange={(e) => setSessionTime('start', e.target.value)} />
              </div>
              <div className="min-w-0">
                <label className="field-label" htmlFor="sess-end">Zakończenie</label>
                <input id="sess-end" type="time" className="field-input"
                  value={report.sessionEndAt ? timeHHMM(report.sessionEndAt) : ''}
                  onChange={(e) => setSessionTime('end', e.target.value)} />
                <label className="mt-1 flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                  <input type="checkbox" className="h-4 w-4"
                    disabled={!report.sessionEndAt}
                    checked={!!report.sessionEndAt && dayOffset(report.header?.date, report.sessionEndAt) >= 1}
                    onChange={(e) => setEndNextDay(e.target.checked)} />
                  następnego dnia (zmiana nocna)
                </label>
              </div>
            </div>
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">
              {!report.sessionStartAt || !report.sessionEndAt ? (
                <span className="text-amber-600 dark:text-amber-400">
                  Podaj obie godziny — bez nich raport nie ma czasu pracy maszyny.
                </span>
              ) : stats.totalRunMs <= 0 ? (
                <span className="text-amber-600 dark:text-amber-400">
                  Zakończenie jest wcześniejsze niż rozpoczęcie — popraw godziny
                  albo zaznacz „następnego dnia", jeśli sesja przeszła przez północ.
                </span>
              ) : (
                <>Czas pracy: <strong className="text-sure-dark dark:text-gray-100">{formatDuration(stats.totalRunMs)}</strong></>
              )}
              <span className="block text-xs text-gray-500 dark:text-gray-400 mt-1">
                Sesja zaczyna się w tym dniu; koniec może wypaść następnego dnia
                (zmiana nocna). Zmiana daty przenosi wszystkie wpisy.
              </span>
            </p>
          </div>

          <div id="sec-header">
            <Header header={report.header} onChange={updateHeader} reportType="commissioning" showClient />
          </div>

          {/* Log zatrzymań pokazywany zawsze — w podsumowaniu trzeba móc dopisać
              zatrzymanie, którego nie zalogowano na żywo (albo całą listę, gdy
              raport powstaje w trybie ręcznym). */}
          <div className="card">
            <h3 className="section-title">Log zatrzymań ({report.stops.length})</h3>
            {report.stops.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400 italic">
                Brak zatrzymań — maszyna pracowała bez przestojów.
              </p>
            ) : (
              <StopsTable stops={report.stops} onEdit={setEditStopId} />
            )}
            <AddButton onClick={addManualStop}>+ Dodaj zatrzymanie ręcznie</AddButton>
          </div>

          <NotesSection report={report} setReport={setReport} confirm={confirm} />

          <div className="card">
            <h3 className="section-title">Dokumentacja fotograficzna (ogólna)</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">
              Zdjęcia / wideo nieprzypisane do konkretnego zatrzymania.
            </p>
            <MediaUploader
              media={report.generalMedia || []}
              onChange={(v) => setReport((r) => ({ ...r, generalMedia: resolveUpdate(v, r.generalMedia || []) }))}
            />
          </div>

          {/* Raport ręczny nie ma „zakończenia sesji", które w trybie live
              ustawia status — dlatego tylko tu pokazujemy „Oznacz ukończony". */}
          <ReportActionBar page={page} status={report.status} navigate={navigate} showFinish={!!report.manual} />
        </>
      )}

      {/* Modal edycji istniejącego zatrzymania — dostępny w Fazie 2 i 3 */}
      {editStop && (
        <EditStopModal
          stop={editStop}
          reasons={STOP_REASONS}
          onPatch={(patch) => patchStop(editStop.id, patch)}
          onPatchStart={(hhmm) => patchStopStart(editStop.id, hhmm)}
          onPatchDuration={(ms) => patchStopDuration(editStop.id, ms)}
          onDelete={() => deleteStop(editStop.id)}
          onClose={() => setEditStopId(null)}
        />
      )}
    </div>
  )
}
