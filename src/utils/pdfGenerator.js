// Publiczne API generowania PDF/paczek — barrel.
// Implementacja podzielona na moduły w ./pdf/:
//   core.js          — wspólna infrastruktura (render HTML→PDF z łamaniem stron,
//                      resolver zdjęć medium-res, składanie paczki ZIP, helpery)
//   commissioning.js — raport uruchomienia / obserwacji maszyny
//   service.js       — raport serwisu na obiekcie (wzorzec podejścia do zdjęć)
//   satfat.js        — raport odbioru SAT / FAT
// Importerzy (strony raportów, Home, App-warmup) używają wyłącznie tego pliku.
// Buildery zwracają { blob, filename } (bez pobierania). useReportPage decyduje:
// pobrać (downloadBlob) czy udostępnić (Web Share → Teams/Mail).
export { warmupLibs } from './pdf/core.js'
export { buildCommissioningPackage, buildCommissioningPdf, buildCommissioningTransfer } from './pdf/commissioning.js'
export { buildServicePackage, buildServicePdf, buildServiceTransfer } from './pdf/service.js'
export { buildSatFatPackage, buildSatFatPdf, buildSatFatTransfer } from './pdf/satfat.js'

import { buildCommissioningTransfer } from './pdf/commissioning.js'
import { buildServiceTransfer } from './pdf/service.js'
import { buildSatFatTransfer } from './pdf/satfat.js'

// Rejestr builderów „PDF do przeniesienia" per typ raportu — dzięki niemu
// useReportPage sięga po właściwy bez przekazywania go przez każdą ze stron.
export const TRANSFER_BUILDERS = {
  commissioning: buildCommissioningTransfer,
  service: buildServiceTransfer,
  satfat: buildSatFatTransfer,
}
