import { useState } from 'react'
import { getById, newId } from './storage.js'

// Wspólne klocki stanu formularzy raportu (5d, v1.26). Wcześniej każdy
// z trzech formularzy miał własną kopię startu stanu i trójki add/update/remove
// dla każdej listy pozycji.

// Stan raportu: istniejący rekord z bazy albo świeży szkic z `defaultReport()`.
export function useReportState(reportId, defaultReport) {
  return useState(() => (reportId && getById(reportId)) || defaultReport())
}

// A16 (audyt v1.29, Z7/Z8): wartość albo funkcja `poprzednia → nowa`.
// MediaUploader oddaje zmiany jako funkcje, bo import zdjęć kończy się po
// kilku sekundach — tablica policzona na jego starcie cofała to, co w tym
// czasie zmieniło się w raporcie. Rodzic stosuje funkcję do NAJNOWSZEGO stanu.
export const resolveUpdate = (v, prev) => (typeof v === 'function' ? v(prev) : v)

const getIn = (obj, path) => path.reduce((o, k) => o?.[k], obj)
const setIn = (obj, [k, ...rest], value) =>
  ({ ...obj, [k]: rest.length ? setIn(obj?.[k] || {}, rest, value) : value })

// Operacje na liście pozycji raportu `{ id, ... }` pod kluczem `key`
// (napis albo ścieżka, np. ['participants', 'client']).
// `make()` zwraca pola nowej pozycji (bez `id`); `confirm` z useReportPage
// pyta przed usunięciem tekstem `removeMessage`. Zwykła funkcja (bez hooków),
// więc można ją wołać także w pętli i warunkowo.
export function useListField(setReport, key, { confirm, removeMessage, make = () => ({}) } = {}) {
  const path = Array.isArray(key) ? key : [key]
  const setList = (fn) => setReport((r) => setIn(r, path, fn(getIn(r, path) || [])))
  return {
    add: () => setList((l) => [...l, { id: newId(), ...make() }]),
    // `patch` — obiekt albo funkcja pozycji (najnowszej) → obiekt zmian.
    update: (id, patch) => setList((l) => l.map((x) => (x.id === id ? { ...x, ...resolveUpdate(patch, x) } : x))),
    // Media pozycji: `v` z MediaUploadera (tablica albo funkcja, patrz resolveUpdate).
    updateMedia: (id, v) => setList((l) => l.map((x) => (x.id === id ? { ...x, media: resolveUpdate(v, x.media || []) } : x))),
    remove: async (id) => {
      if (confirm && !(await confirm(removeMessage, { variant: 'danger', confirmLabel: 'Usuń' }))) return
      setList((l) => l.filter((x) => x.id !== id))
    },
    reorder: (next) => setList(() => next),
  }
}
