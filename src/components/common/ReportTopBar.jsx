import AutoSaveIndicator from './AutoSaveIndicator.jsx'

// Górny pasek strony raportu: powrót, odrzucenie szkicu i wskaźnik zapisu.
// Wcześniej ten sam układ był przepisany w każdym z 6 typów raportów.
//
// „Odrzuć" celowo stoi TU, obok powrotu, a nie jako pływający przycisk nad
// formularzem: pływający guzik na telefonie zasłania pola i sam prosi się o
// przypadkowe tapnięcie — czyli o dokładnie ten problem, który naprawiamy.
// Wyjście z raportu ma jedno miejsce, więc nie trzeba go szukać.
//
// `children` → dodatkowa treść po prawej (np. faza sesji w uruchomieniu,
// znacznik FAT/SAT w odbiorze).
//
// D5 (audyt v1.29, E2, v1.35): przy 375 px lewa grupa kurczyła się poniżej
// swojej treści i „🗑 Odrzuć" wchodził na „Faza 2: Logowanie na żywo".
// Teraz grupy się zawijają: gdy nie mieszczą się w jednej linii, prawa
// schodzi pod spód (wyrównana do prawej), nic na siebie nie nachodzi.
export default function ReportTopBar({ page, report, navigate, children }) {
  return (
    <>
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="flex items-center gap-3">
        {/* D6 (audyt v1.29, Z9): wyjście dopiero po udanym zapisie. */}
        <button onClick={() => page.saveAndExit(navigate)} className="text-sure-blue text-sm shrink-0">
          ← Strona główna
        </button>
        {report.status !== 'completed' && (
          <button
            onClick={() => page.discardDraft(navigate)}
            className="text-sm text-red-600 dark:text-red-400 hover:underline shrink-0"
            title="Usuń ten raport i wróć — nie zostanie w bazie"
          >
            🗑 Odrzuć
          </button>
        )}
      </div>
      <div className="flex items-center gap-3 min-w-0 ml-auto" data-testid="topbar-right">
        {children}
        <AutoSaveIndicator savedAt={page.savedAt} unsaved={page.unsaved} failed={page.saveFailed || !!page.conflict} />
      </div>
    </div>
    <ConflictBanner page={page} navigate={navigate} />
    </>
  )
}

// W7 (v1.17): ten sam raport zmieniony w innej karcie/oknie, a tu czekała
// niezapisana edycja. Nic nie nadpisujemy bez wyboru człowieka.
function ConflictBanner({ page, navigate }) {
  const c = page.conflict
  if (!c) return null
  const btn = 'btn-sm border shrink-0 '
  return (
    <div role="alert" className="rounded-lg border border-amber-400 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-900/20 px-4 py-3 space-y-2">
      <div className="text-sm text-amber-900 dark:text-amber-100">
        {c.theirs
          ? <>⚠ <strong>Ten raport zmieniono w innej karcie lub oknie.</strong> Twoje ostatnie zmiany NIE są zapisane — wybierz, która wersja zostaje. Druga przepadnie.</>
          : <>⚠ <strong>Ten raport usunięto w innej karcie lub oknie.</strong> Twoje ostatnie zmiany NIE są zapisane.</>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={page.keepMine} className={btn + 'bg-amber-600 text-white border-amber-600 hover:bg-amber-700'}>
          {c.theirs ? 'Zachowaj moją wersję' : 'Przywróć raport z moimi zmianami'}
        </button>
        {c.theirs ? (
          <button onClick={page.takeTheirs} className={btn + 'bg-white text-sure-dark border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600'}>
            Wczytaj wersję z innej karty
          </button>
        ) : (
          <button onClick={() => navigate('')} className={btn + 'bg-white text-sure-dark border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-600'}>
            Zamknij raport
          </button>
        )}
      </div>
    </div>
  )
}
