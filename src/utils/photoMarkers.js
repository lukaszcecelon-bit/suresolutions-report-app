// P2 (audyt v1.29, v1.42): numerowane znaczniki na zdjęciu z legendą w PDF.
// Numer NIE jest zapisany w kształcie — wynika z kolejności znaczników na liście
// kształtów (1, 2, 3…). Dzięki temu po usunięciu, cofnięciu albo ponownej edycji
// numeracja jest zawsze ciągła, a obraz spłaszczony i legenda w PDF liczą ją
// z tej samej zapisanej listy (D33).

export const isMarker = (s) => !!s && s.type === 'marker'

// id kształtu → numer znacznika (od 1).
export function markerNumbers(shapes) {
  const out = new Map()
  let n = 0
  for (const s of shapes || []) if (isMarker(s)) out.set(s.id, ++n)
  return out
}

// Pozycje legendy: tylko znaczniki z opisem, z numerem jak na zdjęciu.
export function markerLegend(shapes) {
  const out = []
  let n = 0
  for (const s of shapes || []) {
    if (!isMarker(s)) continue
    n += 1
    const label = String(s.label || '').trim()
    if (label) out.push({ n, label })
  }
  return out
}
