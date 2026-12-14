// TICKET Z MONTAŻU (Lesson Learned) — feedback z hali do konstrukcji.
// Typ w danych pozostaje `lesson` (zmiana nazwy jest wyłącznie warstwą etykiet —
// przepisywanie klucza wymagałoby migracji bez żadnego zysku).
// Natywny tekst (jsPDF + autotable + Roboto). Kontekst i klasyfikacja lądują
// w meta-tabeli; opis błędu, skutek i wnioski to bloki/tabela z miniaturkami.
import {
  makeReportGenerators, mediaCollector, thumbDescriptors,
  fileBase,
  drawReportHeader, drawMetaTable, drawSectionHeader, drawTable,
  drawTextBlock, drawEmpty, drawPhotoAppendix,
} from './core.js'
import { reportClient, partNosLabel, lessonPoints } from '../reportFields.js'

// Istotność → badge (te same kolory co reszta apki).
const SEVERITY_BADGE = {
  critical: { text: 'Krytyczny', kind: 'rejected' },
  major: { text: 'Poważny', kind: 'warning' },
  minor: { text: 'Drobny', kind: 'neutral' },
}

function collectMedia(report) {
  const { push, finalize } = mediaCollector()
  lessonPoints(report).forEach((p, idx) => {
    push(p.media, `Punkt #${idx + 1}`, `Punkt-${idx + 1}`)
  })
  ;(Array.isArray(report.lessons) ? report.lessons : []).forEach((o, idx) => {
    push(o.media, `Wniosek #${idx + 1}`, `Wniosek-${idx + 1}`)
  })
  return finalize()
}

function buildPdf(ctx, report, photos) {
  const h = report.header || {}
  const lessons = Array.isArray(report.lessons) ? report.lessons : []
  const W = ctx.contentW

  drawReportHeader(ctx, { title: 'TICKET Z MONTAŻU (LESSON LEARNED)', number: h.reportNumber })

  const points = lessonPoints(report)

  // Nagłówek ticketu jest chudy (v1.3): numer projektu i numery części zamiast
  // nazwy projektu/maszyny. Klient pokazywany tylko, gdy raport go ma (starsze
  // wpisy sprzed okrojenia nagłówka).
  const client = reportClient(report)
  drawMetaTable(ctx, [
    [
      { label: 'Nr projektu', value: h.projectNumber || '—' },
      { label: 'Numery części', value: partNosLabel(report) || '—' },
      { label: 'Data', value: h.date || '—' },
    ],
    [{ label: 'Zgłaszający', value: h.author || '—' }, { label: 'Etap wykrycia', value: report.stage || '—' }, { label: 'Nr rysunku / DTR', value: report.drawingNo || '—' }],
    [{ label: 'Kategoria błędu', value: report.category || '—' }, { label: 'Klient', value: client || '—' }, { label: 'Punkty', value: String(points.length) }],
  ])

  // Punkty do poprawy (v1.21) — każdy z własną istotnością i zdjęciami.
  drawSectionHeader(ctx, `Punkty do poprawy (${points.length})`)
  if (points.length === 0) {
    drawEmpty(ctx, 'Brak punktów.')
  } else {
    drawTable(ctx, {
      columns: [
        { header: 'Nr', dataKey: 'nr', width: 12, align: 'center' },
        { header: 'Istotność', dataKey: 'sev', width: 24 },
        { header: 'Opis błędu', dataKey: 'text', width: W - 36 },
      ],
      rows: points.map((p, i) => ({
        nr: i + 1,
        sev: SEVERITY_BADGE[p.severity]?.text || '—',
        text: p.text || '',
        _thumbs: thumbDescriptors(p.media),
      })),
      thumbsCol: 'text', thumbsKey: '_thumbs',
    })
  }

  // Skutek i wnioski są w szybkim tickecie opcjonalne — puste sekcje pomijamy,
  // żeby karta montera nie świeciła „brakami”, których nikt od niego nie chciał.
  if ((report.impact || '').trim()) {
    drawSectionHeader(ctx, 'Skutek / wpływ')
    drawTextBlock(ctx, report.impact)
  }

  if (lessons.length > 0) {
    drawSectionHeader(ctx, `Wnioski / rekomendacje dla konstrukcji (${lessons.length})`)
    drawTable(ctx, {
      columns: [
        { header: 'Nr', dataKey: 'nr', width: 12, align: 'center' },
        { header: 'Wniosek', dataKey: 'text', width: W - 12 },
      ],
      rows: lessons.map((o, i) => ({ nr: i + 1, text: o.text || '', _thumbs: thumbDescriptors(o.media) })),
      thumbsCol: 'text', thumbsKey: '_thumbs',
    })
  }

  drawPhotoAppendix(ctx, photos)
}

const baseName = (r) => fileBase(r, 'ticket')
const gen = makeReportGenerators(collectMedia, buildPdf, baseName)
export const buildLessonPdf = gen.pdf
export const buildLessonPackage = gen.pkg
export const buildLessonTransfer = gen.transfer
