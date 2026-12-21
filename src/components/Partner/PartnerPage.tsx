import React, { useEffect, useRef, useState } from 'react';
import { User, signOut } from 'firebase/auth';
import { auth } from '../../firebase';
import { ShopClients } from './ShopClients';
import { ShopReports } from './ShopReports';
import { ShopMoney } from './ShopMoney';
import { ShopStaffTab } from './ShopStaffTab';
import { ShopOffers, ShopReviews } from './ShopOffers';
import { MenuExtras } from './ShopMenuExtras';
import { ShopSchedule } from './ShopSchedule';
import { btn, btnDark, btnRed, card, fmt, input, som } from '../Dispatcher/panelUi';
import { ShopRole, saveMenuOnly, MenuItem, Shop, ShopForm, ShopKind, ShopOrder, saveShop, setOrderStatus, takeFromStock, watchMyRating, watchMyShop, watchShopOrders, watchShopReviews } from '../../services/shopService';

const KINDS: [ShopKind, string][] = [['Из кафе', 'Кафе или ресторан'], ['Продукты', 'Продуктовый магазин'], ['Аптека', 'Аптека']];
const CITIES = ['Бишкек', 'Кант', 'Ош', 'Чолпон-Ата', 'Каракол', 'Джалал-Абад', 'Талас', 'Нарын', 'Баткен'];
const EMPTY: ShopForm = { name: '', kind: 'Из кафе', city: 'Бишкек', address: '', phone: '+996 ', hours: '09:00–22:00', active: true, menu: [] };
const STATUS: Record<ShopOrder['status'], string> = {
  new: 'Новый', accepted: 'Принят', cooking: 'Готовится', ready: 'Готов, ждёт курьера', onway: 'В пути', delivered: 'Доставлен', rejected: 'Отклонён', cancelled: 'Отменён клиентом'
};
const MINUTES = [10, 20, 30, 45, 60];
const TILE: Record<string, string> = {
  new: 'bg-amber-50 border-amber-400', accepted: 'bg-blue-50 border-blue-300', cooking: 'bg-blue-50 border-blue-300', ready: 'bg-emerald-50 border-emerald-400',
  onway: 'bg-violet-50 border-violet-300', delivered: 'bg-white border-neutral-200 opacity-70', rejected: 'bg-white border-neutral-200 opacity-60', cancelled: 'bg-white border-neutral-200 opacity-60'
};
const REASONS = ['Нет блюда', 'Много заказов', 'Закрываемся'];
const isToday = (t: number) => new Date(t).toDateString() === new Date().toDateString();

/** loud: nobody took the order for 3 minutes, so the signal is lower, longer and louder. */
const beep = (loud = false) => {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = loud ? 1 : 0.4;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = loud ? 'square' : 'sine';
    osc.frequency.value = loud ? 660 : 880;
    osc.start();
    osc.stop(ctx.currentTime + (loud ? 1 : 0.4));
  } catch { /* sound is optional */ }
};

/** A plain receipt in a new window: for the kitchen or the courier. */
const printReceipt = (o: { number: string; customer: string; items: string; totalSom: number; createdAt: number }, shopName: string) => {
  const w = window.open('', '_blank', 'width=360,height=520');
  if (!w) return;
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
  w.document.write(`<title>Заказ ${esc(o.number)}</title><body style="font:14px monospace;width:300px"><b>${esc(shopName)}</b><br>Заказ №${esc(o.number)}<br>${new Date(o.createdAt).toLocaleString('ru-RU')}<br>Клиент: ${esc(o.customer)}<hr>${o.items.split(', ').map(esc).join('<br>')}<hr><b>Итого: ${o.totalSom} сом</b></body>`);
  w.document.close();
  w.focus();
  w.print();
};

/** venueId and role are set when the signed-in person is a cook or a cashier of somebody else's venue. */
interface Props { authUser: User | null; onGoogleLogin: () => void; onExit: () => void; venueId?: string; role?: ShopRole }

export const PartnerPage: React.FC<Props> = ({ authUser, onGoogleLogin, onExit, venueId, role }) => {
  const signedIn = authUser && !authUser.isAnonymous ? authUser.uid : null;
  /** The venue whose data this page shows: the person's own, or the one they work for. */
  const uid = venueId || signedIn;
  const staff = !!venueId;
  const [shop, setShop] = useState<Shop | null | undefined>(undefined);
  const [form, setForm] = useState<ShopForm>(EMPTY);
  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [tab, setTab] = useState<'orders' | 'menu' | 'clients' | 'reports' | 'money' | 'promos' | 'reviews' | 'staff' | 'data'>('orders');
  const [message, setMessage] = useState('');
  const [rating, setRating] = useState<[number, number]>([0, 0]);
  /** The order being rejected: its reason is chosen first. */
  const [rejecting, setRejecting] = useState<string | null>(null);
  /** The cooking time chosen on each new order's tile; 20 minutes until the venue picks another. */
  const [pickMin, setPickMin] = useState<Record<string, number>>({});
  /** Ticks so the waiting and cooking times stay current. */
  const [now, setNow] = useState(Date.now());
  /** Reviews with text that the venue has not answered yet. */
  const [toAnswer, setToAnswer] = useState(0);
  const filled = useRef(false);

  useEffect(() => {
    filled.current = false;
    setShop(undefined);
    setForm(EMPTY);
    setOrders([]);
    if (!uid) return;
    const fail = () => setMessage('Нет связи с базой. Обновите страницу.');
    const stopShop = watchMyShop(uid, (s) => {
      setShop(s);
      if (s && !filled.current) { filled.current = true; setForm(s); }
    }, fail);
    const stopOrders = watchShopOrders(uid, setOrders, fail);
    const stopRating = watchMyRating(uid, (average, count) => setRating([average, count]));
    const stopReviews = staff && role === 'cook' ? () => {} : watchShopReviews(uid, (l) => setToAnswer(l.filter((r) => r.comment && !r.reply).length), () => {});
    return () => { stopShop(); stopOrders(); stopRating(); stopReviews(); };
  }, [uid]);

  // Rings until every new order is accepted or refused.
  const waiting = orders.some((o) => o.status === 'new');
  useEffect(() => {
    if (!waiting) return;
    const ring = () => {
      const oldest = Math.min(...orders.filter((o) => o.status === 'new').map((o) => o.createdAt));
      beep(Date.now() - oldest > 180_000);
    };
    ring();
    const id = window.setInterval(ring, 4000);
    return () => window.clearInterval(id);
  }, [waiting, orders]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);
  const minutesSince = (t: number) => Math.max(0, Math.floor((now - t) / 60000));
  // New orders first, so none hides under the old ones.
  const sorted = [...orders].sort((a, b) => Number(b.status === 'new') - Number(a.status === 'new'));

  const set = (patch: Partial<ShopForm>) => { setForm((f) => ({ ...f, ...patch })); setMessage(''); };
  const setItem = (i: number, patch: Partial<MenuItem>) => set({ menu: form.menu.map((m, n) => (n === i ? { ...m, ...patch } : m)) });

  const save = async (next: ShopForm = form) => {
    if (!uid) return;
    if (next.name.trim().length < 2) return setMessage('Напишите название');
    if (next.address.trim().length < 3) return setMessage('Напишите адрес');
    if (next.phone.replace(/\D/g, '').length < 9) return setMessage('Напишите телефон');
    if (next.menu.some((m) => m.name.trim() && m.qty === undefined)) return setMessage('Укажите количество у каждой позиции меню');
    try {
      if (staff) await saveMenuOnly(uid, next.menu); else await saveShop(uid, next, shop ?? null);
      setMessage('Сохранено');
    } catch {
      setMessage('Не удалось сохранить. Проверьте интернет и попробуйте ещё раз.');
    }
  };

  const act = async (o: ShopOrder, status: ShopOrder['status'], extra: { readyMin?: number; reason?: string; keepStart?: boolean } = {}) => {
    try {
      await setOrderStatus(o.id, status, extra);
      setRejecting(null);
      if ((status === 'accepted' || (status === 'cooking' && o.status === 'new')) && uid && shop) {
        filled.current = false; // the new stock is read back into the form
        await takeFromStock(uid, shop.menu, o.items);
      }
    } catch { setMessage('Не удалось изменить заказ'); }
  };

  const markPlace = () => {
    if (!navigator.geolocation) return setMessage('Этот браузер не определяет место');
    navigator.geolocation.getCurrentPosition(
      (pos) => { set({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setMessage('Место отмечено. Нажмите «Сохранить».'); },
      () => setMessage('Не удалось определить место: разрешите доступ к местоположению'),
      { enableHighAccuracy: true, timeout: 15000 }
    );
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
      <button className={btn} onClick={markPlace}>{form.lat === undefined ? 'Отметить место (я сейчас в заведении)' : 'Место отмечено ✓ (отметить заново)'}</button>
      {form.lat === undefined && <p className="text-xs text-amber-800">Без этого курьер не увидит дорогу к вам на карте.</p>}
      <label className="block text-sm font-semibold">Телефон<input className={input} maxLength={20} inputMode="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} /></label>
      <ShopSchedule form={form} onChange={set} />
      <label className="block text-sm font-semibold">Часы работы (текстом, для клиентов)<input className={input} maxLength={30} value={form.hours} onChange={(e) => set({ hours: e.target.value })} /></label>
      <button className={btnDark} onClick={() => save()}>{shop ? 'Сохранить' : 'Отправить на проверку'}</button>
    </div>
  );

  return (
    <div className="max-w-lg mx-auto space-y-3">
      <div className="flex items-center justify-between">
        <button className={btn} onClick={onExit}>← На главную</button>
        {signedIn && <button className={btn} onClick={() => signOut(auth)}>Выйти</button>}
      </div>
      <h1 className="text-xl font-black">{shop?.name || 'Кафе и магазинам'}</h1>
      {rating[1] > 0 && <p className="text-sm font-semibold">★ {rating[0].toFixed(1)} · оценок: {rating[1]}</p>}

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
          {!staff && <button className={form.active ? btnDark : btnRed} onClick={() => { const next = { ...form, active: !form.active }; setForm(next); save(next); }}>
            {form.active ? 'Открыто: принимаем заказы' : 'Закрыто: заказы не принимаем'}
          </button>}
          {!staff && form.active && (
            (form.pausedUntil || 0) > now
              ? <button className={btnRed} onClick={() => { const next = { ...form, pausedUntil: 0 }; setForm(next); save(next); }}>Перерыв до {new Date(form.pausedUntil || 0).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}. Открыть сейчас</button>
              : <button className={btn} onClick={() => { const next = { ...form, pausedUntil: Date.now() + 3_600_000 }; setForm(next); save(next); }}>Закрыть на 1 час</button>
          )}
          <div className="flex flex-wrap gap-2">
            {([['orders', 'Заказы'], ['menu', 'Меню'], ['clients', 'Клиенты'], ['reports', 'Отчёты'], ['money', 'Выплаты'], ['promos', 'Акции'], ['reviews', 'Отзывы'], ['staff', 'Сотрудники'], ['data', 'Данные']] as const).filter(([id]) => !role || (role === 'cook' ? ['orders', 'menu'] : ['orders', 'clients', 'reports', 'reviews']).includes(id)).map(([id, label]) => (
              <button key={id} className={tab === id ? btnDark : btn} onClick={() => setTab(id)}>{label}{id === 'reviews' && toAnswer > 0 ? ` · ${toAnswer}` : ''}</button>
            ))}
          </div>

          {tab === 'orders' && (
            <>
              <div className={`${card} flex justify-between text-sm`}><span>Доставлено, к выплате вам</span><b>{som(orders.filter((o) => o.status === 'delivered').reduce((sum, o) => sum + o.totalSom, 0))}</b></div>
              <p className="text-sm text-neutral-500">Сегодня заказов: {orders.filter((o) => isToday(o.createdAt)).length}, доставлено: {orders.filter((o) => isToday(o.createdAt) && o.status === 'delivered').length}</p>
              {orders.length === 0 && <p className="text-sm text-neutral-500">Заказов пока нет. Держите эту страницу открытой: при новом заказе прозвучит сигнал.</p>}
              <div className="flex flex-wrap gap-2 text-sm">
                {([['Новые', ['new']], ['Готовятся', ['accepted', 'cooking']], ['Ждут курьера', ['ready']]] as const).map(([label, st]) => (
                  <span key={label} className="px-3 py-1 rounded-full border border-neutral-300 bg-white">{label} · {orders.filter((o) => (st as readonly string[]).includes(o.status)).length}</span>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
              {sorted.map((o) => (
                <div key={o.id} className={`rounded-2xl border-2 p-3 space-y-2 ${TILE[o.status] || 'bg-white border-neutral-200'}`}>
                  <div className="flex justify-between items-start gap-2">
                    <b className="text-base">№ {o.number}{o.customer && ` · ${o.customer}`}</b>
                    <span className={`text-xs font-semibold whitespace-nowrap ${o.status === 'new' && minutesSince(o.createdAt) >= 3 ? 'text-red-700' : 'text-neutral-600'}`}>
                      {o.status === 'new' ? `ждёт ${minutesSince(o.createdAt)} мин` : fmt(o.createdAt)}
                    </span>
                  </div>
                  <ul className="text-sm">{o.items.split(', ').map((line) => <li key={line}>{line.replace(/ ×(\d+)$/, ' — $1 шт.')}</li>)}</ul>
                  <div className="flex justify-between text-sm"><b>{som(o.totalSom)}</b><span className="text-neutral-600">{STATUS[o.status]}</span></div>
                  {['new', 'accepted', 'cooking', 'ready'].includes(o.status) && <p className="text-xs text-neutral-500">Курьер назовёт номер {o.number}</p>}
                  {o.status === 'new' && (
                    <div>
                      <p className="text-xs text-neutral-600 mb-1">Будет готово через</p>
                      <div className="flex flex-wrap gap-1">
                        {MINUTES.map((m) => (
                          <button key={m} aria-pressed={(pickMin[o.id] ?? 20) === m} onClick={() => setPickMin({ ...pickMin, [o.id]: m })}
                            className={`px-3 py-1 rounded-full text-sm border ${(pickMin[o.id] ?? 20) === m ? 'bg-teal-600 border-teal-600 text-white' : 'border-neutral-300 bg-white'}`}>{m === 60 ? '1 час' : `${m} мин`}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  {o.status === 'cooking' && o.readyMin > 0 && o.cookingAt > 0 && (
                    <div>
                      <p className={`text-sm font-semibold ${minutesSince(o.cookingAt) > o.readyMin ? 'text-red-700' : ''}`}>
                        {minutesSince(o.cookingAt) > o.readyMin ? `Опаздывает на ${minutesSince(o.cookingAt) - o.readyMin} мин` : `Осталось ${o.readyMin - minutesSince(o.cookingAt)} мин`}
                        <span className="font-normal text-neutral-500"> · обещали {o.readyMin} мин</span>
                      </p>
                      <div className="h-2 rounded-full bg-white/70"><div className={`h-2 rounded-full ${minutesSince(o.cookingAt) > o.readyMin ? 'bg-red-600' : 'bg-teal-600'}`} style={{ width: `${Math.min(100, (minutesSince(o.cookingAt) / o.readyMin) * 100)}%` }} /></div>
                    </div>
                  )}
                  {o.status === 'rejected' && o.reason && <p className="text-sm text-neutral-500">Причина: {o.reason}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button className={btn} onClick={() => printReceipt(o, shop?.name || '')}>Печать</button>
                    {o.status === 'new' && <button className={btnDark} onClick={() => act(o, 'cooking', { readyMin: pickMin[o.id] ?? 20 })}>Принять · {pickMin[o.id] === 60 ? '1 час' : `${pickMin[o.id] ?? 20} мин`}</button>}
                    {o.status === 'new' && rejecting !== o.id && <button className={btnRed} onClick={() => setRejecting(o.id)}>Нет блюда или отклонить</button>}
                    {o.status === 'new' && rejecting === o.id && REASONS.map((r) => <button key={r} className={btnRed} onClick={() => act(o, 'rejected', { reason: r })}>{r}</button>)}
                    {o.status === 'accepted' && <span className="text-sm self-center">Готовить, минут:</span>}
                    {o.status === 'accepted' && MINUTES.map((m) => <button key={m} className={btn} onClick={() => act(o, 'cooking', { readyMin: m })}>{m}</button>)}
                    {o.status === 'cooking' && <button className={btnDark} onClick={() => act(o, 'ready')}>Готово</button>}
                    {o.status === 'cooking' && [5, 10].map((m) => <button key={m} className={btn} onClick={() => act(o, 'cooking', { readyMin: Math.min(180, o.readyMin + m), keepStart: true })}>+{m} мин</button>)}
                    {o.status === 'ready' && <button className={btn} onClick={() => act(o, 'onway')}>Отдал курьеру</button>}
                  </div>
                </div>
              ))}
              </div>
            </>
          )}

          {tab === 'menu' && (
            <div className={`${card} space-y-2`}>
              <div className="flex gap-2 text-xs text-neutral-500"><span className="flex-1">Название</span><span className="w-20">Цена, сом</span><span className="w-16">Сколько</span><span className="w-10" /></div>
              {form.menu.map((m, i) => (
                <React.Fragment key={i}>
                <div className="flex gap-2">
                  <input className={`${input} flex-1 min-w-0`} placeholder="Блюдо или товар" maxLength={40} value={m.name} onChange={(e) => setItem(i, { name: e.target.value })} />
                  <input className={`${input} !w-20 shrink-0`} placeholder="сом" inputMode="numeric" value={m.price || ''} onChange={(e) => setItem(i, { price: Number(e.target.value.replace(/\D/g, '').slice(0, 6)) })} />
                  <input className={`${input} !w-16 shrink-0 ${m.qty === 0 ? '!border-red-400' : ''}`} placeholder="кол-во" aria-label="Количество" inputMode="numeric" value={m.qty ?? ''} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); setItem(i, { qty: v === '' ? undefined : Number(v) }); }} />
                  {m.name.trim() && (m.qty === 0
                    ? <button className={btn} onClick={() => { const next = { ...form, menu: form.menu.map((x, n) => (n === i ? { ...x, qty: x.was || 10, was: undefined } : x)) }; setForm(next); save(next); }}>Вернуть</button>
                    : <button className={btn} onClick={() => { const next = { ...form, menu: form.menu.map((x, n) => (n === i ? { ...x, was: x.qty, qty: 0 } : x)) }; setForm(next); save(next); }}>Закончилось</button>)}
                  <button className={btnRed} aria-label="Удалить" onClick={() => set({ menu: form.menu.filter((_, n) => n !== i) })}>✕</button>
                </div>
                {m.name.trim() && <MenuExtras item={m} photosTotal={form.menu.filter((x) => x.photo).length} onChange={(p) => setItem(i, p)} />}
                </React.Fragment>
              ))}
              {form.menu.length < 150 && <button className={btn} onClick={() => set({ menu: [...form.menu, { name: '', price: 0 }] })}>+ Добавить</button>}
              <div><button className={btnDark} onClick={() => save()}>Сохранить меню</button></div>
            </div>
          )}

          {tab === 'clients' && <ShopClients orders={orders} />}
          {tab === 'reports' && <ShopReports orders={orders} />}
          {tab === 'money' && !staff && uid && <ShopMoney shopId={uid} orders={orders} />}
          {tab === 'staff' && !staff && uid && <ShopStaffTab shopId={uid} />}
          {tab === 'promos' && <ShopOffers form={form} onChange={set} onSave={() => save()} saved={message} />}
          {tab === 'reviews' && uid && <ShopReviews uid={uid} />}
          {tab === 'data' && dataForm}
        </>
      )}
      {message && <p className="text-sm font-semibold" role="status">{message}</p>}
    </div>
  );
};
