import { loadAll } from './storage.js'

// Jedna, wspólna reguła numeru raportu: {PREFIX}-{nr projektu}-{data}.
// Wcześniej 6 komponentów raportów miało niemal identyczne kopie
// `computeReportNumber`, a prefiksy były zaszyte jeszcze raz w storage.cloneReport.
//
// prevNumber: gdy numer projektu jest pusty, ZACHOWUJEMY dotychczasowy numer
// (ręczny / ze starych raportów sprzed auto-numeracji) zamiast go kasować.
// Wcześniej serwis i lekcja kasowały ręczny numer przy pustym projekcie —
// gryzło to najstarsze raporty serwisowe. Uruchomienie/prototyp/SAT-FAT miały
// ten guard; teraz wszystkie typy działają tak samo.
//
// Licznik (L5, v1.12): drugi raport tego samego typu, projektu i dnia dostaje
// `-2`, trzeci `-3` itd. Wcześniej oba miały identyczny numer i identyczną
// nazwę pliku PDF. selfId = id liczonego raportu (sam ze sobą nie koliduje);
// raz nadany numer z licznikiem zostaje, dopóki nikt inny go nie zajmie.
export function computeReportNumber(prefix, projectNumber, date, prevNumber = '', selfId = null) {
  const pn = (projectNumber || '').trim()
  if (!pn) return prevNumber || ''
  const base = `${prefix}-${pn}-${date || ''}`
  const taken = new Set()
  for (const r of loadAll()) {
    if (r.id !== selfId && r.header?.reportNumber) taken.add(r.header.reportNumber)
  }
  // Numer bazowy, który raport JUŻ ma, zostaje nawet przy kolizji (audyt v1.12):
  // duplikaty sprzed v1.12 nie mogą po cichu dostać `-2` przy edycji nagłówka —
  // klient mógł już dostać PDF z tym numerem. Licznik dostaje tylko numer nowy.
  if (prevNumber === base) return prevNumber
  const ownSuffix = prevNumber && prevNumber.startsWith(base + '-') && /^\d+$/.test(prevNumber.slice(base.length + 1))
  if (ownSuffix && !taken.has(prevNumber)) return prevNumber
  if (!taken.has(base)) return base
  for (let n = 2; ; n++) {
    if (!taken.has(`${base}-${n}`)) return `${base}-${n}`
  }
}
