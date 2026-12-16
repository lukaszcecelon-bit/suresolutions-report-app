import EmptyState from './EmptyState.jsx'
import SortableList from './SortableList.jsx'
import MediaUploader from './MediaUploader.jsx'
import { MicTextarea } from './VoiceMic.jsx'
import { ListItemCard, AddButton } from './ListItemCard.jsx'
import { newId } from '../../utils/storage.js'
import { resolveUpdate } from '../../utils/useReportForm.js'

// Lista powtarzalnych wpisów { id, text, media } z przyciskiem „+ Dodaj",
// usuwaniem, zmianą kolejności (≡) i opcjonalnym zdjęciem. Wspólny wzorzec dla
// obserwacji i rekomendacji (serwis) oraz obserwacji i wniosków (uruchomienie).
//
// `items` — tablica rekordów; `onChange(v)` — zapis listy, gdzie `v` to nowa
// tablica albo funkcja `poprzednia → nowa` (rodzic robi setReport z
// resolveUpdate). `confirm` — z useReportPage (potwierdzenie usunięcia).
//
// A16 (audyt v1.29, Z8): zmiany idą jako funkcje na najnowszej liście.
// Przedtem `update` budował całą tablicę z `list` z chwili renderu, więc
// zdjęcie dodane do obserwacji A po kilku sekundach przywracało starszy tekst
// obserwacji B, wpisany w tym czasie.
export default function NotesList({
  items,
  onChange,
  confirm,
  addLabel,
  placeholder,
  emptyIcon = '📝',
  emptyTitle,
  emptyHint,
  removeConfirm = 'Usunąć ten wpis?',
  newItemLabel = 'Nowy wpis',
  withMedia = true,
}) {
  const list = Array.isArray(items) ? items : []

  const add = () => onChange((l) => [...(l || []), { id: newId(), text: '', media: [] }])
  const update = (id, patch) => onChange((l) => (l || []).map((o) => (o.id === id ? { ...o, ...resolveUpdate(patch, o) } : o)))
  const remove = async (id) => {
    if (confirm && !(await confirm(removeConfirm, { variant: 'danger', confirmLabel: 'Usuń' }))) return
    onChange((l) => (l || []).filter((o) => o.id !== id))
  }

  return (
    <div className="space-y-3">
      {list.length === 0 ? (
        <EmptyState icon={emptyIcon} title={emptyTitle} hint={emptyHint} />
      ) : (
        <SortableList items={list} onReorder={onChange} getId={(o) => o.id}>
          {(o, dragHandle, i) => (
            <ListItemCard
              index={i}
              dragHandle={dragHandle}
              summary={o.text}
              fallback={newItemLabel}
              onRemove={() => remove(o.id)}
              removeLabel="Usuń wpis"
            >
              <MicTextarea
                placeholder={placeholder}
                value={o.text}
                onChange={(e) => update(o.id, { text: e.target.value })}
              />
              {withMedia && (
                <div>
                  <label className="field-label">Zdjęcia (opcjonalne)</label>
                  <MediaUploader
                    photoOnly
                    media={o.media || []}
                    onChange={(v) => update(o.id, (cur) => ({ media: resolveUpdate(v, cur.media || []) }))}
                  />
                </div>
              )}
            </ListItemCard>
          )}
        </SortableList>
      )}
      <AddButton onClick={add}>{addLabel}</AddButton>
    </div>
  )
}
