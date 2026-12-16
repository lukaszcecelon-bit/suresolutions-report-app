import { timeHHMM, formatDurationShort } from '../../../utils/commissioningTime.js'
import { useMediaQuery } from '../../../utils/useMediaQuery.js'

// Tabela logu zatrzymań — współdzielona przez Fazę 2 (na żywo) i Fazę 3
// (podsumowanie). Każdy wiersz ma przycisk edycji wywołujący onEdit(id).
//
// D5 (audyt v1.29, E3, v1.35): na telefonie siedem kolumn nie mieści się —
// „8 min 0 s" łamało się w trzy linie, a „Media" i „✎ Edytuj" wychodziły poza
// ekran, więc edycja zatrzymania wymagała przewijania w bok. Poniżej 640 px
// każde zatrzymanie jest kartą z przyciskiem edycji zawsze w zasięgu kciuka.
export default function StopsTable({ stops, onEdit }) {
  const wide = useMediaQuery('(min-width: 640px)')
  return wide ? <StopsGrid stops={stops} onEdit={onEdit} /> : <StopsCards stops={stops} onEdit={onEdit} />
}

function reasonLabel(s) {
  return s.reason
    ? (s.reason === 'Inne' && s.customReason ? s.customReason : s.reason)
    : <span className="text-amber-600 dark:text-amber-400">brak powodu</span>
}

function MediaCount({ media, fallback = null }) {
  const photos = (media || []).filter((m) => m.kind === 'image').length
  const videos = (media || []).filter((m) => m.kind === 'video').length
  if (photos === 0 && videos === 0) return fallback
  return (
    <span>
      {photos > 0 && <span>📷 {photos}</span>}
      {photos > 0 && videos > 0 && <span> · </span>}
      {videos > 0 && <span>🎬 {videos}</span>}
    </span>
  )
}

function EditButton({ onClick, n }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="btn-sm bg-white text-sure-blue border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-blue-300 dark:border-gray-600 dark:hover:bg-gray-600 whitespace-nowrap"
      aria-label={`Edytuj zatrzymanie ${n}`}
    >
      ✎ Edytuj
    </button>
  )
}

function StopsCards({ stops, onEdit }) {
  return (
    <ul className="divide-y divide-gray-100 dark:divide-gray-700" data-testid="stops-cards">
      {stops.map((s, i) => (
        <li key={s.id} className="py-2.5 flex items-start gap-3">
          <span className="index-badge mt-0.5 shrink-0">{i + 1}</span>
          <div className="flex-1 min-w-0 text-sm">
            <div className="flex flex-wrap items-baseline gap-x-2 text-gray-600 dark:text-gray-300">
              <span className="tabular-nums font-medium text-sure-dark dark:text-gray-100">{timeHHMM(s.startAt)}</span>
              <span className="tabular-nums whitespace-nowrap">{formatDurationShort(s.durationMs)}</span>
              <span className="whitespace-nowrap"><MediaCount media={s.media} /></span>
            </div>
            <div className="mt-0.5 break-words">{reasonLabel(s)}</div>
            {s.comment && (
              <div className="mt-0.5 text-xs text-gray-600 dark:text-gray-300 break-words">{s.comment}</div>
            )}
          </div>
          <div className="shrink-0">
            <EditButton onClick={() => onEdit(s.id)} n={i + 1} />
          </div>
        </li>
      ))}
    </ul>
  )
}

function StopsGrid({ stops, onEdit }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-gray-500 dark:text-gray-400">
          <tr>
            <th className="py-2 pr-2">Nr</th>
            <th className="py-2 pr-2">Godzina</th>
            <th className="py-2 pr-2">Czas</th>
            <th className="py-2 pr-2">Powód</th>
            <th className="py-2 pr-2">Komentarz</th>
            <th className="py-2 pr-2">Media</th>
            <th className="py-2 pr-2 text-right">Akcje</th>
          </tr>
        </thead>
        <tbody>
          {stops.map((s, i) => (
            <tr key={s.id} className="border-t border-gray-100 dark:border-gray-700">
              <td className="py-2 pr-2"><span className="index-badge">{i + 1}</span></td>
              <td className="py-2 pr-2 tabular-nums whitespace-nowrap">{timeHHMM(s.startAt)}</td>
              <td className="py-2 pr-2 tabular-nums whitespace-nowrap">{formatDurationShort(s.durationMs)}</td>
              <td className="py-2 pr-2">{reasonLabel(s)}</td>
              <td className="py-2 pr-2 text-gray-600 dark:text-gray-300">{s.comment || '—'}</td>
              <td className="py-2 pr-2 text-gray-600 dark:text-gray-300 whitespace-nowrap">
                <MediaCount media={s.media} fallback="—" />
              </td>
              <td className="py-2 pr-2 text-right">
                <EditButton onClick={() => onEdit(s.id)} n={i + 1} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
