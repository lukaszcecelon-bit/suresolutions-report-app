import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { useToast, useConfirm } from './Toast.jsx'
import { releaseCanvas, releaseImage } from '../../utils/imageScale.js'
import { useModalFocus } from '../../utils/useModalFocus.js'
import { isMarker, markerNumbers } from '../../utils/photoMarkers.js'

// `label` — nazwa dla czytnika ekranu (E10 / audyt-D9, v1.39: było „red”).
const COLORS = [
  { key: 'red',    value: '#EF4444', label: 'czerwony' },
  { key: 'yellow', value: '#F59E0B', label: 'żółty' },
  { key: 'green',  value: '#10B981', label: 'zielony' },
  { key: 'blue',   value: '#3D70B2', label: 'niebieski' },
  { key: 'black',  value: '#111827', label: 'czarny' },
  { key: 'white',  value: '#FFFFFF', label: 'biały' },
]

// Preset thickness in *screen CSS pixels at fit-zoom*. On draw we convert to
// absolute image-space px (÷ fitScale) and store that on the shape, so an
// annotation keeps a fixed real thickness on the photo regardless of zoom.
const WIDTHS = [
  { key: 'thin',   px: 6,  label: 'Cienka' },
  { key: 'medium', px: 12, label: 'Średnia' },
  { key: 'thick',  px: 22, label: 'Gruba' },
]

// P7 (audyt v1.29, v1.37): kontrastowa obwódka strzałek, figur i linii — kolor
// kształtu potrafi zlać się z tłem maszyny (czerwona strzałka na czerwonej
// osłonie). Grubość w px ekranu przy dopasowaniu, jak WIDTHS; zapisywana
// w kształcie jako `o` (px obrazu). Kształty sprzed v1.37 nie mają `o` →
// rysują się bez obwódki, tak jak zostały zapisane. Tekst ma własny obrys.
const OUTLINES = [
  { key: 'none',  px: 0, label: 'Brak' },
  { key: 'thin',  px: 2, label: 'Cienka' },
  { key: 'thick', px: 4, label: 'Gruba' },
]
const HALO_LIGHT = '#FFFFFF'
const HALO_DARK = '#111827'
// Obwódka w kolorze, który mocniej odcina się od koloru kształtu (współczynnik
// kontrastu WCAG): niebieski i czarny → biała, czerwony, żółty, zielony i biały → ciemna.
function luminance(hex) {
  const n = parseInt(String(hex || '').replace('#', ''), 16)
  if (!Number.isFinite(n)) return 0
  const ch = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255)
}
const L_LIGHT = luminance(HALO_LIGHT), L_DARK = luminance(HALO_DARK)
function haloColor(color) {
  const L = luminance(color)
  return (L_LIGHT + 0.05) / (L + 0.05) >= (L + 0.05) / (L_DARK + 0.05) ? HALO_LIGHT : HALO_DARK
}

const TOOLS = [
  { key: 'arrow',    label: 'Strzałka',  icon: '➤' },
  { key: 'circle',   label: 'Kółko',     icon: '○' },
  { key: 'rect',     label: 'Ramka',     icon: '▭' },
  { key: 'freehand', label: 'Rysuj',     icon: '✎' },
  { key: 'text',     label: 'Tekst',     icon: 'A' },
  { key: 'marker',   label: 'Numer',     icon: '①' },
  { key: 'pan',      label: 'Przesuń',   icon: '🖐' },
]
// P2 (v1.42): promień znacznika z numerem — z grubości (px obrazu), więc
// „Cienka/Średnia/Gruba” zmienia też wielkość znacznika.
const markerRadius = (s) => (s.w || 12) * 1.8

const newShapeId = () => Math.random().toString(36).slice(2, 11)
const SELECTION_BLUE = '#3D70B2'
const MAX_ZOOM_MULT = 8      // max zoom = 8× fit
const HISTORY_LIMIT = 60
// A6 (audyt v1.29, Z26/H2): ruch palca o tyle px ekranu zamienia dotknięcie
// cudzego kształtu w rysowanie nowego (krótkie dotknięcie = zaznaczenie).
const DRAG_START_PX = 6
// A9 (Z25): najmniejszy font napisu w px ekranu przy dopasowaniu — liczony
// tylko przy zmianie rozmiaru uchwytem i zapisywany w kształcie, nie przy rysowaniu.
const MIN_TEXT_SCREEN_PX = 16
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
// A11 (Z36): grot najwyżej połowa długości strzałki — krótka strzałka nie ma
// grotu dłuższego niż trzon.
const arrowHeadLen = (w, len) => Math.min(w * 3.5, len * 0.5)
// iOS Safari: canvas większy niż 16 777 216 px (4096²) nie rysuje się, a toBlob
// zwraca null — zdjęcie 48 MP z iPhone'a Pro tego nie mieści. Bazę zmniejszamy
// przy wczytaniu (z zapasem), więc kadr/obrót/zapis zawsze mieszczą się w limicie.
const MAX_CANVAS_PX = 16_000_000
// A17: baza to <img> (zdjęcie bez zmian) albo płótno (po pomniejszeniu, kadrze
// lub obrocie). Zwolnienie działa dla obu.
const dropBase = (b) => { releaseImage(b); releaseCanvas(b) }

// Przeskalowanie kształtów (współrzędne obrazu + grubość) o sx/sy.
function scaleShape(s, sx, sy) {
  const k = Math.sqrt(sx * sy)
  const out = { ...s }
  if (typeof s.w === 'number') out.w = s.w * k
  if (typeof s.o === 'number') out.o = s.o * k
  if (s.points) out.points = s.points.map((p) => ({ x: p.x * sx, y: p.y * sy }))
  if (typeof s.x1 === 'number') { out.x1 = s.x1 * sx; out.y1 = s.y1 * sy }
  if (typeof s.x2 === 'number') { out.x2 = s.x2 * sx; out.y2 = s.y2 * sy }
  return out
}

// ---------- Undo/redo history reducer ----------
// State: { shapes, past[], future[] }. Snapshots are plain shape arrays — a
// report rarely has more than a handful, so full-array snapshots are cheap and
// far more robust than diffing. Structural edits (crop/rotate) use RESET, which
// clears history so undo never crosses a base-image transform (would misalign).
const initHist = { shapes: [], past: [], future: [] }
function histReducer(state, a) {
  switch (a.type) {
    case 'LIVE': // in-progress drag/draw — update shapes WITHOUT touching history
      return { ...state, shapes: a.shapes }
    case 'COMMIT': // record current shapes into past, apply new array
      return { shapes: a.shapes, past: [...state.past, state.shapes].slice(-HISTORY_LIMIT), future: [] }
    case 'COMMIT_FROM': // shapes already mutated live; record the pre-op array
      return { shapes: state.shapes, past: [...state.past, a.origin].slice(-HISTORY_LIMIT), future: [] }
    case 'UNDO':
      if (!state.past.length) return state
      return {
        shapes: state.past[state.past.length - 1],
        past: state.past.slice(0, -1),
        future: [state.shapes, ...state.future],
      }
    case 'REDO':
      if (!state.future.length) return state
      return {
        shapes: state.future[0],
        past: [...state.past, state.shapes],
        future: state.future.slice(1),
      }
    case 'RESET':
      return { shapes: a.shapes, past: [], future: [] }
    default:
      return state
  }
}

// `source` — dataURL or object URL for the full-resolution image.
// `mimeType` — original mime (e.g. "image/png"); PNG is re-saved losslessly,
//   everything else as high-quality JPEG (0.92). Avoids generational JPEG loss.
// `initialShapes` — vector annotations to restore (non-destructive re-editing);
//   they live in the coordinate space given by `shapesSize` ({w,h}) — or, when
//   it's missing (items saved before v1.31), in the space of `source` itself.
//   B1 (audyt v1.29, Z4): paczka „Przenieś" pomniejsza czystą bazę, więc baza
//   na drugim urządzeniu bywa mniejsza niż układ kształtów — skalujemy przy wczytaniu.
// `onSave` receives { blob, shapes, baseBlob, size }:
//   • blob      — flattened image (base + shapes baked in) for ZIP/PDF export
//   • shapes    — the editable vector overlay to persist for the next edit
//   • baseBlob  — the clean base ONLY if crop/rotate changed it (else undefined)
//   • size      — {w,h} of the coordinate space of `shapes` (= the base's size)
//
// EDITING MODEL:
//   • Coordinates are stored in IMAGE space; a view transform (scale/tx/ty)
//     maps image → screen so the user can pinch/scroll to zoom & pan and place
//     annotations precisely on high-res phone photos.
//   • Tap a shape to select → drag to move, drag a handle to resize, restyle
//     via color/width, "Usuń" to delete. Every action is undoable (↶/↷).
//   • ✂ Kadruj / ⟳ Obróć transform the base image itself (and existing shapes).
export default function PhotoAnnotator({ source, onSave, onCancel, mimeType = '', initialShapes = [], shapesSize = null }) {
  const toast = useToast()
  const confirm = useConfirm()

  const wrapRef = useRef(null)      // positioned container (canvas + overlays)
  const canvasRef = useRef(null)
  const baseRef = useRef(null)      // current base: ImageBitmap or offscreen canvas
  const measureRef = useRef(null)   // 1×1 ctx for text metrics (transform-free)
  const baseDirtyRef = useRef(false) // true once crop/rotate changed the base image

  // Layout refs (not state — updated by ResizeObserver, read during draw).
  const cssRef = useRef({ w: 0, h: 0 })
  const dprRef = useRef(1)

  const [baseSize, setBaseSize] = useState({ w: 0, h: 0 })
  const [ready, setReady] = useState(false)
  // A12 (audyt v1.29, Z20): obraz się nie wczytał (uszkodzony plik, HEIC na
  // Androidzie, brak pamięci). Przedtem pusty czarny ekran bez komunikatu.
  const [loadError, setLoadError] = useState(false)
  const [resizeTick, setResizeTick] = useState(0)

  const [tool, setTool] = useState('arrow')
  const [color, setColor] = useState(COLORS[0].value)
  const [width, setWidth] = useState(WIDTHS[1].px)
  const [outline, setOutline] = useState(OUTLINES[1].px)

  // Lazy init restores any previously-saved shapes (shallow-copied so the
  // reducer never mutates the caller's array). Runs once per mount; the editor
  // remounts on each open, so re-editing always seeds from the persisted shapes.
  const [hist, dispatch] = useReducer(histReducer, initialShapes, (init) => ({
    shapes: (init || []).map((s) => ({ ...s })),
    past: [],
    future: [],
  }))
  const shapes = hist.shapes

  const [drawing, setDrawing] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  // A2 (Z15/H1): zapis trwa 1–3 s (kodowanie 12 Mpx + zapisy IndexedDB). Przez
  // ten czas edytor jest zablokowany i pokazuje wskaźnik — powtórne „Zapisz"
  // zapisywało obraz spłaszczony jako czystą bazę, a „Anuluj" nie przerywał zapisu.
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const mountedRef = useRef(true)
  // A17 (audyt v1.29, Z21): zamknięcie edytora zwalnia bazę (do 16 MP ≈ 64 MB)
  // od razu — Safari oddaje pamięć płócien dopiero przy GC, więc kilka edycji
  // z rzędu kumulowało bufory. Trwający zapis zwalnia bazę sam, po skończeniu.
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (!savingRef.current) dropBase(baseRef.current)
      releaseCanvas(measureRef.current?.canvas)
      measureRef.current = null
    }
  }, [])
  const [view, setView] = useState({ scale: 1, tx: 0, ty: 0 })
  const [mode, setMode] = useState('draw') // 'draw' | 'crop'
  const [cropRect, setCropRect] = useState(null) // image coords {x,y,w,h}
  const [textEditor, setTextEditor] = useState(null) // {id|null, ix, iy, value}

  const selectedShape = selectedId ? shapes.find((s) => s.id === selectedId) : null

  // Transient interaction refs (avoid re-render churn during a gesture/drag).
  const pointersRef = useRef(new Map())   // pointerId → {x,y} (CSS px in canvas)
  const gestureRef = useRef(null)         // active 2-finger pinch/pan
  const dragRef = useRef(null)            // active 1-finger draw/move/resize
  const suppressDrawRef = useRef(false)   // after a gesture, ignore stray draws

  // ---------- Fit / coordinate helpers ----------

  const fitScale = useCallback(() => {
    const { w: cw, h: ch } = cssRef.current
    const { w, h } = baseSize
    if (!w || !h || !cw || !ch) return 1
    return Math.min(cw / w, ch / h)
  }, [baseSize])

  // Fit for explicit dimensions — used after crop/rotate, where `baseSize` state
  // hasn't re-rendered yet so the memoized computeFit() would use stale dims.
  const computeFitFor = useCallback((w, h) => {
    const { w: cw, h: ch } = cssRef.current
    if (!w || !h || !cw || !ch) return { scale: 1, tx: 0, ty: 0 }
    const s = Math.min(cw / w, ch / h)
    return { scale: s, tx: (cw - w * s) / 2, ty: (ch - h * s) / 2 }
  }, [])

  const computeFit = useCallback(() => computeFitFor(baseSize.w, baseSize.h), [baseSize, computeFitFor])

  // Keep the image covering the viewport (or centered when smaller than it).
  const clampView = useCallback((v) => {
    const { w: cw, h: ch } = cssRef.current
    const iw = baseSize.w * v.scale
    const ih = baseSize.h * v.scale
    let { tx, ty } = v
    tx = iw <= cw ? (cw - iw) / 2 : clamp(tx, cw - iw, 0)
    ty = ih <= ch ? (ch - ih) / 2 : clamp(ty, ch - ih, 0)
    return { scale: v.scale, tx, ty }
  }, [baseSize])

  // CSS-in-canvas point → image coords, using a specific view.
  const toImage = (cx, cy, v = view) => ({ x: (cx - v.tx) / v.scale, y: (cy - v.ty) / v.scale })
  const toScreen = (ix, iy, v = view) => ({ x: ix * v.scale + v.tx, y: iy * v.scale + v.ty })
  // Keep drawn/placed annotations inside the image — tapping the dark letterbox
  // around the photo would otherwise create shapes with off-image coords that
  // silently vanish from the exported (image-only) result.
  const clampToImage = (p) => ({ x: clamp(p.x, 0, baseSize.w), y: clamp(p.y, 0, baseSize.h) })

  const canvasPoint = (e) => {
    const r = canvasRef.current.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  // ---------- Base image load ----------
  useEffect(() => {
    const img = new Image()
    img.onload = () => {
      const nw = img.naturalWidth || 400, nh = img.naturalHeight || 300
      baseRef.current = img
      let size = { w: nw, h: nh }
      if (nw * nh > MAX_CANVAS_PX) {
        // Za duże dla canvasu iOS → pracujemy na pomniejszonej bazie. Zapis odda
        // ją jako nową czystą bazę (baseDirty), a kształty przechodzą w jej układ —
        // inaczej przy ponownej edycji nie pasowałyby do zdjęcia. Kadr i obrót
        // pracują już na pomniejszonej bazie.
        const k = Math.sqrt(MAX_CANVAS_PX / (nw * nh))
        const w = Math.max(1, Math.floor(nw * k)), h = Math.max(1, Math.floor(nh * k))
        const c = document.createElement('canvas')
        c.width = w; c.height = h
        const ctx = c.getContext('2d')
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h)
          baseRef.current = c
          baseDirtyRef.current = true
          size = { w, h }
          // A17: zdekodowane 48 MP to ~190 MB — po pomniejszeniu niepotrzebne.
          releaseImage(img)
        } else {
          releaseCanvas(c)
        }
      }
      // B1 (Z4): układ zapisanych kształtów → układ bazy, na której pracujemy.
      // Bez `shapesSize` (pozycje sprzed v1.31) kształty są w układzie pliku bazy.
      const ref = shapesSize && shapesSize.w > 0 && shapesSize.h > 0 ? shapesSize : { w: nw, h: nh }
      if (ref.w !== size.w || ref.h !== size.h) {
        const sx = size.w / ref.w, sy = size.h / ref.h
        dispatch({ type: 'RESET', shapes: (initialShapes || []).map((s) => scaleShape(s, sx, sy)) })
      }
      setBaseSize(size)
      setReady(true)
    }
    img.onerror = () => setLoadError(true)
    img.src = source
    // Zamknięcie przed wczytaniem: spóźnione onload nie ustawia już bazy
    // (której nikt by nie zwolnił). Wczytaną bazę zwalnia efekt odmontowania.
    return () => { if (baseRef.current !== img) releaseImage(img) }
    // initialShapes czytane tylko przy wczytaniu bazy (edytor montowany na nowo przy każdym otwarciu).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source])

  // ---------- Canvas sizing (DPR-aware) via ResizeObserver ----------
  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return
    const sync = () => {
      const rect = wrap.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      dprRef.current = dpr
      cssRef.current = { w: rect.width, h: rect.height }
      canvas.width = Math.max(1, Math.round(rect.width * dpr))
      canvas.height = Math.max(1, Math.round(rect.height * dpr))
      setResizeTick((t) => t + 1)
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(wrap)
    // A17: płótno widoku (ekran × DPR, na iPhonie ~3 Mpx) też zwalniamy przy zamknięciu.
    return () => { ro.disconnect(); releaseCanvas(canvas) }
  }, [])

  // First good layout after the image is ready → fit to screen.
  const didFitRef = useRef(false)
  // Skala dopasowania z ostatniego dopasowania/zmiany rozmiaru. A8 (Z24): musi
  // być ustawiona już przy pierwszym dopasowaniu — inaczej pierwsza zmiana
  // rozmiaru (np. pasek „Zaznaczone" po wybraniu kształtu) uznawała widok za
  // dopasowany i kasowała powiększenie.
  const prevFitRef = useRef(null)
  useEffect(() => {
    if (!ready || !cssRef.current.w) return
    if (didFitRef.current) return
    didFitRef.current = true
    const f = computeFit()
    prevFitRef.current = f.scale
    setView(f)
  }, [ready, resizeTick, computeFit])

  // On viewport resize (e.g. phone rotate): re-fit if we were fitted, else
  // keep the zoom — clamped to the new [fit, 8× fit] range — and clamp pan.
  useEffect(() => {
    if (!ready || !didFitRef.current) return
    const f = computeFit()
    const wasFitted = prevFitRef.current == null ||
      Math.abs(view.scale - prevFitRef.current) < 0.005
    prevFitRef.current = f.scale
    setView((v) => (wasFitted ? f : clampView({ ...v, scale: clamp(v.scale, f.scale, f.scale * MAX_ZOOM_MULT) })))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resizeTick])

  // ---------- Text metrics (image space) ----------
  function measureCtx() {
    if (!measureRef.current) {
      const c = document.createElement('canvas')
      measureRef.current = c.getContext('2d')
    }
    return measureRef.current
  }
  // A9 (Z25): font zależy tylko od kształtu (px obrazu), nie od ekranu. Dawne
  // minimum 16/fitScale liczone przy każdym rysowaniu (także w eksporcie)
  // powiększało napis na telefonie nawet kilkukrotnie względem komputera.
  function textFontPx(s) {
    return (s.w || 12) * 3
  }
  function textFontStr(px) {
    return `bold ${px}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif`
  }
  function measureTextShape(s) {
    const fp = textFontPx(s)
    const ctx = measureCtx()
    ctx.font = textFontStr(fp)
    const lines = String(s.text || '').split('\n')
    let w = 0
    for (const ln of lines) w = Math.max(w, ctx.measureText(ln).width)
    return { w, h: fp * 1.25 * lines.length, lineH: fp * 1.25, fontPx: fp }
  }

  // ---------- Shape drawing (pure image space) ----------
  // `nums` — numery znaczników dla CAŁEJ rysowanej listy (markerNumbers).
  function drawShape(ctx, s, nums) {
    if (s.type === 'text') { drawText(ctx, s); return }
    if (isMarker(s)) { drawMarker(ctx, s, nums?.get(s.id) || 0); return }
    // P7: najpierw obwódka — ten sam kształt, szerszy o 2 × o, w kolorze
    // kontrastowym — potem kształt w swoim kolorze na wierzchu.
    if (s.o > 0) strokeFigure(ctx, s, haloColor(s.color), s.o)
    strokeFigure(ctx, s, s.color, 0)
  }

  // Strzałka, prostokąt, elipsa albo linia odręczna w kolorze `color`.
  // `ext` > 0 = przebieg obwódki: linia szersza o 2 × ext, grot obrysowany.
  function strokeFigure(ctx, s, color, ext) {
    ctx.save()
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineWidth = s.w + 2 * ext
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    if (s.type === 'arrow') {
      drawArrow(ctx, s.x1, s.y1, s.x2, s.y2, s.w, ext)
    } else if (s.type === 'rect') {
      ctx.strokeRect(Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1))
    } else if (s.type === 'circle') {
      const cx = (s.x1 + s.x2) / 2, cy = (s.y1 + s.y2) / 2
      const rx = Math.abs(s.x2 - s.x1) / 2, ry = Math.abs(s.y2 - s.y1) / 2
      ctx.beginPath()
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
      ctx.stroke()
    } else if (s.type === 'freehand') {
      const pts = s.points || []
      if (pts.length < 2) { ctx.restore(); return }
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].y)
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
      ctx.stroke()
    }
    ctx.restore()
  }

  // Napis: własny obrys (biały, ciemny przy białym tekście) — bez zmian od v1.29.
  function drawText(ctx, s) {
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const { fontPx, lineH } = measureTextShape(s)
    ctx.font = textFontStr(fontPx)
    ctx.textBaseline = 'top'
    ctx.lineWidth = Math.max(fontPx * 0.14, 2)
    ctx.strokeStyle = s.color === '#FFFFFF' ? '#111827' : '#FFFFFF'
    const lines = String(s.text || '').split('\n')
    lines.forEach((ln, i) => {
      ctx.strokeText(ln, s.x1, s.y1 + i * lineH)
      ctx.fillStyle = s.color
      ctx.fillText(ln, s.x1, s.y1 + i * lineH)
    })
    ctx.restore()
  }

  // P2: koło w kolorze kształtu z numerem w kolorze kontrastowym (jak obwódka P7);
  // obwódka `o` = pierścień w tym samym kontrastowym kolorze.
  function drawMarker(ctx, s, n) {
    const r = markerRadius(s)
    const halo = haloColor(s.color)
    ctx.save()
    if (s.o > 0) {
      ctx.beginPath(); ctx.arc(s.x1, s.y1, r + s.o, 0, Math.PI * 2)
      ctx.fillStyle = halo; ctx.fill()
    }
    ctx.beginPath(); ctx.arc(s.x1, s.y1, r, 0, Math.PI * 2)
    ctx.fillStyle = s.color; ctx.fill()
    const label = String(n || '?')
    ctx.font = textFontStr(r * (label.length > 1 ? 0.95 : 1.2))
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = halo
    ctx.fillText(label, s.x1, s.y1 + r * 0.06)
    ctx.restore()
  }

  function drawArrow(ctx, x1, y1, x2, y2, w, ext = 0) {
    const dx = x2 - x1, dy = y2 - y1
    const len = Math.hypot(dx, dy)
    if (len < 1) return
    const headLen = arrowHeadLen(w, len)
    const ux = dx / len, uy = dy / len
    const wing = headLen * 0.6
    // Trzon kończy się we wcięciu grotu (A11) — wcześniej kończył się za nim,
    // a przy krótkiej strzałce „cofał się" za jej początek.
    const shaft = Math.max(0, len - wing)
    if (shaft > 0) {
      ctx.save()
      // Trzon nie grubszy niż grot — przy krótkiej strzałce gruby trzon zakrywałby grot.
      ctx.lineWidth = Math.min(w, headLen * 0.6) + 2 * ext
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x1 + ux * shaft, y1 + uy * shaft)
      ctx.stroke()
      ctx.restore()
    }
    const ang = Math.atan2(dy, dx)
    ctx.beginPath()
    ctx.moveTo(x2, y2)
    ctx.lineTo(x2 - headLen * Math.cos(ang - Math.PI / 7), y2 - headLen * Math.sin(ang - Math.PI / 7))
    ctx.lineTo(x2 - wing * Math.cos(ang), y2 - wing * Math.sin(ang))
    ctx.lineTo(x2 - headLen * Math.cos(ang + Math.PI / 7), y2 - headLen * Math.sin(ang + Math.PI / 7))
    ctx.closePath()
    ctx.fill()
    // Obwódka grotu: obrys o grubości 2 × ext — połowa wystaje na zewnątrz.
    if (ext > 0) { ctx.lineWidth = 2 * ext; ctx.stroke() }
  }

  // ---------- Bounding boxes / handles ----------
  function getBbox(s) {
    if (s.type === 'arrow' || s.type === 'rect' || s.type === 'circle') {
      return { minX: Math.min(s.x1, s.x2), maxX: Math.max(s.x1, s.x2), minY: Math.min(s.y1, s.y2), maxY: Math.max(s.y1, s.y2) }
    }
    if (s.type === 'freehand') {
      const pts = s.points || []
      if (!pts.length) return null
      let minX = pts[0].x, maxX = pts[0].x, minY = pts[0].y, maxY = pts[0].y
      for (const p of pts) {
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x
        if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y
      }
      return { minX, minY, maxX, maxY }
    }
    if (s.type === 'text') {
      const { w, h } = measureTextShape(s)
      return { minX: s.x1, minY: s.y1, maxX: s.x1 + w, maxY: s.y1 + h }
    }
    if (isMarker(s)) {
      const r = markerRadius(s) + (s.o > 0 ? s.o : 0)
      return { minX: s.x1 - r, minY: s.y1 - r, maxX: s.x1 + r, maxY: s.y1 + r }
    }
    return null
  }

  function getHandles(s) {
    if (s.type === 'arrow') return [{ x: s.x1, y: s.y1, role: 'p1' }, { x: s.x2, y: s.y2, role: 'p2' }]
    if (s.type === 'rect' || s.type === 'circle') {
      return [
        { x: s.x1, y: s.y1, role: 'tl' }, { x: s.x2, y: s.y1, role: 'tr' },
        { x: s.x2, y: s.y2, role: 'br' }, { x: s.x1, y: s.y2, role: 'bl' },
      ]
    }
    if (s.type === 'text') {
      const { w, h } = measureTextShape(s)
      return [{ x: s.x1 + w, y: s.y1 + h, role: 'fontsize' }]
    }
    return [] // freehand: no resize handles
  }

  // ---------- Hit testing (tolerance in image px = screen px ÷ scale) ----------
  function distToSegment(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y
    const len2 = dx * dx + dy * dy
    if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y)
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2
    t = clamp(t, 0, 1)
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
  }
  // A6 (Z26/H2): trafienie tylko w sam obrys — wnętrze prostokąta i elipsy
  // zostaje wolne do rysowania i wstawiania tekstu. Grot liczy się z długością
  // po A11 i połową grubości kreski, nie stałym promieniem 3,5 × grubość.
  function hitShape(s, p, tol) {
    const half = (s.w || 0) / 2
    if (s.type === 'arrow') {
      const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1)
      if (distToSegment(p, { x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }) <= tol + half) return true
      return Math.hypot(p.x - s.x2, p.y - s.y2) <= Math.max(tol, arrowHeadLen(s.w || 0, len) * 0.6)
    }
    if (s.type === 'rect') {
      const x1 = Math.min(s.x1, s.x2), x2 = Math.max(s.x1, s.x2)
      const y1 = Math.min(s.y1, s.y2), y2 = Math.max(s.y1, s.y2)
      const t = tol + half
      const c = [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }]
      for (let i = 0; i < 4; i++) if (distToSegment(p, c[i], c[(i + 1) % 4]) <= t) return true
      return false
    }
    if (s.type === 'circle') {
      const cx = (s.x1 + s.x2) / 2, cy = (s.y1 + s.y2) / 2
      const rx = Math.abs(s.x2 - s.x1) / 2, ry = Math.abs(s.y2 - s.y1) / 2
      if (rx <= 0 && ry <= 0) return Math.hypot(p.x - cx, p.y - cy) <= tol + half
      // Najbliższy punkt obwodu w przybliżeniu: ten sam kąt w układzie
      // znormalizowanym (dokładne dla okręgu, wystarczające dla elipsy).
      const ang = Math.atan2((p.y - cy) / (ry || 1), (p.x - cx) / (rx || 1))
      const ex = cx + rx * Math.cos(ang), ey = cy + ry * Math.sin(ang)
      return Math.hypot(p.x - ex, p.y - ey) <= tol + half
    }
    if (s.type === 'freehand') {
      const pts = s.points || []
      for (let i = 1; i < pts.length; i++) if (distToSegment(p, pts[i - 1], pts[i]) <= tol + half) return true
      return false
    }
    if (s.type === 'text') {
      const { w, h } = measureTextShape(s)
      return p.x >= s.x1 - tol && p.x <= s.x1 + w + tol && p.y >= s.y1 - tol && p.y <= s.y1 + h + tol
    }
    if (isMarker(s)) return Math.hypot(p.x - s.x1, p.y - s.y1) <= markerRadius(s) + tol
    return false
  }
  function hitHandle(s, p, tol) {
    for (const h of getHandles(s)) if (Math.hypot(p.x - h.x, p.y - h.y) <= tol) return h
    return null
  }

  // ---------- Mutations ----------
  function moveShape(s, dx, dy) {
    if (s.type === 'freehand') return { ...s, points: s.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })) }
    if (s.type === 'text' || isMarker(s)) return { ...s, x1: s.x1 + dx, y1: s.y1 + dy }
    return { ...s, x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy }
  }
  // A7 (Z23/E1): kształt nie może wyjść poza zdjęcie — w edytorze był widoczny
  // na ciemnym marginesie, a w eksporcie (tylko obszar zdjęcia) ucięty.
  // Przesunięcie (dx, dy) przycięte tak, żeby obrys `b` został w obrazie;
  // obrys większy niż obraz zostaje przynajmniej na nim wyśrodkowany w zakresie.
  function clampDelta(b, dx, dy, size = baseSize) {
    const W = size.w, H = size.h
    const cdx = (b.maxX - b.minX) <= W ? clamp(dx, -b.minX, W - b.maxX) : clamp(dx, W - b.maxX, -b.minX)
    const cdy = (b.maxY - b.minY) <= H ? clamp(dy, -b.minY, H - b.maxY) : clamp(dy, H - b.maxY, -b.minY)
    return { dx: cdx, dy: cdy }
  }
  // Dociąga cały kształt do wnętrza zdjęcia (np. napis wstawiony przy krawędzi).
  // `size` — wymiary zdjęcia, gdy stan jeszcze ich nie ma (po kadrze/obrocie).
  function fitInside(s, size = baseSize) {
    const b = getBbox(s)
    if (!b || !size.w) return s
    const { dx, dy } = clampDelta(b, 0, 0, size)
    return dx || dy ? moveShape(s, dx, dy) : s
  }
  // Napis: font nie większy, niż mieści zdjęcie (szerokość i wysokość).
  function capTextToImage(s) {
    const m = measureTextShape(s)
    if (!m.w || !m.h || !baseSize.w) return s
    const k = Math.min(1, baseSize.w / m.w, baseSize.h / m.h)
    return k < 1 ? { ...s, w: (s.w || 12) * k } : s
  }
  function resizeShape(s, role, raw) {
    const p = clampToImage(raw)
    if (s.type === 'arrow') {
      if (role === 'p1') return { ...s, x1: p.x, y1: p.y }
      if (role === 'p2') return { ...s, x2: p.x, y2: p.y }
    }
    if (s.type === 'rect' || s.type === 'circle') {
      if (role === 'tl') return { ...s, x1: p.x, y1: p.y }
      if (role === 'tr') return { ...s, x2: p.x, y1: p.y }
      if (role === 'br') return { ...s, x2: p.x, y2: p.y }
      if (role === 'bl') return { ...s, x1: p.x, y2: p.y }
    }
    if (s.type === 'text' && role === 'fontsize') {
      // Uchwyt leży w (x1+w, y1+h); odległość ≈ nowa wysokość CAŁEGO napisu.
      // A9 (Z25): dzielimy przez liczbę wierszy — wcześniej dwuwierszowy napis
      // przy lekkim ruchu uchwytu rósł dwukrotnie. Minimum w px ekranu
      // przeliczone na px obrazu i zapisane w kształcie.
      const lines = Math.max(1, String(s.text || '').split('\n').length)
      const minFp = MIN_TEXT_SCREEN_PX / (fitScale() || 1)
      const fp = Math.max(minFp, (p.y - s.y1) / (1.25 * lines))
      return fitInside(capTextToImage({ ...s, w: clamp(fp / 3, 1, 4000) }))
    }
    return s
  }

  // ---------- Rendering ----------
  const draw = useCallback(() => {
    const canvas = canvasRef.current
    const base = baseRef.current
    if (!canvas || !base) return
    const ctx = canvas.getContext('2d')
    const dpr = dprRef.current
    const { w: cw, h: ch } = cssRef.current

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    // Dark backdrop around the image
    ctx.fillStyle = '#1f2937'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // Image-space transform (folds in DPR + view)
    ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.tx, dpr * view.ty)
    // A7 (Z23): adnotacje przycięte do zdjęcia, tak jak w eksporcie — co widać
    // w edytorze, to trafia do pliku. Ramka zaznaczenia i uchwyty poza klipem.
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, baseSize.w, baseSize.h)
    ctx.clip()
    ctx.drawImage(base, 0, 0, baseSize.w, baseSize.h)

    const list = drawing ? [...shapes, drawing] : shapes
    const nums = markerNumbers(list)
    for (const s of list) drawShape(ctx, s, nums)
    ctx.restore()

    if (mode === 'draw' && selectedId) {
      const sel = list.find((s) => s.id === selectedId)
      if (sel) drawSelectionOverlay(ctx, sel)
    }

    // Crop overlay — drawn in CSS space (DPR only), on top of everything.
    if (mode === 'crop' && cropRect) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const tl = toScreen(cropRect.x, cropRect.y)
      const br = toScreen(cropRect.x + cropRect.w, cropRect.y + cropRect.h)
      const rx = tl.x, ry = tl.y, rw = br.x - tl.x, rh = br.y - tl.y
      ctx.fillStyle = 'rgba(0,0,0,0.55)'
      ctx.fillRect(0, 0, cw, ry)                       // top
      ctx.fillRect(0, ry + rh, cw, ch - (ry + rh))     // bottom
      ctx.fillRect(0, ry, rx, rh)                      // left
      ctx.fillRect(rx + rw, ry, cw - (rx + rw), rh)    // right
      ctx.strokeStyle = '#FFFFFF'
      ctx.lineWidth = 2
      ctx.strokeRect(rx, ry, rw, rh)
      // corner handles
      ctx.fillStyle = '#FFFFFF'
      for (const [hx, hy] of [[rx, ry], [rx + rw, ry], [rx + rw, ry + rh], [rx, ry + rh]]) {
        ctx.beginPath(); ctx.arc(hx, hy, 8, 0, Math.PI * 2); ctx.fill()
        ctx.strokeStyle = SELECTION_BLUE; ctx.lineWidth = 2; ctx.stroke()
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapes, drawing, selectedId, view, mode, cropRect, baseSize])

  function drawSelectionOverlay(ctx, s) {
    const bbox = getBbox(s)
    if (!bbox) return
    const ui = 1 / view.scale // screen-constant sizes in image space
    ctx.save()
    ctx.strokeStyle = SELECTION_BLUE
    ctx.lineWidth = 2 * ui
    ctx.setLineDash([8 * ui, 4 * ui])
    const pad = 6 * ui
    ctx.strokeRect(bbox.minX - pad, bbox.minY - pad, bbox.maxX - bbox.minX + 2 * pad, bbox.maxY - bbox.minY + 2 * pad)
    ctx.setLineDash([])
    for (const h of getHandles(s)) {
      ctx.beginPath()
      ctx.arc(h.x, h.y, 9 * ui, 0, Math.PI * 2)
      ctx.fillStyle = '#FFFFFF'; ctx.fill()
      ctx.strokeStyle = SELECTION_BLUE; ctx.lineWidth = 2 * ui; ctx.stroke()
    }
    ctx.restore()
  }

  // Layout effect (not passive) so a canvas resize repaints BEFORE the browser
  // paints — otherwise resizing the backing store clears it and a blank frame
  // flashes (e.g. when the selection row grows the toolbar).
  useLayoutEffect(() => { draw() }, [draw, resizeTick])

  // ---------- Zoom helpers ----------
  const zoomAround = useCallback((cx, cy, factor) => {
    setView((v) => {
      const minS = fitScale()
      const maxS = minS * MAX_ZOOM_MULT
      const ns = clamp(v.scale * factor, minS, maxS)
      const ip = toImage(cx, cy, v)
      return clampView({ scale: ns, tx: cx - ns * ip.x, ty: cy - ns * ip.y })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitScale, clampView])

  const zoomButton = (factor) => {
    const { w, h } = cssRef.current
    zoomAround(w / 2, h / 2, factor)
  }
  const fitView = () => setView(computeFit())

  const onWheel = (e) => {
    if (mode === 'crop') return
    e.preventDefault()
    const p = canvasPoint(e)
    zoomAround(p.x, p.y, e.deltaY < 0 ? 1.15 : 1 / 1.15)
  }

  // ---------- Pointer handling ----------
  const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  const midOf = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

  const beginGesture = () => {
    const pts = [...pointersRef.current.values()]
    if (pts.length < 2) return
    const [a, b] = pts
    gestureRef.current = {
      startDist: dist2(a, b),
      startMid: midOf(a, b),
      startView: view,
      startMidImg: toImage(midOf(a, b).x, midOf(a, b).y, view),
    }
    // Cancel any in-progress single-finger action
    abortDrag()
  }

  // Przerwanie jednopalcowej operacji (drugi palec → pinch, pointercancel).
  // A10 (Z22): przesunięcie/zmiana rozmiaru wraca do stanu sprzed operacji —
  // wcześniej zostawała zmiana bez kroku „Cofnij".
  const abortDrag = () => {
    const d = dragRef.current
    dragRef.current = null
    if (d && (d.kind === 'move' || d.kind === 'handle') && d.moved) {
      dispatch({ type: 'LIVE', shapes: d.origin })
    }
    if (drawing) setDrawing(null)
  }

  // Nowy kształt bieżącym narzędziem od punktu `from` (px obrazu, w zdjęciu).
  const startDrawing = (from, to = from) => {
    const w = width / (fitScale() || 1) // preset screen-px → absolute image-px
    const o = outline / (fitScale() || 1) // P7: obwódka, tak samo w px obrazu
    if (tool === 'freehand') setDrawing({ id: newShapeId(), type: 'freehand', points: to === from ? [from] : [from, to], color, w, o })
    else setDrawing({ id: newShapeId(), type: tool, x1: from.x, y1: from.y, x2: to.x, y2: to.y, color, w, o })
  }

  const onPointerDown = (e) => {
    e.preventDefault()
    if (savingRef.current) return
    const p = canvasPoint(e)
    pointersRef.current.set(e.pointerId, p)
    try { canvasRef.current.setPointerCapture(e.pointerId) } catch {}

    if (pointersRef.current.size >= 2) { beginGesture(); return }
    if (mode === 'crop') { cropPointerDown(p); return }

    const scale = view.scale
    const ip = toImage(p.x, p.y)
    const tol = 14 / scale

    if (tool === 'pan') { dragRef.current = { kind: 'pan', startP: p, startView: view }; return }

    // Zaznaczony kształt: uchwyty, potem przeciąganie całego kształtu.
    if (selectedShape) {
      const h = hitHandle(selectedShape, ip, 24 / scale)
      if (h) { dragRef.current = { kind: 'handle', role: h.role, origin: shapes, id: selectedShape.id, moved: false }; return }
      if (hitShape(selectedShape, ip, tol)) {
        dragRef.current = { kind: 'move', startP: ip, origin: shapes, orig: selectedShape, id: selectedShape.id, moved: false }
        return
      }
    }
    const cp = clampToImage(ip) // never the letterbox
    // A6 (Z26/H2): niezaznaczony kształt pod palcem jest tylko KANDYDATEM —
    // krótkie dotknięcie go zaznacza, a ruch palca rysuje nowy kształt.
    // Wcześniej każde dotknięcie bliżej niż 14 px (przy grocie do ~77 px) albo
    // wewnątrz prostokąta przesuwało stary kształt zamiast rysować obok/na nim.
    let candidate = null
    for (let i = shapes.length - 1; i >= 0; i--) {
      if (shapes[i].id !== selectedId && hitShape(shapes[i], ip, tol)) { candidate = shapes[i]; break }
    }
    if (selectedId) setSelectedId(null)
    if (candidate) {
      if (tool === 'text' || tool === 'marker') { setSelectedId(candidate.id); return }
      dragRef.current = { kind: 'pending', candidate, startScreen: p, startImg: cp }
      return
    }
    // Empty area — start a new shape
    if (tool === 'text') { openTextEditor(null, cp); return }
    // P2: znacznik stawiamy po puszczeniu palca bez ruchu — drugi palec (pinch)
    // albo przesunięcie anuluje wstawienie.
    if (tool === 'marker') { dragRef.current = { kind: 'place', startScreen: p, startImg: cp }; return }
    startDrawing(cp)
  }

  const onPointerMove = (e) => {
    if (!pointersRef.current.has(e.pointerId)) return
    const p = canvasPoint(e)
    pointersRef.current.set(e.pointerId, p)

    // 2-finger pinch/pan
    if (gestureRef.current && pointersRef.current.size >= 2) {
      e.preventDefault()
      const pts = [...pointersRef.current.values()]
      const [a, b] = pts
      const g = gestureRef.current
      const factor = dist2(a, b) / (g.startDist || 1)
      const minS = fitScale(), maxS = minS * MAX_ZOOM_MULT
      const ns = clamp(g.startView.scale * factor, minS, maxS)
      const mid = midOf(a, b)
      setView(clampView({ scale: ns, tx: mid.x - ns * g.startMidImg.x, ty: mid.y - ns * g.startMidImg.y }))
      return
    }

    const d = dragRef.current
    if (mode === 'crop') { if (d) { e.preventDefault(); cropPointerMove(p) } return }
    if (!d && !drawing) return
    e.preventDefault()
    const ip = toImage(p.x, p.y)

    if (d) {
      if (d.kind === 'pending') {
        // Ruch od dotknięcia kandydata → rysowanie nowego kształtu (A6).
        if (Math.hypot(p.x - d.startScreen.x, p.y - d.startScreen.y) >= DRAG_START_PX) {
          dragRef.current = null
          startDrawing(d.startImg, clampToImage(ip))
        }
      } else if (d.kind === 'place') {
        if (Math.hypot(p.x - d.startScreen.x, p.y - d.startScreen.y) >= DRAG_START_PX) dragRef.current = null
      } else if (d.kind === 'pan') {
        const dx = p.x - d.startP.x, dy = p.y - d.startP.y
        setView(clampView({ scale: d.startView.scale, tx: d.startView.tx + dx, ty: d.startView.ty + dy }))
      } else if (d.kind === 'move') {
        d.moved = true
        // A7: przesunięcie przycięte do zdjęcia (cały obrys zostaje w obrazie).
        const b = getBbox(d.orig)
        const raw = { dx: ip.x - d.startP.x, dy: ip.y - d.startP.y }
        const { dx, dy } = b ? clampDelta(b, raw.dx, raw.dy) : raw
        dispatch({ type: 'LIVE', shapes: shapes.map((s) => (s.id === d.id ? moveShape(d.orig, dx, dy) : s)) })
      } else if (d.kind === 'handle') {
        d.moved = true
        dispatch({ type: 'LIVE', shapes: shapes.map((s) => (s.id === d.id ? resizeShape(s, d.role, ip) : s)) })
      }
      return
    }

    const cp = clampToImage(ip)
    setDrawing((dr) => {
      if (!dr) return dr
      if (dr.type === 'freehand') return { ...dr, points: [...dr.points, cp] }
      return { ...dr, x2: cp.x, y2: cp.y }
    })
  }

  const endPointer = (e) => {
    pointersRef.current.delete(e.pointerId)
    try { canvasRef.current.releasePointerCapture(e.pointerId) } catch {}

    if (gestureRef.current) {
      if (pointersRef.current.size < 2) { gestureRef.current = null; suppressDrawRef.current = pointersRef.current.size > 0 }
      if (pointersRef.current.size === 0) suppressDrawRef.current = false
      return
    }

    const d = dragRef.current
    if (d) {
      dragRef.current = null
      if (d.kind === 'pending') { setSelectedId(d.candidate.id); return } // krótkie dotknięcie = zaznacz
      if (d.kind === 'place') { placeMarker(d.startImg); return }
      if ((d.kind === 'move' || d.kind === 'handle') && d.moved) {
        dispatch({ type: 'COMMIT_FROM', origin: d.origin })
      }
      return
    }

    if (mode === 'crop') return

    if (!drawing) return
    // Discard tiny accidental strokes
    if (drawing.type !== 'freehand') {
      if (Math.hypot(drawing.x2 - drawing.x1, drawing.y2 - drawing.y1) < 4 / view.scale) { setDrawing(null); return }
    } else if ((drawing.points || []).length < 2) { setDrawing(null); return }
    dispatch({ type: 'COMMIT', shapes: [...shapes, drawing] })
    setSelectedId(drawing.id)
    setDrawing(null)
  }

  // A10 (Z22): pointercancel (gest systemu, przerwanie dotyku) to nie
  // zatwierdzenie — operacja w toku wraca do stanu sprzed niej.
  const cancelPointer = (e) => {
    pointersRef.current.delete(e.pointerId)
    try { canvasRef.current.releasePointerCapture(e.pointerId) } catch {}
    if (gestureRef.current) {
      if (pointersRef.current.size < 2) { gestureRef.current = null; suppressDrawRef.current = pointersRef.current.size > 0 }
      if (pointersRef.current.size === 0) suppressDrawRef.current = false
      return
    }
    if (mode === 'crop') { dragRef.current = null; cropDragRef.current = null; return }
    abortDrag()
  }

  // ---------- Crop rect manipulation ----------
  const cropDragRef = useRef(null)
  function cropHandleAt(ip, tol) {
    if (!cropRect) return null
    const c = cropRect
    const corners = [
      { x: c.x, y: c.y, role: 'tl' }, { x: c.x + c.w, y: c.y, role: 'tr' },
      { x: c.x + c.w, y: c.y + c.h, role: 'br' }, { x: c.x, y: c.y + c.h, role: 'bl' },
    ]
    for (const h of corners) if (Math.hypot(ip.x - h.x, ip.y - h.y) <= tol) return h.role
    return null
  }
  function cropPointerDown(p) {
    const ip = toImage(p.x, p.y)
    const role = cropHandleAt(ip, 24 / view.scale)
    if (role) { cropDragRef.current = { kind: role, start: ip, rect: cropRect }; dragRef.current = { kind: 'crop' }; return }
    const c = cropRect
    if (c && ip.x >= c.x && ip.x <= c.x + c.w && ip.y >= c.y && ip.y <= c.y + c.h) {
      cropDragRef.current = { kind: 'move', start: ip, rect: c }; dragRef.current = { kind: 'crop' }
    }
  }
  function cropPointerMove(p) {
    const cd = cropDragRef.current
    if (!cd) return
    const ip = toImage(p.x, p.y)
    const dx = ip.x - cd.start.x, dy = ip.y - cd.start.y
    const r = cd.rect
    const B = baseSize
    let nx = r.x, ny = r.y, nw = r.w, nh = r.h
    const MIN = Math.max(16, Math.min(B.w, B.h) * 0.05)
    if (cd.kind === 'move') {
      nx = clamp(r.x + dx, 0, B.w - r.w); ny = clamp(r.y + dy, 0, B.h - r.h)
    } else {
      let x1 = r.x, y1 = r.y, x2 = r.x + r.w, y2 = r.y + r.h
      if (cd.kind.includes('l')) x1 = clamp(r.x + dx, 0, x2 - MIN)
      if (cd.kind.includes('r')) x2 = clamp(r.x + r.w + dx, x1 + MIN, B.w)
      if (cd.kind.includes('t')) y1 = clamp(r.y + dy, 0, y2 - MIN)
      if (cd.kind.includes('b')) y2 = clamp(r.y + r.h + dy, y1 + MIN, B.h)
      nx = x1; ny = y1; nw = x2 - x1; nh = y2 - y1
    }
    setCropRect({ x: nx, y: ny, w: nw, h: nh })
  }

  const enterCrop = () => {
    setSelectedId(null)
    const B = baseSize
    const inset = 0.06
    setCropRect({ x: B.w * inset, y: B.h * inset, w: B.w * (1 - 2 * inset), h: B.h * (1 - 2 * inset) })
    setMode('crop')
    setView(computeFit())
  }
  const cancelCrop = () => { setMode('draw'); setCropRect(null); cropDragRef.current = null }
  // Zwraca { shapes, size } po kadrze (albo null) — „Zapisz" w trybie kadru
  // korzysta z wyniku od razu, bez czekania na nowy render (A5).
  const applyCrop = (list = shapes) => {
    const c = cropRect
    if (!c) { cancelCrop(); return null }
    const cx = Math.round(c.x), cy = Math.round(c.y)
    const cw = Math.max(1, Math.round(c.w)), ch = Math.max(1, Math.round(c.h))
    const off = document.createElement('canvas')
    off.width = cw; off.height = ch
    const octx = off.getContext('2d')
    if (!octx) { releaseCanvas(off); toast.error('Nie udało się przyciąć zdjęcia (za mało pamięci).'); return null }
    octx.drawImage(baseRef.current, cx, cy, cw, ch, 0, 0, cw, ch)
    // A17: poprzednia baza nie wraca (kadr czyści historię) — zwalniamy ją od razu.
    dropBase(baseRef.current)
    baseRef.current = off
    baseDirtyRef.current = true
    // Translate shapes into the new origin; drop those fully outside the crop.
    const shift = (s) => {
      if (s.type === 'freehand') return { ...s, points: s.points.map((p) => ({ x: p.x - cx, y: p.y - cy })) }
      if (s.type === 'text' || isMarker(s)) return { ...s, x1: s.x1 - cx, y1: s.y1 - cy }
      return { ...s, x1: s.x1 - cx, y1: s.y1 - cy, x2: s.x2 - cx, y2: s.y2 - cy }
    }
    const inside = (s) => {
      const b = getBbox(s)
      return b && b.maxX > 0 && b.minX < cw && b.maxY > 0 && b.minY < ch
    }
    // A1 (audyt v1.29, Z5): najpierw przesunięcie do układu kadru, POTEM test
    // „w kadrze". Odwrotna kolejność porównywała stare współrzędne z wymiarami
    // kadru i kasowała adnotacje leżące w kadrze, gdy nie zaczynał się w (0,0).
    // Napis częściowo poza kadrem dociągamy do środka (A7) — inne kształty
    // przycina sam kadr, ale ucięty napis jest nieczytelny.
    const size = { w: cw, h: ch }
    // P2: znacznik też — przycięte kółko z numerem byłoby nieczytelne.
    const next = list.map(shift).filter(inside).map((s) => (s.type === 'text' || isMarker(s) ? fitInside(s, size) : s))
    dispatch({ type: 'RESET', shapes: next })
    setSelectedId(null)
    setBaseSize({ w: cw, h: ch })
    setMode('draw'); setCropRect(null); cropDragRef.current = null
    const fit = computeFitFor(cw, ch)
    prevFitRef.current = fit.scale
    setView(fit)
    return { shapes: next, size: { w: cw, h: ch } }
  }

  // ---------- Rotate 90° CW ----------
  const rotateCW = () => {
    const B = baseSize
    const nw = B.h, nh = B.w
    const off = document.createElement('canvas')
    off.width = nw; off.height = nh
    const octx = off.getContext('2d')
    if (!octx) { releaseCanvas(off); toast.error('Nie udało się obrócić zdjęcia (za mało pamięci).'); return }
    octx.translate(nw, 0)
    octx.rotate(Math.PI / 2)
    octx.drawImage(baseRef.current, 0, 0, B.w, B.h)
    dropBase(baseRef.current) // A17 — jak przy kadrze
    baseRef.current = off
    baseDirtyRef.current = true
    // Point (x,y) → (oldH - y, x)
    const rp = (x, y) => ({ x: B.h - y, y: x })
    const rot = (s) => {
      if (s.type === 'freehand') return { ...s, points: s.points.map((p) => rp(p.x, p.y)) }
      if (s.type === 'text' || isMarker(s)) { const q = rp(s.x1, s.y1); return { ...s, x1: q.x, y1: q.y } }
      const a = rp(s.x1, s.y1), b = rp(s.x2, s.y2)
      return { ...s, x1: a.x, y1: a.y, x2: b.x, y2: b.y }
    }
    // Napis się nie obraca (obraca się tylko jego punkt zaczepienia) — po obrocie
    // dociągamy go do zdjęcia, żeby nie wystawał poza krawędź (A7).
    const size = { w: nw, h: nh }
    dispatch({ type: 'RESET', shapes: shapes.map(rot).map((s) => (s.type === 'text' ? fitInside(s, size) : s)) })
    setSelectedId(null)
    setBaseSize({ w: nw, h: nh })
    const fit = computeFitFor(nw, nh)
    prevFitRef.current = fit.scale
    setView(fit)
  }

  // ---------- Text editor overlay ----------
  // `list` — kształty, gdy stan jeszcze ich nie ma (znacznik wstawiony przed chwilą).
  // P2: dla znacznika edytujemy opis do legendy (`label`), nie napis na zdjęciu.
  function openTextEditor(id, ip, list = shapes) {
    if (id) {
      const s = list.find((x) => x.id === id)
      if (!s) return
      if (isMarker(s)) setTextEditor({ id, ix: s.x1, iy: s.y1 + markerRadius(s), value: s.label || '', marker: true })
      else setTextEditor({ id, ix: s.x1, iy: s.y1, value: s.text || '' })
    } else {
      setTextEditor({ id: null, ix: ip.x, iy: ip.y, value: '' })
    }
  }
  // Zatwierdza wpisywany tekst i zwraca listę kształtów po zmianie (A5: „Zapisz"
  // używa jej od razu, bez czekania na render). A7 (E1): napis przy krawędzi
  // dociągamy do środka zdjęcia — wcześniej wychodził poza nie i był ucięty.
  const commitText = () => {
    const te = textEditor
    if (!te) return shapes
    setTextEditor(null)
    if (te.marker) {
      // Pusty opis zostawia znacznik (numer bez pozycji w legendzie). Legenda
      // to jedna linia na znacznik — znaki nowej linii zamieniamy na spacje.
      const label = String(te.value || '').replace(/\s+/g, ' ').trim()
      const cur = shapes.find((s) => s.id === te.id)
      if (!cur || (cur.label || '') === label) return shapes
      const next = shapes.map((s) => (s.id === te.id ? { ...s, label } : s))
      dispatch({ type: 'COMMIT', shapes: next })
      return next
    }
    const val = (te.value || '').replace(/\s+$/,'')
    let next = null
    let select = selectedId
    if (te.id) {
      if (!val.trim()) { // emptied → delete
        next = shapes.filter((s) => s.id !== te.id)
        select = null
      } else {
        next = shapes.map((s) => (s.id === te.id ? fitInside(capTextToImage({ ...s, text: val })) : s))
      }
    } else if (val.trim()) {
      const w = width / (fitScale() || 1)
      const shape = fitInside(capTextToImage({ id: newShapeId(), type: 'text', x1: te.ix, y1: te.iy, text: val, color, w }))
      next = [...shapes, shape]
      select = shape.id
    }
    if (!next) return shapes
    dispatch({ type: 'COMMIT', shapes: next })
    setSelectedId(select)
    return next
  }
  const cancelText = () => setTextEditor(null)

  // P2: nowy znacznik w punkcie `ip` (px obrazu) — numer z kolejności, potem
  // od razu pole opisu do legendy (opcjonalne).
  const placeMarker = (ip) => {
    const fs = fitScale() || 1
    const shape = fitInside({ id: newShapeId(), type: 'marker', x1: ip.x, y1: ip.y, color, w: width / fs, o: outline / fs, label: '' })
    const next = [...shapes, shape]
    dispatch({ type: 'COMMIT', shapes: next })
    setSelectedId(shape.id)
    openTextEditor(shape.id, null, next)
  }

  // ---------- Toolbar actions ----------
  const canUndo = hist.past.length > 0
  const canRedo = hist.future.length > 0
  const undo = () => { dispatch({ type: 'UNDO' }); setSelectedId(null) }
  const redo = () => { dispatch({ type: 'REDO' }); setSelectedId(null) }
  const clearAll = async () => {
    if (!shapes.length) return
    if (await confirm('Usunąć wszystkie adnotacje?', { title: 'Wyczyść', confirmLabel: 'Usuń', variant: 'danger' })) {
      dispatch({ type: 'COMMIT', shapes: [] })
      setSelectedId(null)
    }
  }
  const deleteSelected = () => {
    if (!selectedId) return
    dispatch({ type: 'COMMIT', shapes: shapes.filter((s) => s.id !== selectedId) })
    setSelectedId(null)
  }
  const restyle = (patch) => {
    if (!selectedId) return
    // Większy font napisu nie może wypchnąć go poza zdjęcie (A7).
    const apply = (s) => {
      const n = { ...s, ...patch }
      if (isMarker(n) && ('w' in patch || 'o' in patch)) return fitInside(n)
      return n.type === 'text' && 'w' in patch ? fitInside(capTextToImage(n)) : n
    }
    dispatch({ type: 'COMMIT', shapes: shapes.map((s) => (s.id === selectedId ? apply(s) : s)) })
  }
  const handleColor = (c) => { setColor(c); if (selectedId) restyle({ color: c }) }
  const handleWidth = (px) => {
    setWidth(px)
    if (selectedId) restyle({ w: px / (fitScale() || 1) })
  }
  // P7: napis ma własny obrys — obwódka zmienia tylko strzałki, figury i linie.
  const handleOutline = (px) => {
    setOutline(px)
    if (selectedShape && selectedShape.type !== 'text') restyle({ o: px / (fitScale() || 1) })
  }

  // ---------- Save ----------
  // Non-destructive: returns the flattened image for export AND the editable
  // shapes (+ a fresh clean base only if crop/rotate changed it) so the caller
  // can persist everything and re-open the editor with annotations intact.
  const save = () => {
    if (savingRef.current || !ready) return
    // A5 (Z14): górne „Zapisz" najpierw zatwierdza wpisywany tekst i rozpoczęty
    // kadr — wcześniej zapisywało obraz bez nich.
    let list = shapes
    let B = baseSize
    if (textEditor) list = commitText()
    if (mode === 'crop') {
      const r = applyCrop(list)
      if (!r) return
      list = r.shapes
      B = r.size
    }
    // A2 (Z15): baza i jej „brudność" zamrożone na starcie zapisu — kodowanie
    // jest asynchroniczne, a edytor i tak jest zablokowany do końca.
    const base = baseRef.current
    const dirty = baseDirtyRef.current
    savingRef.current = true
    setSaving(true)

    const isPng = /png/i.test(mimeType)
    const type = isPng ? 'image/png' : 'image/jpeg'
    // Serializable snapshot of the overlay (detached from reducer state).
    const shapesCopy = list.map((s) => ({
      ...s,
      ...(s.points ? { points: s.points.map((p) => ({ x: p.x, y: p.y })) } : {}),
    }))

    const unlock = () => {
      savingRef.current = false
      if (mountedRef.current) setSaving(false)
      else dropBase(base) // A17: edytor zamknięty w trakcie zapisu — baza już niepotrzebna
    }
    // Każda porażka (brak pamięci, toBlob → null) zostawia edytor otwarty
    // z adnotacjami — wcześniej „Zapisz” nic nie robił i praca przepadała.
    const fail = (e) => {
      if (e) console.warn('annotator save failed', e)
      unlock()
      toast.error('Nie udało się zapisać zdjęcia z adnotacjami (za mało pamięci). Adnotacje są nadal w edytorze — zamknij inne karty i spróbuj ponownie.')
    }

    // Clean base blob — only when crop/rotate mutated it (else caller keeps the
    // existing base / snapshots the pristine original, avoiding a re-encode).
    // Brudnej bazy nie wolno pominąć: kształty są już w jej układzie.
    // A17: płótno wyniku i płótno czystej bazy nie żyją naraz — każde zwalniamy
    // zaraz po zakodowaniu (albo porażce), więc obok bazy jest najwyżej jedno.
    const makeBase = (cb) => {
      if (!dirty) { cb(undefined); return }
      const bc = document.createElement('canvas')
      bc.width = B.w; bc.height = B.h
      const bctx = bc.getContext('2d')
      if (!bctx) { releaseCanvas(bc); fail(); return }
      bctx.drawImage(base, 0, 0, B.w, B.h)
      const done = (b) => { releaseCanvas(bc); if (b) cb(b); else fail() }
      if (bc.toBlob) bc.toBlob(done, type, isPng ? undefined : 0.95)
      else fetch(bc.toDataURL(type, 0.95)).then((r) => r.blob()).then(done, (e) => { releaseCanvas(bc); fail(e) })
    }

    let out = null
    try {
      // Flattened export image (base + shapes baked in).
      out = document.createElement('canvas')
      out.width = B.w; out.height = B.h
      const octx = out.getContext('2d')
      if (!octx) { releaseCanvas(out); fail(); return }
      octx.drawImage(base, 0, 0, B.w, B.h)
      const nums = markerNumbers(list)
      for (const s of list) drawShape(octx, s, nums)

      const emit = (flatBlob) => {
        releaseCanvas(out)
        if (!flatBlob) { fail(); return }
        makeBase((baseBlob) => {
          // Edytor zostaje zablokowany, aż rodzic skończy zapis (IndexedDB)
          // i go zamknie; gdyby go nie zamknął — odblokuj.
          Promise.resolve()
            .then(() => onSave({ blob: flatBlob, shapes: shapesCopy, baseBlob, size: { w: B.w, h: B.h } }))
            .catch((e) => console.warn('onSave failed', e))
            .finally(unlock)
        })
      }
      if (out.toBlob) out.toBlob(emit, type, isPng ? undefined : 0.92)
      else fetch(out.toDataURL(type, 0.92)).then((r) => r.blob()).then(emit, (e) => { releaseCanvas(out); fail(e) })
    } catch (e) {
      releaseCanvas(out)
      fail(e)
    }
  }

  const cancel = () => { if (!savingRef.current) onCancel() }

  // Z34 / audyt-D9 (v1.39): edytor jest oknem dialogowym — fokus w nim, strona
  // pod spodem zasłonięta przed czytnikiem. Escape cofa krok bez utraty pracy
  // (kadr → rysowanie, zaznaczenie → brak); edytora nie zamyka — „Anuluj”
  // porzuca adnotacje bez pytania, więc nie może go wywołać przypadkowy klawisz.
  const dialogRef = useRef(null)
  useModalFocus(dialogRef, {
    onEscape: () => {
      if (savingRef.current) return
      if (mode === 'crop') cancelCrop()
      else if (selectedId) setSelectedId(null)
    },
  })

  const zoomPct = baseSize.w ? Math.round((view.scale / (fitScale() || 1)) * 100) : 100
  const textScreen = textEditor ? toScreen(textEditor.ix, textEditor.iy) : null
  const nums = markerNumbers(shapes)
  const editedMarkerNo = textEditor?.marker ? nums.get(textEditor.id) : null

  // P6 (audyt v1.29, v1.39): każdy cel dotykowy ≥ 44 × 44 px (HIG, jak .btn-icon),
  // paski omijają wcięcia ekranu (safe-area: wycięcie, pasek gestów iPhone'a).
  const btn = 'min-h-[44px] rounded transition '
  const sideInsets = { paddingLeft: 'max(0.5rem, env(safe-area-inset-left))', paddingRight: 'max(0.5rem, env(safe-area-inset-right))' }
  const bottomBarStyle = { ...sideInsets, paddingBottom: 'calc(0.375rem + env(safe-area-inset-bottom))' }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Edytor zdjęcia"
      data-testid="photo-annotator"
      className="fixed inset-0 bg-black z-[60] flex flex-col select-none focus:outline-none"
    >
      {/* Top bar */}
      <div
        className="flex items-center justify-between gap-2 py-1 bg-gray-900 text-white"
        style={{ ...sideInsets, paddingTop: 'max(0.25rem, env(safe-area-inset-top))' }}
      >
        <button onClick={cancel} disabled={saving} className={btn + 'text-sm px-4 bg-white/10 hover:bg-white/20 disabled:opacity-40'}>Anuluj</button>
        <div className="text-sm font-medium truncate">
          {mode === 'crop' ? 'Kadrowanie' : selectedShape ? 'Edycja zaznaczonego' : 'Adnotacje'}
        </div>
        <button onClick={save} disabled={saving || !ready} className={btn + 'text-sm px-5 bg-emerald-600 hover:bg-emerald-700 font-medium disabled:opacity-40'}>Zapisz</button>
      </div>

      {/* A2: blokada całego edytora na czas zapisu — z widocznym wskaźnikiem. */}
      {saving && (
        <div className="absolute inset-0 z-30 bg-black/60 flex flex-col items-center justify-center gap-3 text-white" role="status" aria-live="polite">
          <div className="w-12 h-12 border-4 border-white/30 border-t-white rounded-full animate-spin" />
          <div className="text-sm font-medium">Zapisywanie zdjęcia…</div>
        </div>
      )}

      {loadError && (
        <div className="absolute inset-0 z-30 bg-black/80 flex flex-col items-center justify-center gap-4 px-6 text-center text-white" role="alert" data-testid="annotator-load-error">
          <div className="text-base font-medium">Nie udało się otworzyć zdjęcia do edycji.</div>
          <div className="text-sm text-white/80">Plik może być uszkodzony albo w formacie, którego ta przeglądarka nie wyświetla. Zdjęcie w raporcie zostaje bez zmian.</div>
          <button onClick={onCancel} className={btn + 'text-sm px-5 bg-white/15 hover:bg-white/25 font-medium'}>Zamknij</button>
        </div>
      )}

      {/* Canvas area */}
      <div ref={wrapRef} className="relative flex-1 overflow-hidden bg-gray-800" style={{ touchAction: 'none' }}>
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={cancelPointer}
          onWheel={onWheel}
          className="absolute inset-0 w-full h-full"
          style={{ touchAction: 'none', cursor: tool === 'pan' ? 'grab' : selectedShape ? 'move' : 'crosshair' }}
          role="img"
          aria-label="Zdjęcie z adnotacjami"
        />

        {/* Floating zoom controls (hidden in crop mode) */}
        {mode === 'draw' && (
          <div className="absolute top-2 right-2 flex flex-col gap-0.5 bg-gray-900/80 backdrop-blur rounded-lg p-0.5 text-white">
            <button onClick={() => zoomButton(1.3)} className="w-11 h-11 rounded hover:bg-white/15 text-lg leading-none" aria-label="Powiększ">＋</button>
            <div className="text-[10px] text-center tabular-nums text-white/70">{zoomPct}%</div>
            <button onClick={() => zoomButton(1 / 1.3)} className="w-11 h-11 rounded hover:bg-white/15 text-lg leading-none" aria-label="Pomniejsz">－</button>
            <button onClick={fitView} className="w-11 h-11 rounded hover:bg-white/15 text-sm leading-none" title="Dopasuj" aria-label="Dopasuj do ekranu">⤢</button>
          </div>
        )}

        {/* In-place text editor overlay */}
        {textEditor && textScreen && (
          <div
            className="absolute z-10"
            style={{
              left: clamp(textScreen.x, 8, (cssRef.current.w || 300) - 220),
              top: clamp(textScreen.y, 8, (cssRef.current.h || 300) - 120),
            }}
          >
            <textarea
              autoFocus
              value={textEditor.value}
              onChange={(e) => setTextEditor((t) => ({ ...t, value: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitText() }
                if (e.key === 'Escape') { e.preventDefault(); cancelText() }
              }}
              placeholder={textEditor.marker ? `Opis do legendy (nr ${editedMarkerNo})…` : 'Wpisz tekst…'}
              aria-label={textEditor.marker ? `Opis znacznika ${editedMarkerNo}` : 'Tekst adnotacji'}
              rows={2}
              className="w-52 text-sm rounded-lg border-2 border-sure-blue bg-white text-gray-900 px-2 py-1.5 shadow-xl resize-none focus:outline-none"
            />
            <div className="flex gap-1 mt-1">
              <button onMouseDown={(e) => e.preventDefault()} onClick={commitText} className={btn + 'flex-1 text-sm px-2 bg-emerald-600 text-white hover:bg-emerald-700 font-medium'}>Gotowe</button>
              <button onMouseDown={(e) => e.preventDefault()} onClick={cancelText} className={btn + 'text-sm px-3 bg-white/90 text-gray-700 hover:bg-white border border-gray-300'}>Anuluj</button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom toolbar */}
      {mode === 'crop' ? (
        <div className="bg-gray-900 text-white pt-2 flex items-center gap-2" style={bottomBarStyle} data-testid="annotator-toolbar">
          <div className="text-xs text-white/70 flex-1">Przeciągnij ramkę i narożniki, aby przyciąć.</div>
          <button onClick={cancelCrop} className={btn + 'px-3 text-sm bg-white/10 hover:bg-white/20'}>Anuluj kadr</button>
          {/* Nie `onClick={applyCrop}`: zdarzenie trafiałoby jako lista kształtów
              (v1.30–v1.33: kadr stosowany do połowy, potem drugi raz przy „Zapisz"). */}
          <button onClick={() => applyCrop()} className={btn + 'px-4 text-sm bg-sure-blue hover:bg-blue-700 font-medium'}>Zastosuj kadr</button>
        </div>
      ) : (
        // Te same rzędy co do v1.38, ale ciaśniejsze odstępy — wyższe przyciski
        // zabierają zdjęciu jak najmniej miejsca. Ikony są aria-hidden: czytnik
        // czyta podpis („Strzałka”), nie nazwę znaku.
        <div className="bg-gray-900 text-white pt-1.5 space-y-1" style={bottomBarStyle} data-testid="annotator-toolbar">
          {/* Tools */}
          <div className="flex gap-1" role="group" aria-label="Narzędzie">
            {TOOLS.map((t) => (
              <button
                key={t.key}
                onClick={() => { setTool(t.key); if (t.key !== 'text' && textEditor) commitText() }}
                className={btn + 'flex-1 min-w-0 px-0.5 py-1 text-[11px] leading-tight flex flex-col items-center justify-center gap-0.5 ' +
                  (tool === t.key ? 'bg-sure-blue text-white' : 'bg-white/10 hover:bg-white/20')}
                aria-pressed={tool === t.key}
              >
                <span className="text-base leading-none" aria-hidden="true">{t.icon}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {/* Colors — cel 44 px, kółko w środku jak dawniej */}
          <div className="flex gap-1 items-center" role="group" aria-label="Kolor">
            <div className="text-[10px] uppercase tracking-wider text-white/60 mr-1" aria-hidden="true">Kolor</div>
            {COLORS.map((c) => (
              <button
                key={c.key}
                onClick={() => handleColor(c.value)}
                className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full"
                aria-label={`Kolor ${c.label}`}
                aria-pressed={color === c.value}
              >
                <span
                  className={'w-8 h-8 rounded-full border-2 transition ' + (color === c.value ? 'border-white scale-110' : 'border-white/30')}
                  style={{ background: c.value }}
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>

          {/* Widths + undo/redo */}
          <div className="flex gap-1 items-center">
            <div className="flex gap-1 items-center flex-1 min-w-0" role="group" aria-label="Grubość">
              <div className="text-[10px] uppercase tracking-wider text-white/60 mr-1" aria-hidden="true">Grubość</div>
              {WIDTHS.map((w) => (
                <button
                  key={w.key}
                  onClick={() => handleWidth(w.px)}
                  className={btn + 'flex-1 min-w-0 px-1 text-xs ' + (width === w.px ? 'bg-sure-blue text-white' : 'bg-white/10 hover:bg-white/20')}
                  aria-pressed={width === w.px}
                >
                  {w.label}
                </button>
              ))}
            </div>
            <button onClick={undo} disabled={!canUndo} className={btn + 'w-11 shrink-0 text-lg leading-none bg-white/10 hover:bg-white/20 disabled:opacity-30'} title="Cofnij" aria-label="Cofnij">↶</button>
            <button onClick={redo} disabled={!canRedo} className={btn + 'w-11 shrink-0 text-lg leading-none bg-white/10 hover:bg-white/20 disabled:opacity-30'} title="Ponów" aria-label="Ponów">↷</button>
          </div>

          {/* P7: obwódka strzałek, figur i linii (osobno od grubości) */}
          <div className="flex gap-1 items-center" role="group" aria-label="Obwódka">
            <div className="text-[10px] uppercase tracking-wider text-white/60 mr-1" aria-hidden="true">Obwódka</div>
            {OUTLINES.map((o) => (
              <button
                key={o.key}
                onClick={() => handleOutline(o.px)}
                className={btn + 'flex-1 min-w-0 px-1 text-xs ' + (outline === o.px ? 'bg-sure-blue text-white' : 'bg-white/10 hover:bg-white/20')}
                aria-pressed={outline === o.px}
                aria-label={`Obwódka ${o.label.toLowerCase()}`}
              >
                {o.label}
              </button>
            ))}
          </div>

          {/* Transforms */}
          <div className="flex gap-1 items-center">
            <button onClick={enterCrop} className={btn + 'flex-1 px-2 text-xs bg-white/10 hover:bg-white/20'}><span aria-hidden="true">✂ </span>Kadruj</button>
            <button onClick={rotateCW} className={btn + 'flex-1 px-2 text-xs bg-white/10 hover:bg-white/20'}><span aria-hidden="true">⟳ </span>Obróć</button>
            <button onClick={clearAll} disabled={!shapes.length} className={btn + 'flex-1 px-2 text-xs bg-red-700/60 hover:bg-red-700 disabled:opacity-30'}>Wyczyść</button>
          </div>

          {/* Selection row */}
          {selectedShape && (
            <div className="flex gap-1 items-center pt-1 border-t border-white/10">
              <div className="text-[10px] uppercase tracking-wider text-sky-300 mr-1">Zaznaczone</div>
              {selectedShape.type === 'text' && (
                <button onClick={() => openTextEditor(selectedShape.id)} className={btn + 'px-3 text-xs bg-sky-700 hover:bg-sky-600'}><span aria-hidden="true">✎ </span>Edytuj tekst</button>
              )}
              {isMarker(selectedShape) && (
                <button onClick={() => openTextEditor(selectedShape.id)} className={btn + 'px-3 text-xs whitespace-nowrap bg-sky-700 hover:bg-sky-600'} aria-label={`Opis znacznika ${nums.get(selectedShape.id)}`}>
                  <span aria-hidden="true">✎ </span>Opis nr {nums.get(selectedShape.id)}
                </button>
              )}
              <button onClick={() => setSelectedId(null)} className={btn + 'px-3 text-xs bg-white/10 hover:bg-white/20'}>Odznacz</button>
              <button onClick={deleteSelected} className={btn + 'ml-auto px-3 text-xs bg-red-600 hover:bg-red-700 font-medium'}><span aria-hidden="true">🗑 </span>Usuń zaznaczony</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
