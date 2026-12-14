# Chełmek Explore 3D — Chełmek 2.0

Przeglądarkowa gra eksploracyjna 3D w Three.js PBR osadzona na mapie i ukształtowaniu terenu Gminy Chełmek (32-660), zoptymalizowana pod przeglądarki desktopowe oraz mobilne (Android Chrome, iOS Safari, PWA).

## Bohaterowie i moce
1. **01 · Neo (Matrix)** (`Neo.glb`)
   - **Super Skok (`Spacja`)**: krótkie ugięcie, potężne wybicie w górę z zieloną falą uderzeniową, iskrami, animacją płaszcza oraz subtelnym spowolnieniem czasu u szczytu lotu.
   - **Swobodny Lot 3D (`Q` lub `Spacja` w powietrzu)**: pełne sterowanie kierunkiem lotu (`WASD`), wznoszeniem (`Spacja`), opadaniem (`Ctrl`/`X`), dopalaczem (`Shift`), kolizjami z dachami budynków i płynnym lądowaniem.
2. **02 · Wonder Woman** (`Wonder_Woman.glb`)
   - **Super Sprint (`Shift`)**: przyspieszenie 2.35× (dodatkowo 1.22× z Boską Aurą), poszerzone pole widzenia FOV, smuga prędkości oraz złote iskry i pył spod stóp.
   - **Super Skoki i Podwójny Skok (`Spacja`)**: wysokie, dalekie wybicia + jedno dodatkowe odbicie w powietrzu ze złotą falą uderzeniową i wstrząsem przy lądowaniu.
   - **Boska Aura (`Q`)**: natychmiastowe odnowienie wytrzymałości i 8-sekundowe wzmocnienie szybkości oraz skoku.
3. **03 · Iron Man** (`iron-man.fbx`)
   - **Pancerz Mark VII**: pełny lot VTOL (`Q`), repulsory dłoni (`LPM`), wiązka piersiowa Unibeam (`PPM` / `F`) oraz dedykowany HUD lotniczy.

## Uruchomienie i testy
```bash
npm install
npm run lint
npm run build
npx --yes tsx --test src/game/chelmekPowers.test.ts
```

W środowisku produkcyjnym aplikację uruchamia `npm start` (`node server.ts` na porcie `3000`). Tryb deweloperski startuje przez `npm run dev` (`tsx server.ts`).

## Zmienne środowiskowe (tylko po stronie serwera)
Skopiuj `.env.example` do `.env` i ustaw sekret na serwerze (nigdy w kodzie klienta):
- `GEMINI_API_KEY` — opcjonalny klucz do serwerowego endpointu `/api/gemini/advisor`
- `APP_URL` — publiczny adres HTTPS aplikacji
Mon Dec 14 07:48:09 AM UTC 2026
