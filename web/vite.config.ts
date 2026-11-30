import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaOptions } from '@freeappstore/sdk/pwa-config';
export default defineConfig({
 plugins: [react(), tailwindcss(), VitePWA(pwaOptions({
  workbox: {
   globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2,m4a,json}'],
   // An override replaces pwaOptions' own runtimeCaching, so its two font rules are repeated here.
   // (No `//` inside a pattern: the compliance check reads it as a comment.)
   runtimeCaching: [
    { urlPattern: /^https:\/\/fonts\.googleapis\.com(?:\/|$)/i, handler: 'CacheFirst', options: { cacheName: 'fas-font-styles-v1', cacheableResponse: { statuses: [0, 200] }, expiration: { maxEntries: 20, maxAgeSeconds: 7 * 24 * 60 * 60 } } },
    { urlPattern: /^https:\/\/fonts\.gstatic\.com(?:\/|$)/i, handler: 'CacheFirst', options: { cacheName: 'fas-font-files-v1', cacheableResponse: { statuses: [0, 200] }, expiration: { maxEntries: 30, maxAgeSeconds: 365 * 24 * 60 * 60 } } },
    // Platform recordings (community generation): the manifest is refreshed when online and kept for
    // offline; each recording is immutable (its URL carries ?v=<hash>), so it is cached once.
    { urlPattern: /^https:\/\/api\.freeappstore\.online\/v1\/apps\/sayback\/generation\/sets\/[^/]+\/manifest/, handler: 'NetworkFirst', options: { cacheName: 'sayback-community-manifest-v1', networkTimeoutSeconds: 3, cacheableResponse: { statuses: [200] } } },
    { urlPattern: /^https:\/\/api\.freeappstore\.online\/v1\/apps\/sayback\/generation\/artifacts\/[^/]+/, handler: 'CacheFirst', options: { cacheName: 'sayback-community-audio-v1', rangeRequests: true, cacheableResponse: { statuses: [200] } } },
   ],
  },
 }))],
});
