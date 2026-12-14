import { deleteImages, deleteVideos, deleteOriginals, deleteMediums, listAllMediaKeys } from './imageStore.js'
import { computeReportNumber } from './reportNumber.js'
import { todayLocal } from './time.js'

// === Format przechowywania ===
// v2: KAŻDY raport pod własnym kluczem `suresolutions.report.v2:<id>`.
// Wcześniej (v1) wszystkie raporty siedziały w jednej tablicy pod jednym
// kluczem — każdy autosave (co 300 ms pauzy w pisaniu) robił JSON.parse +
// JSON.stringify CAŁEJ bazy. Przy kilkudziesięciu raportach z długimi
// tekstami to było odczuwalne na starszych telefonach. Teraz autosave
// serializuje wyłącznie edytowany raport.
//
// Do tego cache w pamięci: localStorage czytamy raz na sesję (i po zdarzeniu
// 'storage' z innej karty), potem wszystkie loadAll()/getById() są darmowe.
// Mutacje tworzą NOWĄ tablicę cache — konsumenci (np. refresh() na Home)
// dostają świeżą referencję, więc React poprawnie re-renderuje.
const LEGACY_KEY = 'suresolutions.reports.v1'
const PREFIX = 'suresolutions.report.v2:'

// Wersja schematu pojedynczego raportu. Podbij przy zmianie kształtu danych
// i dopisz krok w migrateReport() — zamiast rozsianych po komponentach
// "if (Array.isArray(...))". Raporty migrują się przy odczycie, a trwale
// przy najbliższym zapisie (upsert stempluje aktualną wersję).
export const SCHEMA_VERSION = 4

let cache = null

const reportKey = (id) => PREFIX + id

// Pole tekstowe (stary model) → lista rekordów [{id,text,media}] (nowy model).
function strToRecords(v) {
  const txt = typeof v === 'string' ? v.trim() : ''
  return txt ? [{ id: newId(), text: txt, media: [] }] : []
}

// Migracje kształtu danych (kumulatywne, idempotentne):
//  v0→v1: service.observations string→lista; satfat.punchlist media:[]
//  v1→v2: service.recommendations string→lista; commissioning.observations
//         i .conclusions string→lista (te pola stały się listami rekordów).
//  v2→v3: satfat.conclusions string→lista rekordów.
//  v3→v4: klient i lokalizacja z pól per-typ (service.visit, satfat.info) →
//         wspólny `header`. Przedtem uruchomienie/prototyp/lekcja w ogóle nie
//         miały klienta, więc żadna analiza „per klient" nie obejmowała ich.
export function migrateReport(r) {
  if (!r || typeof r !== 'object') return r
  if ((r.schemaVersion || 0) >= SCHEMA_VERSION) return r
  const m = { ...r }
  if (m.type === 'service') {
    if (!Array.isArray(m.observations)) m.observations = strToRecords(m.observations)
    if (!Array.isArray(m.recommendations)) m.recommendations = strToRecords(m.recommendations)
  }
  if (m.type === 'satfat') {
    if (Array.isArray(m.punchlist)) m.punchlist = m.punchlist.map((p) => ({ media: [], ...p }))
    if (!Array.isArray(m.conclusions)) m.conclusions = strToRecords(m.conclusions)
  }
  if (m.type === 'commissioning') {
    if (!Array.isArray(m.observations)) m.observations = strToRecords(m.observations)
    if (!Array.isArray(m.conclusions)) m.conclusions = strToRecords(m.conclusions)
  }
  // Klient/lokalizacja → header. Stare klucze usuwamy, żeby nie powstały dwa
  // źródła prawdy (edycja w formularzu aktualizowałaby tylko jedno z nich).
  const legacy = m.type === 'service' ? m.visit : m.type === 'satfat' ? m.info : null
  if (legacy && (legacy.client || legacy.location)) {
    m.header = {
      ...m.header,
      client: m.header?.client || legacy.client || '',
      location: m.header?.location || legacy.location || '',
    }
    const stripped = { ...legacy }
    delete stripped.client
    delete stripped.location
    if (m.type === 'service') m.visit = stripped
    else m.info = stripped
  }
  m.schemaVersion = SCHEMA_VERSION
  return m
}

// Jednorazowe rozbicie starego klucza zbiorczego na klucze per raport.
function migrateLegacyKey() {
  try {
    const raw = localStorage.getItem(LEGACY_KEY)
    if (!raw) return
    const arr = JSON.parse(raw)
    if (Array.isArray(arr)) {
      for (const r of arr) {
        if (r && r.id && !localStorage.getItem(reportKey(r.id))) {
          localStorage.setItem(reportKey(r.id), JSON.stringify(r))
        }
      }
    }
    localStorage.removeItem(LEGACY_KEY)
  } catch (e) {
    console.warn('Migracja starego formatu raportów nie powiodła się', e)
  }
}

// Stan ostatniego odczytu bazy z dysku (v1.9, K3). Sprzątanie mediów MUSI
// wiedzieć, czy zbiór referencji jest kompletny: wpis, którego nie da się
// odczytać, nadal „trzyma" swoje zdjęcia — tylko nie umiemy ich policzyć.
let diskHealth = { corrupt: 0, failed: false }

function readAllFromDisk() {
  migrateLegacyKey()
  const out = []
  const health = { corrupt: 0, failed: false }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith(PREFIX)) continue
      try {
        const r = JSON.parse(localStorage.getItem(k))
        if (r && r.id) out.push(migrateReport(r))
        else health.corrupt++
      } catch {
        // pojedynczy uszkodzony wpis nie blokuje reszty bazy — ale liczymy go
        health.corrupt++
      }
    }
  } catch {
    health.failed = true
  }
  diskHealth = health
  return out
}

// Inna karta/zakładka zapisała raport → unieważnij cache (odczyt przy
// następnym loadAll). Zdarzenie 'storage' NIE odpala się w karcie, która
// sama zapisała — więc nie kasujemy własnego cache przy każdym autosave.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === LEGACY_KEY || (e.key && e.key.startsWith(PREFIX))) {
      cache = null
    }
  })
}

export function collectMediaIds(value, out) {
  if (!out) out = { photos: new Set(), originals: new Set(), videos: new Set() }
  if (value === null || typeof value !== 'object') return out
  if (Array.isArray(value)) {
    for (const v of value) collectMediaIds(v, out)
    return out
  }
  if (value.kind === 'image' && value.photoId) out.photos.add(value.photoId)
  if (value.kind === 'image' && value.originalId) out.originals.add(value.originalId)
  // Clean edit-base (non-destructive annotations) lives in the same 'originals'
  // store → include it so cleanup on delete + backup/restore carry it along.
  if (value.kind === 'image' && value.editBaseId) out.originals.add(value.editBaseId)
  if (value.kind === 'video' && value.videoId) out.videos.add(value.videoId)
  for (const k of Object.keys(value)) collectMediaIds(value[k], out)
  return out
}

// Zwracana tablica jest współdzielona (cache) — traktuj jako read-only;
// przed sortowaniem zrób kopię ([...]). Wszyscy obecni konsumenci tak robią.
export function loadAll() {
  if (!cache) cache = readAllFromDisk()
  return cache
}

// Zapis raportu z wynikiem (v1.9, K4): { ok, report, error }. Wcześniej błąd
// zapisu był połykany, a autosave i import i tak meldowały sukces — zmiany żyły
// tylko w pamięci RAM i ginęły po zamknięciu aplikacji.
// Raporty, których OSTATNI zapis padł (v1.11, audyt Z2/Z4): cache w RAM ma
// wtedy inną wersję niż dysk. Sprzątanie mediów i przeładowanie aplikacji muszą
// o tym wiedzieć — inaczej GC kasuje zdjęcia wersji z dysku, a reload gubi zmiany.
const unsavedIds = new Set()
export function hasUnsavedReports() {
  return unsavedIds.size > 0
}

// Blokada zapisu mediów (v1.11, audyt Z3): import zapisuje bloby pod id z
// paczki (mogą być starsze niż 7 dni), a raport dopiero po nich. GC, który
// zebrał referencje przed importem, uznałby je za sieroty.
let mediaWrites = 0
let mediaEpoch = 0
export async function withMediaWriteLock(fn) {
  mediaWrites++
  mediaEpoch++
  try {
    return await fn()
  } finally {
    mediaWrites--
    mediaEpoch++
  }
}

// KASOWANIE PO ZAPISIE (v1.20). Usunięcie zdjęcia/filmu z raportu kasowało plik
// z IndexedDB od razu — zanim zapis raportu się powiódł. Gdy zapis padł (pełna
// pamięć) albo czekał na wybór w konflikcie dwóch kart, na dysku zostawał raport
// wskazujący skasowane zdjęcie; nie sprawdzało też, czy ten sam plik wskazuje
// inny raport (kopia sprzed v1.9). Teraz usunięcie tylko wpisuje id do kolejki,
// a pliki znikają po UDANYM zapisie i tylko wtedy, gdy nie wskazuje ich żaden
// raport. Kolejka żyje w RAM — gdy aplikacja zginie wcześniej, plik sprzątnie
// sweepOrphanedMedia (po 7 dniach).
const pendingDeletes = { photos: new Set(), originals: new Set(), videos: new Set() }
export function queueMediaDelete({ photos = [], originals = [], videos = [] } = {}) {
  for (const x of photos) if (x) pendingDeletes.photos.add(x)
  for (const x of originals) if (x) pendingDeletes.originals.add(x)
  for (const x of videos) if (x) pendingDeletes.videos.add(x)
}

function flushMediaDeletes() {
  const { photos, originals, videos } = pendingDeletes
  if (photos.size + originals.size + videos.size === 0) return
  // RAM ≠ dysk albo import zapisuje bloby → referencje niepewne, czekamy.
  if (unsavedIds.size > 0 || mediaWrites > 0) return
  const ref = { photos: new Set(), originals: new Set(), videos: new Set() }
  for (const r of loadAll()) collectMediaIds(r, ref)
  const take = (queue, refs) => {
    const out = []
    for (const id of queue) {
      // Wskazywany (np. przez inny raport) → zostaje w kolejce; nie kasujemy.
      if (!refs.has(id)) { out.push(id); queue.delete(id) }
    }
    return out
  }
  const p = take(photos, ref.photos)
  const o = take(originals, ref.originals)
  const v = take(videos, ref.videos)
  if (p.length) deleteImages(p).catch((e) => console.warn('deleteImages failed', e))
  if (o.length) deleteOriginals(o).catch((e) => console.warn('deleteOriginals failed', e))
  if (v.length) deleteVideos(v).catch((e) => console.warn('deleteVideos failed', e))
}

// W3 (v1.12): przed stemplem wersji — migracja. Wcześniej zapis raportu ze
// starym schematem (import starego backupu) stemplował aktualną wersję bez
// przerobienia pól, więc migracja już nigdy się nie uruchamiała.
// W4 (v1.12): `keepUpdatedAt` — import zachowuje czas ostatniej EDYCJI ze
// źródła; inaczej „nowszy/starszy" w konflikcie porównuje czas importu.
export function saveReport(report, { keepUpdatedAt = false } = {}) {
  const updatedAt = keepUpdatedAt && report.updatedAt ? report.updatedAt : new Date().toISOString()
  const next = { ...migrateReport(report), schemaVersion: SCHEMA_VERSION, updatedAt }
  loadAll()
  const idx = cache.findIndex((r) => r.id === next.id)
  if (idx >= 0) {
    cache = cache.slice()
    cache[idx] = next
  } else {
    cache = [next, ...cache]
  }
  try {
    localStorage.setItem(reportKey(next.id), JSON.stringify(next))
    unsavedIds.delete(next.id)
    flushMediaDeletes()
    return { ok: true, report: next, error: null }
  } catch (e) {
    unsavedIds.add(next.id)
    // Quota / tryb prywatny: dane zostają w cache (sesja działa dalej,
    // eksport paczki wciąż możliwy) — nie wywracamy UI wyjątkiem z autosave.
    console.error('Zapis raportu do localStorage nie powiódł się', e)
    // Sygnał globalny przy KAŻDYM błędzie zapisu (nie tylko quota) — baner
    // nakłania do backupu, zanim praca przepadnie.
    if (typeof window !== 'undefined') {
      const quota = isQuotaError(e)
      window.dispatchEvent(new CustomEvent('suresolutions:save-failed', {
        detail: { quota, message: (e && e.message) || String(e) },
      }))
      if (quota) window.dispatchEvent(new CustomEvent('suresolutions:storage-full'))
    }
    return { ok: false, report: next, error: e }
  }
}

// Zgodność wstecz: zwraca sam raport. Kto musi wiedzieć, czy zapis się udał
// (autosave, import), woła saveReport().
export function upsert(report) {
  return saveReport(report).report
}

// Rozpoznanie błędu przepełnienia pamięci (różne nazwy/kody w przeglądarkach).
function isQuotaError(e) {
  return !!e && (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 || e.code === 1014
  )
}

// Margines wieku sprzątania (v1.9, K3): blob młodszy niż 7 dni nie jest
// kasowany, nawet gdy żaden raport go nie wskazuje — np. zdjęcie zapisane,
// a raport jeszcze nie (autosave w toku, błąd zapisu, przerwany import).
export const SWEEP_MIN_AGE_MS = 7 * 24 * 60 * 60 * 1000

// Czas utworzenia z id bloba: `p_<czas base36>_<losowe>` (imageStore.genId).
// Id w innym kształcie → null = wiek nieznany → nie kasujemy.
export function mediaIdTimestamp(id) {
  const m = /^[a-z]+_([0-9a-z]+)_[0-9a-z]+$/i.exec(String(id || ''))
  if (!m) return null
  const t = parseInt(m[1], 36)
  // Poniżej 2020 r. to nie znacznik czasu, tylko przypadkowy człon id.
  return Number.isFinite(t) && t >= 1577836800000 ? t : null
}

// GC osieroconych blobów w IndexedDB. Usuwanie pojedynczego zdjęcia/rekordu w
// raporcie kasuje tylko referencję w JSON, nie blob — z czasem narasta martwy
// balast. Zbieramy wszystkie ID faktycznie używane przez raporty i kasujemy
// resztę — ALE tylko gdy zbiór referencji jest pewny (v1.9, K3):
//   - któryś wpis raportu nie dał się odczytać → przerwij (jego zdjęcia
//     wyglądałyby na sieroty, a wpis może dać się naprawić),
//   - odczyt localStorage padł albo baza jest pusta → przerwij,
//   - blob młodszy niż SWEEP_MIN_AGE_MS albo o nieznanym wieku → zostaw.
// Zwraca licznik skasowanych albo { skipped: '<powód>' }.
export async function sweepOrphanedMedia({ now = Date.now() } = {}) {
  const reports = loadAll()
  if (diskHealth.failed) return { skipped: 'odczyt bazy raportów nie powiódł się' }
  if (diskHealth.corrupt > 0) return { skipped: `uszkodzone wpisy raportów: ${diskHealth.corrupt}` }
  if (reports.length === 0) return { skipped: 'brak raportów' }
  // Z2: wersja w RAM ≠ wersja na dysku → referencje niepewne.
  if (unsavedIds.size > 0) return { skipped: `niezapisane raporty: ${unsavedIds.size}` }
  // Z3: import w toku albo zakończony w trakcie zbierania referencji → przerwij.
  if (mediaWrites > 0) return { skipped: 'zapis mediów w toku' }
  const epoch = mediaEpoch
  const ref = { photos: new Set(), originals: new Set(), videos: new Set() }
  for (const r of reports) collectMediaIds(r, ref)
  const keys = await listAllMediaKeys()
  if (mediaWrites > 0 || mediaEpoch !== epoch || unsavedIds.size > 0) {
    return { skipped: 'zapis mediów albo raportu w trakcie sprzątania' }
  }
  const oldEnough = (k) => {
    const t = mediaIdTimestamp(k)
    return t !== null && now - t >= SWEEP_MIN_AGE_MS
  }
  const orphanImages = keys.images.filter((k) => !ref.photos.has(k) && oldEnough(k))
  const orphanOriginals = keys.originals.filter((k) => !ref.originals.has(k) && oldEnough(k))
  const orphanVideos = keys.videos.filter((k) => !ref.videos.has(k) && oldEnough(k))
  // medium jest kluczowane originalId → osierocone gdy jego oryginał nie jest używany
  const orphanMedium = keys.medium.filter((k) => !ref.originals.has(k) && oldEnough(k))
  await Promise.all([
    orphanImages.length ? deleteImages(orphanImages) : null,
    orphanOriginals.length ? deleteOriginals(orphanOriginals) : null,
    orphanVideos.length ? deleteVideos(orphanVideos) : null,
    orphanMedium.length ? deleteMediums(orphanMedium) : null,
  ].filter(Boolean))
  return {
    images: orphanImages.length,
    originals: orphanOriginals.length,
    videos: orphanVideos.length,
    medium: orphanMedium.length,
  }
}

export function getById(id) {
  return loadAll().find((r) => r.id === id) || null
}

// W7 (v1.17): raport prosto z localStorage, z pominięciem cache — inna karta
// (PWA z ikony + przeglądarka, dwa okna) mogła go w międzyczasie zmienić albo
// usunąć. Zwraca raport, `null` gdy wpisu nie ma, `undefined` gdy odczyt padł
// (wtedy nie wiemy nic i autosave zachowuje się jak dotąd).
export function readStoredReport(id) {
  try {
    const raw = localStorage.getItem(reportKey(id))
    if (raw == null) return null
    const r = JSON.parse(raw)
    return r && r.id ? migrateReport(r) : undefined
  } catch {
    return undefined
  }
}

// Wersja z dysku przyjęta do edytora → cache tej karty też musi ją widzieć
// (zdarzenie 'storage' bywa gubione przez karty uśpione w tle).
export function invalidateReportCache() {
  cache = null
}

// Usuwa raport i jego media — ale TYLKO te, których nie wskazuje żaden inny
// raport (v1.9, K1). Kopia z importu albo stara wersja mogła dzielić id zdjęć
// z oryginałem; skasowanie kopii zabierało oryginałowi wszystkie zdjęcia.
export function remove(id) {
  const report = getById(id)
  if (report) {
    const m = collectMediaIds(report)
    const others = { photos: new Set(), originals: new Set(), videos: new Set() }
    for (const r of loadAll()) if (r.id !== id) collectMediaIds(r, others)
    const photos = Array.from(m.photos).filter((x) => !others.photos.has(x))
    const originals = Array.from(m.originals).filter((x) => !others.originals.has(x))
    const videos = Array.from(m.videos).filter((x) => !others.videos.has(x))
    if (photos.length > 0) {
      deleteImages(photos).catch((e) => console.warn('photo cleanup failed', e))
    }
    if (originals.length > 0) {
      deleteOriginals(originals).catch((e) => console.warn('original cleanup failed', e))
    }
    if (videos.length > 0) {
      deleteVideos(videos).catch((e) => console.warn('video cleanup failed', e))
    }
  }
  loadAll()
  cache = cache.filter((r) => r.id !== id)
  unsavedIds.delete(id)
  try { localStorage.removeItem(reportKey(id)) } catch {}
}

export function newId() {
  return `r_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

// Clones a report into a fresh "template" — keeps reusable bits (header, client,
// project, conditions/params for prototypes) but **drops everything specific to
// the original visit/test**: stops, actions, parts, points, photos, descriptions,
// statuses. Goal: speed up the start of a recurring visit / next iteration.
//
// Photos are intentionally NOT cloned so the ZIP package won't ship duplicates
// referencing photos that "belong" to another visit.
export function cloneReport(source) {
  const todayISO = todayLocal
  const now = new Date().toISOString()

  const base = {
    id: newId(),
    type: source.type,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    header: {
      ...source.header,
      // Each new report must have its own unique number; date defaults to today
      reportNumber: '',
      date: todayISO(),
    },
  }

  if (source.type === 'commissioning') {
    // Numer raportu jak w serwisie: URU-{nr projektu}-{data}, przeliczany z
    // zachowanego numeru projektu (data → dziś).
    const projectNumber = source.header?.projectNumber || ''
    const date = todayISO()
    return {
      ...base,
      header: {
        ...base.header,
        projectNumber,
        reportNumber: computeReportNumber('URU', projectNumber, date),
      },
      phase: 'setup',
      sessionStartAt: null,
      sessionEndAt: null,
      activeStop: null,
      stops: [],          // never carry over stops
      observations: [],
      conclusions: [],
      generalMedia: [],
    }
  }

  if (source.type === 'service') {
    // Zachowujemy numer projektu (zwykle ten sam projekt), data → dziś,
    // numer raportu przeliczamy: RPT-{nr projektu}-{data}.
    const projectNumber = source.header?.projectNumber || ''
    const date = todayISO()
    return {
      ...base,
      header: {
        ...base.header,
        projectNumber,
        reportNumber: computeReportNumber('RPT', projectNumber, date),
      },
      // Klient i lokalizacja jadą razem z header (spread powyżej) — zwykle ten
      // sam klient i ten sam obiekt. Tu zostają już tylko godziny tej wizyty.
      visit: {
        arrival: '',                            // reset — this visit
        departure: '',
        // Kilometry ZOSTAJĄ (v0.53) — dystans do tego samego klienta się nie
        // zmienia, więc duplikat wizyty ma je już wpisane.
        travelKm: source.visit?.travelKm ?? '',
      },
      role: source.role || '',                   // keep — zwykle ten sam serwisant
      actions: [],
      parts: [],
      observations: [],                          // lista rekordów
      recommendations: [],                       // lista rekordów
      receivedBy: '',                            // reset — nowa wizyta
      visitStatus: 'completed',
    }
  }

  if (source.type === 'satfat') {
    const projectNumber = source.header?.projectNumber || ''
    const date = todayISO()
    const testType = source.testType || 'fat'
    return {
      ...base,
      header: {
        ...base.header,
        projectNumber,
        reportNumber: computeReportNumber(testType.toUpperCase(), projectNumber, date),
      },
      testType,                                            // keep — repeat odbioru same type
      info: {
        referenceDoc: source.info?.referenceDoc || '',     // keep — same procedure
        startTime: '',                                     // reset — nowa sesja odbioru
        endTime: '',
      },
      participants: {
        // Keep participant lists but strip IDs — fresh entries on a new visit
        client: (source.participants?.client || []).map((p) => ({
          id: newId(), name: p.name || '', role: p.role || '',
        })),
        vendor: (source.participants?.vendor || []).map((p) => ({
          id: newId(), name: p.name || '', role: p.role || '',
        })),
      },
      tests: [],                                            // tests are per-session — never carry over
      punchlist: [],                                        // ditto
      finalStatus: 'accepted',
      conclusions: [],                                      // lista rekordów (jak w serwisie)
      signatures: { clientName: '', clientDate: '', vendorName: '', vendorDate: '' },
      media: [],
    }
  }

  if (source.type === 'complaint') {
    // Duplikat reklamacji: zachowujemy nr projektu, część, e-mail zakupowca
    // (zwykle ta sama partia/dostawca); czyścimy zdjęcia, opis, kategorię, flagę.
    const projectNumber = source.header?.projectNumber || ''
    const date = todayISO()
    return {
      ...base,
      header: {
        ...base.header,
        projectNumber,
        reportNumber: computeReportNumber('REK', projectNumber, date),
      },
      partNo: source.partNo || '',
      supplier: source.supplier || '',   // keep — zwykle ta sama partia/dostawca
      defectCategory: '',
      blocksAssembly: false,
      description: '',
      media: [],
      buyerEmail: source.buyerEmail || '',
    }
  }

  if (source.type === 'prototype') {
    const projectNumber = source.header?.projectNumber || ''
    const date = todayISO()
    return {
      ...base,
      header: {
        ...base.header,
        projectNumber,
        reportNumber: computeReportNumber('PRT', projectNumber, date),
      },
      info: {
        component: source.info?.component || '',                 // keep — same part
        iteration: (source.info?.iteration || 1) + 1,            // bump for next iteration
        sampleMethod: source.info?.sampleMethod || 'print3d',    // keep
        sampleMethodOther: source.info?.sampleMethodOther || '',
        goal: '',                                                // each iteration sets its own
        startTime: '',                                           // reset — nowy test
        endTime: '',
        media: [],
      },
      conditions: {
        setup: source.conditions?.setup || '',                   // keep — same setup
        params: (source.conditions?.params || []).map((p) => ({  // keep — parameter template
          id: newId(), key: p.key || '', value: p.value || '',
        })),
      },
      points: [],
      overallResult: '',
      resultsMedia: [],
      observations: '',
      observationsMedia: [],
      decision: '',
      decisionNotes: '',
      media: [],
    }
  }

  if (source.type === 'lesson') {
    // Ticket z montażu: zachowujemy kontekst (projekt/etap/kategoria/rysunek),
    // czyścimy opis błędu, skutek, wnioski i numery części — nowy ticket to inny
    // problem, zwykle na innych pozycjach.
    const projectNumber = source.header?.projectNumber || ''
    const date = todayISO()
    return {
      ...base,
      header: {
        ...base.header,
        projectNumber,
        reportNumber: computeReportNumber('LL', projectNumber, date),
      },
      drawingNo: source.drawingNo || '',   // keep — zwykle ten sam rysunek/DTR
      stage: source.stage || '',           // keep — ten sam etap wykrycia
      category: source.category || '',     // keep — zwykle ta sama kategoria
      partNos: [],                         // reset — nowy ticket, inne pozycje
      severity: '',                        // reset — nowy ticket
      problem: '',
      problemMedia: [],
      points: [],                          // reset — punkty to treść ticketu (v1.21)
      impact: '',
      lessons: [],                         // rekordy {id,text,media}
    }
  }

  return base
}
