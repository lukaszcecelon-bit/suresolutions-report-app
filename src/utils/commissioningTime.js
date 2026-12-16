// Arytmetyka czasu sesji Uruchomienia: znaczniki ISO, dzień z pola daty,
// zmiana nocna (przesunięcie 0/1), czasy trwania. Wydzielone z
// CommissioningReport.jsx (5d, v1.26) bez zmiany zachowania.
// Dzień znacznika zawsze lokalnie przez localDateOf z time.js (D4).
import { localDateOf, todayLocal } from './time.js'

export const timeHHMM = (iso) => {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// Ustawia porę dnia (HH:MM) na istniejącej dacie rekordu, zachowując dzień.
// Używane przy ręcznej korekcie godziny rozpoczęcia zatrzymania w trybie edycji.
export function setTimeOnISO(iso, hhmm) {
  const [hh, mm] = (hhmm || '00:00').split(':').map((n) => parseInt(n, 10) || 0)
  const d = iso ? new Date(iso) : new Date()
  d.setHours(hh, mm, 0, 0)
  return d.toISOString()
}

// Znacznik dla KONKRETNEJ daty (YYYY-MM-DD) i godziny (HH:MM). Inaczej niż
// setTimeOnISO nie dziedziczy dnia po poprzedniej wartości — dzień bierze się
// zawsze z pola daty, więc godzin nie da się „przesunąć" na inną dobę.
export function isoOnDate(dateISO, hhmm) {
  const [hh, mm] = (hhmm || '00:00').split(':').map((n) => parseInt(n, 10) || 0)
  const d = new Date(`${dateISO || todayLocal()}T00:00:00`)
  d.setHours(hh, mm, 0, 0)
  return d.toISOString()
}

// Zmiana nocna (L2, v1.12): znacznik leży w dniu z pola daty (przesunięcie 0)
// albo w następnym (1). Przesunięcie zmienia się TYLKO jawnie — polem
// „następnego dnia" — nigdy samo przy wpisywaniu godziny (stany pośrednie typu
// „01:50" przy pisaniu „14:50" nie mogą przerzucić końca na kolejną dobę).
export function addDays(dateISO, n) {
  const d = new Date(`${dateISO || todayLocal()}T12:00:00`)
  d.setDate(d.getDate() + n)
  return localDateOf(d.toISOString())
}
export function dayOffset(dateISO, iso) {
  if (!iso || !dateISO) return 0
  const a = new Date(`${dateISO}T12:00:00`)
  const b = new Date(`${localDateOf(iso)}T12:00:00`)
  return Math.round((b - a) / 86400000)
}
export const clampOffset = (n) => (n >= 1 ? 1 : 0)
// Znacznik przeniesiony na `dateISO` z zachowaniem przesunięcia 0/1 wobec `fromDate`.
// D8 (audyt v1.29, Z30): zmienia się tylko dzień — godzina, sekundy i ms
// zostają. Przedtem szło przez HH:MM, więc sesja na żywo 08:00:10–08:00:50
// po zmianie daty trwała 0 s, a każdy znacznik przesuwał się do ±59 s.
export function moveKeepingOffset(iso, fromDate, dateISO) {
  if (!iso) return iso
  const [y, mo, da] = addDays(dateISO, clampOffset(dayOffset(fromDate, iso))).split('-').map(Number)
  const d = new Date(iso)
  d.setFullYear(y, mo - 1, da) // lokalnie: ta sama pora dnia także przy zmianie czasu
  return d.toISOString()
}

// Zatrzymanie w zmianie nocnej (audyt v1.12): setTimeOnISO zachowuje dzień
// poprzedniej wartości, więc „01:00" w sesji 22:00–06:00 lądowało PRZED startem.
// Gdy wynik wypada poza sesję, a ta sama godzina dobę później/wcześniej mieści
// się w niej — bierzemy tamten dzień. Sesja trwająca (bez końca) liczy się do „teraz".
function shiftDays(iso, n) {
  const d = new Date(iso)
  d.setDate(d.getDate() + n)   // lokalnie — ta sama godzina także przy zmianie czasu
  return d
}
export function stopOnSessionDay(iso, sessionStart, sessionEnd) {
  if (!sessionStart) return iso
  const t = new Date(iso).getTime()
  const s = new Date(sessionStart).getTime()
  const e = sessionEnd ? new Date(sessionEnd).getTime() : Date.now()
  const next = shiftDays(iso, 1)
  const prev = shiftDays(iso, -1)
  if (t < s && next.getTime() <= e) return next.toISOString()
  if (t > e && prev.getTime() >= s) return prev.toISOString()
  return iso
}

export function formatDuration(ms) {
  if (ms < 0) ms = 0
  const totalSec = Math.floor(ms / 1000)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function formatDurationShort(ms) {
  if (ms < 0) ms = 0
  const totalSec = Math.floor(ms / 1000)
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  if (m === 0) return `${s} s`
  return `${m} min ${s} s`
}

// Dostępność maszyny w sesji (C5, audyt v1.29, E7, v1.37): (czas sesji −
// czas zatrzymań) / czas sesji, w procentach z jednym miejscem po przecinku.
// Jedna funkcja dla podsumowania, PDF i eksportu analitycznego — wcześniej
// eksport liczył na zaokrąglonych minutach, więc liczby mogły się rozjechać
// o 0,1 %. Bez sesji (brak mianownika) → null: „brak danych" to nie „0 %".
// Przestoje dłuższe niż sesja (błąd wpisu ręcznego) dają 0, nie wynik ujemny.
export function availabilityPct(sessionMs, stopMs) {
  if (!(sessionMs > 0)) return null
  const up = Math.max(0, sessionMs - (stopMs || 0))
  return Math.round((up / sessionMs) * 1000) / 10
}
export const formatPct = (v) => (v == null ? '—' : `${v.toFixed(1).replace('.', ',')} %`)

// Samo-naprawa raportów ręcznych (patrz CommissioningReport): koniec w
// następnym dniu jest prawidłowy tylko przy zmianie nocnej — godzina końca
// PRZED godziną startu (L2, v1.12).
export function endOffsetOk(start, end, date) {
  const off = dayOffset(date, end)
  if (off === 0) return true
  return off === 1 && !!start && timeHHMM(end) < timeHHMM(start)
}
