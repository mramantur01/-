import React, { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../../firebase';
import { demoOn } from '../../services/demo';
import type { Park } from '../../services/parkService';
import { card, som } from './panelUi';

/** company_accounts/{service | tax | park_<id>}: the server adds to them after every finished order. */
const SAMPLE = { service: 12400, tax: 2480, 'park_demo-park1': 1900, 'park_demo-park2': 1200 };

export function CompanyAccounts({ parks }: { parks: Park[] }) {
  const [accounts, setAccounts] = useState<Record<string, number>>({});
  useEffect(
    () => onSnapshot(
      collection(db, 'company_accounts'),
      (s) => setAccounts(Object.fromEntries(s.docs.map((d) => [d.id, Number(d.data().totalSom) || 0]))),
      () => setAccounts({})
    ),
    []
  );
  const sample = Object.keys(accounts).length === 0 && demoOn();
  const shown: Record<string, number> = sample ? SAMPLE : accounts;
  // Nothing to show until the server is switched on.
  if (Object.keys(shown).length === 0) return null;

  const rows = [
    { id: 'service', name: 'Сервис', note: 'ваша комиссия' },
    { id: 'tax', name: 'Налог', note: 'отложить для оплаты' },
    ...parks.map((p) => ({ id: `park_${p.id}`, name: `Таксопарк «${p.name}»`, note: 'начислено парку' }))
  ].filter((r) => r.id in shown);

  return (
    <div className={card}>
      <div className="font-bold mb-1">Счета компании{sample ? ' (пример)' : ''}</div>
      {rows.map((r) => (
        <div key={r.id} className="flex items-center justify-between gap-3 py-2 border-t border-neutral-100">
          <div>
            <div className="text-sm">{r.name}</div>
            <div className="text-xs text-neutral-500">{r.note}</div>
          </div>
          <div className="text-lg font-black whitespace-nowrap">{som(shown[r.id])}</div>
        </div>
      ))}
      <p className="text-xs text-neutral-500 pt-2 border-t border-neutral-100">Суммы растут сами после каждой поездки, с дня запуска сервера.</p>
    </div>
  );
}
