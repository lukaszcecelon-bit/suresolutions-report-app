import { useEffect, useState } from 'react'
import { useToast, useConfirm } from '../components/common/Toast.jsx'
import { useAutoSave, flushPendingSaves } from './useAutoSave.js'
import { isBlankReport } from './reportFields.js'
import { remove, collectMediaIds } from './storage.js'
import { formatBytes } from './text.js'
import { TRANSFER_BUILDERS } from './pdfGenerator.js'
import { missingPhotosMessage } from './pdf/core.js'
import { ensureValidOrConfirm, consumeSectionFocus } from './validateReport.js'
import { exportReportPackage, shareOrDownload, shareOrDownloadOutcome, shareFileOrDownload, downloadBlob, makePackageFilename, canShareFiles } from './syncPackage.js'

// Wspólny szkielet strony raportu — wcześniej każdy z 5 typów raportów
// powielał ten sam zestaw: toast/confirm, stany downloading/sending,
// auto-save, finishReport, sendToDevice, downloadPdf. Teraz jedna
// implementacja; strony przekazują tylko swój generator paczki.
//
// Blokada ukończonych (F4): raport ze statusem 'completed' jest tylko do
// odczytu — strona owija sekcje w <fieldset disabled={page.locked}>, co
// natywnie wyłącza WSZYSTKIE inputy/przyciski w środku (też MediaUploader
// i uchwyty drag, bo wszystkie są <button>/<input>). „Odblokuj edycję"
// zdejmuje blokadę na czas tej wizyty na stronie (status zostaje completed).
// Pobieranie/wysyłka działają mimo blokady — pasek akcji jest poza fieldsetem.
// `lockOnFinish: false` — strona bez blokady (Uruchomienie): „Oznacz ukończony”
// nie obiecuje wtedy blokady edycji, której nie będzie.
export function useReportPage({ report, setReport, buildPackage, buildPdf, lockOnFinish = true }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [downloading, setDownloading] = useState(false)
  const [sending, setSending] = useState(false)
  const [unlocked, setUnlocked] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [preview, setPreview] = useState(null) // { blob, filename } | null

  // Debounced auto-save (300ms idle) — keeps typing smooth without losing data.
  // setReport → autosave może wczytać nowszą wersję z innej karty (W7, v1.17).
  const { savedAt, saveFailed, conflict, keepMine, takeTheirs, reloadedAt, flushNow } = useAutoSave(report, { setReport })
  useEffect(() => {
    if (reloadedAt) toast.info('Wczytano zmiany zapisane w innej karcie lub oknie')
  }, [reloadedAt]) // eslint-disable-line react-hooks/exhaustive-deps

  // D4 (audyt v1.29, Z32): „Uzupełnij" z listy raportów otwiera raport i tu
  // przewija do sekcji z brakiem.
  useEffect(() => { consumeSectionFocus() }, [])

  const locked = lockOnFinish && report.status === 'completed' && !unlocked

  // Szkic bez treści — jeszcze NIE ma go w bazie (patrz useAutoSave). Strona
  // pokazuje to zamiast mylącego „Zapisano".
  const unsaved = !savedAt && !saveFailed && isBlankReport(report)

  // Wyjście ze świeżego raportu bez zostawiania po sobie wpisu. Pusty szkic
  // odrzucamy bez pytania (nie ma czego stracić); przy wpisanych danych pytamy.
  const discardDraft = async (navigate) => {
    if (!isBlankReport(report)) {
      if (!(await confirm('Odrzucić ten raport? Wpisane dane i zdjęcia zostaną usunięte. Tej operacji nie można cofnąć.', {
        title: 'Odrzuć raport', confirmLabel: 'Odrzuć', variant: 'danger',
      }))) return
    }
    // D7 (audyt v1.29, Z10): wpisu nie dało się usunąć → zostajemy w raporcie.
    const res = remove(report.id)
    if (!res.ok) { toast.error('Nie udało się odrzucić raportu: ' + (res.error?.message || res.error)); return }
    navigate('')
  }

  // D6 (audyt v1.29, Z9): „Zapisz i wyjdź" i „← Strona główna" wychodzą dopiero
  // po udanym zapisie. Przedtem samo przejście odmontowywało stronę, a zapis
  // przy odmontowaniu trafiał na konflikt kart i edycja przepadała bez słowa.
  // Konflikt → zostajemy, baner wyboru wersji jest u góry. Nieudany zapis
  // (np. pełna pamięć) → pytanie, czy wyjść bez ostatnich zmian.
  const saveAndExit = async (navigate) => {
    const res = flushNow()
    if (res.conflict) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      toast.error('Raport nie został zamknięty: zmieniono go w innej karcie lub oknie. Wybierz wersję w żółtym banerze u góry, potem wyjdź.', { duration: 8000 })
      return
    }
    if (!res.ok && !(await confirm(
      'Ostatnich zmian nie udało się zapisać — po wyjściu przepadną.',
      { title: 'Zmiany nie są zapisane', confirmLabel: 'Wyjdź bez zmian', cancelLabel: 'Zostań', variant: 'danger' },
    ))) return
    navigate('')
  }
  const unlock = () => {
    setUnlocked(true)
    toast.info('Edycja odblokowana — raport pozostaje oznaczony jako ukończony')
  }

  // L4 (v1.12): „Ukończ" przechodzi przez tę samą bramkę co PDF dla klienta —
  // braki krytyczne blokują, pozostałe braki pytają „Oznacz mimo to".
  const finishReport = async () => {
    if (!(await ensureValidOrConfirm(report, confirm, {
      action: 'oznaczyć raport jako ukończony', proceedLabel: 'Oznacz mimo to', blockedTitle: 'Nie można ukończyć raportu',
    }))) return
    const question = lockOnFinish
      ? 'Oznaczyć raport jako ukończony? Zostanie zablokowany do edycji (możesz odblokować), a pobieranie paczki będzie nadal możliwe.'
      : 'Oznaczyć raport jako ukończony? Pola zostaną edytowalne, a pobieranie paczki będzie nadal możliwe.'
    if (!(await confirm(question, { confirmLabel: 'Oznacz', title: 'Zakończenie raportu' }))) return
    setReport((r) => ({ ...r, status: 'completed' }))
    toast.success(lockOnFinish ? 'Raport ukończony i zablokowany do edycji' : 'Raport ukończony')
  }

  // Przeniesienie na inne urządzenie — od v1.4 zwykły PDF raportu z ZASZYTĄ
  // paczką danych (patrz pdfAttachment.js). Wcześniej wychodził osobny plik
  // `.suresync`: dwa różne pliki na to samo, nietypowe rozszerzenie blokowane
  // przez pocztę/Teams, a odbiorca samego PDF-a nie mógł go wczytać do edycji.
  // Fallback na starą paczkę zostaje dla typów spoza rejestru builderów.
  // Zdjęcia, których nie ma na tym urządzeniu, nie trafiają do PDF-a (P3) —
  // mówimy to wprost, osobnym, trwalszym komunikatem obok „sukcesu".
  // C2 (audyt v1.29, Z27): to samo dla zdjęć z uszkodzonym plikiem.
  const warnMissing = ({ missingPhotos, brokenPhotos } = {}) => {
    const msg = missingPhotosMessage(missingPhotos, brokenPhotos)
    if (msg) toast.error(msg, { duration: 8000 })
  }

  const sendToDevice = async (forceDownload = false) => {
    setSending(true)
    // B4 (Z13): oczekujący autozapis najpierw na dysk — paczka bierze z niego
    // aktualny czas edycji, żeby drugie urządzenie nie wzięło jej za starą.
    flushPendingSaves()
    try {
      const buildTransfer = TRANSFER_BUILDERS[report.type]
      const built = buildTransfer
        ? await buildTransfer(report)
        : { blob: await exportReportPackage(report), filename: makePackageFilename(report) }
      const { blob, filename } = built
      // Rozmiar w komunikacie, bo to jest właśnie to, na czym wysyłka się
      // wykłada: skrzynki tną załączniki na 20 MB. Wideo zostaje na tym
      // urządzeniu (profil 'lite'), więc mówimy o tym wprost.
      const skippedVideos = collectMediaIds(report).videos.size
      const details = formatBytes(blob.size)
        + (skippedVideos > 0 ? ` · bez wideo (${skippedVideos}) — zostaje na tym urządzeniu` : '')
      // Ostrzeżenie PRZED udostępnieniem, nie po nim (audyt P3, Z2).
      warnMissing(built)

      if (forceDownload) {
        downloadBlob(blob, filename)
        // Na telefonie ten przycisk ma konkretny cel: dostarczyć plik do Plików,
        // bo udostępnianie Z PLIKÓW widzi Teams, a udostępnianie wprost z apki
        // już nie (rozszerzenie Teamsa na iOS bierze plik z dysku, nie z pamięci).
        toast.success(canShareFiles()
          ? `Zapisane w Plikach (${details}) — teraz udostępnij plik z aplikacji Pliki`
          : `PDF z danymi zapisany (${details}) — można go wczytać z powrotem do apki`)
      } else {
        await shareOrDownload(blob, filename)
        toast.success(`PDF z danymi gotowy do wysłania (${details})`)
      }
    } catch (e) {
      toast.error('Błąd: ' + (e.message || e))
    } finally {
      setSending(false)
    }
  }

  // Wspólny przebieg: walidacja → spinner → builder zwraca { blob, filename } →
  // pobranie (downloadBlob) ALBO udostępnienie (Web Share → Teams/Mail).
  const runArtifact = async (builder, { share = false, mime, okMsg } = {}) => {
    if (!builder) return
    if (!(await ensureValidOrConfirm(report, confirm))) return
    setDownloading(true)
    try {
      const built = await builder(report)
      const { blob, filename } = built
      warnMissing(built) // przed udostępnieniem (audyt P3, Z2)
      // C3 (audyt v1.29, Z33): „paczka" raportu bez zdjęć i wideo to sam PDF
      // (assemblePackage). Przedtem szedł jako `application/zip` — iOS chował
      // Teams/Outlooka — a komunikat mówił „Paczka ZIP pobrana".
      const onlyPdf = mime === 'application/zip' && /\.pdf$/i.test(filename)
      const noMedia = 'raport nie ma zdjęć ani wideo, więc bez ZIP-a'
      if (share) {
        const ok = await shareFileOrDownload(blob, filename, onlyPdf ? 'application/pdf' : mime)
        // ok=false → użytkownik anulował systemowe okno; nie pokazujemy sukcesu.
        if (ok) toast.success(onlyPdf ? `Udostępniono PDF — ${noMedia}` : 'Udostępniono')
      } else {
        downloadBlob(blob, filename)
        toast.success(onlyPdf ? `PDF pobrany — ${noMedia}` : okMsg)
      }
    } catch (e) {
      toast.error('Błąd: ' + (e.message || e))
    } finally {
      setDownloading(false)
    }
  }

  // Pobranie lokalne (desktop) — sam PDF lub pełna paczka ZIP.
  const downloadPdf = () => runArtifact(buildPdf || buildPackage, { mime: 'application/pdf', okMsg: 'PDF pobrany' })
  const downloadPackage = () => runArtifact(buildPackage, { mime: 'application/zip', okMsg: 'Paczka ZIP pobrana' })
  // Udostępnienie przez systemowe okno (telefon) — wprost do Teams/Maila,
  // bez okrężnej drogi „pobierz → Pliki → udostępnij".
  const sharePdf = () => runArtifact(buildPdf || buildPackage, { share: true, mime: 'application/pdf' })
  const sharePackage = () => runArtifact(buildPackage, { share: true, mime: 'application/zip' })

  // Wyślij mailem (każde urządzenie, od v1.16) — gdzie da się udostępnić plik,
  // PDF idzie do poczty jako załącznik; inaczej pobiera PDF i otwiera domyślny
  // klient poczty (Outlook) z tematem i treścią, a załącznik user przeciąga
  // z Pobranych (mailto nie potrafi załączać plików).
  const emailReport = async () => {
    const builder = buildPdf || buildPackage
    if (!builder) return
    if (!(await ensureValidOrConfirm(report, confirm))) return
    setDownloading(true)
    try {
      const built = await builder(report)
      const { blob, filename } = built
      warnMissing(built)
      // L7 (v1.12): gdzie system umie udostępnić plik (Windows/macOS w Chrome
      // i Edge), PDF idzie do poczty JAKO ZAŁĄCZNIK. mailto: załączać nie umie —
      // wtedy plik ląduje w Pobranych i trzeba świadomie potwierdzić, że wiadomo,
      // skąd go dołączyć; wcześniej łatwo było wysłać klientowi pustego maila.
      // Audyt v1.12: błąd systemowego okna (np. wygasła aktywacja po długim
      // generowaniu PDF) nie może kończyć się cichym pobraniem — wtedy idziemy
      // ścieżką mailto z potwierdzeniem, jak na urządzeniu bez udostępniania.
      const outcome = canShareFiles() ? await shareOrDownloadOutcome(blob, filename) : null
      if (outcome === 'shared') { toast.success('Udostępniono'); return }
      if (outcome === 'cancelled') return
      if (outcome !== 'downloaded') downloadBlob(blob, filename)
      setDownloading(false)   // nakładka „Generowanie…" przykrywałaby pytanie
      if (!(await confirm(
        `PDF zapisano w folderze Pobrane jako „${filename}”.\n\nPoczta NIE dołączy go sama — po otwarciu wiadomości przeciągnij ten plik do maila.`,
        { title: 'Załącz PDF ręcznie', confirmLabel: 'Otwórz pocztę', cancelLabel: 'Anuluj' },
      ))) return
      const num = report.header?.reportNumber || 'raport'
      const subj = `Raport ${num}`
      const text = `Dzień dobry,\n\nw załączeniu raport ${num}.\n\n(Załącz pobrany plik „${filename}" z folderu Pobrane.)\n\nPozdrawiam`
      const a = document.createElement('a')
      a.href = `mailto:?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(text)}`
      document.body.appendChild(a)
      a.click()
      a.remove()
      toast.success(`Poczta otwarta — przeciągnij „${filename}” z folderu Pobrane`)
    } catch (e) {
      toast.error('Błąd: ' + (e.message || e))
    } finally {
      setDownloading(false)
    }
  }

  // Podgląd PDF w aplikacji — BEZ bramki walidacji (można podejrzeć też szkic).
  // Buduje ten sam PDF co wysyłka i przekazuje go do <PdfPreview>.
  // P13 (D27, v1.41): podgląd pamięta wersję raportu, z której powstał (`source`).
  // Raport zmienia się tylko przez setReport (edycja, wersja z innej karty), więc
  // to samo odniesienie = ten sam stan danych.
  const openPreview = async () => {
    const builder = buildPdf || buildPackage
    if (!builder) return
    setPreviewing(true)
    try {
      const artifact = await builder(report)
      setPreview({ ...artifact, source: report })
      warnMissing(artifact)
    } catch (e) {
      toast.error('Błąd podglądu: ' + (e.message || e))
    } finally {
      setPreviewing(false)
    }
  }
  const closePreview = () => setPreview(null)
  const previewStale = !!preview && preview.source !== report

  // P13: przyciski okna podglądu wysyłają DOKŁADNIE obejrzany plik — bez
  // ponownego generowania (wcześniej druga budowa mogła dać inny PDF niż ten
  // sprawdzony, a na iPhonie długie generowanie gasiło aktywację okna
  // udostępniania). Bramka braków krytycznych zostaje. Raport zmienił się od
  // podglądu → nic nie wychodzi: podgląd budujemy od nowa, do ponownego obejrzenia.
  const sendFromPreview = async (share) => {
    if (!preview) return
    if (previewStale) {
      toast.info('Raport zmienił się od otwarcia podglądu — podgląd odświeżony. Sprawdź go i wyślij ponownie.', { duration: 6000 })
      await openPreview()
      return
    }
    if (!(await ensureValidOrConfirm(report, confirm))) return
    const { blob, filename } = preview
    try {
      if (share) {
        if (await shareFileOrDownload(blob, filename, 'application/pdf')) toast.success('Udostępniono')
      } else {
        downloadBlob(blob, filename)
        toast.success('PDF pobrany')
      }
    } catch (e) {
      toast.error('Błąd: ' + (e.message || e))
    }
  }
  const sharePreview = () => sendFromPreview(true)
  const downloadPreview = () => sendFromPreview(false)

  return {
    toast, confirm, savedAt, saveFailed, unsaved, discardDraft, saveAndExit,
    conflict, keepMine, takeTheirs,
    downloading, sending, previewing, preview,
    locked, unlock,
    finishReport, sendToDevice, downloadPdf, downloadPackage, sharePdf, sharePackage,
    emailReport, openPreview, closePreview, previewStale, sharePreview, downloadPreview,
  }
}
