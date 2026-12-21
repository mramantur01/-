import React, { useState } from 'react';
import { btn, input } from '../Dispatcher/panelUi';
import { MENU_TAGS, MenuItem } from '../../services/shopService';

/** Shrinks a photo to a small JPEG (about 10 KB) so the menu stays far below the 1 MB limit of a database record. */
export function shrinkPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const side = 192;
      const canvas = document.createElement('canvas');
      canvas.width = side; canvas.height = side;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('canvas'));
      const crop = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - crop) / 2, (img.height - crop) / 2, crop, crop, 0, 0, side, side);
      for (const q of [0.7, 0.55, 0.4, 0.3]) {
        const data = canvas.toDataURL('image/jpeg', q).split(',')[1] || '';
        if (data.length <= 14000) return resolve(data);
      }
      reject(new Error('big'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

/** A dish's photo, short description and marks; all optional. */
export const MenuExtras: React.FC<{ item: MenuItem; photosTotal: number; onChange: (p: Partial<MenuItem>) => void }> = ({ item, photosTotal, onChange }) => {
  const [msg, setMsg] = useState('');
  const pick = async (f?: File) => {
    if (!f) return;
    if (!item.photo && photosTotal >= 40) return setMsg('Фото можно не больше чем у 40 блюд.');
    try { onChange({ photo: await shrinkPhoto(f) }); setMsg(''); } catch { setMsg('Не удалось: выберите другое фото.'); }
  };
  const tags = item.tags || [];
  return (
    <div className="ml-1 mb-2 flex flex-wrap items-center gap-2 text-xs">
      {item.photo
        ? <img alt="" className="w-12 h-12 rounded-lg object-cover" src={`data:image/jpeg;base64,${item.photo}`} />
        : <span className="w-12 h-12 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-400">фото</span>}
      <label className={`${btn} !py-1 cursor-pointer`}>
        {item.photo ? 'Другое фото' : 'Добавить фото'}
        <input type="file" accept="image/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      {item.photo && <button className={`${btn} !py-1`} onClick={() => onChange({ photo: undefined })}>Убрать фото</button>}
      <input className={`${input} !py-1 flex-1 min-w-[10rem]`} maxLength={80} placeholder="Описание: состав, вес" value={item.desc || ''} onChange={(e) => onChange({ desc: e.target.value })} />
      <div className="flex flex-wrap gap-1 basis-full">
        {MENU_TAGS.map((t) => (
          <button key={t} aria-pressed={tags.includes(t)} onClick={() => onChange({ tags: tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t] })}
            className={`px-2 py-0.5 rounded-full border ${tags.includes(t) ? 'bg-teal-600 border-teal-600 text-white' : 'border-neutral-300 bg-white'}`}>{t}</button>
        ))}
      </div>
      {msg && <span className="basis-full text-red-700">{msg}</span>}
    </div>
  );
};
