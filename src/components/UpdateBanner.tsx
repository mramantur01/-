import React, { useEffect, useState } from 'react';

/** Shown when a new version of the site is ready; pressing the button loads it. Nothing reloads by itself, so a half-filled form is safe. */
export const UpdateBanner: React.FC<{ onUpdate: () => void }> = ({ onUpdate }) => {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const on = () => setReady(true);
    window.addEventListener('kg-update-ready', on);
    return () => window.removeEventListener('kg-update-ready', on);
  }, []);
  if (!ready) return null;
  return (
    <div role="status" className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[3000] flex items-center gap-3 rounded-2xl bg-neutral-900 text-white text-sm px-4 py-3 shadow-lg">
      <span>Вышла новая версия сайта</span>
      <button className="rounded-xl bg-teal-500 px-3 py-1 font-semibold" onClick={onUpdate}>Обновить</button>
      <button className="text-neutral-400" aria-label="Позже" onClick={() => setReady(false)}>✕</button>
    </div>
  );
};
