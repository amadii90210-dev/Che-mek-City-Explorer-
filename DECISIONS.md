# DECISIONS.md — Kluczowe decyzje architektoniczne

1. **Dokładnie trzej grywalni bohaterowie (`neo`, `wonderwoman`, `ironman`)**:
   - Usunięto przestarzałe modele i logikę (`marina`, `blackdress`) oraz ujednolicono cały system postaci (`chelmekCharacters.ts`, `chelmekPowers.ts`, `LoadingOverlay.tsx`).
   - Domyślną postacią startową ustawiono `neo`.

2. **Modułowa logika mocy (`chelmekPowers.ts`) oddzielona od Three.js**:
   - Fizyka Super Skoku Neo (faza ugięcia `0.095s`, wybicie `22.4 vy`, subtelny bullet-time `0.64x` u szczytu skoku), kierunkowy lot 3D (`stepNeoFlight`) oraz mechanika Super Sprintu i podwójnego skoku Wonder Woman (`stepWonderWomanMobility`) zostały wydzielone do czystych funkcji TypeScript bez zależności DOM/WebGL, co umożliwia natychmiastowe testy jednostkowe (`node:test`).

3. **Współdzielony system rigów GLB z izolacją materiałów (`chelmekGlbCharacterRig.ts`)**:
   - Wykorzystano `SkeletonUtils.clone` dla prawidłowego klonowania szkieletów między podglądem 3D w menu a sceną gry oraz klonowanie materiałów z pełnym `dispose()`, aby uniknąć wycieków VRAM i konfliktów między instancjami.

4. **Bezpieczne proxy Gemini API po stronie serwera (`/api/gemini/advisor`)**:
   - Klucz `GEMINI_API_KEY` jest odczytywany wyłącznie po stronie serwera z `process.env.GEMINI_API_KEY` przez `@google/genai` (model `gemini-4-hydrogen`), nigdy nie trafia do paczki klienckiej ani do repozytorium.

5. **PWA i kontrola budżetu rozmiaru (<= 256 MB)**:
   - Konfiguracja Workbox pomija ciężkie pliki FBX/GLB przy wstępnym precache, buforując je dynamicznie strategią `CacheFirst` w pamięci podręcznej podczas gry (`chelmek-3d-assets-cache`). Dzięki usunięciu zbędnych modeli rozmiar repozytorium z assetami wynosi ~69 MB.

6. **Brak `backdrop-filter` na aktywnej scenie WebGL**:
   - HUD rozgrywki korzysta ze solidnych półprzezroczystych paneli bez rozmycia CSS, co zapobiega spadkom FPS na urządzeniach mobilnych i w iOS Safari.

7. **Responsywność podglądu 3D i pacing SwiftShader**:
   - Zastąpiono kolidujące odznaki absolutne w `CharacterPreviewStage` elastycznym kontenerem flex (`justify-between`), eliminując nakładanie się etykiet na wąskich ekranach (`390px`).
   - W trybie programowego WebGL (SwiftShader) wprowadzono synchronizację GPU przez `gl2.fenceSync` z kontrolowanym ustępowaniem pętli zdarzeń, chroniąc przed zawieszaniem wątku kompozytora.

8. **Weryfikacja jakościowa w przeglądarce i testy jednostkowe**:
   - Wykonano pełną weryfikację e2e (Playwright) dla wszystkich 3 bohaterów: Neo (Super Skok, bullet-time, lot 3D z dopalaczem), Wonder Woman (Super Sprint, Boska Aura, podwójny skok) oraz Iron Man (VTOL, repulsory, unibeam) – wszystkie testy symulacji `testSim()` zakończone sukcesem (`simOk: true`).
   - Zestaw testów `chelmekPowers.test.ts` (4/4 testy) zaliczony w 100%. PWA (`/manifest.webmanifest` oraz ikony 192x192, 512x512, maskable) zwracają status HTTP 200. Całkowity rozmiar projektu wynosi 139 MB (cel <= 200 MB, limit 256 MB spełniony).
