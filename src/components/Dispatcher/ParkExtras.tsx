/** The park cabinet's extra sections: reports, cars, driver quality, chat with the owner, weekly goal. */
import React, { useEffect, useState } from 'react';
import { AppRide, DocDate, DriverApplication, DriverLocation, DriverRow, PHOTO_TITLES, daysLeft, fetchPhotos, parkChecksApplication, watchParkApplications } from '../../services/ownerService';
import { ParkBank, ParkPayout, requestParkWithdrawal, settleParkPayout, watchParkBank, watchParkPayouts } from '../../services/parkJoinService';
import { requestParkPayout, watchPayoutOn } from '../../services/parkService';
import { ParkCar, ROLE_NOTES, ROLE_TITLES, StaffMember, addParkStaff, addRentPayment, deleteParkCar, rentOwed, removeParkStaff, saveParkCar, watchParkCars, watchParkStaff } from '../../services/parkTeamService';
import type { ParkRate } from '../../services/parkService';
import { ChatMessage, ParkBonus, saveParkBonus, sendParkChat, watchParkBonus, watchParkChat } from '../../services/parkChatService';
import { btn, btnDark, btnRed, card, Chips, fmt, input, Kpi, som } from './panelUi';

const DAY = 86_400_000;
const dayStart = (t: number) => new Date(t).setHours(0, 0, 0, 0);
/** Monday of this week. */
const weekStart = () => {
  const d = new Date(dayStart(Date.now()));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
};
const percentAt = (rates: ParkRate[], t: number) => rates.reduce((best, r) => (r.from <= t && r.from >= best.from ? r : best), { from: 0, percent: 0 }).percent;
/** Only trips made while the driver was in this park count as the park's. */
const inPark = (d: DriverRow | undefined, parkId: string, t: number) => !!d && d.parkSpans.some((s) => s.park === parkId && s.from <= t && (s.to === 0 || t < s.to));
const empty = (text: string) => <div className={`${card} text-sm text-neutral-500`}>{text}</div>;

type Rides = Record<string, AppRide[]>;

export const ParkReports: React.FC<{ parkId: string; drivers: DriverRow[]; rides: Rides; rates: ParkRate[]; money: boolean }> = ({ parkId, drivers, rides, rates, money }) => {
  const [days, setDays] = useState<'1' | '7' | '30'>('7');
  const n = Number(days);
  const from = dayStart(Date.now()) - (n - 1) * DAY;
  const done = drivers.flatMap((d) => (rides[d.uid] || []).filter((r) => r.status === 'COMPLETED' && r.createdAt >= from && inPark(d, parkId, r.createdAt)).map((r) => ({ ...r, uid: d.uid })));
  const share = (list: AppRide[]) => Math.round(list.reduce((s, r) => s + (r.priceSom * percentAt(rates, r.createdAt)) / 100, 0));
  const total = (list: AppRide[]) => list.reduce((s, r) => s + r.priceSom, 0);
  const bars = Array.from({ length: n }, (_, i) => {
    const day = dayStart(from + i * DAY + DAY / 2);
    return { day, sum: total(done.filter((r) => dayStart(r.createdAt) === day)) };
  });
  const top = Math.max(1, ...bars.map((b) => b.sum));
  const byDriver = drivers
    .map((d) => ({ d, list: done.filter((r) => r.uid === d.uid) }))
    .filter((x) => x.list.length)
    .sort((a, b) => total(b.list) - total(a.list));
  return (
    <div className="space-y-3">
      <Chips<'1' | '7' | '30'> items={[['1', 'Сегодня'], ['7', '7 дней'], ['30', '30 дней']]} value={days} onChange={setDays} />
      <div className="grid grid-cols-3 gap-2">
        <Kpi label="Поездок" value={done.length} note="выполненных" />
        <Kpi label="Сумма поездок" value={som(total(done))} note="" />
        {money && <Kpi label="Ваша доля" value={som(share(done))} note="примерно" />}
      </div>
      {n > 1 && (
        <div className={card}>
          <div className="text-sm font-bold mb-2">По дням, сом</div>
          <div className="flex items-end gap-1 h-32">
            {bars.map((b) => <div key={b.day} title={`${new Date(b.day).toLocaleDateString('ru-RU')}: ${som(b.sum)}`} className="flex-1 bg-teal-600 rounded-t" style={{ height: `${Math.max(2, (b.sum / top) * 100)}%` }} />)}
          </div>
          <div className="flex justify-between text-xs text-neutral-500 mt-1">
            <span>{new Date(from).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}</span><span>сегодня</span>
          </div>
        </div>
      )}
      <ParkTrips drivers={drivers} rides={rides} parkId={parkId} from={from} />
      {byDriver.length === 0 ? empty('За это время выполненных поездок нет.') : (
        <div className={card}>
          {byDriver.map(({ d, list }) => (
            <div key={d.uid} className="flex justify-between gap-2 py-2 border-b border-neutral-100 last:border-0 text-sm">
              <b>{d.name}</b>
              <span className="text-neutral-600 text-right">{list.length} поезд. • {som(total(list))}{money ? ` • вам ${som(share(list))}` : ''}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const DOCS: [DocDate, string][] = [['insuranceUntil', 'Страховка'], ['inspectionUntil', 'Техосмотр'], ['taxiLicenseUntil', 'Лицензия']];
const dateLine = (label: string, until: string) => {
  const left = daysLeft(until);
  return (
    <div className={`text-xs ${left !== null && left <= 14 ? 'text-red-700 font-semibold' : 'text-neutral-500'}`}>
      {label}: {left === null ? 'не указана' : left < 0 ? `закончилась ${until}` : left <= 14 ? `осталось дней: ${left}` : `до ${until}`}
    </div>
  );
};
const NO_CAR: Omit<ParkCar, 'id'> = { name: '', plate: '', year: 0, driverUid: '', rentPerDay: 0, rentFrom: 0, rentPaidSom: 0, insuranceUntil: '', inspectionUntil: '' };

export const ParkCars: React.FC<{ parkId: string; drivers: DriverRow[]; online: DriverLocation[]; docs: boolean; canEdit: boolean; registry: boolean; demo: boolean }> = ({ parkId, drivers, online, docs, canEdit, registry, demo }) => {
  const [cars, setCars] = useState<ParkCar[]>([]);
  const [edit, setEdit] = useState<{ id: string | null; car: Omit<ParkCar, 'id'> } | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!demo && registry) return watchParkCars(parkId, setCars, () => setMsg('Не удалось загрузить машины.'));
  }, [parkId, demo, registry]);
  const nameOf = (uid: string) => drivers.find((d) => d.uid === uid)?.name || 'водитель не найден';
  const set = (part: Partial<Omit<ParkCar, 'id'>>) => setEdit(edit && { ...edit, car: { ...edit.car, ...part } });
  const save = () => {
    const c = edit!.car;
    if (c.name.trim().length < 2) return setMsg('Напишите марку и модель.');
    if (c.plate.trim().length < 4) return setMsg('Напишите госномер.');
    if (c.rentPerDay > 0 && !c.driverUid) return setMsg('Аренда нужна, только если машину взял водитель.');
    // A new driver starts a new rent period from now.
    const old = cars.find((x) => x.id === edit!.id);
    const next = c.driverUid !== (old?.driverUid || '') ? { ...c, rentFrom: c.driverUid ? Date.now() : 0, rentPaidSom: 0 } : c;
    saveParkCar(parkId, edit!.id, next).then(() => { setEdit(null); setMsg('Сохранено'); }).catch(() => setMsg('Не сохранилось. Проверьте интернет.'));
  };
  const pay = (c: ParkCar) => {
    const typed = window.prompt(`Сколько сом принято за аренду от ${nameOf(c.driverUid)}?`, String(Math.max(0, rentOwed(c))));
    const n = Math.round(Number(typed));
    if (typed && n > 0) addRentPayment(c.id, c.rentPaidSom + n).then(() => setMsg('Оплата записана')).catch(() => setMsg('Не записалось.'));
  };
  const own = new Set(cars.map((c) => c.plate.replace(/\s/g, '').toUpperCase()));
  const rest = drivers.filter((d) => !own.has(d.plate.replace(/\s/g, '').toUpperCase()));
  return (
    <div className="space-y-3">
      {canEdit && !demo && !edit && <button className={btnDark} onClick={() => { setEdit({ id: null, car: NO_CAR }); setMsg(''); }}>+ Добавить машину парка</button>}
      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
      {edit && (
        <div className={`${card} space-y-2`}>
          <div className="font-bold">{edit.id ? 'Изменить машину' : 'Новая машина парка'}</div>
          <input className={input} placeholder="Марка и модель, например Toyota Camry" aria-label="Марка и модель" value={edit.car.name} onChange={(e) => set({ name: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <input className={input} placeholder="Госномер" aria-label="Госномер" value={edit.car.plate} onChange={(e) => set({ plate: e.target.value })} />
            <input className={input} inputMode="numeric" placeholder="Год" aria-label="Год" value={edit.car.year || ''} onChange={(e) => set({ year: Number(e.target.value.replace(/\D/g, '').slice(0, 4)) })} />
            <input className={input} placeholder="Страховка до ДД.ММ.ГГГГ" aria-label="Страховка до" value={edit.car.insuranceUntil} onChange={(e) => set({ insuranceUntil: e.target.value })} />
            <input className={input} placeholder="Техосмотр до ДД.ММ.ГГГГ" aria-label="Техосмотр до" value={edit.car.inspectionUntil} onChange={(e) => set({ inspectionUntil: e.target.value })} />
          </div>
          <select className={input} aria-label="Водитель" value={edit.car.driverUid} onChange={(e) => set({ driverUid: e.target.value, ...(e.target.value ? {} : { rentPerDay: 0 }) })}>
            <option value="">Машина свободна</option>
            {drivers.map((d) => <option key={d.uid} value={d.uid}>{d.name}</option>)}
          </select>
          {edit.car.driverUid && <input className={input} inputMode="numeric" placeholder="Аренда в день, сом (0: без аренды)" aria-label="Аренда в день" value={edit.car.rentPerDay || ''} onChange={(e) => set({ rentPerDay: Number(e.target.value.replace(/\D/g, '').slice(0, 6)) })} />}
          <div className="flex gap-2"><button className={btnDark} onClick={save}>Сохранить</button><button className={btn} onClick={() => setEdit(null)}>Отмена</button></div>
        </div>
      )}
      {cars.length > 0 && <div className="text-sm font-bold">Машины парка</div>}
      <div className="grid md:grid-cols-2 gap-3">
        {cars.map((c) => {
          const owed = rentOwed(c);
          return (
            <div key={c.id} className={card}>
              <div className="font-bold">{c.name}{c.year ? `, ${c.year}` : ''}</div>
              <div className="text-sm text-neutral-600">{c.plate}</div>
              <div className="text-xs text-neutral-500">{c.driverUid ? `У водителя: ${nameOf(c.driverUid)}` : 'Свободна'}</div>
              {dateLine('Страховка', c.insuranceUntil)}
              {dateLine('Техосмотр', c.inspectionUntil)}
              {c.driverUid && c.rentPerDay > 0 && (
                <div className={`text-sm mt-1 ${owed > 0 ? 'text-red-700 font-semibold' : 'text-emerald-700'}`}>
                  Аренда {som(c.rentPerDay)} в день • {owed > 0 ? `долг ${som(owed)}` : owed < 0 ? `оплачено вперёд ${som(-owed)}` : 'без долга'}
                </div>
              )}
              {canEdit && (
                <div className="flex flex-wrap gap-2 mt-2">
                  <button className={`${btn} !py-1`} onClick={() => { setEdit({ id: c.id, car: { ...c } }); setMsg(''); }}>Изменить</button>
                  {c.driverUid && c.rentPerDay > 0 && <button className={`${btn} !py-1`} onClick={() => pay(c)}>Принять оплату</button>}
                  <button className={`${btn} !py-1`} onClick={() => window.confirm(`Убрать машину ${c.name} ${c.plate}?`) && deleteParkCar(c.id).catch(() => setMsg('Не удалилось.'))}>Убрать</button>
                </div>
              )}
              {!canEdit && c.driverUid && c.rentPerDay > 0 && <button className={`${btn} !py-1 mt-2`} onClick={() => pay(c)}>Принять оплату</button>}
            </div>
          );
        })}
      </div>
      {rest.length > 0 && <div className="text-sm font-bold">Машины водителей</div>}
      {!cars.length && !rest.length && <div className={`${card} text-sm text-neutral-500`}>Машин пока нет.</div>}
      <div className="grid md:grid-cols-2 gap-3">
        {rest.map((d) => {
          const on = online.find((c) => c.id === d.uid);
          return (
            <div key={d.uid} className={card}>
              <div className="font-bold">{d.car || 'Машина не указана'}</div>
              <div className="text-sm text-neutral-600">{d.plate || 'без номера'}</div>
              <div className="text-xs text-neutral-500">Водитель: {d.name}</div>
              <div className={`text-xs font-semibold ${on ? 'text-emerald-700' : 'text-neutral-400'}`}>{on ? (on.busy ? '● на заказе' : '● на линии') : '● не в сети'}</div>
              {docs && DOCS.map(([field, label]) => <React.Fragment key={field}>{dateLine(label, d[field])}</React.Fragment>)}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** The director lets staff in by e-mail, each with a role that limits what they see. */
export const ParkStaff: React.FC<{ parkId: string; demo: boolean }> = ({ parkId, demo }) => {
  const [list, setList] = useState<StaffMember[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'dispatcher' | 'accountant'>('dispatcher');
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!demo) return watchParkStaff(parkId, setList, () => setMsg('Не удалось загрузить сотрудников.'));
  }, [parkId, demo]);
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const mail = email.trim().toLowerCase();
    if (!/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(mail)) return setMsg('Напишите почту сотрудника.');
    if (demo) return setMsg('Это пример: сотрудники не добавляются.');
    addParkStaff(parkId, mail, role).then(() => { setEmail(''); setMsg('Добавлен. Пусть войдёт на сайт этой почтой.'); }).catch(() => setMsg('Не получилось: эта почта уже занята другим парком или нет доступа.'));
  };
  return (
    <div className={`${card} space-y-3`}>
      <div className="font-bold">Сотрудники парка</div>
      <form className="space-y-2" onSubmit={add}>
        <input className={input} type="email" placeholder="Почта сотрудника" aria-label="Почта сотрудника" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Chips<'dispatcher' | 'accountant'> items={[['dispatcher', 'Диспетчер'], ['accountant', 'Бухгалтер']]} value={role} onChange={setRole} />
        <div className="text-xs text-neutral-500">{ROLE_NOTES[role]}.</div>
        <button className={`${btnDark} w-full`}>Добавить</button>
      </form>
      {msg && <div className="text-sm text-neutral-600">{msg}</div>}
      {list.length === 0 && <div className="text-sm text-neutral-500">Сотрудников пока нет. Вы входите как владелец парка.</div>}
      {list.map((m) => (
        <div key={m.email} className="flex justify-between items-center gap-2 border-t border-neutral-100 pt-2 text-sm">
          <div><div className="font-semibold">{m.email}</div><div className="text-xs text-neutral-500">{ROLE_TITLES[m.role]}</div></div>
          <button className={`${btn} !py-1`} onClick={() => window.confirm(`Закрыть доступ для ${m.email}?`) && removeParkStaff(m.email).catch(() => setMsg('Не удалилось.'))}>Убрать</button>
        </div>
      ))}
    </div>
  );
};

export const ParkQuality: React.FC<{ drivers: DriverRow[]; rides: Rides }> = ({ drivers, rides }) => {
  const from = Date.now() - 30 * DAY;
  if (!drivers.length) return empty('Водителей пока нет.');
  const rows = drivers
    .map((d) => {
      const list = (rides[d.uid] || []).filter((r) => r.createdAt >= from);
      const done = list.filter((r) => r.status === 'COMPLETED');
      const cancelled = list.filter((r) => r.status === 'CANCELLED').length;
      return {
        d,
        done: done.length,
        cancelled,
        days: new Set(done.map((r) => dayStart(r.createdAt))).size,
        last: Math.max(0, ...done.map((r) => r.createdAt))
      };
    })
    .sort((a, b) => b.done - a.done);
  return (
    <div className="space-y-2">
      <div className="text-sm text-neutral-500">За последние 30 дней.</div>
      {rows.map((r) => (
        <div key={r.d.uid} className={card}>
          <div className="flex justify-between gap-2">
            <b>{r.d.name}</b>
            <span className="text-sm">{r.done} поезд.</span>
          </div>
          <div className="text-xs text-neutral-500">Дней с поездками: {r.days} • последняя поездка: {r.last ? fmt(r.last) : 'не было'}</div>
          {r.cancelled > 0 && <div className="text-xs text-neutral-500">Отменено пассажиром или диспетчером: {r.cancelled}</div>}
        </div>
      ))}
    </div>
  );
};

export const ParkChat: React.FC<{ parkId: string; asOwner?: boolean; demo: boolean }> = ({ parkId, asOwner, demo }) => {
  const [list, setList] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const me = asOwner ? 'owner' : 'park';
  useEffect(() => {
    if (!demo) return watchParkChat(parkId, 100, setList, () => setMsg('Не удалось загрузить сообщения.'));
  }, [parkId, demo]);
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (demo) return setMsg('Это пример: сообщения не отправляются.');
    sendParkChat(parkId, me, text).then(() => { setText(''); setMsg(''); }).catch(() => setMsg('Не отправилось. Проверьте интернет.'));
  };
  return (
    <div className={`${card} space-y-2`}>
      <div className="font-bold">{asOwner ? 'Сообщения с таксопарком' : 'Связь с владельцем KG Taxi'}</div>
      {!list.length && <div className="text-sm text-neutral-500">Сообщений пока нет.</div>}
      <div className="max-h-96 overflow-y-auto space-y-2">
        {list.map((m) => (
          <div key={m.id} className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${m.from === me ? 'ml-auto bg-teal-600 text-white' : 'bg-neutral-100'}`}>
            <div className="whitespace-pre-wrap break-words">{m.text}</div>
            <div className={`text-xs ${m.from === me ? 'text-teal-100' : 'text-neutral-500'}`}>{fmt(m.createdAt)}</div>
          </div>
        ))}
      </div>
      <form className="flex gap-2" onSubmit={send}>
        <input className={`${input} flex-1`} maxLength={500} placeholder="Напишите сообщение" aria-label="Сообщение" value={text} onChange={(e) => setText(e.target.value)} />
        <button className={btnDark} disabled={!text.trim()}>Отправить</button>
      </form>
      {msg && <div className="text-sm text-neutral-600">{msg}</div>}
    </div>
  );
};

export const ParkBonusTab: React.FC<{ parkId: string; drivers: DriverRow[]; rides: Rides; demo: boolean; onAnnounce?: (text: string) => Promise<unknown> }> = ({ parkId, drivers, rides, demo, onAnnounce }) => {
  const [goal, setGoal] = useState<ParkBonus>({ trips: 0, som: 0 });
  const [trips, setTrips] = useState('');
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (demo) return;
    return watchParkBonus(parkId, (b) => { setGoal(b); setTrips(b.trips ? String(b.trips) : ''); setAmount(b.som ? String(b.som) : ''); }, () => setMsg('Не удалось загрузить цель.'));
  }, [parkId, demo]);
  const save = (next: ParkBonus) => {
    if (demo) { setGoal(next); return setMsg('Это пример: цель не сохраняется.'); }
    saveParkBonus(parkId, next).then(() => setMsg('Сохранено')).catch(() => setMsg('Не сохранилось. Проверьте интернет.'));
  };
  const week = weekStart();
  const count = (uid: string) => (rides[uid] || []).filter((r) => r.status === 'COMPLETED' && r.createdAt >= week).length;
  const winners = goal.trips ? drivers.filter((d) => count(d.uid) >= goal.trips).length : 0;
  const announce = `Бонус недели: сделайте ${goal.trips} поездок с понедельника по воскресенье и получите ${goal.som} сом от таксопарка.`;
  return (
    <div className="space-y-3">
      <div className={`${card} space-y-2`}>
        <div className="font-bold">Цель на неделю</div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-neutral-500">Поездок<input className={`${input} !w-24 block`} inputMode="numeric" value={trips} onChange={(e) => setTrips(e.target.value.replace(/\D/g, '').slice(0, 3))} /></label>
          <label className="text-xs text-neutral-500">Бонус, сом<input className={`${input} !w-28 block`} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 6))} /></label>
          <button className={btnDark} disabled={!(Number(trips) > 0 && Number(amount) > 0)} onClick={() => save({ trips: Number(trips), som: Number(amount) })}>Сохранить</button>
          {goal.trips > 0 && <button className={btn} onClick={() => { setTrips(''); setAmount(''); save({ trips: 0, som: 0 }); }}>Убрать цель</button>}
        </div>
        <p className="text-xs text-neutral-500">Бонус водителям платит таксопарк сам.</p>
        {goal.trips > 0 && onAnnounce && (
          <button className={btn} onClick={() => window.confirm(`Отправить водителям объявление?\n\n${announce}`) && onAnnounce(announce).then(() => setMsg('Объявление отправлено')).catch(() => setMsg('Не отправилось.'))}>Сообщить водителям</button>
        )}
        {msg && <div className="text-sm text-neutral-600">{msg}</div>}
      </div>
      {goal.trips > 0 && (
        <div className={card}>
          <div className="text-sm font-bold mb-1">Выполнили цель: {winners} из {drivers.length}</div>
          {drivers.map((d) => {
            const c = count(d.uid);
            return (
              <div key={d.uid} className="py-2 border-b border-neutral-100 last:border-0 text-sm">
                <div className="flex justify-between gap-2"><b>{d.name}</b><span className={c >= goal.trips ? 'text-emerald-700 font-semibold' : 'text-neutral-500'}>{c} из {goal.trips}{c >= goal.trips ? ` • ${som(goal.som)}` : ''}</span></div>
                <div className="h-2 bg-neutral-100 rounded mt-1"><div className="h-2 bg-teal-600 rounded" style={{ width: `${Math.min(100, (c * 100) / goal.trips)}%` }} /></div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/** For the owner's list of parks: the park wrote last and waits for an answer. */
export const ParkUnanswered: React.FC<{ parkId: string }> = ({ parkId }) => {
  const [last, setLast] = useState<ChatMessage | null>(null);
  useEffect(() => watchParkChat(parkId, 1, (m) => setLast(m[0] || null), () => {}), [parkId]);
  return last?.from === 'park' ? <div className="text-sm text-amber-700 font-semibold">✉️ Парк написал: {last.text.slice(0, 80)}</div> : null;
};

const STATUS_TEXT: Record<string, string> = { COMPLETED: 'выполнена', CANCELLED: 'отменена', IN_PROGRESS: 'в пути', ASSIGNED: 'едет к клиенту', ARRIVED: 'на месте' };

/** Each trip of the park's drivers: when, where, how much. The passenger's name and phone are never here. */
const ParkTrips: React.FC<{ drivers: DriverRow[]; rides: Rides; parkId: string; from: number }> = ({ drivers, rides, parkId, from }) => {
  const [who, setWho] = useState('');
  const [shown, setShown] = useState(20);
  const list = drivers
    .filter((d) => !who || d.uid === who)
    .flatMap((d) => (rides[d.uid] || []).filter((r) => r.createdAt >= from && inPark(d, parkId, r.createdAt)).map((r) => ({ r, d })))
    .sort((a, b) => b.r.createdAt - a.r.createdAt);
  return (
    <div className={`${card} space-y-1`}>
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div className="text-sm font-bold">Поездки ({list.length})</div>
        <select className={`${input} !w-auto`} aria-label="Водитель" value={who} onChange={(e) => { setWho(e.target.value); setShown(20); }}>
          <option value="">Все водители</option>
          {drivers.map((d) => <option key={d.uid} value={d.uid}>{d.name}</option>)}
        </select>
      </div>
      {list.length === 0 && <div className="text-sm text-neutral-500">Поездок за это время нет.</div>}
      {list.slice(0, shown).map(({ r, d }) => (
        <div key={r.id} className="py-2 border-t border-neutral-100 text-sm">
          <div className="flex justify-between gap-2">
            <b>{d.name}</b>
            <span className={r.status === 'CANCELLED' ? 'text-neutral-400' : ''}>{som(r.priceSom)} • {r.paymentMethod}</span>
          </div>
          <div className="text-neutral-500">{r.pickupAddress || 'откуда не указано'} → {r.dropoffAddress || 'куда не указано'}</div>
          <div className="text-xs text-neutral-400">{fmt(r.createdAt)} • {STATUS_TEXT[r.status] || r.status}</div>
        </div>
      ))}
      {list.length > shown && <button className={btn} onClick={() => setShown(shown + 20)}>Показать ещё</button>}
    </div>
  );
};

/** New drivers of this park wait here for the park's look; the owner makes the final decision. */
export const ParkVerify: React.FC<{ parkId: string; demo: boolean }> = ({ parkId, demo }) => {
  const [apps, setApps] = useState<DriverApplication[] | null>(demo ? [] : null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!demo) return watchParkApplications(parkId, setApps, () => { setApps([]); setError('Не удалось загрузить заявки.'); });
  }, [parkId, demo]);
  if (apps === null) return empty('Загружаем…');
  const waiting = apps.filter((a) => a.status === 'pending');
  return (
    <div className="space-y-3">
      <div className="text-sm text-neutral-500">Посмотрите документы и фото новых водителей. Ответьте, всё ли в порядке: окончательно одобряет владелец KG Taxi.</div>
      {error && <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-sm">{error}</div>}
      {waiting.length === 0 && empty('Новых водителей на проверке нет.')}
      {waiting.map((a) => <VerifyCard key={a.uid} app={a} open={open === a.uid} onToggle={() => setOpen(open === a.uid ? null : a.uid)} />)}
    </div>
  );
};

const VerifyCard: React.FC<{ app: DriverApplication; open: boolean; onToggle: () => void }> = ({ app, open, onToggle }) => {
  const [photos, setPhotos] = useState<Record<string, string> | null>(null);
  const [zoom, setZoom] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (open && !photos) fetchPhotos(app.uid).then(setPhotos).catch(() => { setPhotos({}); setMsg('Фото не загрузились.'); });
  }, [open]);
  const answer = (ok: boolean) => {
    if (!ok && !note.trim()) return setMsg('Напишите, что не так.');
    parkChecksApplication(app.uid, ok, note).then(() => setMsg('Ответ отправлен владельцу.')).catch(() => setMsg('Не отправилось. Проверьте интернет.'));
  };
  const c = app.parkCheck;
  return (
    <div className={`${card} space-y-2`}>
      <button className="w-full text-left" onClick={onToggle}>
        <div className="font-bold">{app.fullName}</div>
        <div className="text-xs text-neutral-500">{app.car} • {app.plate} • {app.phone}</div>
        <div className={`text-xs font-semibold ${c ? (c.ok ? 'text-emerald-700' : 'text-red-700') : 'text-amber-700'}`}>{c ? (c.ok ? 'Вы ответили: всё в порядке' : `Вы ответили: не подходит (${c.note})`) : 'Ждёт вашей проверки'}</div>
      </button>
      {open && (
        <>
          <div className="grid sm:grid-cols-2 gap-x-6 text-sm">
            <div>Паспорт: {app.passportNumber}</div>
            <div>Права: {app.licenseNumber} • стаж {app.experienceYears} лет</div>
            <div>Дата рождения: {app.birthDate || '—'}</div>
            <div>Страховка до: {app.insuranceUntil || '—'}</div>
          </div>
          {photos === null && <div className="text-sm text-neutral-500">Загружаем фото…</div>}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {Object.keys(PHOTO_TITLES).filter((k) => photos?.[k]).map((k) => (
              <button key={k} className="text-left" onClick={() => setZoom(zoom === k ? '' : k)}>
                <img src={photos![k]} alt={PHOTO_TITLES[k]} className={`w-full object-cover rounded-xl border ${zoom === k ? 'h-auto col-span-2' : 'h-32'}`} />
                <div className="text-xs mt-1">{PHOTO_TITLES[k]}</div>
              </button>
            ))}
          </div>
          <input className={input} placeholder="Комментарий владельцу" aria-label="Комментарий" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <button className={btnDark} onClick={() => answer(true)}>Всё в порядке</button>
            <button className={btnRed} onClick={() => answer(false)}>Не подходит</button>
          </div>
          {msg && <div className="text-sm text-neutral-600">{msg}</div>}
        </>
      )}
    </div>
  );
};

/** For the owner's list of parks: where to send the park's money. */
export const ParkRequisites: React.FC<{ parkId: string }> = ({ parkId }) => {
  const [b, setB] = useState<ParkBank | null>(null);
  useEffect(() => watchParkBank(parkId, setB, () => {}), [parkId]);
  if (!b) return <div className="text-xs text-neutral-500">Реквизиты не привязаны</div>;
  return (
    <div className="text-xs text-neutral-600">
      Куда отправить: {b.holder}, {b.kind === 'phone' ? b.phone : `${b.bank}, счёт ${b.account}, БИК ${b.bik}, ИНН ${b.inn}`}{' '}
      <span className={b.confirmed ? 'text-emerald-700' : 'text-amber-700 font-semibold'}>{b.confirmed ? '(подтверждены)' : '(ждут подтверждения)'}</span>
    </div>
  );
};

const where = (b: { kind: string; phone: string; bank: string; account: string; holder: string }) =>
  b.kind === 'phone' ? `${b.holder}, ${b.phone}` : `${b.holder}, ${b.bank}, счёт ${b.account}`;
const PAYOUT_TEXT = { pending: 'ждёт перевода', paid: 'переведено', rejected: 'отклонено' };

/** The park takes out its share: all of it or a part, to the confirmed card number or account. */
export const ParkWithdraw: React.FC<{ parkId: string; share: number; demo: boolean; onMessage: (t: string) => void }> = ({ parkId, share, demo, onMessage }) => {
  const [bank, setBank] = useState<ParkBank | null | undefined>(undefined);
  const [list, setList] = useState<ParkPayout[]>([]);
  const [auto, setAuto] = useState(false);
  const [sum, setSum] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (demo) { setBank(null); return; }
    const us = [watchParkBank(parkId, setBank, () => setBank(null)), watchParkPayouts(parkId, setList, () => {}), watchPayoutOn(setAuto)];
    return () => us.forEach((u) => u());
  }, [parkId, demo]);
  const waiting = list.filter((p) => p.status === 'pending').reduce((n, p) => n + p.amountSom, 0);
  const free = Math.max(0, Math.floor(share - waiting));
  const amount = Number(sum);
  const ready = bank?.confirmed === true;
  const send = () => {
    if (!ready || !bank) return;
    if (!(amount >= 100 && amount <= free)) return onMessage(`Сумма от 100 до ${som(free)}`);
    if (!window.confirm(`Вывести ${som(amount)}?\n${where(bank)}`)) return;
    setBusy(true);
    // The bank sends at once when it is connected; otherwise the owner gets a request and transfers by hand.
    const job = auto && bank.kind === 'phone'
      ? requestParkPayout(amount, bank.phone).then((r) => onMessage(r === 'sent' ? `Деньги отправлены: ${som(amount)}` : 'Перевод проверяется. Владелец свяжется с вами.'))
      : requestParkWithdrawal(parkId, amount, bank).then(() => onMessage('Заявка отправлена владельцу. Он переведёт деньги и отметит выплату.'));
    job.then(() => setSum('')).catch((e) => onMessage(e.message || 'Не получилось. Попробуйте позже.')).finally(() => setBusy(false));
  };
  return (
    <div className={`${card} space-y-2`}>
      <div className="font-bold">Вывести свою долю</div>
      <div className="text-sm">Можно вывести: <b>{som(free)}</b>{waiting > 0 && <span className="text-neutral-500"> (ещё {som(waiting)} уже ждёт перевода)</span>}</div>
      {!ready ? (
        <div className="text-sm text-amber-700">{bank ? 'Реквизиты ждут подтверждения владельца.' : 'Сначала привяжите карту или расчётный счёт выше.'}</div>
      ) : (
        <>
          <div className="text-sm text-neutral-600">Куда: {where(bank!)}</div>
          <div className="flex flex-wrap gap-2">
            <input className={`${input} !w-40`} inputMode="numeric" placeholder="Сумма, сом" aria-label="Сумма" value={sum} onChange={(e) => setSum(e.target.value.replace(/\D/g, '').slice(0, 7))} />
            <button className={btn} disabled={free < 100} onClick={() => setSum(String(free))}>Вся сумма</button>
            <button className={btnDark} disabled={busy || demo} onClick={send}>{busy ? 'Отправляем…' : 'Вывести'}</button>
          </div>
        </>
      )}
      {list.slice(0, 5).map((p) => (
        <div key={p.id} className="flex justify-between gap-2 border-t border-neutral-100 pt-1 text-sm">
          <span>{som(p.amountSom)} • {fmt(p.createdAt)}</span>
          <span className={p.status === 'paid' ? 'text-emerald-700' : p.status === 'rejected' ? 'text-red-700' : 'text-amber-700'}>{PAYOUT_TEXT[p.status]}{p.note ? `: ${p.note}` : ''}</span>
        </div>
      ))}
    </div>
  );
};

/** The owner's list of parks: requests that wait for a transfer. */
export const ParkPayoutQueue: React.FC<{ parkId: string; onMessage: (t: string) => void }> = ({ parkId, onMessage }) => {
  const [list, setList] = useState<ParkPayout[]>([]);
  useEffect(() => watchParkPayouts(parkId, setList, () => {}), [parkId]);
  const waiting = list.filter((p) => p.status === 'pending');
  if (!waiting.length) return null;
  return (
    <div className="rounded-xl bg-amber-50 p-3 space-y-2">
      {waiting.map((p) => (
        <div key={p.id} className="text-sm">
          <div className="font-bold">Просят вывести {som(p.amountSom)} • {fmt(p.createdAt)}</div>
          <div>Куда: {where(p.to)}{p.to.kind === 'account' ? `, БИК ${p.to.bik}, ИНН ${p.to.inn}` : ''}</div>
          <div className="flex gap-2 mt-1">
            <button className={btnDark} onClick={() => window.confirm(`Вы перевели ${som(p.amountSom)} на эти реквизиты?`) && settleParkPayout(p, true, '').then(() => onMessage('Выплата записана')).catch((e) => onMessage(e.message))}>Я перевёл</button>
            <button className={btnRed} onClick={() => { const why = window.prompt('Почему отказываете? Парк увидит текст.'); if (why?.trim()) settleParkPayout(p, false, why).then(() => onMessage('Заявка отклонена')).catch((e) => onMessage(e.message)); }}>Отказать</button>
          </div>
        </div>
      ))}
    </div>
  );
};
