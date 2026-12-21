import React, { useEffect, useState } from 'react';
import { btn, btnDark, card, input } from '../Dispatcher/panelUi';
import { ShopForm, ShopReview, replyToReview, watchShopReviews } from '../../services/shopService';

const num = (v: string, max: number) => Math.min(max, Number(v.replace(/\D/g, '').slice(0, 2)) || 0);

/** Two offers the app gives to this venue's customers: come back after a month, and every Nth order. */
export const ShopOffers: React.FC<{ form: ShopForm; onChange: (p: Partial<ShopForm>) => void; onSave: () => void; saved: string }> = ({ form, onChange, onSave, saved }) => (
  <div className="space-y-3">
    <div className={`${card} space-y-2`}>
      <div className="font-bold">Мы скучали</div>
      <p className="text-sm text-neutral-600">Скидка клиенту, который не заказывал у вас больше 30 дней. 0 значит выключено.</p>
      <label className="text-sm block">Скидка, % (до 50)
        <input className={input} inputMode="numeric" value={form.comebackPercent || ''} placeholder="0" onChange={(e) => onChange({ comebackPercent: num(e.target.value, 50) })} />
      </label>
    </div>
    <div className={`${card} space-y-2`}>
      <div className="font-bold">Постоянным клиентам</div>
      <p className="text-sm text-neutral-600">Каждый N-й заказ клиента идёт со скидкой.</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-sm block">Каждый какой заказ (0: выкл.)
          <input className={input} inputMode="numeric" value={form.loyaltyEvery || ''} placeholder="0" onChange={(e) => onChange({ loyaltyEvery: num(e.target.value, 50) })} />
        </label>
        <label className="text-sm block">Скидка, % (до 50)
          <input className={input} inputMode="numeric" value={form.loyaltyPercent || ''} placeholder="0" onChange={(e) => onChange({ loyaltyPercent: num(e.target.value, 50) })} />
        </label>
      </div>
    </div>
    <p className="text-xs text-neutral-500">Скидку платит заведение: она вычитается из суммы блюд, которую вы получаете. Если сработают обе акции, берётся большая, они не складываются. Клиент видит скидку в корзине.</p>
    <button className={btnDark} onClick={onSave}>Сохранить</button>
    {saved && <p className="text-sm text-neutral-600">{saved}</p>}
  </div>
);

const Stars: React.FC<{ n: number }> = ({ n }) => <span className="text-amber-500" aria-label={`${n} из 5`}>{'★'.repeat(n)}<span className="text-neutral-300">{'★'.repeat(5 - n)}</span></span>;

/** Customers' marks and short reviews; the venue may answer each review once. */
export const ShopReviews: React.FC<{ uid: string }> = ({ uid }) => {
  const [list, setList] = useState<ShopReview[]>([]);
  const [text, setText] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  useEffect(() => watchShopReviews(uid, setList, () => setMsg('Не удалось загрузить отзывы.')), [uid]);
  const avg = list.length ? list.reduce((s, r) => s + r.stars, 0) / list.length : 0;
  const ago = (t: number) => { const d = Math.floor((Date.now() - t) / 86_400_000); return d <= 0 ? 'сегодня' : d === 1 ? 'вчера' : `${d} дн. назад`; };
  return (
    <div className="space-y-3">
      <div className={`${card} !p-3`}><span className="text-xl font-black">{list.length ? avg.toFixed(1) : '—'}</span> <span className="text-sm text-neutral-500">средняя оценка · оценок: {list.length}</span></div>
      {msg && <p className="text-sm text-red-700">{msg}</p>}
      {list.length === 0 && <p className="text-sm text-neutral-500">Отзывы появятся после первых доставленных заказов.</p>}
      {list.map((r) => (
        <div key={r.id} className={`${card} !p-3 text-sm space-y-1`}>
          <div><Stars n={r.stars} /> <span className="text-neutral-500">{r.name ? `${r.name} · ` : ''}{r.createdAt ? ago(r.createdAt) : ''}</span></div>
          {r.comment && <div>{r.comment}</div>}
          {r.reply && <div className="rounded-lg bg-neutral-50 p-2"><span className="text-xs text-neutral-500">Ваш ответ</span><div>{r.reply}</div></div>}
          {r.comment && !r.reply && (
            <div className="flex gap-2">
              <input className={`${input} flex-1`} maxLength={300} placeholder="Ответить" value={text[r.id] || ''} onChange={(e) => setText({ ...text, [r.id]: e.target.value })} />
              <button className={btn} disabled={!(text[r.id] || '').trim()} onClick={() => replyToReview(r.id, text[r.id]).catch(() => setMsg('Не удалось отправить ответ.'))}>Ответить</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
