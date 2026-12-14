import { useEffect, useState } from 'react'
import { useToast, useConfirm } from '../components/common/Toast.jsx'
import { useAutoSave } from './useAutoSave.js'
import { isBlankReport, lessonPoints } from './reportFields.js'
import { getDesignEmail } from './settings.js'
import { remove, collectMediaIds } from './storage.js'
import { formatBytes } from './text.js'
import { TRANSFER_BUILDERS } from './pdfGenerator.js'
import { missingPhotosMessage } from './pdf/core.js'
import { ensureValidOrConfirm } from './validateReport.js'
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
export function useReportPage({ report, setReport, buildPackage, buildPdf }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [downloading, setDownloading] = useState(false)
  const [sending, setSending] = useState(false)
  const [unlocked, setUnlocked] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [preview, setPreview] = useState(null) // { blob, filename } | null

  // Debounced auto-save (300ms idle) — keeps typing smooth without losing data.
  // setReport → autosave może wczytać nowszą wersję z innej karty (W7, v1.17).
  const { savedAt, saveFailed, conflict, keepMine, takeTheirs, reloadedAt } = useAutoSave(report, { setReport })
  useEffect(() => {
    if (reloadedAt) toast.info('Wczytano zmiany zapisane w innej karcie lub oknie')
  }, [reloadedAt]) // eslint-disable-line react-hooks/exhaustive-deps

  const locked = report.status === 'completed' && !unlocked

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
    remove(report.id)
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
    if (!(await confirm('Oznaczyć raport jako ukończony? Zostanie zablokowany do edycji (możesz odblokować), a pobieranie paczki będzie nadal możliwe.', {
      confirmLabel: 'Oznacz', title: 'Zakończenie raportu',
    }))) return
    setReport((r) => ({ ...r, status: 'completed' }))
    toast.success('Raport ukończony i zablokowany do edycji')
  }

  // Przeniesienie na inne urządzenie — od v1.4 zwykły PDF raportu z ZASZYTĄ
  // paczką danych (patrz pdfAttachment.js). Wcześniej wychodził osobny plik
  // `.suresync`: dwa różne pliki na to samo, nietypowe rozszerzenie blokowane
  // przez pocztę/Teams, a odbiorca samego PDF-a nie mógł go wczytać do edycji.
  // Fallback na starą paczkę zostaje dla typów spoza rejestru builderów.
  // Zdjęcia, których nie ma na tym urządzeniu, nie trafiają do PDF-a (P3) —
  // mówimy to wprost, osobnym, trwalszym komunikatem obok „sukcesu".
  const warnMissing = (n) => { if (n > 0) toast.error(missingPhotosMessage(n), { duration: 8000 }) }

  const sendToDevice = async (forceDownload = false) => {
    setSending(true)
    try {
      const buildTransfer = TRANSFER_BUILDERS[report.type]
      const { blob, filename, missingPhotos } = buildTransfer
        ? await buildTransfer(report)
        : { blob: await exportReportPackage(report), filename: makePackageFilename(report) }
      // Rozmiar w komunikacie, bo to jest właśnie to, na czym wysyłka się
      // wykłada: skrzynki tną załączniki na 20 MB. Wideo zostaje na tym
      // urządzeniu (profil 'lite'), więc mówimy o tym wprost.
      const skippedVideos = collectMediaIds(report).videos.size
      const details = formatBytes(blob.size)
        + (skippedVideos > 0 ? ` · bez wideo (${skippedVideos}) — zostaje na tym urządzeniu` : '')
      // Ostrzeżenie PRZED udostępnieniem, nie po nim (audyt P3, Z2).
      warnMissing(missingPhotos)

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
      const { blob, filename, missingPhotos } = await builder(report)
      warnMissing(missingPhotos) // przed udostępnieniem (audyt P3, Z2)
      if (share) {
        const ok = await shareFileOrDownload(blob, filename, mime)
        // ok=false → użytkownik anulował systemowe okno; nie pokazujemy sukcesu.
        if (ok) toast.success('Udostępniono')
      } else {
        downloadBlob(blob, filename)
        toast.success(okMsg)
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
  // `to`/`subject`/`body` — od v1.22 ten sam przebieg wysyła ticket do konstrukcji
  // (sendToDesign). Okno udostępniania nie przyjmuje adresata, więc adres idzie
  // wtedy do schowka; mailto (bez udostępniania) dostaje go wprost w polu „Do”.
  const mailPdf = async ({ to = '', subject, body, beforeShare } = {}) => {
    const builder = buildPdf || buildPackage
    if (!builder) return
    if (!(await ensureValidOrConfirm(report, confirm))) return
    setDownloading(true)
    try {
      const { blob, filename, missingPhotos } = await builder(report)
      warnMissing(missingPhotos)
      // L7 (v1.12): gdzie system umie udostępnić plik (Windows/macOS w Chrome
      // i Edge), PDF idzie do poczty JAKO ZAŁĄCZNIK. mailto: załączać nie umie —
      // wtedy plik ląduje w Pobranych i trzeba świadomie potwierdzić, że wiadomo,
      // skąd go dołączyć; wcześniej łatwo było wysłać klientowi pustego maila.
      // Audyt v1.12: błąd systemowego okna (np. wygasła aktywacja po długim
      // generowaniu PDF) nie może kończyć się cichym pobraniem — wtedy idziemy
      // ścieżką mailto z potwierdzeniem, jak na urządzeniu bez udostępniania.
      const sharing = canShareFiles()
      if (sharing && beforeShare) beforeShare()
      const outcome = sharing ? await shareOrDownloadOutcome(blob, filename) : null
      if (outcome === 'shared') { toast.success('Udostępniono'); return }
      if (outcome === 'cancelled') return
      if (outcome !== 'downloaded') downloadBlob(blob, filename)
      setDownloading(false)   // nakładka „Generowanie…" przykrywałaby pytanie
      if (!(await confirm(
        `PDF zapisano w folderze Pobrane jako „${filename}”.\n\nPoczta NIE dołączy go sama — po otwarciu wiadomości przeciągnij ten plik do maila.`,
        { title: 'Załącz PDF ręcznie', confirmLabel: 'Otwórz pocztę', cancelLabel: 'Anuluj' },
      ))) return
      const num = report.header?.reportNumber || 'raport'
      const subj = subject || `Raport ${num}`
      const text = `Dzień dobry,\n\n${body || `w załączeniu raport ${num}.`}\n\n(Załącz pobrany plik „${filename}" z folderu Pobrane.)\n\nPozdrawiam`
      const a = document.createElement('a')
      // „@” zostaje czytelne — część klientów poczty nie dekoduje %40 w polu „Do”.
      a.href = `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(text)}`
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

  const emailReport = () => mailPdf()

  // „Wyślij do konstrukcji” (ticket z montażu, v1.22). Adres z Ustawień (D11).
  // Schowek PRZED generowaniem PDF-a: zapis do schowka wymaga świeżego kliknięcia,
  // a generowanie ze zdjęciami trwa — po nim przeglądarka mogłaby odmówić.
  // Zwraca false, gdy adresu brak — pasek akcji kieruje wtedy do Ustawień.
  const sendToDesign = async () => {
    const to = getDesignEmail()
    if (!to) return false
    let copied = false
    try { await navigator.clipboard.writeText(to); copied = true } catch {}
    const num = report.header?.reportNumber || 'ticket'
    const n = lessonPoints(report).filter((p) => (p.text || '').trim() || p.media?.length).length
    await mailPdf({
      to,
      subject: `Ticket z montażu ${num}`,
      body: `w załączeniu ticket z montażu ${num}${n ? ` (punkty: ${n})` : ''}.`,
      // Toast przed oknem udostępniania — po nim monter jest już w poczcie/Teams.
      beforeShare: () => toast.info(copied
        ? `Adres ${to} skopiowany — wklej go w polu „Do”`
        : `Wyślij na adres: ${to}`, { duration: 6000 }),
    })
    return true
  }

  // Podgląd PDF w aplikacji — BEZ bramki walidacji (można podejrzeć też szkic).
  // Buduje ten sam PDF co wysyłka i przekazuje go do <PdfPreview>.
  const openPreview = async () => {
    const builder = buildPdf || buildPackage
    if (!builder) return
    setPreviewing(true)
    try {
      const artifact = await builder(report)
      setPreview(artifact)
      warnMissing(artifact.missingPhotos)
    } catch (e) {
      toast.error('Błąd podglądu: ' + (e.message || e))
    } finally {
      setPreviewing(false)
    }
  }
  const closePreview = () => setPreview(null)

  return {
    toast, confirm, savedAt, saveFailed, unsaved, discardDraft,
    conflict, keepMine, takeTheirs,
    downloading, sending, previewing, preview,
    locked, unlock,
    finishReport, sendToDevice, downloadPdf, downloadPackage, sharePdf, sharePackage,
    emailReport, sendToDesign, openPreview, closePreview,
  }
}
