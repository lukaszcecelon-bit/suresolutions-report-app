// Kafelek liczby w podsumowaniu sesji.
export default function Stat({ label, value, mono }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider opacity-70">{label}</div>
      <div className={'mt-1 text-2xl font-bold ' + (mono ? 'font-mono tabular-nums' : '')}>{value}</div>
    </div>
  )
}
