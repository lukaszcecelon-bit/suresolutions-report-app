// Eksport / import paczek synchronizacyjnych (.suresync) — format ZIP.
// Pozwala przenosić raporty między urządzeniami (np. telefon → komputer)
// bez backendu: paczka → Web Share API (AirDrop / Mail / OneDrive / ...) →
// import na drugim urządzeniu przez file picker.
//
// Dwa tryby paczki:
//   - `single-report` — jeden raport + jego media (use case sync między urządzeniami)
//   - `all-reports`   — wszystkie raporty + ich media (use case backup całej bazy)
//
// Format:
// ┌─ {nazwa}.suresync (ZIP)
// │   ├─ manifest.json           — format, version, bundleType, timestamp, stats
// │   ├─ report.json             — pojedynczy raport (single-report mode)
// │   │   ALBO
// │   ├─ reports.json            — tablica wszystkich raportów (all-reports mode)
// │   ├─ images/thumb_{id}.jpg   — kompresowane miniatury
// │   ├─ originals/orig_{id}.ext — pełnowymiarowe oryginały zdjęć
// │   └─ videos/{id}.ext         — pliki wideo

import {
  getImages, getOriginals, getVideos, getMediums, putMedium, mediumIsCurrent,
  replaceImage, replaceOriginal, replaceVideo,
} from './imageStore.js'
import { downsampleBlobToDataUrl, dataUrlToBlob, imageBlobDims } from './imageScale.js'
import { collectMediaIds, loadAll, getById, saveReport, newId, withMediaWriteLock, queueMediaDelete, migrateReport, SCHEMA_VERSION } from './storage.js'
import { TYPE_LABELS, REMOVED_TYPE_LABELS } from './reportMeta.js'
import { isPdfFile, extractPackageFromPdf } from './pdfAttachment.js'
import { slugify } from './text.js'
import { setLastBackupAt } from './settings.js'
import { todayLocal } from './time.js'

const FORMAT = 'suresync-v1'

// ---------- Helpers ----------

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error || new Error('blob read failed'))
    reader.readAsDataURL(blob)
  })
}

function extFromImageBlob(blob) {
  if (!blob || !blob.type) return null
  const m = blob.type.match(/^image\/([a-z0-9.+-]+)/i)
  if (!m) return null
  const sub = m[1].toLowerCase()
  if (sub === 'jpeg') return 'jpg'
  if (sub === 'svg+xml') return 'svg'
  return sub
}

function extFromVideoBlob(blob) {
  if (!blob || !blob.type) return null
  if (/mp4|quicktime/i.test(blob.type)) return 'mp4'
  if (/webm/i.test(blob.type)) return 'webm'
  if (/3gpp/i.test(blob.type)) return '3gp'
  if (/ogg/i.test(blob.type)) return 'ogv'
  return 'mp4'
}

// ---------- Adding media to ZIP ----------

// Zdjęcia w rozdzielczości raportu zamiast pełnych oryginałów (profil 'lite').
//
// POWÓD (v1.6): plik z „Przenieś na inne urządzenie" idzie mailem albo Teamsem,
// a oryginał z telefonu to 3–5 MB SZTUKA — raport z sześcioma zdjęciami puchł
// do ~25 MB przy skrzynkach ciętych na 20 MB. PDF i tak renderuje zdjęcia
// w 1200×900, więc w wydruku odbiorca nie traci nic; traci wyłącznie zapas
// pikseli przy ponownym kadrowaniu. Pełną wierność dają „📦 Pobierz paczkę ZIP"
// i „💾 Backup wszystko" — te zostają na profilu 'full'.
//
// Zapisujemy pod tą samą nazwą `orig_{id}` co pełne oryginały: strona
// odbierająca nie musi nic wiedzieć o profilu, po imporcie ma normalny
// oryginał, tylko mniejszy.
async function addLiteOriginalsToZip(zip, ids) {
  const [mediums, originals] = await Promise.all([getMediums(ids), getOriginals(ids)])
  const folder = zip.folder('originals')
  let packed = 0

  for (const id of ids) {
    const source = originals.get(id) || null
    let blob = null

    // Cache 'medium' z generowania PDF-a — {d,w,h,s} albo legacy sam string.
    // B6 (Z18): wpis z innym rozmiarem źródła (`s`) to cache starej wersji zdjęcia.
    const cached = mediums.get(id)
    const cachedUrl = mediumIsCurrent(cached, source)
      ? (typeof cached === 'object' ? cached.d : cached)
      : null
    if (cachedUrl) blob = dataUrlToBlob(cachedUrl)

    if (!blob && source) {
      try {
        const r = await downsampleBlobToDataUrl(source)
        blob = dataUrlToBlob(r.dataUrl)
        putMedium(id, { d: r.dataUrl, w: r.w, h: r.h }, source).catch(() => {})
      } catch (e) {
        console.warn('paczka lite: downsample nieudany, pakuję oryginał', e)
      }
    }

    // Przeskalowanie potrafi wyjść WIĘKSZE niż wejście (małe zdjęcie, zrzut
    // ekranu w PNG) — wtedy pakujemy to, co mniejsze.
    if (!blob || (source && source.size > 0 && source.size <= blob.size)) blob = source
    if (!blob) continue

    folder.file(`orig_${id}.${extFromImageBlob(blob) || 'jpg'}`, blob)
    packed++
  }
  return packed
}

// Zwraca liczbę plików, które raporty wskazują, a których NIE MA na tym
// urządzeniu (więc nie weszły do paczki) — B3 (audyt v1.29, Z12): backup
// meldował „gotowy" i stemplował datę także wtedy, gdy brakowało w nim zdjęć.
// Profil 'lite' celowo pomija wideo — tych nie liczymy jako brak.
async function addMediaToZip(zip, mediaIds, { profile = 'full' } = {}) {
  const missing = { photos: 0, originals: 0, videos: 0 }

  // Photos (miniatury — stored as base64 dataURL stringów w IDB)
  if (mediaIds.photos.size > 0) {
    const images = await getImages(Array.from(mediaIds.photos))
    const folder = zip.folder('images')
    let packed = 0
    for (const [id, dataUrl] of images.entries()) {
      const m = (dataUrl || '').match(/^data:image\/([a-z0-9.+-]+);base64,(.+)$/i)
      if (!m) continue
      const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase()
      folder.file(`thumb_${id}.${ext}`, m[2], { base64: true })
      packed++
    }
    missing.photos = mediaIds.photos.size - packed
  }

  // Originals (pełna rozdzielczość, stored as Blob)
  if (mediaIds.originals.size > 0) {
    let packed = 0
    if (profile === 'lite') {
      packed = await addLiteOriginalsToZip(zip, Array.from(mediaIds.originals))
    } else {
      const originals = await getOriginals(Array.from(mediaIds.originals))
      const folder = zip.folder('originals')
      for (const [id, blob] of originals.entries()) {
        const ext = extFromImageBlob(blob) || 'jpg'
        folder.file(`orig_${id}.${ext}`, blob)
        packed++
      }
    }
    missing.originals = mediaIds.originals.size - packed
  }

  // Videos (Blob) — profil 'lite' ich nie niesie: jeden film z telefonu bywa
  // większy niż cała reszta raportu razem wzięta. W aplikacji wideo i tak jest
  // tylko metadanymi (kafelek z nazwą i rozmiarem, bez odtwarzania), więc po
  // imporcie kafelek zostaje — brakuje samego pliku, a ten jest na urządzeniu
  // źródłowym i w backupie.
  if (profile !== 'lite' && mediaIds.videos.size > 0) {
    const videos = await getVideos(Array.from(mediaIds.videos))
    const folder = zip.folder('videos')
    for (const [id, blob] of videos.entries()) {
      const ext = extFromVideoBlob(blob) || 'mp4'
      folder.file(`${id}.${ext}`, blob)
    }
    missing.videos = mediaIds.videos.size - videos.size
  }
  return missing
}

// Deep-map pozycji zdjęć raportu (obiekty `kind: 'image'`) — reszta bez zmian.
function mapImageItems(value, fn) {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((v) => mapImageItems(v, fn))
  const out = {}
  for (const k of Object.keys(value)) out[k] = mapImageItems(value[k], fn)
  return out.kind === 'image' ? fn(out) : out
}

const hasSize = (s) => !!s && s.w > 0 && s.h > 0

// B1 (audyt v1.29, Z4): profil 'lite' pomniejsza też czystą bazę adnotacji
// (editBaseId), a kształty zostają w układzie pełnej bazy — na drugim urządzeniu
// strzałka lądowała w złym miejscu. Pozycjom bez zapisanego układu (sprzed
// v1.31) dopisujemy wymiary bazy SPRZED pomniejszenia; edytor przeskaluje kształty.
async function withShapesSizes(report) {
  const need = new Set()
  mapImageItems(report, (m) => {
    if (m.editBaseId && Array.isArray(m.shapes) && m.shapes.length && !hasSize(m.shapesSize)) need.add(m.editBaseId)
    return m
  })
  if (need.size === 0) return report
  const bases = await getOriginals(Array.from(need))
  const dims = new Map()
  for (const id of need) {
    const b = bases.get(id)
    const d = b ? await imageBlobDims(b) : null
    if (d) dims.set(id, d)
  }
  return mapImageItems(report, (m) => (need.has(m.editBaseId) && !hasSize(m.shapesSize) && dims.has(m.editBaseId)
    ? { ...m, shapesSize: dims.get(m.editBaseId) }
    : m))
}

// B4 (audyt v1.29, Z13): strona raportu trzyma `updatedAt` z chwili otwarcia,
// a autozapis stempluje nowszy tylko na dysku. PDF-ED wysłany po autozapisie
// niósł stary czas → drugie urządzenie widziało „tę samą wersję" i proponowało
// „Pomiń". Bierzemy nowszy z dwóch: stanu strony i zapisu na dysku.
function withStoredUpdatedAt(report) {
  const stored = getById(report.id)
  const t = (iso) => (iso ? new Date(iso).getTime() || 0 : 0)
  if (stored && t(stored.updatedAt) > t(report.updatedAt)) return { ...report, updatedAt: stored.updatedAt }
  return report
}

// ---------- Export single report ----------

// `media`: 'full' (domyślnie — backup, pełne oryginały i wideo) albo 'lite'
// (przenoszenie między urządzeniami — zdjęcia w rozdzielczości raportu,
// bez wideo; patrz addLiteOriginalsToZip).
export async function exportReportPackage(reportArg, { media = 'full' } = {}) {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const lite = media === 'lite'
  let report = withStoredUpdatedAt(reportArg)
  if (lite) report = await withShapesSizes(report)
  const mediaIds = collectMediaIds(report)

  zip.file('manifest.json', JSON.stringify({
    format: FORMAT,
    bundleType: 'single-report',
    mediaProfile: media,
    exportedAt: new Date().toISOString(),
    sourceUserAgent: navigator.userAgent,
    reportId: report.id,
    reportType: report.type,
    reportNumber: report.header?.reportNumber || null,
    updatedAt: report.updatedAt,
    stats: {
      photoCount: mediaIds.photos.size,
      originalCount: mediaIds.originals.size,
      videoCount: lite ? 0 : mediaIds.videos.size,
      videosOmitted: lite ? mediaIds.videos.size : 0,
    },
  }, null, 2))

  zip.file('report.json', JSON.stringify(report))

  await addMediaToZip(zip, mediaIds, { profile: media })

  return await zip.generateAsync({ type: 'blob', compression: 'STORE' })
}

// ---------- Export all reports (backup) ----------

// Bez argumentu = pełny backup (wszystkie raporty). Z argumentem = paczka
// z wybranymi raportami (multi-select na Home) — ten sam format 'all-reports',
// więc import po drugiej stronie działa identycznie.
export async function exportAllReportsPackage(reportsArg) {
  return (await buildAllReportsPackage(reportsArg)).blob
}

// Paczka + liczba brakujących plików ({photos, originals, videos}) — backup
// z brakami nie może udawać kompletnego (B3, Z12).
async function buildAllReportsPackage(reportsArg) {
  const reports = reportsArg || loadAll()
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()

  // Zbierz media ze wszystkich raportów do jednego zestawu
  const allMedia = { photos: new Set(), originals: new Set(), videos: new Set() }
  for (const r of reports) {
    const m = collectMediaIds(r)
    for (const id of m.photos) allMedia.photos.add(id)
    for (const id of m.originals) allMedia.originals.add(id)
    for (const id of m.videos) allMedia.videos.add(id)
  }

  zip.file('reports.json', JSON.stringify(reports))

  const missing = await addMediaToZip(zip, allMedia)

  zip.file('manifest.json', JSON.stringify({
    format: FORMAT,
    bundleType: 'all-reports',
    exportedAt: new Date().toISOString(),
    sourceUserAgent: navigator.userAgent,
    reportCount: reports.length,
    stats: {
      photoCount: allMedia.photos.size,
      originalCount: allMedia.originals.size,
      videoCount: allMedia.videos.size,
      missing,
    },
  }, null, 2))

  return { blob: await zip.generateAsync({ type: 'blob', compression: 'STORE' }), missing }
}

// ---------- Import — odczyt manifestu ----------

// Czyta paczkę z pliku i zwraca {zip, manifest, conflictingIds}.
// conflictingIds — lista raportów o id które już istnieją lokalnie (do
// pokazania UI conflict resolution).
// Sprawdzenie raportu z paczki (W5, v1.12) + migracja schematu (W3).
// Typy usunięte w v1.24 są „znane” — paczka z nimi nie jest uszkodzona; same
// raporty takich typów pomija readPackage (niżej), resztę paczki importujemy.
const KNOWN_TYPES = new Set([...Object.keys(TYPE_LABELS), ...Object.keys(REMOVED_TYPE_LABELS)])
function validateIncoming(r, i) {
  const where = `raport nr ${i + 1}`
  if (!r || typeof r !== 'object' || Array.isArray(r)) {
    throw new Error(`Paczka jest uszkodzona — ${where} nie jest raportem`)
  }
  if (typeof r.id !== 'string' || !r.id.trim()) {
    throw new Error(`Paczka jest uszkodzona — ${where} nie ma identyfikatora`)
  }
  if (!KNOWN_TYPES.has(r.type)) {
    throw new Error(`Paczka zawiera nieznany typ raportu („${r.type}”) — zaktualizuj aplikację albo poproś o nowy plik`)
  }
  if ((r.schemaVersion || 0) > SCHEMA_VERSION) {
    throw new Error(
      'Paczka pochodzi z nowszej wersji aplikacji. Zaktualizuj aplikację (przycisk „Sprawdź aktualizacje” w nagłówku) i zaimportuj ponownie.'
    )
  }
  return migrateReport(r)
}

export async function readPackage(inputFile) {
  // PDF na wejściu (v1.4) — wyciągamy z niego zaszytą paczkę i dalej idzie już
  // zwykła ścieżka ZIP-a. Dzięki temu wystarczy PDF, który monter i tak wysyła:
  // nie trzeba prosić go o wygenerowanie osobnego pliku.
  let file = inputFile
  if (await isPdfFile(inputFile)) {
    const extracted = await extractPackageFromPdf(inputFile)
    if (!extracted) {
      throw new Error(
        'Ten PDF nie zawiera danych raportu. Poproś o plik z przycisku „Przenieś na inne urządzenie" ' +
        '— zwykły wydruk PDF nie wystarczy (dane gubi też ponowne zapisanie pliku innym programem).'
      )
    }
    file = extracted
  }

  const { default: JSZip } = await import('jszip')
  let zip
  try {
    zip = await JSZip.loadAsync(file)
  } catch (e) {
    throw new Error('Nie udało się otworzyć paczki — czy to jest plik .suresync lub PDF z danymi?')
  }

  const manifestFile = zip.file('manifest.json')
  if (!manifestFile) throw new Error('Paczka jest uszkodzona — brak manifest.json')

  let manifest
  try {
    manifest = JSON.parse(await manifestFile.async('string'))
  } catch (e) {
    throw new Error('Manifest paczki nie jest prawidłowy JSON')
  }

  if (manifest.format !== FORMAT) {
    throw new Error(`Nieobsługiwana wersja paczki: ${manifest.format} (apka obsługuje ${FORMAT})`)
  }

  // Wyciągnij dane raportu(ów) do podglądu w dialogu.
  // W5 (v1.12): czytelny błąd zamiast surowego „Unexpected token" i walidacja
  // KAŻDEGO raportu, zanim cokolwiek trafi do bazy — import albo przechodzi
  // w całości przez sprawdzenie, albo nie zapisuje nic.
  const readJson = async (name) => {
    const rf = zip.file(name)
    if (!rf) throw new Error(`Paczka jest uszkodzona — brak ${name}`)
    try {
      return JSON.parse(await rf.async('string'))
    } catch {
      throw new Error(`Paczka jest uszkodzona — ${name} nie jest prawidłowym JSON-em. Poproś o nowy plik.`)
    }
  }
  let payload = null
  if (manifest.bundleType === 'single-report') {
    payload = { mode: 'single', report: await readJson('report.json') }
  } else if (manifest.bundleType === 'all-reports') {
    const reports = await readJson('reports.json')
    if (!Array.isArray(reports)) throw new Error('Paczka jest uszkodzona — reports.json nie jest listą raportów')
    payload = { mode: 'all', reports }
  } else {
    throw new Error(`Nieznany bundleType: ${manifest.bundleType}`)
  }
  const checked = (payload.mode === 'single' ? [payload.report] : payload.reports).map(validateIncoming)
  // v1.24: raporty typów usuniętych z aplikacji (prototyp, ticket z montażu,
  // reklamacja) nie wchodzą do bazy — nie da się ich otworzyć. Reszta paczki
  // (np. backup z mieszanymi typami) importuje się normalnie, a dialog mówi,
  // ile pominięto. Plik paczki zostaje nietknięty, więc dane nie giną.
  const removed = {}
  for (const r of checked) {
    const name = REMOVED_TYPE_LABELS[r.type]
    if (name) removed[name] = (removed[name] || 0) + 1
  }
  const kept = checked.filter((r) => !REMOVED_TYPE_LABELS[r.type])
  if (kept.length === 0) {
    throw new Error(
      `Ten plik zawiera tylko raporty typu, który usunięto z aplikacji (${Object.keys(removed).join(', ')}). Nie da się go wczytać.`
    )
  }
  payload.removed = removed
  // W3: stary schemat migruje się przy wczytaniu — podgląd, konflikty i zapis
  // widzą już aktualny układ pól.
  if (payload.mode === 'single') payload.report = kept[0]
  else payload.reports = kept

  // Wykryj konflikty
  const existing = loadAll()
  const existingById = new Map(existing.map((r) => [r.id, r]))
  const conflicts = []
  const incomingReports = payload.mode === 'single' ? [payload.report] : payload.reports
  for (const r of incomingReports) {
    if (existingById.has(r.id)) {
      conflicts.push({
        id: r.id,
        incoming: r,
        existing: existingById.get(r.id),
      })
    }
  }

  return { zip, manifest, payload, conflicts }
}

// ---------- Import — restore media + raport(y) ----------

// Indeks plików mediów w paczce: id → nazwa pliku w ZIP, osobno per magazyn.
function indexPackageMedia(zip) {
  const idx = { photos: new Map(), originals: new Map(), videos: new Map() }
  for (const filename of Object.keys(zip.files)) {
    let m = filename.match(/^images\/thumb_([^/]+)\.([a-z0-9]+)$/i)
    if (m) { idx.photos.set(m[1], filename); continue }
    m = filename.match(/^originals\/orig_([^/]+)\.([a-z0-9]+)$/i)
    if (m) { idx.originals.set(m[1], filename); continue }
    m = filename.match(/^videos\/([^/]+)\.([a-z0-9]+)$/i)
    if (m) idx.videos.set(m[1], filename)
  }
  return idx
}

// Ta sama treść obrazu w dwóch dataURL-ach — porównujemy samą część base64:
// odczyt z paczki może dać inny nagłówek MIME niż zapis lokalny.
function sameDataUrlPayload(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  return a.slice(a.indexOf(',') + 1) === b.slice(b.indexOf(',') + 1)
}

function newMediaId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

// Podmienia id mediów w raporcie wg map {photos, originals, videos}: stareId → noweId.
// editBaseId leży w magazynie 'originals', więc idzie mapą originals.
function remapMediaIds(value, maps) {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((v) => remapMediaIds(v, maps))
  const out = {}
  for (const k of Object.keys(value)) out[k] = remapMediaIds(value[k], maps)
  if (out.kind === 'image') {
    if (out.photoId && maps.photos.has(out.photoId)) out.photoId = maps.photos.get(out.photoId)
    if (out.originalId && maps.originals.has(out.originalId)) out.originalId = maps.originals.get(out.originalId)
    if (out.editBaseId && maps.originals.has(out.editBaseId)) out.editBaseId = maps.originals.get(out.editBaseId)
  }
  if (out.kind === 'video' && out.videoId && maps.videos.has(out.videoId)) {
    out.videoId = maps.videos.get(out.videoId)
  }
  return out
}

// Importuje paczkę — `resolutions` to obiekt mapujący id raportu → akcja
// dla każdego konfliktu: 'overwrite' | 'copy' | 'skip'. Dla raportów które
// nie istnieją lokalnie wstawiamy bezpośrednio.
//
// Media (v1.9, K2) zapisujemy DOPIERO po decyzji i tylko dla raportów, które
// faktycznie wchodzą do bazy:
//   - 'skip'      → z paczki nie trafia do IndexedDB nic (wcześniej media
//                   nadpisywały lokalne pod tymi samymi id także przy „Pomiń"),
//   - 'overwrite' / nowy → media pod ich id; paczka 'lite' (PDF z danymi)
//                   NIE podmienia istniejącego lokalnie oryginału pomniejszoną kopią,
//   - 'copy'      → media pod NOWYMI id (K1): kopia nie dzieli zdjęć z oryginałem,
//                   więc usunięcie jednej nie zabiera zdjęć drugiej. Brakujący
//                   w paczce plik (np. wideo w 'lite') kopiujemy z lokalnej bazy.
// Cały import pod blokadą zapisu mediów (v1.11, Z3) — sprzątanie przy starcie
// nie skasuje blobów zapisanych przed raportem, który je wskazuje.
export function importPackage(zip, payload, resolutions = {}, manifest = null) {
  return withMediaWriteLock(() => importPackageUnlocked(zip, payload, resolutions, manifest))
}

async function importPackageUnlocked(zip, payload, resolutions, manifest) {
  const incoming = payload.mode === 'single' ? [payload.report] : payload.reports
  const existing = loadAll()
  const existingById = new Map(existing.map((r) => [r.id, r]))
  const lite = (manifest?.mediaProfile || 'full') === 'lite'
  const pkg = indexPackageMedia(zip)

  const readPhoto = async (id) => {
    const f = pkg.photos.get(id)
    if (f) return blobToDataUrl(await zip.files[f].async('blob'))
    return (await getImages([id])).get(id) || null
  }
  const readOriginal = async (id) => {
    const f = pkg.originals.get(id)
    if (f) return zip.files[f].async('blob')
    return (await getOriginals([id])).get(id) || null
  }
  const readVideo = async (id) => {
    const f = pkg.videos.get(id)
    if (f) return zip.files[f].async('blob')
    return (await getVideos([id])).get(id) || null
  }

  const imported = []
  const skipped = []
  const failed = []

  for (const r of incoming) {
    const isConflict = existingById.has(r.id)
    const action = isConflict ? (resolutions[r.id] || 'skip') : 'overwrite'

    if (action === 'skip') {
      skipped.push(r)
      continue
    }

    const ids = collectMediaIds(r)
    let toSave

    if (action === 'copy') {
      const maps = { photos: new Map(), originals: new Map(), videos: new Map() }
      for (const id of ids.photos) {
        const data = await readPhoto(id)
        if (!data) continue
        const nid = newMediaId('p')
        await replaceImage(nid, data)
        maps.photos.set(id, nid)
      }
      for (const id of ids.originals) {
        const blob = await readOriginal(id)
        if (!blob) continue
        const nid = newMediaId('o')
        await replaceOriginal(nid, blob)
        maps.originals.set(id, nid)
      }
      for (const id of ids.videos) {
        const blob = await readVideo(id)
        if (!blob) continue
        const nid = newMediaId('v')
        await replaceVideo(nid, blob)
        maps.videos.set(id, nid)
      }
      const remapped = remapMediaIds(r, maps)
      toSave = {
        ...remapped,
        id: newId(),
        status: r.status === 'completed' ? 'draft' : r.status,
        header: {
          ...r.header,
          reportNumber: (r.header?.reportNumber || '') + ' (kopia)',
        },
        updatedAt: new Date().toISOString(),
      }
    } else {
      // 'overwrite' — replace existing (lub wstaw nowy jeśli nie istnieje).
      //
      // B5 (audyt v1.29, Z11): plik, który ZMIENIA treść pod id używanym przez
      // jakikolwiek lokalny raport (ten nadpisywany albo inny — Z1, v1.11), idzie
      // pod NOWE id. Wcześniej podmienialiśmy plik w miejscu jeszcze przed zapisem
      // raportu: gdy zapis padł (pełna pamięć), stary raport pokazywał nowe zdjęcia.
      // Stare pliki znikają dopiero po udanym zapisie (queueMediaDelete, D9).
      // Plik identyczny z lokalnym nie jest zapisywany wcale.
      //
      // B2 (audyt v1.29, Z3): paczka 'lite' niesie pomniejszone oryginały, więc
      // pełny lokalny oryginał zostaje — ale tylko, gdy zdjęcie się NIE zmieniło
      // (ta sama miniatura). Zdjęcie edytowane na drugim urządzeniu (adnotacja,
      // kadr) bierze z paczki i oryginał, i czystą bazę — inaczej miniatura
      // pokazywała strzałkę, a PDF/ZIP zdjęcie sprzed edycji.
      const prev = existingById.get(r.id) || null
      const used = { photos: new Set(), originals: new Set(), videos: new Set() }
      for (const o of loadAll()) collectMediaIds(o, used)
      const [localThumbs, localOriginals, localVideos] = await Promise.all([
        getImages(Array.from(ids.photos)),
        getOriginals(Array.from(ids.originals)),
        getVideos(Array.from(ids.videos)),
      ])
      const maps = { photos: new Map(), originals: new Map(), videos: new Map() }
      const write = async (kind, prefix, id, value, put) => {
        const tid = used[kind].has(id) ? newMediaId(prefix) : id
        if (tid !== id) maps[kind].set(id, tid)
        await put(tid, value)
      }

      // Miniatury: identyczna treść (te same bajty) = zdjęcie bez zmian.
      const changedPhotos = new Set()
      for (const id of ids.photos) {
        const f = pkg.photos.get(id)
        if (!f) continue
        const data = await blobToDataUrl(await zip.files[f].async('blob'))
        if (sameDataUrlPayload(localThumbs.get(id), data)) continue
        changedPhotos.add(id)
        await write('photos', 'p', id, data, replaceImage)
      }

      // Oryginał/baza → miniatura jego pozycji (decyzja „zdjęcie zmienione").
      const photoOf = new Map()
      mapImageItems(r, (m) => {
        if (m.photoId && m.originalId) photoOf.set(m.originalId, m.photoId)
        if (m.photoId && m.editBaseId) photoOf.set(m.editBaseId, m.photoId)
        return m
      })
      for (const id of ids.originals) {
        const f = pkg.originals.get(id)
        if (!f) continue
        const cur = localOriginals.get(id)
        const p = photoOf.get(id)
        let keep = false
        if (cur && lite) keep = !(p && changedPhotos.has(p))   // pomniejszony nie psuje pełnego
        const blob = keep ? null : await zip.files[f].async('blob')
        if (cur && !lite) keep = cur.size === blob.size && !(p && changedPhotos.has(p))
        if (keep) continue
        await write('originals', 'o', id, blob, replaceOriginal)
      }

      for (const id of ids.videos) {
        const f = pkg.videos.get(id)
        if (!f) continue
        const blob = await zip.files[f].async('blob')
        const cur = localVideos.get(id)
        if (cur && cur.size === blob.size) continue
        await write('videos', 'v', id, blob, replaceVideo)
      }
      toSave = remapMediaIds(r, maps)

      // Pliki starej wersji, których nowa już nie wskazuje → do skasowania PO
      // udanym zapisie (flushMediaDeletes sprawdza jeszcze inne raporty).
      if (prev) {
        const before = collectMediaIds(prev)
        const after = collectMediaIds(toSave)
        queueMediaDelete({
          photos: [...before.photos].filter((x) => !after.photos.has(x)),
          originals: [...before.originals].filter((x) => !after.originals.has(x)),
          videos: [...before.videos].filter((x) => !after.videos.has(x)),
        })
      }
    }

    // W4: „Nadpisz"/nowy zachowuje czas ostatniej edycji ze źródła — ponowny
    // import tego samego pliku widzi wtedy „bez zmian", a nie „nowszy".
    const res = saveReport(toSave, { keepUpdatedAt: action !== 'copy' })
    if (res.ok) imported.push(res.report)
    else {
      // W5: pierwszy nieudany zapis (zwykle brak miejsca) zatrzymuje import —
      // kolejne raporty i ich media nie dokładają się do pełnej pamięci.
      failed.push({ report: toSave, error: res.error })
      break
    }
  }

  // K4: nieudany zapis to błąd importu, nie „✓ Zaimportowano".
  if (failed.length > 0) {
    const notSaved = incoming.length - imported.length - skipped.length
    const e = new Error(
      `Nie zapisano ${notSaved} z ${incoming.length - skipped.length} raportów ` +
      `(${failed[0].error?.message || 'błąd pamięci urządzenia'}). ` +
      (imported.length ? `Zapisane wcześniej (${imported.length}) zostają. ` : '') +
      'Zwolnij miejsce (backup + usunięcie starych raportów) i zaimportuj ponownie.'
    )
    e.importResult = { imported, skipped, failed }
    throw e
  }

  return { imported, skipped }
}

// ---------- Web Share API ----------

// Czysty download — zapisuje plik lokalnie przez `<a download>`. Na iOS plik
// trafia do Files apki (skąd user może przesunąć do dowolnego File Providera
// w tym OneDrive). Wywoływane bezpośrednio gdy user wybiera "Zapisz plik".
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  setTimeout(() => {
    URL.revokeObjectURL(url)
    a.remove()
  }, 200)
}

// Czy urządzenie potrafi udostępniać PLIKI przez Web Share API (iOS/Android).
// Na desktopie zwykle false → UI pokazuje wtedy klasyczne „Pobierz".
export function canShareFiles() {
  try {
    if (typeof navigator === 'undefined' || !navigator.canShare) return false
    const probe = new File(['x'], 'probe.txt', { type: 'text/plain' })
    return navigator.canShare({ files: [probe] })
  } catch {
    return false
  }
}

// Generyczne udostępnienie DOWOLNEGO pliku przez Web Share API z opcjonalnym
// tematem (title) i treścią (text). W odróżnieniu od shareOrDownload (paczki
// .zip) można tu PODAĆ title+text, gdy celem jest e-mail.
// Fallback: pobranie pliku.
// TYP PLIKU DECYDUJE O LIŚCIE APLIKACJI w oknie udostępniania iOS (v1.5).
// System dobiera aplikacje po zarejestrowanym UTI, który wyprowadza z typu MIME
// pliku — nie z rozszerzenia w nazwie. PDF ogłoszony jako `application/zip`
// trafia do `public.zip-archive` i znika z listy Teams/Outlooka, mimo że nazywa
// się `.pdf`. Ta sama pułapka co kiedyś z `.suresync` (patrz makePackageFilename).
const MIME_BY_EXT = {
  pdf: 'application/pdf',
  zip: 'application/zip',
  suresync: 'application/zip',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  jsonl: 'application/json',
  json: 'application/json',
}

export function mimeForFilename(filename) {
  const ext = String(filename || '').split('.').pop().toLowerCase()
  return MIME_BY_EXT[ext] || 'application/octet-stream'
}

export async function shareFileOrDownload(blob, filename, mime, { title, text } = {}) {
  const file = new File([blob], filename, { type: mime || mimeForFilename(filename) })
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      // TYLKO plik, bez `title`/`text`, jeśli wywołujący ich nie poda. Rozszerzenia
      // udostępniania w iOS deklarują, ile i jakich elementów przyjmują — dorzucenie
      // tekstu obok pliku potrafi wyciąć z listy aplikacje przyjmujące „dokładnie
      // jeden plik" (m.in. Teams).
      const payload = { files: [file] }
      if (title) payload.title = title
      if (text) payload.text = text
      await navigator.share(payload)
      return true
    } catch (e) {
      if (e.name === 'AbortError') return false
      console.warn('Web Share (file) failed, falling back to download:', e)
    }
  }
  downloadBlob(blob, filename)
  return false
}

// Próbuje udostępnić paczkę przez systemowe menu Share (AirDrop / Mail / etc).
// Wraca true gdy się udało, false gdy przeglądarka nie wspiera lub user
// anulował — wtedy caller robi fallback do downloadu.
//
// UWAGA dla iOS: przekazujemy TYLKO `files` (bez `title`/`text`). Na iPhone
// dorzucenie `text` powoduje że niektóre apki (OneDrive, Drive, Dropbox)
// filtrują się ze share sheet, bo traktują share jako "tekst + plik" i nie
// wspierają takiego mieszanego payload. Czysty file-only share daje pełną
// listę kompatybilnych apek.
export async function shareOrDownload(blob, filename /* , title — usunięte */) {
  return (await shareOrDownloadOutcome(blob, filename)) === 'shared'
}

// Jak shareOrDownload, ale z rozróżnieniem wyniku (v1.9, W1):
// 'shared' | 'downloaded' | 'cancelled'. Boolean mieszał anulowanie z pobraniem,
// przez co backup anulowany w oknie udostępniania stemplował „ostatni backup".
export async function shareOrDownloadOutcome(blob, filename) {
  // Typ z rozszerzenia, NIE na sztywno „zip": tą ścieżką idzie też PDF z danymi
  // („Przenieś na inne urządzenie", v1.4) oraz arkusze XLSX.
  const file = new File([blob], filename, { type: mimeForFilename(filename) })

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (e) {
      if (e.name === 'AbortError') return 'cancelled'
      console.warn('Web Share failed, falling back to download:', e)
    }
  }

  downloadBlob(blob, filename)
  return 'downloaded'
}

// Nazwa pliku eksportu: `sync_` prefix + numer + data + `.zip`.
// Używamy `.zip` (nie `.suresync`) bo iOS Share Sheet pokazuje tylko apki
// które wspierają zarejestrowany UTI typu pliku. `.suresync` jest nieznane
// systemowi → OneDrive/Drive/Dropbox iOS go ignorują w share sheet.
// `.zip` ma znany UTI `public.zip-archive` → każda apka akceptuje.
// Weryfikacja "czy to nasza paczka" idzie przez manifest.json wewnątrz ZIP.
export function makePackageFilename(report) {
  const num = slugify(report.header?.reportNumber || 'raport')
  const date = report.header?.date || todayLocal()
  return `sync_${num}_${date}.zip`
}

export function makeBackupFilename() {
  // Data + godzina-minuta, żeby kilka backupów tego samego dnia nie nadpisywało
  // się w folderze Pobrane (wcześniej sama data → kolizja nazw).
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}`
  return `backup_raporty-sure_${stamp}.zip`
}

// Wspólny przepływ pełnego backupu (Reports „💾 Backup" + baner ostrzeżeń o
// pamięci). Buduje paczkę ze WSZYSTKICH raportów, udostępnia/pobiera i stempluje
// znacznik ostatniego backupu. Zwraca { count, missingPhotos, missingVideos }
// albo null, gdy użytkownik anulował okno udostępniania — wtedy znacznika NIE
// stemplujemy (v1.9, W1), bo kopii nie ma, a przypomnienie musi dalej działać.
// B3 (audyt v1.29, Z12): brak zdjęcia (miniatury albo oryginału) na tym
// urządzeniu = kopia NIEPEŁNA — plik i tak wychodzi (ma resztę danych), ale
// bez stempla daty i bez „gotowy". Samo wideo bez pliku stempla nie blokuje:
// „Przenieś na inne urządzenie" celowo go nie niesie (zostaje na źródłowym).
export async function backupAllReports() {
  const count = loadAll().length
  const { blob, missing } = await buildAllReportsPackage()
  const outcome = await shareOrDownloadOutcome(blob, makeBackupFilename())
  if (outcome === 'cancelled') return null
  const missingPhotos = missing.photos + missing.originals
  if (missingPhotos === 0) setLastBackupAt()
  return { count, missingPhotos, missingVideos: missing.videos }
}

// Jeden komunikat po backupie dla wszystkich miejsc, które go uruchamiają.
// `okText(count)` — tekst sukcesu danego miejsca.
export function reportBackupResult(toast, res, okText) {
  if (res === null) { toast.info('Backup anulowany — kopia nie powstała'); return }
  const { count, missingPhotos, missingVideos } = res
  if (missingPhotos > 0) {
    toast.error(
      `Backup NIEPEŁNY — brak ${missingPhotos} ${missingPhotos === 1 ? 'pliku zdjęcia' : 'plików zdjęć'} na tym urządzeniu, nie ${missingPhotos === 1 ? 'trafił' : 'trafiły'} do kopii. ` +
      'Plik zapisano z resztą danych, ale nie usuwaj raportów na podstawie tej kopii — zrób backup tam, gdzie zdjęcia dodano.',
      { duration: 12000 },
    )
    return
  }
  const vids = missingVideos > 0
    ? ` (bez ${missingVideos} ${missingVideos === 1 ? 'pliku wideo — nie ma go' : 'plików wideo — nie ma ich'} na tym urządzeniu)`
    : ''
  toast.success(okText(count) + vids)
}
