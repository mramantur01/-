import React, { useState } from 'react';
import { PARK_DOCS, ParkApplication, ParkDocKind, approvePark, fetchParkDocs, rejectPark } from '../../services/parkJoinService';
import { btn, btnDark, btnRed, card, fmt, input } from './panelUi';

const bankLine = (a: ParkApplication) => {
  const b = a.bank;
  if (!b) return 'не привязаны';
  return b.kind === 'phone' ? `${b.holder}, ${b.phone}` : `${b.holder}, ИНН ${b.inn}, ${b.bank}, счёт ${b.account}, БИК ${b.bik}`;
};

const Row: React.FC<{ a: ParkApplication; onMessage: (m: string) => void }> = ({ a, onMessage }) => {
  const [docs, setDocs] = useState<Partial<Record<ParkDocKind, string>> | null>(null);
  const [percent, setPercent] = useState('3');
  const [busy, setBusy] = useState(false);
  const run = (job: Promise<void>, done: string) => {
    setBusy(true);
    job.then(() => onMessage(done)).catch((e) => onMessage(e.message)).finally(() => setBusy(false));
  };
  const approve = () => {
    if (!window.confirm(`Одобрить «${a.form} ${a.name}» и открыть кабинет для ${a.email}?`)) return;
    run(approvePark(a, Number(percent)), `Таксопарк «${a.name}» подключён`);
  };
  const reject = () => {
    const reason = window.prompt('Почему отклоняете? Таксопарк увидит этот текст.');
    if (reason?.trim()) run(rejectPark(a.uid, reason), 'Заявка отклонена');
  };
  const lines: [string, string][] = [
    ['ИНН', a.inn], ['ОКПО', a.okpo || '—'], ['Адрес', a.address], ['Города', a.cities.join(', ')],
    ['Контактное лицо', a.director], ['Телефон', a.phone], ['Почта', a.email], ['Машин', String(a.cars)], ['Реквизиты', bankLine(a)], ['О таксопарке', a.about || '—']
  ];
  return (
    <div className={`${card} space-y-2`}>
      <div className="font-black">{a.form} {a.name}</div>
      <div className="text-xs text-neutral-500">Подана {fmt(a.createdAt)}</div>
      {lines.map(([k, v]) => <div key={k} className="text-sm"><span className="text-neutral-500">{k}: </span>{v}</div>)}
      {docs ? (
        <div className="grid grid-cols-2 gap-2">
          {PARK_DOCS.map((d) => docs[d.kind] && (
            <figure key={d.kind}>
              <img src={docs[d.kind]} alt={d.title} className="w-full rounded-xl border border-neutral-200" />
              <figcaption className="text-xs text-neutral-500">{d.title}</figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <button className={btn} onClick={() => fetchParkDocs(a.uid).then(setDocs).catch((e) => onMessage(e.message))}>Показать документы</button>
      )}
      {a.status === 'pending' && (<>
      <label className="block text-sm">
        <span className="text-neutral-500">Сколько процентов разрешить парку сверху (до 20)</span>
        <input className={input} inputMode="numeric" value={percent} onChange={(e) => setPercent(e.target.value.replace(/\D/g, '').slice(0, 2))} />
      </label>
      <div className="flex gap-2">
        <button className={btnDark} disabled={busy} onClick={approve}>Одобрить</button>
        <button className={btnRed} disabled={busy} onClick={reject}>Отклонить</button>
      </div>
      </>)}
    </div>
  );
};

/** New taxi parks waiting for the owner, above the list of parks. */
export const ParkApplications: React.FC<{ items: ParkApplication[] }> = ({ items }) => {
  const [msg, setMsg] = useState('');
  const waiting = items.filter((a) => a.status === 'pending');
  const approved = items.filter((a) => a.status === 'approved');
  if (!waiting.length && !approved.length && !msg) return null;
  return (
    <div className="space-y-3">
      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
      {waiting.length > 0 && <div className="font-black">Новые таксопарки: {waiting.length}</div>}
      {waiting.map((a) => <Row key={a.uid} a={a} onMessage={setMsg} />)}
      {approved.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">Данные и документы подключённых: {approved.length}</summary>
          <div className="space-y-3 mt-3">{approved.map((a) => <Row key={a.uid} a={a} onMessage={setMsg} />)}</div>
        </details>
      )}
    </div>
  );
};
