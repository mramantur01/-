import React, { useMemo, useState } from 'react';
import { card, som } from '../Dispatcher/panelUi';
import type { ShopOrder } from '../../services/shopService';

const DAY = 86_400_000;

/** Money and best sellers from the delivered orders: revenue by day, top dishes, busiest hours. */
export const ShopReports: React.FC<{ orders: ShopOrder[] }> = ({ orders }) => {
  const [days, setDays] = useState(7);
  const r = useMemo(() => {
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const start = from.getTime() - (days - 1) * DAY;
    const done = orders.filter((o) => o.status === 'delivered' && o.createdAt >= start);
    const byDay = Array.from({ length: days }, (_, i) => ({ t: start + i * DAY, sum: 0 }));
    const dishes = new Map<string, number>();
    const hours = new Array(24).fill(0) as number[];
    for (const o of done) {
      byDay[Math.min(days - 1, Math.floor((o.createdAt - start) / DAY))].sum += o.totalSom;
      hours[new Date(o.createdAt).getHours()] += 1;
      for (const part of o.items.split(', ')) {
        const m = /^(.*) ×(\d+)$/.exec(part);
        if (m) dishes.set(m[1], (dishes.get(m[1]) || 0) + Number(m[2]));
      }
    }
    const total = done.reduce((s, o) => s + o.totalSom, 0);
    const peak = hours.map((n, h) => [h, n] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([h]) => h).sort((a, b) => a - b);
    return { byDay, total, count: done.length, top: [...dishes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5), peak, cancelled: orders.filter((o) => o.createdAt >= start && (o.status === 'rejected' || o.status === 'cancelled')).length };
  }, [orders, days]);
  const max = Math.max(1, ...r.byDay.map((d) => d.sum));
  const label = (t: number) => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {[7, 30].map((d) => (
          <button key={d} aria-pressed={days === d} onClick={() => setDays(d)} className={`px-3 py-1 rounded-full text-sm border ${days === d ? 'bg-teal-600 border-teal-600 text-white' : 'border-neutral-300 bg-white'}`}>{d} дней</button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className={`${card} !p-3`}><div className="text-xs text-neutral-500">Выручка</div><div className="text-lg font-black">{som(r.total)}</div></div>
        <div className={`${card} !p-3`}><div className="text-xs text-neutral-500">Заказов</div><div className="text-lg font-black">{r.count}</div></div>
        <div className={`${card} !p-3`}><div className="text-xs text-neutral-500">Не выполнено</div><div className="text-lg font-black">{r.cancelled}</div></div>
      </div>
      <div className={`${card} space-y-1`}>
        <div className="font-bold text-sm">Выручка по дням</div>
        <div className="flex items-end gap-1 h-28">
          {r.byDay.map((d) => (
            <div key={d.t} className="flex-1 flex flex-col justify-end items-center" title={`${label(d.t)}: ${som(d.sum)}`}>
              <div className="w-full bg-teal-500 rounded-t" style={{ height: `${Math.max(d.sum ? 4 : 0, (d.sum / max) * 100)}%` }} />
            </div>
          ))}
        </div>
        <div className="flex justify-between text-xs text-neutral-500"><span>{label(r.byDay[0].t)}</span><span>{label(r.byDay[r.byDay.length - 1].t)}</span></div>
      </div>
      <div className={`${card} space-y-1`}>
        <div className="font-bold text-sm">Что покупают чаще всего</div>
        {r.top.length === 0 && <p className="text-sm text-neutral-500">Появится после первых доставленных заказов.</p>}
        {r.top.map(([name, n], i) => <div key={name} className="flex justify-between text-sm"><span>{i + 1}. {name}</span><b>{n} шт.</b></div>)}
      </div>
      <div className={`${card} text-sm`}>
        <b>Часы пик: </b>{r.peak.length ? r.peak.map((h) => `${h}:00–${h + 1}:00`).join(', ') : 'пока нет данных'}
      </div>
    </div>
  );
};
