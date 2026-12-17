import React, { useEffect, useRef, useState } from 'react';
import { User, signOut } from 'firebase/auth';
import { auth } from '../../firebase';
import { btn, btnDark, btnRed, card, fmt, input, som } from '../Dispatcher/panelUi';
import { MenuItem, Shop, ShopForm, ShopKind, ShopOrder, saveShop, setOrderStatus, takeFromStock, watchMyShop, watchShopOrders } from '../../services/shopService';

const KINDS: [ShopKind, string][] = [['Из кафе', 'Кафе или ресторан'], ['Продукты', 'Продуктовый магазин'], ['Аптека', 'Аптека']];
const CITIES = ['Бишкек', 'Кант', 'Ош', 'Чолпон-Ата', 'Каракол', 'Джалал-Абад', 'Талас', 'Нарын', 'Баткен'];
const EMPTY: ShopForm = { name: '', kind: 'Из кафе', city: 'Бишкек', address: '', phone: '+996 ', hours: '09:00–22:00', active: true, menu: [] };
const STATUS: Record<ShopOrder['status'], string> = {
  new: 'Новый', accepted: 'Принят', cooking: 'Готовится', ready: 'Готов, ждёт курьера', onway: 'В пути', delivered: 'Доставлен', rejected: 'Отклонён', cancelled: 'Отменён клиентом'
};
const MINUTES = [10, 20, 30, 45];
const REASONS = ['Нет блюда', 'Много заказов', 'Закрываемся'];
const isToday = (t: number) => new Date(t).toDateString() === new Date().toDateString();

const beep = () => {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.connect(ctx.destination);
    osc.frequency.value = 880;
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch { /* sound is optional */ }
};

interface Props { authUser: User | null; onGoogleLogin: () => void; onExit: () => void }

export const PartnerPage: React.FC<Props> = ({ authUser, onGoogleLogin, onExit }) => {
  const uid = authUser && !authUser.isAnonymous ? authUser.uid : null;
  const [shop, setShop] = useState<Shop | null | undefined>(undefined);
  const [form, setForm] = useState<ShopForm>(EMPTY);
  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [tab, setTab] = useState<'orders' | 'menu' | 'data'>('orders');
  const [message, setMessage] = useState('');
  /** The order being rejected: its reason is chosen first. */
  const [rejecting, setRejecting] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const filled = useRef(false);

  useEffect(() => {
    filled.current = false;
    seen.current = null;
    setShop(undefined);
    setForm(EMPTY);
    setOrders([]);
    if (!uid) return;
    const fail = () => setMessage('Нет связи с базой. Обновите страницу.');
    const stopShop = watchMyShop(uid, (s) => {
      setShop(s);
      if (s && !filled.current) { filled.current = true; setForm(s); }
    }, fail);
    const stopOrders = watchShopOrders(uid, (list) => {
      // A new order after the page is open: a sound, so it is not missed.
      if (seen.current && list.some((o) => o.status === 'new' && !seen.current!.has(o.id))) beep();
      seen.current = new Set(list.map((o) => o.id));
      setOrders(list);
    }, fail);
    return () => { stopShop(); stopOrders(); };
  }, [uid]);

  const set = (patch: Partial<ShopForm>) => { setForm((f) => ({ ...f, ...patch })); setMessage(''); };
  const setItem = (i: number, patch: Partial<MenuItem>) => set({ menu: form.menu.map((m, n) => (n === i ? { ...m, ...patch } : m)) });

  const save = async (next: ShopForm = form) => {
    if (!uid) return;
    if (next.name.trim().length < 2) return setMessage('Напишите название');
    if (next.address.trim().length < 3) return setMessage('Напишите адрес');
    if (next.phone.replace(/\D/g, '').length < 9) return setMessage('Напишите телефон');
    if (next.menu.some((m) => m.name.trim() && m.qty === undefined)) return setMessage('Укажите количество у каждой позиции меню');
    try {
      await saveShop(uid, next, shop ?? null);
      setMessage('Сохранено');
    } catch {
      setMessage('Не удалось сохранить. Проверьте интернет и попробуйте ещё раз.');
    }
  };

  const act = async (o: ShopOrder, status: ShopOrder['status'], extra: { readyMin?: number; reason?: string } = {}) => {
    try {
      await setOrderStatus(o.id, status, extra);
      setRejecting(null);
      if (status === 'accepted' && uid && shop) {
        filled.current = false; // the new stock is read back into the form
        await takeFromStock(uid, shop.menu, o.items);
      }
    } catch { setMessage('Не удалось изменить заказ'); }
  };

  const dataForm = (
    <div className={`${card} space-y-3`}>
      <label className="block text-sm font-semibold">Название<input className={input} maxLength={60} value={form.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label className="block text-sm font-semibold">Что это
        <select className={input} value={form.kind} onChange={(e) => set({ kind: e.target.value as ShopKind })}>
          {KINDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label className="block text-sm font-semibold">Город
        <select className={input} value={form.city} onChange={(e) => set({ city: e.target.value })}>
          {CITIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <label className="block text-sm font-semibold">Адрес<input className={input} maxLength={80} value={form.address} onChange={(e) => set({ address: e.target.value })} /></label>
      <label className="block text-sm font-semibold">Телефон<input className={input} maxLength={20} inputMode="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} /></label>
      <label className="block text-sm font-semibold">Часы работы<input className={input} maxLength={30} value={form.hours} onChange={(e) => set({ hours: e.target.value })} /></label>
      <button className={btnDark} onClick={() => save()}>{shop ? 'Сохранить' : 'Отправить на проверку'}</button>
    </div>
  );

  return (
    <div className="max-w-lg mx-auto space-y-3">
      <div className="flex items-center justify-between">
        <button className={btn} onClick={onExit}>← На главную</button>
        {uid && <button className={btn} onClick={() => signOut(auth)}>Выйти</button>}
      </div>
      <h1 className="text-xl font-black">{shop?.name || 'Кафе и магазинам'}</h1>

      {!uid ? (
        <div className={`${card} space-y-3`}>
          <p className="text-sm text-neutral-600">Зарегистрируйте заведение, добавьте меню и принимайте заказы из приложения KG Taxi. Курьер заберёт заказ и отвезёт клиенту.</p>
          <button className={btnDark} onClick={onGoogleLogin}>Войти через Google</button>
        </div>
      ) : shop === undefined ? (
        <p className="text-sm text-neutral-500">Загрузка…</p>
      ) : shop === null ? (
        dataForm
      ) : (
        <>
          {!shop.approved && <p className="rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900 p-3">Заявка на проверке. Клиенты увидят заведение после одобрения. Меню можно заполнять уже сейчас.</p>}
          <button className={form.active ? btnDark : btnRed} onClick={() => { const next = { ...form, active: !form.active }; setForm(next); save(next); }}>
            {form.active ? 'Открыто: принимаем заказы' : 'Закрыто: заказы не принимаем'}
          </button>
          <div className="flex gap-2">
            {([['orders', 'Заказы'], ['menu', 'Меню'], ['data', 'Данные']] as const).map(([id, label]) => (
              <button key={id} className={tab === id ? btnDark : btn} onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>

          {tab === 'orders' && (
            <>
              <div className={`${card} flex justify-between text-sm`}><span>Доставлено, к выплате вам</span><b>{som(orders.filter((o) => o.status === 'delivered').reduce((sum, o) => sum + o.totalSom, 0))}</b></div>
              <p className="text-sm text-neutral-500">Сегодня заказов: {orders.filter((o) => isToday(o.createdAt)).length}, доставлено: {orders.filter((o) => isToday(o.createdAt) && o.status === 'delivered').length}</p>
              {orders.length === 0 && <p className="text-sm text-neutral-500">Заказов пока нет. Держите эту страницу открытой: при новом заказе прозвучит сигнал.</p>}
              {orders.map((o) => (
                <div key={o.id} className={`${card} space-y-2`}>
                  <div className="flex justify-between text-sm"><b>Код выдачи {o.number}{o.customer && ` · ${o.customer}`}</b><span className="text-neutral-500">{fmt(o.createdAt)}</span></div>
                  <ul>{o.items.split(', ').map((line) => <li key={line}>{line.replace(/ ×(\d+)$/, ' — $1 шт.')}</li>)}</ul>
                  <div className="flex justify-between text-sm"><b>{som(o.totalSom)}</b><span className={o.status === 'new' ? 'font-bold text-teal-700' : 'text-neutral-500'}>{STATUS[o.status]}</span></div>
                  {o.status === 'cooking' && o.readyMin > 0 && <p className="text-sm text-neutral-500">Будет готов примерно через {o.readyMin} мин после начала</p>}
                  {o.status === 'rejected' && o.reason && <p className="text-sm text-neutral-500">Причина: {o.reason}</p>}
                  <div className="flex flex-wrap gap-2">
                    {o.status === 'new' && <button className={btnDark} onClick={() => act(o, 'accepted')}>Принять</button>}
                    {o.status === 'new' && rejecting !== o.id && <button className={btnRed} onClick={() => setRejecting(o.id)}>Отклонить</button>}
                    {o.status === 'new' && rejecting === o.id && REASONS.map((r) => <button key={r} className={btnRed} onClick={() => act(o, 'rejected', { reason: r })}>{r}</button>)}
                    {o.status === 'accepted' && <span className="text-sm self-center">Готовить, минут:</span>}
                    {o.status === 'accepted' && MINUTES.map((m) => <button key={m} className={btn} onClick={() => act(o, 'cooking', { readyMin: m })}>{m}</button>)}
                    {o.status === 'cooking' && <button className={btnDark} onClick={() => act(o, 'ready')}>Готово</button>}
                    {o.status === 'ready' && <button className={btn} onClick={() => act(o, 'onway')}>Отдал курьеру</button>}
                  </div>
                </div>
              ))}
            </>
          )}

          {tab === 'menu' && (
            <div className={`${card} space-y-2`}>
              <div className="flex gap-2 text-xs text-neutral-500"><span className="flex-1">Название</span><span className="w-20">Цена, сом</span><span className="w-16">Сколько</span><span className="w-10" /></div>
              {form.menu.map((m, i) => (
                <div key={i} className="flex gap-2">
                  <input className={`${input} flex-1 min-w-0`} placeholder="Блюдо или товар" maxLength={40} value={m.name} onChange={(e) => setItem(i, { name: e.target.value })} />
                  <input className={`${input} !w-20 shrink-0`} placeholder="сом" inputMode="numeric" value={m.price || ''} onChange={(e) => setItem(i, { price: Number(e.target.value.replace(/\D/g, '').slice(0, 6)) })} />
                  <input className={`${input} !w-16 shrink-0 ${m.qty === 0 ? '!border-red-400' : ''}`} placeholder="кол-во" aria-label="Количество" inputMode="numeric" value={m.qty ?? ''} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); setItem(i, { qty: v === '' ? undefined : Number(v) }); }} />
                  <button className={btnRed} aria-label="Удалить" onClick={() => set({ menu: form.menu.filter((_, n) => n !== i) })}>✕</button>
                </div>
              ))}
              {form.menu.length < 150 && <button className={btn} onClick={() => set({ menu: [...form.menu, { name: '', price: 0 }] })}>+ Добавить</button>}
              <div><button className={btnDark} onClick={() => save()}>Сохранить меню</button></div>
            </div>
          )}

          {tab === 'data' && dataForm}
        </>
      )}
      {message && <p className="text-sm font-semibold" role="status">{message}</p>}
    </div>
  );
};
