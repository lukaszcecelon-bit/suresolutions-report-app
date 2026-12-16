import { timeHHMM, formatDurationShort } from '../../../utils/commissioningTime.js'

// Tabela logu zatrzymań — współdzielona przez Fazę 2 (na żywo) i Fazę 3
// (podsumowanie). Każdy wiersz ma przycisk edycji wywołujący onEdit(id).
export default function StopsTable({ stops, onEdit }) {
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
          {stops.map((s, i) => {
            const photos = (s.media || []).filter((m) => m.kind === 'image').length
            const videos = (s.media || []).filter((m) => m.kind === 'video').length
            return (
              <tr key={s.id} className="border-t border-gray-100 dark:border-gray-700">
                <td className="py-2 pr-2"><span className="index-badge">{i + 1}</span></td>
                <td className="py-2 pr-2 tabular-nums">{timeHHMM(s.startAt)}</td>
                <td className="py-2 pr-2 tabular-nums">{formatDurationShort(s.durationMs)}</td>
                <td className="py-2 pr-2">
                  {s.reason
                    ? (s.reason === 'Inne' && s.customReason ? s.customReason : s.reason)
                    : <span className="text-amber-600 dark:text-amber-400">brak powodu</span>}
                </td>
                <td className="py-2 pr-2 text-gray-600 dark:text-gray-300">{s.comment || '—'}</td>
                <td className="py-2 pr-2 text-gray-600 dark:text-gray-300 whitespace-nowrap">
                  {photos === 0 && videos === 0 ? '—' : (
                    <span>
                      {photos > 0 && <span>📷 {photos}</span>}
                      {photos > 0 && videos > 0 && <span> · </span>}
                      {videos > 0 && <span>🎬 {videos}</span>}
                    </span>
                  )}
                </td>
                <td className="py-2 pr-2 text-right">
                  <button
                    type="button"
                    onClick={() => onEdit(s.id)}
                    className="btn-sm bg-white text-sure-blue border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-blue-300 dark:border-gray-600 dark:hover:bg-gray-600 whitespace-nowrap"
                    aria-label={`Edytuj zatrzymanie ${i + 1}`}
                  >
                    ✎ Edytuj
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
