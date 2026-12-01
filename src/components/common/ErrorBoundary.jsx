import { Component } from 'react'
import { backupAllReports, downloadBlob, makeBackupFilename } from '../../utils/syncPackage.js'

// Siatka bezpieczeństwa renderowania. Bez niej dowolny wyjątek w komponencie
// = trwały biały ekran (React odmontowuje całe drzewo). Klasowy komponent —
// React nie ma hookowego odpowiednika componentDidCatch.
//
// Dwa poziomy (v1.15, W9):
//   - globalny (App) — łapie wyjątki providerów i nagłówka, pełny ekran;
//   - `inline` wokół bieżącej strony (AppShell, z `key` = trasa) — nagłówek
//     i nawigacja zostają, a przejście na inną trasę zeruje błąd.
// Oba dają wyjście z danymi: backup wszystkich raportów. Raport, którego dane
// wywołują wyjątek, wywala się przy każdym otwarciu — bez kopii nie da się go
// przenieść ani oddać do naprawy.

// Awaryjny zrzut surowych danych (JSON z localStorage), gdy pełny backup padł —
// np. uszkodzony wpis albo błąd IndexedDB. Bez zdjęć, ale tekst raportów ocaleje.
function downloadRawDump() {
  const data = {}
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && k.startsWith('suresolutions.')) data[k] = localStorage.getItem(k)
  }
  const blob = new Blob([JSON.stringify({ format: 'sure-raw-v1', exportedAt: new Date().toISOString(), data }, null, 1)], { type: 'application/json' })
  downloadBlob(blob, makeBackupFilename().replace(/\.zip$/, '_awaryjny.json'))
}

const BACKUP_INFO = {
  busy: 'Przygotowuję kopię…',
  done: 'Kopia zapisana (paczka .zip — wczytasz ją przez „Import” na liście raportów).',
  cancelled: 'Udostępnianie anulowane — kopia nie powstała.',
  raw: 'Pełna kopia się nie udała. Zapisano awaryjny plik .json z tekstem raportów (bez zdjęć) — przekaż go do naprawy.',
  error: 'Nie udało się zapisać żadnej kopii. Nie czyść danych przeglądarki i zgłoś problem.',
}

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, backup: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary złapał wyjątek renderowania:', error, info?.componentStack)
  }

  backup = async () => {
    if (this.state.backup === 'busy') return
    this.setState({ backup: 'busy' })
    try {
      const n = await backupAllReports()
      this.setState({ backup: n === null ? 'cancelled' : 'done' })
    } catch (e) {
      console.warn('Backup z ekranu błędu nie powiódł się, zrzut awaryjny', e)
      try {
        downloadRawDump()
        this.setState({ backup: 'raw' })
      } catch (e2) {
        console.error('Zrzut awaryjny nie powiódł się', e2)
        this.setState({ backup: 'error' })
      }
    }
  }

  render() {
    if (!this.state.error) return this.props.children

    const { inline } = this.props
    const message = this.state.error?.message || String(this.state.error)
    const { backup } = this.state
    return (
      <div
        role="alert"
        className={inline
          ? 'flex justify-center py-6'
          : 'min-h-full flex items-center justify-center p-6 bg-gray-100 dark:bg-gray-900'}
      >
        <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-2xl shadow-xl p-6 text-center space-y-4">
          <div className="text-5xl">⚠️</div>
          <h1 className="text-xl font-bold text-sure-dark dark:text-gray-100">Coś poszło nie tak</h1>
          <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
            Aplikacja napotkała nieoczekiwany błąd. Raporty zapisują się lokalnie na bieżąco —
            <strong> zanim spróbujesz dalej, zapisz kopię danych</strong>.
          </p>
          <div className="text-xs text-left text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-700/50 rounded-lg p-3 font-mono break-all max-h-24 overflow-auto">
            {message}
          </div>
          <div className="flex flex-col gap-2">
            <button onClick={this.backup} disabled={backup === 'busy'} className="btn-primary w-full">
              {backup === 'busy' ? '⏳ Przygotowanie kopii…' : '💾 Zapisz kopię wszystkich raportów'}
            </button>
            {backup && (
              <p className="text-sm text-gray-700 dark:text-gray-200" aria-live="polite">{BACKUP_INFO[backup]}</p>
            )}
            {inline ? (
              <button
                onClick={() => { window.location.hash = 'reports' }}
                className="btn-secondary w-full"
              >
                ← Wróć do listy raportów
              </button>
            ) : (
              <button
                onClick={() => { window.location.hash = ''; window.location.reload() }}
                className="btn-secondary w-full"
              >
                ← Wróć do strony głównej
              </button>
            )}
            <button onClick={() => window.location.reload()} className="btn-secondary w-full">
              ⟳ Przeładuj aplikację
            </button>
          </div>
        </div>
      </div>
    )
  }
}
