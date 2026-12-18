// Wspólny rdzeń generowania PDF — NATYWNY tekst (jsPDF + jspdf-autotable +
// osadzony font Roboto). Tekst w PDF jest PRAWDZIWYM tekstem: kopiowalny,
// przeszukiwalny (Ctrl+F, też po polsku), wektorowo ostry przy każdym zoomie,
// a pliki są wielokrotnie mniejsze. Wcześniej cały raport był jednym obrazem
// (html2canvas → JPEG) — stąd brak możliwości zaznaczenia/kopiowania tekstu.
//
// jspdf, jspdf-autotable i fonty (base64) są CIĘŻKIE — ładowane leniwie,
// dopiero przy realnym "Pobierz paczkę". warmupLibs() pre-fetchuje w tle.
import logoUrl from '../../assets/logo.png'
import { getImages, getVideos, getOriginals, getMediums, putMedium, mediumIsCurrent } from '../imageStore.js'
import { downsampleBlobToDataUrl } from '../imageScale.js'
import { slugify } from '../text.js'
import { markerLegend } from '../photoMarkers.js'

export { logoUrl }
// Re-eksport wspólnego slugify — moduły pdf/* importują go z core.js.
export { slugify }

export async function warmupLibs() {
  await Promise.all([
    import('jspdf').catch(() => {}),
    import('jspdf-autotable').catch(() => {}),
    import('jszip').catch(() => {}),
    import('./fonts/roboto-regular.js').catch(() => {}),
    import('./fonts/roboto-bold.js').catch(() => {}),
  ])
}

// ============================== PALETA (z dawnego CSS) ==============================
const BLUE = [61, 112, 178]    // #3D70B2
const WHITE = [255, 255, 255]
const INK = [31, 41, 55]       // #1F2937
const MUT = [107, 114, 128]    // #6B7280
const ZEBRA = [249, 250, 251]  // #F9FAFB
const BORDER = [229, 231, 235] // #E5E7EB
const LINE_GRAY = [156, 163, 175]
const THUMB_BORDER = [209, 213, 219]

// Kolory badge'y (tło, tekst) — z dawnych klas .badge
const BADGE = {
  completed: [[209, 250, 229], [6, 95, 70]],
  warning: [[254, 243, 199], [146, 64, 14]],
  rejected: [[254, 226, 226], [153, 27, 27]],
  info: [[219, 234, 254], [30, 64, 175]],
  neutral: [[243, 244, 246], [55, 65, 81]],
}

// Miniaturki w komórkach tabel (≈120×90 px → mm)
const THUMB_W = 26, THUMB_H = 19, THUMB_GAP = 1.5
const CELL_PAD = 1.8
const BODY_FS = 8.5
const BODY_LH = 3.7 // przybliżona wysokość linii dla BODY_FS (autotable ~ fontSize*1.15)

// ============================== WARSTWA DANYCH (bez zmian merytorycznych) ==============================
function makeFilename(idx, ctxSlug, description, ext) {
  const num = String(idx + 1).padStart(2, '0')
  const desc = description ? '__' + slugify(description) : ''
  return `${num}_${ctxSlug || 'Media'}${desc}.${ext}`
}

function extractExt(filename) {
  if (!filename) return null
  const m = filename.match(/\.([a-zA-Z0-9]{1,5})$/)
  return m ? m[1].toLowerCase() : null
}

function extFromMime(mime) {
  if (!mime) return null
  if (/mp4|quicktime/i.test(mime)) return 'mp4'
  if (/webm/i.test(mime)) return 'webm'
  if (/3gpp/i.test(mime)) return '3gp'
  if (/ogg/i.test(mime)) return 'ogv'
  return null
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

// Wymiary obrazka z dataURL (fallback gdy nie znamy ich z downsamplu/cache).
function decodeDims(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight })
    img.onerror = () => reject(new Error('decodeDims failed'))
    img.src = dataUrl
  })
}

function collectImageItemsInPlace(value, out) {
  if (value === null || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const v of value) collectImageItemsInPlace(v, out)
    return
  }
  if (value.kind === 'image') out.push(value)
  for (const k of Object.keys(value)) collectImageItemsInPlace(value[k], out)
}

// Resolver zdjęć dla PDF: ustawia m.dataUrl (medium-res) + m._w/_h (proporcje).
// Cache 'medium' w IDB (klucz=originalId) przechowuje {d,w,h}. Klonuje raport,
// żeby nie mutować stanu w localStorage.
export async function resolveReportPhotos(report) {
  const clone = typeof structuredClone === 'function'
    ? structuredClone(report)
    : JSON.parse(JSON.stringify(report))

  const imageItems = []
  collectImageItemsInPlace(clone, imageItems)
  if (imageItems.length === 0) return clone

  const originalIds = imageItems.map((m) => m.originalId).filter(Boolean)
  const allPhotoIds = imageItems.map((m) => m.photoId).filter(Boolean)
  const [mediumsMap, originalsMap, thumbsMap] = await Promise.all([
    originalIds.length > 0 ? getMediums(originalIds) : Promise.resolve(new Map()),
    originalIds.length > 0 ? getOriginals(originalIds) : Promise.resolve(new Map()),
    allPhotoIds.length > 0 ? getImages(allPhotoIds) : Promise.resolve(new Map()),
  ])

  // PO KOLEI, nie Promise.all (przegląd 2026-11-30, P1): każdy oryginał 12 MP
  // to ~48 MB bitmapy po zdekodowaniu. Przy 20–30 zdjęciach i pustym cache
  // równoległe dekodowanie zabijało kartę Safari na iPhonie bez komunikatu.
  // Zdjęcia z cache 'medium' nie są dekodowane, więc kolejka kosztuje mało.
  const fresh = new Set() // dataUrl zrobiony teraz z oryginału — na pewno czytelny
  for (const m of imageItems) {
    if (m.dataUrl) continue
    // B6 (Z18): cache starszej wersji zdjęcia (inny rozmiar źródła) pomijamy.
    if (m.originalId && mediumIsCurrent(mediumsMap.get(m.originalId), originalsMap.get(m.originalId))) {
      const c = mediumsMap.get(m.originalId)
      if (typeof c === 'object') { m.dataUrl = c.d; m._w = c.w; m._h = c.h; continue }
      m.dataUrl = c; continue // legacy cache (sam string) — wymiary dobierzemy niżej
    }
    if (m.originalId && originalsMap.has(m.originalId)) {
      try {
        const source = originalsMap.get(m.originalId)
        const r = await downsampleBlobToDataUrl(source)
        m.dataUrl = r.dataUrl; m._w = r.w; m._h = r.h
        fresh.add(m)
        putMedium(m.originalId, { d: r.dataUrl, w: r.w, h: r.h }, source).catch(() => {})
        continue
      } catch (e) {
        console.warn('downsample failed, falling back to thumbnail', e)
      }
    }
    if (m.photoId && thumbsMap.has(m.photoId)) m.dataUrl = thumbsMap.get(m.photoId)
  }

  // Próba wczytania każdego zdjęcia spoza tej kolejki + brakujące wymiary
  // (miniatura, cache-string sprzed v1.31). C2 (audyt v1.29, Z27): uszkodzony
  // dataURL (cache, miniatura, plik z importu) dawał w PDF-ie pustą ramkę, a
  // licznik braków mówił 0 — jsPDF przy części śmieci nie rzuca wyjątku, tylko
  // osadza je jak obraz. Takie zdjęcie dostaje `_broken`: zamiast obrazu znak
  // „uszkodzone" i osobny komunikat. Po kolei (P1); sam nagłówek, bez rysowania.
  for (const m of imageItems) {
    if (!m.dataUrl || fresh.has(m)) continue
    try {
      const d = await decodeDims(m.dataUrl)
      if (!m._w || !m._h) { m._w = d.w; m._h = d.h }
    } catch {
      m._broken = true
    }
  }

  return clone
}

// Ile zdjęć raportu NIE trafi do PDF-a, bo nie ma ich w pamięci tego urządzenia
// (ani oryginału, ani miniatury). Przedtem znikały po cichu, a komunikat mówił
// „sukces" (przegląd 2026-11-30, P3). Liczy na raporcie po resolveReportPhotos.
export function countMissingPhotos(resolved) {
  const items = []
  collectImageItemsInPlace(resolved, items)
  return items.filter((m) => !m.dataUrl).length
}

// C2 (Z27): zdjęcia z uszkodzonym plikiem — oznaczone przy wczytaniu (`_broken`)
// albo odrzucone przez jsPDF przy osadzaniu (`failed` = ich dataURL-e).
export function countBrokenPhotos(resolved, failed = new Set()) {
  const items = []
  collectImageItemsInPlace(resolved, items)
  return items.filter((m) => m.dataUrl && (m._broken || failed.has(m.dataUrl))).length
}

// `broken` (C2): zdjęcia są, ale pliku nie da się odczytać — inna rada niż przy
// braku na urządzeniu, więc osobne zdanie.
export function missingPhotosMessage(n, broken = 0) {
  const parts = []
  if (n) parts.push(`${n} ${n === 1 ? 'zdjęcia' : 'zdjęć'} nie ma na tym urządzeniu — nie ${n === 1 ? 'trafiło' : 'trafiły'} do PDF-a. Otwórz raport tam, gdzie je dodano.`)
  if (broken) {
    parts.push(broken === 1
      ? '1 zdjęcie ma uszkodzony plik — w PDF-ie w jego miejscu jest przekreślona ramka. Dodaj to zdjęcie do raportu ponownie.'
      : `Zdjęcia z uszkodzonym plikiem: ${broken} — w PDF-ie w ich miejscu są przekreślone ramki. Dodaj te zdjęcia do raportu ponownie.`)
  }
  return parts.length ? 'Uwaga: ' + parts.join(' ') : ''
}

// Zbieracz mediów dla builderów. push(media, ctxLabel, ctxSlug); finalize()
// dzieli na zdjęcia/wideo i nadaje _zipFilename (numerowane, ze slugiem).
export function mediaCollector() {
  const items = []
  const push = (mediaArr, ctxLabel, ctxSlug) => {
    for (const m of (mediaArr || [])) {
      items.push({ ...m, _ctxLabel: ctxLabel, _ctxSlug: ctxSlug })
    }
  }
  const finalize = () => {
    const photos = items.filter((m) => m.kind === 'image')
    const videos = items.filter((m) => m.kind === 'video')
    photos.forEach((p, i) => { p._zipFilename = makeFilename(i, p._ctxSlug, p.description, 'jpg') })
    videos.forEach((v, i) => {
      const ext = (extractExt(v.filename) || extFromMime(v.mimeType) || 'mp4').toLowerCase()
      v._zipFilename = makeFilename(i, v._ctxSlug, v.description, ext)
    })
    return { photos, videos }
  }
  return { push, finalize }
}

// Deskryptory miniaturek (do drawTable thumbs / drawThumbsRow): tekst+proporcje.
// Zdjęcia w PDF NIE są klikalne (świadoma decyzja) — dawne pole `target`/mapa
// `photoMap` były martwe (nikt ich nie czytał), więc zostały usunięte.
export function thumbDescriptors(media) {
  return (media || []).filter((m) => m.kind === 'image' && m.dataUrl).map((m) => ({
    dataUrl: m.dataUrl, w: m._w, h: m._h, broken: !!m._broken,
  }))
}

export function formatDurationFull(ms) {
  if (!ms || ms < 0) ms = 0
  const totalSec = Math.floor(ms / 1000)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function formatDurationShort(ms) {
  if (!ms || ms < 0) ms = 0
  const totalSec = Math.floor(ms / 1000)
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  if (m === 0) return `${s} s`
  return `${m} min ${s} s`
}

export function timeHHMM(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function nowStamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

// Nazwa pliku = sam numer raportu (zawiera już prefiks-projekt-datę, np.
// RPT-25-104-2026-07-10). Doklejanie daty dawało podwójną datę w nazwie —
// dlatego datę dokładamy TYLKO gdy numer jest pusty (stare/ręczne raporty).
export function fileBase(report, fallback = 'raport') {
  const num = (report.header?.reportNumber || '').replace(/[^\w\-]+/g, '_')
  if (num) return num
  return `${fallback}_${report.header?.date || 'data'}`
}

// ============================== SILNIK RENDERU (natywny jsPDF) ==============================

// Logo raz wczytane do dataURL (jsPDF.addImage potrzebuje danych, nie URL-a).
let _logoCache = null
async function getLogoDataUrl() {
  if (_logoCache) return _logoCache
  try {
    const img = new Image()
    img.src = logoUrl
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej })
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    c.getContext('2d').drawImage(img, 0, 0)
    _logoCache = { dataUrl: c.toDataURL('image/png'), w: img.naturalWidth, h: img.naturalHeight }
  } catch {
    _logoCache = null
  }
  return _logoCache
}

async function setupDoc() {
  const [jspdfMod, autoTableMod, regMod, boldMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    import('./fonts/roboto-regular.js'),
    import('./fonts/roboto-bold.js'),
  ])
  const jsPDF = jspdfMod.default || jspdfMod.jsPDF
  const autoTable = autoTableMod.default || autoTableMod.autoTable
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  // Osadzenie fontu Unicode — bez tego polskie znaki (ą ć ę ł ń ó ś ż ź) wyjdą
  // zniekształcone (domyślny Helvetica = WinAnsi). Bold to osobny wariant
  // (jsPDF nie symuluje faux-bold dla fontów własnych).
  doc.addFileToVFS('Roboto-Regular.ttf', regMod.default)
  doc.addFont('Roboto-Regular.ttf', 'Roboto', 'normal')
  doc.addFileToVFS('Roboto-Bold.ttf', boldMod.default)
  doc.addFont('Roboto-Bold.ttf', 'Roboto', 'bold')
  doc.setFont('Roboto', 'normal')
  doc.setTextColor(INK[0], INK[1], INK[2])
  installTextSanitizer(doc)
  return { doc, autoTable }
}

// ZNAKI SPOZA FONTU (przegląd 2026-11-30, P4). Roboto jest podzbiorem: polskie
// litery i `° ± µ Ω ≤ ≥` ma, ale emoji, `→`, `✓` już nie — jsPDF wstawiał
// w ich miejsce krzaki w PDF-ie dla klienta („✓ OK 👍" z klawiatury iPhone'a).
// Każdy tekst przechodzi przez filtr na poziomie dokumentu (doc.text,
// splitTextToSize, pomiar szerokości), więc obejmuje też tabele autotable.
// Znak z fontu zostaje; znany zamiennik → ASCII; emoji i modyfikatory → usunięte;
// reszta → „?", żeby brak był widoczny, a nie po cichu zjedzony.
const PDF_CHAR_FALLBACK = {
  '→': '->', '←': '<-', '↔': '<->', '⇒': '=>', '⇐': '<=', '➔': '->', '➜': '->',
  '↑': '^', '↓': 'v',
  '✓': 'OK', '✔': 'OK', '☑': 'OK', '✅': 'OK',
  '✗': 'X', '✘': 'X', '❌': 'X', '✕': 'x', '✖': 'x', '×': 'x',
  '•': '-', '·': '-', '…': '...', '–': '-', '—': '-', '−': '-',
  '„': '"', '”': '"', '“': '"', '«': '"', '»': '"', '‘': "'", '’': "'", '‚': "'",
  '≈': '~', '≠': '!=', '€': 'EUR', '™': '(TM)', '©': '(c)', '®': '(R)',
  ' ': ' ', ' ': ' ', ' ': ' ', '\t': ' ',
}
// Emoji (także złożone: ZWJ, selektory wariantu, kolory skóry, flagi).
const EMOJI_PART = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}‍︎️⃣]/u

export function makePdfTextSanitizer(hasGlyph) {
  const cache = new Map()
  const fixChar = (ch) => {
    if (cache.has(ch)) return cache.get(ch)
    let out
    if (ch === '\n' || ch === '\r') out = ch
    else if (hasGlyph(ch)) out = ch
    else if (Object.prototype.hasOwnProperty.call(PDF_CHAR_FALLBACK, ch)) out = PDF_CHAR_FALLBACK[ch]
    else if (EMOJI_PART.test(ch)) out = ''
    else out = '?'
    cache.set(ch, out)
    return out
  }
  return (s) => {
    if (typeof s !== 'string' || s === '') return s
    let out = ''
    let dropped = false
    for (const ch of s) {
      const r = fixChar(ch)
      // Miejsce usuniętego znaku znaczone wartownikiem — porządkujemy spacje
      // tylko wokół niego, nie w całym tekście (audyt P4, Z11: wyrównanie
      // spacjami w innym wierszu znikało przez jedno emoji).
      if (r === '') { dropped = true; out += '\u0000' } else out += r
    }
    if (dropped) {
      out = out
        .replace(/ *\u0000+ *(?=\r?\n|$)/g, '')
        .replace(/( *)\u0000+( *)/g, (_, a, b) => (a || b ? ' ' : ''))
    }
    return out
  }
}

function installTextSanitizer(doc) {
  let codeMap = null
  try { codeMap = doc.getFont()?.metadata?.cmap?.unicode?.codeMap || null } catch { /* brak metadanych */ }
  // Bez mapy fontu zakładamy pełny zakres BMP poza znanymi brakami — filtr
  // zamienia wtedy tylko znaki z listy zamienników i usuwa emoji.
  const hasGlyph = codeMap
    ? (ch) => ch.length === 1 && codeMap[ch.charCodeAt(0)] !== undefined && codeMap[ch.charCodeAt(0)] !== 0
    : (ch) => ch.length === 1 && !Object.prototype.hasOwnProperty.call(PDF_CHAR_FALLBACK, ch) && !EMOJI_PART.test(ch)
  const clean = makePdfTextSanitizer(hasGlyph)
  const cleanArg = (t) => (Array.isArray(t) ? t.map((x) => (typeof x === 'string' ? clean(x) : x)) : clean(t))
  const wrap = (name) => {
    const orig = doc[name]
    if (typeof orig !== 'function') return
    doc[name] = function (text, ...rest) { return orig.call(this, cleanArg(text), ...rest) }
  }
  ;['text', 'splitTextToSize', 'getTextWidth', 'getStringUnitWidth'].forEach(wrap)
  doc.__sanitizePdfText = clean
}

function makeCtx(doc, autoTable, logo) {
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const margin = { t: 15, r: 15, b: 16, l: 15 }
  return {
    doc, autoTable, logo,
    pageW, pageH, margin,
    x: margin.l, y: margin.t,
    contentW: pageW - margin.l - margin.r,
    links: [],
    failedImages: new Set(), // C2: dataURL-e odrzucone przez jsPDF (placePhoto)
  }
}

// Serce łamania stron dla treści NIE-tabelarycznej. Tabele łamie autotable sam.
function ensureSpace(ctx, h) {
  if (ctx.y + h > ctx.pageH - ctx.margin.b) {
    ctx.doc.addPage()
    ctx.y = ctx.margin.t
    return true
  }
  return false
}

function setFill(doc, c) { doc.setFillColor(c[0], c[1], c[2]) }
function setDraw(doc, c) { doc.setDrawColor(c[0], c[1], c[2]) }
function setInk(doc, c) { doc.setTextColor(c[0], c[1], c[2]) }

function fitBox(w, h, maxW, maxH) {
  if (!w || !h) { w = 4; h = 3 } // domyślne proporcje 4:3 gdy brak wymiarów
  const r = Math.min(maxW / w, maxH / h)
  return [w * r, h * r]
}

// Zdjęcie w ramce (miniatura albo załącznik). C2 (audyt v1.29, Z27): przedtem
// wyjątek addImage był połykany i zostawała pusta ramka, której nikt nie
// zauważał. Zdjęcie uszkodzone (`broken` z resolveReportPhotos) albo odrzucone
// przez jsPDF dostaje przekreślenie, a jego dataURL trafia do licznika.
// Zwraca false, gdy obrazu nie ma.
function placePhoto(ctx, { dataUrl, broken }, x, y, w, h) {
  const { doc } = ctx
  if (!broken) {
    try { doc.addImage(dataUrl, 'JPEG', x, y, w, h); return true } catch { /* niżej */ }
    ctx.failedImages.add(dataUrl)
  }
  setDraw(doc, LINE_GRAY); doc.setLineWidth(0.2)
  doc.line(x, y, x + w, y + h); doc.line(x + w, y, x, y + h)
  return false
}

// Badge (pill) w danym punkcie. vCenter=true → y to środek pionowy (komórki tabeli).
function drawBadgeAt(doc, x, y, text, kind, vCenter = false, big = false) {
  const [bg, fg] = BADGE[kind] || BADGE.neutral
  const fs = big ? 11 : 7.5
  const h = big ? 7 : 4.8
  doc.setFont('Roboto', 'bold'); doc.setFontSize(fs)
  const tw = doc.getTextWidth(text)
  const padX = big ? 3.5 : 1.8
  const w = tw + 2 * padX
  const top = vCenter ? y - h / 2 : y
  setFill(doc, bg)
  doc.roundedRect(x, top, w, h, 1.2, 1.2, 'F')
  setInk(doc, fg)
  doc.text(text, x + padX, top + h / 2, { baseline: 'middle' })
  doc.setFont('Roboto', 'normal'); doc.setFontSize(BODY_FS); setInk(doc, INK)
  return w
}

export function drawBadge(ctx, text, kind, big = false) {
  ensureSpace(ctx, (big ? 8 : 6) + 1)
  drawBadgeAt(ctx.doc, ctx.margin.l, ctx.y, text, kind, false, big)
  ctx.y += (big ? 8 : 6) + 1
}

export function drawReportHeader(ctx, { title, number, subtitle }) {
  const { doc, margin, contentW } = ctx
  const top = ctx.y
  const logoH = 14
  if (ctx.logo) {
    const lw = logoH * (ctx.logo.w / ctx.logo.h)
    try { doc.addImage(ctx.logo.dataUrl, 'PNG', margin.l, top, lw, logoH) } catch { /* ignore */ }
  }
  const rx = margin.l + contentW
  doc.setFont('Roboto', 'bold'); doc.setFontSize(10.5); setInk(doc, BLUE)
  const titleStr = (title || '').toUpperCase() + (subtitle ? ' · ' + subtitle : '')
  const tlines = doc.splitTextToSize(titleStr, contentW - 42)
  let ty = top + 3.5
  tlines.forEach((l) => { doc.text(l, rx, ty, { align: 'right' }); ty += 4.6 })
  doc.setFont('Roboto', 'bold'); doc.setFontSize(12); setInk(doc, INK)
  // Numer łamany jak tytuł (przegląd P6): długi numer projektu bez spacji
  // wjeżdżał wyrównany do prawej na logo.
  const nlines = doc.splitTextToSize('Nr: ' + (number || '—'), contentW - 42)
  nlines.forEach((l, i) => { doc.text(l, rx, ty + 1.2, { align: 'right' }); if (i < nlines.length - 1) ty += 5 })
  const baseY = Math.max(top + logoH, ty + 3) + 2
  setDraw(doc, BLUE); doc.setLineWidth(0.8)
  doc.line(margin.l, baseY, margin.l + contentW, baseY)
  ctx.y = baseY + 5
  doc.setFont('Roboto', 'normal'); doc.setFontSize(BODY_FS); setInk(doc, INK)
}

// Meta-tabela klucz:wartość. rows = [[{label,value|badge,colspan?}], ...].
export function drawMetaTable(ctx, rows) {
  const { doc, margin, contentW } = ctx
  const padX = 3, padY = 2.2, labelH = 3, lineH = 4.2, valFS = 9, labelFS = 7
  const rowMeta = rows.map((cells) => {
    const totalSpan = cells.reduce((s, c) => s + (c.colspan || 1), 0)
    let maxH = 0
    const cellInfo = cells.map((c) => {
      const w = contentW * ((c.colspan || 1) / totalSpan)
      let vlines = []
      if (!c.badge) {
        doc.setFont('Roboto', 'normal'); doc.setFontSize(valFS)
        vlines = doc.splitTextToSize(String(c.value ?? '—') || '—', w - 2 * padX)
      }
      const h = padY + labelH + (c.badge ? 6 : vlines.length * lineH) + padY
      if (h > maxH) maxH = h
      return { c, w, vlines }
    })
    return { cellInfo, h: maxH }
  })
  const totalH = rowMeta.reduce((s, r) => s + r.h, 0)
  ensureSpace(ctx, totalH)
  const x0 = margin.l, y0 = ctx.y
  setFill(doc, ZEBRA); doc.rect(x0, y0, contentW, totalH, 'F')
  setDraw(doc, BORDER); doc.setLineWidth(0.1); doc.rect(x0, y0, contentW, totalH)
  let y = y0
  rowMeta.forEach((rm, ri) => {
    if (ri > 0) { setDraw(doc, BORDER); doc.line(x0, y, x0 + contentW, y) }
    let x = x0
    rm.cellInfo.forEach((ci) => {
      doc.setFont('Roboto', 'bold'); doc.setFontSize(labelFS); setInk(doc, MUT)
      doc.text((ci.c.label || '').toUpperCase(), x + padX, y + padY + 2)
      if (ci.c.badge) {
        drawBadgeAt(doc, x + padX, y + padY + labelH + 3, ci.c.badge.text, ci.c.badge.kind)
      } else {
        doc.setFont('Roboto', 'normal'); doc.setFontSize(valFS); setInk(doc, INK)
        let vy = y + padY + labelH + 3
        ci.vlines.forEach((l) => { doc.text(l, x + padX, vy); vy += lineH })
      }
      x += ci.w
    })
    y += rm.h
  })
  ctx.y = y0 + totalH + 4
  doc.setFont('Roboto', 'normal'); setInk(doc, INK)
}

// Nagłówek sekcji (niebieski + linia). keep-with-next: rezerwuje miejsce na
// nagłówek + kawałek treści, żeby nie zostawić samego nagłówka na końcu strony.
export function drawSectionHeader(ctx, text, keepH = 16) {
  ensureSpace(ctx, 9 + keepH)
  const { doc, margin, contentW } = ctx
  ctx.y += 2
  doc.setFont('Roboto', 'bold'); doc.setFontSize(10.5); setInk(doc, BLUE)
  doc.text((text || '').toUpperCase(), margin.l, ctx.y + 3.5)
  const lineY = ctx.y + 5.5
  setDraw(doc, BLUE); doc.setLineWidth(0.5)
  doc.line(margin.l, lineY, margin.l + contentW, lineY)
  ctx.y = lineY + 4
  doc.setFont('Roboto', 'normal'); doc.setFontSize(BODY_FS); setInk(doc, INK)
}

// Mała etykieta (np. "Strona klienta" nad tabelą uczestników SAT/FAT).
export function drawSubLabel(ctx, text) {
  const { doc, margin } = ctx
  ensureSpace(ctx, 6)
  doc.setFont('Roboto', 'bold'); doc.setFontSize(8); setInk(doc, MUT)
  doc.text(text, margin.l, ctx.y + 3.5)
  ctx.y += 6
  doc.setFont('Roboto', 'normal'); doc.setFontSize(BODY_FS); setInk(doc, INK)
}

export function drawStatCards(ctx, cards) {
  const { doc, margin, contentW } = ctx
  const gap = 3, n = cards.length
  const cw = (contentW - (n - 1) * gap) / n, ch = 15
  ensureSpace(ctx, ch + 2)
  const y0 = ctx.y
  cards.forEach((c, i) => {
    const x = margin.l + i * (cw + gap)
    setFill(doc, ZEBRA); doc.rect(x, y0, cw, ch, 'F')
    setFill(doc, BLUE); doc.rect(x, y0, 1.2, ch, 'F')
    doc.setFont('Roboto', 'bold'); doc.setFontSize(6.5); setInk(doc, MUT)
    doc.text(doc.splitTextToSize((c.label || '').toUpperCase(), cw - 5), x + 3.5, y0 + 4)
    // v1.37: przy pięciu kafelkach (dostępność w uruchomieniu) długa wartość,
    // np. „125 min 30 s", wychodziłaby poza kafelek — font maleje do szerokości.
    const value = String(c.value ?? '—')
    let fs = 14
    doc.setFont('Roboto', 'bold'); doc.setFontSize(fs); setInk(doc, INK)
    while (fs > 8 && doc.getTextWidth(value) > cw - 5) doc.setFontSize(fs -= 0.5)
    doc.text(value, x + 3.5, y0 + ch - 3.5)
  })
  ctx.y = y0 + ch + 4
  doc.setFont('Roboto', 'normal'); doc.setFontSize(BODY_FS); setInk(doc, INK)
}

// DŁUGIE CIĄGI BEZ SPACJI (przegląd 2026-11-30, P6). autotable liczy minimalną
// szerokość kolumny z najdłuższego „słowa", więc w kolumnie bez stałej
// szerokości nazwa pliku albo nr seryjny zabierały prawie całą stronę,
// a sąsiednie kolumny kurczyły się do 3–5 mm i łamały tekst litera po literze.
// Słowo szersze niż `maxW` dzielimy więc na wiersze, ZANIM autotable policzy
// szerokości. `measure`/`split` to doc.getTextWidth / doc.splitTextToSize
// (jsPDF tnie za długie słowa po znakach). Kolumny o stałej szerokości tego nie
// potrzebują — tam autotable sam łamie słowa do szerokości kolumny.
export const LONG_TOKEN_MM = 30
export function breakLongTokens(lines, measure, split, maxW) {
  const out = []
  for (const line of lines) {
    if (typeof line !== 'string' || line === '') { out.push(line); continue }
    let cur = ''
    for (const tok of line.split(/(\s+)/)) {
      if (tok && !/^\s+$/.test(tok) && measure(tok) > maxW) {
        const parts = split(tok, maxW)
        if (parts.length > 1) {
          out.push(cur + parts[0])
          for (let i = 1; i < parts.length - 1; i++) out.push(parts[i])
          cur = parts[parts.length - 1]
          continue
        }
      }
      cur += tok
    }
    out.push(cur)
  }
  return out
}

// Tabela przez jspdf-autotable z brandingiem SureSolutions.
// opts: { columns:[{header,dataKey,width?,align?}], rows:[obj],
//   thumbsCol?, thumbsKey? (pole z deskryptorami), badge?:{col,resolve(raw)->{text,kind}},
//   cellLinks?:{col,resolve(raw)->target} }
export function drawTable(ctx, opts) {
  const { doc } = ctx
  const cols = opts.columns.map((c) => ({ header: c.header, dataKey: c.dataKey }))
  const columnStyles = {}
  const widthByKey = {}
  opts.columns.forEach((c) => {
    columnStyles[c.dataKey] = {}
    if (c.width) { columnStyles[c.dataKey].cellWidth = c.width; widthByKey[c.dataKey] = c.width }
    if (c.align) columnStyles[c.dataKey].halign = c.align
  })

  const thumbBlockRows = (n, cellW) => {
    const perRow = Math.max(1, Math.floor((cellW - 2 * CELL_PAD) / (THUMB_W + THUMB_GAP)))
    return { perRow, gridRows: Math.ceil(n / perRow) }
  }

  ctx.autoTable(doc, {
    startY: ctx.y,
    margin: { left: ctx.margin.l, right: ctx.margin.r },
    theme: 'grid',
    columns: cols,
    body: opts.rows,
    columnStyles,
    styles: {
      font: 'Roboto', fontStyle: 'normal', fontSize: BODY_FS,
      textColor: INK, lineColor: BORDER, lineWidth: 0.1,
      cellPadding: CELL_PAD, valign: 'top', overflow: 'linebreak',
    },
    headStyles: { font: 'Roboto', fontStyle: 'bold', fillColor: BLUE, textColor: WHITE, fontSize: 8 },
    alternateRowStyles: { fillColor: ZEBRA },
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    didParseCell: (data) => {
      if (data.section !== 'body') return
      const key = data.column.dataKey
      if (opts.badge && key === opts.badge.col) {
        data.cell.text = []
        data.cell.styles.minCellHeight = Math.max(data.cell.styles.minCellHeight || 0, 7)
      } else if (!widthByKey[key] && Array.isArray(data.cell.text)) {
        const st = data.cell.styles
        doc.setFont(st.font || 'Roboto', st.fontStyle || 'normal'); doc.setFontSize(st.fontSize || BODY_FS)
        data.cell.text = breakLongTokens(data.cell.text, (t) => doc.getTextWidth(t), (t, w) => doc.splitTextToSize(t, w), LONG_TOKEN_MM)
      }
      if (opts.thumbsKey && key === opts.thumbsCol) {
        const thumbs = data.row.raw?.[opts.thumbsKey]
        if (thumbs && thumbs.length) {
          // Stała szerokość kolumny miniaturek pozwala policzyć układ + rzetelnie
          // zarezerwować wysokość = (wysokość tekstu) + (blok miniaturek).
          const cellW = widthByKey[key] || 50
          const { gridRows } = thumbBlockRows(thumbs.length, cellW)
          const blockH = gridRows * (THUMB_H + THUMB_GAP) + 1
          doc.setFont('Roboto', 'normal'); doc.setFontSize(BODY_FS)
          const txt = String(data.row.raw?.[key] ?? '')
          const tlines = txt ? doc.splitTextToSize(txt, cellW - 2 * CELL_PAD) : []
          const textH = tlines.length * BODY_LH + 2 * CELL_PAD
          data.cell.styles.minCellHeight = Math.max(data.cell.styles.minCellHeight || 0, textH + blockH)
        }
      }
    },
    didDrawCell: (data) => {
      if (data.section !== 'body') return
      const key = data.column.dataKey
      const raw = data.row.raw
      if (opts.badge && key === opts.badge.col) {
        const b = opts.badge.resolve(raw)
        if (b) drawBadgeAt(doc, data.cell.x + CELL_PAD, data.cell.y + data.cell.height / 2, b.text, b.kind, true)
      }
      if (opts.cellLinks && key === opts.cellLinks.col) {
        const target = opts.cellLinks.resolve(raw)
        if (target) ctx.links.push({ page: doc.getNumberOfPages(), x: data.cell.x, y: data.cell.y, w: data.cell.width, h: data.cell.height, target })
      }
      if (opts.thumbsKey && key === opts.thumbsCol) {
        const thumbs = raw?.[opts.thumbsKey]
        if (thumbs && thumbs.length) {
          const cellW = data.cell.width
          const { perRow, gridRows } = thumbBlockRows(thumbs.length, cellW)
          const blockH = gridRows * THUMB_H + (gridRows - 1) * THUMB_GAP
          const baseY = data.cell.y + data.cell.height - CELL_PAD - blockH
          thumbs.forEach((t, i) => {
            const cI = i % perRow, rI = Math.floor(i / perRow)
            const x = data.cell.x + CELL_PAD + cI * (THUMB_W + THUMB_GAP)
            const y = baseY + rI * (THUMB_H + THUMB_GAP)
            const [dw, dh] = fitBox(t.w, t.h, THUMB_W, THUMB_H)
            placePhoto(ctx, t, x, y, dw, dh)
            setDraw(doc, THUMB_BORDER); doc.setLineWidth(0.1); doc.rect(x, y, dw, dh)
            // (bez hiperłącza do pliku w ZIP — zdjęcia w PDF nie są klikalne)
          })
        }
      }
    },
  })
  ctx.y = doc.lastAutoTable.finalY + 4
}

// Blok tekstu z tłem ZEBRA. Tło rysowane SEGMENTAMI per strona (przy łamaniu
// kolejny segment dostaje własny prostokąt — bez "wiszącego" tła za krawędzią).
export function drawTextBlock(ctx, text, { label } = {}) {
  const { doc, margin, contentW } = ctx
  const padX = 3, padY = 2.5, lineH = 4.4, fs = 9
  doc.setFont('Roboto', 'normal'); doc.setFontSize(fs)
  const hasText = text !== null && text !== undefined && String(text).trim() !== ''
  const bodyLines = doc.splitTextToSize(hasText ? String(text) : '—', contentW - 2 * padX)
  const items = []
  if (label) items.push({ text: label, bold: true })
  bodyLines.forEach((t) => items.push({ text: t }))

  ensureSpace(ctx, lineH + 2 * padY)
  let i = 0
  while (i < items.length) {
    const avail = (ctx.pageH - ctx.margin.b) - ctx.y - 2 * padY
    const fit = Math.max(1, Math.floor(avail / lineH))
    const seg = items.slice(i, i + fit)
    const segH = seg.length * lineH + 2 * padY
    setFill(doc, ZEBRA); doc.rect(margin.l, ctx.y, contentW, segH, 'F')
    setDraw(doc, BORDER); doc.setLineWidth(0.1); doc.rect(margin.l, ctx.y, contentW, segH)
    let ty = ctx.y + padY + 3
    seg.forEach((it) => {
      doc.setFont('Roboto', it.bold ? 'bold' : 'normal'); doc.setFontSize(fs)
      setInk(doc, it.bold ? MUT : INK)
      doc.text(it.text, margin.l + padX, ty)
      ty += lineH
    })
    ctx.y += segH
    i += fit
    if (i < items.length) { doc.addPage(); ctx.y = ctx.margin.t }
  }
  ctx.y += 1
  doc.setFont('Roboto', 'normal'); setInk(doc, INK)
}

// Pusty stan sekcji ("Brak wpisów.") — odpowiednik dawnej klasy .empty.
export function drawEmpty(ctx, text) {
  const { doc, margin } = ctx
  ensureSpace(ctx, 8)
  doc.setFont('Roboto', 'italic'); doc.setFontSize(9); setInk(doc, [156, 163, 175])
  // Roboto-Italic nie jest osadzony — użyj normal (jsPDF i tak nie udaje italic dla custom)
  doc.setFont('Roboto', 'normal')
  doc.text(text, margin.l, ctx.y + 4)
  ctx.y += 8
  doc.setFont('Roboto', 'normal'); doc.setFontSize(BODY_FS); setInk(doc, INK)
}

// Rząd małych klikalnych miniaturek (dokumentacja ogólna / media sekcyjne).
export function drawThumbsRow(ctx, thumbs) {
  if (!thumbs || !thumbs.length) return
  const { doc, margin, contentW } = ctx
  const maxW = 26, maxH = 18, gap = 2
  ensureSpace(ctx, maxH + 2)
  let rowTop = ctx.y
  let x = margin.l
  thumbs.forEach((t) => {
    const [dw, dh] = fitBox(t.w, t.h, maxW, maxH)
    if (x + dw > margin.l + contentW) {
      rowTop += maxH + gap
      ctx.y = rowTop
      ensureSpace(ctx, maxH + 2)
      rowTop = ctx.y
      x = margin.l
    }
    placePhoto(ctx, t, x, rowTop, dw, dh)
    setDraw(doc, THUMB_BORDER); doc.setLineWidth(0.1); doc.rect(x, rowTop, dw, dh)
    // (bez hiperłącza — zdjęcia w PDF nie są klikalne)
    x += dw + gap
  })
  ctx.y = rowTop + maxH + 3
}

// Załącznik fotograficzny: WSZYSTKIE zdjęcia raportu DUŻE (≈ pół strony A4 każde,
// ~2 na stronę), proporcje zachowane (contain — bez zniekształcenia), z podpisem
// (kontekst sekcji + opis) i klikalnym linkiem do pełnego pliku w paczce ZIP.
// Dzięki temu odbiorca PDF widzi zdjęcia bez rozpakowywania paczki.
// `photos` to płaska lista z mediaCollector().finalize() (ma _ctxLabel/_zipFilename).
// Numeracja idzie po PEŁNEJ liście (jak nazwy plików w ZIP-ie, `NN_…`), a zdjęcie
// niedostępne na tym urządzeniu zostawia w PDF-ie widoczny ślad — inaczej
// numery rozjeżdżały się z ZIP-em, a klient nie wiedział o braku (audyt P3, Z5/Z6).
// C4 (audyt E8): zawsze 2 zdjęcia na stronę. Każde ma połowę wysokości strony
// (`slot`; na stronie, którą otwiera nagłówek załącznika — połowę miejsca pod nim);
// długi podpis zmniejsza zdjęcie, zamiast wypychać drugie na następną stronę.
// Przedtem sprawdzenie miejsca zawyżało potrzebę o 2,5 mm i zdjęcie 4:3 z opisem
// (118 mm) nie mieściło się drugi raz o 0,1 mm — każde szło na osobną stronę.
export function drawPhotoAppendix(ctx, photos, { title = 'Załącznik — wszystkie zdjęcia' } = {}) {
  const list = photos || []
  if (!list.length) return
  const { doc, margin, contentW } = ctx
  const CAP_LH = 3.4, TOP = 3, CAP_GAP = 1.5, GAP = 5, MAX_H = 118, MIN_H = 60, LEG_IND = 6
  const bottom = ctx.pageH - margin.b
  const SLOT_H = (bottom - margin.t - GAP) / 2
  // Podpis i wymiary zdjęcia; `need` = wysokość bez odstępu pod zdjęciem.
  const measure = (p, i, slot) => {
    doc.setFont('Roboto', 'normal'); doc.setFontSize(7.5)
    const label = `Zdjęcie ${i + 1} / ${list.length}${p._ctxLabel ? ' · ' + p._ctxLabel : ''}`
    const labelLines = doc.splitTextToSize(label, contentW)
    const descLines = p.description ? doc.splitTextToSize(p.description, contentW) : []
    // P2 (v1.42): legenda numerowanych znaczników pod zdjęciem — numer w kolumnie,
    // opis zawinięty obok. Wysokość wliczona w miejsce zdjęcia (zdjęcie się zmniejsza).
    const legend = markerLegend(p.shapes).map((e) => ({ n: `${e.n}.`, lines: doc.splitTextToSize(e.label, contentW - LEG_IND) }))
    const legendH = legend.length ? CAP_GAP + legend.reduce((h, e) => h + e.lines.length, 0) * CAP_LH : 0
    const capH = (labelLines.length + descLines.length) * CAP_LH
    const maxH = Math.max(MIN_H, Math.min(MAX_H, slot - TOP - capH - CAP_GAP - legendH))
    const [dw, dh] = fitBox(p._w, p._h, contentW, maxH)
    return { labelLines, descLines, legend, legendH, dw, dh, need: TOP + capH + CAP_GAP + dh + legendH }
  }
  // Nagłówek nie zostaje sam na dole strony: trzyma miejsce na pierwsze dostępne
  // zdjęcie i notki o brakach przed nim (8,4 mm każda).
  const firstIdx = list.findIndex((p) => p.dataUrl)
  const firstNeed = firstIdx < 0 ? 12 : firstIdx * 8.4 + measure(list[firstIdx], firstIdx, SLOT_H).need
  const pagesBefore = doc.getNumberOfPages(), yBefore = ctx.y
  drawSectionHeader(ctx, `${title} (${list.length})`, Math.min(firstNeed, SLOT_H))
  const headerOnTop = doc.getNumberOfPages() > pagesBefore || yBefore <= margin.t
  let slot = headerOnTop ? (bottom - ctx.y - GAP) / 2 : SLOT_H
  list.forEach((p, i) => {
    if (!p.dataUrl) {
      doc.setFont('Roboto', 'normal'); doc.setFontSize(7.5); setInk(doc, MUT)
      const miss = doc.splitTextToSize(`Zdjęcie ${i + 1} / ${list.length}${p._ctxLabel ? ' · ' + p._ctxLabel : ''} — niedostępne w tej kopii raportu.`, contentW)
      if (ensureSpace(ctx, miss.length * CAP_LH + 4)) slot = SLOT_H
      let my = ctx.y + 3
      miss.forEach((l) => { doc.text(l, margin.l, my); my += CAP_LH })
      ctx.y = my + 2
      setInk(doc, INK)
      return
    }
    let m = measure(p, i, slot)
    // Drugie zdjęcie potrzebuje dokładnie reszty strony; tolerancja 0,01 mm chroni
    // przed błędem zaokrąglenia sumy (v1.43: 281,00000000000006 > 281 łamało stronę).
    if (ensureSpace(ctx, m.need - 0.01)) { slot = SLOT_H; m = measure(p, i, slot) }
    const { labelLines, descLines, legend, legendH, dw, dh } = m
    let cy = ctx.y + TOP
    doc.setFont('Roboto', 'bold'); doc.setFontSize(7.5); setInk(doc, MUT)
    labelLines.forEach((l) => { doc.text(l, margin.l, cy); cy += CAP_LH })
    if (descLines.length) {
      doc.setFont('Roboto', 'normal'); setInk(doc, INK)
      descLines.forEach((l) => { doc.text(l, margin.l, cy); cy += CAP_LH })
    }
    ctx.y = cy + CAP_GAP
    const x = margin.l + (contentW - dw) / 2
    if (!placePhoto(ctx, { dataUrl: p.dataUrl, broken: p._broken }, x, ctx.y, dw, dh)) {
      // C2: napis na środku ramki, na białym tle (przekreślenie go nie zasłania).
      doc.setFont('Roboto', 'normal'); doc.setFontSize(8)
      const lines = doc.splitTextToSize('Uszkodzony plik zdjęcia — nie dało się go osadzić.', Math.max(dw - 4, 20))
      const tw = Math.max(...lines.map((l) => doc.getTextWidth(l))) + 4
      const th = lines.length * CAP_LH + 2
      const ty = ctx.y + (dh - th) / 2
      setFill(doc, [255, 255, 255]); doc.rect(x + (dw - tw) / 2, ty, tw, th, 'F')
      setInk(doc, MUT)
      lines.forEach((l, k) => doc.text(l, x + dw / 2, ty + 3.4 + k * CAP_LH, { align: 'center' }))
      setInk(doc, INK)
    }
    setDraw(doc, BORDER); doc.setLineWidth(0.2); doc.rect(x, ctx.y, dw, dh)
    // (bez hiperłącza — zdjęcia w PDF nie są klikalne)
    ctx.y += dh
    if (legend.length) {
      doc.setFontSize(7.5); setInk(doc, INK)
      let ly = ctx.y + CAP_GAP + 2.6
      legend.forEach((e) => {
        doc.setFont('Roboto', 'bold'); doc.text(e.n, margin.l, ly)
        doc.setFont('Roboto', 'normal')
        e.lines.forEach((l) => { doc.text(l, margin.l + LEG_IND, ly); ly += CAP_LH })
      })
      ctx.y += legendH // tyle, ile policzył measure — bez dryfu z ly
    }
    ctx.y += GAP
  })
  doc.setFont('Roboto', 'normal'); doc.setFontSize(BODY_FS); setInk(doc, INK)
}

// Dwa bloki podpisów (SAT/FAT). left/right = {label,name,date}.
export function drawSignatures(ctx, left, right) {
  const { doc, margin, contentW } = ctx
  const gap = 6, bw = (contentW - gap) / 2, bh = 28
  ensureSpace(ctx, bh + 2)
  const y0 = ctx.y
  ;[[margin.l, left], [margin.l + bw + gap, right]].forEach(([x, s]) => {
    setDraw(doc, THUMB_BORDER); doc.setLineWidth(0.2); doc.roundedRect(x, y0, bw, bh, 1.5, 1.5)
    doc.setFont('Roboto', 'bold'); doc.setFontSize(7); setInk(doc, MUT)
    doc.text((s.label || '').toUpperCase(), x + 4, y0 + 5)
    setDraw(doc, LINE_GRAY); doc.setLineWidth(0.2); doc.line(x + 4, y0 + bh - 9, x + bw - 4, y0 + bh - 9)
    doc.setFont('Roboto', 'bold'); doc.setFontSize(9); setInk(doc, INK)
    if (s.name) doc.text(s.name, x + 4, y0 + bh - 5)
    doc.setFont('Roboto', 'normal'); doc.setFontSize(7); setInk(doc, MUT)
    if (s.date) doc.text(s.date, x + 4, y0 + bh - 1.5)
  })
  ctx.y = y0 + bh + 4
  doc.setFont('Roboto', 'normal'); setInk(doc, INK)
}

// Tabela wideo (wideo nie da się osadzić — listujemy klikalne nazwy plików).
export function drawVideosTable(ctx, videos) {
  if (!videos || !videos.length) return
  const { doc, margin, contentW } = ctx
  drawSectionHeader(ctx, 'Dokumentacja wideo')
  doc.setFont('Roboto', 'normal'); doc.setFontSize(7.5); setInk(doc, MUT)
  // Notatka o paczce i klikalne nazwy TYLKO w PDF-ie z paczki ZIP (przegląd P8).
  // Sam PDF (mail, Teams) nie ma folderu wideo/ — klient szukał paczki, której
  // nie dostał, a linki prowadziły donikąd.
  const inPackage = !!ctx.inPackage
  const note = doc.splitTextToSize(inPackage
    ? 'Pełne pliki wideo znajdziesz w paczce ZIP w folderze wideo/. Kliknij nazwę pliku, aby otworzyć wideo (po rozpakowaniu paczki na komputerze).'
    : 'Nagrań wideo nie da się umieścić w PDF-ie. Poniżej lista nagrań wykonanych w trakcie prac — pliki są przekazywane osobno.', contentW)
  note.forEach((l) => { doc.text(l, margin.l, ctx.y + 3); ctx.y += 4 })
  ctx.y += 1
  setInk(doc, INK)
  const rows = videos.map((v, i) => ({
    nr: String(i + 1).padStart(2, '0'),
    kontekst: v._ctxLabel || '—',
    opis: v.description || '—',
    plik: v._zipFilename || v.filename || '—', // ta sama nazwa co w paczce — da się dopasować plik
    _target: inPackage && v._zipFilename ? 'wideo/' + v._zipFilename : null,
  }))
  drawTable(ctx, {
    columns: [
      { header: 'Nr', dataKey: 'nr', width: 12 },
      { header: 'Kontekst', dataKey: 'kontekst' },
      { header: 'Opis', dataKey: 'opis' },
      { header: inPackage ? 'Plik w paczce' : 'Nazwa pliku', dataKey: 'plik' },
    ],
    rows,
    ...(inPackage ? { cellLinks: { col: 'plik', resolve: (r) => r._target } } : {}),
  })
}

function applyFooters(ctx) {
  const { doc } = ctx
  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i)
    const fy = ctx.pageH - ctx.margin.b + 6
    setDraw(doc, BORDER); doc.setLineWidth(0.1)
    doc.line(ctx.margin.l, fy - 3, ctx.pageW - ctx.margin.r, fy - 3)
    doc.setFont('Roboto', 'normal'); doc.setFontSize(7); setInk(doc, LINE_GRAY)
    doc.text('Wygenerowano: ' + nowStamp(), ctx.margin.l, fy)
    doc.text('Strona ' + i + ' / ' + n, ctx.pageW - ctx.margin.r, fy, { align: 'right' })
  }
}

// Linki dodawane na KONIEC: numer strony jest pewny dopiero po wszystkich
// addPage (także tych z autotable). Zbieramy je w trakcie (page=getNumberOfPages()).
function applyLinks(ctx) {
  const { doc } = ctx
  for (const l of ctx.links) {
    try { doc.setPage(l.page); doc.link(l.x, l.y, l.w, l.h, { url: l.target }) } catch { /* ignore */ }
  }
}

// Główne wejście: drawFn(ctx) rysuje raport prymitywami; my dokładamy stopki+linki.
// `attach` (opcjonalne) — paczka danych zaszywana w PDF-ie, patrz pdfAttachment.js.
// `inPackage` — PDF trafi do paczki ZIP razem z folderem wideo/ (przegląd P8).
// `failedImages` (C2) — Set, do którego trafią dataURL-e odrzucone przez jsPDF.
export async function renderReportToBlob(drawFn, { attach, inPackage, failedImages } = {}) {
  const { doc, autoTable } = await setupDoc()
  if (attach) {
    const { attachFileToPdf } = await import('../pdfAttachment.js')
    attachFileToPdf(doc, attach)
    // Znacznik pliku roboczego także we WŁAŚCIWOŚCIACH pliku — druga linia
    // obrony dla archiwizacji, gdy ktoś zmieni nazwę pliku po drodze.
    doc.setProperties({
      title: 'Raport SURE — plik roboczy z danymi do edycji',
      keywords: 'suresync-transfer, plik roboczy, nie archiwizowac',
    })
  }
  const logo = await getLogoDataUrl()
  const ctx = makeCtx(doc, autoTable, logo)
  ctx.inPackage = !!inPackage
  if (failedImages) ctx.failedImages = failedImages
  await drawFn(ctx)
  applyFooters(ctx)
  applyLinks(ctx)
  return doc.output('blob')
}

// Wspólny pipeline budowy raportu: klonuje + resolwuje zdjęcia (medium-res),
// zbiera media i renderuje PDF. Zwraca surowce, których caller użyje albo do
// pobrania SAMEGO PDF, albo do złożenia paczki ZIP — bez duplikowania tych
// trzech kroków w każdym module. buildPdf dostaje (ctx, r, photos, videos);
// moduły bez wideo po prostu ignorują ostatni argument.
export async function buildReportPdf(report, collectMedia, buildPdf, opts) {
  const r = await resolveReportPhotos(report)
  const { photos, videos } = collectMedia(r)
  const failedImages = new Set()
  const pdfBlob = await renderReportToBlob((ctx) => buildPdf(ctx, r, photos, videos), { ...opts, failedImages })
  return { r, photos, videos, pdfBlob, missingPhotos: countMissingPhotos(r), brokenPhotos: countBrokenPhotos(r, failedImages) }
}

// Fabryka generatorów dla typu raportu — usuwa powtarzalny, identyczny w każdym
// module boilerplate (buildXPdf / buildXPackage). Zwraca dwa buildery
// `{ blob, filename }` BEZ pobierania; useReportPage decyduje czy pobrać, czy
// udostępnić (Web Share). `collectMedia(r)` i `drawPdf(ctx,r,photos,videos)` to
// część specyficzna typu; `baseName(r)` → nazwa pliku bez rozszerzenia.
export function makeReportGenerators(collectMedia, drawPdf, baseName) {
  return {
    pdf: async (report) => {
      const { r, pdfBlob, missingPhotos, brokenPhotos } = await buildReportPdf(report, collectMedia, drawPdf)
      return { blob: pdfBlob, filename: baseName(r) + '.pdf', missingPhotos, brokenPhotos }
    },
    pkg: async (report) => {
      const { r, photos, videos, pdfBlob, missingPhotos, brokenPhotos } = await buildReportPdf(report, collectMedia, drawPdf, { inPackage: true })
      return { ...(await assemblePackage(pdfBlob, photos, videos, baseName(r))), missingPhotos, brokenPhotos }
    },
    // PDF DO PRZENIESIENIA (v1.4): ten sam dokument, ale z zaszytą paczką
    // `.suresync`. Wygląda i otwiera się jak zwykły raport, a apka potrafi go
    // wczytać z powrotem do edycji — koniec z dwoma różnymi plikami na to samo.
    // syncPackage importowany dynamicznie: JSZip ma trafiać do bundla dopiero
    // przy realnym użyciu, tak jak w pozostałych ścieżkach paczkowania.
    transfer: async (report) => {
      const { exportReportPackage } = await import('../syncPackage.js')
      // Profil 'lite': zdjęcia w rozdzielczości raportu, bez wideo — plik ma
      // zmieścić się w załączniku maila (20 MB), a nie archiwizować oryginały.
      const pkgBlob = await exportReportPackage(report, { media: 'lite' })
      const bytes = new Uint8Array(await pkgBlob.arrayBuffer())
      const name = baseName(report)
      const { pdfBlob, missingPhotos, brokenPhotos } = await buildReportPdf(report, collectMedia, drawPdf, {
        attach: {
          filename: name + '.suresync',
          bytes,
          description: 'Dane raportu do edycji w aplikacji Raporty SURE',
        },
      })
      // ZNACZNIK `-ED` W NAZWIE (v1.8) — plik roboczy (ED = do edycji) MUSI dać
      // się odróżnić od dokumentu, który idzie do klienta:
      // 1. do v1.7 oba nazywały się identycznie, więc zapisane w jednym
      //    folderze nadpisywały się wzajemnie,
      // 2. archiwizacja w folderze projektu (przepływ Power Automate nad
      //    skrzynką) dopuszcza WYŁĄCZNIE nazwy bez tego znacznika — plik
      //    z danymi to wersja robocza w obiegu, nie dokument do archiwum,
      // 3. odbiorca widzi w Teamsie/mailu, co dostał, bez otwierania.
      // Sufiks, nie prefiks: numer raportu zostaje na początku nazwy (sortowanie
      // i szukanie), a po prefiksie typu w numerze są WYŁĄCZNIE cyfry, więc
      // litery na końcu są jednoznaczne — reguła archiwizacji może użyć
      // twardego `endsWith('-ED.pdf')`. Import rozpoznaje paczkę po sygnaturze
      // `%PDF-` i zawartości, nie po nazwie, więc nic po tamtej stronie nie psuje.
      return { blob: pdfBlob, filename: name + '-ED.pdf', missingPhotos, brokenPhotos }
    },
  }
}

// ============================== PACZKA ZIP (bez zmian) ==============================
export async function assemblePackage(pdfBlob, photos, videos, baseName) {
  const hasMedia = photos.length > 0 || videos.length > 0
  if (!hasMedia) {
    return { blob: pdfBlob, filename: `${baseName}.pdf` }
  }
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  zip.file(`${baseName}.pdf`, pdfBlob)

  if (photos.length > 0) {
    const folder = zip.folder('zdjecia')
    const originalIds = photos.map((p) => p.originalId).filter(Boolean)
    const originalsMap = originalIds.length > 0 ? await getOriginals(originalIds) : new Map()
    let legacyCount = 0
    let missingCount = 0
    photos.forEach((p, i) => {
      const original = p.originalId ? originalsMap.get(p.originalId) : null
      if (original) {
        const ext = (extFromImageBlob(original) || extractExt(p.filename) || 'jpg').toLowerCase()
        const fname = makeFilename(i, p._ctxSlug, p.description, ext)
        p._zipFilename = fname
        folder.file(fname, original)
      } else if (p.dataUrl) {
        legacyCount++
        const base64 = p.dataUrl.replace(/^data:image\/[a-z]+;base64,/, '')
        folder.file(p._zipFilename, base64, { base64: true })
      } else {
        missingCount++
      }
    })
    if (legacyCount > 0) {
      // Bez oryginału bywa stare zdjęcie (400×300, sprzed przechowywania oryginałów) albo zmniejszona
      // kopia z cache — nie przesądzamy, która (audyt P3, Z7).
      folder.file(
        'UWAGA-zdjecia-skompresowane.txt',
        `Uwaga: ${legacyCount} zdjęć w tym raporcie nie ma oryginału na urządzeniu, z którego wysłano paczkę — ` +
        `dołączono je wyłącznie w wersji zmniejszonej (jak w PDF-ie).\r\n`
      )
    }
    if (missingCount > 0) {
      folder.file(
        'UWAGA-brakujace-zdjecia.txt',
        `Uwaga: ${missingCount} zdjęć raportu nie było dostępnych na urządzeniu, z którego wysłano paczkę — ` +
        `brakuje ich w tym folderze i w PDF-ie (numeracja plików zostawia luki w ich miejscu).\r\n`
      )
    }
  }

  if (videos.length > 0) {
    const folder = zip.folder('wideo')
    const ids = videos.map((v) => v.videoId).filter(Boolean)
    const blobMap = await getVideos(ids)
    let missing = 0
    for (const v of videos) {
      if (v.videoId && blobMap.has(v.videoId)) {
        folder.file(v._zipFilename, blobMap.get(v.videoId))
      } else {
        missing++
      }
    }
    if (missing > 0) {
      const note = `Część plików wideo (${missing}) nie była dostępna w pamięci aplikacji — sprawdź czy raport był edytowany na innym urządzeniu. Lista nazw plików znajduje się w PDF, sekcja „Dokumentacja wideo".\r\n`
      folder.file('UWAGA-brakujace-pliki.txt', note)
    }
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' })
  return { blob, filename: `${baseName}.zip` }
}
