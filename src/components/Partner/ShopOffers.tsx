import React, { useEffect, useState } from 'react';
import { btn, btnDark, card, input } from '../Dispatcher/panelUi';
import { ShopCombo, ShopForm, ShopPromo, ShopReview, replyToReview, watchShopReviews } from '../../services/shopService';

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
    <ShopPromos form={form} onChange={onChange} />
    <p className="text-xs text-neutral-500">Скидку платит заведение: она вычитается из суммы блюд, которую вы получаете. Если сработают обе акции, берётся большая, они не складываются. Клиент видит скидку в корзине.</p>
    <button className={btnDark} onClick={onSave}>Сохранить</button>
    {saved && <p className="text-sm text-neutral-600">{saved}</p>}
  </div>
);

/** Promo codes, combos and the smallest order. */
const ShopPromos: React.FC<{ form: ShopForm; onChange: (p: Partial<ShopForm>) => void }> = ({ form, onChange }) => {
  const promos = form.promos || [];
  const combos = form.combos || [];
  const names = form.menu.map((m) => m.name.trim()).filter(Boolean);
  const setPromo = (i: number, p: Partial<ShopPromo>) => onChange({ promos: promos.map((x, n) => (n === i ? { ...x, ...p } : x)) });
  const setCombo = (i: number, p: Partial<ShopCombo>) => onChange({ combos: combos.map((x, n) => (n === i ? { ...x, ...p } : x)) });
  const day = (t: number) => (t ? new Date(t).toISOString().slice(0, 10) : '');
  return (
    <>
      <div className={`${card} space-y-2`}>
        <div className="font-bold">Минимальный заказ</div>
        <label className="text-sm block">Сумма блюд, сом (0: без минимума)
          <input className={input} inputMode="numeric" value={form.minOrderSom || ''} placeholder="0" onChange={(e) => onChange({ minOrderSom: Math.min(5000, Number(e.target.value.replace(/\D/g, '').slice(0, 4)) || 0) })} />
        </label>
      </div>
      <div className={`${card} space-y-2`}>
        <div className="font-bold">Промокоды</div>
        <p className="text-sm text-neutral-600">Код для рекламы: клиент вводит его в корзине. Работает до выбранной даты, у клиента одна скидка за заказ (берётся большая).</p>
        {promos.map((p, i) => (
          <div key={i} className="grid grid-cols-[1fr_5rem_9rem_auto] gap-2 items-end">
            <label className="text-xs">Код<input className={input} maxLength={12} placeholder="LAGMAN10" value={p.code} onChange={(e) => setPromo(i, { code: e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase() })} /></label>
            <label className="text-xs">%<input className={input} inputMode="numeric" value={p.percent || ''} onChange={(e) => setPromo(i, { percent: num(e.target.value, 50) })} /></label>
            <label className="text-xs">До даты<input className={input} type="date" value={day(p.until)} onChange={(e) => setPromo(i, { until: e.target.value ? new Date(`${e.target.value}T23:59:59`).getTime() : 0 })} /></label>
            <button className={btn} aria-label="Убрать" onClick={() => onChange({ promos: promos.filter((_, n) => n !== i) })}>✕</button>
          </div>
        ))}
        {promos.length < 5 && <button className={btn} onClick={() => onChange({ promos: [...promos, { code: '', percent: 10, until: Date.now() + 30 * 86_400_000 }] })}>+ Промокод</button>}
      </div>
      <div className={`${card} space-y-2`}>
        <div className="font-bold">Комбо-наборы</div>
        <p className="text-sm text-neutral-600">Когда клиент берёт все эти блюда вместе, на них скидка. Блюда выберите из меню.</p>
        {combos.map((c, i) => (
          <div key={i} className="space-y-1 border-t border-neutral-100 pt-2">
            <div className="flex flex-wrap gap-1">
              {names.map((n) => (
                <button key={n} aria-pressed={c.names.includes(n)} onClick={() => setCombo(i, { names: c.names.includes(n) ? c.names.filter((x) => x !== n) : [...c.names, n].slice(0, 4) })}
                  className={`px-2 py-0.5 rounded-full border text-xs ${c.names.includes(n) ? 'bg-teal-600 border-teal-600 text-white' : 'border-neutral-300 bg-white'}`}>{n}</button>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <label className="text-xs">Скидка, %<input className={`${input} !w-24`} inputMode="numeric" value={c.percent || ''} onChange={(e) => setCombo(i, { percent: num(e.target.value, 50) })} /></label>
              <button className={btn} onClick={() => onChange({ combos: combos.filter((_, n) => n !== i) })}>Убрать набор</button>
            </div>
          </div>
        ))}
        {names.length < 2 && <p className="text-xs text-neutral-500">Сначала добавьте в меню хотя бы два блюда.</p>}
        {combos.length < 5 && names.length >= 2 && <button className={btn} onClick={() => onChange({ combos: [...combos, { names: [], percent: 15 }] })}>+ Набор</button>}
      </div>
    </>
  );
};

const Stars: React.FC<{ n: number }> = ({ n }) => <span className="text-amber-500" aria-label={`${n} из 5`}>{'★'.repeat(n)}<span className="text-neutral-300">{'★'.repeat(5 - n)}</span></span>;

/** Customers' marks and short reviews; the venue may answer each review once. */
export const ShopReviews: React.FC<{ uid: string }> = ({ uid }) => {
  const [list, setList] = useState<ShopReview[]>([]);
  const [text, setText] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const [show, setShow] = useState<'all' | 'low' | 'open'>('all');
  useEffect(() => watchShopReviews(uid, setList, () => setMsg('Не удалось загрузить отзывы.')), [uid]);
  const avg = list.length ? list.reduce((s, r) => s + r.stars, 0) / list.length : 0;
  const ago = (t: number) => { const d = Math.floor((Date.now() - t) / 86_400_000); return d <= 0 ? 'сегодня' : d === 1 ? 'вчера' : `${d} дн. назад`; };
  return (
    <div className="space-y-3">
      <div className={`${card} !p-3`}><span className="text-xl font-black">{list.length ? avg.toFixed(1) : '—'}</span> <span className="text-sm text-neutral-500">средняя оценка · оценок: {list.length}</span></div>
      {msg && <p className="text-sm text-red-700">{msg}</p>}
      <div className="flex flex-wrap gap-2 text-sm">
        {([['all', 'Все'], ['low', `Низкие (1–3) · ${list.filter((r) => r.stars <= 3).length}`], ['open', `Без ответа · ${list.filter((r) => r.comment && !r.reply).length}`]] as const).map(([id, label]) => (
          <button key={id} aria-pressed={show === id} onClick={() => setShow(id)} className={`px-3 py-1 rounded-full border ${show === id ? 'bg-teal-600 border-teal-600 text-white' : 'border-neutral-300 bg-white'}`}>{label}</button>
        ))}
      </div>
      {list.length === 0 && <p className="text-sm text-neutral-500">Отзывы появятся после первых доставленных заказов.</p>}
      {list.filter((r) => show === 'all' || (show === 'low' ? r.stars <= 3 : r.comment && !r.reply)).map((r) => (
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
