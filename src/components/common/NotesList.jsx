import EmptyState from './EmptyState.jsx'
import SortableList from './SortableList.jsx'
import MediaUploader from './MediaUploader.jsx'
import { MicTextarea } from './VoiceMic.jsx'
import { ListItemCard, AddButton } from './ListItemCard.jsx'
import { newId } from '../../utils/storage.js'

// Lista powtarzalnych wpisów { id, text, media } z przyciskiem „+ Dodaj",
// usuwaniem, zmianą kolejności (≡) i opcjonalnym zdjęciem. Wspólny wzorzec dla
// obserwacji i rekomendacji (serwis) oraz obserwacji i wniosków (uruchomienie).
//
// `items` — tablica rekordów; `onChange(nextArray)` — zapis nowej tablicy
// (rodzic robi setReport). `confirm` — z useReportPage (potwierdzenie usunięcia).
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

  const add = () => onChange([...list, { id: newId(), text: '', media: [] }])
  const update = (id, patch) => onChange(list.map((o) => (o.id === id ? { ...o, ...patch } : o)))
  const remove = async (id) => {
    if (confirm && !(await confirm(removeConfirm, { variant: 'danger', confirmLabel: 'Usuń' }))) return
    onChange(list.filter((o) => o.id !== id))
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
                    onChange={(m) => update(o.id, { media: m })}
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
