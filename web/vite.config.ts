import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaOptions } from '@freeappstore/sdk/pwa-config';
import { readFileSync, readdirSync, statSync } from 'node:fs';
// Only the core entries' recordings are precached (never the human ones, sayback#23); the rest are cached on demand or by Profile > Download all for offline.
const core = new Set(JSON.parse(readFileSync(new URL('./src/data/packs/en-zh-v1.json', import.meta.url), 'utf8')).entries.filter((e: { core?: boolean }) => e.core).map((e: { id: string }) => e.id));
const notCore = (file: string) => { const m = /^audio\/en-zh-v1\/(.+)-(?:en|zh)\.m4a$/.exec(file); return file.startsWith('audio/human/') || (Boolean(m) && !core.has(m![1])); };
const audioDir = new URL('./public/audio/en-zh-v1/', import.meta.url);
const clips = readdirSync(audioDir).filter((f) => f.endsWith('.m4a'));
const avgClipBytes = clips.length ? Math.round(clips.reduce((n, f) => n + statSync(new URL(f, audioDir)).size, 0) / clips.length) : 0;
export default defineConfig({
 define: { __AVG_CLIP_BYTES__: avgClipBytes },
 plugins: [react(), tailwindcss(), VitePWA(pwaOptions({
  workbox: {
   globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2,m4a,json}'],
   manifestTransforms: [async (manifest) => ({ manifest: manifest.filter((e) => !notCore(e.url)), warnings: [] })],
   // An override replaces pwaOptions' own runtimeCaching, so its two font rules are repeated here.
   // (No `//` inside a pattern: the compliance check reads it as a comment.)
   runtimeCaching: [
    { urlPattern: /^https:\/\/fonts\.googleapis\.com(?:\/|$)/i, handler: 'CacheFirst', options: { cacheName: 'fas-font-styles-v1', cacheableResponse: { statuses: [0, 200] }, expiration: { maxEntries: 20, maxAgeSeconds: 7 * 24 * 60 * 60 } } },
    { urlPattern: /^https:\/\/fonts\.gstatic\.com(?:\/|$)/i, handler: 'CacheFirst', options: { cacheName: 'fas-font-files-v1', cacheableResponse: { statuses: [0, 200] }, expiration: { maxEntries: 30, maxAgeSeconds: 365 * 24 * 60 * 60 } } },
    // Platform recordings (community generation): the manifest is refreshed when online and kept for
    // offline; each recording is immutable (its URL carries ?v=<hash>), so it is cached once.
    // Bundled recordings outside the core set: cached when played or downloaded, then served from the cache.
    { urlPattern: /\/audio\/(?:en-zh-v1|human)\/[^/]+\.m4a$/, handler: 'CacheFirst', options: { cacheName: 'sayback-audio-v1', rangeRequests: true, cacheableResponse: { statuses: [200] } } },
    { urlPattern: /^https:\/\/api\.freeappstore\.online\/v1\/apps\/sayback\/generation\/sets\/[^/]+\/manifest/, handler: 'NetworkFirst', options: { cacheName: 'sayback-community-manifest-v1', networkTimeoutSeconds: 3, cacheableResponse: { statuses: [200] } } },
    { urlPattern: /^https:\/\/api\.freeappstore\.online\/v1\/apps\/sayback\/generation\/artifacts\/[^/]+/, handler: 'CacheFirst', options: { cacheName: 'sayback-community-audio-v1', rangeRequests: true, cacheableResponse: { statuses: [200] } } },
   ],
  },
 }))],
});
