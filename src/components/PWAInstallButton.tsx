import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={() => {
          void install();
        }}
        className="min-h-[42px] px-3 py-1.5 rounded-md border border-[#c6a66b]/60 bg-[#191e24] hover:border-[#c6a66b] text-[#edf0f2] text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#edf0f2]"
      >
        <svg className="w-3.5 h-3.5 text-[#c6a66b] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
        </svg>
        <span>Zainstaluj aplikację</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          data-testid="pwa-install-ios-btn"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[42px] px-3 py-1.5 rounded-md border border-[#c6a66b]/60 bg-[#191e24] hover:border-[#c6a66b] text-[#edf0f2] text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#edf0f2]"
        >
          <span>Dodaj na ekran iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm rounded-xl border border-[#2b323b] bg-[#13171c] p-6 text-left shadow-2xl">
              <h3 className="font-display text-lg font-bold text-[#edf0f2]">
                Instalacja na iPhone / iPad
              </h3>
              <p className="mt-2 text-xs text-[#cbd5e1] leading-relaxed">
                1. Dotknij ikony <strong>Udostępnij</strong> na pasku Safari.<br />
                2. Przewiń i wybierz <strong>Do ekranu początkowego</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full min-h-[44px] rounded-lg bg-[#bd453e] hover:bg-[#cf4e46] py-2 text-xs font-bold text-[#edf0f2] cursor-pointer"
              >
                Zamknij
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
