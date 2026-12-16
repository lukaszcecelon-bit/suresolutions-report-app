// Jedno miejsce ładowania pdf.js (podgląd PDF i odczyt załącznika z importu).
//
// Build `legacy` celowo (v1.28, pdf.js 6): zwykły build używa świeżych API
// (`Map.prototype.getOrInsertComputed`, `Math.sumPrecise`), których Safari na
// iPhonach jeszcze nie ma — podgląd i import z PDF padłyby na telefonie.
// `legacy` ma te same funkcje z polyfillami core-js (+~60 KB, ładowane leniwie).
//
// Statyczny `?url` — Vite emituje plik workera jako asset i daje tylko jego
// adres; sam worker (~1,3 MB) pobiera się dopiero przy tworzeniu workera.
// pdf.js ≥ 4.2.67 nie kompiluje glifów przez eval, więc CVE-2024-4367 jest
// zamknięte wersją — opcja `isEvalSupported` z 3.x już nie istnieje.
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

export async function loadPdfjs() {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  return pdfjsLib
}
