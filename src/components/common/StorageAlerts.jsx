import { useEffect, useState } from 'react'
import { useToast } from './Toast.jsx'
import { backupAllReports, reportBackupResult } from '../../utils/syncPackage.js'

// Globalny baner błędu zapisu (v0.47, od v1.9 dla KAŻDEGO błędu — K4).
// Reaguje na zdarzenie `suresolutions:save-failed` emitowane przez
// storage.saveReport(), gdy zapis do localStorage padnie — inaczej autosave
// „udaje sukces", a praca ginie po zamknięciu aplikacji. Przepełnienie pamięci
// (quota) ma osobny tekst. Baner da się ukryć, ale wraca przy kolejnym
// nieudanym zapisie; oferuje natychmiastowy backup.
export default function StorageAlerts() {
  const toast = useToast()
  const [failure, setFailure] = useState(null) // { quota, message } | null
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onFailed = (e) => setFailure(e.detail || { quota: false, message: '' })
    const onFull = () => setFailure((f) => f || { quota: true, message: '' })
    window.addEventListener('suresolutions:save-failed', onFailed)
    window.addEventListener('suresolutions:storage-full', onFull)
    return () => {
      window.removeEventListener('suresolutions:save-failed', onFailed)
      window.removeEventListener('suresolutions:storage-full', onFull)
    }
  }, [])

  if (!failure) return null

  const runBackup = async () => {
    if (busy) return
    setBusy(true)
    try {
      // B3: przy brakach w kopii nie namawiamy do usuwania raportów.
      reportBackupResult(toast, await backupAllReports(), (n) => `Backup gotowy (${n}) — teraz usuń stare raporty`)
    } catch (e) {
      toast.error('Nie udało się zrobić backupu: ' + (e.message || e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-0 z-[120] bg-red-600 text-white shadow-lg"
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
    >
      <div className="max-w-5xl mx-auto px-4 py-2.5 flex items-center gap-3">
        <span className="text-lg leading-none shrink-0" aria-hidden="true">⚠️</span>
        <div className="flex-1 text-sm leading-snug">
          {failure.quota ? (
            <>
              <span className="font-semibold">Pamięć urządzenia pełna — zmiany NIE są zapisane.</span>{' '}
              Zrób backup i usuń stare raporty, zanim praca przepadnie.
            </>
          ) : (
            <>
              <span className="font-semibold">Zapis raportu nie powiódł się — zmiany NIE są zapisane.</span>{' '}
              Nie zamykaj aplikacji; zrób backup.{failure.message ? ` (${failure.message})` : ''}
            </>
          )}
        </div>
        <button
          onClick={runBackup}
          disabled={busy}
          className="shrink-0 text-sm font-medium px-3 py-1.5 rounded bg-white text-red-700 hover:bg-red-50 disabled:opacity-60"
        >
          {busy ? '⏳ Backup…' : '💾 Zrób backup'}
        </button>
        <button
          onClick={() => setFailure(null)}
          className="shrink-0 text-white/80 hover:text-white text-lg leading-none px-1"
          aria-label="Ukryj ostrzeżenie"
        >
          ×
        </button>
      </div>
    </div>
  )
}
