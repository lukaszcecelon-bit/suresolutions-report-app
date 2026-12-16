import { useState } from 'react'
import { getById, newId } from './storage.js'

// Wspólne klocki stanu formularzy raportu (5d, v1.26). Wcześniej każdy
// z trzech formularzy miał własną kopię startu stanu i trójki add/update/remove
// dla każdej listy pozycji.

// Stan raportu: istniejący rekord z bazy albo świeży szkic z `defaultReport()`.
export function useReportState(reportId, defaultReport) {
  return useState(() => (reportId && getById(reportId)) || defaultReport())
}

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
    update: (id, patch) => setList((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x))),
    remove: async (id) => {
      if (confirm && !(await confirm(removeMessage, { variant: 'danger', confirmLabel: 'Usuń' }))) return
      setList((l) => l.filter((x) => x.id !== id))
    },
    reorder: (next) => setList(() => next),
  }
}
