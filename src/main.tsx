import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';
import { registerSW } from 'virtual:pwa-register';
import { UpdateBanner } from './components/UpdateBanner.tsx';

// Tier 1 Google Maps Platform quota & auth failure monitoring
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

// The site keeps a copy of itself for offline work; this asks for a new version every few minutes and whenever the tab is shown again.
const updateSW = registerSW({
  onNeedRefresh() { window.dispatchEvent(new CustomEvent('kg-update-ready')); },
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    setInterval(() => { reg.update().catch(() => {}); }, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }
});

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
    <UpdateBanner onUpdate={() => updateSW(true)} />
  </ErrorBoundary>
);
