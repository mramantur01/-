import React, { useEffect, useState } from 'react';
import { btn, btnDark, card, som, telHref } from './panelUi';
import { Shop, setShopApproved, watchAllShops, watchDelivered } from '../../services/shopService';

/** Cafes and shops that registered on the site: customers see one only after the owner approves it. */
export const ShopApprovals: React.FC = () => {
  const [shops, setShops] = useState<Shop[]>([]);
  const [error, setError] = useState('');
  const [sums, setSums] = useState<Record<string, number>>({});
  useEffect(() => watchDelivered(setSums, () => setError('Не удалось загрузить суммы')), []);
  useEffect(() => watchAllShops(setShops, () => setError('Не удалось загрузить заведения')), []);
  const toggle = (s: Shop) => setShopApproved(s.id, !s.approved).catch(() => setError('Не удалось сохранить'));

  return (
    <div className={`${card} space-y-2`}>
      <h3 className="font-black">Кафе и магазины ({shops.filter((s) => !s.approved).length} ждут)</h3>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {shops.length === 0 && !error && <p className="text-sm text-neutral-500">Заявок пока нет.</p>}
      {[...shops].sort((a, b) => Number(a.approved) - Number(b.approved)).map((s) => (
        <div key={s.id} className="flex items-center justify-between gap-2 border-t border-neutral-100 pt-2">
          <div className="text-sm">
            <b>{s.name}</b> · {s.kind} · {s.city}, {s.address}
            <div className="text-neutral-500"><a className="underline" href={telHref(s.phone)}>{s.phone}</a> · позиций в меню: {s.menu.length}</div>
            {sums[s.id] > 0 && <div className="font-semibold">Доставлено еды на {som(sums[s.id])}</div>}
          </div>
          <button className={s.approved ? btn : btnDark} onClick={() => toggle(s)}>{s.approved ? 'Скрыть' : 'Одобрить'}</button>
        </div>
      ))}
    </div>
  );
};
