import { test, expect } from 'playwright/test'
import { PDFParse } from 'pdf-parse'
import fs from 'node:fs/promises'
import sharp from 'sharp'

// Smoke test krytycznej ścieżki: apka się ładuje → raport tworzy się i zapisuje
// → paczka PDF generuje się i zawiera PRAWDZIWY, kopiowalny tekst (nie obraz),
// z poprawnymi polskimi znakami. Strzeże celu migracji PDF→tekst natywny
// (jsPDF + osadzony font Roboto) przed regresją zanim trafi na produkcję.

test.beforeEach(async ({ page }, testInfo) => {
  // PDF_DUMP_DIR=<katalog> → kopia każdego pobranego PDF-a (porównanie wyjść
  // przed/po aktualizacji jspdf). Bez zmiennej nic się nie dzieje.
  if (process.env.PDF_DUMP_DIR) {
    let n = 0
    const slug = testInfo.title.replace(/[^\p{L}\p{N}.-]+/gu, '_').slice(0, 80)
    page.on('download', (d) => {
      if (!/\.pdf$/i.test(d.suggestedFilename())) return
      const file = `${process.env.PDF_DUMP_DIR}/${slug}__${++n}.pdf`
      fs.mkdir(process.env.PDF_DUMP_DIR, { recursive: true }).then(() => d.saveAs(file)).catch(() => {})
    })
  }
  // Onboarding-tour zasłania UI przy pierwszej wizycie — wyłącz przed startem.
  // Web Share wyłączamy, żeby pasek akcji pokazał przyciski „Pobierz" (a nie
  // „Udostępnij") — w headless i tak nie da się przejść systemowego okna share.
  await page.addInitScript(() => {
    try { localStorage.setItem('suresolutions.onboarding.v2.dismissed', '1') } catch {}
    try { Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }) } catch {}
    try { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }) } catch {}
  })
})

test('strona główna się ładuje', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: /Nowy raport/ })).toBeVisible()
})

test('raport serwisowy: PDF z natywnym, kopiowalnym tekstem + polskie znaki', async ({ page }) => {
  await page.goto('/#/service')

  // Pierwsze pole = numer projektu; generuje numer raportu RPT-99-998-...
  await page.locator('input.field-input').first().fill('99-998')
  await page.waitForTimeout(800) // autosave (debounce 300 ms)

  // L4 (v1.12): bez godzin i odbioru prac PDF dla klienta jest zablokowany.
  await page.getByRole('button', { name: /Zapisz PDF/ }).click()
  await expect(page.getByText('Nie można wysłać raportu')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pobierz mimo to' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Zamknij' }).click()
  await page.locator('input[type="time"]').nth(0).fill('08:00')
  await page.locator('input[type="time"]').nth(1).fill('12:00')
  await page.getByPlaceholder(/osoby odbierającej/).fill('Jan Odbiorca')
  await page.waitForTimeout(800)

  // Generowanie: raport niekompletny → modal walidacji → realny download.
  // „Pobierz PDF" daje sam plik PDF (od v0.33 osobno od paczki ZIP).
  const downloadPromise = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Zapisz PDF/ }).click()
  await page.getByRole('button', { name: 'Pobierz mimo to' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/\.pdf$/)

  // Wyciągnij tekst z PDF — dowód, że to tekst, a nie obraz.
  const path = await download.path()
  const buf = await fs.readFile(path)
  const parser = new PDFParse({ data: new Uint8Array(buf) })
  const data = await parser.getText()
  await parser.destroy()

  // 1) PDF ma wyekstrahowalny tekst (raster dałby pusty wynik).
  expect(data.text.replace(/\s/g, '').length).toBeGreaterThan(20)
  // 2) Tytuł raportu obecny jako TEKST.
  expect(data.text).toContain('RAPORT SERWISU NA OBIEKCIE')
  // 3) Polskie znaki diakrytyczne przetrwały (font Roboto + mapa ToUnicode) —
  //    "CZYNNOŚCI" (Ś) i "WŁASNE" (Ł) jako dowód poprawnego kopiowania po polsku.
  expect(data.text).toContain('CZYNNOŚCI')
  expect(data.text).toMatch(/[ĄĆĘŁŃÓŚŻŹ]/)
})

test('osobny PDF vs ZIP + załącznik dużych zdjęć (v0.33)', async ({ page }) => {
  // Realny JPEG (sharp) → dataURL wstrzyknięty wprost do mediów raportu.
  // Ustawiony dataUrl zwalnia resolveReportPhotos z sięgania do IndexedDB,
  // więc raport z fotką da się zaseedować samym localStorage.
  const jpg = await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 30, g: 110, b: 180 } } })
    .jpeg().toBuffer()
  const dataUrl = 'data:image/jpeg;base64,' + jpg.toString('base64')

  const report = {
    id: 'r_test_pdf', type: 'service', status: 'draft', schemaVersion: 1,
    createdAt: '2026-06-19T08:00:00.000Z', updatedAt: '2026-06-19T08:00:00.000Z',
    header: { reportNumber: 'RPT-99-996-2026-06-19', projectName: 'Projekt 99-996', machineName: 'Maszyna X', date: '2026-06-19', author: 'Jan Testowy' },
    visit: { client: 'Klient', location: 'Hala 1', arrival: '08:00', departure: '10:00', travelKm: '128' },
    role: 'serwisant', visitStatus: 'completed',
    actions: [{ id: 'a1', description: 'Wymiana czujnika', media: [{ id: 'm1', kind: 'image', photoId: 'p1', dataUrl }] }],
    parts: [], observations: [], recommendations: 'Zalecana kontrola za miesiąc', receivedBy: 'Klient',
  }

  await page.addInitScript((r) => {
    try { localStorage.setItem('suresolutions.report.v2:' + r.id, JSON.stringify(r)) } catch {}
  }, report)

  await page.goto('/#/service/r_test_pdf')
  await page.waitForTimeout(400)

  // --- 1) „Pobierz PDF" → SAM plik .pdf (nie .zip) z załącznikiem zdjęć ---
  const dlPdf = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Zapisz PDF/ }).click()
  const skip1 = page.getByRole('button', { name: 'Pobierz mimo to' })
  if (await skip1.isVisible().catch(() => false)) await skip1.click()
  const pdf = await dlPdf
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/)

  const pdfBuf = await fs.readFile(await pdf.path())
  const parser = new PDFParse({ data: new Uint8Array(pdfBuf) })
  const pdfData = await parser.getText()
  await parser.destroy()
  // Załącznik fotograficzny obecny jako tekst + podpis zdjęcia z kontekstem.
  expect(pdfData.text).toContain('ZAŁĄCZNIK')
  expect(pdfData.text).toMatch(/Zdjęcie 1/)
  // Kilometry dojazdu w tabeli wizyty (v0.53) — 4. komórka wiersza z godzinami.
  expect(pdfData.text).toContain('DOJAZD')
  expect(pdfData.text).toMatch(/128\s*km/)
  // Plik PDF realnie zawiera osadzony obraz (duże zdjęcie zwiększa rozmiar).
  expect(pdfBuf.length).toBeGreaterThan(15_000)

  // --- 2) „ZIP (PDF + zdjęcia)" → archiwum .zip ---
  const dlZip = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Zapisz ZIP/ }).click()
  const skip2 = page.getByRole('button', { name: 'Pobierz mimo to' })
  if (await skip2.isVisible().catch(() => false)) await skip2.click()
  const zip = await dlZip
  expect(zip.suggestedFilename()).toMatch(/\.zip$/)
})

test('eksport analityczny: XLSX z zakładkami + JSONL z wyliczonymi miarami (v0.52)', async ({ page }) => {
  // Serwis SPECJALNIE w starym schemacie (v1, klient w `visit`) — sprawdza przy
  // okazji migrację v3→v4, która przenosi klienta/lokalizację do `header`.
  const service = {
    id: 'r_an_service', type: 'service', status: 'completed', schemaVersion: 1,
    createdAt: '2026-06-19T06:00:00.000Z', updatedAt: '2026-06-19T06:00:00.000Z',
    header: { reportNumber: 'RPT-99-981-2026-06-19', projectNumber: '99-981', projectName: 'Projekt', machineName: 'Prasa', date: '2026-06-19', author: 'Jan' },
    visit: { client: 'BSH', location: 'Hala 1', arrival: '08:00', departure: '10:30', attendees: '2', travelKm: '128' },
    role: 'Technik serwisu', visitStatus: 'completed',
    actions: [{ id: 'a1', description: 'Wymiana czujnika', media: [] }],
    parts: [
      { id: 'p1', name: 'Czujnik', catalogNo: 'ABC-1', qty: '2', priority: 'urgent', comment: '', media: [] },
      { id: 'p2', name: 'Pasek', catalogNo: 'DEF-2', qty: '3', priority: 'planned', comment: '', media: [] },
    ],
    observations: [], recommendations: [], receivedBy: 'Klient',
  }
  // Uruchomienie z dwoma zatrzymaniami: sesja 120 min, przestój 6+3 = 9 min →
  // dostępność 92.5%, MTTR 4.5, MTBF 60. Drugie zatrzymanie ma powód „Inne",
  // więc weryfikuje też rozdzielenie Powód / powod_slownik.
  const commissioning = {
    id: 'r_an_comm', type: 'commissioning', status: 'completed', schemaVersion: 3,
    createdAt: '2026-06-19T07:00:00.000Z', updatedAt: '2026-06-19T07:00:00.000Z',
    header: { reportNumber: 'URU-99-980-2026-06-19', projectNumber: '99-980', projectName: 'Projekt', machineName: 'Linia A', date: '2026-06-19', author: 'Jan', client: 'BSH' },
    phase: 'summary',
    sessionStartAt: '2026-06-19T08:00:00.000Z', sessionEndAt: '2026-06-19T10:00:00.000Z',
    activeStop: null,
    stops: [
      { id: 's1', startAt: '2026-06-19T08:30:00.000Z', endAt: '2026-06-19T08:36:00.000Z', durationMs: 360_000, reason: 'Zacięcie detalu', customReason: '', comment: 'zablokowany detal', media: [] },
      { id: 's2', startAt: '2026-06-19T09:00:00.000Z', endAt: '2026-06-19T09:03:00.000Z', durationMs: 180_000, reason: 'Inne', customReason: 'Brak powietrza', comment: '', media: [] },
    ],
    observations: [], conclusions: [], generalMedia: [],
  }
  await page.addInitScript((rs) => {
    for (const r of rs) {
      try { localStorage.setItem('suresolutions.report.v2:' + r.id, JSON.stringify(r)) } catch {}
    }
  }, [service, commissioning])

  await page.goto('/#/reports')

  // --- 1) XLSX: właściwe zakładki (gwiazda: fakty + dzieci) ---
  const dlXlsx = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: 'Narzędzia archiwum' }).click()
  await page.getByRole('menuitem', { name: /Eksport analityczny.*Excel/ }).click()
  const xlsx = await dlXlsx
  expect(xlsx.suggestedFilename()).toMatch(/analiza-raportow.*\.xlsx$/)
  const xlsxBuf = await fs.readFile(await xlsx.path())
  const XLSX = await import('xlsx')
  const wb = XLSX.read(xlsxBuf, { type: 'buffer' })
  expect(wb.SheetNames).toContain('Info')
  expect(wb.SheetNames).toContain('Raporty')
  expect(wb.SheetNames).toContain('Zatrzymania')
  expect(wb.SheetNames).toContain('Części')

  // --- 2) JSONL: 1 linia = 1 raport, z policzonymi miarami i dziećmi ---
  const dlJson = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: 'Narzędzia archiwum' }).click()
  await page.getByRole('menuitem', { name: /Eksport analityczny.*JSONL/ }).click()
  const jsonl = await dlJson
  expect(jsonl.suggestedFilename()).toMatch(/analiza-raportow.*\.jsonl$/)
  const text = await fs.readFile(await jsonl.path(), 'utf8')
  const rows = text.trim().split('\n').map((l) => JSON.parse(l))
  expect(rows).toHaveLength(2)

  const comm = rows.find((r) => r.report_id === 'r_an_comm')
  expect(comm.czas_min).toBe(120)
  expect(comm.zatrzymania_min).toBe(9)
  expect(comm.dostepnosc_pct).toBe(92.5)
  expect(comm.mttr_min).toBe(4.5)
  expect(comm.mtbf_min).toBe(60)
  expect(comm.zatrzymania).toHaveLength(2)
  // „Inne" → w kolumnie Powód wpisany tekst, w słownikowej surowa wartość.
  expect(comm.zatrzymania[1].powod).toBe('Brak powietrza')
  expect(comm.zatrzymania[1].powod_slownik).toBe('Inne')
  expect(comm.zatrzymania[0].czas_s).toBe(360)

  const srv = rows.find((r) => r.report_id === 'r_an_service')
  expect(srv.klient).toBe('BSH')          // migracja v3→v4 przeniosła z visit → header
  expect(srv.lokalizacja).toBe('Hala 1')
  expect(srv.czas_min).toBe(150)          // 08:00 → 10:30
  expect(srv.czesci_szt).toBe(5)          // 2 + 3 sztuki
  expect(srv.czesci_pilne).toBe(1)
  expect(srv.czesci).toHaveLength(2)
  expect(srv.dojazd_km).toBe(128)         // liczba, nie „128 km" (v0.53)
  // Kolumny nie dotyczące typu muszą być PUSTE, nie zerowe (inaczej średnie kłamią).
  expect(srv.dostepnosc_pct).toBe('')
  expect(comm.czesci_szt).toBe('')
  expect(comm.dojazd_km).toBe('')
})

test('uruchomienie: powrót do zatrzymanej maszyny daje wznowienie + tryb ręczny (v1.0)', async ({ page }) => {
  // Raport porzucony w trakcie ZATRZYMANIA — dokładnie stan z terenu: telefon
  // przeładował PWA, inżynier wrócił do raportu i utknął na czerwonym ekranie
  // bez przycisku wznowienia (modal siedział w nieutrwalonym stanie Reacta).
  const stuck = {
    id: 'r_stuck', type: 'commissioning', status: 'draft', schemaVersion: 4,
    createdAt: '2026-08-18T05:00:00.000Z', updatedAt: '2026-08-18T05:00:00.000Z',
    header: { reportNumber: 'URU-25-201-2026-08-18', projectNumber: '25-201', projectName: 'Linia', machineName: 'Wtryskarka', date: '2026-08-18', author: 'Jan' },
    phase: 'stopped',
    sessionStartAt: '2026-08-18T05:35:00.000Z', sessionEndAt: null,
    activeStop: { startAt: '2026-08-18T10:45:00.000Z' },   // stary kształt: sama godzina
    stops: [], observations: [], conclusions: [], generalMedia: [],
  }
  await page.addInitScript((r) => {
    try { localStorage.setItem('suresolutions.report.v2:' + r.id, JSON.stringify(r)) } catch {}
  }, stuck)

  await page.goto('/#/commissioning/r_stuck')

  // Modal odtwarza się z danych raportu → maszynę da się wznowić.
  // D22 (v1.30): stary szkic nie ma powodu — wznowienie wymaga jego wyboru.
  const resume = page.getByRole('button', { name: /Zapisz i wznów/ })
  await expect(resume).toBeVisible()
  await resume.click()
  await expect(page.getByText(/bez niego nie można wznowić/)).toBeVisible()
  await page.locator('#stop-reason').selectOption({ index: 1 })
  await resume.click()
  await expect(page.getByText(/Log zatrzymań \(1\)/)).toBeVisible()

  // --- tryb ręczny: kafelek w fazie 1 → godziny sesji wpisywane z ręki ---
  // reload, bo sama zmiana hasha nie przemontowuje komponentu raportu (stan
  // poprzedniego raportu zostałby w pamięci).
  await page.goto('/#/commissioning')
  await page.reload()
  await page.getByRole('button', { name: /Wypełnij ręcznie/ }).click()
  await page.getByRole('button', { name: 'Wypełniam ręcznie' }).click()

  await page.locator('#sess-date').fill('2026-08-20')
  await page.locator('#sess-start').fill('08:00')
  await page.locator('#sess-end').fill('16:30')
  // Statystyka liczy się z wpisanych godzin (8 h 30 min pracy) — wartość jest
  // i w kaflu podsumowania, i pod polami godzin, stąd .first().
  await expect(page.getByText('08:30:00').first()).toBeVisible()

  // Godzina wcześniejsza od startu NIE dosuwa doby (v1.1) — ostrzega.
  await page.locator('#sess-end').fill('07:00')
  await expect(page.getByText(/Zakończenie jest wcześniejsze/)).toBeVisible()
  await page.locator('#sess-end').fill('16:30')

  // …a zatrzymania dopisuje się ręcznie także w podsumowaniu.
  await page.getByRole('button', { name: /Dodaj zatrzymanie ręcznie/ }).click()
  await expect(page.getByText('Edytuj zatrzymanie')).toBeVisible()
})

test('uruchomienie ręczne: jeden dzień — koniec sesji nie ucieka o dobę (v1.1)', async ({ page }) => {
  // Raport zapisany przez v1.0 z koniecem sesji dosuniętym o dobę: 07:25 →
  // 14:50 następnego dnia dawało „31:25:00" zamiast „07:25:00" (zgłoszone ze
  // zrzutu ekranu). Otwarcie raportu ma to naprawić samo.
  const drifted = {
    id: 'r_drift', type: 'commissioning', status: 'draft', schemaVersion: 4,
    createdAt: '2026-08-20T05:00:00.000Z', updatedAt: '2026-08-20T05:00:00.000Z',
    header: { reportNumber: 'URU-25-201-2026-08-20', projectNumber: '25-201', projectName: 'Linia', machineName: 'Wtryskarka', date: '2026-08-20', author: 'Jan' },
    phase: 'finished', manual: true,
    sessionStartAt: new Date('2026-08-20T07:25:00').toISOString(),
    sessionEndAt: new Date('2026-08-21T14:50:00').toISOString(),   // ← doba w plecy
    activeStop: null, stops: [], observations: [], conclusions: [], generalMedia: [],
  }
  await page.addInitScript((r) => {
    try { localStorage.setItem('suresolutions.report.v2:' + r.id, JSON.stringify(r)) } catch {}
  }, drifted)

  await page.goto('/#/commissioning/r_drift')

  await expect(page.getByText('07:25:00').first()).toBeVisible()
  await expect(page.getByText('31:25:00')).toHaveCount(0)
  // Data jest widoczna i edytowalna — bez niej rozjazdu nie dało się zauważyć.
  await expect(page.locator('#sess-date')).toHaveValue('2026-08-20')
})

test('nowy raport nie ląduje w bazie przed pierwszym wpisem + „Odrzuć" (v1.2)', async ({ page }) => {
  const count = () => page.evaluate(
    () => Object.keys(localStorage).filter((k) => k.startsWith('suresolutions.report.v2:')).length,
  )

  await page.goto('/#/service')

  // Przypadkowe tapnięcie w przełącznik statusu — zero wpisanej treści.
  // Przedtem wystarczyło to, żeby pusty raport osiadł w bazie na stałe.
  await page.getByRole('button', { name: /Wymaga spotkania/ }).click()
  await expect(page.getByText('Szkic — nie zapisany')).toBeVisible()
  await page.waitForTimeout(600)          // dłużej niż debounce auto-save
  expect(await count()).toBe(0)

  // Pierwszy realny wpis (numer projektu) → raport zapisuje się normalnie.
  await page.locator('input.field-input').first().fill('99-777')
  await expect(page.getByText(/Zapisano/)).toBeVisible()
  await expect.poll(count).toBe(1)

  // „Odrzuć" usuwa raport z bazy i wraca na Start (przy wpisanych danych pyta).
  await page.getByRole('button', { name: '🗑 Odrzuć' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Odrzuć' }).click()
  await expect.poll(count).toBe(0)
  await expect(page.getByRole('button', { name: /Nowy raport/ })).toBeVisible()
})

test('PDF z zaszytymi danymi: przenieś → wczytaj z powrotem (v1.4)', async ({ page }) => {
  // Pełna pętla przenoszenia raportu JEDNYM plikiem: „Przenieś na inne
  // urządzenie" daje PDF z zaszytą paczką, a import tego samego PDF-a odtwarza
  // raport. Wcześniej wychodził osobny .suresync i sam PDF nie dawał się wczytać.
  const report = {
    id: 'r_transfer', type: 'service', status: 'draft', schemaVersion: 4,
    createdAt: '2026-08-24T08:00:00.000Z', updatedAt: '2026-08-24T08:00:00.000Z',
    header: { reportNumber: 'RPT-99-321-2026-08-24', projectNumber: '99-321', projectName: 'Projekt transferowy', machineName: 'Prasa', date: '2026-08-24', author: 'Jan', client: 'BSH', location: 'Hala 3' },
    visit: { arrival: '08:00', departure: '12:00', attendees: '2', travelKm: '128' },
    role: 'Technik serwisu', visitStatus: 'completed',
    actions: [{ id: 'a1', description: 'Wymiana czujnika krańcowego', media: [] }],
    parts: [], observations: [], recommendations: [], receivedBy: 'Klient',
  }
  await page.addInitScript((r) => {
    try { localStorage.setItem('suresolutions.report.v2:' + r.id, JSON.stringify(r)) } catch {}
  }, report)

  // --- 1) Eksport: PDF (nie .suresync) ---
  await page.goto('/#/service/r_transfer')
  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Przenieś na inne urządzenie/ }).click()
  const file = await dl
  expect(file.suggestedFilename()).toMatch(/\.pdf$/)
  const pdfPath = await file.path()

  // Nazwa MUSI odróżniać plik roboczy od dokumentu dla klienta (v1.8). Do v1.7
  // oba nazywały się identycznie — nadpisywały się w jednym folderze, a
  // archiwizacja w folderze projektu nie miała czego odsiać.
  expect(file.suggestedFilename()).toMatch(/-ED\.pdf$/)
  const dlPlain = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Zapisz PDF na urządzenie/ }).click()
  const skipPlain = page.getByRole('button', { name: 'Pobierz mimo to' })
  if (await skipPlain.isVisible({ timeout: 2_000 }).catch(() => false)) await skipPlain.click()
  const plainName = (await dlPlain).suggestedFilename()
  expect(plainName).toMatch(/^RPT-99-321-2026-08-24\.pdf$/)   // czysty numer = do archiwum
  expect(plainName).not.toMatch(/-ED\.pdf$/)

  // Plik jest prawdziwym PDF-em z czytelnym tekstem — czyli nadal dokumentem.
  const buf = await fs.readFile(pdfPath)
  expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-')
  const parser = new PDFParse({ data: new Uint8Array(buf) })
  const pdfData = await parser.getText()
  await parser.destroy()
  expect(pdfData.text).toContain('RAPORT SERWISU NA OBIEKCIE')

  // --- 2) Kasujemy raport lokalnie (symulacja drugiego urządzenia) ---
  await page.goto('/#/reports')
  await page.evaluate(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('suresolutions.report.v2:'))
      .forEach((k) => localStorage.removeItem(k))
  })
  await page.reload()

  // --- 3) Import TEGO SAMEGO PDF-a odtwarza raport ---
  await page.locator('input[type="file"]').setInputFiles(pdfPath)
  await expect(page.getByRole('button', { name: 'Importuj' })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Importuj' }).click()

  await expect.poll(async () => page.evaluate(() => {
    const raw = localStorage.getItem('suresolutions.report.v2:r_transfer')
    return raw ? JSON.parse(raw).header.projectName : null
  }), { timeout: 30_000 }).toBe('Projekt transferowy')

  // Dane szczegółowe też przeżyły podróż przez PDF.
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('suresolutions.report.v2:r_transfer')))
  expect(restored.visit.travelKm).toBe('128')
  expect(restored.actions[0].description).toBe('Wymiana czujnika krańcowego')
})

test('udostępnianie: plik ogłaszany jako PDF, bez dodatkowego tekstu (v1.5)', async ({ page }) => {
  // Regresja z terenu: na iPhonie w oknie udostępniania nie było Teams. Powód —
  // „Przenieś na inne urządzenie" ogłaszało PDF jako `application/zip`, a iOS
  // dobiera aplikacje po TYPIE pliku, nie po rozszerzeniu w nazwie.
  await page.addInitScript(() => {
    window.__shared = null
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    Object.defineProperty(navigator, 'share', {
      value: (data) => {
        const f = data.files && data.files[0]
        window.__shared = { name: f && f.name, type: f && f.type, keys: Object.keys(data).sort() }
        return Promise.resolve()
      },
      configurable: true,
    })
  })

  const report = {
    id: 'r_share', type: 'service', status: 'draft', schemaVersion: 4,
    createdAt: '2026-08-31T08:00:00.000Z', updatedAt: '2026-08-31T08:00:00.000Z',
    header: { reportNumber: 'RPT-99-555-2026-08-31', projectNumber: '99-555', projectName: 'Projekt', machineName: 'Prasa', date: '2026-08-31', author: 'Jan', client: 'Klient', location: 'Hala' },
    visit: { arrival: '08:00', departure: '12:00', attendees: '1', travelKm: '10' },
    role: 'Technik serwisu', visitStatus: 'completed',
    actions: [{ id: 'a1', description: 'Czynność', media: [] }],
    parts: [], observations: [], recommendations: [], receivedBy: 'Klient',
  }
  await page.addInitScript((r) => {
    try { localStorage.setItem('suresolutions.report.v2:' + r.id, JSON.stringify(r)) } catch {}
  }, report)

  await page.goto('/#/service/r_share')

  // --- 1) zwykłe udostępnienie raportu ---
  await page.getByRole('button', { name: /Udostępnij PDF/ }).click()
  await expect.poll(() => page.evaluate(() => window.__shared?.type), { timeout: 60_000 })
    .toBe('application/pdf')
  const plain = await page.evaluate(() => window.__shared)
  expect(plain.name).toMatch(/\.pdf$/)
  expect(plain.keys).toEqual(['files'])   // bez title/text — inaczej iOS filtruje aplikacje

  // --- 2) przeniesienie na inne urządzenie (PDF z zaszytymi danymi) ---
  await page.evaluate(() => { window.__shared = null })
  await page.getByRole('button', { name: /Przenieś na inne urządzenie/ }).click()
  await expect.poll(() => page.evaluate(() => window.__shared?.type), { timeout: 60_000 })
    .toBe('application/pdf')
  const transfer = await page.evaluate(() => window.__shared)
  expect(transfer.name).toMatch(/\.pdf$/)
  expect(transfer.keys).toEqual(['files'])

  // --- 3) zapis pliku z danymi do Plików telefonu (v1.7) ---
  // Na iPhonie Teams nie przyjmuje pliku podanego wprost z przeglądarki, ale
  // przyjmuje ten leżący na dysku — więc na urządzeniach z Web Share MUSI
  // istnieć droga zapisu, nie tylko udostępniania.
  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /do Plików/ }).click()
  expect((await dl).suggestedFilename()).toMatch(/\.pdf$/)
})

test('plik do przenoszenia jest lekki mimo dużych zdjęć (v1.6)', async ({ page, browser }) => {
  // Regresja z terenu: „raporty do przenoszenia mają często powyżej 20 MB",
  // a skrzynki tną załączniki na 20 MB. Paczka zaszyta w PDF-ie niosła
  // PEŁNOWYMIAROWE oryginały zdjęć — choć sam PDF renderuje je w 1200×900.
  // Od v1.6 idzie profil 'lite': zdjęcia w rozdzielczości raportu, bez wideo.
  //
  // Szum, nie jednolity kolor — gładkie tło kompresuje się do kilku kB i test
  // przechodziłby także ze zepsutą poprawką.
  const bigPhoto = await sharp({
    create: {
      width: 3200, height: 2400, channels: 3,
      background: { r: 40, g: 90, b: 150 },
      noise: { type: 'gaussian', mean: 128, sigma: 70 },
    },
  }).jpeg({ quality: 92 }).toBuffer()
  expect(bigPhoto.length).toBeGreaterThan(1_000_000)   // realny plik z aparatu

  const report = {
    id: 'r_size', type: 'service', status: 'draft', schemaVersion: 4,
    createdAt: '2026-09-01T08:00:00.000Z', updatedAt: '2026-09-01T08:00:00.000Z',
    header: { reportNumber: 'RPT-99-777-2026-09-01', projectNumber: '99-777', projectName: 'Projekt', machineName: 'Prasa', date: '2026-09-01', author: 'Jan', client: 'Klient', location: 'Hala' },
    visit: { arrival: '08:00', departure: '12:00', attendees: '1', travelKm: '10' },
    role: 'Technik serwisu', visitStatus: 'completed',
    actions: [{ id: 'a1', description: 'Czynność ze zdjęciem', media: [] }],
    parts: [], observations: [], recommendations: [], receivedBy: 'Klient',
  }
  await page.addInitScript((r) => {
    try { localStorage.setItem('suresolutions.report.v2:' + r.id, JSON.stringify(r)) } catch {}
  }, report)

  await page.goto('/#/service/r_size')

  // Wgranie zdjęcia przez uploader — oryginał ląduje w IndexedDB (tej ścieżki
  // nie da się ominąć podstawianiem dataUrl w raporcie, a to właśnie oryginał
  // decyduje o wadze paczki).
  await page.locator('input[type="file"][multiple]').first().setInputFiles({
    name: 'zdjecie.jpg', mimeType: 'image/jpeg', buffer: bigPhoto,
  })
  await expect(page.getByRole('button', { name: 'Usuń zdjęcie' })).toBeVisible({ timeout: 60_000 })

  const grab = async (name) => {
    const dl = page.waitForEvent('download', { timeout: 120_000 })
    await page.getByRole('button', { name }).click()
    const confirmBtn = page.getByRole('button', { name: 'Pobierz mimo to' })
    if (await confirmBtn.isVisible({ timeout: 2_000 }).catch(() => false)) await confirmBtn.click()
    const f = await dl
    const path = await f.path()
    return { path, size: (await fs.readFile(path)).length }
  }

  const transfer = await grab(/Przenieś na inne urządzenie/)
  const zip = await grab(/Zapisz ZIP/)

  // Paczka ZIP nadal archiwizuje pełny oryginał…
  expect(zip.size).toBeGreaterThan(bigPhoto.length)
  // …a plik do przenoszenia mieści się w mailu i jest ułamkiem tamtego.
  expect(transfer.size).toBeLessThan(zip.size / 2)
  expect(transfer.size).toBeLessThan(2_000_000)

  // --- Odchudzone zdjęcie musi WRÓCIĆ przy imporcie ---
  // Osobny kontekst = czyste localStorage i czyste IndexedDB, czyli naprawdę
  // drugie urządzenie: gdyby profil 'lite' zgubił oryginał, raport przyjechałby
  // bez zdjęcia i nie dałoby się go dalej edytować ani wydrukować.
  const ctx = await browser.newContext()
  const page2 = await ctx.newPage()
  await page2.addInitScript(() => {
    try { localStorage.setItem('suresolutions.onboarding.v2.dismissed', '1') } catch {}
  })
  await page2.goto('/#/reports')
  await page2.locator('input[type="file"]').first().setInputFiles(transfer.path)
  await page2.getByRole('button', { name: 'Importuj' }).click({ timeout: 30_000 })

  await expect.poll(async () => page2.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('suresolutions.images.v1')
    req.onsuccess = () => {
      const db = req.result
      const st = db.transaction('originals').objectStore('originals').getAllKeys()
      st.onsuccess = () => resolve(st.result.length)
      st.onerror = () => resolve(-1)
    }
    req.onerror = () => resolve(-1)
  })), { timeout: 30_000 }).toBeGreaterThan(0)

  await page2.goto('/#/service/r_size')
  await expect(page2.getByRole('button', { name: 'Usuń zdjęcie' })).toBeVisible({ timeout: 30_000 })
  await ctx.close()
})

test('podgląd PDF w aplikacji renderuje strony (v0.35)', async ({ page }) => {
  const jpg = await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 30, g: 110, b: 180 } } })
    .jpeg().toBuffer()
  const dataUrl = 'data:image/jpeg;base64,' + jpg.toString('base64')
  const report = {
    id: 'r_prev_test', type: 'service', status: 'draft', schemaVersion: 1,
    createdAt: '2026-06-19T08:00:00.000Z', updatedAt: '2026-06-19T08:00:00.000Z',
    header: { reportNumber: 'RPT-99-992-2026-06-19', projectName: 'Projekt', machineName: 'Maszyna', date: '2026-06-19', author: 'Jan' },
    visit: { client: 'Klient', location: 'Hala', arrival: '08:00', departure: '10:00' },
    role: 'serwisant', visitStatus: 'completed',
    actions: [{ id: 'a1', description: 'Czynność', media: [{ id: 'm1', kind: 'image', photoId: 'p1', dataUrl }] }],
    parts: [], observations: [], recommendations: 'OK', receivedBy: 'Klient',
  }
  await page.addInitScript((r) => {
    try { localStorage.setItem('suresolutions.report.v2:' + r.id, JSON.stringify(r)) } catch {}
  }, report)

  await page.goto('/#/service/r_prev_test')
  await page.getByRole('button', { name: /Podgląd/ }).click()

  // pdf.js wczytał + sparsował PDF → nagłówek pokazuje liczbę stron
  await expect(page.locator('.fixed.inset-0').getByText(/\d+\s*stron/)).toBeVisible({ timeout: 60_000 })
  // …i co najmniej jedna strona wyrenderowała się na <canvas> (worker działa)
  await expect(page.locator('.fixed.inset-0 canvas').first()).toBeVisible({ timeout: 60_000 })
})

// CVE-2024-4367: pdf.js < 4.2.67 wykonuje kod z glifów złośliwego PDF-a — od v1.28
// zamyka to sama wersja (6.x). Strażnik: wersja nie spada poniżej 4.2.67, a src/
// importuje pdf.js tylko przez utils/pdfjs.js i tylko build `legacy` (telefony).
test('pdf.js: wersja z poprawką CVE i tylko build legacy (v1.28)', async () => {
  const { version } = JSON.parse(await fs.readFile('node_modules/pdfjs-dist/package.json', 'utf8'))
  const [maj, min, pat] = version.split('.').map(Number)
  expect(maj * 1e6 + min * 1e3 + pat, version).toBeGreaterThanOrEqual(4 * 1e6 + 2 * 1e3 + 67)

  const files = (await fs.readdir('src', { recursive: true }))
    .filter((f) => /\.(js|jsx)$/.test(f))
  const imports = []
  for (const f of files) {
    const src = await fs.readFile(`src/${f}`, 'utf8')
    for (const m of src.matchAll(/['"](pdfjs-dist[^'"]*)['"]/g)) imports.push({ f, spec: m[1] })
  }
  expect(imports.length).toBe(2)
  for (const i of imports) {
    expect(i.f.replace(/\\/g, '/')).toBe('utils/pdfjs.js')
    expect(i.spec).toMatch(/^pdfjs-dist\/legacy\//)
  }
})

// SheetJS w npm kończy się na 0.18.5 (prototype pollution, ReDoS). Poprawki są tylko
// na CDN SheetJS — v1.29 bierze stamtąd 0.20.3. `npm install xlsx` cofnąłby to po cichu.
test('xlsx: SheetJS z CDN, wersja z poprawkami ≥ 0.20.2 (v1.29)', async () => {
  const pkg = JSON.parse(await fs.readFile('package.json', 'utf8'))
  expect(pkg.dependencies.xlsx).toMatch(/^https:\/\/cdn\.sheetjs\.com\//)
  const { version } = JSON.parse(await fs.readFile('node_modules/xlsx/package.json', 'utf8'))
  const [maj, min, pat] = version.split('.').map(Number)
  expect(maj * 1e6 + min * 1e3 + pat, version).toBeGreaterThanOrEqual(20 * 1e3 + 2)
})

// =====================================================================
// v1.9 — naprawy utraty danych z przeglądu 2026-11-30 (K1–K5, W1, W2).
// Każdy test odtwarza scenariusz, w którym v1.8 gubiło zdjęcia albo dane.
// =====================================================================

const serviceReport = (id, extra = {}) => ({
  id, type: 'service', status: 'draft', schemaVersion: 4,
  createdAt: '2026-11-30T08:00:00.000Z', updatedAt: '2026-11-30T08:00:00.000Z',
  header: { reportNumber: `RPT-${id}`, projectNumber: '99-100', projectName: `Projekt ${id}`, machineName: 'Prasa', date: '2026-11-30', author: 'Jan', client: 'Klient', location: 'Hala' },
  visit: { arrival: '08:00', departure: '12:00', attendees: '1', travelKm: '10' },
  role: 'Technik serwisu', visitStatus: 'completed',
  actions: [{ id: 'a1', description: 'Czynność', media: [] }],
  parts: [], observations: [], recommendations: [], receivedBy: 'Klient',
  ...extra,
})

const seedReports = (page, reports) => page.addInitScript((rs) => {
  for (const r of rs) {
    try { localStorage.setItem('suresolutions.report.v2:' + r.id, JSON.stringify(r)) } catch {}
  }
}, reports)

const readReport = (page, id) => page.evaluate(
  (k) => JSON.parse(localStorage.getItem('suresolutions.report.v2:' + k) || 'null'), id,
)

const allReports = (page) => page.evaluate(() => Object.keys(localStorage)
  .filter((k) => k.startsWith('suresolutions.report.v2:'))
  .map((k) => JSON.parse(localStorage.getItem(k))))

// Operacje na IndexedDB aplikacji z poziomu strony (wersja/magazyny jak w imageStore.js).
const idb = (page, op, args) => page.evaluate(([op, args]) => new Promise((resolve, reject) => {
  const req = indexedDB.open('suresolutions.images.v1', 4)
  req.onupgradeneeded = () => {
    for (const s of ['images', 'videos', 'originals', 'medium']) {
      if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s)
    }
  }
  req.onerror = () => reject(req.error)
  req.onsuccess = () => {
    const db = req.result
    if (op === 'put') {
      const tx = db.transaction(args.store, 'readwrite')
      for (const [k, v] of args.entries) tx.objectStore(args.store).put(v, k)
      tx.oncomplete = () => { db.close(); resolve(true) }
      tx.onerror = () => reject(tx.error)
    } else if (op === 'putBlob') {
      // Blob z tekstu — np. uszkodzony plik zdjęcia (v1.32, A12).
      const tx = db.transaction(args.store, 'readwrite')
      for (const [k, text, type] of args.entries) tx.objectStore(args.store).put(new Blob([text], { type }), k)
      tx.oncomplete = () => { db.close(); resolve(true) }
      tx.onerror = () => reject(tx.error)
    } else if (op === 'keys') {
      const r = db.transaction(args.store).objectStore(args.store).getAllKeys()
      r.onsuccess = () => { db.close(); resolve(r.result) }
      r.onerror = () => reject(r.error)
    } else if (op === 'clear') {
      const tx = db.transaction(args.store, 'readwrite')
      tx.objectStore(args.store).clear()
      tx.oncomplete = () => { db.close(); resolve(true) }
      tx.onerror = () => reject(tx.error)
    } else if (op === 'size') {
      const r = db.transaction(args.store).objectStore(args.store).get(args.key)
      r.onsuccess = () => { db.close(); resolve(r.result ? (r.result.size ?? r.result.length) : -1) }
      r.onerror = () => reject(r.error)
    } else if (op === 'copy') {
      const tx = db.transaction(args.store, 'readwrite')
      const st = tx.objectStore(args.store)
      const r = st.get(args.from)
      r.onsuccess = () => st.put(r.result, args.to)
      tx.oncomplete = () => { db.close(); resolve(true) }
      tx.onerror = () => reject(tx.error)
    } else if (op === 'dims') {
      const r = db.transaction(args.store).objectStore(args.store).get(args.key)
      r.onsuccess = () => {
        db.close()
        const v = r.result
        const blob = v instanceof Blob ? v : v?.blob
        if (!blob) { resolve(null); return }
        createImageBitmap(blob).then((b) => resolve({ w: b.width, h: b.height }), reject)
      }
      r.onerror = () => reject(r.error)
    } else if (op === 'meta') {
      // Wpis cache 'medium' bez samego obrazu: {s, w, h} (v1.31, B6).
      const r = db.transaction(args.store).objectStore(args.store).get(args.key)
      r.onsuccess = () => { db.close(); const v = r.result; resolve(v && typeof v === 'object' ? { s: v.s ?? null, w: v.w, h: v.h } : null) }
      r.onerror = () => reject(r.error)
    } else if (op === 'red') {
      // Liczba „czerwonych" pikseli (adnotacja domyślnym kolorem) w obrazie albo w
      // prostokącie `box` — zdjęcia testowe są jednolicie niebieskie. Obraz:
      // Blob (originals), dataURL (images) albo {d: dataURL} (medium).
      const r = db.transaction(args.store).objectStore(args.store).get(args.key)
      r.onsuccess = () => {
        db.close()
        const v = r.result
        const url = typeof v === 'string' ? v : typeof v?.d === 'string' ? v.d : null
        const blobP = v instanceof Blob ? Promise.resolve(v) : v?.blob ? Promise.resolve(v.blob)
          : url && url.startsWith('data:') ? fetch(url).then((x) => x.blob()) : Promise.resolve(null)
        blobP.then((blob) => {
          if (!blob) { resolve(-1); return null }
          return createImageBitmap(blob)
        }).then((bmp) => {
          if (!bmp) return
          const c = new OffscreenCanvas(bmp.width, bmp.height)
          const ctx = c.getContext('2d')
          ctx.drawImage(bmp, 0, 0)
          const b = args.box || { x: 0, y: 0, w: bmp.width, h: bmp.height }
          const d = ctx.getImageData(b.x, b.y, b.w, b.h).data
          let n = 0
          // rule 'ink': wszystko, co nie jest niebieskim tłem (czerwień i biała obwódka napisu).
          // rule 'dark': ciemna obwódka kształtu (P7, v1.37) — tło i czerwień są jaśniejsze.
          const hit = args.rule === 'ink' ? (i) => d[i] > 120
            : args.rule === 'dark' ? (i) => d[i] < 70 && d[i + 1] < 70 && d[i + 2] < 90
              : (i) => d[i] > 170 && d[i + 1] < 120 && d[i + 2] < 120
          for (let i = 0; i < d.length; i += 4) if (hit(i)) n++
          resolve(n)
        }, reject)
      }
      r.onerror = () => reject(r.error)
    }
  }
}), [op, args])

const firstImage = (report) => report.actions[0].media.find((m) => m.kind === 'image')

test('K5: usunięcie zdjęcia wymaga potwierdzenia, przycisk ma 44 px (v1.9)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_k5')])
  const jpg = await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 200, g: 60, b: 60 } } }).jpeg().toBuffer()

  await page.goto('/#/service/r_k5')
  await page.locator('input[type="file"][multiple]').first().setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: jpg })
  const del = page.getByRole('button', { name: 'Usuń zdjęcie' })
  await expect(del).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => !!firstImage(await readReport(page, 'r_k5'))).toBe(true)
  const photoId = firstImage(await readReport(page, 'r_k5')).photoId

  // Cel dotyku na rękawice: 44×44 px (było 32).
  const box = await del.boundingBox()
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)

  // Tap w ✕ → pytanie. „Anuluj" zostawia zdjęcie w raporcie i w IndexedDB.
  await del.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Usunąć to zdjęcie')
  await dialog.getByRole('button', { name: 'Anuluj' }).click()
  await expect(del).toBeVisible()
  expect(await idb(page, 'keys', { store: 'images' })).toContain(photoId)

  // Potwierdzenie → zdjęcie znika.
  await del.click()
  await dialog.getByRole('button', { name: 'Usuń' }).click()
  await expect(del).toHaveCount(0)
  await expect.poll(async () => firstImage(await readReport(page, 'r_k5'))).toBeUndefined()
})

test('K1+K2: import „Pomiń/Nadpisz/Kopia" nie niszczy zdjęć oryginału (v1.9)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_k12')])
  // Szum = duży oryginał; plik „Przenieś" (profil lite) niesie go pomniejszonego.
  const big = await sharp({
    create: { width: 2400, height: 1800, channels: 3, background: { r: 40, g: 90, b: 150 }, noise: { type: 'gaussian', mean: 128, sigma: 70 } },
  }).jpeg({ quality: 92 }).toBuffer()

  await page.goto('/#/service/r_k12')
  await page.locator('input[type="file"][multiple]').first().setInputFiles({ name: 'duze.jpg', mimeType: 'image/jpeg', buffer: big })
  await expect(page.getByRole('button', { name: 'Usuń zdjęcie' })).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => !!firstImage(await readReport(page, 'r_k12'))).toBe(true)
  const orig = firstImage(await readReport(page, 'r_k12'))
  const fullSize = await idb(page, 'size', { store: 'originals', key: orig.originalId })
  expect(fullSize).toBe(big.length)

  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Przenieś na inne urządzenie/ }).click()
  const pdfPath = await (await dl).path()

  const importAs = async (label) => {
    await page.goto('/#/reports')
    await page.locator('input[type="file"]').first().setInputFiles(pdfPath)
    await page.getByRole('button', { name: new RegExp(label) }).first().click({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Importuj' }).click()
    await expect(page.getByText('Import zakończony')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: 'OK' }).click()
  }

  // K2: „Pomiń" — pełny oryginał nietknięty (v1.8 podmieniało go na pomniejszony).
  await importAs('Pomiń')
  expect(await idb(page, 'size', { store: 'originals', key: orig.originalId })).toBe(fullSize)

  // K2: „Nadpisz" plikiem lite — też nie psuje pełnego oryginału.
  await importAs('Nadpisz')
  expect(await idb(page, 'size', { store: 'originals', key: orig.originalId })).toBe(fullSize)

  // K1: „Kopia" — kopia dostaje WŁASNE id zdjęć.
  await importAs('Kopia')
  const copy = (await allReports(page)).find((r) => r.id !== 'r_k12')
  expect(copy).toBeTruthy()
  const copyImg = firstImage(copy)
  expect(copyImg.photoId).not.toBe(orig.photoId)
  expect(copyImg.originalId).not.toBe(orig.originalId)
  expect(await idb(page, 'keys', { store: 'originals' })).toContain(copyImg.originalId)

  // Usunięcie kopii nie zabiera zdjęć oryginałowi.
  await page.reload()
  await page.getByRole('button', { name: 'Narzędzia archiwum' }).click()
  await page.getByRole('menuitem', { name: /Zaznacz wiele/ }).click()
  await page.getByText(/\(kopia\)/).first().click()
  await page.getByRole('button', { name: /🗑 Usuń/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń (1)' }).click()
  await expect.poll(async () => (await allReports(page)).length).toBe(1)
  await expect.poll(async () => (await idb(page, 'keys', { store: 'originals' })).includes(copyImg.originalId)).toBe(false)
  expect(await idb(page, 'keys', { store: 'originals' })).toContain(orig.originalId)
  expect(await idb(page, 'keys', { store: 'images' })).toContain(orig.photoId)
})

test('K1: usunięcie raportu nie kasuje zdjęć wspólnych z innym raportem (v1.9)', async ({ page }) => {
  // Stan z v1.8: kopia z importu dzieliła id zdjęć z oryginałem.
  const shared = { id: 'm1', kind: 'image', photoId: 'p_shared_1', originalId: 'o_shared_1' }
  await seedReports(page, [
    serviceReport('r_a', { actions: [{ id: 'a1', description: 'A', media: [shared] }] }),
    serviceReport('r_b', { actions: [{ id: 'a1', description: 'B', media: [shared] }] }),
  ])
  await page.goto('/#/reports')
  await idb(page, 'put', { store: 'images', entries: [['p_shared_1', 'data:image/jpeg;base64,AAAA']] })
  await idb(page, 'put', { store: 'originals', entries: [['o_shared_1', 'blob']] })

  await page.getByRole('button', { name: 'Narzędzia archiwum' }).click()
  await page.getByRole('menuitem', { name: /Zaznacz wiele/ }).click()
  await page.getByText('RPT-r_b').first().click()
  await page.getByRole('button', { name: /🗑 Usuń/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń (1)' }).click()
  await expect.poll(async () => (await allReports(page)).map((r) => r.id)).toEqual(['r_a'])
  await page.waitForTimeout(300)
  expect(await idb(page, 'keys', { store: 'images' })).toContain('p_shared_1')
  expect(await idb(page, 'keys', { store: 'originals' })).toContain('o_shared_1')
})

test('K3: sprzątanie mediów wstrzymuje się przy uszkodzonym wpisie i chroni świeże bloby (v1.9)', async ({ page }) => {
  const day = 24 * 60 * 60 * 1000
  const oldId = `p_${(Date.now() - 30 * day).toString(36)}_old00001`
  const freshId = `p_${(Date.now() - 1 * day).toString(36)}_new00001`

  await seedReports(page, [serviceReport('r_ok')])
  await page.addInitScript(() => {
    // Wpis uszkodzony (np. po awarii przy pełnej pamięci) — jego zdjęć nie widać.
    if (!sessionStorage.getItem('k3.fixed')) {
      try { localStorage.setItem('suresolutions.report.v2:r_broken', '{"id":"r_broken","actions":[{"media":[{"kind":"image","photoId":"') } catch {}
    }
  })
  const gc0 = page.waitForEvent('console', { predicate: (m) => m.text().includes('[GC]'), timeout: 20_000 })
  await page.goto('/#/reports')
  await gc0   // sprzątanie pierwszego startu już za nami — nie pomyli się z kolejnym
  await idb(page, 'put', { store: 'images', entries: [[oldId, 'x'], [freshId, 'y']] })

  // 1) Uszkodzony wpis → sprzątanie pominięte, nic nie znika.
  const gc1 = page.waitForEvent('console', { predicate: (m) => m.text().includes('[GC]'), timeout: 20_000 })
  await page.reload()
  expect((await gc1).text()).toContain('pominięte')
  expect(await idb(page, 'keys', { store: 'images' })).toEqual(expect.arrayContaining([oldId, freshId]))

  // 2) Wpis naprawiony/usunięty → stara sierota znika, młodsza niż 7 dni zostaje.
  await page.evaluate(() => {
    sessionStorage.setItem('k3.fixed', '1')
    localStorage.removeItem('suresolutions.report.v2:r_broken')
  })
  const gc2 = page.waitForEvent('console', { predicate: (m) => m.text().includes('[GC]'), timeout: 20_000 })
  await page.reload()
  expect((await gc2).text()).toContain('usunięte')
  const keys = await idb(page, 'keys', { store: 'images' })
  expect(keys).not.toContain(oldId)
  expect(keys).toContain(freshId)
})

test('K4: nieudany zapis pokazuje „NIE ZAPISANO" i baner, nie „Zapisano" (v1.9)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_k4')])
  await page.goto('/#/service/r_k4')
  await expect(page.locator('input.field-input').first()).toBeVisible()

  // Zapis raportu zaczyna padać (pełna pamięć, tryb prywatny, uszkodzony profil…).
  await page.evaluate(() => {
    const orig = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
      if (String(k).startsWith('suresolutions.report.v2:')) throw new Error('symulowany błąd zapisu')
      return orig.call(this, k, v)
    }
  })
  await page.locator('input.field-input').first().fill('99-404')
  await expect(page.getByText('NIE ZAPISANO')).toBeVisible()
  await expect(page.getByText(/Zapisano/)).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('Zapis raportu nie powiódł się')
  // Na dysku nadal stara wersja.
  expect((await readReport(page, 'r_k4')).header.projectNumber).toBe('99-100')
})

test('K4: import z nieudanym zapisem zgłasza błąd, nie „Zaimportowano" (v1.9)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_k4i')])
  await page.goto('/#/service/r_k4i')
  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Przenieś na inne urządzenie/ }).click()
  const pdfPath = await (await dl).path()

  // Drugie urządzenie bez tego raportu, na którym zapis do pamięci pada.
  await page.goto('/#/reports')
  await page.evaluate(() => { sessionStorage.setItem('k4i.gone', '1') })
  await page.addInitScript(() => {
    if (sessionStorage.getItem('k4i.gone')) localStorage.removeItem('suresolutions.report.v2:r_k4i')
  })
  await page.reload()
  await page.evaluate(() => {
    const orig = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
      if (String(k).startsWith('suresolutions.report.v2:')) throw new Error('symulowany błąd zapisu')
      return orig.call(this, k, v)
    }
  })
  await page.locator('input[type="file"]').first().setInputFiles(pdfPath)
  await page.getByRole('button', { name: 'Importuj' }).click({ timeout: 30_000 })
  await expect(page.getByText('Błąd importu')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/Nie zapisano 1 z 1/)).toBeVisible()
  await expect(page.getByText('Import zakończony')).toHaveCount(0)
})

test('W1: backup anulowany w oknie udostępniania nie stempluje „ostatniego backupu" (v1.9)', async ({ page }) => {
  await page.addInitScript(() => {
    window.__shareMode = 'abort'
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    Object.defineProperty(navigator, 'share', {
      value: () => window.__shareMode === 'abort'
        ? Promise.reject(new DOMException('Share canceled', 'AbortError'))
        : Promise.resolve(),
      configurable: true,
    })
  })
  await seedReports(page, [serviceReport('r_w1')])
  await page.goto('/#/reports')
  const lastBackup = () => page.evaluate(() => localStorage.getItem('suresolutions.lastBackupAt'))

  await page.getByRole('button', { name: 'Narzędzia archiwum' }).click()
  await page.getByRole('menuitem', { name: /Backup wszystkich/ }).click()
  await expect(page.getByText('Backup anulowany')).toBeVisible({ timeout: 30_000 })
  expect(await lastBackup()).toBeNull()

  // Udane udostępnienie → znacznik jest.
  await page.evaluate(() => { window.__shareMode = 'ok' })
  await page.getByRole('button', { name: 'Narzędzia archiwum' }).click()
  await page.getByRole('menuitem', { name: /Backup wszystkich/ }).click()
  await expect.poll(lastBackup, { timeout: 30_000 }).not.toBeNull()
})

test('W2: usuwanie zbiorcze nie rusza zaznaczonych raportów ukrytych filtrem (v1.9)', async ({ page }) => {
  await seedReports(page, [
    serviceReport('r_w2a', { header: { ...serviceReport('x').header, reportNumber: 'RPT-ALFA', projectName: 'Alfa' } }),
    serviceReport('r_w2b', { header: { ...serviceReport('x').header, reportNumber: 'RPT-BETA', projectName: 'Beta' } }),
  ])
  await page.goto('/#/reports')
  await page.getByRole('button', { name: 'Narzędzia archiwum' }).click()
  await page.getByRole('menuitem', { name: /Zaznacz wiele/ }).click()
  await page.getByRole('button', { name: 'Zaznacz wszystkie' }).click()
  await expect(page.getByText(/2\s*zazn\./)).toBeVisible()

  // Wyszukiwanie zawęża listę do jednego raportu → licznik też.
  await page.locator('input[inputmode="search"]').fill('Alfa')
  await expect(page.getByText(/1\s*zazn\./)).toBeVisible()

  await page.getByRole('button', { name: /🗑 Usuń/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń (1)' }).click()
  await expect.poll(async () => (await allReports(page)).map((r) => r.id)).toEqual(['r_w2b'])
})

// ============================ Partia 2 (v1.10): PDF i data ============================

// Zapis PDF z ominięciem ewentualnego modala walidacji („Pobierz mimo to").
const savePdf = async (page) => {
  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Zapisz PDF/ }).click()
  const force = page.getByRole('button', { name: 'Pobierz mimo to' })
  await Promise.race([dl, force.click({ timeout: 120_000 }).catch(() => {})])
  return dl
}
const pdfText = async (download) => {
  const parser = new PDFParse({ data: new Uint8Array(await fs.readFile(await download.path())) })
  const { text } = await parser.getText()
  await parser.destroy()
  return text
}

test.describe('L1: data lokalna, nie UTC', () => {
  test.use({ timezoneId: 'Europe/Warsaw' })
  test('L1: raport założony o 00:30 dostaje dzisiejszą datę, nie wczorajszą (v1.10)', async ({ page }) => {
    // 00:30 czasu polskiego 1 grudnia = 23:30 UTC 30 listopada.
    await page.clock.install({ time: new Date('2026-11-30T23:30:00Z') })
    await page.goto('/#/service')
    await page.locator('input.field-input').first().fill('99-555')
    await expect.poll(async () => (await allReports(page)).length, { timeout: 10_000 }).toBe(1)
    const [r] = await allReports(page)
    expect(r.header.date).toBe('2026-12-01')
    expect(r.header.reportNumber).toContain('2026-12-01')
  })
})

test('P1: PDF dekoduje oryginały zdjęć po kolei, nie wszystkie naraz (v1.10)', async ({ page }) => {
  // Licznik żywych object URL-i obrazów = ile oryginałów dekoduje się naraz.
  await page.addInitScript(() => {
    const live = new Set()
    window.__decode = { max: 0 }
    const create = URL.createObjectURL.bind(URL)
    const revoke = URL.revokeObjectURL.bind(URL)
    URL.createObjectURL = (obj) => {
      const u = create(obj)
      if (obj && typeof obj.type === 'string' && obj.type.startsWith('image/')) {
        live.add(u)
        window.__decode.max = Math.max(window.__decode.max, live.size)
      }
      return u
    }
    URL.revokeObjectURL = (u) => { live.delete(u); revoke(u) }
  })
  await seedReports(page, [serviceReport('r_p1')])
  const jpg = (c) => sharp({ create: { width: 1600, height: 1200, channels: 3, background: c } }).jpeg().toBuffer()
  const files = await Promise.all([
    { r: 200, g: 40, b: 40 }, { r: 40, g: 200, b: 40 }, { r: 40, g: 40, b: 200 }, { r: 200, g: 200, b: 40 },
  ].map(async (c, i) => ({ name: `p${i}.jpg`, mimeType: 'image/jpeg', buffer: await jpg(c) })))

  await page.goto('/#/service/r_p1')
  await page.locator('input[type="file"][multiple]').first().setInputFiles(files)
  await expect.poll(async () => (await readReport(page, 'r_p1')).actions[0].media.length, { timeout: 60_000 }).toBe(4)
  // Pusty cache 'medium' = pierwszy PDF, najgorszy przypadek dla pamięci.
  await idb(page, 'clear', { store: 'medium' })
  await page.evaluate(() => { window.__decode.max = 0 })

  const text = await pdfText(await savePdf(page))
  expect(text).toMatch(/Zdjęcie 4/)
  expect(await page.evaluate(() => window.__decode.max)).toBe(1)
})

test('P2: zły plik w partii nie gubi pozostałych zdjęć (v1.10)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_p2')])
  const ok = await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 60, g: 160, b: 60 } } }).jpeg().toBuffer()
  await page.goto('/#/service/r_p2')
  await page.locator('input[type="file"][multiple]').first().setInputFiles([
    { name: 'dobre1.jpg', mimeType: 'image/jpeg', buffer: ok },
    { name: 'zepsute.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('to nie jest obraz') },
    { name: 'dobre2.jpg', mimeType: 'image/jpeg', buffer: ok },
  ])
  await expect(page.getByText(/Nie udało się dodać \(1\): zepsute\.jpg/)).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => (await readReport(page, 'r_p2')).actions[0].media.map((m) => m.filename))
    .toEqual(['dobre1.jpg', 'dobre2.jpg'])
  const media = (await readReport(page, 'r_p2')).actions[0].media
  // Nieudany plik nie zostawia sieroty w magazynie oryginałów.
  const originals = await idb(page, 'keys', { store: 'originals' })
  expect(originals.sort()).toEqual(media.map((m) => m.originalId).sort())
})

test('P3+P4: brakujące zdjęcie ostrzega, znaki spoza fontu nie dają krzaków (v1.10)', async ({ page }) => {
  const jpg = await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 30, g: 110, b: 180 } } }).jpeg().toBuffer()
  const dataUrl = 'data:image/jpeg;base64,' + jpg.toString('base64')
  await seedReports(page, [serviceReport('r_p34', {
    actions: [{
      id: 'a1',
      description: 'Wymiana pasa ✓ OK 👍 → dalej 中',
      media: [
        { id: 'm1', kind: 'image', photoId: 'brak_p', originalId: 'brak_o', filename: 'x.jpg', description: '' },
        { id: 'm2', kind: 'image', photoId: 'p2', dataUrl, filename: 'y.jpg', description: '' },
      ],
    }],
  })])
  await page.goto('/#/service/r_p34')
  const text = await pdfText(await savePdf(page))
  // P4: emoji usunięte, strzałka i ptaszek zamienione na ASCII; znak spoza
  // fontu i spoza listy zamienników → „?" (dowód, że filtr widzi mapę fontu — audyt Z10).
  expect(text).toContain('Wymiana pasa OK OK -> dalej ?')
  expect(text).not.toMatch(/[👍→✓中]/u)
  // P3: zdjęcie, którego nie ma na urządzeniu, nie znika po cichu.
  await expect(page.getByText(/1 zdjęcia nie ma na tym urządzeniu/)).toBeVisible()
  // Audyt Z5/Z6: numeracja załącznika po pełnej liście (jak ZIP), brak widoczny w PDF-ie.
  expect(text).toMatch(/Zdjęcie 1 \/ 2[^\n]*niedostępne w tej kopii raportu/)
  expect(text).toMatch(/Zdjęcie 2 \/ 2/)
})

test('P8+P6: sam PDF nie odsyła do paczki ZIP, długa nazwa pliku nie miażdży kolumn (v1.18)', async ({ page }) => {
  const desc = 'Test podajnika przy pelnym obciazeniu linii produkcyjnej numer trzy po regulacji'
  await seedReports(page, [{
    id: 'r_p8', type: 'commissioning', status: 'draft', schemaVersion: 4,
    createdAt: '2026-12-01T08:00:00.000Z', updatedAt: '2026-12-01T08:00:00.000Z',
    header: { reportNumber: 'URU-25-301-2026-12-01', projectNumber: '25-301', projectName: 'Linia', machineName: 'Prasa', date: '2026-12-01', author: 'Jan' },
    phase: 'finished', manual: true,
    sessionStartAt: '2026-12-01T08:00:00.000Z', sessionEndAt: '2026-12-01T10:00:00.000Z',
    activeStop: null, stops: [], observations: [], conclusions: [],
    generalMedia: [{ id: 'v1', kind: 'video', videoId: 'brak_v', filename: 'IMG_0001.MOV', mimeType: 'video/mp4', description: desc }],
  }])
  await page.goto('/#/commissioning/r_p8')
  const text = await pdfText(await savePdf(page))
  // P8: sam PDF (mail, Teams) nie każe szukać paczki ZIP ani klikać nazw.
  expect(text).toContain('pliki są przekazywane osobno')
  expect(text).not.toMatch(/paczce ZIP|Kliknij nazwę/)
  // P6: nazwa pliku (~110 znaków bez spacji) nie zabiera kolumnom szerokości —
  // przedtem „Dokumentacja ogólna" i opis łamały się litera po literze.
  expect(text).toMatch(/Dokumentacja\s+ogólna/)
  expect(text).toContain('Test podajnika przy pelnym obciazeniu')
  expect(text.replace(/\s+/g, '')).toContain('01_Dokumentacja-ogolna__Test-podajnika-przy-pelnym')

  // W paczce ZIP PDF zachowuje notatkę o folderze wideo/.
  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Zapisz ZIP/ }).click()
  const force = page.getByRole('button', { name: 'Pobierz mimo to' })
  await Promise.race([dl, force.click({ timeout: 120_000 }).catch(() => {})])
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(await fs.readFile(await (await dl).path()))
  const pdfName = Object.keys(zip.files).find((n) => n.endsWith('.pdf'))
  const parser = new PDFParse({ data: await zip.file(pdfName).async('uint8array') })
  const { text: zipText } = await parser.getText()
  await parser.destroy()
  expect(zipText).toMatch(/paczce ZIP w folderze\s+wideo\//)
})

test('P5: adnotacja na zdjęciu 48 MP mieści się w limicie canvasu iOS, nieudany zapis nie zamyka edytora (v1.19)', async ({ page }) => {
  test.setTimeout(240_000)
  const IOS_MAX = 16_777_216
  // Seed tylko raz w tej karcie — krok 3 przeładowuje stronę z podmienionym raportem.
  await page.addInitScript((r) => {
    if (sessionStorage.getItem('p5.seeded')) return
    localStorage.setItem('suresolutions.report.v2:' + r.id, JSON.stringify(r))
    sessionStorage.setItem('p5.seeded', '1')
  }, serviceReport('r_p5'))
  // 8064×6048 = 48,8 MP — iPhone Pro w trybie 48 MP.
  const big = await sharp({ create: { width: 8064, height: 6048, channels: 3, background: { r: 90, g: 140, b: 200 } } }).jpeg({ quality: 40 }).toBuffer()
  await page.goto('/#/service/r_p5')
  await page.locator('input[type="file"][multiple]').first().setInputFiles({ name: 'duze.jpg', mimeType: 'image/jpeg', buffer: big })
  const edit = page.getByRole('button', { name: 'Edytuj zdjęcie (adnotacje)' })
  await expect(edit).toBeVisible({ timeout: 90_000 })
  await expect.poll(async () => !!firstImage(await readReport(page, 'r_p5'))?.originalId, { timeout: 60_000 }).toBe(true)
  const { originalId } = firstImage(await readReport(page, 'r_p5'))
  // Kopia oryginału 48 MP — posłuży niżej jako baza „sprzed v1.19”.
  await idb(page, 'copy', { store: 'originals', from: originalId, to: 'p5_big48' })

  const save = page.getByRole('button', { name: 'Zapisz', exact: true })
  const openEditor = async () => {
    await edit.click()
    await expect(save).toBeVisible({ timeout: 60_000 })
    await expect(page.getByText('Adnotacje', { exact: true })).toBeVisible()
  }
  await openEditor()
  const canvas = page.locator('.fixed.inset-0 canvas').first()
  const b = await canvas.boundingBox()
  await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.6, { steps: 8 })
  await page.mouse.up()

  // 1) toBlob → null, jak iOS przy za dużym canvasie: komunikat, edytor zostaje otwarty.
  await page.evaluate(() => {
    window.__p5ToBlob = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (cb) { setTimeout(() => cb(null), 0) }
  })
  await save.click()
  await expect(page.getByText(/Nie udało się zapisać zdjęcia z adnotacjami/)).toBeVisible()
  await expect(save).toBeVisible()

  // 2) Zapis działa i wszystko, co zapisano, mieści się w limicie iOS.
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = window.__p5ToBlob })
  await save.click()
  await expect(save).toHaveCount(0, { timeout: 60_000 })
  await expect.poll(async () => (firstImage(await readReport(page, 'r_p5'))?.shapes || []).length).toBe(1)
  const item = firstImage(await readReport(page, 'r_p5'))
  // v1.33 (A15): nowa wersja ma nowe id — oryginał 48 MP idzie do kolejki kasowania.
  const flat = await idb(page, 'dims', { store: 'originals', key: item.originalId })
  const base = await idb(page, 'dims', { store: 'originals', key: item.editBaseId })
  expect(flat.w * flat.h).toBeLessThanOrEqual(IOS_MAX)
  expect(flat.w).toBeGreaterThan(4000) // pomniejszone, nie miniatura
  expect(base).toEqual(flat) // czysta baza w tym samym układzie co kształty
  const s = item.shapes[0]
  expect(s.x1).toBeGreaterThan(0)
  expect(s.x2).toBeGreaterThan(s.x1 + 100)
  expect(s.x2).toBeLessThan(base.w)
  expect(s.y2).toBeLessThan(base.h)

  // 3) Kształty zapisane na bazie 48 MP (np. z komputera przed v1.19) przechodzą
  //    w układ pomniejszonej bazy — po ponownym zapisie leżą tam, gdzie były.
  const up = 8064 / base.w, upY = 6048 / base.h
  await page.evaluate(({ id, sx, sy }) => {
    const k = 'suresolutions.report.v2:' + id
    const r = JSON.parse(localStorage.getItem(k))
    const m = r.actions[0].media.find((x) => x.kind === 'image')
    m.editBaseId = 'p5_big48'
    m.shapes = m.shapes.map((q) => ({ ...q, x1: q.x1 * sx, y1: q.y1 * sy, x2: q.x2 * sx, y2: q.y2 * sy, w: q.w * Math.sqrt(sx * sy) }))
    delete m.shapesSize // pozycja sprzed v1.31 nie ma układu kształtów (B1)
    localStorage.setItem(k, JSON.stringify(r))
  }, { id: 'r_p5', sx: up, sy: upY })
  await page.reload()
  await openEditor()
  await save.click()
  await expect(save).toHaveCount(0, { timeout: 60_000 })
  // Zapis raportu idzie z opóźnieniem — czekamy, aż kształty zejdą z układu 48 MP.
  await expect.poll(async () => firstImage(await readReport(page, 'r_p5')).shapes[0].x2, { timeout: 30_000 }).toBeLessThan(base.w)
  // v1.33 (A15): pomniejszona baza pod nowym id zamiast podmiany 'p5_big48' w miejscu.
  const newBase = firstImage(await readReport(page, 'r_p5')).editBaseId
  expect(newBase).not.toBe('p5_big48')
  const big48 = await idb(page, 'dims', { store: 'originals', key: newBase })
  expect(big48.w * big48.h).toBeLessThanOrEqual(IOS_MAX)
  const again = firstImage(await readReport(page, 'r_p5')).shapes[0]
  for (const f of ['x1', 'y1', 'x2', 'y2']) expect(Math.abs(again[f] - s[f])).toBeLessThan(2)
  expect(Math.abs(again.w - s.w)).toBeLessThan(0.1)
})

test('W6: przejście apki w tło zapisuje oczekującą zmianę od razu (v1.10)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_w6')])
  await page.goto('/#/service/r_w6')
  await expect(page.locator('input.field-input').first()).toBeVisible()
  // Wpis i schowanie apki w ~50 ms — przed końcem debounce (300 ms). Bez
  // zapisu przy visibilitychange ta zmiana by przepadła (iOS zabija PWA w tle).
  const saved = await page.evaluate(async () => {
    const el = document.querySelector('input.field-input')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '77-777')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    await new Promise((r) => setTimeout(r, 50))
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    return JSON.parse(localStorage.getItem('suresolutions.report.v2:r_w6')).header.projectNumber
  })
  expect(saved).toBe('77-777')
})

// =====================================================================
// Audyt diffu v1.9+v1.10 (Codex, 2026-11-30) — poprawki v1.11, Z1–Z4.
// =====================================================================

// Zapis raportów zaczyna padać, gdy w sessionStorage jest flaga (np. pełna pamięć).
const failReportWritesWhen = (page, flag) => page.addInitScript((f) => {
  const orig = Storage.prototype.setItem
  Storage.prototype.setItem = function (k, v) {
    if (sessionStorage.getItem(f) && String(k).startsWith('suresolutions.report.v2:')) {
      throw new Error('symulowany błąd zapisu')
    }
    return orig.call(this, k, v)
  }
}, flag)

// Sprzątanie mediów przy starcie odpala dopiero po `ms` (zamiast w bezczynności).
const delayStartupGc = (page, ms) => page.addInitScript((d) => {
  window.requestIdleCallback = (fn) => setTimeout(fn, d)
  window.cancelIdleCallback = (h) => clearTimeout(h)
}, ms)

test('Z1: „Nadpisz" nie podmienia zdjęcia wspólnego z innym raportem (v1.11)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_z1')])
  const jpg = await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 30, g: 160, b: 60 } } }).jpeg().toBuffer()
  await page.goto('/#/service/r_z1')
  await page.locator('input[type="file"][multiple]').first().setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: jpg })
  await expect(page.getByRole('button', { name: 'Usuń zdjęcie' })).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => !!firstImage(await readReport(page, 'r_z1'))).toBe(true)
  const img = firstImage(await readReport(page, 'r_z1'))

  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Przenieś na inne urządzenie/ }).click()
  const pdfPath = await (await dl).path()

  // Stan sprzed v1.9: inny raport dzieli id zdjęcia i ma pod nim INNĄ treść.
  await page.goto('/#/reports')
  await page.evaluate((m) => {
    const r = JSON.parse(localStorage.getItem('suresolutions.report.v2:r_z1'))
    localStorage.setItem('suresolutions.report.v2:r_inny', JSON.stringify({
      ...r, id: 'r_inny', header: { ...r.header, reportNumber: 'RPT-inny' },
      actions: [{ id: 'a1', description: 'Inny', media: [m] }],
    }))
  }, img)
  await idb(page, 'put', { store: 'images', entries: [[img.photoId, 'LOKALNE']] })
  await page.reload()

  await page.locator('input[type="file"]').first().setInputFiles(pdfPath)
  await page.getByRole('button', { name: /Nadpisz/ }).first().click({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Importuj' }).click()
  await expect(page.getByText('Import zakończony')).toBeVisible({ timeout: 30_000 })

  // Zdjęcie innego raportu nietknięte; nadpisany raport dostał własne id.
  expect(await idb(page, 'size', { store: 'images', key: img.photoId })).toBe('LOKALNE'.length)
  const after = firstImage(await readReport(page, 'r_z1'))
  expect(after.photoId).not.toBe(img.photoId)
  expect(await idb(page, 'keys', { store: 'images' })).toContain(after.photoId)
  expect(firstImage(await readReport(page, 'r_inny')).photoId).toBe(img.photoId)
})

test('Z2: sprzątanie nie kasuje zdjęć, gdy zapis raportu padł (v1.11)', async ({ page }) => {
  const day = 24 * 60 * 60 * 1000
  const oldP = `p_${(Date.now() - 30 * day).toString(36)}_z2000001`
  await seedReports(page, [serviceReport('r_z2', { actions: [
    { id: 'a1', description: 'Zostaje', media: [] },
    { id: 'a2', description: 'Ze zdjęciem', media: [{ id: 'm1', kind: 'image', photoId: oldP, filename: 'x.jpg', description: '' }] },
  ] })])
  await delayStartupGc(page, 6000)
  await failReportWritesWhen(page, 'z2.fail')
  const gc = page.waitForEvent('console', { predicate: (m) => m.text().includes('[GC]'), timeout: 30_000 })
  await page.goto('/#/service/r_z2')
  await idb(page, 'put', { store: 'images', entries: [[oldP, 'x']] })

  // Usunięcie czynności ze zdjęciem przy pełnej pamięci: na dysku zostaje
  // wersja ze zdjęciem, w RAM — bez. GC nie może brać referencji z RAM.
  await page.evaluate(() => sessionStorage.setItem('z2.fail', '1'))
  await page.getByRole('button', { name: 'Usuń czynność' }).nth(1).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń' }).click()
  await expect(page.getByText('NIE ZAPISANO')).toBeVisible()

  expect((await gc).text()).toContain('pominięte')
  expect(await idb(page, 'keys', { store: 'images' })).toContain(oldP)
  // Na dysku nadal wersja ze zdjęciem — i zdjęcie wciąż jest w IndexedDB.
  expect((await readReport(page, 'r_z2')).actions[1].media[0].photoId).toBe(oldP)
})

test('Z3: sprzątanie wstrzymuje się, gdy trwa import mediów (v1.11)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_z3')])
  const jpg = await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 90, g: 30, b: 160 } } }).jpeg().toBuffer()
  await page.goto('/#/service/r_z3')
  await page.locator('input[type="file"][multiple]').first().setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: jpg })
  await expect(page.getByRole('button', { name: 'Usuń zdjęcie' })).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => !!firstImage(await readReport(page, 'r_z3'))).toBe(true)
  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Przenieś na inne urządzenie/ }).click()
  const pdfPath = await (await dl).path()

  // Drugie urządzenie: inny raport (żeby GC w ogóle ruszył), import wolny —
  // odczyt zdjęcia z paczki trwa 8 s, a GC startuje po 4 s, w trakcie importu.
  await page.goto('/#/reports')
  await page.evaluate(() => {
    sessionStorage.setItem('z3.second', '1')
    localStorage.removeItem('suresolutions.report.v2:r_z3')
  })
  await seedReports(page, [serviceReport('r_inny3')])
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('z3.second')) return
    localStorage.removeItem('suresolutions.report.v2:r_z3')   // seed z początku testu
    const orig = FileReader.prototype.readAsDataURL
    FileReader.prototype.readAsDataURL = function (b) { setTimeout(() => orig.call(this, b), 8000) }
  })
  await delayStartupGc(page, 4000)
  const gc = page.waitForEvent('console', { predicate: (m) => m.text().includes('[GC]'), timeout: 30_000 })
  await page.reload()
  await page.locator('input[type="file"]').first().setInputFiles(pdfPath)
  await page.getByRole('button', { name: 'Importuj' }).click({ timeout: 30_000 })
  expect((await gc).text()).toContain('zapis mediów w toku')
  await expect(page.getByText('Import zakończony')).toBeVisible({ timeout: 30_000 })
})

test('Z4: przeładowanie po nieudanym zapisie pyta, zamiast kasować zmiany (v1.11)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_z4')])
  await failReportWritesWhen(page, 'z4.fail')
  await page.goto('/#/service/r_z4')
  const field = page.locator('input.field-input').first()
  await expect(field).toBeVisible()
  await page.evaluate(() => sessionStorage.setItem('z4.fail', '1'))
  await field.fill('99-404')
  await expect(page.getByText('NIE ZAPISANO')).toBeVisible()

  // „Wymuś odświeżenie" → pytanie o niezapisane zmiany; „Anuluj" = bez przeładowania.
  let asked = ''
  page.once('dialog', (d) => { asked = d.message(); d.dismiss() })
  // Baner błędu zapisu przykrywa nagłówek — klik zdarzeniem, jak po zamknięciu banera.
  await page.getByRole('button', { name: 'Sprawdź aktualizacje' }).dispatchEvent('click')
  await page.getByRole('dialog').getByRole('button', { name: 'Wymuś odświeżenie' }).click({ timeout: 30_000 })
  await expect.poll(() => asked).toContain('NIE udało się zapisać')
  await page.waitForTimeout(500)
  await expect(field).toHaveValue('99-404')
})

// =====================================================================
// Partia 3 (v1.12): import i reguły — W3–W5, L2–L8
// =====================================================================

// Paczka .suresync zbudowana w teście (bez mediów) — format jak w syncPackage.js.
const makePackage = async (content, bundleType = 'all-reports') => {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  zip.file('manifest.json', JSON.stringify({ format: 'suresync-v1', bundleType, mediaProfile: 'full', exportedAt: '2026-11-30T10:00:00.000Z' }))
  zip.file(bundleType === 'single-report' ? 'report.json' : 'reports.json', typeof content === 'string' ? content : JSON.stringify(content))
  return { name: 'test.suresync', mimeType: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }) }
}

const importFile = async (page, file) => {
  await page.goto('/#/reports')
  await page.locator('input[type="file"]').first().setInputFiles(file)
}

test('W3: import starego backupu migruje pola, nie tylko stempluje wersję (v1.12)', async ({ page }) => {
  const old = serviceReport('r_w3', {
    schemaVersion: 1,
    observations: 'Luz na łożysku',
    recommendations: 'Wymienić pasek',
    visit: { arrival: '08:00', departure: '12:00', client: 'Klient Łódź', location: 'Hala 2' },
    header: { reportNumber: 'RPT-w3', projectNumber: '99-300', projectName: 'Stary', machineName: 'Prasa', date: '2026-01-10', author: 'Jan' },
  })
  await importFile(page, await makePackage([old]))
  await page.getByRole('button', { name: 'Importuj' }).click({ timeout: 30_000 })
  await expect(page.getByText('Import zakończony')).toBeVisible({ timeout: 30_000 })
  const saved = await readReport(page, 'r_w3')
  expect(saved.schemaVersion).toBe(4)
  expect(Array.isArray(saved.observations)).toBe(true)
  expect(saved.observations[0].text).toBe('Luz na łożysku')
  expect(saved.recommendations[0].text).toBe('Wymienić pasek')
  expect(saved.header.client).toBe('Klient Łódź')
  expect(saved.header.location).toBe('Hala 2')
  expect(saved.visit.client).toBeUndefined()
})

test('W4: import zachowuje czas edycji; ponowny import tego samego pliku nie robi kopii (v1.12)', async ({ page }) => {
  const r = serviceReport('r_w4', { updatedAt: '2026-11-02T09:15:00.000Z' })
  const file = await makePackage([r])
  for (let i = 0; i < 2; i++) {
    await importFile(page, file)
    await page.getByRole('button', { name: 'Importuj' }).click({ timeout: 30_000 })
    await expect(page.getByText('Import zakończony')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: 'OK' }).click()
  }
  const all = await allReports(page)
  expect(all).toHaveLength(1)
  expect(all[0].updatedAt).toBe('2026-11-02T09:15:00.000Z')
  expect(all[0].header.reportNumber).not.toContain('(kopia)')
})

test('W5: uszkodzona albo niepoprawna paczka daje czytelny błąd i nie zapisuje nic (v1.12)', async ({ page }) => {
  const expectError = async (file, text) => {
    await importFile(page, file)
    await expect(page.getByText(text)).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(/Unexpected token|is not valid JSON/)).toHaveCount(0)
    expect(await allReports(page)).toHaveLength(0)
  }
  await expectError(await makePackage('[{"id":"r_w5", "type": "serv'), /nie jest prawidłowym JSON-em/)
  // Drugi raport bez id — pierwszy, poprawny, też nie trafia do bazy.
  await expectError(await makePackage([serviceReport('r_w5a'), { type: 'service' }]), /nie ma identyfikatora/)
  await expectError(await makePackage([serviceReport('r_w5b', { type: 'nieznany' })]), /nieznany typ raportu/)
  await expectError(await makePackage([serviceReport('r_w5c', { schemaVersion: 99 })]), /nowszej wersji aplikacji/)
})

test('L4: „Oznacz ukończony" i mail blokują braki krytyczne, bez „mimo to" (v1.12)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_l4', { receivedBy: '', visit: { arrival: '08:00', departure: '' } })])
  await page.goto('/#/service/r_l4')
  await page.getByRole('button', { name: /Oznacz ukończony/ }).click()
  await expect(page.getByText('Nie można ukończyć raportu')).toBeVisible()
  await expect(page.getByText(/Godzina odjazdu/).last()).toBeVisible()
  await expect(page.getByText(/Odbiór prac — kto odebrał/)).toBeVisible()
  await expect(page.getByRole('button', { name: /mimo to/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Zamknij' }).click()
  await page.getByRole('button', { name: /Wyślij mailem/ }).click()
  await expect(page.getByText('Nie można wysłać raportu')).toBeVisible()
  await page.getByRole('button', { name: 'Zamknij' }).click()
  expect((await readReport(page, 'r_l4')).status).toBe('draft')
})

test('L5: drugi raport tego samego typu, projektu i dnia dostaje licznik w numerze (v1.12)', async ({ page }) => {
  const d = new Date()
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  await seedReports(page, [serviceReport('r_l5', {
    header: { reportNumber: `RPT-99-500-${today}`, projectNumber: '99-500', projectName: 'P', machineName: 'M', date: today, author: 'Jan', client: 'K', location: 'H' },
  })])
  await page.goto('/#/service')
  await page.locator('input.field-input').first().fill('99-500')
  await expect.poll(async () => (await allReports(page)).find((r) => r.id !== 'r_l5')?.header?.reportNumber)
    .toBe(`RPT-99-500-${today}-2`)
  // Pierwszy raport po otwarciu zachowuje swój numer (sam ze sobą nie koliduje).
  expect((await readReport(page, 'r_l5')).header.reportNumber).toBe(`RPT-99-500-${today}`)
})

test('L6: wyszukiwarka znajduje „Łódź" po wpisaniu „lodz" (v1.12)', async ({ page }) => {
  await seedReports(page, [
    serviceReport('r_l6', { header: { reportNumber: 'RPT-l6', projectNumber: '99-600', projectName: 'Linia', machineName: 'M', date: '2026-11-30', author: 'Łukasz', client: 'Zakład Łódź', location: 'Hala' } }),
    serviceReport('r_l6b', { header: { reportNumber: 'RPT-inny', projectNumber: '99-601', projectName: 'Inna', machineName: 'M', date: '2026-11-30', author: 'Jan', client: 'Kraków', location: 'Hala' } }),
  ])
  await page.goto('/#/reports')
  for (const q of ['lodz', 'lukasz']) {
    await page.getByPlaceholder(/Szukaj/).fill(q)
    await expect(page.getByText('RPT-inny')).toHaveCount(0)
    await expect(page.getByText('RPT-l6').first()).toBeVisible()
  }
})

test('L7: „Wyślij mailem" bez udostępniania plików wymaga potwierdzenia załącznika (v1.12)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_l7')])
  await page.goto('/#/service/r_l7')
  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Wyślij mailem/ }).click()
  const force = page.getByRole('button', { name: 'Pobierz mimo to' })
  if (await force.isVisible({ timeout: 2000 }).catch(() => false)) await force.click()
  await dl
  await expect(page.getByText('Załącz PDF ręcznie')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/NIE dołączy go sama/)).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Anuluj' }).click()
})

test('L3+L8: zamienione godziny ostrzegają, km z przecinkiem trafiają do raportu (v1.12)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_l38', { visit: { arrival: '16:00', departure: '08:00', travelKm: '' } })])
  await page.goto('/#/service/r_l38')
  await expect(page.getByText(/Wizyta dłuższa niż 14 h/)).toBeVisible()
  const km = page.locator('#visit-travel-km')
  await km.fill('12,5')
  await expect(page.getByText('12,5 km').first()).toBeVisible()
  await km.fill('-40')
  await expect(km).toHaveValue('40')
  await expect.poll(async () => (await readReport(page, 'r_l38')).visit.travelKm).toBe('40')
  // Ostrzeżenie trafia też do pytania przed pobraniem PDF-a.
  await page.getByRole('button', { name: /Zapisz PDF/ }).click()
  await expect(page.getByRole('dialog').getByText(/Czas wizyty 16 h 0 min — czy przyjazd/)).toBeVisible()
})

test('L2: uruchomienie przez północ — korekta godziny i daty zachowuje koniec następnego dnia (v1.12)', async ({ page }) => {
  const night = {
    id: 'r_l2', type: 'commissioning', status: 'draft', schemaVersion: 4,
    createdAt: '2026-11-20T20:00:00.000Z', updatedAt: '2026-11-20T20:00:00.000Z',
    header: { reportNumber: 'URU-25-300-2026-11-20', projectNumber: '25-300', projectName: 'Linia', machineName: 'Prasa', date: '2026-11-20', author: 'Jan' },
    phase: 'finished', manual: true,
    sessionStartAt: new Date('2026-11-20T22:00:00').toISOString(),
    sessionEndAt: new Date('2026-11-21T02:00:00').toISOString(),
    activeStop: null, stops: [], observations: [], conclusions: [], generalMedia: [],
  }
  await seedReports(page, [night])
  await page.goto('/#/commissioning/r_l2')
  const nextDay = page.getByRole('checkbox', { name: /następnego dnia/ })
  await expect(nextDay).toBeChecked()
  await expect(page.getByText('04:00:00').first()).toBeVisible()

  const localDate = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const endDay = async () => page.evaluate(() => JSON.parse(localStorage.getItem('suresolutions.report.v2:r_l2')).sessionEndAt)

  // Korekta godziny końca — koniec zostaje w następnym dniu (v1.11: „0 h").
  await page.locator('#sess-end').fill('03:30')
  await expect.poll(async () => localDate(await endDay())).toBe('2026-11-21')
  await expect(page.getByText('05:30:00').first()).toBeVisible()

  // Zmiana daty przenosi zmianę nocną w całości.
  await page.locator('#sess-date').fill('2026-11-24')
  await expect.poll(async () => localDate(await endDay())).toBe('2026-11-25')
  await expect(page.getByText('05:30:00').first()).toBeVisible()

  // Odznaczenie → koniec w dniu startu, czyli przed startem: ostrzeżenie.
  await nextDay.uncheck()
  await expect(page.getByText(/zaznacz „następnego dnia"/)).toBeVisible()
})

// =====================================================================
// v1.13 — poprawki z audytu diffu v1.12 (A1–A8). Każdy test pada na v1.12.
// =====================================================================

const localDay = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const nightReport = (id, extra = {}) => ({
  id, type: 'commissioning', status: 'draft', schemaVersion: 4,
  createdAt: '2026-11-20T20:00:00.000Z', updatedAt: '2026-11-20T20:00:00.000Z',
  header: { reportNumber: `URU-${id}`, projectNumber: '25-300', projectName: 'Linia', machineName: 'Prasa', date: '2026-11-20', author: 'Jan' },
  phase: 'finished', manual: true,
  sessionStartAt: new Date('2026-11-20T22:00:00').toISOString(),
  sessionEndAt: new Date('2026-11-21T06:00:00').toISOString(),
  activeStop: null, stops: [], observations: [], conclusions: [], generalMedia: [],
  ...extra,
})

test('A1: szybki PDF z listy raportów blokuje braki krytyczne (v1.13)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a1', { receivedBy: '', visit: { arrival: '08:00', departure: '' } })])
  await page.goto('/#/reports')
  let downloaded = false
  page.on('download', () => { downloaded = true })
  await page.getByRole('button', { name: /PDF/ }).first().click()
  await expect(page.getByText(/Odbiór prac — kto odebrał/)).toBeVisible()
  await expect(page.getByRole('button', { name: /mimo to/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Zamknij' }).click()
  await page.waitForTimeout(500)
  expect(downloaded).toBe(false)
})

test('A2: data nagłówka +1 dzień przenosi zmianę nocną w całości (v1.13)', async ({ page }) => {
  // Stan po edycji daty w nagłówku: data D+1, sesja jeszcze na D 22:00 → D+1 06:00.
  await seedReports(page, [nightReport('r_a2', { header: { ...nightReport('x').header, reportNumber: 'URU-a2', date: '2026-11-21' } })])
  await page.goto('/#/commissioning/r_a2')
  await expect.poll(async () => localDay((await readReport(page, 'r_a2')).sessionStartAt)).toBe('2026-11-21')
  const r = await readReport(page, 'r_a2')
  expect(localDay(r.sessionEndAt)).toBe('2026-11-22')
  expect(new Date(r.sessionEndAt) - new Date(r.sessionStartAt)).toBe(8 * 3600_000)
})

test('A3: zatrzymanie o 01:00 w zmianie nocnej ląduje po północy, nie przed startem (v1.13)', async ({ page }) => {
  const at = new Date('2026-11-20T23:00:00').toISOString()
  await seedReports(page, [nightReport('r_a3', {
    stops: [{ id: 's1', startAt: at, endAt: new Date(new Date(at).getTime() + 600_000).toISOString(), durationMs: 600_000, reason: 'Awaria', customReason: '', comment: '', media: [] }],
  })])
  await page.goto('/#/commissioning/r_a3')
  await page.getByRole('button', { name: 'Edytuj zatrzymanie 1' }).click()
  await page.locator('.fixed input[type="time"]').first().fill('01:00')
  await expect.poll(async () => localDay((await readReport(page, 'r_a3')).stops[0].startAt)).toBe('2026-11-21')
  // I z powrotem przed północ — wraca na dzień startu.
  await page.locator('.fixed input[type="time"]').first().fill('23:30')
  await expect.poll(async () => localDay((await readReport(page, 'r_a3')).stops[0].startAt)).toBe('2026-11-20')
})

// L7/A4 (v1.16): „Wyślij mailem" widoczny także tam, gdzie da się udostępniać
// pliki (Edge/Chrome na Windows). Web Share podmieniony w init script —
// `mode` steruje wynikiem navigator.share. Oba testy padają na v1.15
// (przycisk był ukryty przy canShareFiles() = true).
const fakeWebShare = (page, mode) => page.addInitScript((m) => {
  window.__shareCalls = []
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true })
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: async (data) => {
      window.__shareCalls.push((data.files || []).map((f) => `${f.name}|${f.type}`))
      if (m === 'fail') throw new DOMException('Wygasła aktywacja', 'NotAllowedError')
      // 'hang': systemowe okno otwarte, użytkownik jeszcze nie wybrał (v1.32, C1).
      if (m === 'hang') await new Promise(() => {})
    },
  })
}, mode)

const clickMailAndForce = async (page) => {
  await page.getByRole('button', { name: /Wyślij mailem/ }).click()
  const force = page.getByRole('button', { name: 'Pobierz mimo to' })
  if (await force.isVisible({ timeout: 2000 }).catch(() => false)) await force.click()
}

test('L7/A4: z udostępnianiem „Wyślij mailem" jest widoczny i daje PDF jako załącznik (v1.16)', async ({ page }) => {
  await fakeWebShare(page, 'ok')
  await seedReports(page, [serviceReport('r_a4ok')])
  await page.goto('/#/service/r_a4ok')
  await expect(page.getByRole('button', { name: /Udostępnij PDF/ })).toBeVisible()
  let downloaded = false
  page.on('download', () => { downloaded = true })
  await clickMailAndForce(page)
  await expect(page.getByText('Udostępniono')).toBeVisible({ timeout: 120_000 })
  const calls = await page.evaluate(() => window.__shareCalls)
  expect(calls).toHaveLength(1)
  expect(calls[0]).toHaveLength(1)
  expect(calls[0][0]).toMatch(/\.pdf\|application\/pdf$/)
  await expect(page.getByText('Załącz PDF ręcznie')).toHaveCount(0)
  expect(downloaded).toBe(false)
})

test('A4: błąd okna udostępniania w „Wyślij mailem" → pobranie i potwierdzenie załącznika (v1.16)', async ({ page }) => {
  await fakeWebShare(page, 'fail')
  await seedReports(page, [serviceReport('r_a4fail')])
  await page.goto('/#/service/r_a4fail')
  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await clickMailAndForce(page)
  await dl
  await expect(page.getByText('Załącz PDF ręcznie')).toBeVisible({ timeout: 30_000 })
  expect(await page.evaluate(() => window.__shareCalls.length)).toBe(1)
  await page.getByRole('dialog').getByRole('button', { name: 'Anuluj' }).click()
})

test('A5: duplikat numeru sprzed v1.12 nie dostaje „-2" przy edycji nagłówka (v1.13)', async ({ page }) => {
  const h = { reportNumber: 'RPT-99-700-2026-11-30', projectNumber: '99-700', projectName: 'P', machineName: 'M', date: '2026-11-30', author: 'Jan', client: 'K', location: 'H' }
  await seedReports(page, [serviceReport('r_a5a', { header: h }), serviceReport('r_a5b', { header: h })])
  await page.goto('/#/service/r_a5b')
  await page.getByText('Autor').locator('..').locator('input').fill('Anna')
  await expect.poll(async () => (await readReport(page, 'r_a5b')).header.author).toBe('Anna')
  expect((await readReport(page, 'r_a5b')).header.reportNumber).toBe('RPT-99-700-2026-11-30')
})

test('A6: konflikt importu bez czasów edycji — domyślnie kopia, nie pominięcie (v1.13)', async ({ page }) => {
  const { updatedAt: _u, ...local } = serviceReport('r_a6')
  const { updatedAt: _v, ...incoming } = serviceReport('r_a6', { receivedBy: 'Inny odbierający' })
  await seedReports(page, [local])
  await importFile(page, await makePackage([incoming]))
  await expect(page.getByText('(brak czasu edycji)')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Importuj' }).click()
  await expect(page.getByText('Import zakończony')).toBeVisible({ timeout: 30_000 })
  expect(await allReports(page)).toHaveLength(2)
})

test('A7+A8: podpowiedź km z przecinkiem; same spacje nie dają „0 km" (v1.13)', async ({ page }) => {
  await seedReports(page, [
    serviceReport('r_a7', { visit: { arrival: '08:00', departure: '12:00', travelKm: '12,5' } }),
    serviceReport('r_a8', { visit: { arrival: '08:00', departure: '12:00', travelKm: '   ' } }),
  ])
  await page.goto('/#/service/r_a8')
  await expect(page.getByText(/0 km/)).toHaveCount(0)
  await page.locator('#visit-travel-km').focus()
  await expect(page.getByRole('button', { name: '12,5' })).toBeVisible()
})

// =====================================================================
// v1.15: W8 + W9 (przegląd 2026-11-30)
// =====================================================================

test('W8: „Wymuś odświeżenie" bez sieci nie kasuje pamięci aplikacji (v1.15)', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: /Nowy raport/ })).toBeVisible()
  await page.evaluate(() => { window.__w8 = 'ta sama strona' })

  // Całkiem offline: nawet nie sprawdza, od razu czytelny komunikat.
  await page.context().setOffline(true)
  await page.getByRole('button', { name: 'Sprawdź aktualizacje' }).click()
  await expect(page.getByText(/Brak sieci/)).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.context().setOffline(false)

  // „Połączone” Wi-Fi bez internetu: serwer nie odpowiada → nic nie kasujemy.
  await page.evaluate(() => {
    const orig = window.fetch
    window.fetch = (u, o) => String(u).includes('netprobe') ? Promise.reject(new TypeError('Failed to fetch')) : orig(u, o)
    caches.open('w8-probe').then((c) => c.put('/w8-probe', new Response('x')))
  })
  await page.getByRole('button', { name: 'Sprawdź aktualizacje' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Wymuś odświeżenie' }).click({ timeout: 30_000 })
  await expect(page.getByText(/NIE została wyczyszczona/)).toBeVisible()
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => window.__w8)).toBe('ta sama strona')
  expect(await page.evaluate(() => caches.has('w8-probe'))).toBe(true)
})

test('W9: raport z danymi wywołującymi wyjątek daje backup i powrót, nagłówek zostaje (v1.15)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_w9', { actions: 'zepsute' }), serviceReport('r_w9ok')])
  await page.goto('/#/service/r_w9')
  const alert = page.getByRole('alert').filter({ hasText: 'Coś poszło nie tak' })
  await expect(alert).toBeVisible()
  // Siatka per strona: nagłówek aplikacji nadal działa.
  await expect(page.getByRole('button', { name: 'Ustawienia' })).toBeVisible()

  const download = page.waitForEvent('download', { timeout: 30_000 })
  await alert.getByRole('button', { name: /Zapisz kopię/ }).click()
  expect((await download).suggestedFilename()).toMatch(/^backup_raporty-sure_.*\.zip$/)
  await expect(alert.getByText(/Kopia zapisana/)).toBeVisible()

  // Powrót bez przeładowania; zmiana trasy zeruje błąd, zdrowy raport się otwiera.
  await alert.getByRole('button', { name: /Wróć do listy raportów/ }).click()
  await expect(page.getByText('Coś poszło nie tak')).toHaveCount(0)
  await page.goto('/#/service/r_w9ok')
  await expect(page.locator('input.field-input').first()).toBeVisible()
})

// W7 (v1.17): dwie karty z tym samym raportem.
const projectNumberOnDisk = async (page, id) => (await readReport(page, id))?.header?.projectNumber

test('W7: zmiana w drugiej karcie trafia do pierwszej, kolejna edycja jej nie kasuje (v1.17)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_w7a')])
  await page.goto('/#/service/r_w7a')
  const first = page.locator('input.field-input').first()
  await expect(first).toHaveValue('99-100')

  const page2 = await page.context().newPage()
  await page2.addInitScript(() => { try { localStorage.setItem('suresolutions.onboarding.v2.dismissed', '1') } catch {} })
  await page2.goto('/#/service/r_w7a')
  await page2.locator('input.field-input').first().fill('11-111')
  await expect.poll(() => projectNumberOnDisk(page, 'r_w7a')).toBe('11-111')

  // Karta 1 nic nie edytowała → po cichu bierze nowszą wersję, bez banera.
  await expect(first).toHaveValue('11-111')
  await expect(page.getByText(/Wczytano zmiany zapisane w innej karcie/)).toBeVisible()
  await first.fill('22-222')
  await expect.poll(() => projectNumberOnDisk(page, 'r_w7a')).toBe('22-222')
  await expect(page.getByText('Ten raport zmieniono w innej karcie')).toHaveCount(0)
  // …i karta 2 dostaje ją z powrotem.
  await expect(page2.locator('input.field-input').first()).toHaveValue('22-222')
  await page2.close()
})

test('W7: edycja nałożona na zapis z innej karty — baner wyboru, nie ciche nadpisanie (v1.17)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_w7b')])
  await page.goto('/#/service/r_w7b')
  const first = page.locator('input.field-input').first()
  await expect(first).toHaveValue('99-100')
  const banner = page.getByText('Ten raport zmieniono w innej karcie')

  // „Inna karta" zapisuje raport. W tej samej karcie zdarzenie 'storage' nie
  // przychodzi — dokładnie jak w karcie uśpionej w tle, która je przegapiła.
  const otherTabSaves = () => page.evaluate(() => {
    const k = 'suresolutions.report.v2:r_w7b'
    const r = JSON.parse(localStorage.getItem(k))
    r.header.projectName = 'Z innej karty'
    r.updatedAt = new Date(Date.now() + 1000).toISOString()
    localStorage.setItem(k, JSON.stringify(r))
  })

  await otherTabSaves()
  await first.fill('33-333')
  await expect(banner).toBeVisible()
  await expect(page.getByText('NIE ZAPISANO')).toBeVisible()
  let disk = await readReport(page, 'r_w7b')
  expect(disk.header.projectName).toBe('Z innej karty')
  expect(disk.header.projectNumber).toBe('99-100')

  // „Wczytaj wersję z innej karty" → edytor pokazuje tamtą wersję, dysk bez zmian.
  await page.getByRole('button', { name: 'Wczytaj wersję z innej karty' }).click()
  await expect(banner).toHaveCount(0)
  await expect(first).toHaveValue('99-100')
  disk = await readReport(page, 'r_w7b')
  expect(disk.header.projectName).toBe('Z innej karty')

  // Druga runda: „Zachowaj moją wersję" → świadome nadpisanie.
  await otherTabSaves()
  await first.fill('44-444')
  await expect(banner).toBeVisible()
  await page.getByRole('button', { name: 'Zachowaj moją wersję' }).click()
  await expect(banner).toHaveCount(0)
  expect(await projectNumberOnDisk(page, 'r_w7b')).toBe('44-444')
  // Kolejne edycje zapisują się normalnie.
  await first.fill('45-455')
  await expect.poll(() => projectNumberOnDisk(page, 'r_w7b')).toBe('45-455')
})

test('W7: raport usunięty w innej karcie nie wraca bez pytania (v1.17)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_w7c')])
  await page.goto('/#/service/r_w7c')
  const first = page.locator('input.field-input').first()
  await expect(first).toHaveValue('99-100')
  await page.evaluate(() => localStorage.removeItem('suresolutions.report.v2:r_w7c'))
  await first.fill('55-555')
  await expect(page.getByText('Ten raport usunięto w innej karcie')).toBeVisible()
  expect(await readReport(page, 'r_w7c')).toBeNull()
  await page.getByRole('button', { name: 'Przywróć raport z moimi zmianami' }).click()
  expect(await projectNumberOnDisk(page, 'r_w7c')).toBe('55-555')
})

// =====================================================================
// v1.20 — usunięcie zdjęcia kasuje plik dopiero po udanym zapisie raportu.
// =====================================================================

test('removeItem: nieudany zapis nie kasuje pliku zdjęcia; udany kasuje, wspólnego nie (v1.20)', async ({ page }) => {
  // Id bez znacznika czasu → sprzątanie na starcie ich nie rusza (wiek nieznany).
  const own = { id: 'm1', kind: 'image', photoId: 'p_rm_own', originalId: 'o_rm_own', filename: 'a.jpg', description: '' }
  const shared = { id: 'm2', kind: 'image', photoId: 'p_rm_shared', originalId: 'o_rm_shared', filename: 'b.jpg', description: '' }
  await seedReports(page, [
    serviceReport('r_rm', { actions: [{ id: 'a1', description: 'Czynność', media: [own, shared] }] }),
    serviceReport('r_rm_inny', { actions: [{ id: 'a1', description: 'Inny', media: [shared] }] }),
  ])
  await failReportWritesWhen(page, 'rm.fail')
  await page.goto('/#/service/r_rm')
  await idb(page, 'put', { store: 'images', entries: [['p_rm_own', 'data:image/jpeg;base64,AAAA'], ['p_rm_shared', 'data:image/jpeg;base64,AAAA']] })
  await idb(page, 'put', { store: 'originals', entries: [['o_rm_own', 'blob'], ['o_rm_shared', 'blob']] })
  const del = page.getByRole('button', { name: 'Usuń zdjęcie' })
  await expect(del).toHaveCount(2)

  // Pełna pamięć: zapis pada → na dysku raport nadal ze zdjęciem, więc plik zostaje.
  await page.evaluate(() => sessionStorage.setItem('rm.fail', '1'))
  await del.first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń' }).click()
  await expect(page.getByText('NIE ZAPISANO')).toBeVisible()
  await page.waitForTimeout(500)
  expect((await readReport(page, 'r_rm')).actions[0].media.map((m) => m.id)).toEqual(['m1', 'm2'])
  expect(await idb(page, 'keys', { store: 'images' })).toContain('p_rm_own')
  expect(await idb(page, 'keys', { store: 'originals' })).toContain('o_rm_own')

  // Miejsce wróciło: zapis przy wyjściu się udaje → dopiero teraz plik znika.
  await page.evaluate(() => { sessionStorage.removeItem('rm.fail'); window.dispatchEvent(new Event('pagehide')) })
  await expect.poll(async () => (await readReport(page, 'r_rm')).actions[0].media.map((m) => m.id)).toEqual(['m2'])
  await expect.poll(async () => (await idb(page, 'keys', { store: 'images' })).includes('p_rm_own')).toBe(false)
  await expect.poll(async () => (await idb(page, 'keys', { store: 'originals' })).includes('o_rm_own')).toBe(false)

  // Zdjęcie wspólne z innym raportem (kopia sprzed v1.9): usunięte z tego raportu, plik zostaje.
  await del.first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń' }).click()
  await expect.poll(async () => (await readReport(page, 'r_rm')).actions[0].media.length).toBe(0)
  await page.waitForTimeout(500)
  expect(await idb(page, 'keys', { store: 'images' })).toContain('p_rm_shared')
  expect(await idb(page, 'keys', { store: 'originals' })).toContain('o_rm_shared')
})

// =====================================================================
// v1.24: moduły testów prototypu, ticketu z montażu i reklamacji usunięte
// (człowiek 2026-12-16). Stare raporty tych typów zostają w pamięci (backup),
// ale nie ma ich na listach; import paczki je pomija.
// =====================================================================

const removedTypeReports = () => [
  { id: 'r_old_lesson', type: 'lesson', status: 'draft', schemaVersion: 4,
    createdAt: '2026-12-14T08:00:00.000Z', updatedAt: '2026-12-14T08:00:00.000Z',
    header: { reportNumber: 'LL-77-703-2026-12-14', projectNumber: '77-703', date: '2026-12-14', author: 'Jan' },
    points: [{ id: 'p1', text: 'Kolizja węża z osłoną.', media: [], severity: 'minor' }] },
  { id: 'r_old_complaint', type: 'complaint', status: 'draft', schemaVersion: 4,
    createdAt: '2026-12-13T08:00:00.000Z', updatedAt: '2026-12-13T08:00:00.000Z',
    header: { reportNumber: 'REK-77-703-2026-12-13', projectNumber: '77-703', date: '2026-12-13', author: 'Jan' },
    partNo: 'X-1', media: [] },
  { id: 'r_old_proto', type: 'prototype', status: 'draft', schemaVersion: 4,
    createdAt: '2026-12-12T08:00:00.000Z', updatedAt: '2026-12-12T08:00:00.000Z',
    header: { reportNumber: 'PRT-77-703-2026-12-12', projectNumber: '77-703', date: '2026-12-12', author: 'Jan' },
    info: { component: 'Chwytak' }, points: [] },
]

test('v1.24: tylko trzy typy raportów; stare raporty usuniętych typów ukryte, ale nieskasowane', async ({ page }) => {
  await seedReports(page, [serviceReport('r_v124'), ...removedTypeReports()])

  await page.goto('/#/new')
  await expect(page.getByRole('button', { name: /Serwis na obiekcie/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /SAT \/ FAT/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Uruchomienie/ })).toBeVisible()
  await expect(page.getByText(/Ticket z montażu|Reklamacja|prototypu|Wewnętrzne/)).toHaveCount(0)

  await page.goto('/#/reports')
  await expect(page.getByText('RPT-r_v124')).toBeVisible()
  await expect(page.getByText(/LL-77-703|REK-77-703|PRT-77-703/)).toHaveCount(0)
  await expect(page.getByText('1 raport', { exact: true })).toBeVisible()

  // Stary link do ticketu nie wywraca aplikacji — prowadzi na pulpit.
  await page.goto('/#/lesson/r_old_lesson')
  await expect(page.getByRole('button', { name: /Nowy raport/ })).toBeVisible()

  // Dane zostają w pamięci urządzenia (i jadą w pełnym backupie).
  const ids = (await allReports(page)).map((r) => r.id).sort()
  expect(ids).toEqual(['r_old_complaint', 'r_old_lesson', 'r_old_proto', 'r_v124'])
})

test('v1.24: import pomija raporty usuniętych typów z komunikatem; sam ticket daje czytelny błąd', async ({ page }) => {
  await importFile(page, await makePackage([serviceReport('r_v124_imp'), ...removedTypeReports()]))
  const note = page.getByTestId('import-removed-types')
  await expect(note).toBeVisible({ timeout: 30_000 })
  await expect(note).toContainText('Ticket z montażu ×1')
  await expect(note).toContainText('Reklamacja ×1')
  await expect(note).toContainText('Testy prototypu ×1')
  await page.getByRole('button', { name: 'Importuj' }).click({ timeout: 30_000 })
  await expect(page.getByText('Import zakończony')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'OK' }).click()
  expect((await allReports(page)).map((r) => r.id)).toEqual(['r_v124_imp'])

  await importFile(page, await makePackage(removedTypeReports()[0], 'single-report'))
  await expect(page.getByText(/usunięto z aplikacji/)).toBeVisible({ timeout: 30_000 })
  expect((await allReports(page)).map((r) => r.id)).toEqual(['r_v124_imp'])
})

// ============ Przegląd 2026-11-30 §5: luki w testach (usuwanie, pełna pamięć) ============

test('§5: usunięcie pojedynczego raportu z menu „⋯" — „Anuluj" nic nie zmienia, „Usuń" kasuje raport i jego zdjęcia', async ({ page }) => {
  const own = { id: 'm1', kind: 'image', photoId: 'p_own_1', originalId: 'o_own_1' }
  await seedReports(page, [
    serviceReport('r_del', { actions: [{ id: 'a1', description: 'Do usunięcia', media: [own] }] }),
    serviceReport('r_keep'),
  ])
  await page.goto('/#/reports')
  await idb(page, 'put', { store: 'images', entries: [['p_own_1', 'data:image/jpeg;base64,AAAA']] })
  await idb(page, 'put', { store: 'originals', entries: [['o_own_1', 'blob']] })

  const openMenu = async () => {
    const row = page.locator('li, article, div').filter({ hasText: 'RPT-r_del' })
      .filter({ has: page.getByRole('button', { name: 'Więcej akcji' }) }).last()
    await row.getByRole('button', { name: 'Więcej akcji' }).click()
    await page.getByRole('menuitem', { name: /Usuń raport/ }).click()
  }

  // „Anuluj" — raport i zdjęcia zostają.
  await openMenu()
  await expect(page.getByRole('dialog')).toContainText('RPT-r_del')
  await page.getByRole('dialog').getByRole('button', { name: 'Anuluj' }).click()
  await page.waitForTimeout(300)
  expect((await allReports(page)).map((r) => r.id).sort()).toEqual(['r_del', 'r_keep'])
  expect(await idb(page, 'keys', { store: 'originals' })).toContain('o_own_1')

  // „Usuń" — raport znika z listy i z pamięci, jego własne zdjęcia też; drugi zostaje.
  await openMenu()
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń' }).click()
  await expect(page.getByText('Raport usunięty')).toBeVisible()
  await expect(page.getByText('RPT-r_del')).toHaveCount(0)
  await expect(page.getByText('RPT-r_keep')).toBeVisible()
  expect((await allReports(page)).map((r) => r.id)).toEqual(['r_keep'])
  await expect.poll(async () => (await idb(page, 'keys', { store: 'images' })).includes('p_own_1')).toBe(false)
  await expect.poll(async () => (await idb(page, 'keys', { store: 'originals' })).includes('o_own_1')).toBe(false)
})

test('§5: pełna pamięć (QuotaExceededError) — baner „Pamięć urządzenia pełna", zmiana nie zapisana', async ({ page }) => {
  await seedReports(page, [serviceReport('r_quota')])
  await page.goto('/#/service/r_quota')
  await expect(page.locator('input.field-input').first()).toBeVisible()

  // Przeglądarka odmawia zapisu tak jak przy przepełnionym localStorage.
  await page.evaluate(() => {
    const orig = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
      if (String(k).startsWith('suresolutions.report.v2:')) throw new DOMException('quota', 'QuotaExceededError')
      return orig.call(this, k, v)
    }
  })
  await page.locator('input.field-input').first().fill('99-507')
  await expect(page.getByText('NIE ZAPISANO')).toBeVisible()
  const banner = page.getByRole('alert')
  await expect(banner).toContainText('Pamięć urządzenia pełna')
  await expect(banner).not.toContainText('Zapis raportu nie powiódł się')
  await expect(banner.getByRole('button', { name: /Zrób backup/ })).toBeVisible()
  expect((await readReport(page, 'r_quota')).header.projectNumber).toBe('99-100')
})

// 5d (v1.26): listy SAT/FAT idą przez wspólne useListField — dodanie z domyślnymi
// polami, usunięcie tylko po potwierdzeniu, uczestnicy po ścieżce bez ruszania
// drugiej strony.
test('5d: SAT/FAT — dodaj i usuń test oraz uczestnika przez wspólne listy', async ({ page }) => {
  await seedReports(page, [{
    id: 'r_sf', type: 'satfat', status: 'draft', schemaVersion: 4,
    createdAt: '2026-12-16T08:00:00.000Z', updatedAt: '2026-12-16T08:00:00.000Z',
    header: { reportNumber: 'FAT-r_sf', projectNumber: '99-200', projectName: 'Projekt SF', machineName: 'Prasa', date: '2026-12-16', author: 'Jan', client: 'Klient', location: 'Hala' },
    testType: 'fat', info: { referenceDoc: '', startTime: '', endTime: '' },
    participants: { client: [{ id: 'pc1', name: 'Anna', role: 'Kierownik' }], vendor: [{ id: 'pv1', name: 'Jan', role: 'Technik' }] },
    tests: [
      { id: 't1', description: 'Pierwszy', criterion: '', status: 'fail', notes: '', media: [] },
      { id: 't2', description: 'Drugi', criterion: '', status: 'pass', notes: '', media: [] },
    ],
    punchlist: [], finalStatus: 'accepted', conclusions: [],
    signatures: { clientName: '', clientDate: '', vendorName: '', vendorDate: '' }, media: [],
  }])
  await page.goto('/#/satfat/r_sf')

  await page.getByRole('button', { name: '+ Dodaj test' }).click()
  await expect.poll(async () => (await readReport(page, 'r_sf')).tests.length).toBe(3)
  const added = (await readReport(page, 'r_sf')).tests[2]
  // D21 (v1.30): nowy test bez wyniku („nie oceniono"), nie „zaliczony".
  expect(added).toMatchObject({ description: '', criterion: '', status: '', notes: '', media: [] })
  expect(added.id).toBeTruthy()

  // „Anuluj" w pytaniu — test zostaje.
  await page.getByRole('button', { name: 'Usuń test' }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Usunąć ten test?')
  await dialog.getByRole('button', { name: 'Anuluj' }).click()
  await expect(page.getByRole('button', { name: 'Usuń test' })).toHaveCount(3)

  await page.getByRole('button', { name: 'Usuń test' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń' }).click()
  await expect.poll(async () => (await readReport(page, 'r_sf')).tests.map((t) => t.id)).toEqual(['t2', added.id])

  // Uczestnicy: dodanie po stronie klienta nie rusza strony wykonawcy.
  await page.getByRole('button', { name: '+ Dodaj osobę' }).first().click()
  await expect.poll(async () => (await readReport(page, 'r_sf')).participants.client.length).toBe(2)
  await page.getByRole('button', { name: 'Usuń osobę' }).first().click()
  await expect(page.getByRole('dialog')).toContainText('Usunąć tę osobę z listy?')
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń' }).click()
  await expect.poll(async () => (await readReport(page, 'r_sf')).participants.client.map((p) => p.name)).toEqual([''])
  expect((await readReport(page, 'r_sf')).participants.vendor).toEqual([{ id: 'pv1', name: 'Jan', role: 'Technik' }])
})

// v1.27 (Vite 8): podział na chunki przez `codeSplitting.groups` dopasowuje
// moduły po ścieżce — raz wciągnął adres workera pdf.js do chunku `pdfjs`,
// który wykluczony z precache i importowany statycznie z wejścia psułby start
// offline. Strażnik: po instalacji SW apka wstaje i otwiera formularz bez sieci.
test('v1.27: po instalacji service workera apka startuje offline', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)

  await page.context().setOffline(true)
  try {
    await page.reload()
    await expect(page.getByRole('button', { name: /Nowy raport/ })).toBeVisible()
    await page.goto('/#/service')
    await expect(page.locator('input.field-input').first()).toBeVisible()
  } finally {
    await page.context().setOffline(false)
  }
})

// =====================================================================
// v1.30 — audyt v1.29 (AUDYT-2026-12-16.md): pakiet A (silnik zdjęć),
// audyt-D1 (SAT/FAT bez domyślnego „zaliczony", D21), audyt-D2 (powód
// zatrzymania wymagany, D22). Każdy test odtwarza scenariusz z audytu.
// =====================================================================

// Jednolicie niebieskie zdjęcie — czerwone piksele w wyniku to adnotacje.
const bluePhoto = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 40, g: 90, b: 200 } } }).jpeg({ quality: 95 }).toBuffer()

const addPhoto = async (page, id, buf) => {
  await page.goto(`/#/service/${id}`)
  await page.locator('input[type="file"][multiple]').first().setInputFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: buf })
  await expect(page.getByRole('button', { name: 'Edytuj zdjęcie (adnotacje)' })).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => !!firstImage(await readReport(page, id))?.originalId, { timeout: 30_000 }).toBe(true)
}
const annotatorSave = (page) => page.getByRole('button', { name: 'Zapisz', exact: true })
const openAnnotator = async (page) => {
  await page.getByRole('button', { name: 'Edytuj zdjęcie (adnotacje)' }).click()
  await expect(annotatorSave(page)).toBeEnabled({ timeout: 60_000 })
}
// px obrazu → px ekranu przy widoku dopasowanym (po bieżącym układzie edytora).
const imgToScreen = async (page, iw, ih) => {
  await page.waitForTimeout(200) // ResizeObserver → ponowne dopasowanie
  const b = await page.locator('div.fixed.inset-0.bg-black canvas').first().boundingBox()
  const s = Math.min(b.width / iw, b.height / ih)
  const ox = b.x + (b.width - iw * s) / 2, oy = b.y + (b.height - ih * s) / 2
  const f = (x, y) => ({ x: ox + x * s, y: oy + y * s })
  f.scale = s
  return f
}
const dragMouse = async (page, a, b) => {
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 8 })
  await page.mouse.up()
}
const saveAnnotator = async (page) => {
  await annotatorSave(page).click()
  await expect(annotatorSave(page)).toHaveCount(0, { timeout: 60_000 })
}
const savedShapes = async (page, id) => firstImage(await readReport(page, id))?.shapes || []
// Przyciski narzędzi mają ikonę i podpis — dopasowanie po końcu nazwy.
const tool = (page, label) => page.getByRole('button', { name: new RegExp(label + '$') })

test('A1: kadr zaczynający się poza (0,0) zachowuje adnotacje leżące w kadrze (v1.30)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a1')])
  await addPhoto(page, 'r_a1', await bluePhoto(1000, 800))
  await openAnnotator(page)
  let at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(650, 300), at(800, 450))

  await page.getByRole('button', { name: 'Kadruj' }).click()
  at = await imgToScreen(page, 1000, 800)
  // Ramka startuje z marginesem 6 % — lewy górny róg z (60, 48) do (550, 50).
  await dragMouse(page, at(60, 48), at(550, 50))
  await page.getByRole('button', { name: 'Zastosuj kadr' }).click()
  await saveAnnotator(page)

  // v1.29: strzałka znikała (filtr „w kadrze" na starych współrzędnych).
  await expect.poll(async () => (await savedShapes(page, 'r_a1')).length).toBe(1)
  const s = (await savedShapes(page, 'r_a1'))[0]
  expect(Math.abs(s.x1 - 100)).toBeLessThan(8)
  expect(Math.abs(s.y1 - 250)).toBeLessThan(8)
  const base = await idb(page, 'dims', { store: 'originals', key: firstImage(await readReport(page, 'r_a1')).editBaseId })
  expect(Math.abs(base.w - 390)).toBeLessThan(8)
  expect(Math.abs(base.h - 702)).toBeLessThan(8)
})

test('A2: zapis zdjęcia blokuje edytor ze wskaźnikiem; drugie „Zapisz" nie psuje czystej bazy (v1.30)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a2')])
  await addPhoto(page, 'r_a2', await bluePhoto(1000, 800))
  await openAnnotator(page)
  const at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(300, 300), at(600, 500))

  // Kodowanie spowolnione do 800 ms — okno, w którym v1.29 przyjmowało drugi zapis.
  await page.evaluate(() => {
    const orig = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (cb, ...rest) { return orig.call(this, (b) => setTimeout(() => cb(b), 800), ...rest) }
  })
  const editor = page.locator('div.fixed.inset-0.bg-black')
  await annotatorSave(page).click()
  await expect(page.getByText('Zapisywanie zdjęcia…')).toBeVisible()
  await expect(annotatorSave(page)).toBeDisabled()
  await expect(editor.getByRole('button', { name: 'Anuluj', exact: true })).toBeDisabled()
  await annotatorSave(page).click({ force: true, timeout: 2000 }).catch(() => {})
  await expect(annotatorSave(page)).toHaveCount(0, { timeout: 60_000 })

  await expect.poll(async () => (await savedShapes(page, 'r_a2')).length).toBe(1)
  const item = firstImage(await readReport(page, 'r_a2'))
  // Czysta baza bez strzałki (adnotację da się usunąć), eksport ze strzałką.
  expect(await idb(page, 'red', { store: 'originals', key: item.editBaseId })).toBe(0)
  expect(await idb(page, 'red', { store: 'originals', key: item.originalId })).toBeGreaterThan(200)
})

test('A5: górne „Zapisz" zatwierdza wpisywany tekst i rozpoczęty kadr (v1.30)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a5')])
  await addPhoto(page, 'r_a5', await bluePhoto(1000, 800))
  await openAnnotator(page)
  await tool(page, 'Tekst').click()
  let at = await imgToScreen(page, 1000, 800)
  await page.mouse.click(at(300, 300).x, at(300, 300).y)
  await page.getByPlaceholder('Wpisz tekst…').fill('Wyciek oleju')
  await saveAnnotator(page) // bez „Gotowe"
  await expect.poll(async () => (await savedShapes(page, 'r_a5')).map((s) => s.text)).toEqual(['Wyciek oleju'])

  // Kadr ustawiony, ale nie zastosowany → „Zapisz" i tak go stosuje.
  await openAnnotator(page)
  await page.getByRole('button', { name: 'Kadruj' }).click()
  at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(940, 752), at(700, 600))
  await saveAnnotator(page)
  await expect.poll(async () => {
    const id = firstImage(await readReport(page, 'r_a5')).editBaseId
    return (await idb(page, 'dims', { store: 'originals', key: id }))?.w
  }).toBeLessThan(700)
})

test('A6: przeciągnięcie we wnętrzu i przy kształcie rysuje nowy, krótkie dotknięcie zaznacza (v1.30)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a6')])
  await addPhoto(page, 'r_a6', await bluePhoto(1000, 800))
  await openAnnotator(page)
  await tool(page, 'Ramka').click()
  let at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(200, 200), at(600, 600))
  await page.getByRole('button', { name: 'Odznacz' }).click()
  at = await imgToScreen(page, 1000, 800)

  // Wnętrze prostokąta: rysujemy nowy, stary zostaje na miejscu.
  await dragMouse(page, at(300, 300), at(500, 500))
  await page.getByRole('button', { name: 'Odznacz' }).click()
  at = await imgToScreen(page, 1000, 800)
  // Przy obrysie (w zasięgu dawnego progu 14 px): ruch palca = nowy kształt.
  await dragMouse(page, at(205, 400), at(400, 450))
  await page.getByRole('button', { name: 'Odznacz' }).click()
  at = await imgToScreen(page, 1000, 800)
  // Krótkie dotknięcie obrysu zaznacza kształt.
  await page.mouse.click(at(200, 400).x, at(200, 400).y)
  await expect(page.getByText('Edycja zaznaczonego')).toBeVisible()

  // Gruba strzałka: dotknięcie 90 px od grotu (v1.29 łapało do 3,5 × grubość) rysuje nową.
  await page.getByRole('button', { name: 'Odznacz' }).click()
  await tool(page, 'Strzałka').click()
  await page.getByRole('button', { name: 'Gruba', exact: true }).click()
  at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(650, 100), at(900, 100))
  await page.getByRole('button', { name: 'Odznacz' }).click()
  at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(900, 190), at(800, 300))
  await saveAnnotator(page)

  await expect.poll(async () => (await savedShapes(page, 'r_a6')).length).toBe(5)
  const shapes = await savedShapes(page, 'r_a6')
  const [rect, inner, near, arrow] = shapes
  expect(rect.type).toBe('rect')
  for (const [k, v] of [['x1', 200], ['y1', 200], ['x2', 600], ['y2', 600]]) expect(Math.abs(rect[k] - v)).toBeLessThan(6)
  expect(inner.type).toBe('rect')
  expect(near.type).toBe('rect')
  expect(arrow.type).toBe('arrow')
  expect(Math.abs(arrow.x2 - 900)).toBeLessThan(6)
  expect(Math.abs(arrow.y2 - 100)).toBeLessThan(6)
})

test('A7: napis przy prawej krawędzi i przesunięty kształt zostają w obrębie zdjęcia (v1.30)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a7')])
  await addPhoto(page, 'r_a7', await bluePhoto(1000, 800))
  await openAnnotator(page)
  await tool(page, 'Tekst').click()
  let at = await imgToScreen(page, 1000, 800)
  await page.mouse.click(at(980, 400).x, at(980, 400).y)
  await page.getByPlaceholder('Wpisz tekst…').fill('Luz 2 mm')
  await page.getByRole('button', { name: 'Gotowe' }).click()

  await page.getByRole('button', { name: 'Odznacz' }).click()
  await tool(page, 'Ramka').click()
  at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(300, 300), at(500, 500))
  at = await imgToScreen(page, 1000, 800)
  // Zaznaczony prostokąt ciągniemy daleko za prawą krawędź zdjęcia.
  await dragMouse(page, at(300, 400), at(1400, 400))
  await saveAnnotator(page)

  await expect.poll(async () => (await savedShapes(page, 'r_a7')).length).toBe(2)
  const [text, rect] = await savedShapes(page, 'r_a7')
  const textW = await page.evaluate((s) => {
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.font = `bold ${s.w * 3}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif`
    return ctx.measureText(s.text).width
  }, text)
  expect(text.x1).toBeGreaterThanOrEqual(0)
  expect(text.x1 + textW).toBeLessThanOrEqual(1000.5)
  expect(Math.max(rect.x1, rect.x2)).toBeLessThanOrEqual(1000.5)
  expect(Math.abs(Math.abs(rect.x2 - rect.x1) - 200)).toBeLessThan(6) // rozmiar bez zmian
})

test('A8: powiększenie przetrwa zmianę układu po zaznaczeniu kształtu (v1.30)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a8')])
  await addPhoto(page, 'r_a8', await bluePhoto(1000, 800))
  await openAnnotator(page)
  const zoomIn = page.getByRole('button', { name: 'Powiększ' })
  await zoomIn.click()
  await zoomIn.click()
  const pct = page.locator('div.fixed.inset-0.bg-black').getByText(/^\d+%$/)
  await expect(pct).toHaveText('169%')
  // Rysunek zaznacza kształt → pasek „Zaznaczone" zmienia wysokość płótna.
  const b = await page.locator('div.fixed.inset-0.bg-black canvas').first().boundingBox()
  await dragMouse(page, { x: b.x + b.width * 0.4, y: b.y + b.height * 0.4 }, { x: b.x + b.width * 0.6, y: b.y + b.height * 0.5 })
  await expect(page.getByRole('button', { name: 'Odznacz' })).toBeVisible()
  await page.waitForTimeout(300)
  await expect(pct).not.toHaveText('100%')
})

test('A9: wielkość napisu nie zależy od ekranu; uchwyt dwuwierszowego napisu nie podwaja fontu (v1.30)', async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 375, height: 812 })
  // Seed tylko raz — test przeładowuje stronę z podmienionym raportem.
  await page.addInitScript((r) => {
    if (sessionStorage.getItem('a9.seeded')) return
    localStorage.setItem('suresolutions.report.v2:' + r.id, JSON.stringify(r))
    sessionStorage.setItem('a9.seeded', '1')
  }, serviceReport('r_a9'))
  await addPhoto(page, 'r_a9', await bluePhoto(4000, 3000))
  const { originalId } = firstImage(await readReport(page, 'r_a9'))
  await idb(page, 'copy', { store: 'originals', from: originalId, to: 'a9_base' })
  // Napis z komputera: font 12 px obrazu (w = 4). v1.29 na telefonie (dopasowanie
  // ≈ 0,09) rysowało go fontem 16/0,09 ≈ 178 px — także w zapisanym eksporcie.
  await page.evaluate(() => {
    const k = 'suresolutions.report.v2:r_a9'
    const r = JSON.parse(localStorage.getItem(k))
    const m = r.actions[0].media.find((x) => x.kind === 'image')
    m.editBaseId = 'a9_base'
    m.shapes = [{ id: 't1', type: 'text', x1: 100, y1: 100, text: 'AB', color: '#EF4444', w: 4 }]
    localStorage.setItem(k, JSON.stringify(r))
  })
  await page.reload()
  await openAnnotator(page)
  await saveAnnotator(page)
  // v1.33 (A15): eksport z napisem pod nowym id — czekamy, aż raport się na nie przełączy.
  await expect.poll(async () => firstImage(await readReport(page, 'r_a9')).originalId, { timeout: 30_000 }).not.toBe(originalId)
  const flatId = firstImage(await readReport(page, 'r_a9')).originalId
  const ink = () => idb(page, 'red', { store: 'originals', key: flatId, rule: 'ink', box: { x: 0, y: 0, w: 600, h: 400 } })
  expect(await ink()).toBeGreaterThan(0)
  expect(await ink()).toBeLessThan(1500)
  await page.waitForTimeout(1000) // autozapis raportu, zanim podmienimy kształty

  // Uchwyt rozmiaru dwuwierszowego napisu: +10 px wysokości ≈ +4 px fontu, nie ×2.
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.evaluate(() => {
    const k = 'suresolutions.report.v2:r_a9'
    const r = JSON.parse(localStorage.getItem(k))
    const m = r.actions[0].media.find((x) => x.kind === 'image')
    m.shapes = [{ id: 't2', type: 'text', x1: 400, y1: 400, text: 'A\nB', color: '#EF4444', w: 40 }]
    localStorage.setItem(k, JSON.stringify(r))
  })
  await page.reload()
  await openAnnotator(page)
  const tw = await page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.font = 'bold 120px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif'
    return Math.max(ctx.measureText('A').width, ctx.measureText('B').width)
  })
  let at = await imgToScreen(page, 4000, 3000)
  await page.mouse.click(at(400 + tw / 2, 450).x, at(400 + tw / 2, 450).y) // zaznacz napis
  await expect(page.getByText('Edycja zaznaczonego')).toBeVisible()
  at = await imgToScreen(page, 4000, 3000)
  const handle = at(400 + tw, 400 + 2 * 1.25 * 120) // dolny prawy róg napisu
  await dragMouse(page, handle, { x: handle.x, y: handle.y + 30 * at.scale })
  await saveAnnotator(page)
  await expect.poll(async () => (await savedShapes(page, 'r_a9'))[0]?.w).toBeGreaterThan(40.5)
  expect((await savedShapes(page, 'r_a9'))[0].w).toBeLessThan(46) // v1.29: ≈ 88 (×2)
})

// Zdarzenia wskaźnika wysyłane wprost do płótna — Playwright nie ma dwóch palców.
const pointer = (page, type, id, p) => page.evaluate(([type, id, p]) => {
  const c = document.querySelector('div.fixed.inset-0.bg-black canvas')
  c.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true, pointerType: 'touch', isPrimary: id === 21 }))
}, [type, id, p])

test('A10: drugi palec albo przerwany dotyk w trakcie przesuwania cofa przesunięcie (v1.30)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a10')])
  await addPhoto(page, 'r_a10', await bluePhoto(1000, 800))
  await openAnnotator(page)
  await tool(page, 'Ramka').click()
  let at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(300, 300), at(500, 500))
  at = await imgToScreen(page, 1000, 800)

  // Przesuwanie zaznaczonego prostokąta → drugi palec (pinch) → puszczenie.
  await pointer(page, 'pointerdown', 21, at(300, 400))
  await pointer(page, 'pointermove', 21, at(400, 450))
  await pointer(page, 'pointerdown', 22, at(700, 650))
  await pointer(page, 'pointerup', 22, at(700, 650))
  await pointer(page, 'pointerup', 21, at(400, 450))
  // Przesuwanie przerwane przez system (pointercancel).
  await pointer(page, 'pointerdown', 31, at(300, 400))
  await pointer(page, 'pointermove', 31, at(350, 300))
  await pointer(page, 'pointercancel', 31, at(350, 300))
  await saveAnnotator(page)

  await expect.poll(async () => (await savedShapes(page, 'r_a10')).length).toBe(1)
  const s = (await savedShapes(page, 'r_a10'))[0]
  for (const [k, v] of [['x1', 300], ['y1', 300], ['x2', 500], ['y2', 500]]) expect(Math.abs(s[k] - v)).toBeLessThan(6)
})

test('A11: krótka strzałka ma grot krótszy od niej — nic nie wystaje za jej początek (v1.30)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a11')])
  await addPhoto(page, 'r_a11', await bluePhoto(1000, 800))
  await openAnnotator(page)
  await page.getByRole('button', { name: 'Gruba', exact: true }).click()
  const at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(300, 300), at(330, 300))
  await saveAnnotator(page)
  await expect.poll(async () => (await savedShapes(page, 'r_a11')).length).toBe(1)
  const { originalId } = firstImage(await readReport(page, 'r_a11'))
  // v1.29: trzon kończył się 3,5 × grubość przed czubkiem, czyli daleko za początkiem.
  expect(await idb(page, 'red', { store: 'originals', key: originalId, box: { x: 0, y: 200, w: 280, h: 200 } })).toBe(0)
  expect(await idb(page, 'red', { store: 'originals', key: originalId, box: { x: 280, y: 250, w: 70, h: 100 } })).toBeGreaterThan(50)
})

const commissioningReport = (id, extra = {}) => ({
  id, type: 'commissioning', status: 'draft', schemaVersion: 4,
  createdAt: '2026-12-16T07:00:00.000Z', updatedAt: '2026-12-16T07:00:00.000Z',
  header: { reportNumber: `URU-${id}`, projectNumber: '99-300', projectName: 'Linia', machineName: 'Wtryskarka', date: '2026-12-16', author: 'Jan', client: 'Klient' },
  phase: 'running', manual: false,
  sessionStartAt: new Date(Date.now() - 3600_000).toISOString(), sessionEndAt: null,
  activeStop: null, stops: [], observations: [], conclusions: [], generalMedia: [],
  ...extra,
})

test('A3: usunięcie zatrzymania kasuje jego pliki (z czystą bazą) dopiero po udanym zapisie (v1.30)', async ({ page }) => {
  const photo = { id: 'm1', kind: 'image', photoId: 'p_a3', originalId: 'o_a3', editBaseId: 'e_a3', filename: 'a.jpg', description: '' }
  await seedReports(page, [commissioningReport('r_a3', {
    phase: 'finished', status: 'completed', sessionEndAt: new Date().toISOString(),
    stops: [{ id: 's1', startAt: new Date(Date.now() - 1800_000).toISOString(), endAt: new Date(Date.now() - 1700_000).toISOString(), durationMs: 100_000, reason: 'Awaria', customReason: '', comment: '', media: [photo] }],
  })])
  await failReportWritesWhen(page, 'a3.fail')
  await page.goto('/#/commissioning/r_a3')
  await idb(page, 'put', { store: 'images', entries: [['p_a3', 'data:image/jpeg;base64,AAAA']] })
  await idb(page, 'put', { store: 'originals', entries: [['o_a3', 'blob'], ['e_a3', 'blob']] })

  await page.getByRole('button', { name: 'Edytuj zatrzymanie 1' }).click()
  await page.evaluate(() => sessionStorage.setItem('a3.fail', '1'))
  await page.getByRole('button', { name: /Usuń zatrzymanie/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń' }).click()
  await expect(page.getByText('NIE ZAPISANO')).toBeVisible()
  await page.waitForTimeout(500)
  // Zapis padł → na dysku zatrzymanie nadal jest, więc jego pliki też.
  expect((await readReport(page, 'r_a3')).stops).toHaveLength(1)
  expect(await idb(page, 'keys', { store: 'images' })).toContain('p_a3')
  expect(await idb(page, 'keys', { store: 'originals' })).toEqual(expect.arrayContaining(['o_a3', 'e_a3']))

  await page.evaluate(() => { sessionStorage.removeItem('a3.fail'); window.dispatchEvent(new Event('pagehide')) })
  await expect.poll(async () => (await readReport(page, 'r_a3')).stops.length).toBe(0)
  await expect.poll(async () => (await idb(page, 'keys', { store: 'originals' })).filter((k) => k === 'o_a3' || k === 'e_a3')).toEqual([])
  expect(await idb(page, 'keys', { store: 'images' })).not.toContain('p_a3')
})

test('A4: „Anuluj zatrzymanie" z komentarzem i zdjęciem pyta; pusty szkic znika od razu (v1.30)', async ({ page }) => {
  const photo = { id: 'm1', kind: 'image', photoId: 'p_a4', originalId: 'o_a4', filename: 'a.jpg', description: '' }
  await seedReports(page, [commissioningReport('r_a4', {
    phase: 'stopped',
    activeStop: { startAt: new Date(Date.now() - 60_000).toISOString(), reason: '', customReason: '', comment: 'Wyciek oleju', media: [photo] },
  })])
  await page.goto('/#/commissioning/r_a4')
  await idb(page, 'put', { store: 'images', entries: [['p_a4', 'data:image/jpeg;base64,AAAA']] })
  await idb(page, 'put', { store: 'originals', entries: [['o_a4', 'blob']] })

  const cancel = page.getByRole('button', { name: 'Anuluj zatrzymanie' })
  await cancel.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('komentarz i 1 plik foto/wideo')
  await dialog.getByRole('button', { name: 'Wróć' }).click()
  await expect(page.getByText('Zatrzymanie maszyny', { exact: true })).toBeVisible()
  expect((await readReport(page, 'r_a4')).activeStop.comment).toBe('Wyciek oleju')

  await cancel.click()
  await dialog.getByRole('button', { name: 'Anuluj zatrzymanie' }).click()
  await expect(page.getByRole('button', { name: /ZATRZYMANIE MASZYNY/ })).toBeVisible()
  await expect.poll(async () => (await readReport(page, 'r_a4')).activeStop).toBeNull()
  await expect.poll(async () => (await idb(page, 'keys', { store: 'originals' })).includes('o_a4')).toBe(false)

  // Pusty szkic: bez pytania.
  await page.getByRole('button', { name: /ZATRZYMANIE MASZYNY/ }).click()
  await cancel.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /ZATRZYMANIE MASZYNY/ })).toBeVisible()
})

test('audyt-D2: powód zatrzymania pusty na starcie i wymagany — na żywo i przy dodaniu ręcznym (v1.30)', async ({ page }) => {
  await seedReports(page, [commissioningReport('r_d2')])
  await page.goto('/#/commissioning/r_d2')

  await page.getByRole('button', { name: /ZATRZYMANIE MASZYNY/ }).click()
  const reason = page.locator('#stop-reason')
  await expect(reason).toHaveValue('')
  await page.getByRole('button', { name: /Zapisz i wznów/ }).click()
  await expect(page.getByText(/bez niego nie można wznowić/)).toBeVisible()
  await page.waitForTimeout(700) // autozapis (300 ms)
  expect((await readReport(page, 'r_d2')).phase).toBe('stopped')
  expect((await readReport(page, 'r_d2')).stops).toHaveLength(0)

  const label = (await reason.locator('option').nth(2).textContent()).trim()
  await reason.selectOption({ index: 2 })
  await page.getByRole('button', { name: /Zapisz i wznów/ }).click()
  await expect(page.getByText(/Log zatrzymań \(1\)/)).toBeVisible()
  await expect.poll(async () => (await readReport(page, 'r_d2')).stops.map((s) => s.reason)).toEqual([label])

  // Ręczne dodanie: okno nie zamknie się bez powodu.
  await page.getByRole('button', { name: /Dodaj zatrzymanie ręcznie/ }).click()
  const editReason = page.locator('#edit-stop-reason')
  await expect(editReason).toHaveValue('')
  await page.getByRole('button', { name: 'Gotowe' }).click()
  await expect(page.getByText(/Wybierz powód zatrzymania albo usuń/)).toBeVisible()
  await expect(page.getByText('Edytuj zatrzymanie')).toBeVisible()
  await editReason.selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Gotowe' }).click()
  await expect(page.getByText('Edytuj zatrzymanie')).toHaveCount(0)
  await expect.poll(async () => (await readReport(page, 'r_d2')).stops.every((s) => !!s.reason)).toBe(true)
})

test('audyt-D1: SAT/FAT — nowy test i odbiór „nie oceniono", ostrzeżenie „mimo to", PDF bez fałszywego zaliczenia (v1.30)', async ({ page }) => {
  // Nowy raport: status końcowy pusty.
  await page.goto('/#/satfat')
  await page.locator('input.field-input').first().fill('99-301')
  await expect.poll(async () => (await allReports(page)).find((r) => r.type === 'satfat')?.finalStatus, { timeout: 10_000 }).toBe('')

  await seedReports(page, [{
    id: 'r_d1', type: 'satfat', status: 'draft', schemaVersion: 4,
    createdAt: '2026-12-16T08:00:00.000Z', updatedAt: '2026-12-16T08:00:00.000Z',
    header: { reportNumber: 'FAT-99-302-2026-12-16', projectNumber: '99-302', projectName: 'Projekt D1', machineName: 'Prasa', date: '2026-12-16', author: 'Jan', client: 'Klient', location: 'Hala' },
    testType: 'fat', info: { referenceDoc: '', startTime: '', endTime: '' },
    participants: { client: [], vendor: [] },
    tests: [{ id: 't1', description: 'Pomiar ciśnienia', criterion: '6 bar', status: '', notes: '', media: [] }],
    punchlist: [], finalStatus: '', conclusions: [],
    signatures: { clientName: '', clientDate: '', vendorName: '', vendorDate: '' }, media: [],
  }])
  await page.goto('/#/satfat/r_d1')
  await page.reload() // sama zmiana hasha nie przeładowuje strony (seed i nowy komponent)
  await expect(page.getByText('Nie oceniono — wybierz status końcowy odbioru.')).toBeVisible()

  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Zapisz PDF/ }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Testy bez wyniku: 1')
  await expect(dialog).toContainText('Status końcowy odbioru nie wybrany')
  await dialog.getByRole('button', { name: 'Pobierz mimo to' }).click() // ostrzeżenie, nie blokada (D21)
  const text = await pdfText(await dl)
  expect(text).toContain('Nie oceniono')
  expect(text).not.toContain('Zaakceptowano')
  expect(text).not.toMatch(/Zaliczony/)
})

// =====================================================================
// v1.31 — audyt v1.29, pakiet B (przenoszenie raportów i kopie):
// B1 (Z4) B2 (Z3) B3 (Z12) B4 (Z13) B5 (Z11) B6 (Z18).
// =====================================================================

// Raport wpisany tylko przy pierwszym wczytaniu karty — przeładowanie go nie cofa.
const seedOnce = (page, report) => page.addInitScript((r) => {
  const f = 'seeded.' + r.id
  if (sessionStorage.getItem(f)) return
  localStorage.setItem('suresolutions.report.v2:' + r.id, JSON.stringify(r))
  sessionStorage.setItem(f, '1')
}, report)

// Drugie urządzenie = osobny kontekst (czyste localStorage i IndexedDB).
const secondDevice = async (browser) => {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  await p.addInitScript(() => {
    try { localStorage.setItem('suresolutions.onboarding.v2.dismissed', '1') } catch {}
    try { Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }) } catch {}
    try { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }) } catch {}
  })
  return p
}
const transferPdf = async (p) => {
  const dl = p.waitForEvent('download', { timeout: 120_000 })
  await p.getByRole('button', { name: /Przenieś na inne urządzenie/ }).click()
  return (await dl).path()
}
const importPdf = async (p, file, label) => {
  await p.goto('/#/reports')
  await p.locator('input[type="file"]').first().setInputFiles(file)
  if (label) await p.getByRole('button', { name: new RegExp(label) }).first().click({ timeout: 30_000 })
  await p.getByRole('button', { name: 'Importuj' }).click({ timeout: 30_000 })
}

test('B1: adnotacje przeniesione plikiem PDF-ED trafiają w to samo miejsce na pomniejszonej bazie (v1.31)', async ({ page, browser }) => {
  test.setTimeout(240_000)
  await seedOnce(page, serviceReport('r_b1'))
  await addPhoto(page, 'r_b1', await bluePhoto(2400, 1800))
  await openAnnotator(page)
  const at = await imgToScreen(page, 2400, 1800)
  await dragMouse(page, at(1600, 600), at(2000, 1000))
  await saveAnnotator(page)
  await expect.poll(async () => (await savedShapes(page, 'r_b1')).length).toBe(1)
  // Edytor zapisuje układ współrzędnych kształtów przy pozycji.
  expect(firstImage(await readReport(page, 'r_b1')).shapesSize).toEqual({ w: 2400, h: 1800 })

  // Pozycja sprzed v1.31 (bez układu) — paczka sama dopisze wymiary bazy.
  await page.evaluate(() => {
    const k = 'suresolutions.report.v2:r_b1'
    const r = JSON.parse(localStorage.getItem(k))
    delete r.actions[0].media.find((m) => m.kind === 'image').shapesSize
    localStorage.setItem(k, JSON.stringify(r))
  })
  await page.reload()
  const pdf = await transferPdf(page)

  const pc = await secondDevice(browser)
  await importPdf(pc, pdf)
  await expect(pc.getByText('Import zakończony')).toBeVisible({ timeout: 30_000 })
  const got = firstImage(await readReport(pc, 'r_b1'))
  expect(got.shapesSize).toEqual({ w: 2400, h: 1800 })
  // Warunek scenariusza: baza przyjechała pomniejszona.
  expect(await idb(pc, 'dims', { store: 'originals', key: got.editBaseId })).toEqual({ w: 1200, h: 900 })

  // v1.30: strzałka zostawała w punkcie (1600, 600) — poza obrazem 1200 × 900.
  await pc.goto('/#/service/r_b1')
  await openAnnotator(pc)
  await saveAnnotator(pc)
  await expect.poll(async () => firstImage(await readReport(pc, 'r_b1')).shapesSize?.w, { timeout: 30_000 }).toBe(1200)
  const s = (await savedShapes(pc, 'r_b1'))[0]
  expect(Math.abs(s.x1 - 800)).toBeLessThan(6)
  expect(Math.abs(s.y1 - 300)).toBeLessThan(6)
  const flat = firstImage(await readReport(pc, 'r_b1')).originalId
  expect(await idb(pc, 'red', { store: 'originals', key: flat, box: { x: 780, y: 280, w: 240, h: 240 } })).toBeGreaterThan(100)
  await pc.context().close()
})

test('B5+B2: nieudany „Nadpisz" nie rusza zdjęć starego raportu; udany bierze zdjęcie edytowane na drugim urządzeniu (v1.31)', async ({ page, browser }) => {
  test.setTimeout(300_000)
  await seedOnce(page, serviceReport('r_b2'))
  await failReportWritesWhen(page, 'b5.fail')
  await addPhoto(page, 'r_b2', await bluePhoto(2400, 1800))
  const phone = firstImage(await readReport(page, 'r_b2'))
  const fullSize = await idb(page, 'size', { store: 'originals', key: phone.originalId })
  const pdf1 = await transferPdf(page)

  // Komputer: import, strzałka, odesłanie pliku PDF-ED.
  const pc = await secondDevice(browser)
  await importPdf(pc, pdf1)
  await expect(pc.getByText('Import zakończony')).toBeVisible({ timeout: 30_000 })
  await pc.goto('/#/service/r_b2')
  await openAnnotator(pc)
  const at = await imgToScreen(pc, 1200, 900)
  await dragMouse(pc, at(300, 300), at(700, 600))
  await saveAnnotator(pc)
  await expect.poll(async () => (await savedShapes(pc, 'r_b2')).length).toBe(1)
  const pdf2 = await transferPdf(pc)

  // B5: telefon, „Nadpisz" przy pełnej pamięci — zapis raportu pada.
  await page.goto('/#/reports')
  await page.evaluate(() => sessionStorage.setItem('b5.fail', '1'))
  await importPdf(page, pdf2, 'Nadpisz')
  await expect(page.getByText('Błąd importu')).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => sessionStorage.removeItem('b5.fail'))
  await page.reload()
  // Na dysku stary raport — i jego pliki bez zmian (v1.30: miniatura już ze strzałką).
  const kept = firstImage(await readReport(page, 'r_b2'))
  expect(kept.photoId).toBe(phone.photoId)
  expect(await idb(page, 'red', { store: 'images', key: phone.photoId, rule: 'ink' })).toBe(0)
  expect(await idb(page, 'size', { store: 'originals', key: phone.originalId })).toBe(fullSize)

  // B2: udany „Nadpisz" — oryginał (PDF/ZIP) też ze strzałką, nie sprzed edycji.
  await importPdf(page, pdf2, 'Nadpisz')
  await expect(page.getByText('Import zakończony')).toBeVisible({ timeout: 30_000 })
  const now = firstImage(await readReport(page, 'r_b2'))
  expect(now.shapes.length).toBe(1)
  expect(await idb(page, 'red', { store: 'images', key: now.photoId, rule: 'ink' })).toBeGreaterThan(20)
  expect(await idb(page, 'red', { store: 'originals', key: now.originalId })).toBeGreaterThan(200)
  expect(await idb(page, 'red', { store: 'originals', key: now.editBaseId })).toBe(0)
  await pc.context().close()
})

test('B3: backup bez pliku zdjęcia nie melduje „gotowy" i nie stempluje daty; brak samego wideo — tak (v1.31)', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    Object.defineProperty(navigator, 'share', { value: () => Promise.resolve(), configurable: true })
  })
  await seedOnce(page, serviceReport('r_b3', { actions: [{ id: 'a1', description: 'Czynność', media: [
    { id: 'm1', kind: 'image', photoId: 'p_brak_b3', originalId: 'o_brak_b3', filename: 'x.jpg', description: '' },
  ] }] }))
  await page.goto('/#/reports')
  const lastBackup = () => page.evaluate(() => localStorage.getItem('suresolutions.lastBackupAt'))
  const runBackup = async () => {
    await page.getByRole('button', { name: 'Narzędzia archiwum' }).click()
    await page.getByRole('menuitem', { name: /Backup wszystkich/ }).click()
  }

  await runBackup()
  await expect(page.getByText(/Backup NIEPEŁNY — brak 2 plików zdjęć/)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Backup gotowy')).toHaveCount(0)
  expect(await lastBackup()).toBeNull()

  // Sam brak wideo (plik PDF-ED go nie niesie) — kopia kompletna co do zdjęć.
  await page.evaluate(() => {
    const k = 'suresolutions.report.v2:r_b3'
    const r = JSON.parse(localStorage.getItem(k))
    r.actions[0].media = [{ id: 'v1', kind: 'video', videoId: 'v_brak_b3', filename: 'IMG.MOV', mimeType: 'video/mp4', description: '' }]
    localStorage.setItem(k, JSON.stringify(r))
  })
  await page.reload()
  await runBackup()
  await expect(page.getByText(/Backup gotowy \(bez 1 pliku wideo/)).toBeVisible({ timeout: 30_000 })
  await expect.poll(lastBackup).not.toBeNull()
})

test('B4: PDF-ED wysłany po autozapisie niesie aktualny czas edycji — drugie urządzenie nadpisuje, nie pomija (v1.31)', async ({ page }) => {
  // Seed przy KAŻDYM wczytaniu = drugie urządzenie z wersją sprzed zmiany.
  await seedReports(page, [serviceReport('r_b4')])
  await page.goto('/#/service/r_b4')
  const field = page.locator('input.field-input').first()
  await expect(field).toBeVisible()
  await field.fill('99-404')
  await expect.poll(async () => (await readReport(page, 'r_b4')).updatedAt).not.toBe('2026-11-30T08:00:00.000Z')
  const pdf = await transferPdf(page)

  await page.goto('/#/reports')
  await page.reload()
  expect(JSON.stringify(await readReport(page, 'r_b4'))).not.toContain('99-404')
  await importPdf(page, pdf)   // bez wyboru — domyślna decyzja dialogu
  await expect(page.getByText('Import zakończony')).toBeVisible({ timeout: 30_000 })
  // v1.30: paczka miała czas sprzed zmiany → „ta sama wersja" → Pomiń.
  expect(JSON.stringify(await readReport(page, 'r_b4'))).toContain('99-404')
})

test('B6: spóźniony cache starszej wersji zdjęcia nie trafia do PDF-a (v1.31)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_b6')])
  await addPhoto(page, 'r_b6', await bluePhoto(800, 600))
  const item = firstImage(await readReport(page, 'r_b6'))
  const size = await idb(page, 'size', { store: 'originals', key: item.originalId })
  const red = (await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 220, g: 20, b: 20 } } }).jpeg().toBuffer()).toString('base64')
  // Wpis z innego, starszego oryginału — tak zostawiał go spóźniony zapis z drugiej karty.
  await idb(page, 'put', { store: 'medium', entries: [[item.originalId, { d: 'data:image/jpeg;base64,' + red, w: 800, h: 600, s: size + 1 }]] })

  await savePdf(page)
  // Cache odrzucony i odtworzony z obecnego oryginału (v1.30: czerwony obraz szedł do PDF-a).
  await expect.poll(() => idb(page, 'meta', { store: 'medium', key: item.originalId }), { timeout: 30_000 }).toEqual({ s: size, w: 800, h: 600 })
  expect(await idb(page, 'red', { store: 'medium', key: item.originalId })).toBe(0)
})

// =====================================================================
// v1.32 — audyt v1.29 (AUDYT-2026-12-16.md), zakres D25: A12, A13, A14, A18,
// C1, C3, D3, D4. Każdy test odtwarza scenariusz z audytu.
// =====================================================================

test('A12: zdjęcie, którego nie da się wczytać, daje komunikat w edytorze, nie pusty ekran (v1.32)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a12')])
  await addPhoto(page, 'r_a12', await bluePhoto(600, 400))
  const before = firstImage(await readReport(page, 'r_a12'))
  await idb(page, 'putBlob', { store: 'originals', entries: [[before.originalId, 'to nie jest obraz', 'image/jpeg']] })

  await page.getByRole('button', { name: 'Edytuj zdjęcie (adnotacje)' }).click()
  // v1.31: czarny ekran bez komunikatu, „Zapisz" wyszarzone na zawsze.
  await expect(page.getByTestId('annotator-load-error')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('annotator-load-error')).toContainText('Nie udało się otworzyć zdjęcia')
  await page.getByTestId('annotator-load-error').getByRole('button', { name: 'Zamknij' }).click()
  await expect(page.getByTestId('annotator-load-error')).toHaveCount(0)
  await expect(annotatorSave(page)).toHaveCount(0)
  expect(firstImage(await readReport(page, 'r_a12'))).toEqual(before)
})

test('A13: plik .jpg z pustym MIME (Android) trafia do raportu jako image/jpeg (v1.32)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a13')])
  await page.goto('/#/service/r_a13')
  const b64 = (await bluePhoto(500, 400)).toString('base64')
  // Playwright uzupełnia MIME z nazwy — pusty `type` ustawiamy sami, jak Android.
  await page.evaluate((b) => {
    const input = document.querySelector('input[type="file"][multiple]')
    const bytes = Uint8Array.from(atob(b), (c) => c.charCodeAt(0))
    const dt = new DataTransfer()
    dt.items.add(new File([bytes], 'IMG_android.jpg', { type: '' }))
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, b64)
  // v1.31: „Nie udało się dodać (1): IMG_android.jpg".
  await expect.poll(async () => firstImage(await readReport(page, 'r_a13'))?.mimeType, { timeout: 30_000 }).toBe('image/jpeg')
  await expect(page.getByText(/Nie udało się dodać/)).toHaveCount(0)
  const item = firstImage(await readReport(page, 'r_a13'))
  expect(item.filename).toBe('IMG_android.jpg')
  expect(await idb(page, 'dims', { store: 'originals', key: item.originalId })).toEqual({ w: 500, h: 400 })
})

test('A14: edycja na miniaturze (brak oryginału) zmienia miniaturę, nie zapisuje jej jako oryginału do ZIP (v1.32)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a14')])
  await addPhoto(page, 'r_a14', await bluePhoto(1000, 800))
  const item = firstImage(await readReport(page, 'r_a14'))
  await idb(page, 'clear', { store: 'originals' })

  await openAnnotator(page)
  await expect(page.getByText(/nie ma oryginału tego zdjęcia/)).toBeVisible()
  const at = await imgToScreen(page, 375, 300)
  await dragMouse(page, at(80, 80), at(260, 220))
  await saveAnnotator(page)

  // Miniatura ma adnotację (v1.33, A15: nowa miniatura pod nowym id)…
  await expect.poll(async () => firstImage(await readReport(page, 'r_a14')).photoId, { timeout: 30_000 }).not.toBe(item.photoId)
  const thumbId = firstImage(await readReport(page, 'r_a14')).photoId
  expect(await idb(page, 'red', { store: 'images', key: thumbId })).toBeGreaterThan(0)
  // …a magazyn oryginałów zostaje pusty (v1.31: 375×300 jako „oryginał", ZIP bez pliku UWAGA).
  expect(await idb(page, 'keys', { store: 'originals' })).toEqual([])
  const after = firstImage(await readReport(page, 'r_a14'))
  expect(after.editBaseId).toBeUndefined()
  expect(after.shapes).toBeUndefined()
})

test('A18: dwa szybkie ✎ na dwóch zdjęciach otwierają tylko pierwsze, drugie zostaje nietknięte (v1.32)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a18')])
  await page.goto('/#/service/r_a18')
  await page.locator('input[type="file"][multiple]').first().setInputFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await bluePhoto(800, 600) },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: await bluePhoto(600, 800) },
  ])
  const pens = page.getByRole('button', { name: 'Edytuj zdjęcie (adnotacje)' })
  await expect(pens).toHaveCount(2, { timeout: 60_000 })
  const media = async () => (await readReport(page, 'r_a18')).actions[0].media
  await expect.poll(async () => (await media()).filter((m) => m.originalId).length, { timeout: 30_000 }).toBe(2)

  // Pierwsze zdjęcie z adnotacją (edytor już wczytany — bez opóźnienia chunku).
  await pens.nth(0).click()
  await expect(annotatorSave(page)).toBeEnabled({ timeout: 60_000 })
  const at = await imgToScreen(page, 800, 600)
  await dragMouse(page, at(200, 200), at(500, 400))
  await saveAnnotator(page)
  await expect.poll(async () => ((await media())[0].shapes || []).length).toBe(1)
  const [a0, b0] = await media()

  // Oba ✎ w jednym zadaniu — tak wygląda szybkie dotknięcie dwóch miniatur.
  const tapPen = (i) => page.evaluate((n) => document.querySelectorAll('[aria-label="Edytuj zdjęcie (adnotacje)"]')[n].click(), i)
  await page.evaluate(() => document.querySelectorAll('[aria-label="Edytuj zdjęcie (adnotacje)"]').forEach((b) => b.click()))
  await expect(annotatorSave(page)).toBeEnabled({ timeout: 60_000 })
  await saveAnnotator(page)
  // Przeplot: drugie ✎ dociera, gdy edytor pierwszego już się wyrenderował
  // (wolny odczyt dużego zdjęcia z IndexedDB). v1.31: edytor przełączał się na
  // drugie zdjęcie z kształtami pierwszego i zapisywał je w drugim.
  await tapPen(0)
  await expect(annotatorSave(page)).toBeEnabled({ timeout: 60_000 })
  await tapPen(1)
  await page.waitForTimeout(1000)
  await saveAnnotator(page)

  // v1.31: edytor kończył na drugim zdjęciu (z kształtami pierwszego) i zapisywał je.
  const [a1, b1] = await media()
  expect(b1).toEqual(b0)
  expect(a1.shapes).toEqual(a0.shapes)
})

const missingPhotoService = (id) => serviceReport(id, {
  actions: [{ id: 'a1', description: 'Czynność', media: [
    { id: 'm1', kind: 'image', photoId: 'brak_p', originalId: 'brak_o', filename: 'x.jpg', description: '' },
  ] }],
})

test('C1: PDF z listy raportów ostrzega o brakującym zdjęciu (v1.32)', async ({ page }) => {
  await seedReports(page, [missingPhotoService('r_c1l')])
  await page.goto('/#/reports')
  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /PDF/ }).first().click()
  await dl
  // v1.31: z listy brak zdjęcia znikał po cichu, komunikat „PDF pobrany".
  await expect(page.getByText(/1 zdjęcia nie ma na tym urządzeniu/)).toBeVisible()
})

test('C1: ostrzeżenie o brakującym zdjęciu nie chowa się pod nakładką „Generowanie" (v1.32)', async ({ page }) => {
  await fakeWebShare(page, 'hang')
  await seedReports(page, [missingPhotoService('r_c1f')])
  await page.goto('/#/service/r_c1f')
  await page.getByRole('button', { name: /Udostępnij PDF/ }).click()
  // Okno udostępniania „otwarte" → nakładka zostaje; ostrzeżenie musi być nad nią.
  await expect(page.getByText('Generowanie raportu…')).toBeVisible({ timeout: 120_000 })
  const warn = page.getByRole('button', { name: /1 zdjęcia nie ma na tym urządzeniu/ })
  await expect(warn).toBeVisible({ timeout: 120_000 })
  // trial: Playwright sprawdza, czy kliknięcie trafi w komunikat (v1.31: przechwytywała je nakładka).
  await warn.click({ trial: true, timeout: 5000 })
})

test('C3: „Zapisz ZIP" raportu bez mediów daje PDF z komunikatem o PDF, nie „Paczka ZIP" (v1.32)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_c3d')])
  await page.goto('/#/service/r_c3d')
  const dl = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: /Zapisz ZIP/ }).click()
  const force = page.getByRole('button', { name: 'Pobierz mimo to' })
  await Promise.race([dl, force.click({ timeout: 120_000 }).catch(() => {})])
  expect((await dl).suggestedFilename()).toMatch(/\.pdf$/)
  await expect(page.getByText(/PDF pobrany — raport nie ma zdjęć ani wideo/)).toBeVisible()
  await expect(page.getByText('Paczka ZIP pobrana')).toHaveCount(0)
})

test('C3: „Udostępnij ZIP" raportu bez mediów ogłasza plik jako PDF (v1.32)', async ({ page }) => {
  await fakeWebShare(page, 'ok')
  await seedReports(page, [serviceReport('r_c3s')])
  await page.goto('/#/service/r_c3s')
  await page.getByRole('button', { name: /Udostępnij ZIP/ }).click()
  const force = page.getByRole('button', { name: 'Pobierz mimo to' })
  if (await force.isVisible({ timeout: 2000 }).catch(() => false)) await force.click()
  await expect(page.getByText(/Udostępniono PDF — raport nie ma zdjęć ani wideo/)).toBeVisible({ timeout: 120_000 })
  const calls = await page.evaluate(() => window.__shareCalls)
  // v1.31: „…pdf|application/zip" — iOS chował wtedy Teams i Outlooka.
  expect(calls).toEqual([[expect.stringMatching(/\.pdf\|application\/pdf$/)]])
})

test('D3: data w nagłówku podsumowania przesuwa sesję i zatrzymania o tyle samo dni (v1.32)', async ({ page }) => {
  const at = (s) => new Date(s).toISOString()
  await seedReports(page, [nightReport('r_d3', {
    manual: false,
    sessionStartAt: at('2026-11-20T08:00:00'),
    sessionEndAt: at('2026-11-20T16:00:00'),
    stops: [{ id: 's1', startAt: at('2026-11-20T10:00:00'), endAt: at('2026-11-20T10:10:00'), durationMs: 600_000, reason: 'Awaria', customReason: '', comment: '', media: [] }],
  })])
  await page.goto('/#/commissioning/r_d3')
  await page.locator('input[type="date"]:not(#sess-date)').fill('2026-11-23')
  // v1.31: nagłówek zmieniał tylko siebie — sesja i zatrzymanie zostawały 20.11.
  await expect.poll(async () => localDay((await readReport(page, 'r_d3')).sessionStartAt)).toBe('2026-11-23')
  const r = await readReport(page, 'r_d3')
  expect(r.header.date).toBe('2026-11-23')
  expect(new Date(r.sessionStartAt).getHours()).toBe(8)
  expect(new Date(r.sessionEndAt) - new Date(r.sessionStartAt)).toBe(8 * 3600_000)
  expect(r.stops[0].startAt).toBe(at('2026-11-23T10:00:00'))
  expect(new Date(r.stops[0].endAt) - new Date(r.stops[0].startAt)).toBe(600_000)
})

test('D4: „Uzupełnij" z listy raportów otwiera raport na sekcji z brakiem (v1.32)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_d4l', { receivedBy: '' })])
  await page.goto('/#/reports')
  await page.getByRole('button', { name: /PDF/ }).first().click()
  await expect(page.getByText(/Odbiór prac — kto odebrał/)).toBeVisible()
  await page.getByRole('button', { name: 'Uzupełnij' }).click()
  // v1.31: okno znikało, lista zostawała — „Uzupełnij" nic nie robiło.
  await expect(page).toHaveURL(/#\/?service\/r_d4l$/)
  await expect(page.locator('#sec-f')).toBeInViewport({ timeout: 5000 })
})

test('D4: „Uzupełnij" w uruchomieniu przewija do godzin sesji (v1.32)', async ({ page }) => {
  await seedReports(page, [nightReport('r_d4c', { manual: false, sessionEndAt: null })])
  await page.goto('/#/commissioning/r_d4c')
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.getByRole('button', { name: /Zapisz PDF/ }).click()
  await expect(page.getByText(/Sesja nie została zakończona/)).toBeVisible()
  await page.getByRole('button', { name: 'Uzupełnij' }).click()
  // v1.31: cel „sec-header" nie istniał w uruchomieniu — strona stała w miejscu.
  await expect(page.locator('#sec-session')).toBeInViewport({ timeout: 5000 })
  await expect(page.locator('#sess-end')).toBeInViewport()
})

// =====================================================================
// v1.33 — audyt v1.29 (AUDYT-2026-12-16.md), zakres D25: A16, A15.
// =====================================================================

// Wczytanie obrazu (miniatura przy imporcie zdjęcia) opóźnione o
// window.__slowImg ms — tak wygląda duże zdjęcie z aparatu na telefonie.
const slowImageLoads = (page) => page.evaluate(() => {
  const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'onload')
  Object.defineProperty(HTMLImageElement.prototype, 'onload', {
    configurable: true,
    get() { return d.get.call(this) },
    set(fn) {
      d.set.call(this, typeof fn === 'function' ? function (...a) {
        const ms = window.__slowImg || 0
        if (ms) setTimeout(() => fn.apply(this, a), ms)
        else fn.apply(this, a)
      } : fn)
    },
  })
})

test('A16: zdjęcie wczytane do obserwacji A nie cofa tekstu wpisanego w tym czasie w obserwacji B (v1.33)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a16n', { observations: [
    { id: 'o1', text: 'Obserwacja A', media: [] },
    { id: 'o2', text: '', media: [] },
  ] })])
  await page.goto('/#/service/r_a16n')
  const inputs = page.locator('input[type="file"][multiple]')
  await expect(inputs).toHaveCount(3) // czynność + dwie obserwacje
  await slowImageLoads(page)
  await page.evaluate(() => { window.__slowImg = 2500 })
  await inputs.nth(1).setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: await bluePhoto(800, 600) })
  await expect(page.getByText('Przetwarzanie…')).toBeVisible()
  await page.getByPlaceholder('Co zauważyłeś podczas wizyty?').nth(1).fill('Wyciek oleju przy pompie')

  await expect.poll(async () => (await readReport(page, 'r_a16n')).observations[0].media.length, { timeout: 30_000 }).toBe(1)
  await page.waitForTimeout(700) // autozapis (300 ms)
  // v1.32: koniec importu wstawiał listę z chwili jego startu — tekst B znikał.
  const obs = (await readReport(page, 'r_a16n')).observations
  expect(obs.map((o) => o.text)).toEqual(['Obserwacja A', 'Wyciek oleju przy pompie'])
  expect(obs[1].media).toEqual([])
  await expect(page.getByPlaceholder('Co zauważyłeś podczas wizyty?').nth(1)).toHaveValue('Wyciek oleju przy pompie')
})

test('A16: zdjęcie zatrzymania wczytane po „Zapisz i wznów" trafia do tego zatrzymania, nie do następnego (v1.33)', async ({ page }) => {
  await seedReports(page, [commissioningReport('r_a16s')])
  await page.goto('/#/commissioning/r_a16s')
  await page.getByRole('button', { name: /ZATRZYMANIE MASZYNY/ }).click()
  await page.locator('#stop-reason').selectOption({ index: 1 })
  await slowImageLoads(page)
  await page.evaluate(() => { window.__slowImg = 2500 })
  await page.locator('input[type="file"][multiple]').last().setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: await bluePhoto(800, 600) })
  await expect(page.getByText('Przetwarzanie…')).toBeVisible()
  // Wznowienie w trakcie importu i od razu zatrzymanie B.
  await page.getByRole('button', { name: /Zapisz i wznów/ }).click()
  await page.getByRole('button', { name: /ZATRZYMANIE MASZYNY/ }).click()
  await expect(page.locator('#stop-reason')).toHaveValue('')

  // v1.32: zdjęcie lądowało w zatrzymaniu B, a zapisane A zostawało bez niego.
  await expect.poll(async () => (await readReport(page, 'r_a16s')).stops[0]?.media?.length ?? 0, { timeout: 30_000 }).toBe(1)
  await page.waitForTimeout(700)
  const r = await readReport(page, 'r_a16s')
  expect(r.stops).toHaveLength(1)
  expect(r.stops[0].media[0].originalId).toBeTruthy()
  expect(r.activeStop.media).toEqual([])
  expect(r.activeStop.id).toBeTruthy()
  expect(r.activeStop.id).not.toBe(r.stops[0].id)
})

test('A15: błąd w połowie zapisu adnotacji nie rusza zdjęcia i zostawia edytor otwarty; ponowny zapis podmienia całą wersję (v1.33)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_a15')])
  await addPhoto(page, 'r_a15', await bluePhoto(1000, 800))
  await openAnnotator(page)
  let at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(300, 300), at(600, 500))
  await saveAnnotator(page)
  await expect.poll(async () => (await savedShapes(page, 'r_a15')).length).toBe(1)
  const before = firstImage(await readReport(page, 'r_a15'))

  // Druga edycja: strzałka + kadr (zmienia czystą bazę). Zapis pada na drugim
  // pliku w magazynie oryginałów — v1.32 miało już wtedy podmienioną bazę.
  await openAnnotator(page)
  at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(400, 600), at(600, 700))
  await page.getByRole('button', { name: 'Kadruj' }).click()
  at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(60, 48), at(200, 150))
  await page.getByRole('button', { name: 'Zastosuj kadr' }).click()
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    window.__a15n = 0
    IDBObjectStore.prototype.put = function (...a) {
      const req = put.apply(this, a)
      if (this.name === 'originals' && ++window.__a15n === 2) this.transaction.abort()
      return req
    }
  })
  await annotatorSave(page).click()
  await expect(page.getByText(/Nie udało się zapisać zdjęcia/)).toBeVisible({ timeout: 30_000 })
  await expect(annotatorSave(page)).toBeEnabled()
  await page.waitForTimeout(700)
  // Raport i pliki bez zmian: te same id i kształty, baza bez kadru.
  expect(firstImage(await readReport(page, 'r_a15'))).toEqual(before)
  expect(await idb(page, 'dims', { store: 'originals', key: before.editBaseId })).toEqual({ w: 1000, h: 800 })
  expect(await idb(page, 'red', { store: 'originals', key: before.editBaseId })).toBe(0)
  expect(await idb(page, 'red', { store: 'originals', key: before.originalId })).toBeGreaterThan(200)

  // Ponowny zapis bez awarii: cała wersja pod nowymi id.
  await page.evaluate(() => { window.__a15n = -1e9 })
  await saveAnnotator(page)
  await expect.poll(async () => (await savedShapes(page, 'r_a15')).length).toBe(2)
  const after = firstImage(await readReport(page, 'r_a15'))
  for (const k of ['editBaseId', 'originalId', 'photoId']) expect(after[k]).not.toBe(before[k])
  const base = await idb(page, 'dims', { store: 'originals', key: after.editBaseId })
  expect(Math.abs(base.w - 740)).toBeLessThan(10)
  expect(Math.abs(base.h - 602)).toBeLessThan(10)
  expect(await idb(page, 'dims', { store: 'originals', key: after.originalId })).toEqual(base)
  expect(await idb(page, 'red', { store: 'originals', key: after.editBaseId })).toBe(0)
  // Poprzednia wersja znika po udanym zapisie raportu (kolejka kasowania, D9).
  await expect.poll(async () => {
    const keys = await idb(page, 'keys', { store: 'originals' })
    return [before.editBaseId, before.originalId].filter((k) => keys.includes(k))
  }, { timeout: 30_000 }).toEqual([])
  expect(await idb(page, 'keys', { store: 'images' })).not.toContain(before.photoId)
})

// =====================================================================
// v1.34 — audyt v1.29: A17 (Z21, pamięć płócien edytora) i D5 (układ na telefonie).
// =====================================================================

// Śledzi płótna strony. Przy każdym toBlob zapamiętuje, ile dużych płócien poza
// ekranem (baza, wynik, czysta baza) żyje naraz — to szczyt pamięci zapisu.
const trackCanvases = (page) => page.addInitScript(() => {
  const create = Document.prototype.createElement
  const BIG = 1_000_000
  window.__cv = []
  window.__cvPeak = 0
  window.__cvBig = () => window.__cv.filter((c) => !c.isConnected && c.width * c.height >= BIG).length
  Document.prototype.createElement = function (tag, ...rest) {
    const el = create.call(this, tag, ...rest)
    if (String(tag).toLowerCase() === 'canvas') window.__cv.push(el)
    return el
  }
  const toBlob = HTMLCanvasElement.prototype.toBlob
  HTMLCanvasElement.prototype.toBlob = function (...a) {
    window.__cvPeak = Math.max(window.__cvPeak, window.__cvBig())
    return toBlob.apply(this, a)
  }
})
// Płótna, które po zamknięciu edytora nadal trzymają piksele.
const liveCanvases = (page) => page.evaluate(() => window.__cv.filter((c) => c.width * c.height > 0).map((c) => `${c.width}x${c.height}`))

test('A17: edytor zwalnia płótna po kadrze, obrocie, zapisie i zamknięciu; zapis trzyma najwyżej dwa naraz (v1.34)', async ({ page }) => {
  await trackCanvases(page)
  await seedReports(page, [serviceReport('r_a17')])
  await addPhoto(page, 'r_a17', await bluePhoto(2000, 1600))
  await openAnnotator(page)
  let at = await imgToScreen(page, 2000, 1600)
  await dragMouse(page, at(600, 600), at(1200, 1000))
  // Kadr (domyślna ramka, margines 6 %) i obrót — każdy tworzy nową bazę.
  await page.getByRole('button', { name: 'Kadruj' }).click()
  await page.getByRole('button', { name: 'Zastosuj kadr' }).click()
  await page.getByRole('button', { name: 'Obróć' }).click()
  // Dopóki edytor jest otwarty, żyje tylko bieżąca baza (v1.33: także baza sprzed kadru).
  expect(await page.evaluate(() => window.__cvBig())).toBe(1)
  await saveAnnotator(page)
  await expect.poll(async () => (await savedShapes(page, 'r_a17')).length).toBe(1)
  const base = await idb(page, 'dims', { store: 'originals', key: firstImage(await readReport(page, 'r_a17')).editBaseId })
  expect(Math.abs(base.w - 1408)).toBeLessThan(4)
  expect(Math.abs(base.h - 1760)).toBeLessThan(4)
  // v1.33: przy kodowaniu czystej bazy żyły 4 pełne płótna (dwie stare bazy, wynik, czysta baza).
  expect(await page.evaluate(() => window.__cvPeak)).toBeLessThanOrEqual(2)
  // Po zamknięciu żadne płótno nie trzyma pikseli (także widok i miniatura).
  await expect.poll(() => liveCanvases(page)).toEqual([])

  // „Anuluj” po obrocie też zwalnia obróconą bazę.
  await openAnnotator(page)
  await page.getByRole('button', { name: 'Obróć' }).click()
  await page.locator('div.fixed.inset-0.bg-black').getByRole('button', { name: 'Anuluj', exact: true }).click()
  await expect(annotatorSave(page)).toHaveCount(0)
  await expect.poll(() => liveCanvases(page)).toEqual([])
})

test('kadr: „Zastosuj kadr” kończy kadrowanie i przycina raz — „Zapisz” nie przycina drugi raz (regres v1.30, poprawka v1.34)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_crop1')])
  // Niebieskie zdjęcie z czerwonym pasem x < 100 — po kadrze od x = 60 pas ma 40 px.
  const stripe = await sharp({ create: { width: 100, height: 800, channels: 3, background: { r: 220, g: 30, b: 30 } } }).png().toBuffer()
  const photo = await sharp({ create: { width: 1000, height: 800, channels: 3, background: { r: 40, g: 90, b: 200 } } })
    .composite([{ input: stripe, left: 0, top: 0 }]).jpeg({ quality: 95 }).toBuffer()
  await addPhoto(page, 'r_crop1', photo)
  await openAnnotator(page)
  await page.getByRole('button', { name: 'Kadruj' }).click()
  await expect(page.getByText('Kadrowanie', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Zastosuj kadr' }).click()
  // v1.33: przycisk rzucał wyjątek, edytor zostawał w trybie kadru.
  await expect(page.getByText('Adnotacje', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Obróć' })).toBeVisible()
  await saveAnnotator(page)
  await expect.poll(async () => firstImage(await readReport(page, 'r_crop1'))?.editBaseId || null).not.toBeNull()
  const key = firstImage(await readReport(page, 'r_crop1')).editBaseId
  expect(await idb(page, 'dims', { store: 'originals', key })).toEqual({ w: 880, h: 704 })
  // Pas 60–99 oryginału → kolumny 0–39 bazy. v1.33 przycinało drugi raz (od x = 120): 0 czerwonych.
  expect(await idb(page, 'red', { store: 'originals', key, box: { x: 0, y: 0, w: 40, h: 704 } })).toBeGreaterThan(25_000)
  expect(await idb(page, 'red', { store: 'originals', key, box: { x: 45, y: 0, w: 800, h: 704 } })).toBe(0)
})

// ===== D5 (audyt v1.29, E2/E3/E4/E6, v1.35): układ na telefonie =====
const PHONE = { width: 375, height: 812 }
const d5Stops = () => [
  { id: 's1', startAt: new Date(Date.now() - 2400_000).toISOString(), endAt: new Date(Date.now() - 1920_000).toISOString(), durationMs: 480_000, reason: 'Zacięcie detalu', customReason: '', comment: 'Detal zablokował się w podajniku, trzeba było rozebrać osłonę', media: [{ id: 'm1', kind: 'image', photoId: 'p_d5', filename: 'a.jpg', description: '' }] },
  { id: 's2', startAt: new Date(Date.now() - 1200_000).toISOString(), endAt: new Date(Date.now() - 1020_000).toISOString(), durationMs: 180_000, reason: 'Inne', customReason: '', comment: '', media: [] },
]
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test('D5/E2: pasek górny przy 320 i 375 px — „Odrzuć" nie nachodzi na fazę sesji (v1.35)', async ({ page }) => {
  await seedReports(page, [commissioningReport('r_e2')])
  // Szerokość tekstu zależy od czcionki systemu — 320 px (iPhone SE 1. gen.)
  // nie mieści paska w jednej linii przy żadnej.
  for (const width of [320, PHONE.width]) {
    await page.setViewportSize({ width, height: 700 })
    await page.goto('/#/commissioning/r_e2')
    const discard = page.getByRole('button', { name: '🗑 Odrzuć' })
    const phase = page.getByText('Faza 2: Logowanie na żywo')
    await expect(phase).toBeVisible()
    const a = await discard.boundingBox()
    const b = await phase.boundingBox()
    expect(overlaps(a, b), `${width} px: Odrzuć ${JSON.stringify(a)} vs faza ${JSON.stringify(b)}`).toBe(false)
    expect(b.x + b.width).toBeLessThanOrEqual(width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})

test('D5/E3: log zatrzymań na telefonie to karty z „Edytuj" na ekranie; na szerokim — tabela (v1.35)', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await seedReports(page, [commissioningReport('r_e3', { stops: d5Stops() })])
  await page.goto('/#/commissioning/r_e3')
  await expect(page.getByTestId('stops-cards')).toBeVisible()
  await expect(page.locator('table')).toHaveCount(0)
  // Czas w jednej linii (v1.34: „8 min 0 s" w trzech).
  const dur = page.getByTestId('stops-cards').getByText('8 min 0 s')
  expect((await dur.boundingBox()).height).toBeLessThan(30)
  await expect(page.getByTestId('stops-cards').getByText('📷 1')).toBeVisible()
  await expect(page.getByText('Detal zablokował się w podajniku', { exact: false })).toBeVisible()
  // „Edytuj" w całości na ekranie, bez przewijania w bok.
  const edit = page.getByRole('button', { name: 'Edytuj zatrzymanie 1' })
  const box = await edit.boundingBox()
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width)
  await edit.click()
  await expect(page.getByText('Edytuj zatrzymanie')).toBeVisible()

  // Szeroki ekran: dalej tabela z kolumnami, jedna wersja w DOM.
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.reload()
  await expect(page.locator('table').getByText('Komentarz')).toBeVisible()
  await expect(page.getByTestId('stops-cards')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Edytuj zatrzymanie/ })).toHaveCount(2)
})

test('D5/E4: po przewinięciu do obserwacji pasek ze stoperem i „ZATRZYMAJ" zostaje na ekranie (v1.35)', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await seedReports(page, [commissioningReport('r_e4', {
    stops: d5Stops(),
    observations: [1, 2, 3].map((n) => ({ id: `o${n}`, text: `Obserwacja ${n}`, media: [] })),
  })])
  await page.goto('/#/commissioning/r_e4')
  const bar = page.getByRole('region', { name: 'Pasek sesji' })
  await expect(page.getByRole('button', { name: /ZATRZYMANIE MASZYNY/ })).toBeInViewport()
  await expect(bar).toHaveCount(0)

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(page.getByRole('button', { name: /ZATRZYMANIE MASZYNY/ })).not.toBeInViewport()
  await expect(bar).toBeVisible()
  const stopBtn = bar.getByRole('button', { name: '⏸ ZATRZYMAJ' })
  await expect(stopBtn).toBeInViewport()
  // Pasek leży tuż pod nagłówkiem apki, nie odjeżdża z treścią.
  const header = await page.locator('header').first().boundingBox()
  const barBox = await bar.boundingBox()
  expect(barBox.y).toBeGreaterThanOrEqual(header.y + header.height - 1)
  expect(barBox.y).toBeLessThan(header.y + header.height + 24)

  await stopBtn.click()
  await expect(page.locator('#stop-reason')).toBeVisible()
  await expect.poll(async () => (await readReport(page, 'r_e4')).phase).toBe('stopped')
  await page.getByRole('button', { name: 'Anuluj zatrzymanie' }).click()
  await expect.poll(async () => (await readReport(page, 'r_e4')).phase).toBe('running')

  // Powrót na górę — duży przycisk widać, pasek znika.
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(bar).toHaveCount(0)
})

test('D5/E6: karta na Starcie i w liście raportów prowadzi klientem i projektem, numer niżej (v1.35)', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await seedReports(page, [commissioningReport('r_e6', {
    header: { ...commissioningReport('x').header, reportNumber: 'URU-99-300-2026-12-16-DLUGI', client: 'Fabryka Okien' },
  })])
  await page.goto('/#/')
  const recent = page.getByRole('button').filter({ hasText: 'Fabryka Okien · Linia' })
  await expect(recent).toBeVisible()
  await expect(recent).toContainText('URU-99-300-2026-12-16-DLUGI')

  await page.goto('/#/reports')
  await expect(page.getByText('Fabryka Okien · Linia', { exact: true })).toBeVisible()
  await expect(page.getByText(/Nr: URU-99-300-2026-12-16-DLUGI · Maszyna: Wtryskarka/)).toBeVisible()
})

// =====================================================================
// v1.36 — audyt v1.29, zakres D27: C2, audyt-D6, -D7, -D8. Każdy pada na v1.35.
// =====================================================================

test('C2: uszkodzone zdjęcie — przekreślona ramka z napisem w PDF-ie i ostrzeżenie (v1.36)', async ({ page }) => {
  const jpg = await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 30, g: 110, b: 180 } } }).jpeg().toBuffer()
  const good = 'data:image/jpeg;base64,' + jpg.toString('base64')
  await seedReports(page, [serviceReport('r_c2', {
    actions: [{ id: 'a1', description: 'Wymiana', media: [
      { id: 'm1', kind: 'image', photoId: 'p_c2_bad', filename: 'zly.jpg', description: '' },
      { id: 'm2', kind: 'image', photoId: 'p2', dataUrl: good, filename: 'dobry.jpg', description: '' },
    ] }],
  })])
  await page.goto('/#/service/r_c2')
  // Miniatura jest, ale to nie obraz — jsPDF i tak by ją osadził jako pustą ramkę.
  await idb(page, 'put', { store: 'images', entries: [['p_c2_bad', 'data:image/jpeg;base64,AAAA']] })
  const text = await pdfText(await savePdf(page))
  await expect(page.getByText(/1 zdjęcie ma uszkodzony plik/)).toBeVisible()
  await expect(page.getByText(/nie ma na tym urządzeniu/)).toHaveCount(0)
  expect(text).toMatch(/Zdjęcie 1 \/ 2/)
  expect(text).toContain('Uszkodzony plik zdjęcia')
  expect(text).toMatch(/Zdjęcie 2 \/ 2/)
})

test('audyt-D6: „Zapisz i wyjdź" przy konflikcie kart zostaje w raporcie, edycja nie ginie (v1.36)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_d6')])
  await page.goto('/#/service/r_d6')
  const first = page.locator('input.field-input').first()
  await expect(first).toHaveValue('99-100')
  // „Inna karta" zapisuje raport (jak w W7 — bez zdarzenia 'storage').
  await page.evaluate(() => {
    const k = 'suresolutions.report.v2:r_d6'
    const r = JSON.parse(localStorage.getItem(k))
    r.header.projectName = 'Z innej karty'
    r.updatedAt = new Date(Date.now() + 1000).toISOString()
    localStorage.setItem(k, JSON.stringify(r))
  })
  // Edycja i od razu wyjście — zapis przy wyjściu trafia na konflikt.
  await first.fill('66-666')
  await page.getByRole('button', { name: 'Zapisz i wyjdź' }).click()
  await expect(page.getByText(/Raport nie został zamknięty/)).toBeVisible()
  await expect(page.getByText('Ten raport zmieniono w innej karcie')).toBeVisible()
  expect(page.url()).toContain('#/service/r_d6')
  await expect(first).toHaveValue('66-666')
  // Górne „← Strona główna" tak samo.
  await page.getByRole('button', { name: '← Strona główna' }).click()
  await page.waitForTimeout(300)
  expect(page.url()).toContain('#/service/r_d6')
  expect(await projectNumberOnDisk(page, 'r_d6')).toBe('99-100')

  // Po wyborze wersji wyjście działa, a edycja jest na dysku.
  await page.getByRole('button', { name: 'Zachowaj moją wersję' }).click()
  await page.getByRole('button', { name: 'Zapisz i wyjdź' }).click()
  await expect(page.getByRole('button', { name: /Nowy raport/ })).toBeVisible()
  expect(await projectNumberOnDisk(page, 'r_d6')).toBe('66-666')
})

test('audyt-D6: nieudany zapis przy „Zapisz i wyjdź" pyta, zanim zmiany przepadną (v1.36)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_d6b')])
  await failReportWritesWhen(page, 'd6b.fail')
  await page.goto('/#/service/r_d6b')
  const first = page.locator('input.field-input').first()
  await expect(first).toHaveValue('99-100')
  await page.evaluate(() => sessionStorage.setItem('d6b.fail', '1'))
  await first.fill('77-777')
  await page.getByRole('button', { name: 'Zapisz i wyjdź' }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg).toContainText('Ostatnich zmian nie udało się zapisać')
  await dlg.getByRole('button', { name: 'Zostań' }).click()
  expect(page.url()).toContain('#/service/r_d6b')
  await expect(first).toHaveValue('77-777')
  // Miejsce wróciło → wyjście zapisuje i wychodzi bez pytania.
  await page.evaluate(() => sessionStorage.removeItem('d6b.fail'))
  await page.getByRole('button', { name: 'Zapisz i wyjdź' }).click()
  await expect(page.getByRole('button', { name: /Nowy raport/ })).toBeVisible()
  expect(await projectNumberOnDisk(page, 'r_d6b')).toBe('77-777')
})

test('audyt-D7: nieudane usunięcie wpisu nie kasuje zdjęć i nie melduje „usunięty" (v1.36)', async ({ page }) => {
  const own = { id: 'm1', kind: 'image', photoId: 'p_d7', originalId: 'o_d7' }
  await seedReports(page, [serviceReport('r_d7', { actions: [{ id: 'a1', description: 'Do usunięcia', media: [own] }] })])
  await page.addInitScript(() => {
    const orig = Storage.prototype.removeItem
    Storage.prototype.removeItem = function (k) {
      if (sessionStorage.getItem('d7.fail') && String(k).startsWith('suresolutions.report.v2:')) {
        throw new Error('symulowany błąd usuwania')
      }
      return orig.call(this, k)
    }
  })
  await page.goto('/#/reports')
  await idb(page, 'put', { store: 'images', entries: [['p_d7', 'data:image/jpeg;base64,AAAA']] })
  await idb(page, 'put', { store: 'originals', entries: [['o_d7', 'blob']] })
  const deleteViaMenu = async () => {
    const row = page.locator('li, article, div').filter({ hasText: 'RPT-r_d7' })
      .filter({ has: page.getByRole('button', { name: 'Więcej akcji' }) }).last()
    await row.getByRole('button', { name: 'Więcej akcji' }).click()
    await page.getByRole('menuitem', { name: /Usuń raport/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Usuń' }).click()
  }

  await page.evaluate(() => sessionStorage.setItem('d7.fail', '1'))
  await deleteViaMenu()
  await expect(page.getByText(/Nie udało się usunąć raportu/)).toBeVisible()
  await expect(page.getByText('Raport usunięty')).toHaveCount(0)
  await expect(page.getByText('RPT-r_d7')).toBeVisible()
  await page.waitForTimeout(500)
  expect((await allReports(page)).map((r) => r.id)).toEqual(['r_d7'])
  expect(await idb(page, 'keys', { store: 'images' })).toContain('p_d7')
  expect(await idb(page, 'keys', { store: 'originals' })).toContain('o_d7')

  // Bez błędu — wpis znika, a z nim pliki.
  await page.evaluate(() => sessionStorage.removeItem('d7.fail'))
  await deleteViaMenu()
  await expect(page.getByText('Raport usunięty')).toBeVisible()
  expect(await allReports(page)).toEqual([])
  await expect.poll(async () => (await idb(page, 'keys', { store: 'originals' })).includes('o_d7')).toBe(false)
})

test('audyt-D8: zmiana daty sesji na żywo zachowuje sekundy znaczników (v1.36)', async ({ page }) => {
  const at = (s) => new Date(`2026-12-16T08:00:${s}`).toISOString()
  await seedReports(page, [commissioningReport('r_d8', {
    phase: 'finished', sessionStartAt: at('10'), sessionEndAt: at('50'),
    stops: [{ id: 's1', startAt: at('20.500'), endAt: at('35.500'), durationMs: 15_000, reason: 'Awaria', customReason: '', comment: '', media: [] }],
  })])
  await page.goto('/#/commissioning/r_d8')
  await page.locator('#sess-date').fill('2026-12-17')
  await expect.poll(async () => localDay((await readReport(page, 'r_d8')).sessionStartAt)).toBe('2026-12-17')
  const r = await readReport(page, 'r_d8')
  expect(new Date(r.sessionStartAt).getSeconds()).toBe(10)
  expect(new Date(r.sessionEndAt) - new Date(r.sessionStartAt)).toBe(40_000)
  expect(localDay(r.stops[0].startAt)).toBe('2026-12-17')
  expect(new Date(r.stops[0].startAt) - new Date(r.sessionStartAt)).toBe(10_500)
  expect(new Date(r.stops[0].endAt) - new Date(r.stops[0].startAt)).toBe(15_000)
})

// =====================================================================
// v1.37 — audyt v1.29, zakres D27: C5, reszta E6, P7. Każdy pada na v1.36.
// =====================================================================

test('C5: dostępność % na podsumowaniu sesji i w PDF-ie (v1.37)', async ({ page }) => {
  // Przykład z audytu (E7): 8 h 30 min sesji, 26 min przestojów → 94,9 %.
  const at = (hm) => new Date(`2026-12-16T${hm}:00`).toISOString()
  await seedReports(page, [commissioningReport('r_c5', {
    phase: 'finished', status: 'completed', sessionStartAt: at('06:00'), sessionEndAt: at('14:30'),
    stops: [
      { id: 's1', startAt: at('08:00'), endAt: at('08:20'), durationMs: 20 * 60_000, reason: 'Awaria', customReason: '', comment: '', media: [] },
      { id: 's2', startAt: at('11:00'), endAt: at('11:06'), durationMs: 6 * 60_000, reason: 'Zacięcie detalu', customReason: '', comment: '', media: [] },
    ],
  })])
  await page.goto('/#/commissioning/r_c5')
  const summary = page.locator('.card', { hasText: 'Podsumowanie sesji' })
  await expect(summary.getByText('Dostępność', { exact: true })).toBeVisible()
  await expect(summary.getByText('94,9 %', { exact: true })).toBeVisible()

  const text = await pdfText(await savePdf(page))
  expect(text).toContain('DOSTĘPNOŚĆ')
  expect(text).toContain('94,9 %')
})

test('E6: trwająca sesja uruchomienia — własny znacznik na kartach i pierwsze miejsce w „Wróć do pracy" (v1.37)', async ({ page }) => {
  const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
  await seedReports(page, [
    commissioningReport('r_e6_run', { updatedAt: ago(600) }),
    commissioningReport('r_e6_stop', { phase: 'stopped', updatedAt: ago(900), activeStop: { startAt: ago(5), reason: '', customReason: '', comment: '', media: [] } }),
    serviceReport('r_e6_a', { updatedAt: ago(1) }),
    serviceReport('r_e6_b', { updatedAt: ago(2) }),
    serviceReport('r_e6_c', { updatedAt: ago(3) }),
    commissioningReport('r_e6_done', { phase: 'finished', status: 'completed', sessionEndAt: ago(30), updatedAt: ago(4) }),
  ])
  await page.goto('/')
  const recent = page.locator('section', { hasText: 'Wróć do pracy' }).getByRole('button')
  // v1.36: trzy najnowsze serwisy — obie trwające sesje wypadały z pulpitu.
  await expect(recent).toHaveCount(3)
  await expect(recent.nth(0)).toContainText('URU-r_e6_run')
  await expect(recent.nth(0).locator('[data-status]')).toHaveText('Sesja trwa')
  await expect(recent.nth(1)).toContainText('URU-r_e6_stop')
  await expect(recent.nth(1).locator('[data-status]')).toHaveText('Postój trwa')
  await expect(recent.nth(2)).toContainText('RPT-r_e6_a')
  await expect(recent.nth(2).locator('[data-status]')).toHaveText('Roboczy')

  await page.goto('/#/reports')
  const badge = (no) => page.locator('.card', { hasText: no }).locator('[data-status]')
  await expect(badge('URU-r_e6_run')).toHaveText('Sesja trwa')
  await expect(badge('URU-r_e6_stop')).toHaveText('Postój trwa')
  await expect(badge('URU-r_e6_done')).toHaveText('🔒 Ukończony')
  await expect(badge('RPT-r_e6_a')).toHaveText('Roboczy')
})

test('P7: strzałka ma kontrastową obwódkę, „Brak" ją wyłącza, kształt sprzed v1.37 zostaje bez niej (v1.37)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_p7')])
  await addPhoto(page, 'r_p7', await bluePhoto(1000, 800))
  await openAnnotator(page)
  let at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(150, 200), at(450, 200)) // domyślnie obwódka cienka
  await page.getByRole('button', { name: 'Odznacz' }).click()
  await page.getByRole('button', { name: 'Obwódka brak' }).click()
  at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(550, 600), at(850, 600))
  await saveAnnotator(page)

  await expect.poll(async () => (await savedShapes(page, 'r_p7')).length).toBe(2)
  const [withOutline, without] = await savedShapes(page, 'r_p7')
  expect(withOutline.o).toBeGreaterThan(0)
  expect(without.o).toBe(0)
  // Czerwona strzałka → ciemna obwódka (mocniejszy kontrast niż biała).
  const dark = async (box) => idb(page, 'red', { store: 'originals', key: firstImage(await readReport(page, 'r_p7')).originalId, rule: 'dark', box })
  const top = { x: 100, y: 120, w: 400, h: 160 }
  const bottom = { x: 500, y: 520, w: 400, h: 160 }
  expect(await dark(top)).toBeGreaterThan(300)
  expect(await dark(bottom)).toBeLessThan(20)

  // Kształt zapisany przed v1.37 (bez pola `o`) po ponownym zapisie wygląda jak dawniej.
  // Najpierw wyjście z raportu (zapisuje stan z pamięci), potem zmiana danych
  // „z innej karty" — zdarzenie storage unieważnia pamięć podręczną raportów.
  // Bez reload — skrypt startowy seedReports nadpisałby raport wersją bez zdjęcia.
  await page.goto('/#/reports')
  await expect(page.getByText('RPT-r_p7')).toBeVisible()
  await page.evaluate(() => {
    const k = 'suresolutions.report.v2:r_p7'
    const r = JSON.parse(localStorage.getItem(k))
    for (const s of r.actions[0].media.find((m) => m.kind === 'image').shapes) delete s.o
    localStorage.setItem(k, JSON.stringify(r))
    window.dispatchEvent(new StorageEvent('storage', { key: k }))
  })
  await page.goto('/#/service/r_p7')
  await openAnnotator(page)
  await saveAnnotator(page)
  await expect.poll(() => dark(top), { timeout: 30_000 }).toBeLessThan(20)
})

// =====================================================================
// v1.38 (D27): C4 — załącznik zdjęć PDF
// =====================================================================

test('C4: załącznik PDF — zawsze 2 zdjęcia z opisem na stronę, długi opis zmniejsza zdjęcie (v1.38)', async ({ page }) => {
  // Zdjęcie 4:3 z opisem dawniej zajmowało całą stronę (drugie nie mieściło się o 0,1 mm).
  const jpg = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: { r: 30, g: 110, b: 180 } } }).jpeg().toBuffer()
  const dataUrl = 'data:image/jpeg;base64,' + jpg.toString('base64')
  const long = 'Widok przenośnika po regulacji napięcia pasa i wymianie rolek prowadzących, z zaznaczonym miejscem przecierania osłony bocznej. '.repeat(3)
  const media = [0, 1, 2, 3, 4].map((i) => ({
    id: `m${i}`, kind: 'image', photoId: `p_c4_${i}`, dataUrl, filename: `c4_${i}.jpg`,
    description: i === 2 ? long : `Opis zdjęcia ${i + 1}`,
  }))
  await seedReports(page, [serviceReport('r_c4', { actions: [{ id: 'a1', description: 'Przegląd', media }] })])
  await page.goto('/#/service/r_c4')
  const dl = await savePdf(page)
  const parser = new PDFParse({ data: new Uint8Array(await fs.readFile(await dl.path())) })
  const { pages } = await parser.getText()
  await parser.destroy()
  const pageOf = (k) => pages.findIndex((p) => new RegExp(`Zdjęcie ${k} / 5\\b`).test(p.text))
  const at = [1, 2, 3, 4, 5].map(pageOf)
  expect(at.every((n) => n >= 0)).toBe(true)
  // Po 2 na stronę, także na stronie z nagłówkiem załącznika: 5 zdjęć na 3 stronach
  // (dawniej 5). Zdjęcie 3 (długi opis) dzieli stronę z 4.
  expect(at[1]).toBe(at[0])
  expect(at[3]).toBe(at[2])
  expect(new Set(at).size).toBe(3)
})

// =====================================================================
// v1.39 (D27): audyt-D9 (dostępność edytora, przewodnik, miniatura) + P6
// =====================================================================

// Fokus jest w oknie (nie na samym oknie i nie na stronie pod nim).
const focusInside = (dlg) => dlg.evaluate((d) => d.contains(document.activeElement) && document.activeElement !== d)

test('audyt-D9: edytor zdjęcia — okno dialogowe, polskie nazwy, Tab w oknie, Escape zamyka tylko górne okno (v1.39)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_d9')])
  await addPhoto(page, 'r_d9', await bluePhoto(800, 600))
  const pen = page.getByRole('button', { name: 'Edytuj zdjęcie (adnotacje)' })
  await pen.focus()
  await page.keyboard.press('Enter')
  await expect(annotatorSave(page)).toBeEnabled({ timeout: 60_000 })

  const dlg = page.getByRole('dialog', { name: 'Edytor zdjęcia' })
  await expect(dlg).toHaveAttribute('aria-modal', 'true')
  // E10: kolory po polsku (było „red”), ikony poza nazwą, cofnij/ponów z nazwą.
  await expect(dlg.getByRole('button', { name: 'Kolor czerwony' })).toHaveAttribute('aria-pressed', 'true')
  await expect(dlg.getByRole('button', { name: 'Kolor biały' })).toHaveAttribute('aria-pressed', 'false')
  await expect(dlg.getByRole('button', { name: 'Strzałka', exact: true })).toBeVisible()
  await expect(dlg.getByRole('button', { name: 'Kadruj', exact: true })).toBeVisible()
  await expect(dlg.getByRole('button', { name: 'Cofnij', exact: true })).toBeDisabled()

  // Z34: Tab i Shift+Tab nie wychodzą z edytora (ok. 25 kontrolek → 40 razy = pełne okrążenie).
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    expect(await focusInside(dlg)).toBe(true)
  }
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Shift+Tab')
    expect(await focusInside(dlg)).toBe(true)
  }

  // Potwierdzenie nad edytorem: Escape zamyka samo potwierdzenie, kształt zostaje.
  const at = await imgToScreen(page, 800, 600)
  await dragMouse(page, at(200, 200), at(500, 400))
  await expect(page.getByText('Edycja zaznaczonego')).toBeVisible()
  const clear = dlg.getByRole('button', { name: 'Wyczyść' })
  await clear.click()
  const ask = page.getByRole('dialog', { name: 'Wyczyść' })
  await expect(ask).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await expect(clear).toBeEnabled()
  await expect(clear).toBeFocused()
  await expect(page.getByText('Edycja zaznaczonego')).toBeVisible()
  // Escape w edytorze cofa zaznaczenie, ale edytora nie zamyka (Anuluj porzuca pracę bez pytania).
  await page.keyboard.press('Escape')
  await expect(page.getByText('Adnotacje', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(annotatorSave(page)).toBeVisible()

  // Po zamknięciu fokus wraca na ✎, z którego otwarto edytor.
  await dlg.getByRole('button', { name: 'Anuluj', exact: true }).click()
  await expect(annotatorSave(page)).toHaveCount(0)
  await expect(pen).toBeFocused()
})

test('P6 + Z35: dotknięcie miniatury otwiera edytor; każdy przycisk edytora ≥ 44 px na iPhonie SE, paski z safe-area (v1.39)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await seedReports(page, [serviceReport('r_p6')])
  await addPhoto(page, 'r_p6', await bluePhoto(800, 600))
  // Z35: Pomoc mówi „tap w miniaturę otwiera edytor” — obraz, nie tylko ✎.
  await page.getByTestId('media-thumb').click()
  await expect(annotatorSave(page)).toBeEnabled({ timeout: 60_000 })

  const ed = page.getByTestId('photo-annotator')
  const bar = page.getByTestId('annotator-toolbar')
  const tooSmall = () => ed.evaluate((d) => [...d.querySelectorAll('button')]
    .filter((b) => b.getClientRects().length)
    .map((b) => { const r = b.getBoundingClientRect(); return { n: b.getAttribute('aria-label') || b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height) } })
    .filter((s) => s.w < 44 || s.h < 44))
  // Nic nie wystaje w bok (przewijany rząd narzędzi albo ucięty podpis).
  const overflow = () => bar.evaluate((t) => [...t.querySelectorAll('div, button')]
    .filter((e) => e.scrollWidth > e.clientWidth + 1)
    .map((e) => e.getAttribute('aria-label') || e.textContent.trim().slice(0, 30)))

  // Z zaznaczonym kształtem — widoczny także rząd „Zaznaczone”.
  const at = await imgToScreen(page, 800, 600)
  await dragMouse(page, at(200, 200), at(500, 400))
  await expect(page.getByText('Edycja zaznaczonego')).toBeVisible()
  expect(await tooSmall()).toEqual([])
  expect(await overflow()).toEqual([])
  await expect(bar).toHaveAttribute('style', /safe-area-inset-bottom/)
  // Zdjęcie dostaje nadal większość ekranu (pasek nie zjada płótna).
  const canvas = await ed.locator('canvas').boundingBox()
  expect(canvas.height).toBeGreaterThanOrEqual(260)

  // Pole tekstu: „Gotowe” i „Anuluj”.
  await page.getByRole('button', { name: 'Odznacz' }).click()
  await tool(page, 'Tekst').click()
  const at2 = await imgToScreen(page, 800, 600)
  await page.mouse.click(at2(150, 120).x, at2(150, 120).y)
  await expect(page.getByRole('button', { name: 'Gotowe' })).toBeVisible()
  expect(await tooSmall()).toEqual([])
  await page.getByRole('button', { name: 'Anuluj', exact: true }).last().click()

  // Kadrowanie: osobny pasek.
  await page.getByRole('button', { name: 'Kadruj', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Zastosuj kadr' })).toBeVisible()
  expect(await tooSmall()).toEqual([])
  await expect(bar).toHaveAttribute('style', /safe-area-inset-bottom/)
})

test('audyt-D9: przewodnik — okno dialogowe, „Dalej” w tym samym miejscu w krokach 1 i 2, Escape = Pomiń (v1.39)', async ({ page }) => {
  // beforeEach chowa przewodnik — tu ma się pokazać.
  await page.addInitScript(() => { try { localStorage.removeItem('suresolutions.onboarding.v2.dismissed') } catch {} })
  // Wąski ekran: tekst kroków łamie się na różną liczbę linii (tak padło w CI na Linuksie).
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/')
  await expect(page.getByRole('dialog', { name: 'Witaj w Raporty SURE' })).toHaveAttribute('aria-modal', 'true')
  const next = page.getByRole('button', { name: 'Dalej →' })
  await expect(next).toBeFocused()
  await page.waitForTimeout(300) // koniec animacji wejścia
  const b1 = await next.boundingBox()
  await next.click()
  await expect(page.getByRole('dialog', { name: 'Trzy typy raportów' })).toBeVisible()
  await expect(page.getByRole('button', { name: '← Wstecz' })).toBeVisible()
  // E12: v1.38 — „Dalej” zwężał się do połowy i przesuwał w prawo, gdy pojawiał się „Wstecz”.
  expect(await next.boundingBox()).toEqual(b1)
  // Dalsze kroki mają dłuższy tekst — okno nie rośnie, przycisk stoi (krok 5 to „Zaczynamy!”).
  const primary = page.getByRole('button', { name: /^(Dalej →|Zaczynamy!)$/ })
  for (let i = 3; i <= 5; i++) {
    await primary.click()
    await expect(page.getByText(`${i} / 5`)).toBeVisible()
    expect(await primary.boundingBox()).toEqual(b1)
  }
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('suresolutions.onboarding.v2.dismissed'))).toBe('1')
})

test('Z34: okno importu — dialog z nazwą, fokus w oknie, Escape zamyka (v1.39)', async ({ page }) => {
  await page.goto('/#/reports')
  await page.locator('input[type="file"]').first().setInputFiles({ name: 'zly.suresync', mimeType: 'application/octet-stream', buffer: Buffer.from('to nie jest paczka') })
  const dlg = page.getByRole('dialog', { name: 'Błąd importu' })
  await expect(dlg).toBeVisible({ timeout: 30_000 })
  await expect(dlg).toHaveAttribute('aria-modal', 'true')
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Tab')
    expect(await focusInside(dlg)).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dlg).toHaveCount(0)
})

test('P14: „Maszyna ruszyła” zapisuje koniec przestoju od razu — opis po nim nie wydłuża przestoju (v1.40)', async ({ page }) => {
  const startAt = new Date(Date.now() - 5 * 60_000).toISOString()
  await seedReports(page, [commissioningReport('r_p14a', {
    phase: 'stopped',
    activeStop: { id: 'st_p14a', startAt, reason: '', customReason: '', comment: '', media: [] },
  })])
  await page.goto('/#/commissioning/r_p14a')
  await expect(page.getByRole('button', { name: 'Zapisz i wznów maszynę' })).toBeVisible()

  // v1.39: brak przycisku — koniec przestoju brał się dopiero z zapisu opisu.
  await page.getByRole('button', { name: 'Maszyna ruszyła' }).click()
  const status = page.getByRole('status').filter({ hasText: 'Przestój zakończony' })
  await expect(status).toContainText('Pomiar zatrzymany')
  await expect(page.locator('#sec-session')).toContainText('Czas pracy maszyny')
  await expect(page.locator('#sec-session')).not.toContainText('MASZYNA ZATRZYMANA')
  await expect.poll(async () => (await readReport(page, 'r_p14a')).activeStop?.endAt ?? null).not.toBeNull()
  const endAt = (await readReport(page, 'r_p14a')).activeStop.endAt
  const shown = await status.textContent()

  // Opis trwa — licznik przestoju stoi w miejscu.
  await page.getByPlaceholder('Krótki opis sytuacji…').fill('Zacięcie detalu na podajniku')
  await page.waitForTimeout(2100)
  await expect(status).toHaveText(shown)

  // Powód nadal wymagany — komunikat mówi o zapisie, nie o wznowieniu.
  await page.getByRole('button', { name: 'Zapisz zatrzymanie' }).click()
  await expect(page.getByText('Wybierz powód — bez niego nie można zapisać zatrzymania.')).toBeVisible()
  await page.locator('#stop-reason').selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Zapisz zatrzymanie' }).click()
  await expect(page.getByText(/Log zatrzymań \(1\)/)).toBeVisible()

  await expect.poll(async () => (await readReport(page, 'r_p14a')).stops.length).toBe(1)
  const r = await readReport(page, 'r_p14a')
  expect(r.phase).toBe('running')
  expect(r.activeStop).toBeNull()
  expect(r.stops[0].id).toBe('st_p14a')
  expect(r.stops[0].endAt).toBe(endAt)
  expect(r.stops[0].durationMs).toBe(new Date(endAt) - new Date(startAt))
  expect(r.stops[0].comment).toBe('Zacięcie detalu na podajniku')
})

test('P14: zakończony pomiar przestoju wraca po przeładowaniu, karta pokazuje „Sesja trwa”, „Cofnij” wznawia pomiar (v1.40)', async ({ page }) => {
  // Nie seedReports: jego skrypt startowy nadpisałby raport przy przeładowaniu.
  const report = commissioningReport('r_p14b', {
    phase: 'stopped',
    activeStop: { id: 'st_p14b', startAt: new Date(Date.now() - 3 * 60_000).toISOString(), reason: '', customReason: '', comment: '', media: [] },
  })
  await page.addInitScript((r) => {
    const k = 'suresolutions.report.v2:' + r.id
    if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(r))
  }, report)
  await page.goto('/#/commissioning/r_p14b')
  await page.getByRole('button', { name: 'Maszyna ruszyła' }).click()
  await expect.poll(async () => (await readReport(page, 'r_p14b')).activeStop?.endAt ?? null).not.toBeNull()
  const endAt = (await readReport(page, 'r_p14b')).activeStop.endAt

  await page.reload()
  await expect(page.getByRole('status').filter({ hasText: 'Przestój zakończony' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Zapisz zatrzymanie' })).toBeVisible()
  expect((await readReport(page, 'r_p14b')).activeStop.endAt).toBe(endAt)

  await page.goto('/#/reports')
  await expect(page.locator('.card', { hasText: 'URU-r_p14b' }).locator('[data-status]')).toHaveText('Sesja trwa')

  // Dotknięcie przez pomyłkę: „Cofnij” — przestój znów trwa.
  await page.goto('/#/commissioning/r_p14b')
  await page.getByRole('button', { name: 'Cofnij — maszyna nadal stoi' }).click()
  await expect(page.getByRole('button', { name: 'Maszyna ruszyła' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Zapisz i wznów maszynę' })).toBeVisible()
  await expect(page.locator('#sec-session')).toContainText('MASZYNA ZATRZYMANA')
  await expect.poll(async () => (await readReport(page, 'r_p14b')).activeStop).not.toHaveProperty('endAt')
})

// P13: podgląd zapamiętuje skróty przeczytanych PDF-ów (to, co pdf.js dostał do
// renderu), a atrapa Web Share — skrót udostępnionego pliku. Odczyt przez
// Response omija łatkę Blob.arrayBuffer, więc nie dopisuje się do podglądów.
const trackPreviewAndShare = (page) => page.addInitScript(() => {
  const hex = async (buf) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))]
    .map((b) => b.toString(16).padStart(2, '0')).join('')
  window.__pdfReads = []
  window.__shared = null
  const orig = Blob.prototype.arrayBuffer
  Blob.prototype.arrayBuffer = async function () {
    const buf = await orig.call(this)
    if (this.type === 'application/pdf') window.__pdfReads.push(await hex(buf.slice(0)))
    return buf
  }
  Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
  Object.defineProperty(navigator, 'share', {
    value: async (data) => {
      const f = data.files[0]
      window.__shared = { name: f.name, type: f.type, hash: await hex(await new Response(f).arrayBuffer()) }
    },
    configurable: true,
  })
})

test('P13: „Udostępnij” w podglądzie wysyła dokładnie obejrzany PDF, bez ponownego generowania (v1.41)', async ({ page }) => {
  await trackPreviewAndShare(page)
  await seedReports(page, [serviceReport('r_p13a')])
  await page.goto('/#/service/r_p13a')
  await page.getByRole('button', { name: /Podgląd/ }).click()
  const head = page.locator('header', { hasText: 'Podgląd raportu' })
  await expect(head.getByText(/\d+\s*stron/)).toBeVisible({ timeout: 60_000 })
  const reads = await page.evaluate(() => window.__pdfReads.slice())
  expect(reads).toHaveLength(1)

  // Ponowna budowa dałaby inny plik (data utworzenia co do sekundy, losowy ID).
  await page.waitForTimeout(1100)
  await head.getByRole('button', { name: /Udostępnij/ }).click()
  await expect.poll(() => page.evaluate(() => window.__shared?.hash ?? null), { timeout: 30_000 }).toBe(reads[0])
  const shared = await page.evaluate(() => window.__shared)
  expect(shared.type).toBe('application/pdf')
  expect(shared.name).toMatch(/\.pdf$/)
  await expect(page.getByText('Udostępniono')).toBeVisible()
})

test('P13: raport zmieniony w innej karcie przy otwartym podglądzie — podgląd nieaktualny, przycisk odświeża, nic nie wychodzi (v1.41)', async ({ page }) => {
  await trackPreviewAndShare(page)
  await seedReports(page, [serviceReport('r_p13b')])
  await page.goto('/#/service/r_p13b')
  await expect(page.locator('input.field-input').first()).toHaveValue('99-100')
  await page.getByRole('button', { name: /Podgląd/ }).click()
  const head = page.locator('header', { hasText: 'Podgląd raportu' })
  await expect(head.getByText(/\d+\s*stron/)).toBeVisible({ timeout: 60_000 })
  const stale = page.getByRole('status').filter({ hasText: 'ten podgląd jest nieaktualny' })
  await expect(stale).toHaveCount(0)

  const page2 = await page.context().newPage()
  await page2.addInitScript(() => { try { localStorage.setItem('suresolutions.onboarding.v2.dismissed', '1') } catch {} })
  await page2.goto('/#/service/r_p13b')
  await page2.locator('input.field-input').first().fill('11-111')
  await expect.poll(async () => (await readReport(page, 'r_p13b'))?.header?.projectNumber).toBe('11-111')
  await page2.close()

  await expect(stale).toBeVisible()
  await expect(head.getByRole('button', { name: /Udostępnij/ })).toHaveCount(0)
  await head.getByRole('button', { name: /Odśwież podgląd/ }).click()
  await expect(stale).toHaveCount(0, { timeout: 60_000 })
  await expect.poll(() => page.evaluate(() => window.__pdfReads.length), { timeout: 60_000 }).toBe(2)
  expect(await page.evaluate(() => window.__shared)).toBeNull()

  await head.getByRole('button', { name: /Udostępnij/ }).click()
  const reads = await page.evaluate(() => window.__pdfReads.slice())
  expect(reads[1]).not.toBe(reads[0])
  await expect.poll(() => page.evaluate(() => window.__shared?.hash ?? null), { timeout: 30_000 }).toBe(reads[1])
})

// =====================================================================
// v1.42 — audyt v1.29, zakres D27: P2 (numerowane znaczniki z legendą). Pada na v1.41.
// =====================================================================

test('P2: znaczniki numerowane z kolejności — po usunięciu i cofnięciu ciągłe; legenda w PDF tylko z opisami (v1.42)', async ({ page }) => {
  await seedReports(page, [serviceReport('r_p2m')])
  await addPhoto(page, 'r_p2m', await bluePhoto(1000, 800))
  await openAnnotator(page)
  await tool(page, 'Numer').click()
  // Pasek „Zaznaczone” zmienia wysokość płótna — pozycję liczymy przed każdym dotknięciem.
  const tap = async (x, y) => { const at = await imgToScreen(page, 1000, 800); await page.mouse.click(at(x, y).x, at(x, y).y) }
  const put = async (x, y, desc) => {
    await tap(x, y)
    const box = page.getByPlaceholder(/Opis do legendy/)
    await expect(box).toBeVisible()
    if (desc) await box.fill(desc)
    await box.press('Enter')
    await expect(box).toHaveCount(0)
  }
  await put(200, 200, 'Wyciek oleju')
  await put(500, 400, '')
  await put(800, 600, 'Luźna śruba')
  // Przesunięcie palca narzędziem „Numer” nie stawia znacznika (sprawdza liczba kształtów niżej).
  await page.getByRole('button', { name: 'Odznacz' }).click()
  const at = await imgToScreen(page, 1000, 800)
  await dragMouse(page, at(150, 650), at(350, 700))
  await expect(page.getByPlaceholder(/Opis do legendy/)).toHaveCount(0)

  // Usunięcie nr 1 → dawne 2 i 3 to teraz 1 i 2; cofnij/ponów trzyma numerację.
  await tap(200, 200)
  await expect(page.getByRole('button', { name: 'Opis znacznika 1' })).toBeVisible()
  await page.getByRole('button', { name: /Usuń zaznaczony/ }).click()
  await page.getByRole('button', { name: 'Cofnij' }).click()
  await tap(800, 600)
  await expect(page.getByRole('button', { name: 'Opis znacznika 3' })).toBeVisible()
  await page.getByRole('button', { name: 'Ponów' }).click()
  await tap(800, 600)
  await expect(page.getByRole('button', { name: 'Opis znacznika 2' })).toBeVisible()
  await saveAnnotator(page)

  await expect.poll(async () => (await savedShapes(page, 'r_p2m')).length).toBe(2)
  const shapes = await savedShapes(page, 'r_p2m')
  expect(shapes.map((s) => [s.type, s.label])).toEqual([['marker', ''], ['marker', 'Luźna śruba']])
  const red = async (x, y) => idb(page, 'red', { store: 'originals', key: firstImage(await readReport(page, 'r_p2m')).originalId, box: { x: x - 20, y: y - 20, w: 40, h: 40 } })
  expect(await red(200, 200)).toBe(0)
  expect(await red(500, 400)).toBeGreaterThan(100)
  expect(await red(800, 600)).toBeGreaterThan(100)

  let text = await pdfText(await savePdf(page))
  expect(text).toMatch(/2\.\s*Luźna śruba/)
  expect(text).not.toContain('Wyciek oleju')

  // Ponowna edycja: opis znacznika nr 1 dopisany później trafia do legendy przed nr 2.
  await openAnnotator(page)
  await tap(500, 400)
  await page.getByRole('button', { name: 'Opis znacznika 1' }).click()
  await page.getByPlaceholder(/Opis do legendy/).fill('Pęknięta osłona')
  await page.getByRole('button', { name: 'Gotowe' }).click()
  await saveAnnotator(page)
  await expect.poll(async () => (await savedShapes(page, 'r_p2m'))[0]?.label).toBe('Pęknięta osłona')

  text = await pdfText(await savePdf(page))
  const a = text.search(/1\.\s*Pęknięta osłona/), b = text.search(/2\.\s*Luźna śruba/)
  expect(a).toBeGreaterThan(-1)
  expect(b).toBeGreaterThan(a)
})

// =====================================================================
// v1.43 — legenda P2 a „zawsze 2 na stronę” (D29). Pada na v1.42: po legendzie
// pozycja y miała błąd zaokrąglenia 6e-14 mm i drugie zdjęcie (potrzebuje dokładnie
// reszty strony) przechodziło na następną — pół strony załącznika zostawało puste.
// =====================================================================

test('P2-D29: zdjęcie z długą legendą nie wypycha drugiego zdjęcia ze strony (v1.43)', async ({ page }) => {
  const jpg = (r, g, b) => sharp({ create: { width: 1200, height: 900, channels: 3, background: { r, g, b } } }).jpeg().toBuffer().then((x) => 'data:image/jpeg;base64,' + x.toString('base64'))
  const mk = (labels) => labels.map((label, i) => ({ id: 's' + i, type: 'marker', x: 100 + i * 80, y: 100, label }))
  const long = 'Pęknięta osłona przekładni po stronie napędu, widoczne ślady oleju na obudowie i na posadzce pod maszyną — do wymiany przy najbliższym postoju linii'
  await seedReports(page, [serviceReport('r_p2d29', {
    actions: [{ id: 'a1', description: 'Wymiana', media: [
      { id: 'm1', kind: 'image', photoId: 'p1', dataUrl: await jpg(40, 90, 200), filename: 'a.jpg', description: 'Widok ogólny', shapes: mk(['Wyciek oleju', long, '', 'Luźna śruba M8', 'Brak osłony', 'Przetarty przewód', 'Uszkodzona etykieta']) },
      { id: 'm2', kind: 'image', photoId: 'p2', dataUrl: await jpg(30, 140, 80), filename: 'b.jpg', description: '', shapes: mk(['Czujnik', 'Złącze']) },
      { id: 'm3', kind: 'image', photoId: 'p3', dataUrl: await jpg(180, 90, 40), filename: 'c.jpg', description: '' },
    ] }],
  })])
  await page.goto('/#/service/r_p2d29')
  const dl = await savePdf(page)
  const parser = new PDFParse({ data: new Uint8Array(await fs.readFile(await dl.path())) })
  const { pages } = await parser.getText()
  await parser.destroy()
  const pageOf = (re) => pages.findIndex((p) => re.test(p.text))
  expect(pageOf(/Zdjęcie 1 \/ 3/)).toBeGreaterThan(-1)
  expect(pageOf(/postoju linii/)).toBe(pageOf(/Zdjęcie 1 \/ 3/))
  expect(pageOf(/Zdjęcie 2 \/ 3/)).toBe(pageOf(/Zdjęcie 1 \/ 3/))
  expect(pageOf(/2\.\s*Złącze/)).toBe(pageOf(/Zdjęcie 2 \/ 3/))
  expect(pageOf(/Zdjęcie 3 \/ 3/)).toBe(pageOf(/Zdjęcie 1 \/ 3/) + 1)
})
