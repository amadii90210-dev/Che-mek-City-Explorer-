import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      data-testid="offline-indicator"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-[#f59e0b]/60 bg-[#13171c]/95 px-3 py-1.5 text-xs font-bold text-[#fbbf24] shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-[#f59e0b] animate-pulse" aria-hidden="true" />
      <span>Tryb offline — używane są zasoby z pamięci podręcznej</span>
    </div>
  );
}
