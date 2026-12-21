import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { collection, doc, onSnapshot, query, where, limit } from 'firebase/firestore';
import { db } from '../../firebase';
import {
  AppConfig,
  AppRide,
  DEFAULT_CONFIG,
  DriverBalance,
  DriverLocation,
  APP_TARIFFS,
  DocDate,
  DriverRow,
  SosAlert,
  sosReason,
  sosUrgent,
  STALE_AFTER_MS,
  TaxPeriod,
  driverFromDoc,
  daysLeft,
  fetchDriverBalance,
  parkSetBlocked,
  rideFromDoc,
  setDocDate,
  setDriverTariffs,
  setLeaveAsked,
  watchConfig,
  watchTax
} from '../../services/ownerService';
import { ParkBankSection } from './ParkBankSection';
import type { ParkRole } from '../../services/parkTeamService';
import { ParkBonusTab, ParkCars, ParkChat, ParkQuality, ParkReports, ParkPayoutQueue, ParkRequisites, ParkStaff, ParkUnanswered, ParkVerify, ParkWithdraw } from './ParkExtras';
import {
  PARK_LIMIT,
  Candidate,
  PARK_PERMS,
  Park,
  ParkBalance,
  ParkNews,
  ParkPerm,
  ParkRate,
  deleteParkNews,
  parkCan,
  sendParkNews,
  setDriverPark,
  setParkPerm,
  watchParkNews,
  addParkPayment,
  requestParkPayout,
  watchPayoutOn,
  createPark,
  currentPercent,
  parkDriversQuery,
  syncParkRides,
  saveCandidates,
  savePark,
  setParkPercent,
  watchCandidates,
  watchPark,
  watchParkBalance,
  watchRates
} from '../../services/parkService';
import { demoActiveRides, demoCars, demoDrivers, demoParks, demoRides, isDemoId } from '../../services/demo';
import { Chips, Kpi, btn, btnDark, btnRed, card, fmt, input, som, telHref } from './panelUi';

const ACTIVE = ['SEARCHING', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'BOOKED'];
const STATUS: Record<string, string> = { ASSIGNED: 'едет к клиенту', ARRIVED: 'на месте', IN_PROGRESS: 'в поездке', BOOKED: 'предзаказ' };

const todayStart = () => new Date().setHours(0, 0, 0, 0);

const DOCS: [DocDate, string][] = [['insuranceUntil', 'страховка'], ['inspectionUntil', 'техосмотр'], ['taxiLicenseUntil', 'лицензия']];
const NO_BALANCE: ParkBalance = { paidSom: 0, carriedSom: 0 };

/** Money of every driver in the list, loaded again when `reload` changes. */
const useBalances = (drivers: DriverRow[], cfg: AppConfig, taxPeriods: TaxPeriod[], ridesFrom: 'rides' | 'park_rides') => {
  const [bal, setBal] = useState<Record<string, DriverBalance>>({});
  const key = drivers.map((d) => `${d.uid}:${d.parkId}`).join();
  useEffect(() => {
    let alive = true;
    Promise.all(drivers.map((d) => fetchDriverBalance(d.uid, cfg, taxPeriods, ridesFrom).then((b) => [d.uid, b] as const).catch(() => null)))
      .then((all) => alive && setBal(Object.fromEntries(all.filter((x) => x !== null) as (readonly [string, DriverBalance])[])));
    return () => { alive = false; };
  }, [key, cfg.commissionPercent, cfg.commissionHistory, taxPeriods, ridesFrom]);
  return bal;
};

const earnedBy = (drivers: DriverRow[], bal: Record<string, DriverBalance>, parkId: string) =>
  drivers.filter((d) => d.parkId === parkId).reduce((n, d) => n + (bal[d.uid]?.parkOpenSom || 0), 0);

// ------------------------------------------------------------------ owner: list of parks
export const ParksTab: React.FC<{
  parks: Park[];
  drivers: DriverRow[];
  cfg: AppConfig;
  taxPeriods: TaxPeriod[];
  onView: (parkId: string) => void;
}> = ({ parks, drivers, cfg, taxPeriods, onView }) => {
  const [edit, setEdit] = useState<Park | 'new' | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  /** Parks shown open; the others are small tiles, two in a row. */
  const [opened, setOpened] = useState<string[]>([]);
  const toggle = (id: string) => setOpened((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const bal = useBalances(drivers.filter((d) => d.parkId), cfg, taxPeriods, 'rides');
  // The park sees orders only through copies: fill in any the driver apps have not written.
  const parkUids = drivers.filter((d) => d.parkId).map((d) => d.uid).join();
  useEffect(() => {
    parkUids.split(',').filter(Boolean).reduce((p, uid) => p.then(() => syncParkRides(uid).catch(() => {})), Promise.resolve());
  }, [parkUids]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm text-neutral-600">Ваша комиссия {cfg.commissionPercent}%. Парк добавляет свой процент сверху, не больше того, что вы разрешили.</div>
        <button className={btnDark} onClick={() => { setEdit('new'); setMsg(null); }}>+ Добавить таксопарк</button>
      </div>
      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
      {edit && <ParkForm key={edit === 'new' ? 'new' : edit.id} park={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onDone={(t) => { setEdit(null); setMsg(t); }} />}
      {parks.length === 0 && <div className={`${card} text-sm text-neutral-500`}>Таксопарков пока нет.</div>}
      {parks.length > 1 && (
        <div className="flex gap-2 text-sm">
          <button className={`${btn} !py-1`} onClick={() => setOpened(parks.map((p) => p.id))}>Развернуть все</button>
          <button className={`${btn} !py-1`} onClick={() => setOpened([])}>Свернуть все</button>
        </div>
      )}
      <div className="grid md:grid-cols-2 gap-3 items-start">
        {parks.map((p) => (
          <div key={p.id} className={opened.includes(p.id) ? 'md:col-span-2' : ''}>
            <ParkRow park={p} drivers={drivers} bal={bal} open={opened.includes(p.id)} onToggle={() => toggle(p.id)} onEdit={() => { setEdit(p); setMsg(null); }} onView={() => onView(p.id)} onMessage={setMsg} />
          </div>
        ))}
      </div>
    </div>
  );
};

const ParkRow: React.FC<{
  park: Park;
  drivers: DriverRow[];
  bal: Record<string, DriverBalance>;
  open: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onView: () => void;
  onMessage: (m: string) => void;
}> = ({ park, drivers, bal, open, onToggle, onEdit, onView, onMessage }) => {
  const [rates, setRates] = useState<ParkRate[]>([]);
  const [money, setMoney] = useState<ParkBalance>({ paidSom: 0, carriedSom: 0 });
  useEffect(() => watchRates(park.id, setRates), [park.id]);
  useEffect(() => watchParkBalance(park.id, setMoney), [park.id]);
  const count = drivers.filter((d) => d.parkId === park.id).length;
  const earned = money.carriedSom + earnedBy(drivers, bal, park.id);
  const owed = earned - money.paidSom;
  const pay = () => {
    const typed = window.prompt(`Сколько сом вы отдали парку «${park.name}»?`, String(Math.max(0, Math.round(owed))));
    const amount = Math.round(Number(typed));
    if (!typed || !(amount > 0)) return;
    addParkPayment(park.id, amount).then(() => onMessage(`Выплата ${som(amount)} записана`)).catch((e) => onMessage(e.message));
  };
  const asked = drivers.filter((d) => d.parkId === park.id && d.leaveAsked).length;
  if (!open) {
    return (
      <button type="button" aria-expanded={false} onClick={onToggle} className={`${card} w-full text-left space-y-1 hover:border-teal-500`}>
        <div className="flex justify-between gap-2">
          <span className="font-black">{park.name} {!park.active && <span className="text-xs text-red-700">отключён</span>}</span>
          <span className="text-neutral-400" aria-hidden>▾</span>
        </div>
        <div className="text-xs text-neutral-500">водителей: {count} • берёт {currentPercent(rates)}% из {park.maxPercent}%</div>
        <div className="text-sm">Осталось отдать: <b className={owed > 0 ? 'text-red-700' : ''}>{som(owed)}</b></div>
        {asked > 0 && <div className="text-xs rounded-lg bg-amber-50 text-amber-900 px-2 py-1">Просят убрать водителей: {asked}</div>}
      </button>
    );
  }
  return (
    <div className={`${card} space-y-2`}>
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <button type="button" aria-expanded onClick={onToggle} className="font-black text-left">{park.name} {!park.active && <span className="text-xs text-red-700">отключён</span>} <span className="text-neutral-400 text-sm">▴ свернуть</span></button>
          {!isDemoId(park.id) && <ParkUnanswered parkId={park.id} />}
          {!isDemoId(park.id) && <ParkRequisites parkId={park.id} />}
          {!isDemoId(park.id) && <ParkPayoutQueue parkId={park.id} onMessage={onMessage} />}
          <div className="text-xs text-neutral-500">{park.email || 'адрес для входа не задан'} • водителей: {count}</div>
        </div>
        <div className="text-sm text-right">Берёт <b>{currentPercent(rates)}%</b> из разрешённых {park.maxPercent}%</div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Kpi label="Начислено парку" value={som(earned)} note="" />
        <Kpi label="Вы выплатили" value={som(money.paidSom)} note="" />
        <Kpi label="Осталось отдать" value={som(owed)} note="" warn={owed > 0} />
      </div>
      {drivers.filter((d) => d.parkId === park.id && d.leaveAsked).map((d) => (
        <div key={d.uid} className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-amber-50 text-sm">
          <span>Парк просит убрать водителя <b>{d.name}</b></span>
          <span className="flex gap-2">
            <button
              className={`${btnRed} !py-1`}
              disabled={!bal[d.uid]}
              onClick={() => {
                if (!window.confirm(`Убрать водителя ${d.name} из «${park.name}»?`)) return;
                setDriverPark(d.uid, '', bal[d.uid]?.parkOpenSom || 0).then(() => onMessage(`${d.name} убран из парка`)).catch((e) => onMessage(e.message));
              }}
            >
              Убрать
            </button>
            <button className={`${btn} !py-1`} onClick={() => setLeaveAsked(d.uid, false).catch((e) => onMessage(e.message))}>Оставить</button>
          </span>
        </div>
      ))}
      <PermList park={park} onError={onMessage} />
      <div className="flex flex-wrap gap-2">
        <button className={btnDark} onClick={pay}>Записать выплату</button>
        <button className={btn} onClick={onEdit}>Изменить</button>
        <button className={btn} onClick={onView}>Открыть страницу парка</button>
      </div>
    </div>
  );
};

const PermList: React.FC<{ park: Park; onError: (m: string) => void }> = ({ park, onError }) => {
  const [local, setLocal] = useState(park.perms);
  useEffect(() => setLocal(park.perms), [JSON.stringify(park.perms)]);
  const shown = { ...park, perms: local };
  const set = (key: ParkPerm, on: boolean) => {
    setLocal((p) => ({ ...p, [key]: on }));
    setParkPerm(park.id, key, on).catch((e) => { setLocal(park.perms); onError(e.message); });
  };
  const count = PARK_PERMS.filter((p) => parkCan(shown, p.key)).length;
  return (
    <div className="border-t border-neutral-100 pt-2">
      <div className="text-sm font-bold">Полномочия парка: {count}</div>
      <div className="grid md:grid-cols-2 gap-x-6">
        {PARK_PERMS.map((p) => {
          const todo = 'todo' in p;
          return (
            <label key={p.key} className={`flex gap-2 items-start py-1.5 border-b border-neutral-100 text-sm ${todo ? 'text-neutral-400' : 'cursor-pointer'}`}>
              <input type="checkbox" className="mt-0.5 w-4 h-4 shrink-0" disabled={todo} checked={!todo && parkCan(shown, p.key)} onChange={(e) => set(p.key, e.target.checked)} />
              <span>{p.label}{'note' in p && <span className="block text-xs text-neutral-500">{p.note}</span>}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
};

export const TariffsDialog: React.FC<{ driver: DriverRow; onClose: () => void; onDone: (m: string) => void }> = ({ driver, onClose, onDone }) => {
  const [chosen, setChosen] = useState<string[]>(driver.tariffs);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="fixed inset-0 z-[2000] bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl p-5 w-full max-w-md space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-black">Тарифы: {driver.name}</h3>
        <div className="grid grid-cols-2 gap-2">
          {APP_TARIFFS.map((t) => (
            <label key={t.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={chosen.includes(t.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, t.id] : chosen.filter((x) => x !== t.id))} />
              {t.name}
            </label>
          ))}
        </div>
        <div className="text-xs text-neutral-500">Детский, инва, леди и «трезвый водитель» включайте только после проверки.</div>
        {err && <div className="text-sm text-red-700">{err}</div>}
        <div className="flex gap-2 justify-end">
          <button className={btn} onClick={onClose}>Отмена</button>
          <button
            className={btnDark}
            disabled={chosen.length === 0}
            onClick={() => setDriverTariffs(driver.uid, chosen).then(() => onDone(`Тарифы водителя ${driver.name} сохранены`)).catch((e) => setErr(e.message))}
          >
            Сохранить
          </button>
        </div>
      </div>
    </div>
  );
};

const ParkForm: React.FC<{ park: Park | null; onClose: () => void; onDone: (m: string) => void }> = ({ park, onClose, onDone }) => {
  const [name, setName] = useState(park?.name || '');
  const [email, setEmail] = useState(park?.email || '');
  const [max, setMax] = useState(String(park?.maxPercent ?? 5));
  const [active, setActive] = useState(park?.active ?? true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!name.trim()) return setErr('Напишите название парка.');
    if (!/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(email.trim())) return setErr('Напишите Google-адрес таксопарка.');
    setBusy(true);
    setErr(null);
    try {
      if (park) await savePark(park, { name, email, maxPercent: Number(max), active });
      else await createPark(name, email, Number(max));
      onDone(`Таксопарк «${name.trim()}» сохранён`);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  return (
    <div className={`${card} space-y-2 border-teal-500`}>
      <div className="font-black">{park ? 'Изменить таксопарк' : 'Новый таксопарк'}</div>
      <label className="block text-sm">Название<input className={input} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block text-sm">Google-адрес таксопарка (им парк войдёт на сайт)<input className={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="block text-sm">
        Парку разрешено добавить не больше, % (до {PARK_LIMIT})
        <input className={input} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} />
      </label>
      {park && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Парк работает (если снять, вход закроется и его процент станет 0)
        </label>
      )}
      {err && <div className="text-sm text-red-700">{err}</div>}
      <div className="flex gap-2">
        <button className={btnDark} disabled={busy} onClick={save}>Сохранить</button>
        <button className={btn} onClick={onClose}>Отмена</button>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ the park's own page
type ParkTab = 'live' | 'drivers' | 'new' | 'news' | 'money' | 'sos' | 'reports' | 'cars' | 'quality' | 'chat' | 'bonus' | 'verify' | 'team';

/** What a park's staff member may not use: the owner of the park can still do all. */
const ROLE_DENIED: Record<ParkRole, ParkPerm[]> = {
  director: [],
  dispatcher: ['earnings', 'withdraw', 'percent'],
  accountant: ['map', 'sos', 'candidates', 'verify', 'block', 'news', 'tariffs', 'remove', 'docsEdit', 'assign', 'approve']
};

export const ParkPanel: React.FC<{ parkId: string; onExit: () => void; asOwner?: boolean; role?: ParkRole }> = ({ parkId, onExit, asOwner, role = 'director' }) => {
  const demo = isDemoId(parkId);
  const [tab, setTab] = useState<ParkTab>('live');
  const [park, setPark] = useState<Park | null>(demo ? demoParks().find((p) => p.id === parkId) || null : null);
  const [drivers, setDrivers] = useState<DriverRow[]>(demo ? demoDrivers().filter((d) => d.parkId === parkId) : []);
  const [cars, setCars] = useState<Record<string, DriverLocation>>({});
  const [rides, setRides] = useState<Record<string, AppRide[]>>({});
  const [sos, setSos] = useState<Record<string, SosAlert[]>>({});
  const [rates, setRates] = useState<ParkRate[]>([]);
  const [money, setMoney] = useState<ParkBalance>({ paidSom: 0, carriedSom: 0 });
  const [cfg, setCfg] = useState<AppConfig>(DEFAULT_CONFIG);
  const [taxPeriods, setTaxPeriods] = useState<TaxPeriod[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [tariffsFor, setTariffsFor] = useState<DriverRow | null>(null);
  const can = (key: ParkPerm) => parkCan(park, key) && !ROLE_DENIED[role].includes(key);
  const seesDrivers = !!park && can('drivers');
  const onErr = (e: Error) => setError(e.message);

  useEffect(() => {
    const us = [watchRates(parkId, setRates), watchConfig(setCfg), watchTax(setTaxPeriods)];
    if (!demo) us.push(watchPark(parkId, setPark, onErr));
    return () => us.forEach((u) => u());
  }, [parkId]);

  // Each part is asked for only when the owner has ticked it.
  const earningsOn = !!park && can('earnings');
  useEffect(() => {
    if (!earningsOn) return setMoney(NO_BALANCE);
    return watchParkBalance(parkId, setMoney);
  }, [parkId, earningsOn]);
  useEffect(() => {
    if (demo) return;
    if (!seesDrivers) return setDrivers([]);
    return onSnapshot(parkDriversQuery(parkId), (s) => setDrivers(s.docs.map((d) => driverFromDoc(d.id, d.data()))), onErr);
  }, [parkId, seesDrivers]);

  // One listener per driver: the database lets a park read only its own drivers, one by one.
  const ids = drivers.map((d) => d.uid).join();
  useEffect(() => {
    if (demo) {
      const mine = new Set(drivers.map((d) => d.uid));
      setCars(Object.fromEntries(demoCars().filter((c) => mine.has(c.id)).map((c) => [c.id, c])));
      const list = [...demoRides(todayStart(), Date.now()), ...demoActiveRides()] as AppRide[];
      setRides(Object.fromEntries(drivers.map((d) => [d.uid, list.filter((r) => r.driverId === d.uid)])));
      return;
    }
    const mapOn = can('map');
    const ridesOn = can('orders') || can('debts') || can('earnings');
    const sosOn = can('sos');
    if (!mapOn) setCars({});
    if (!ridesOn) setRides({});
    if (!sosOn) setSos({});
    const us = drivers.flatMap((d) => [
      mapOn && onSnapshot(doc(db, 'driver_locations', d.uid), (s) => {
        const v = s.data();
        setCars((all) => {
          const next = { ...all };
          if (!v) delete next[d.uid];
          else next[d.uid] = { id: d.uid, lat: Number(v.lat), lng: Number(v.lng), city: v.city || '', name: v.name || d.name, car: v.car || d.car, plate: v.plate || d.plate, busy: v.busy === true, updatedAt: v.updatedAt?.toMillis?.() || Date.now() };
          return next;
        });
      }, onErr),
      ridesOn && onSnapshot(query(collection(db, 'park_rides'), where('driverId', '==', d.uid), limit(2000)), (s) => {
        setRides((all) => ({ ...all, [d.uid]: s.docs.map((x) => rideFromDoc(x.id, x.data())) }));
      }, onErr),
      sosOn && onSnapshot(query(collection(db, 'sos_alerts'), where('userId', '==', d.uid), limit(20)), (s) => {
        setSos((all) => ({
          ...all,
          [d.uid]: s.docs.map((x) => {
            const v = x.data();
            return { id: x.id, userId: v.userId, tripId: v.tripId || '', lat: Number(v.lat) || 0, lng: Number(v.lng) || 0, address: v.address || '', city: v.city || '', driverName: v.driverName || '', carInfo: v.carInfo || '', reason: v.reason || '', note: v.note || '', resolved: v.resolved === true, createdAt: v.createdAt?.toMillis?.() || Date.now(), resolvedAt: v.resolvedAt?.toMillis?.() || 0 };
          })
        }));
      }, onErr),
      // A passenger pressed SOS during a ride with this driver: the park hears about it first.
      sosOn && onSnapshot(query(collection(db, 'sos_alerts'), where('driverId', '==', d.uid), limit(20)), (s) => {
        setSos((all) => ({
          ...all,
          [`${d.uid}:p`]: s.docs.map((x) => {
            const v = x.data();
            return { id: x.id, userId: v.userId, tripId: v.tripId || '', lat: Number(v.lat) || 0, lng: Number(v.lng) || 0, address: v.address || '', city: v.city || '', driverName: v.driverName || '', carInfo: v.carInfo || '', reason: v.reason || '', note: v.note || '', resolved: v.resolved === true, createdAt: v.createdAt?.toMillis?.() || Date.now(), resolvedAt: v.resolvedAt?.toMillis?.() || 0 };
          })
        }));
      }, onErr)
    ]);
    return () => us.forEach((u) => u && u());
  }, [ids, JSON.stringify(park?.perms)]);

  const bal = useBalances(drivers, cfg, taxPeriods, 'park_rides');
  const mine = new Set(drivers.map((d) => d.uid));
  const online = Object.values(cars).filter((c) => mine.has(c.id) && Date.now() - c.updatedAt < STALE_AFTER_MS);
  const allRides = drivers.flatMap((d) => rides[d.uid] || []);
  const active = allRides.filter((r) => ACTIVE.includes(r.status));
  const today = allRides.filter((r) => r.status === 'COMPLETED' && r.createdAt >= todayStart());
  const alarms = drivers.flatMap((d) => [...(sos[d.uid] || []), ...(sos[`${d.uid}:p`] || [])]).sort((a, b) => b.createdAt - a.createdAt);
  const waitingSos = alarms.filter((a) => !a.resolved).length;
  const earned = money.carriedSom + earnedBy(drivers, bal, parkId);
  const debt = drivers.reduce((n, d) => n + Math.max(0, bal[d.uid]?.debtSom || 0), 0);
  const emptyAccounts = drivers.filter((d) => bal[d.uid] !== undefined && bal[d.uid].debtSom >= 0).length;
  const percent = currentPercent(rates);
  const nameOf = (uid: string) => drivers.find((d) => d.uid === uid);

  const tabs = ([
    ['live', 'Карта и заказы', 0, seesDrivers && (can('map') || can('orders'))],
    ['drivers', 'Мои водители', 0, seesDrivers],
    ['new', 'Регистрация водителя', 0, can('candidates')],
    ['news', 'Объявления', 0, can('news')],
    ['money', 'Деньги', 0, can('earnings') || can('percent')],
    ['reports', 'Отчёты', 0, seesDrivers && role !== 'dispatcher' && (can('orders') || can('earnings'))],
    ['verify', 'Проверка', 0, can('verify')],
    ['cars', 'Машины', 0, seesDrivers],
    ['quality', 'Качество', 0, seesDrivers && can('orders')],
    ['bonus', 'Бонусы', 0, seesDrivers && can('bonus') && can('orders') && role !== 'dispatcher'],
    ['chat', asOwner ? 'Сообщения' : 'Связь', 0, !!park],
    ['team', 'Сотрудники', 0, !!park && can('staff') && (role === 'director' || !!asOwner)],
    ['sos', 'SOS', waitingSos, seesDrivers && can('sos')]
  ] as [ParkTab, string, number, boolean][]).filter((x) => x[3]);
  const current: ParkTab | undefined = tabs.some((x) => x[0] === tab) ? tab : tabs[0]?.[0];
  const fail = (e: Error) => setMsg(e.message);

  const askDate = (d: DriverRow, field: DocDate, label: string) => {
    const typed = window.prompt(`${d.name}: ${label} действует до (ДД.ММ.ГГГГ). Пусто — не указано.`, d[field]);
    if (typed === null) return;
    if (typed.trim() && daysLeft(typed) === null) return setMsg('Дата нужна в виде ДД.ММ.ГГГГ');
    setDocDate(d.uid, field, typed).then(() => setMsg('Срок сохранён')).catch(fail);
  };

  const downloadReport = () => {
    // A leading = + - @ would run as a formula in Excel.
    const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const head = ['Водитель', 'Машина', 'Номер', 'Поездок', ...(can('earnings') ? ['Ваша доля, сом'] : []), ...(can('debts') ? [cfg.prepaid ? 'На счету, сом' : 'Долг, сом'] : [])];
    const lines = drivers.map((d) => {
      const b = bal[d.uid];
      return [d.name, d.car, d.plate, b?.trips ?? '', ...(can('earnings') ? [b?.parkOpenSom ?? ''] : []), ...(can('debts') ? [cfg.prepaid ? (b ? 0 - b.debtSom : '') : Math.max(0, b?.debtSom ?? 0)] : [])];
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + [head, ...lines].map((l) => l.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'taxopark-voditeli.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-black">{park?.name || 'Таксопарк'}</h1>
          <p className="text-sm text-neutral-500">Таксопарк KG Taxi • только ваши водители{asOwner ? ' • вы смотрите как владелец' : ''}</p>
        </div>
        <button className={btn} onClick={onExit}>{asOwner ? '← К панели владельца' : '← На главную'}</button>
      </div>
      {demo && <div className="p-3 rounded-xl bg-amber-100 text-amber-900 text-sm"><b>Это пример парка.</b> Имена и суммы ненастоящие.</div>}
      {error && <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-sm">Часть данных не загрузилась: {error}</div>}
      {waitingSos > 0 && current !== 'sos' && (
        <button className="w-full p-3 rounded-2xl bg-red-600 text-white font-black text-left" onClick={() => setTab('sos')}>
          🚨 Тревожный сигнал SOS: {waitingSos}. Открыть →
        </button>
      )}
      <nav className="flex flex-wrap gap-1 bg-teal-700 rounded-2xl p-2">
        {tabs.map(([id, label, count]) => (
          <button key={id} onClick={() => setTab(id)} className={`px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap ${current === id ? 'bg-white text-teal-800' : 'text-white hover:bg-teal-600'}`}>
            {label}
            {count > 0 && <span className="ml-1.5 px-1.5 rounded-lg bg-amber-300 text-neutral-900">{count}</span>}
          </button>
        ))}
      </nav>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {seesDrivers && can('map') && <Kpi label="На линии" value={`${online.length} из ${drivers.length}`} note={`занято: ${online.filter((c) => c.busy).length}`} />}
        {seesDrivers && can('orders') && <Kpi label="Поездок сегодня" value={today.length} note={som(today.reduce((n, r) => n + r.priceSom, 0))} />}
        {can('earnings') && <Kpi label="Начислено парку" value={som(earned)} note={`ваш процент: ${percent}%`} />}
        {seesDrivers && can('debts') && (cfg.prepaid
          ? <Kpi label="Пустые счета" value={emptyAccounts} note="им заказы не приходят" warn={emptyAccounts > 0} />
          : <Kpi label="Долги водителей" value={som(debt)} note="перед сервисом" warn={debt > 0} />)}
      </div>
      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
      {park && tabs.length === 0 && <div className={`${card} text-sm text-neutral-500`}>Владелец пока не открыл вам ни одного раздела.</div>}

      {current === 'live' && (
        <div className={can('map') && can('orders') ? 'grid lg:grid-cols-[1.4fr_1fr] gap-3 items-start' : ''}>
          {can('map') && <div className={card}><CarsMap cars={online} /></div>}
          {can('orders') && <div className={card}>
            <div className="text-sm font-bold mb-1">Заказы ваших водителей сейчас ({active.length})</div>
            {active.length === 0 && <div className="text-sm text-neutral-500">Сейчас никто не на заказе.</div>}
            <div className="max-h-[420px] overflow-y-auto">
              {active.map((r) => (
                <div key={r.id} className="py-2 border-t border-neutral-100 text-sm">
                  <div className="flex justify-between gap-2">
                    <b>{nameOf(r.driverId || '')?.name || r.driverName}</b>
                    <span className="text-neutral-500 whitespace-nowrap">{STATUS[r.status] || r.status} • {som(r.priceSom)}</span>
                  </div>
                  <div className="text-neutral-500">{r.pickupAddress} → {r.dropoffAddress}</div>
                </div>
              ))}
            </div>
          </div>}
        </div>
      )}

      {current === 'drivers' && (
        <div className="grid md:grid-cols-2 gap-3">
          {can('report') && drivers.length > 0 && <button className={`${btn} md:col-span-2 justify-self-start`} onClick={downloadReport}>Скачать отчёт (Excel)</button>}
          {drivers.length === 0 && <div className={`${card} text-sm text-neutral-500`}>Водителей пока нет. Зарегистрируйте их во вкладке «Регистрация водителя».</div>}
          {drivers.map((d) => {
            const b = bal[d.uid];
            const car = online.find((c) => c.id === d.uid);
            return (
              <div key={d.uid} className={`${card} flex justify-between gap-3`}>
                <div>
                  <div className="font-bold">{d.name}</div>
                  <div className={`text-xs font-semibold ${d.blocked ? 'text-red-700' : car ? 'text-emerald-700' : 'text-neutral-400'}`}>
                    {d.blocked ? '● заблокирован' : car ? (car.busy ? '● на заказе' : '● на линии') : '● не в сети'}
                  </div>
                  <div className="text-xs text-neutral-500">{d.car} • {d.plate}</div>
                  {(can('orders') || can('earnings')) && <div className="text-xs text-neutral-500">поездок {b ? b.trips : '…'}{can('earnings') ? ` • ваша доля ${b ? som(b.parkOpenSom) : '…'}` : ''}</div>}
                  {(can('docsView') || can('docsEdit')) && DOCS.map(([field, label]) => {
                    const left = daysLeft(d[field]);
                    const text = `${label}: ${d[field] ? `${(left ?? 0) < 0 ? 'закончилась' : 'до'} ${d[field]}` : 'не указана'}`;
                    const tone = (left ?? 99) <= 14 ? 'text-red-700 font-semibold' : 'text-neutral-500';
                    return can('docsEdit')
                      ? <button key={field} className={`block text-xs underline ${tone}`} onClick={() => askDate(d, field, label)}>{text}</button>
                      : <div key={field} className={`text-xs ${tone}`}>{text}</div>;
                  })}
                </div>
                <div className="flex flex-col items-end gap-1">
                  {can('debts') && (cfg.prepaid
                    ? <div className={`font-black ${b && b.debtSom >= 0 ? 'text-red-700' : 'text-emerald-700'}`}>{b ? `на счету ${som(0 - b.debtSom)}` : '…'}</div>
                    : <div className={`font-black ${b && b.debtSom > 0 ? 'text-red-700' : 'text-emerald-700'}`}>{b ? (b.debtSom > 0 ? `долг ${som(b.debtSom)}` : 'без долга') : '…'}</div>)}
                  {d.payPhone && <a className={`${btn} !py-1`} href={telHref(d.payPhone)}>Позвонить</a>}
                  {can('tariffs') && <button className={`${btn} !py-1`} onClick={() => setTariffsFor(d)}>Тарифы</button>}
                  {can('block') && !d.blocked && (
                    <button className={`${btnRed} !py-1`} onClick={() => window.confirm(`Заблокировать водителя ${d.name}? Он не сможет брать заказы.`) && parkSetBlocked(d.uid, parkId, true).catch(fail)}>Заблокировать</button>
                  )}
                  {can('block') && d.blocked && (d.blockedByPark === parkId
                    ? <button className={`${btn} !py-1`} onClick={() => parkSetBlocked(d.uid, parkId, false).catch(fail)}>Разблокировать</button>
                    : <span className="text-xs text-neutral-500">заблокировал владелец</span>)}
                  {can('remove') && (d.leaveAsked
                    ? <button className={`${btn} !py-1`} onClick={() => setLeaveAsked(d.uid, false).catch(fail)}>Отозвать просьбу</button>
                    : <button className={`${btn} !py-1`} onClick={() => window.confirm(`Попросить владельца убрать водителя ${d.name} из парка?`) && setLeaveAsked(d.uid, true).then(() => setMsg('Просьба отправлена владельцу')).catch(fail)}>Убрать из парка</button>)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {current === 'reports' && <ParkReports parkId={parkId} drivers={drivers} rides={rides} rates={rates} money={can('earnings')} />}
      {current === 'verify' && <ParkVerify parkId={parkId} demo={demo} />}
      {current === 'cars' && <ParkCars parkId={parkId} drivers={drivers} online={online} docs={can('docsView') || can('docsEdit')} canEdit={can('cars') && role !== 'accountant'} registry={can('cars')} demo={demo} />}
      {current === 'team' && <ParkStaff parkId={parkId} demo={demo} />}
      {current === 'quality' && <ParkQuality drivers={drivers} rides={rides} />}
      {current === 'bonus' && <ParkBonusTab parkId={parkId} drivers={drivers} rides={rides} demo={demo} onAnnounce={can('news') && !demo ? (text) => sendParkNews(parkId, text) : undefined} />}
      {current === 'chat' && <ParkChat parkId={parkId} asOwner={asOwner} demo={demo} />}
      {current === 'new' && <Candidates parkId={parkId} drivers={drivers} />}
      {current === 'news' && <NewsForm parkId={parkId} />}
      {tariffsFor && <TariffsDialog driver={tariffsFor} onClose={() => setTariffsFor(null)} onDone={(t) => { setTariffsFor(null); setMsg(t); }} />}

      {current === 'money' && (
        <div className="space-y-3">
          {can('percent') && <PercentForm parkId={parkId} percent={percent} max={park?.maxPercent || 0} commission={cfg.commissionPercent} />}
          {can('earnings') && <div className="grid grid-cols-3 gap-2">
            <Kpi label="Начислено парку" value={som(earned)} note="за всё время" />
            <Kpi label="Выплачено вам" value={som(money.paidSom)} note="" />
            <Kpi label="Ещё должны вам" value={som(earned - money.paidSom)} note="" />
          </div>}
          {can('earnings') && <ParkBankSection parkId={parkId} asOwner={asOwner} />}
          {can('earnings') && can('withdraw') && <ParkWithdraw parkId={parkId} share={earned - money.paidSom} demo={demo} onMessage={setMsg} />}
          <p className="text-xs text-neutral-500">Водители платят всё владельцу KG Taxi, а он отдаёт вам вашу долю. Доля считается с каждой выполненной поездки.</p>
        </div>
      )}

      {current === 'sos' && (
        <div className="space-y-2">
          {alarms.length === 0 && <div className={`${card} text-sm text-neutral-500`}>Тревожных сигналов от ваших водителей нет.</div>}
          {alarms.map((a) => (
            <div key={a.id} className={`rounded-2xl p-3 bg-white border-2 ${a.resolved ? 'border-neutral-200' : 'border-red-400'}`}>
              <div className={`font-black ${a.resolved ? 'text-neutral-500' : 'text-red-700'}`}>{a.resolved ? 'Разобран' : '🚨 Новый сигнал'} • {fmt(a.createdAt)}</div>
              {sosReason(a) && <div className={`font-bold ${sosUrgent(a) ? 'text-red-700' : ''}`}>Причина: {sosReason(a)}</div>}
              <div className="text-sm">{nameOf(a.userId)?.name || (a.driverName ? `Пассажир едет с водителем ${a.driverName}` : 'Пассажир')} • {a.address}</div>
              <div className="flex flex-wrap gap-2 mt-2">
                {nameOf(a.userId)?.payPhone && <a className={btnRed} href={telHref(nameOf(a.userId)!.payPhone)}>Позвонить водителю</a>}
                <a className={btn} href="tel:112">112 единый</a>
                <a className={btn} href="tel:102">102 милиция (полиция)</a>
                <a className={btn} href="tel:103">103 скорая</a>
                <a className={btn} href="tel:101">101 пожарные</a>
                <a className={btn} href={`https://www.openstreetmap.org/?mlat=${a.lat}&mlon=${a.lng}#map=17/${a.lat}/${a.lng}`} target="_blank" rel="noreferrer">Открыть место</a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const CarsMap: React.FC<{ cars: DriverLocation[] }> = ({ cars }) => {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitted = useRef(false);
  useEffect(() => {
    if (!el.current) return;
    map.current = L.map(el.current).setView([42.87, 74.59], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current?.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    if (!layer.current || !map.current) return;
    layer.current.clearLayers();
    cars.forEach((c) => {
      const label = document.createElement('span');
      label.textContent = `${c.name} • ${c.plate}${c.busy ? ' • на заказе' : ''}`;
      L.circleMarker([c.lat, c.lng], { radius: 8, color: '#fff', weight: 2, fillColor: c.busy ? '#d97706' : '#0d9488', fillOpacity: 1 })
        .bindTooltip(label)
        .addTo(layer.current!);
    });
    if (!fitted.current && cars.length) {
      map.current.fitBounds(L.latLngBounds(cars.map((c) => [c.lat, c.lng] as [number, number])).pad(0.2), { maxZoom: 14 });
      fitted.current = true;
    }
  });
  return <div ref={el} style={{ height: 420, borderRadius: 12 }} className="relative z-0" />;
};

const PercentForm: React.FC<{ parkId: string; percent: number; max: number; commission: number }> = ({ parkId, percent, max, commission }) => {
  const [value, setValue] = useState(String(percent));
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => setValue(String(percent)), [percent]);
  const n = Number(value);
  const ok = value !== '' && n <= max;
  return (
    <div className={`${card} space-y-2`}>
      <div className="text-sm font-bold">Ваш процент сверху (от 0 до {max})</div>
      <div className="flex gap-2 items-center">
        <input className={`${input} !w-24`} inputMode="numeric" aria-label="Процент парка" value={value} onChange={(e) => { setValue(e.target.value.replace(/\D/g, '')); setMsg(null); }} />
        <span className="text-sm">%</span>
        <button
          className={btnDark}
          disabled={!ok || n === percent}
          onClick={() => {
            if (!window.confirm(`Поставить ${n}%? Новый процент действует на поездки с этой минуты.`)) return;
            setParkPercent(parkId, n).then(() => setMsg('Сохранено')).catch((e) => setMsg(e.message));
          }}
        >
          Сохранить
        </button>
      </div>
      {!ok && value !== '' && <div className="text-sm text-red-700">Владелец разрешил не больше {max}%.</div>}
      <div className="text-sm text-neutral-600">
        С поездки 200 сом водитель платит {Math.round((200 * (commission + (ok ? n : percent))) / 100)} сом, из них вам {Math.round((200 * (ok ? n : percent)) / 100)} сом.
      </div>
      {msg && <div className="text-sm text-emerald-800">{msg}</div>}
    </div>
  );
};

const NewsForm: React.FC<{ parkId: string }> = ({ parkId }) => {
  const [list, setList] = useState<ParkNews[]>([]);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => watchParkNews(parkId, setList, (e) => setMsg(e.message)), [parkId]);
  const send = () => {
    if (!window.confirm('Отправить объявление вашим водителям?')) return;
    sendParkNews(parkId, text).then(() => { setText(''); setMsg('Отправлено'); }).catch((e) => setMsg(e.message));
  };
  return (
    <div className={`${card} space-y-3`}>
      <textarea className={`${input} min-h-24`} maxLength={500} placeholder="Текст для ваших водителей" aria-label="Текст объявления" value={text} onChange={(e) => { setText(e.target.value); setMsg(null); }} />
      <div className="flex justify-between items-center gap-2">
        <span className="text-xs text-neutral-500">{text.length} из 500</span>
        <button className={btnDark} disabled={!text.trim()} onClick={send}>Отправить</button>
      </div>
      {msg && <div className="text-sm text-emerald-800">{msg}</div>}
      {list.map((n) => (
        <div key={n.id} className="flex justify-between gap-2 border-t border-neutral-100 pt-2 text-sm">
          <div><div>{n.text}</div><div className="text-xs text-neutral-500">{fmt(n.createdAt)}</div></div>
          <button className={`${btn} !py-1 shrink-0`} onClick={() => deleteParkNews(n.id).catch((e) => setMsg(e.message))}>Удалить</button>
        </div>
      ))}
    </div>
  );
};

const Candidates: React.FC<{ parkId: string; drivers: DriverRow[] }> = ({ parkId, drivers }) => {
  const [list, setList] = useState<Candidate[]>([]);
  const [form, setForm] = useState<Candidate>({ phone: '', name: '', car: '', plate: '' });
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => watchCandidates(parkId, setList), [parkId]);
  const last9 = (p: string) => p.replace(/\D/g, '').slice(-9);
  const save = (next: Candidate[]) => saveCandidates(parkId, next).then(() => { setForm({ phone: '', name: '', car: '', plate: '' }); setErr(null); }).catch((e) => setErr(e.message));
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 3) return setErr('Напишите ФИО водителя.');
    if (last9(form.phone).length < 9) return setErr('Напишите номер телефона полностью.');
    if (list.some((x) => last9(x.phone) === last9(form.phone))) return setErr('Этот водитель уже добавлен.');
    save([...list, { phone: form.phone.trim().slice(0, 20), name: form.name.trim().slice(0, 100), car: form.car.trim().slice(0, 40), plate: form.plate.trim().slice(0, 15) }]);
  };
  const field = (key: keyof Candidate, label: string, type = 'text') => (
    <input className={input} type={type} placeholder={label} aria-label={label} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
  );
  return (
    <div className={`${card} space-y-3`}>
      <div className="font-bold">Зарегистрировать водителя</div>
      <div className="text-sm text-neutral-600">
        1. Заполните данные. 2. Водитель ставит приложение «KG Водитель», указывает этот номер и проходит фотоконтроль.
        3. Владелец проверяет документы и одобряет, и водитель появится у вас.
      </div>
      <form className="space-y-2" onSubmit={add}>
        {field('name', 'ФИО водителя')}
        {field('phone', 'Телефон: +996 700 123 456', 'tel')}
        <div className="grid grid-cols-2 gap-2">{field('car', 'Машина')}{field('plate', 'Госномер')}</div>
        <button className={`${btnDark} w-full`}>Зарегистрировать</button>
      </form>
      {err && <div className="text-sm text-red-700">{err}</div>}
      {list.map((c) => {
        const works = drivers.some((d) => d.payPhone && last9(d.payPhone) === last9(c.phone));
        return (
          <div key={c.phone} className="flex justify-between items-center gap-2 border-t border-neutral-100 pt-2 text-sm">
            <div>
              <div className="font-semibold">{c.name || c.phone}</div>
              <div className="text-xs text-neutral-500">{[c.name ? c.phone : '', c.car, c.plate].filter(Boolean).join(' • ')}</div>
              <div className={`text-xs ${works ? 'text-emerald-700' : 'text-amber-700'}`}>{works ? 'Одобрен, работает у вас' : 'Ждём регистрацию в приложении и одобрение'}</div>
            </div>
            <button className={`${btn} !py-1`} onClick={() => save(list.filter((x) => x !== c))}>Убрать</button>
          </div>
        );
      })}
    </div>
  );
};

