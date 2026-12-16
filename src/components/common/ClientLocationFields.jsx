import { useMemo } from 'react'
import SuggestInput from './SuggestInput.jsx'
import { suggestClients, suggestLocations } from '../../utils/suggestions.js'

// Pola „klient" i „lokalizacja" z podpowiedziami z wcześniejszych raportów
// (sekcja A Serwisu i SAT/FAT, 5d, v1.26). Dwie komórki siatki — rodzic daje
// `grid`. Klient i lokalizacja mieszkają w header (v0.52); `onChange(k, v)`
// idzie przez updateHeader rodzica, żeby numer raportu przeliczył się tak samo.
export default function ClientLocationFields({ header, onChange, clientLabel, locationLabel }) {
  // Memo: podpowiedzi czytają cały localStorage — nie przy każdym klawiszu.
  const clientSug = useMemo(() => suggestClients(), [])
  const locationSug = useMemo(() => suggestLocations(header.client), [header.client])
  return (
    <>
      <div className="min-w-0">
        <label className="field-label">{clientLabel}</label>
        <SuggestInput type="text" className="field-input"
          suggestions={clientSug}
          value={header.client || ''}
          onChange={(e) => onChange('client', e.target.value)} />
      </div>
      <div className="min-w-0">
        <label className="field-label">{locationLabel}</label>
        <SuggestInput type="text" className="field-input"
          suggestions={locationSug}
          value={header.location || ''}
          onChange={(e) => onChange('location', e.target.value)} />
      </div>
    </>
  )
}
