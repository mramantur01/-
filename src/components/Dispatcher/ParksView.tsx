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
  DriverRow,
  SosAlert,
  STALE_AFTER_MS,
  TaxPeriod,
  driverFromDoc,
  fetchDriverBalance,
  rideFromDoc,
  watchConfig,
  watchTax
} from '../../services/ownerService';
import {
  PARK_LIMIT,
  Park,
  ParkBalance,
  ParkRate,
  addParkPayment,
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

/** Money of every driver in the list, loaded again when `reload` changes. */
const useBalances = (drivers: DriverRow[], cfg: AppConfig, taxPeriods: TaxPeriod[], ridesFrom: 'rides' | 'park_rides') => {
  const [bal, setBal] = useState<Record<string, DriverBalance>>({});
  const key = drivers.map((d) => `${d.uid}:${d.parkId}`).join();
  useEffect(() => {
    let alive = true;
    Promise.all(drivers.map((d) => fetchDriverBalance(d.uid, cfg, taxPeriods, ridesFrom).then((b) => [d.uid, b] as const).catch(() => null)))
      .then((all) => alive && setBal(Object.fromEntries(all.filter((x) => x !== null) as (readonly [string, DriverBalance])[])));
    return () => { alive = false; };
  }, [key, cfg.commissionPercent, taxPeriods, ridesFrom]);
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
      {parks.map((p) => (
        <ParkRow key={p.id} park={p} drivers={drivers} bal={bal} onEdit={() => { setEdit(p); setMsg(null); }} onView={() => onView(p.id)} onMessage={setMsg} />
      ))}
    </div>
  );
};

const ParkRow: React.FC<{
  park: Park;
  drivers: DriverRow[];
  bal: Record<string, DriverBalance>;
  onEdit: () => void;
  onView: () => void;
  onMessage: (m: string) => void;
}> = ({ park, drivers, bal, onEdit, onView, onMessage }) => {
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
  return (
    <div className={`${card} space-y-2`}>
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <div className="font-black">{park.name} {!park.active && <span className="text-xs text-red-700">отключён</span>}</div>
          <div className="text-xs text-neutral-500">{park.email || 'адрес директора не задан'} • водителей: {count}</div>
        </div>
        <div className="text-sm text-right">Берёт <b>{currentPercent(rates)}%</b> из разрешённых {park.maxPercent}%</div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Kpi label="Начислено парку" value={som(earned)} note="" />
        <Kpi label="Вы выплатили" value={som(money.paidSom)} note="" />
        <Kpi label="Осталось отдать" value={som(owed)} note="" warn={owed > 0} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={btnDark} onClick={pay}>Записать выплату</button>
        <button className={btn} onClick={onEdit}>Изменить</button>
        <button className={btn} onClick={onView}>Открыть страницу парка</button>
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
    if (!/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(email.trim())) return setErr('Напишите Google-адрес директора парка.');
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
      <label className="block text-sm">Google-адрес директора (им он войдёт на сайт)<input className={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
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
type ParkTab = 'live' | 'drivers' | 'new' | 'money' | 'sos';

export const ParkPanel: React.FC<{ parkId: string; onExit: () => void; asOwner?: boolean }> = ({ parkId, onExit, asOwner }) => {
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
  const onErr = (e: Error) => setError(e.message);

  useEffect(() => {
    const us = [watchRates(parkId, setRates), watchParkBalance(parkId, setMoney), watchConfig(setCfg), watchTax(setTaxPeriods)];
    if (!demo) {
      us.push(watchPark(parkId, setPark, onErr));
      us.push(onSnapshot(parkDriversQuery(parkId), (s) => setDrivers(s.docs.map((d) => driverFromDoc(d.id, d.data()))), onErr));
    }
    return () => us.forEach((u) => u());
  }, [parkId]);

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
    const us = drivers.flatMap((d) => [
      onSnapshot(doc(db, 'driver_locations', d.uid), (s) => {
        const v = s.data();
        setCars((all) => {
          const next = { ...all };
          if (!v) delete next[d.uid];
          else next[d.uid] = { id: d.uid, lat: Number(v.lat), lng: Number(v.lng), city: v.city || '', name: v.name || d.name, car: v.car || d.car, plate: v.plate || d.plate, busy: v.busy === true, updatedAt: v.updatedAt?.toMillis?.() || Date.now() };
          return next;
        });
      }, onErr),
      onSnapshot(query(collection(db, 'park_rides'), where('driverId', '==', d.uid), limit(2000)), (s) => {
        setRides((all) => ({ ...all, [d.uid]: s.docs.map((x) => rideFromDoc(x.id, x.data())) }));
      }, onErr),
      onSnapshot(query(collection(db, 'sos_alerts'), where('userId', '==', d.uid), limit(20)), (s) => {
        setSos((all) => ({
          ...all,
          [d.uid]: s.docs.map((x) => {
            const v = x.data();
            return { id: x.id, userId: v.userId, tripId: v.tripId || '', lat: Number(v.lat) || 0, lng: Number(v.lng) || 0, address: v.address || '', city: v.city || '', driverName: v.driverName || '', carInfo: v.carInfo || '', resolved: v.resolved === true, createdAt: v.createdAt?.toMillis?.() || Date.now(), resolvedAt: v.resolvedAt?.toMillis?.() || 0 };
          })
        }));
      }, onErr)
    ]);
    return () => us.forEach((u) => u());
  }, [ids]);

  const bal = useBalances(drivers, cfg, taxPeriods, 'park_rides');
  const mine = new Set(drivers.map((d) => d.uid));
  const online = Object.values(cars).filter((c) => mine.has(c.id) && Date.now() - c.updatedAt < STALE_AFTER_MS);
  const allRides = drivers.flatMap((d) => rides[d.uid] || []);
  const active = allRides.filter((r) => ACTIVE.includes(r.status));
  const today = allRides.filter((r) => r.status === 'COMPLETED' && r.createdAt >= todayStart());
  const alarms = drivers.flatMap((d) => sos[d.uid] || []).sort((a, b) => b.createdAt - a.createdAt);
  const waitingSos = alarms.filter((a) => !a.resolved).length;
  const earned = money.carriedSom + earnedBy(drivers, bal, parkId);
  const debt = drivers.reduce((n, d) => n + Math.max(0, bal[d.uid]?.debtSom || 0), 0);
  const percent = currentPercent(rates);
  const nameOf = (uid: string) => drivers.find((d) => d.uid === uid);

  return (
    <div className="max-w-6xl mx-auto space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-black">{park?.name || 'Таксопарк'}</h1>
          <p className="text-sm text-neutral-500">Таксопарк KG Taxi • только ваши водители{asOwner ? ' • вы смотрите как владелец' : ''}</p>
        </div>
        <button className={btn} onClick={onExit}>{asOwner ? '← К панели владельца' : '← К заказу такси'}</button>
      </div>
      {demo && <div className="p-3 rounded-xl bg-amber-100 text-amber-900 text-sm"><b>Это пример парка.</b> Имена и суммы ненастоящие.</div>}
      {error && <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-sm">Часть данных не загрузилась: {error}</div>}
      <nav className="flex flex-wrap gap-1 bg-teal-700 rounded-2xl p-2">
        {([['live', 'Карта и заказы', 0], ['drivers', 'Мои водители', 0], ['new', 'Новые водители', 0], ['money', 'Деньги', 0], ['sos', 'SOS', waitingSos]] as [ParkTab, string, number][]).map(([id, label, count]) => (
          <button key={id} onClick={() => setTab(id)} className={`px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap ${tab === id ? 'bg-white text-teal-800' : 'text-white hover:bg-teal-600'}`}>
            {label}
            {count > 0 && <span className="ml-1.5 px-1.5 rounded-lg bg-amber-300 text-neutral-900">{count}</span>}
          </button>
        ))}
      </nav>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <Kpi label="На линии" value={`${online.length} из ${drivers.length}`} note={`занято: ${online.filter((c) => c.busy).length}`} />
        <Kpi label="Поездок сегодня" value={today.length} note={som(today.reduce((n, r) => n + r.priceSom, 0))} />
        <Kpi label="Начислено парку" value={som(earned)} note={`ваш процент: ${percent}%`} />
        <Kpi label="Долги водителей" value={som(debt)} note="перед сервисом" warn={debt > 0} />
      </div>

      {tab === 'live' && (
        <div className="grid lg:grid-cols-[1.4fr_1fr] gap-3 items-start">
          <div className={card}><CarsMap cars={online} /></div>
          <div className={card}>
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
          </div>
        </div>
      )}

      {tab === 'drivers' && (
        <div className="grid md:grid-cols-2 gap-3">
          {drivers.length === 0 && <div className={`${card} text-sm text-neutral-500`}>Водителей пока нет. Добавьте их во вкладке «Новые водители».</div>}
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
                  <div className="text-xs text-neutral-500">поездок {b ? b.trips : '…'} • ваша доля {b ? som(b.parkOpenSom) : '…'}</div>
                </div>
                <div className="text-right space-y-1">
                  <div className={`font-black ${b && b.debtSom > 0 ? 'text-red-700' : 'text-emerald-700'}`}>{b ? (b.debtSom > 0 ? `долг ${som(b.debtSom)}` : 'без долга') : '…'}</div>
                  {d.payPhone && <a className={`${btn} !py-1`} href={telHref(d.payPhone)}>Позвонить</a>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'new' && <Candidates parkId={parkId} />}

      {tab === 'money' && (
        <div className="space-y-3">
          <PercentForm parkId={parkId} percent={percent} max={park?.maxPercent || 0} commission={cfg.commissionPercent} />
          <div className="grid grid-cols-3 gap-2">
            <Kpi label="Начислено парку" value={som(earned)} note="за всё время" />
            <Kpi label="Выплачено вам" value={som(money.paidSom)} note="" />
            <Kpi label="Ещё должны вам" value={som(earned - money.paidSom)} note="" />
          </div>
          <p className="text-xs text-neutral-500">Водители платят всё владельцу KG Taxi, а он отдаёт вам вашу долю. Доля считается с каждой выполненной поездки.</p>
        </div>
      )}

      {tab === 'sos' && (
        <div className="space-y-2">
          {alarms.length === 0 && <div className={`${card} text-sm text-neutral-500`}>Тревожных сигналов от ваших водителей нет.</div>}
          {alarms.map((a) => (
            <div key={a.id} className={`rounded-2xl p-3 bg-white border-2 ${a.resolved ? 'border-neutral-200' : 'border-red-400'}`}>
              <div className={`font-black ${a.resolved ? 'text-neutral-500' : 'text-red-700'}`}>{a.resolved ? 'Разобран' : '🚨 Новый сигнал'} • {fmt(a.createdAt)}</div>
              <div className="text-sm">{nameOf(a.userId)?.name} • {a.address}</div>
              <div className="flex gap-2 mt-2">
                {nameOf(a.userId)?.payPhone && <a className={btnRed} href={telHref(nameOf(a.userId)!.payPhone)}>Позвонить водителю</a>}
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

const Candidates: React.FC<{ parkId: string }> = ({ parkId }) => {
  const [phones, setPhones] = useState<string[]>([]);
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => watchCandidates(parkId, setPhones), [parkId]);
  const save = (next: string[]) => saveCandidates(parkId, next).then(() => { setPhone(''); setErr(null); }).catch((e) => setErr(e.message));
  return (
    <div className={`${card} space-y-3`}>
      <div className="text-sm text-neutral-600">
        1. Добавьте номер водителя. 2. Водитель ставит приложение «KG Водитель» и регистрируется с этим номером.
        3. Владелец проверяет документы и одобряет — водитель появится у вас.
      </div>
      <div className="flex gap-2">
        <input className={input} type="tel" placeholder="+996 700 123 456" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <button className={btnDark} onClick={() => (phone.replace(/\D/g, '').length < 9 ? setErr('Напишите номер полностью.') : save([...phones, phone.trim().slice(0, 20)]))}>Добавить</button>
      </div>
      {err && <div className="text-sm text-red-700">{err}</div>}
      {phones.map((p, i) => (
        <div key={`${p}${i}`} className="flex justify-between items-center border-t border-neutral-100 pt-2 text-sm">
          <span>{p}</span>
          <button className={`${btn} !py-1`} onClick={() => save(phones.filter((_, k) => k !== i))}>Убрать</button>
        </div>
      ))}
    </div>
  );
};
