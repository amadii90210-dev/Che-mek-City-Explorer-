# Wgrywanie własnych samochodów (`.glb` / `.gltf`)

Stare generowane samochody zostały usunięte z kodu gry, aby zostawić jak najwięcej miejsca na Twoje własne modele `.glb` (bez limitu liczby aut).

## Jak dodać nowe auta

1. Wrzuć pliki `.glb` (lub `.gltf`) do katalogu `public/assets/vehicles/`.
2. Dopisz każdy model do tablicy `"vehicles"` w pliku `public/assets/vehicles/manifest.json`:

```json
{
  "version": 2,
  "vehicles": [
    {
      "id": "auto-01",
      "name": "Nazwa w HUD",
      "file": "auto_01.glb",
      "role": "starter",
      "style": "sport",
      "length": 4.5,
      "maxSpeed": 35,
      "acc": 9.5,
      "yawOffsetDeg": 0,
      "scaleMultiplier": 1.0,
      "yOffset": 0
    }
  ],
  "files": {}
}
```

3. Obsługiwane role (`role`):
   - `starter` — auto startowe gracza przy spawnie
   - `civilian` / `sport` / `suv` / `van` — ruch uliczny AI, parkingi i ulica startowa
   - `police` — radiowozy pościgowe Policji
   - `helicopter` — śmigłowce

4. Odśwież grę. Loader wczyta każdy `.glb` asynchronicznie **tylko raz** (pamięć podręczna), dopasuje skalę do podanej długości (`length`), oprze spód kół na `Y = 0` i automatycznie zastąpi kontener tymczasowy.

## Wymagania techniczne dla modeli

- **Format:** binarny `.glb` (glTF 2.0), przód w stronę **`+Z`**, góra **`+Y`** (jeśli przód patrzy w `-Z`, ustaw `"yawOffsetDeg": 180`).
- **Opcjonalne koła:** `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr` (pivot w osi koła).
- **Optymalizacja:** poniżej ~25–40 tys. trójkątów na auto, tekstury max `1024×1024`.
