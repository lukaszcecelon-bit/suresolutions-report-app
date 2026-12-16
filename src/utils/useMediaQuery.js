import { useEffect, useState } from 'react'

// Czy zapytanie CSS o media jest spełnione — z odświeżeniem przy obrocie
// telefonu albo zmianie szerokości okna.
//
// Po co hook, a nie same klasy `sm:hidden` / `hidden sm:block`: przy dwóch
// wersjach układu w DOM ta sama treść występuje dwa razy (raz ukryta), więc
// czytnik ekranu i wyszukiwanie tekstu widzą duplikaty. Renderujemy tylko jedną.
export function useMediaQuery(query) {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false)
  const [matches, setMatches] = useState(get)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mql = window.matchMedia(query)
    const onChange = () => setMatches(mql.matches)
    onChange()
    // Safari < 14 zna tylko addListener/removeListener.
    if (mql.addEventListener) mql.addEventListener('change', onChange)
    else mql.addListener?.(onChange)
    return () => {
      if (mql.removeEventListener) mql.removeEventListener('change', onChange)
      else mql.removeListener?.(onChange)
    }
  }, [query])
  return matches
}
