import LoadingOverlay from './LoadingOverlay.jsx'
import PdfPreview from './PdfPreview.jsx'
import { canShareFiles } from '../../utils/syncPackage.js'
// Baner blokady ukończonego raportu (F4). Renderowany NAD treścią strony,
// poza <fieldset disabled> — przycisk „Odblokuj" musi być klikalny.
export function LockBanner({ locked, onUnlock }) {
  if (!locked) return null
  return (
    <div className="rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-900/20 px-4 py-3 flex items-center justify-between gap-3">
      <div className="text-sm text-emerald-800 dark:text-emerald-200">
        🔒 <strong>Raport ukończony</strong> — zablokowany do edycji.
        Pobieranie i wysyłka działają normalnie.
      </div>
      <button onClick={onUnlock} className="btn-sm bg-white text-sure-dark border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600 dark:hover:bg-gray-600 shrink-0">
        ✏️ Odblokuj edycję
      </button>
    </div>
  )
}

// Wspólny pasek akcji stron raportów + overlay generowania.
// `page` to wynik useReportPage(). showFinish=false dla typów bez przycisku
// „Oznacz ukończony" (uruchomienie — tam kończy się SESJĘ, nie raport).
export default function ReportActionBar({ page, status, navigate, showFinish = true }) {
  // Telefon (iOS/Android) → systemowe okno udostępniania wprost do Teams/Maila.
  // Desktop → klasyczne pobranie pliku.
  const canShare = canShareFiles()
  const exitButton = (
    <button onClick={() => page.saveAndExit(navigate)} className="btn-secondary flex-1">
      Zapisz i wyjdź
    </button>
  )
  const actions = (
    <div className="space-y-2">
        {/* Podgląd + ZAPIS PDF na urządzenie (dysk komputera / Pliki telefonu). */}
        <div className="flex flex-col sm:flex-row gap-2">
          <button
            onClick={page.openPreview}
            disabled={page.previewing || page.downloading}
            className="btn-secondary flex-1 text-base"
            title="Zobacz gotowy raport w aplikacji (bez pobierania)"
          >
            {page.previewing ? '⏳ Przygotowanie…' : '👁 Podgląd'}
          </button>
          <button
            onClick={page.downloadPdf}
            disabled={page.downloading}
            className="btn-primary flex-[2] text-base"
            title="Zapisz PDF na dysku komputera / w Plikach telefonu"
          >
            {page.downloading ? '⏳ Generowanie…' : '💾 Zapisz PDF na urządzenie'}
          </button>
        </div>

        {/* Udostępnianie (telefon) / paczka ZIP z pełnymi zdjęciami. */}
        <div className="flex flex-col sm:flex-row gap-2">
          {canShare && (
            <button
              onClick={page.sharePdf}
              disabled={page.downloading}
              className="btn-secondary flex-1"
              title="Udostępnij PDF wprost do Teams / Maila / Plików"
            >
              {page.downloading ? '⏳' : '📲 Udostępnij PDF'}
            </button>
          )}
          <button
            onClick={canShare ? page.sharePackage : page.downloadPackage}
            disabled={page.downloading}
            className="btn-secondary flex-1"
            title="Paczka ZIP: PDF + wszystkie zdjęcia i wideo w pełnej rozdzielczości"
          >
            {page.downloading ? '⏳' : (canShare ? '📦 Udostępnij ZIP' : '📦 Zapisz ZIP')}
          </button>
          {/* L7/A4 (v1.16, D7): widoczny ZAWSZE. Edge/Chrome na Windows też umieją
              udostępniać pliki (canShare = true), a wtedy przycisk znikał z komputera.
              Z udostępnianiem → PDF jako załącznik; bez → pobranie + mailto
              z potwierdzeniem (logika w useReportPage.emailReport). */}
          <button
            onClick={page.emailReport}
            disabled={page.downloading}
            className="btn-secondary flex-1"
            title={canShare
              ? 'Otwiera okno udostępniania — wybierz pocztę (Outlook), PDF będzie załącznikiem'
              : 'Pobiera PDF i otwiera pocztę (Outlook) z tematem — załącz pobrany plik'}
          >
            {page.downloading ? '⏳' : '✉️ Wyślij mailem'}
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          {showFinish && status !== 'completed' && (
            <button onClick={page.finishReport} className="btn-success flex-1">
              ✓ Oznacz ukończony
            </button>
          )}
          <button
            onClick={() => page.sendToDevice(false)}
            disabled={page.sending}
            className="btn-secondary flex-1"
            title="PDF z zaszytymi danymi — wygląda jak zwykły raport, a druga osoba może go wczytać do apki i edytować"
          >
            {page.sending ? '⏳' : '🔄 Przenieś na inne urządzenie'}
          </button>
          {/* Zapis pliku do przenoszenia na urządzenie — na telefonie sam
              przycisk wyżej TYLKO udostępnia, a rozszerzenie udostępniania
              Teamsa na iOS nie przyjmuje pliku podanego wprost z przeglądarki
              (przyjmuje ten leżący na dysku). Sprawdzone w terenie: zapis do
              Plików → udostępnienie Z PLIKÓW pokazuje Teams. Bez tego przycisku
              ta jedyna działająca droga była dla pliku z danymi zamknięta.
              Na desktopie przycisk wyżej i tak pobiera, więc nie dublujemy. */}
          {canShare && (
            <button
              onClick={() => page.sendToDevice(true)}
              disabled={page.sending}
              className="btn-secondary flex-1"
              title="Zapisuje ten sam plik w Plikach telefonu — potem udostępnij go z aplikacji Pliki (tak działa wysyłka do Teams na iPhonie)"
            >
              {page.sending ? '⏳' : '💾 Zapisz do Plików'}
            </button>
          )}
          {exitButton}
        </div>
    </div>
  )

  return (
    <>
      <LoadingOverlay visible={page.downloading} />

      <div className="action-bar">{actions}</div>

      {page.preview && (
        <PdfPreview
          blob={page.preview.blob}
          filename={page.preview.filename}
          canShare={canShare}
          stale={page.previewStale}
          refreshing={page.previewing}
          onShare={page.sharePreview}
          onDownload={page.downloadPreview}
          onClose={page.closePreview}
        />
      )}
    </>
  )
}
