import { useState } from 'react'
import MediaUploader from '../../common/MediaUploader.jsx'
import { resolveUpdate } from '../../../utils/useReportForm.js'
import { MicTextarea } from '../../common/VoiceMic.jsx'
import { timeHHMM } from '../../../utils/commissioningTime.js'

// Modal edycji istniejącego zatrzymania (Faza 2 i 3). Edycja „na żywo":
// każda zmiana idzie od razu do raportu (onPatch*), więc MediaUploader działa
// wprost na rekordzie — bez rozjazdu szkic/zapis i osieroconych blobów.
// D22: zatrzymanie dodane ręcznie startuje bez powodu — okno nie zamknie się,
// dopóki powód nie zostanie wybrany (można je za to usunąć).
export default function EditStopModal({ stop, reasons, onPatch, onPatchStart, onPatchDuration, onDelete, onClose }) {
  const [reasonMissing, setReasonMissing] = useState(false)
  const close = () => {
    if (!stop.reason) {
      setReasonMissing(true)
      document.getElementById('edit-stop-reason')?.focus()
      return
    }
    onClose()
  }
  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-gray-800 rounded-xl w-full max-w-md p-5 space-y-4 my-4 max-h-[calc(100vh-2rem)] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold dark:text-gray-100">Edytuj zatrzymanie</h3>
          <button
            onClick={close}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-xl leading-none px-1"
            aria-label="Zamknij"
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="field-label">Godzina rozpoczęcia</label>
            <input
              type="time"
              className="field-input"
              value={timeHHMM(stop.startAt)}
              onChange={(e) => { if (e.target.value) onPatchStart(e.target.value) }}
            />
          </div>
          <div>
            <label className="field-label">Czas trwania</label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="0"
                className="field-input"
                value={Math.floor((stop.durationMs || 0) / 60000)}
                onChange={(e) => {
                  const min = Math.max(0, parseInt(e.target.value || '0', 10) || 0)
                  const sec = Math.floor(((stop.durationMs || 0) % 60000) / 1000)
                  onPatchDuration((min * 60 + sec) * 1000)
                }}
              />
              <span className="text-xs text-gray-500 dark:text-gray-400">min</span>
              <input
                type="number"
                min="0"
                max="59"
                className="field-input"
                value={Math.floor(((stop.durationMs || 0) % 60000) / 1000)}
                onChange={(e) => {
                  const sec = Math.min(59, Math.max(0, parseInt(e.target.value || '0', 10) || 0))
                  const min = Math.floor((stop.durationMs || 0) / 60000)
                  onPatchDuration((min * 60 + sec) * 1000)
                }}
              />
              <span className="text-xs text-gray-500 dark:text-gray-400">s</span>
            </div>
          </div>
        </div>

        <div>
          <label className="field-label" htmlFor="edit-stop-reason">Powód zatrzymania *</label>
          <select
            id="edit-stop-reason"
            className={'field-input' + (reasonMissing && !stop.reason ? ' border-red-500 ring-2 ring-red-500/30' : '')}
            value={stop.reason || ''}
            aria-invalid={reasonMissing && !stop.reason}
            onChange={(e) => { setReasonMissing(false); onPatch({ reason: e.target.value }) }}
          >
            <option value="" disabled>— wybierz powód —</option>
            {reasons.map((r) => <option key={r} value={r}>{r}</option>)}
            {/* Powód spoza listy (usunięty później z Ustawień) — zostaje widoczny. */}
            {stop.reason && !reasons.includes(stop.reason) && <option value={stop.reason}>{stop.reason}</option>}
          </select>
          {reasonMissing && !stop.reason && (
            <p className="text-sm text-red-600 mt-1" role="alert">Wybierz powód zatrzymania albo usuń ten wpis.</p>
          )}
        </div>
        {stop.reason === 'Inne' && (
          <div>
            <label className="field-label">Opisz powód</label>
            <input
              type="text"
              className="field-input"
              value={stop.customReason || ''}
              onChange={(e) => onPatch({ customReason: e.target.value })}
            />
          </div>
        )}
        <div>
          <label className="field-label">Komentarz</label>
          <MicTextarea
            value={stop.comment || ''}
            onChange={(e) => onPatch({ comment: e.target.value })}
            placeholder="Krótki opis sytuacji…"
          />
        </div>
        <div>
          <label className="field-label">Dokumentacja foto / wideo</label>
          <MediaUploader
            media={stop.media || []}
            onChange={(v) => onPatch((s) => ({ media: resolveUpdate(v, s.media || []) }))}
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-gray-200 dark:border-gray-700">
          <button
            onClick={onDelete}
            className="btn-secondary flex-1 text-red-600 dark:text-red-400 border-red-300 dark:border-red-700 hover:bg-red-50 dark:hover:bg-red-900/20"
          >
            🗑 Usuń zatrzymanie
          </button>
          <button onClick={close} className="btn-success flex-1">
            Gotowe
          </button>
        </div>
      </div>
    </div>
  )
}
