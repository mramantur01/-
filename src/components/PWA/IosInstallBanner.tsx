import React, { useEffect, useState } from 'react';
import { Share, SquarePlus, X } from 'lucide-react';

const DISMISS_KEY = 'kgtaxi_ios_install_dismissed';

/**
 * iPhone has no install prompt: the user adds the site to the home screen from the Share menu.
 * Shows a bar with a step-by-step guide until the app is installed or the bar is closed.
 * "?install=ios" opens the guide right away (used by the download page).
 */
export const IosInstallBanner: React.FC = () => {
  const [showBar, setShowBar] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get('install') === 'ios';
    const ua = window.navigator.userAgent;
    // iPadOS 13+ reports itself as a Mac, but has a touch screen.
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && window.navigator.maxTouchPoints > 1);
    const installed =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (installed) return;
    if (asked) {
      // Keep the address clean: the home screen icon must not open the guide again.
      window.history.replaceState(null, '', window.location.pathname);
      setShowGuide(true);
      return;
    }
    if (!isIOS) return;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      // Private mode: show the bar every time.
    }
    setShowBar(!dismissed);
  }, []);

  const dismiss = () => {
    setShowBar(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Nothing to remember it in.
    }
  };

  return (
    <>
      {showBar && !showGuide && (
        <div
          data-testid="ios-install-bar"
          className="fixed inset-x-3 z-[1100] flex items-center gap-3 rounded-2xl bg-black text-white p-3 shadow-2xl"
          style={{ bottom: 'calc(12px + env(safe-area-inset-bottom))' }}
        >
          <img src="/apple-touch-icon.png" alt="" className="w-10 h-10 rounded-xl shrink-0" />
          <div className="flex-1 text-sm font-semibold leading-tight">Установите KG Taxi на iPhone</div>
          <button type="button" onClick={() => setShowGuide(true)} className="h-9 px-3 rounded-full bg-white text-black text-xs font-bold shrink-0">
            Как установить
          </button>
          <button type="button" onClick={dismiss} aria-label="Закрыть" className="w-8 h-8 flex items-center justify-center shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {showGuide && (
        <div data-testid="ios-install-guide" className="fixed inset-0 z-[1200] flex items-end sm:items-center justify-center bg-black/60 p-3">
          <div className="w-full max-w-sm bg-white text-black rounded-3xl p-5 space-y-4" role="dialog" aria-label="Установка на iPhone">
            <div className="flex items-center gap-3">
              <img src="/apple-touch-icon.png" alt="" className="w-12 h-12 rounded-2xl" />
              <div>
                <h3 className="text-base font-bold">KG Taxi на iPhone</h3>
                <p className="text-xs text-neutral-500">Значок на экране, открывается как приложение</p>
              </div>
            </div>
            <ol className="space-y-3 text-sm">
              <li className="flex gap-3 items-start">
                <span className="font-black">1</span>
                <span>
                  Откройте эту страницу в <strong>Safari</strong>. Если вы в Telegram или WhatsApp — нажмите «⋯» → «Открыть в Safari».
                </span>
              </li>
              <li className="flex gap-3 items-start">
                <span className="font-black">2</span>
                <span>
                  Нажмите <strong>«Поделиться»</strong> <Share className="inline w-4 h-4 align-text-bottom text-blue-600" /> внизу экрана.
                </span>
              </li>
              <li className="flex gap-3 items-start">
                <span className="font-black">3</span>
                <span>
                  Пролистайте вниз и выберите <strong>«На экран „Домой“»</strong> <SquarePlus className="inline w-4 h-4 align-text-bottom" />.
                </span>
              </li>
              <li className="flex gap-3 items-start">
                <span className="font-black">4</span>
                <span>
                  Нажмите <strong>«Добавить»</strong>. Запускайте KG Taxi с нового значка.
                </span>
              </li>
            </ol>
            <button type="button" onClick={() => setShowGuide(false)} className="w-full py-3 bg-black text-white text-sm font-bold rounded-2xl">
              Понятно
            </button>
          </div>
        </div>
      )}
    </>
  );
};
