import React, { useEffect, useState } from 'react';
import { btn, btnDark, card, som, telHref } from './panelUi';
import { Shop, ShopPayout, setShopApproved, settleShopPayout, watchAllShops, watchDelivered, watchShopPayouts } from '../../services/shopService';
import { ShopApplication, ShopDocKind, approveShopApplication, fetchShopDocs, rejectShopApplication, shopDocs, watchShopApplications } from '../../services/shopJoinService';

const bankLine = (b: NonNullable<ShopApplication['bank']>) =>
  b.kind === 'phone' ? `${b.holder}, ${b.phone}` : `${b.holder}, ИНН ${b.inn}, ${b.bank}, счёт ${b.account}, БИК ${b.bik}`;

/** The application of one venue: organization, bank details and the photos of its documents. */
const ApplicationBox: React.FC<{ app: ShopApplication; shop: Shop | undefined }> = ({ app, shop }) => {
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<Partial<Record<ShopDocKind, string>> | null>(null);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (open && !photos) fetchShopDocs(app.uid).then(setPhotos).catch(() => setMsg('Не удалось загрузить документы'));
  }, [open, photos, app.uid]);
  const approve = () => (shop ? approveShopApplication(app.uid) : Promise.reject()).catch(() => setMsg('Не удалось одобрить'));
  const reject = () => (reason.trim().length < 3 ? Promise.resolve(setMsg('Напишите причину')) : rejectShopApplication(app.uid, reason).catch(() => setMsg('Не удалось отклонить')));
  return (
    <div className="text-sm">
      <button className="underline text-teal-700" onClick={() => setOpen(!open)}>{open ? 'Скрыть заявку' : 'Открыть заявку'}</button>
      {open && (
        <div className="mt-1 space-y-1 rounded-xl bg-neutral-50 p-2">
          <div>{app.form} • ИНН {app.inn}{app.okpo ? ` • ОКПО ${app.okpo}` : ''}</div>
          <div>Руководитель: {app.director}, {app.phone}, {app.email}</div>
          {app.about && <div>О заведении: {app.about}</div>}
          <div>Банк: {app.bank ? bankLine(app.bank) : 'не указан'}</div>
          {app.status === 'rejected' && <div className="text-red-700">Отклонена: {app.rejectReason}</div>}
          <div className="flex flex-wrap gap-2">
            {shopDocs(app.kind).map((d) => (
              <div key={d.kind} className="w-24 text-xs">
                {photos?.[d.kind] ? <a href={photos[d.kind]} target="_blank" rel="noreferrer"><img src={photos[d.kind]} alt={d.title} className="w-24 h-24 object-cover rounded-lg" /></a> : <div className="w-24 h-24 rounded-lg bg-neutral-200 flex items-center justify-center text-center">{photos ? 'нет' : '…'}</div>}
                {d.title.split(' (')[0]}
              </div>
            ))}
          </div>
          {app.status === 'pending' && (
            <div className="flex flex-wrap gap-2 items-center">
              <button className={btnDark} onClick={approve}>Одобрить</button>
              <input className="border border-neutral-300 rounded-lg px-2 py-1" placeholder="Причина отказа" value={reason} onChange={(e) => setReason(e.target.value)} />
              <button className={btn} onClick={reject}>Отклонить</button>
            </div>
          )}
          {msg && <div className="text-red-700">{msg}</div>}
        </div>
      )}
    </div>
  );
};

/** Cafes and shops that registered on the site: customers see one only after the owner approves it. */
export const ShopApprovals: React.FC = () => {
  const [shops, setShops] = useState<Shop[]>([]);
  const [error, setError] = useState('');
  const [sums, setSums] = useState<Record<string, number>>({});
  const [apps, setApps] = useState<ShopApplication[]>([]);
  const [payouts, setPayouts] = useState<ShopPayout[]>([]);
  useEffect(() => watchShopPayouts(null, setPayouts, () => setError('Не удалось загрузить выплаты')), []);
  useEffect(() => watchShopApplications(setApps, () => setError('Не удалось загрузить заявки')), []);
  useEffect(() => watchDelivered(setSums, () => setError('Не удалось загрузить суммы')), []);
  useEffect(() => watchAllShops(setShops, () => setError('Не удалось загрузить заведения')), []);
  const toggle = (s: Shop) => {
    const waiting = apps.find((a) => a.uid === s.id && a.status === 'pending');
    (waiting && !s.approved ? approveShopApplication(s.id) : setShopApproved(s.id, !s.approved)).catch(() => setError('Не удалось сохранить'));
  };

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
            {payouts.filter((p) => p.shopId === s.id && p.status === 'pending').map((p) => (
              <div key={p.id} className="mt-1 rounded-lg bg-amber-50 border border-amber-200 p-2 flex items-center justify-between gap-2">
                <span>Просит выплату: <b>{som(p.amountSom)}</b></span>
                <span className="flex gap-1">
                  <button className={btnDark} onClick={() => window.confirm(`Вы перевели ${p.amountSom} сом заведению «${s.name}»?`) && settleShopPayout(p.id, 'paid').catch(() => setError('Не удалось сохранить'))}>Выплачено</button>
                  <button className={btn} onClick={() => settleShopPayout(p.id, 'rejected').catch(() => setError('Не удалось сохранить'))}>Отказать</button>
                </span>
              </div>
            ))}
            {apps.find((a) => a.uid === s.id) && <ApplicationBox app={apps.find((a) => a.uid === s.id)!} shop={s} />}
          </div>
          <button className={s.approved ? btn : btnDark} onClick={() => toggle(s)}>{s.approved ? 'Скрыть' : 'Одобрить'}</button>
        </div>
      ))}
    </div>
  );
};
