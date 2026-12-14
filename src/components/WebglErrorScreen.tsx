import { useState } from 'react';
import { AlertTriangle, ArrowLeft, Monitor, RefreshCw, ShieldAlert } from './LucideIcons';

type BrowserGuideId = 'firefox' | 'chrome' | 'safari' | 'android';

function detectDefaultGuide(): BrowserGuideId {
  if (typeof navigator === 'undefined') return 'firefox';
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/Firefox/i.test(ua)) return 'firefox';
  if (/Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua)) return 'safari';
  return 'chrome';
}

const BROWSER_GUIDES: Array<{
  id: BrowserGuideId;
  label: string;
  steps: string[];
}> = [
  {
    id: 'firefox',
    label: 'Firefox',
    steps: [
      'Wpisz about:config w pasku adresu i zatwierdź ostrzeżenie.',
      'Wyszukaj webgl.disabled i zmień wartość na false.',
      'W Ustawieniach -> Ogólne -> Wydajność włącz akcelerację sprzętową, a następnie uruchom ponownie Firefoksa.',
    ],
  },
  {
    id: 'chrome',
    label: 'Chrome / Edge',
    steps: [
      'Otwórz ustawienia systemowe przeglądarki (chrome://settings/system lub edge://settings/system).',
      'Włącz przełącznik „Użyj akceleracji graficznej, gdy jest dostępna”.',
      'Uruchom ponownie przeglądarkę i kliknij „Uruchom ponownie scenę 3D”.',
    ],
  },
  {
    id: 'safari',
    label: 'Safari / iOS',
    steps: [
      'Sprawdź, czy masz włączone WebGL 2.0 w Safari (Zaawansowane -> Funkcje eksperymentalne).',
      'Zamknij inne karty 3D zwalniając pamięć graficzną.',
      'Odśwież stronę lub uruchom grę w profilu jakości „Niska”.',
    ],
  },
  {
    id: 'android',
    label: 'Android',
    steps: [
      'Zaktualizuj przeglądarkę Chrome oraz „Android System WebView” w Google Play.',
      'Wyłącz tryb oszczędzania energii, jeśli ogranicza układ graficzny.',
      'Uruchom grę przyciskiem „Spróbuj w profilu Niska” poniżej.',
    ],
  },
];

interface WebglErrorScreenProps {
  errorMsg: string;
  onRetry: () => void;
  onRetryLow: () => void;
  onReturnToMenu: () => void;
}

export function WebglErrorScreen({
  errorMsg,
  onRetry,
  onRetryLow,
  onReturnToMenu,
}: WebglErrorScreenProps) {
  const [guideId, setGuideId] = useState<BrowserGuideId>(() => detectDefaultGuide());
  const activeGuide = BROWSER_GUIDES.find((g) => g.id === guideId) ?? BROWSER_GUIDES[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#0b1014] text-[#f3ead7] overflow-y-auto scroll-modal-y">
      <div className="max-w-lg w-full rounded-2xl border border-white/15 bg-[#131b22] p-5 sm:p-6 space-y-4 my-auto">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#e2a04a]/15 border border-[#e2a04a]/35 flex items-center justify-center shrink-0 text-[#e2a04a]">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-[#e2a04a] text-balance">
              Nie udało się uruchomić sceny 3D (WebGL2)
            </h1>
            <p className="mt-1 text-sm text-[#cbbba0] leading-relaxed">{errorMsg}</p>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#0b1014]/70 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#f3ead7]">
            <Monitor className="w-4 h-4 text-[#84bedb] shrink-0" />
            <span>Jak włączyć WebGL w Twojej przeglądarce:</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="tablist" aria-label="Wybierz przeglądarkę">
            {BROWSER_GUIDES.map((guide) => {
              const active = guide.id === activeGuide.id;
              return (
                <button
                  key={guide.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setGuideId(guide.id)}
                  className={`min-h-[40px] rounded-lg px-2.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 border transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e2a04a] ${
                    active
                      ? 'bg-[#e2a04a] text-[#11151a] border-[#e2a04a]'
                      : 'bg-white/5 text-[#d6c7ad] border-white/10 hover:text-white hover:border-white/25'
                  }`}
                >
                  {guide.label}
                </button>
              );
            })}
          </div>

          <ol className="space-y-1.5 text-xs text-[#cbbba0] leading-relaxed list-decimal list-inside">
            {activeGuide.steps.map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ol>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onRetry}
            data-testid="webgl-retry-btn"
            className="min-h-[48px] w-full rounded-xl bg-gradient-to-br from-[#f2b85c] to-[#c97824] px-4 py-2.5 text-sm font-extrabold text-[#11151a] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer hover:brightness-105 focus-visible:outline-2 focus-visible:outline-white"
          >
            <RefreshCw className="w-4 h-4 shrink-0" />
            Uruchom ponownie scenę 3D
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onRetryLow}
              data-testid="webgl-retry-low-btn"
              className="min-h-[48px] w-full rounded-xl border border-[#84bedb]/35 bg-[#84bedb]/12 px-4 py-2.5 text-xs sm:text-sm font-bold text-[#cbe6f5] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer hover:bg-[#84bedb]/20 focus-visible:outline-2 focus-visible:outline-[#84bedb]"
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              Spróbuj w profilu Niska
            </button>
            <button
              type="button"
              onClick={onReturnToMenu}
              data-testid="webgl-back-menu-btn"
              className="min-h-[48px] w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs sm:text-sm font-bold text-[#f7efe0] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#e2a04a]"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              Powrót do menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
