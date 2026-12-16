import NotesList from '../../common/NotesList.jsx'
import SectionCard from '../../common/SectionCard.jsx'
import { resolveUpdate } from '../../../utils/useReportForm.js'

// Obserwacje + wnioski/rekomendacje — wydzielone, by były identyczne i dostępne
// zarówno w trakcie sesji (Faza 2), jak i w podsumowaniu (Faza 3). Każda sekcja
// to lista powtarzalnych rekordów (jak obserwacje w raporcie serwisowym).
export default function NotesSection({ report, setReport, confirm }) {
  return (
    <>
      <SectionCard title="Obserwacje" count={(report.observations || []).length}>
        <NotesList
          items={report.observations}
          onChange={(v) => setReport((r) => ({ ...r, observations: resolveUpdate(v, r.observations || []) }))}
          confirm={confirm}
          addLabel="+ Dodaj obserwację"
          placeholder="Co zauważyłeś podczas obserwacji maszyny?"
          emptyIcon="👁️"
          emptyTitle="Brak obserwacji"
          emptyHint={'Kliknij „+ Dodaj obserwację" poniżej. Każda obserwacja to osobny wpis — możesz dodać zdjęcie i zmieniać kolejność (≡).'}
          removeConfirm="Usunąć tę obserwację?"
          newItemLabel="Nowa obserwacja"
        />
      </SectionCard>

      <SectionCard title="Wnioski i rekomendacje" count={(report.conclusions || []).length}>
        <NotesList
          items={report.conclusions}
          onChange={(v) => setReport((r) => ({ ...r, conclusions: resolveUpdate(v, r.conclusions || []) }))}
          confirm={confirm}
          addLabel="+ Dodaj wniosek / rekomendację"
          placeholder="Wnioski, propozycje usprawnień, dalsze kroki…"
          emptyIcon="💡"
          emptyTitle="Brak wniosków"
          emptyHint={'Kliknij „+ Dodaj wniosek / rekomendację" poniżej. Każdy wpis jest osobny.'}
          removeConfirm="Usunąć ten wpis?"
          newItemLabel="Nowy wniosek"
        />
      </SectionCard>
    </>
  )
}
