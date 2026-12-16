// Znacznik stanu raportu na kartach Startu („Wróć do pracy") i listy Raportów.
//
// E6 (audyt v1.29, v1.37): trwająca sesja uruchomienia ma własny, czerwony
// znacznik z pulsującą kropką — „Sesja trwa" albo „Postój trwa". Wcześniej
// była „Roboczy" jak każdy szkic, więc łatwo było przeoczyć stoper, który
// liczy dalej (np. zostawiony na noc). Sesja trwająca ma pierwszeństwo przed
// statusem „Ukończony" — póki stoper liczy, to jest najważniejsza informacja.
// `compact` (Start): ukończony raport pokazuje samą kłódkę.
import { liveSessionPhase } from '../../utils/reportMeta.js'

const TONES = {
  live: 'border-red-400 text-red-700 bg-red-50 font-semibold dark:border-red-500/60 dark:text-red-300 dark:bg-red-900/30',
  completed: 'border-emerald-400 text-emerald-700 bg-emerald-50 dark:border-emerald-500/50 dark:text-emerald-300 dark:bg-emerald-900/30',
  draft: 'border-amber-400 text-amber-700 bg-amber-50 dark:border-amber-500/50 dark:text-amber-300 dark:bg-amber-900/30',
}

export default function StatusBadge({ report, compact = false, className = '' }) {
  const live = liveSessionPhase(report)
  const completed = report?.status === 'completed'
  const tone = live ? 'live' : completed ? 'completed' : 'draft'
  const base = `text-xs px-2 py-0.5 rounded-full border shrink-0 inline-flex items-center gap-1 ${TONES[tone]} ${className}`

  if (live) {
    return (
      <span className={base} data-status="live">
        <span className="w-2 h-2 rounded-full bg-red-600 motion-safe:animate-pulse" aria-hidden="true" />
        {live === 'stopped' ? 'Postój trwa' : 'Sesja trwa'}
      </span>
    )
  }
  if (completed) {
    return (
      <span className={base} data-status="completed">
        {compact
          ? <><span aria-hidden="true">🔒</span><span className="sr-only">Ukończony</span></>
          : '🔒 Ukończony'}
      </span>
    )
  }
  return <span className={base} data-status="draft">Roboczy</span>
}
