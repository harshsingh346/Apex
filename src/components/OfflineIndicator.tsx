import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-40 pointer-events-none flex items-center gap-2 px-3 py-1.5 rounded-sm text-[11px] font-semibold uppercase tracking-wider text-amber-200"
      style={{
        backgroundColor: 'rgba(12, 18, 29, 0.94)',
        border: '1px solid rgba(245, 158, 11, 0.6)',
      }}
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
      <span>Offline Mode · Solo Ready</span>
    </div>
  );
}
