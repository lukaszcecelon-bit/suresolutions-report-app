// Karta sekcji formularza z nagłówkiem i licznikiem po prawej (5d, v1.26).
// `count` — liczba pozycji; `aside` — własna treść zamiast licznika.
export default function SectionCard({ id, title, count, aside, children }) {
  return (
    <div id={id} className="card">
      <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-100 dark:border-gray-700">
        <h3 className="text-lg font-semibold text-sure-dark dark:text-gray-100 mb-0">{title}</h3>
        {aside ?? <span className="text-xs text-gray-500 dark:text-gray-400">{count}</span>}
      </div>
      {children}
    </div>
  )
}
