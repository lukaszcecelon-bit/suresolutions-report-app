import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Vite base:
//  - './' produces relative paths that work both for `npm run preview` (root)
//    and GitHub Pages project pages (https://user.github.io/repo/) without
//    needing to know the repo name at build time.
//
// Chunking strategy: React is split into its own vendor chunk so it stays
// cached across our app-code deploys. The heavy PDF/ZIP libraries (jspdf,
// html2canvas, jszip) are dynamically imported from pdfGenerator.js — Vite
// auto-chunks them on its own, so no manualChunks entry needed.
export default defineConfig({
  base: './',
  build: {
    // Vite 8 (rolldown): obiektowe `manualChunks` nie istnieje — grupy
    // `codeSplitting.groups` dopasowują moduły po ścieżce (v1.27).
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            // pdf.js (podgląd PDF w apce) w osobnym, nazwanym chunku — ładowany
            // leniwie dopiero przy otwarciu podglądu i WYKLUCZONy z precache
            // (patrz globIgnores) by nie obciążać instalacji ~1 MB.
            // `\.js$` celowo: moduł `pdf.worker.min.js?url` (sam adres workera,
            // statyczny import w pdfAttachment.js) NIE może tu trafić — wtedy
            // wejście importowałoby chunk pdfjs i offline start by padł.
            { name: 'pdfjs', test: /[\\/]node_modules[\\/]pdfjs-dist[\\/].*\.js$/ },
            // xlsx (SheetJS) — TYLKO do eksportu analitycznego do Excela.
            // Ciężki (~kilkaset KB), ładowany leniwie i WYKLUCZONY z precache —
            // eksport to akcja „przy biurku", nie krytyczna w terenie.
            { name: 'xlsx', test: /[\\/]node_modules[\\/]xlsx[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      // 'prompt' (nie 'autoUpdate') — z autoUpdate Workbox robi skipWaiting
      // automatycznie i strona już-uruchomionego JS-a nie wie że jest nowa
      // wersja. Banner UpdatePrompt nie fire-uje, user klika "Sprawdź
      // aktualizacje" i dostaje "Apka jest aktualna" mimo że SW w tle pobrał
      // nową wersję. Tryb 'prompt' trzyma nowy SW w "waiting" stanie, fire-uje
      // needRefresh → banner pokazuje "Dostępna aktualizacja" → user klika
      // "Odśwież" → SW skipWaiting + reload page → user widzi nowy numer.
      registerType: 'prompt',
      includeAssets: ['logo.png', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Raporty SURE',
        short_name: 'Raporty SURE',
        description: 'Aplikacja do tworzenia raportów testów, serwisów i uruchomień maszyn — SureSolutions',
        lang: 'pl',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F3F4F6',
        theme_color: '#3D70B2',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,ico,webmanifest}'],
        // index.es (canvg), purify.es (dompurify) i html2canvas to OPCJONALNE
        // dynamiczne zależności jspdf (SVG-w-PDF, .html()) — nasz kod nigdy ich
        // nie woła (PDF jest teraz natywnym tekstem). Bez wykluczenia Workbox
        // precache'owałby ~370KB martwego kodu przy KAŻDEJ instalacji/aktualizacji.
        // Fonty Roboto (roboto-*.js) ŚWIADOMIE zostają w precache — są potrzebne
        // do generowania PDF OFFLINE (jednorazowy koszt, zmieniają się rzadko).
        globIgnores: ['**/index.es-*.js', '**/purify.es-*.js', '**/html2canvas*.js', '**/pdfjs-*.js', '**/pdf.worker*.js', '**/xlsx-*.js'],
        // limit precache entry size so large jspdf/html2canvas chunks still get cached
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
      devOptions: {
        enabled: false, // SW off in dev; test offline via `npm run preview`
      },
    }),
  ],
})
