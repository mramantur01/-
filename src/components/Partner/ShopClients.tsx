import React, { useMemo, useState } from 'react';
import { card, som } from '../Dispatcher/panelUi';
import type { ShopOrder } from '../../services/shopService';

const DAY = 86_400_000;
type Tag = 'новый' | 'постоянный' | 'давно не было' | '';
interface Client { id: string; name: string; orders: number; sum: number; last: number; dishes: [string, number][]; tag: Tag }

/** Dishes of one order: "Лагман ×2, Чай ×1". */
const parseItems = (items: string): [string, number][] =>
  items.split(', ').flatMap((part) => {
    const m = /^(.*) ×(\d+)$/.exec(part);
    return m ? [[m[1], Number(m[2])] as [string, number]] : [];
  });

/** Customers made from the venue's delivered orders. Only the name is shown, never a phone or an address. */
export const ShopClients: React.FC<{ orders: ShopOrder[] }> = ({ orders }) => {
  const [filter, setFilter] = useState<Tag | 'все'>('все');
  const { clients, returning, avg } = useMemo(() => {
    const now = Date.now();
    const by = new Map<string, Client & { dish: Map<string, number> }>();
    for (const o of orders.filter((x) => x.status === 'delivered' && x.customerId)) {
      const c = by.get(o.customerId) ?? { id: o.customerId, name: o.customer || 'Клиент', orders: 0, sum: 0, last: 0, dishes: [], tag: '' as Tag, dish: new Map<string, number>() };
      c.orders += 1;
      c.sum += o.totalSom;
      c.last = Math.max(c.last, o.createdAt);
      if (o.customer) c.name = o.customer;
      for (const [d, n] of parseItems(o.items)) c.dish.set(d, (c.dish.get(d) || 0) + n);
      by.set(o.customerId, c);
    }
    const list = [...by.values()].map(({ dish, ...c }) => ({
      ...c,
      dishes: [...dish.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2),
      tag: (now - c.last > 30 * DAY ? 'давно не было' : c.orders >= 3 ? 'постоянный' : c.orders === 1 ? 'новый' : '') as Tag
    })).sort((a, b) => b.last - a.last);
    const total = list.reduce((s, c) => s + c.sum, 0);
    const count = list.reduce((s, c) => s + c.orders, 0);
    return { clients: list, returning: list.length ? Math.round((list.filter((c) => c.orders > 1).length / list.length) * 100) : 0, avg: count ? Math.round(total / count) : 0 };
  }, [orders]);

  const shown = filter === 'все' ? clients : clients.filter((c) => c.tag === filter);
  const ago = (t: number) => { const d = Math.floor((Date.now() - t) / DAY); return d <= 0 ? 'сегодня' : d === 1 ? 'вчера' : `${d} дн. назад`; };
  const chip = (id: Tag | 'все') => (
    <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}
      className={`px-3 py-1 rounded-full text-sm border ${filter === id ? 'bg-teal-600 border-teal-600 text-white' : 'border-neutral-300'}`}>{id === '' ? 'остальные' : id}</button>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <div className={`${card} !p-3`}><div className="text-xs text-neutral-500">Клиентов</div><div className="text-xl font-black">{clients.length}</div></div>
        <div className={`${card} !p-3`}><div className="text-xs text-neutral-500">Вернулись</div><div className="text-xl font-black">{returning}%</div></div>
        <div className={`${card} !p-3`}><div className="text-xs text-neutral-500">Средний чек</div><div className="text-xl font-black">{som(avg)}</div></div>
      </div>
      <div className="flex flex-wrap gap-2">{(['все', 'новый', 'постоянный', 'давно не было'] as const).map(chip)}</div>
      {clients.length === 0 && <p className="text-sm text-neutral-500">Клиенты появятся после первых доставленных заказов.</p>}
      {shown.map((c) => (
        <div key={c.id} className={`${card} !p-3 flex justify-between gap-2`}>
          <div className="text-sm">
            <b>{c.name}</b> {c.tag && <span className="ml-1 text-xs px-2 py-0.5 rounded-full bg-neutral-100">{c.tag}</span>}
            <div className="text-neutral-500">{c.orders} {c.orders % 10 === 1 && c.orders % 100 !== 11 ? 'заказ' : c.orders % 10 >= 2 && c.orders % 10 <= 4 && (c.orders % 100 < 12 || c.orders % 100 > 14) ? 'заказа' : 'заказов'}{c.dishes.length ? ` · любит: ${c.dishes.map((d) => d[0]).join(', ')}` : ''} · последний {ago(c.last)}</div>
          </div>
          <div className="text-sm font-semibold whitespace-nowrap">{som(c.sum)}</div>
        </div>
      ))}
      <p className="text-xs text-neutral-500">Телефоны и адреса клиентов заведению не показываются: их знает только курьер во время доставки.</p>
    </div>
  );
};
