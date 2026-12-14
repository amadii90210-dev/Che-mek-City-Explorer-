# TOOLS.md — Wykorzystane narzędzia i stack techniczny

## Runtime i rendering 3D
- **Three.js (`three` + `three/examples/jsm`)** — silnik renderowania PBR, `GLTFLoader`, `FBXLoader`, `SkeletonUtils`, animacja szkieletowa (`THREE.AnimationMixer`), cienie, woda i rzeźba terenu DEM/OSM.
- **React 19 + Vite 8 + Tailwind CSS v4** — warstwa interfejsu, responsywne menu wyboru postaci, HUD desktopowy i dotykowy.
- **vite-plugin-pwa + Workbox** — generacja manifestu Web App Manifest, Service Worker (`sw.js`) oraz buforowanie offline modeli GLB/tekstur i czcionek.
- **Express + `ws` (WebSocket)** — serwer HTTP/SPA, multiplayer w czasie rzeczywistym, bezpieczne proxy WMTS/Wikimedia/ElevenLabs oraz endpoint `/api/gemini/advisor` (`@google/genai`).

## Przetwarzanie assetów i weryfikacja
- **FFmpeg** — konwersja i skalowanie ikon PWA (`192x192`, `512x512`, `180x180`, maskable `512x512` z bezpiecznym marginesem).
- **TypeScript (`tsc --noEmit`) & `tsx --test`** — kontrola typów oraz testy jednostkowe czystej logiki mocy bohaterów (`src/game/chelmekPowers.test.ts`).
- **Playwright (`playwright-cli`)** — weryfikacja E2E w przeglądarce desktopowej i mobilnej, podgląd 3D postaci, symulacja QA (`window.__game.testSim()`) i pomiar FPS.
