// Karta jednej pozycji listy (czynność, część, test, usterka, wpis notatek)
// i przycisk „+ Dodaj …" pod listą (5d, v1.26).
//
// Górny wiersz: uchwyt ≡, numer, skrót opisu (albo własne pole `head`) i ✕.
// `removeLabel` to aria-label przycisku usuwania — testy E2E szukają go po
// nazwie („Usuń czynność", „Usuń wpis"…), więc nazwy muszą zostać bez zmian.
export function ListItemCard({ index, dragHandle, summary, fallback, head, onRemove, removeLabel, children }) {
  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-3 bg-gray-50 dark:bg-gray-700/40">
      <div className="flex items-center gap-2">
        {dragHandle}
        <span className="index-badge">{index + 1}</span>
        {head ?? (
          <span className="text-xs text-gray-500 dark:text-gray-400 flex-1 truncate">
            {summary ? summary.slice(0, 60) : fallback}
          </span>
        )}
        <button
          onClick={onRemove}
          className="btn-icon bg-red-600 hover:bg-red-700 focus:ring-red-500/40"
          aria-label={removeLabel}
        >✕</button>
      </div>
      {children}
    </div>
  )
}

export function AddButton({ onClick, children, className = 'mt-3' }) {
  return (
    <button
      onClick={onClick}
      className={`${className} btn-sm bg-white text-sure-dark border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600 dark:hover:bg-gray-600 w-full`}
    >
      {children}
    </button>
  )
}
