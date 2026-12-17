import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { compressImageBlob } from '../../utils/imageCompressor.js'
import { newId, queueMediaDelete } from '../../utils/storage.js'
import { useToast, useConfirm } from './Toast.jsx'
import {
  putImage, getImages, deleteImage,
  putVideo,
  putOriginal, getOriginal, deleteOriginal,
  putPhotoVersion,
} from '../../utils/imageStore.js'

// Rodzaj pliku z MIME, a gdy przeglądarka go nie podała (Android potrafi
// zwrócić pusty `type`) — z rozszerzenia nazwy.
const IMAGE_EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif' }
const VIDEO_EXT = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', '3gp': 'video/3gpp' }
function extOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || '')
  return m ? m[1].toLowerCase() : ''
}
function guessMime(name) {
  const e = extOf(name)
  return IMAGE_EXT[e] || VIDEO_EXT[e] || ''
}
function mediaKindOf(f) {
  const t = f?.type || guessMime(f?.name)
  if (t.startsWith('image/')) return 'image'
  if (t.startsWith('video/')) return 'video'
  return null
}
// A13 (audyt v1.29, Z19): plik z pustym `type` dostaje MIME z rozszerzenia,
// zanim trafi do magazynu i miniatury. Przedtem rozpoznany po nazwie .jpg
// i tak padał w compressImageBlob („Plik nie jest obrazem").
function withMime(f) {
  if (f.type) return f
  const type = guessMime(f.name)
  if (!type) return f
  try { return new File([f], f.name, { type, lastModified: f.lastModified }) } catch { return new Blob([f], { type }) }
}


// Lazy-load PhotoAnnotator — używane TYLKO po tapnięciu w miniaturę, a kod
// (~12 KB + zależności canvas) niepotrzebnie obciążał initial bundle.
// Po lazy: PhotoAnnotator jest w osobnym chunku, ładowany on-demand przy
// pierwszym otwarciu edytora.
const PhotoAnnotator = lazy(() => import('./PhotoAnnotator.jsx'))

function fmtSize(bytes) {
  if (!bytes && bytes !== 0) return ''
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB'
  return (bytes / 1024 / 1024).toFixed(1) + ' MB'
}

export default function MediaUploader({ media = [], onChange, photoOnly = false }) {
  const toast = useToast()
  const confirm = useConfirm()
  const photoCamInput = useRef(null)
  const videoCamInput = useRef(null)
  const galleryInput = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // cache: photoId → dataUrl, used purely for rendering thumbnails
  const [resolved, setResolved] = useState({})
  // media item currently being annotated (null when no editor open)
  const [editingItem, setEditingItem] = useState(null)
  // src for the open annotator (object URL for full original blob, or dataURL fallback)
  const [annotatorSrc, setAnnotatorSrc] = useState(null)
  const [annotatorIsBlob, setAnnotatorIsBlob] = useState(false)
  // vector annotations restored into the editor (non-destructive re-editing)
  const [initialShapes, setInitialShapes] = useState([])
  const [initialShapesSize, setInitialShapesSize] = useState(null) // B1: układ kształtów
  // Tracks the active object URL so we can revoke it if the component unmounts
  // while the annotator is still open (closeAnnotator handles the normal path).
  const annotatorUrlRef = useRef(null)
  // A14 (audyt v1.29, Z17): edytor otwarty na miniaturze 400×300, bo oryginału
  // nie ma na urządzeniu. Zapis zmienia wtedy tylko miniaturę.
  const [annotatorLowRes, setAnnotatorLowRes] = useState(false)
  // A18 (Z16): otwieranie trwa (odczyt z IndexedDB); drugie ✎ w tym czasie
  // podmieniało źródło w edytorze, a kształty i pozycja zostawały z pierwszego.
  const openingRef = useRef(false)

  // Final cleanup: revoke a still-open annotator blob URL on unmount (prevents
  // a leaked object URL when user navigates away with the editor open).
  useEffect(() => () => {
    if (annotatorUrlRef.current) {
      try { URL.revokeObjectURL(annotatorUrlRef.current) } catch {}
    }
  }, [])

  const openAnnotator = async (item) => {
    if (openingRef.current || editingItem) return
    openingRef.current = true
    try {
      await openAnnotatorFor(item)
    } finally {
      openingRef.current = false
    }
  }

  const openAnnotatorFor = async (item) => {
    const openBlob = (blob, shapes, shapesSize = null) => {
      const url = URL.createObjectURL(blob)
      annotatorUrlRef.current = url
      setAnnotatorSrc(url)
      setAnnotatorIsBlob(true)
      setAnnotatorLowRes(false)
      setInitialShapes(shapes || [])
      setInitialShapesSize(shapesSize)
      setEditingItem(item)
    }
    // 1) Non-destructive re-edit: clean base (no annotations baked) + saved shapes.
    if (item.editBaseId) {
      try {
        const base = await getOriginal(item.editBaseId)
        if (base) { openBlob(base, item.shapes, item.shapesSize); return }
      } catch (e) { console.warn('getOriginal(editBase) failed', e) }
    }
    // 2) Full-resolution original (first edit, or legacy item annotated before
    //    v0.46 — its annotations are baked into pixels, so start with no shapes).
    if (item.originalId) {
      try {
        const blob = await getOriginal(item.originalId)
        if (blob) { openBlob(blob, []); return }
      } catch (e) { console.warn('getOriginal failed', e) }
    }
    // 3) Last resort: thumbnail dataURL (A14: zapis zmieni tylko miniaturę).
    const fallback = item.dataUrl || (item.photoId ? resolved[item.photoId] : null)
    if (!fallback) return
    toast.info('Na tym urządzeniu nie ma oryginału tego zdjęcia — edytujesz miniaturę. Zmiany trafią do PDF, oryginał w paczce ZIP zostanie bez zmian.', { duration: 7000 })
    setAnnotatorSrc(fallback)
    setAnnotatorIsBlob(false)
    setAnnotatorLowRes(true)
    setInitialShapes([])
    setInitialShapesSize(null)
    setEditingItem(item)
  }

  const closeAnnotator = () => {
    if (annotatorIsBlob && annotatorSrc) {
      try { URL.revokeObjectURL(annotatorSrc) } catch {}
    }
    annotatorUrlRef.current = null
    setAnnotatorSrc(null)
    setAnnotatorIsBlob(false)
    setAnnotatorLowRes(false)
    setInitialShapes([])
    setInitialShapesSize(null)
    setEditingItem(null)
  }

  // A2 (audyt v1.29, Z15): jeden zapis naraz. Drugi „Zapisz" przy pierwszej
  // edycji brał już spłaszczony obraz za czystą bazę (adnotacji nie dało się
  // potem usunąć). Edytor blokuje się sam; to druga linia obrony.
  //
  // A15 (Z2): zapis NARAZ. Przedtem 3–4 osobne podmiany plików w miejscu
  // (baza, oryginał, miniatura, potem raport); błąd w połowie zostawiał
  // rozjechane wersje — np. nowy kadr bazy ze starymi kształtami — a edytor
  // i tak się zamykał. Teraz nowa wersja idzie pod NOWE id w jednej transakcji
  // (putPhotoVersion), pozycja w raporcie przełącza się na nie jednym zapisem,
  // a stare pliki trafiają do kolejki kasowania (D9). Błąd → nic się nie
  // zmienia, edytor zostaje otwarty z adnotacjami.
  const annotationSavingRef = useRef(false)
  const onAnnotationSave = async (payload) => {
    if (annotationSavingRef.current) return
    const item = editingItem
    const annotatedBlob = payload?.blob
    if (!item || !annotatedBlob) { closeAnnotator(); return }
    annotationSavingRef.current = true
    try {
      const thumb = await compressImageBlob(annotatedBlob)
      // A14 (Z17): edycja na miniaturze, bo oryginału brak. Przedtem wynik
      // 400×300 lądował w magazynie oryginałów i ZIP podawał go jako pełne
      // zdjęcie (bez pliku UWAGA). Teraz zmienia się tylko miniatura; kształty
      // są wtopione, bo nie ma czystej bazy do ponownej edycji.
      if (annotatorLowRes) {
        const v = await putPhotoVersion({ thumb: thumb.dataUrl })
        setResolved((prev) => ({ ...prev, [v.photoId]: thumb.dataUrl }))
        updateItem(item.id, { photoId: v.photoId })
        queueMediaDelete({ photos: [item.photoId] })
        closeAnnotator()
        return
      }
      // Czysta baza (bez wtopionych kształtów) do ponownej edycji:
      //   kadr/obrót (baseBlob) → nowa baza;
      //   pierwsza adnotacja bez kadru → bazą zostaje dotychczasowy oryginał
      //     (nie jest już nadpisywany, więc kopia niepotrzebna);
      //   kolejna adnotacja bez kadru → ta sama baza.
      const v = await putPhotoVersion({
        base: payload.baseBlob || null,
        original: item.originalId ? annotatedBlob : null,
        thumb: thumb.dataUrl,
      })
      const editBaseId = v.baseId || item.editBaseId || item.originalId
      const patch = {
        editBaseId,
        photoId: v.photoId,
        ...(v.originalId ? { originalId: v.originalId } : {}),
        shapes: payload.shapes || [],
        // B1 (Z4): układ współrzędnych kształtów zapisany przy pozycji — paczka lite
        // pomniejsza bazę, a edytor na drugim urządzeniu przeskaluje kształty.
        ...(payload.size ? { shapesSize: payload.size } : {}),
      }
      setResolved((prev) => ({ ...prev, [v.photoId]: thumb.dataUrl }))
      updateItem(item.id, patch)
      // Poprzednia wersja: kasowana po udanym zapisie raportu i tylko wtedy,
      // gdy nie wskazuje jej żaden raport (queueMediaDelete).
      const keep = new Set([patch.editBaseId, patch.originalId || item.originalId])
      queueMediaDelete({
        photos: [item.photoId],
        originals: [item.originalId, item.editBaseId].filter((x) => x && !keep.has(x)),
      })
      closeAnnotator()
    } catch (e) {
      console.warn('zapis adnotacji nie powiódł się', e)
      toast.error('Nie udało się zapisać zdjęcia: ' + (e?.message || e) + '. Zdjęcie w raporcie zostało bez zmian, adnotacje są nadal w edytorze — spróbuj ponownie albo anuluj.', { duration: 9000 })
    } finally {
      annotationSavingRef.current = false
    }
  }

  // Load dataUrls from IndexedDB for any photoIds we don't yet have cached.
  useEffect(() => {
    const ids = (media || [])
      .filter((m) => m.kind === 'image' && m.photoId)
      .map((m) => m.photoId)
    const missing = ids.filter((id) => !(id in resolved))
    if (missing.length === 0) return
    let cancelled = false
    getImages(missing)
      .then((map) => {
        if (cancelled) return
        setResolved((prev) => {
          const next = { ...prev }
          for (const [id, url] of map) next[id] = url
          return next
        })
      })
      .catch((e) => console.warn('getImages failed', e))
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media])

  // A16 (audyt v1.29, Z7/Z8): `onChange` dostaje FUNKCJĘ `poprzednie media →
  // nowe`, nie gotową tablicę. Import zdjęć kończy się po kilku sekundach, a
  // tablica policzona z `media` na jego starcie cofała zmiany z tego czasu
  // (tekst innej obserwacji, opis zdjęcia, zapisane zatrzymanie). Rodzic
  // stosuje funkcję do najnowszego stanu rekordu o danym id (resolveUpdate).
  const addItems = (items) => {
    onChange((prev) => [...(prev || []), ...items])
  }

  const updateItem = (id, patch) => {
    onChange((prev) => (prev || []).map((m) => (m.id === id ? { ...m, ...patch } : m)))
  }

  // Pliki znikają dopiero po udanym zapisie raportu bez nich (v1.20) — patrz
  // queueMediaDelete w storage.js. Wcześniej kasowane od razu, także gdy zapis padł.
  const removeItem = (id) => {
    const m = (media || []).find((x) => x.id === id)
    if (m) {
      queueMediaDelete({
        photos: [m.photoId],
        originals: [m.originalId, m.editBaseId],
        videos: [m.videoId],
      })
    }
    onChange((prev) => (prev || []).filter((x) => x.id !== id))
  }

  // Usunięcie zdjęcia/filmu tylko po potwierdzeniu (v1.9, K5). Wcześniej jeden
  // tap w ✕ (32 px, tuż obok ✎) kasował plik z IndexedDB bez odwrotu — w
  // rękawicach na hali to realna utrata zdjęcia.
  const confirmRemove = async (m) => {
    const video = m.kind === 'video'
    const ok = await confirm(
      video
        ? 'Usunąć ten film z raportu? Plik zostanie skasowany z urządzenia. Tej operacji nie można cofnąć.'
        : 'Usunąć to zdjęcie z raportu? Plik zostanie skasowany z urządzenia. Tej operacji nie można cofnąć.',
      { title: video ? 'Usuń film' : 'Usuń zdjęcie', confirmLabel: 'Usuń', variant: 'danger' },
    )
    if (ok) removeItem(m.id)
  }

  // PLIK PO PLIKU (przegląd 2026-11-30, P2). Przedtem wpisy trafiały do raportu
  // dopiero po całej pętli, więc wyjątek przy N-tym pliku (HEIC na Androidzie,
  // pełna pamięć) przekreślał też poprzednie, a ich bloby zostawały w IndexedDB
  // bez właściciela. Teraz każdy plik ma własny try/catch: udane trafiają do
  // raportu, nieudany sprząta swoje bloby i trafia do komunikatu. Pliki z pustym
  // `type` (zdarza się na Androidzie) rozpoznajemy po rozszerzeniu, a resztę
  // zgłaszamy jako pominiętą zamiast po cichu ignorować.
  const handleFiles = async (files) => {
    if (!files || files.length === 0) return
    setBusy(true)
    setError('')
    const out = []
    const newlyResolved = {}
    const failed = []
    const skipped = []
    for (const picked of files) {
      const kind = mediaKindOf(picked)
      const f = withMime(picked)
      if (kind === 'image') {
        let originalId = null
        let photoId = null
        try {
          // 1. Oryginał w pełnej rozdzielczości — do ZIP-a (zdjecia/)
          originalId = await putOriginal(f)
          // 2. Miniatura 400×300 — UI i zapas dla PDF-a
          const c = await compressImageBlob(f)
          photoId = await putImage(c.dataUrl)
          newlyResolved[photoId] = c.dataUrl
          out.push({
            id: newId(),
            kind: 'image',
            photoId,            // miniatura (UI + PDF)
            originalId,         // pełna rozdzielczość (ZIP)
            filename: picked.name,
            mimeType: f.type || guessMime(picked.name),
            size: f.size,
            description: '',
          })
        } catch (e) {
          console.warn('dodanie zdjęcia nie powiodło się', picked.name, e)
          failed.push(picked.name || 'zdjęcie')
          if (originalId) deleteOriginal(originalId).catch(() => {})
          if (photoId) deleteImage(photoId).catch(() => {})
        }
      } else if (kind === 'video' && !photoOnly) {
        try {
          const videoId = await putVideo(f)
          out.push({
            id: newId(),
            kind: 'video',
            videoId,
            filename: picked.name,
            mimeType: f.type || guessMime(picked.name),
            size: f.size,
            description: '',
          })
        } catch (e) {
          console.warn('dodanie filmu nie powiodło się', picked.name, e)
          failed.push(picked.name || 'film')
        }
      } else {
        skipped.push(picked.name || 'plik')
      }
    }
    if (Object.keys(newlyResolved).length > 0) {
      setResolved((prev) => ({ ...prev, ...newlyResolved }))
    }
    if (out.length > 0) addItems(out)
    const msgs = []
    if (failed.length > 0) msgs.push(`Nie udało się dodać (${failed.length}): ${failed.join(', ')}. Spróbuj JPG/PNG albo zwolnij miejsce.`)
    if (skipped.length > 0) msgs.push(`Pominięto nieobsługiwane pliki (${skipped.length}): ${skipped.join(', ')}.`)
    if (msgs.length > 0) setError(msgs.join(' '))
    setBusy(false)
  }

  const onPick = (e) => {
    handleFiles(Array.from(e.target.files || []))
    e.target.value = ''
  }

  const dataUrlFor = (m) => m.dataUrl || (m.photoId ? resolved[m.photoId] : '') || ''

  const imageItems = (media || []).filter((m) => m.kind === 'image')
  const videoItems = (media || []).filter((m) => m.kind === 'video')

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input
          ref={photoCamInput}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={onPick}
        />
        <input
          ref={videoCamInput}
          type="file"
          accept="video/*"
          capture="environment"
          className="hidden"
          onChange={onPick}
        />
        <input
          ref={galleryInput}
          type="file"
          accept={photoOnly ? 'image/*' : 'image/*,video/*'}
          multiple
          className="hidden"
          onChange={onPick}
        />
        <button
          type="button"
          onClick={() => photoCamInput.current?.click()}
          disabled={busy}
          className="btn-sm bg-white text-sure-dark border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600 dark:hover:bg-gray-600 flex-1 min-w-[140px]"
        >
          📷 Zrób zdjęcie
        </button>
        {!photoOnly && (
          <button
            type="button"
            onClick={() => videoCamInput.current?.click()}
            disabled={busy}
            className="btn-sm bg-white text-sure-dark border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600 dark:hover:bg-gray-600 flex-1 min-w-[140px]"
          >
            🎬 Nagraj wideo
          </button>
        )}
        <button
          type="button"
          onClick={() => galleryInput.current?.click()}
          disabled={busy}
          className="btn-sm bg-white text-sure-dark border border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600 dark:hover:bg-gray-600 flex-1 min-w-[140px]"
        >
          🖼 {photoOnly ? 'Wybierz zdjęcie' : 'Wybierz z galerii'}
        </button>
      </div>

      {busy && <div className="text-sm text-gray-500 dark:text-gray-400">Przetwarzanie…</div>}
      {error && <div className="text-sm text-red-600">{error}</div>}

      {imageItems.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {imageItems.map((m, i) => {
            const url = dataUrlFor(m)
            return (
              <div key={m.id} className="relative border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden bg-gray-50 dark:bg-gray-700">
                <div className="absolute top-1 left-1 bg-black/60 text-white text-xs px-1.5 py-0.5 rounded z-10">
                  Zdj. {i + 1}
                </div>
                <div className="absolute top-1 right-1 flex gap-3 z-10">
                  {m.photoId && url && (
                    <button
                      type="button"
                      onClick={() => openAnnotator(m)}
                      className="btn-icon bg-sure-blue hover:bg-blue-700 focus:ring-blue-500/40 text-base"
                      aria-label="Edytuj zdjęcie (adnotacje)"
                      title="Adnotacje"
                    >
                      ✎
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => confirmRemove(m)}
                    className="btn-icon bg-red-600 hover:bg-red-700 focus:ring-red-500/40 text-base"
                    aria-label="Usuń zdjęcie"
                  >
                    ✕
                  </button>
                </div>
                {/* Z35 / audyt-D9 (v1.39): dotknięcie zdjęcia otwiera edytor, tak
                    jak mówią Pomoc i przewodnik. Klawiatura i czytnik ekranu mają
                    przycisk ✎ — obraz nie jest drugim przystankiem Tab. */}
                {url && m.photoId ? (
                  <img
                    src={url}
                    alt={m.filename}
                    onClick={() => openAnnotator(m)}
                    data-testid="media-thumb"
                    className="w-full h-32 object-cover cursor-pointer"
                  />
                ) : url ? (
                  <img src={url} alt={m.filename} className="w-full h-32 object-cover" />
                ) : (
                  <div className="w-full h-32 skeleton" aria-label="Ładowanie miniatury" />
                )}
                <input
                  type="text"
                  placeholder="Opis (opcjonalny)"
                  value={m.description || ''}
                  onChange={(e) => updateItem(m.id, { description: e.target.value })}
                  className="w-full text-xs px-2 py-1.5 border-t border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 dark:text-gray-100 focus:outline-none"
                />
              </div>
            )
          })}
        </div>
      )}

      {annotatorSrc && (
        <Suspense fallback={
          <div className="fixed inset-0 bg-black/80 z-[60] flex items-center justify-center">
            <div className="w-12 h-12 border-4 border-sure-blue/30 border-t-sure-blue rounded-full animate-spin" />
          </div>
        }>
          <PhotoAnnotator
            key={editingItem?.id}
            source={annotatorSrc}
            mimeType={editingItem?.mimeType}
            initialShapes={initialShapes}
            shapesSize={initialShapesSize}
            onCancel={closeAnnotator}
            onSave={onAnnotationSave}
          />
        </Suspense>
      )}

      {videoItems.length > 0 && (
        <div className="space-y-2">
          {videoItems.map((m, i) => (
            <div key={m.id} className="border border-gray-200 dark:border-gray-700 rounded-lg p-2 bg-gray-50 dark:bg-gray-700 flex items-start gap-2">
              <div className="text-2xl">🎬</div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium flex items-center gap-2">
                  <span>Wideo {i + 1}</span>
                  {m.size > 0 && <span className="text-xs text-gray-400 dark:text-gray-500 font-normal">({fmtSize(m.size)})</span>}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400 truncate" title={m.filename}>
                  Plik: {m.filename}
                </div>
                <input
                  type="text"
                  placeholder="Opis wideo (opcjonalny)"
                  value={m.description || ''}
                  onChange={(e) => updateItem(m.id, { description: e.target.value })}
                  className="mt-1 w-full text-xs px-2 py-1.5 border border-gray-200 dark:border-gray-600 rounded bg-white dark:bg-gray-800 dark:text-gray-100 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => confirmRemove(m)}
                className="btn-icon bg-red-600 hover:bg-red-700 focus:ring-red-500/40 text-base flex-shrink-0"
                aria-label="Usuń wideo"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
