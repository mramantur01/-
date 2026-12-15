import React, { useEffect, useMemo, useState } from 'react';
import { decideBusinessRequest, watchBusinessRequests, watchRidesBetween, type AppRide, type BusinessRequest } from '../../services/ownerService';
import { card, som } from './panelUi';

const monthStart = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
};

/** Business accounts: requests to approve, and the work trips of each approved company this month. */
export function BusinessCompanies() {
  const [reqs, setReqs] = useState<BusinessRequest[]>([]);
  const [rides, setRides] = useState<AppRide[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => watchBusinessRequests(setReqs), []);
  useEffect(() => {
    const from = monthStart();
    return watchRidesBetween(from, Date.now() + 86400000, setRides, () => setRides([]));
  }, []);

  const pending = reqs.filter((r) => r.status === 'pending');
  const approved = reqs.filter((r) => r.status === 'approved');
  const stats = useMemo(
    () =>
      approved.map((c) => {
        const mine = rides.filter((r) => r.passengerId === c.id && r.status === 'COMPLETED' && /Работа:/.test(r.comment));
        return { c, trips: mine.length, sum: mine.reduce((a, r) => a + (Number(r.priceSom) || 0), 0), list: mine };
      }),
    [approved, rides]
  );
  if (reqs.length === 0) return null;

  const decide = (r: BusinessRequest, ok: boolean) =>
    decideBusinessRequest(r.id, ok).then(
      () => setMsg(ok ? `Бизнес-аккаунт «${r.company}» одобрен` : `Заявка «${r.company}» отклонена`),
      (e) => setMsg(e.message)
    );
  const report = (name: string, inn: string, list: AppRide[], sum: number) => {
    const head = `Рабочие поездки: ${name}, ИНН ${inn}\n`;
    const rows = list
      .slice()
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((r) => `${new Date(r.createdAt).toLocaleString('ru-RU')};${r.pickupAddress};${r.dropoffAddress};${r.priceSom}`)
      .join('\n');
    const blob = new Blob(['﻿Дата;Откуда;Куда;Сумма\n' + rows + `\nИтого;;;${sum}\n`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${head.slice(0, 0)}company-${inn || 'report'}.csv`;
    a.click();
  };

  return (
    <div className={`${card} space-y-3`}>
      <h3 className="text-lg font-black">Бизнес-аккаунты</h3>
      {msg && <div className="p-2 rounded-xl bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
      {pending.length > 0 && (
        <div className="space-y-2">
          <div className="text-sm font-bold">Заявки ({pending.length})</div>
          {pending.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-neutral-100 p-3 text-sm">
              <div>
                <div className="font-bold">{r.company} • ИНН {r.inn}</div>
                <div className="text-neutral-600">{r.contact} • {r.phone}</div>
              </div>
              <div className="flex gap-2">
                <button className="px-3 py-2 rounded-xl bg-neutral-900 text-white font-bold" onClick={() => decide(r, true)}>Одобрить</button>
                <button className="px-3 py-2 rounded-xl border border-neutral-300 font-bold" onClick={() => decide(r, false)}>Отклонить</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {stats.length > 0 && (
        <div className="space-y-2">
          <div className="text-sm font-bold">Одобренные компании, этот месяц</div>
          {stats.map(({ c, trips, sum, list }) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-neutral-100 p-3 text-sm">
              <div>
                <div className="font-bold">{c.company} • ИНН {c.inn}</div>
                <div className="text-neutral-600">{trips} поездок • {som(sum)} • {c.contact}, {c.phone}</div>
              </div>
              <button className="px-3 py-2 rounded-xl border border-neutral-300 font-bold disabled:opacity-40" disabled={trips === 0} onClick={() => report(c.company, c.inn, list, sum)}>
                Скачать отчёт для счёта
              </button>
            </div>
          ))}
          <div className="text-xs text-neutral-500">Счёт выставляете сами по этим цифрам. Считаются завершённые поездки, где пассажир включил «Поездки по работе».</div>
        </div>
      )}
    </div>
  );
}
