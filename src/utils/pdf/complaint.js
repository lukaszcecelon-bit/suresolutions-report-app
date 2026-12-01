// ZGŁOSZENIE WADY / REKLAMACJA — natywny tekst.
// Inne podejście do zdjęć: DUŻE zdjęcia-dowody (contain), bo zdjęcie wady to
// główny dowód dla dostawcy — nie małe miniaturki.
import {
  makeReportGenerators, mediaCollector, evidenceDescriptors,
  fileBase, slugify,
  drawReportHeader, drawMetaTable, drawSectionHeader, drawTextBlock,
  drawEvidencePhotos, drawBlockerBanner, drawEmpty,
} from './core.js'

function collectMedia(report) {
  const { push, finalize } = mediaCollector()
  const partSlug = slugify(report.partNo) || 'czesc'
  push(report.media, 'Dowód wady', `Wada_${partSlug}`)
  return finalize()
}

function buildPdf(ctx, report, photos) {
  const h = report.header || {}
  const blocks = !!report.blocksAssembly

  drawReportHeader(ctx, { title: 'ZGŁOSZENIE WADY / REKLAMACJA', number: h.reportNumber })

  if (blocks) drawBlockerBanner(ctx, 'BLOKUJE MONTAŻ — wymaga pilnej reakcji')

  const metaRows = [
    [{ label: 'Nr projektu', value: h.projectNumber || '—' }, { label: 'Część (nr / nazwa)', value: report.partNo || '—' }, { label: 'Data', value: h.date || '—' }],
    [{ label: 'Kategoria wady', value: report.defectCategory || '—' }, { label: 'Zgłaszający', value: h.author || '—' }, { label: 'Blokuje montaż', value: blocks ? 'TAK' : 'nie' }],
  ]
  // Dostawca zawsze widoczny (v0.52) — pusty pokazuje „—", żeby brak od razu
  // kłuł w oczy: bez niego nie da się zestawić reklamacji per dostawca.
  metaRows.push([{ label: 'Dostawca', value: report.supplier || '—', colspan: 3 }])
  if (report.buyerEmail) metaRows.push([{ label: 'Adresat (zakupowiec)', value: report.buyerEmail, colspan: 3 }])
  drawMetaTable(ctx, metaRows)

  drawSectionHeader(ctx, 'Opis wady')
  drawTextBlock(ctx, report.description)

  const evidence = evidenceDescriptors(report.media)
  const added = (report.media || []).filter((m) => m.kind === 'image').length
  if (evidence.length === 0) {
    drawSectionHeader(ctx, 'Dokumentacja zdjęciowa')
    // Zdjęcia były, ale nie ma ich na tym urządzeniu (P3) — nie pisz klientowi,
    // że trzeba je dołączyć; komunikat w aplikacji ostrzega osobno.
    drawEmpty(ctx, added > 0
      ? `Zdjęcia wady (${added}) są niedostępne w tej kopii raportu.`
      : 'Brak zdjęć — dołącz zdjęcie wady.')
  } else {
    drawSectionHeader(ctx, 'Dokumentacja zdjęciowa', 60)
    drawEvidencePhotos(ctx, evidence)
    // Brak części zdjęć też musi być widoczny dla dostawcy (audyt P3, Z6).
    if (evidence.length < added) {
      drawEmpty(ctx, `Część zdjęć wady (${added - evidence.length} z ${added}) jest niedostępna w tej kopii raportu.`)
    }
  }
}

// Numer reklamacji (REK-…-data) używany wprost jako nazwa pliku (bez podwójnej daty).
// Buildery { blob, filename } (bez pobierania). PDF ma duże zdjęcia-dowody
// osadzone w treści (odbiorca otwiera jeden plik); ZIP dokłada zdjęcia w pełnej
// rozdzielczości. Używane przez useReportPage ORAZ wysyłkę do zakupowca.
const gen = makeReportGenerators(collectMedia, buildPdf, (r) => fileBase(r, 'reklamacja'))
export const buildComplaintPdf = gen.pdf
export const buildComplaintPackage = gen.pkg
export const buildComplaintTransfer = gen.transfer
