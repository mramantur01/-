import { watchAllParkCars, watchPendingParkPayouts } from '../../services/parkTeamService';
import { watchShopApplications } from '../../services/shopJoinService';
import { watchShopPayouts } from '../../services/shopService';
import { ParkApplication, watchParkApplications } from '../../services/parkJoinService';
import { ParkApplications } from './ParkApplications';
import { AuditView } from './AuditView';
import { tooltipText } from '../../utils/tooltipText';
import { watchDriverLocations, STALE_AFTER_MS, type DriverLocation } from '../../services/ownerService';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SETTLEMENT_NAMES } from '../../data/settlements';
import { demoOn, isDemoId, setDemo } from '../../services/demo';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { User } from 'firebase/auth';
import { CITIES } from '../../data/kyrgyzstanData';
import { CityConfig } from '../../types/taxi';
import { searchKyrgyzstanAddresses, fetchRoadRoute } from '../../services/geoService';
import {
  AppConfig,
  AppRide,
  APP_TARIFFS,
  DEFAULT_CONFIG,
  DriverApplication,
  DriverBalance,
  DriverRow,
  PHOTO_TITLES,
  daysLeft,
  setTaxiLicense,
  SupportTicket,
  SosAlert,
  sosReason,
  sosUrgent,
  watchSos,
  Announcement,
  watchNews,
  sendNews,
  deleteNews,
  fetchSosPeople,
  resolveSos,
  addDriverPayment, fetchAccountNumber, fetchAccountNumbers, rateAt, fetchTopups, type Topup,
  approveApplication,
  assignDriver,
  cancelOwnRide,
  createPhoneOrder,
  fetchDriverBalance,
  fetchDriverPhone,
  driverNet,
  fetchMyRole,
  fetchPhotos,
  handApplicationToPark,
  fetchTaxReport,
  fetchTicketRide,
  setDriverTariffs,
  taxOfRides,
  saveTax,
  watchTax,
  TaxPeriod,
  TaxReportRow,
  rejectApplication,
  resolveTicket,
  replyTicket,
  watchTicketLines,
  type TicketLine,
  saveConfig,
  setDriverBlocked,
  watchActiveRides,
  watchApplications,
  watchConfig,
  watchDrivers,
  STATS_LIMIT,
  watchRidesBetween,
  fetchEarlierPassengers,
  watchTickets
} from '../../services/ownerService';
import { Kpi, Chips, btn, btnDark, btnRed, card, fmt, input, som, telHref } from './panelUi';
import { ParkPanel, ParksTab, TariffsDialog } from './ParksView';
import { CompanyAccounts } from './CompanyAccounts';
import { BusinessCompanies } from './BusinessCompanies';
import { ShopApprovals } from './ShopApprovals';
import { fetchAllCandidates, fetchMyPark, lastDigits, parkCan, setDriverPark, watchParks, type Park } from '../../services/parkService';

type Tab = 'live' | 'apps' | 'drivers' | 'prices' | 'support' | 'stats' | 'sos' | 'money' | 'news' | 'parks' | 'audit';

const STATUS_RU: Record<string, string> = {
  SEARCHING: 'Ищет водителя',
  BOOKED: 'Предзаказ принят',
  ASSIGNED: 'Водитель едет',
  ARRIVED: 'Водитель на месте',
  IN_PROGRESS: 'В поездке',
  COMPLETED: 'Выполнен',
  CANCELLED: 'Отменён'
};

/** WhatsApp needs the number with the country code and without "+". */
const waHref = (phone: string) => {
  let d = phone.replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('0')) d = `996${d.slice(1)}`;
  if (d.length === 9) d = `996${d}`;
  return `https://wa.me/${d}`;
};

const ago = (t: number) => {
  const min = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (min < 60) return `${min} мин назад`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} ч назад`;
  return fmt(t);
};

const kmBetween = (aLat: number, aLng: number, bLat: number, bLng: number) =>
  Math.hypot((aLat - bLat) * 111, (aLng - bLng) * 111 * Math.cos((aLat * Math.PI) / 180));

/** Cars on the line right now (stale ones hidden). */
const useCars = () => {
  const [all, setAll] = useState<DriverLocation[]>([]);
  const [, setTick] = useState(0);
  useEffect(() => watchDriverLocations(setAll), []);
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  return all.filter((c) => Date.now() - c.updatedAt < STALE_AFTER_MS);
};

interface Props {
  authUser: User | null;
  onGoogleLogin: () => void;
  onExit: () => void;
}

/** Dispatcher / owner panel on the website, working with the KG Taxi app's live data. */
export const OwnerWebPanel: React.FC<Props> = ({ authUser, onGoogleLogin, onExit }) => {
  const [role, setRole] = useState<string | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('live');
  const [parkApps, setParkApps] = useState<ParkApplication[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<AppRide[]>([]);
  const [apps, setApps] = useState<DriverApplication[]>([]);
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [sos, setSos] = useState<SosAlert[]>([]);
  const [cfg, setCfg] = useState<AppConfig>(DEFAULT_CONFIG);
  const [taxPeriods, setTaxPeriods] = useState<TaxPeriod[]>([]);
  const [parks, setParks] = useState<Park[]>([]);
  /** Park this account directs (undefined while checking). */
  const [myPark, setMyPark] = useState<Awaited<ReturnType<typeof fetchMyPark>> | undefined>(undefined);
  /** The owner looking at a park's own page. */
  const [viewPark, setViewPark] = useState<string | null>(null);

  useEffect(() => {
    setMyPark(undefined);
    fetchMyPark(authUser?.email || null).then(setMyPark);
  }, [authUser]);

  useEffect(() => {
    if (!authUser) { setRole(null); return; }
    setRole(undefined);
    fetchMyRole(authUser.uid).then(setRole);
  }, [authUser]);

  const isAdmin = role === 'admin';
  const isStaff = role === 'admin' || role === 'dispatcher';
  const onErr = (e: Error) => setError(e.message);

  useEffect(() => {
    if (!isStaff) return;
    const u1 = watchActiveRides(setActive, onErr);
    const u2 = watchSos(setSos, onErr);
    return () => { u1(); u2(); };
  }, [isStaff]);

  // A real alarm sounds every few seconds until somebody marks it as handled.
  const alarms = sos.filter((a) => !a.resolved && !a.id.startsWith('demo-')).length;
  useEffect(() => {
    if (!alarms) return;
    beep();
    const t = setInterval(beep, 8000);
    const title = document.title;
    document.title = `SOS (${alarms}) — ${title}`;
    return () => { clearInterval(t); document.title = title; };
  }, [alarms]);

  useEffect(() => {
    if (!isAdmin) return;
    const us = [watchApplications(setApps, onErr), watchDrivers(setDrivers, onErr), watchTickets(setTickets, onErr), watchConfig(setCfg), watchTax(setTaxPeriods), watchParks(setParks, onErr), watchParkApplications(setParkApps, onErr)];
    return () => us.forEach((u) => u());
  }, [isAdmin]);

  const [payoutWait, setPayoutWait] = useState(0);
  const [shopWait, setShopWait] = useState(0);
  const [shopPayWait, setShopPayWait] = useState(0);
  const [parkCars, setParkCars] = useState<{ parkId: string; name: string; plate: string; insuranceUntil: string; inspectionUntil: string }[]>([]);
  useEffect(() => {
    if (!isAdmin) return;
    const a = watchPendingParkPayouts(setPayoutWait);
    const b = watchAllParkCars(setParkCars);
    const c = watchShopApplications((x) => setShopWait(x.filter((y) => y.status === 'pending').length), () => {});
    const d = watchShopPayouts(null, (x) => setShopPayWait(x.filter((y) => y.status === 'pending').length), () => {});
    return () => { a(); b(); c(); d(); };
  }, [isAdmin]);
  if (!authUser) {
    return (
      <Gate title="Вход для владельца, диспетчеров и таксопарков" onExit={onExit}>
        <p className="text-sm text-neutral-600 mb-4">Войдите тем же Google-аккаунтом, что и в приложении KG Taxi.</p>
        <button className={btnDark} onClick={onGoogleLogin}>Войти через Google</button>
      </Gate>
    );
  }
  const daysTo = (d: string) => {
    const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(d.trim());
    return m ? Math.ceil((new Date(+m[3], +m[2] - 1, +m[1]).getTime() - Date.now()) / 86_400_000) : null;
  };
  if (role === undefined) return <Gate title="Проверяем доступ…" onExit={onExit} />;
  if (!isStaff && myPark === undefined) return <Gate title="Проверяем доступ…" onExit={onExit} />;
  if (!isStaff && myPark) return <ParkPanel parkId={myPark.parkId} role={myPark.role} onExit={onExit} />;
  if (isAdmin && viewPark) return <ParkPanel parkId={viewPark} onExit={() => setViewPark(null)} asOwner />;
  if (!isStaff) {
    return (
      <Gate title="Нет доступа" onExit={onExit}>
        <p className="text-sm text-neutral-600">
          Таксопарку: <a className="text-teal-700 underline" href="?panel=park-join">подайте заявку на подключение</a> или попросите владельца KG Taxi добавить ваш Google-адрес <b>{authUser.email}</b>.
          Панель диспетчеров открыта только владельцу и диспетчерам. Владелец выдаёт доступ в базе Firebase: коллекция <code>roles</code>,
          документ с вашим uid, поле <code>role</code> = <code>admin</code> или <code>dispatcher</code>.
        </p>
        <p className="text-xs text-neutral-500 mt-3 break-all">Ваш uid: {authUser.uid}</p>
      </Gate>
    );
  }

  const pendingApps = apps.filter((a) => a.status === 'pending').length;
  const expiring = parkCars.filter((c) => [c.insuranceUntil, c.inspectionUntil].some((d) => { const n = daysTo(d); return n !== null && n <= 14; })).length;
  const openTickets = tickets.filter((t) => t.status === 'open').length;
  const waiting = active.filter((r) => r.status === 'SEARCHING' && !r.scheduledAt).length;
  // The number is shown only where something waits for the owner.
  const tabs: [Tab, string, number][] = [
    ['live', 'Заказы', waiting],
    ['stats', 'Статистика', 0],
    ...(isAdmin
      ? ([
          ['apps', 'Заявки', pendingApps],
          ['drivers', 'Водители', 0],
          ['parks', 'Таксопарки', parkApps.filter((a) => a.status === 'pending').length],
          ['prices', 'Цены и правила', 0],
          ['support', 'Поддержка', openTickets]
        ] as [Tab, string, number][])
      : []),
    ['sos', 'SOS', sos.filter((a) => !a.resolved).length],
    ...(isAdmin ? ([['money', 'Деньги', 0], ['news', 'Объявления', 0], ['audit', 'Журнал', 0]] as [Tab, string, number][]) : [])
  ];

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-black">Диспетчерская KG Taxi</h1>
          <p className="text-sm text-neutral-500">{isAdmin ? 'Владелец' : 'Диспетчер'} • данные приложения в реальном времени</p>
        </div>
        <button className={btn} onClick={onExit}>← На главную</button>
      </div>
      {demoOn() && (
        <div className="mb-3 p-3 rounded-xl bg-amber-100 text-amber-900 text-sm flex items-center justify-between gap-3 flex-wrap">
          <span><b>Показаны примеры.</b> Строки с пометкой «пример», а также суммы и графики с ними — ненастоящие. В базу они не пишутся.</span>
          <button className={btn} onClick={() => setDemo(false)}>Убрать примеры</button>
        </div>
      )}
      {!demoOn() && <button className="text-xs underline text-neutral-500 mb-2" onClick={() => setDemo(true)}>Показать примеры</button>}
      {error && (
        <div className="mb-3 p-3 rounded-xl bg-amber-50 text-amber-800 text-sm">
          Часть данных не загрузилась: {error}
          <button className="ml-2 underline" onClick={() => setError(null)}>Скрыть</button>
        </div>
      )}
      {isAdmin && (payoutWait > 0 || shopWait > 0 || shopPayWait > 0 || expiring > 0 || parkApps.some((a) => a.status === 'pending')) && (
        <div className="mb-3 p-3 rounded-2xl bg-amber-50 text-amber-900 text-sm space-y-1">
          <div className="font-bold">Нужно внимание</div>
          {parkApps.filter((a) => a.status === 'pending').length > 0 && <button className="block underline" onClick={() => setTab('parks')}>Новые заявки таксопарков: {parkApps.filter((a) => a.status === 'pending').length}</button>}
          {shopWait > 0 && <button className="block underline" onClick={() => setTab('apps')}>Новые заявки кафе и магазинов: {shopWait}</button>}
          {shopPayWait > 0 && <button className="block underline" onClick={() => setTab('apps')}>Кафе и магазины просят выплату: {shopPayWait}</button>}
          {payoutWait > 0 && <button className="block underline" onClick={() => setTab('parks')}>Парки просят вывести деньги: {payoutWait}</button>}
          {expiring > 0 && <div>Машин парков со страховкой или техосмотром, что скоро кончится: {expiring}</div>}
        </div>
      )}
      {alarms > 0 && tab !== 'sos' && (
        <button className="w-full mb-3 p-3 rounded-2xl bg-red-600 text-white font-black text-left" onClick={() => setTab('sos')}>
          🚨 Тревожный сигнал SOS: {alarms}. Открыть →
        </button>
      )}
      <nav className="flex flex-wrap gap-1 bg-teal-700 rounded-2xl p-2 mb-4">
        {tabs.map(([id, label, count]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap ${tab === id ? 'bg-white text-teal-800' : 'text-white hover:bg-teal-600'}`}
          >
            {label}
            {count > 0 && <span className="ml-1.5 px-1.5 rounded-lg bg-amber-300 text-neutral-900">{count}</span>}
          </button>
        ))}
      </nav>

      {tab === 'money' && isAdmin && <div className="space-y-3"><CompanyAccounts parks={parks} /><BusinessCompanies /><MoneyTab drivers={drivers} cfg={cfg} taxPeriods={taxPeriods} /></div>}
      {tab === 'audit' && isAdmin && <AuditView />}
      {tab === 'news' && isAdmin && <NewsTab staffUid={authUser.uid} drivers={drivers.length} />}
      {tab === 'sos' && <SosTab alerts={sos} staffUid={authUser.uid} />}
      {tab === 'live' && (
        <LiveTab rides={active} dispatcherUid={authUser.uid} cfg={cfg} isAdmin={isAdmin} driverCount={drivers.length}
          pendingApps={pendingApps} openTickets={openTickets} onTab={setTab} />
      )}
      {tab === 'stats' && <StatsTab cfg={cfg} taxPeriods={taxPeriods} />}
      {tab === 'apps' && isAdmin && <div className="space-y-3"><ShopApprovals /><AppsTab apps={apps} parks={parks} /></div>}
      {tab === 'drivers' && isAdmin && <DriversTab drivers={drivers} cfg={cfg} taxPeriods={taxPeriods} parks={parks} />}
      {tab === 'parks' && isAdmin && <div className="space-y-3"><ParkApplications items={parkApps} /><ParksTab parks={parks} drivers={drivers} cfg={cfg} taxPeriods={taxPeriods} onView={setViewPark} /></div>}
      {tab === 'prices' && isAdmin && <PricesTab cfg={cfg} drivers={drivers} taxPeriods={taxPeriods} />}
      {tab === 'support' && isAdmin && <SupportTab tickets={tickets} drivers={drivers} cfg={cfg} taxPeriods={taxPeriods} />}
    </div>
  );
};

const Gate: React.FC<{ title: string; onExit: () => void; children?: React.ReactNode }> = ({ title, onExit, children }) => (
  <div className={`${card} max-w-lg mx-auto mt-10`}>
    <h2 className="text-xl font-black mb-3">{title}</h2>
    {children}
    <div><button className={`${btn} mt-4`} onClick={onExit}>← На главную</button></div>
  </div>
);

// ------------------------------------------------------------------ live board + map + phone order
type Stage = 'all' | 'search' | 'coming' | 'trip' | 'later';
const stageOf = (r: AppRide): Exclude<Stage, 'all'> =>
  r.status === 'SEARCHING' ? 'search' : r.status === 'IN_PROGRESS' ? 'trip' : r.status === 'BOOKED' ? 'later' : 'coming';
const STAGE_STEP = { search: 0, later: 0, coming: 1, trip: 2 };

const LiveTab: React.FC<{
  rides: AppRide[];
  dispatcherUid: string;
  cfg: AppConfig;
  isAdmin: boolean;
  driverCount: number;
  pendingApps: number;
  openTickets: number;
  onTab: (t: Tab) => void;
}> = ({ rides, dispatcherUid, cfg, isAdmin, driverCount, pendingApps, openTickets, onTab }) => {
  const [showPhone, setShowPhone] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [city, setCity] = useState('');
  const [stage, setStage] = useState<Stage>('all');
  const [find, setFind] = useState('');
  const [assigning, setAssigning] = useState<string | null>(null);
  const [recent, setRecent] = useState<AppRide[]>([]);
  const allCars = useCars();
  const now = Date.now();
  const today = dayStart(now);
  useEffect(() => watchRidesBetween(today - DAY, today + DAY, setRecent, () => setRecent([])), [today]);

  const [details, setDetails] = useState<AppRide | null>(null);
  const inCity = <T extends { city: string }>(x: T) => !city || x.city === city;
  const cities = [...new Set([...rides, ...allCars, ...recent].map((x) => x.city).filter(Boolean))].sort();
  const cars = allCars.filter(inCity);
  const free = cars.filter((c) => !c.busy);
  const q = find.trim().toLowerCase();
  const shownCars = q ? cars.filter((c) => `${c.name} ${c.car} ${c.plate}`.toLowerCase().includes(q)) : cars;

  const active = rides.filter(inCity);
  // Orders still without a driver come first, the longest waiting on top.
  const ordered = [...active].sort(
    (a, b) => Number(stageOf(b) === 'search') - Number(stageOf(a) === 'search') || a.createdAt - b.createdAt
  );
  const count = (s: Stage) => active.filter((r) => stageOf(r) === s).length;
  const shown = ordered.filter((r) => stage === 'all' || stageOf(r) === stage);
  const lateOrders = active.filter((r) => r.status === 'SEARCHING' && !r.scheduledAt && now - r.createdAt >= 5 * 60_000);

  const todays = recent.filter((r) => r.createdAt >= today && inCity(r));
  // Yesterday up to the same time of day, so the comparison is fair.
  const before = recent.filter((r) => r.createdAt >= today - DAY && r.createdAt < now - DAY && inCity(r)).length;
  const done = todays.filter((r) => r.status === 'COMPLETED');
  const sum = done.reduce((s, r) => s + r.priceSom, 0);
  const noDriver = todays.filter((r) => r.status === 'CANCELLED' && !r.driverId).length;
  const finished = done.length + todays.filter((r) => r.status === 'CANCELLED').length;
  const diff = before ? Math.round(((todays.length - before) / before) * 100) : null;

  const hours = Array.from({ length: new Date(now).getHours() + 1 }, (_, h) => todays.filter((r) => new Date(r.createdAt).getHours() === h).length);
  const peak = Math.max(1, ...hours);

  // Free cars nearest to the order that has waited longest.
  const target = ordered.find((r) => r.status === 'SEARCHING' && r.pickupLat);
  const nearest = free
    .map((c) => ({ car: c, km: target ? kmBetween(target.pickupLat, target.pickupLng, c.lat, c.lng) : null }))
    .sort((a, b) => (a.km ?? 0) - (b.km ?? 0));

  // A real order is offered real cars only; sample orders show the sample ones.
  const candidates = (r: AppRide) =>
    free
      .filter((c) => r.id.startsWith('demo-') || !c.id.startsWith('demo-'))
      .map((c) => ({ car: c, km: kmBetween(r.pickupLat, r.pickupLng, c.lat, c.lng) }))
      .sort((a, b) => a.km - b.km)
      .slice(0, 5);

  const assign = async (r: AppRide, driverId: string, name: string) => {
    if (!window.confirm(`Отдать заказ «${r.pickupAddress}» водителю ${name}?`)) return;
    try {
      await assignDriver(r.id, driverId, dispatcherUid);
      setMsg(`Заказ отдан водителю ${name}`);
      setAssigning(null);
    } catch (e: any) {
      setMsg(e.code === 'permission-denied' ? 'Не получилось: заказ уже занят или правила базы ещё не обновлены.' : e.message);
    }
  };

  const attention: [string, () => void][] = [
    ...(lateOrders.length ? ([[`Ждут больше 5 минут: ${lateOrders.length}`, () => setStage('search')]] as [string, () => void][]) : []),
    ...(isAdmin && pendingApps ? ([[`Заявки водителей: ${pendingApps}`, () => onTab('apps')]] as [string, () => void][]) : []),
    ...(isAdmin && openTickets ? ([[`Обращения: ${openTickets}`, () => onTab('support')]] as [string, () => void][]) : [])
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Chips items={[['', 'Все города'], ...cities.map((c) => [c, c] as [string, string])]} value={city} onChange={setCity} />
        <button className={`${btnDark} !py-3 !px-5`} onClick={() => setShowPhone(true)}>+ Заказ по телефону</button>
      </div>
      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}

      <div className={`grid grid-cols-2 sm:grid-cols-3 gap-2 ${isAdmin ? 'lg:grid-cols-6' : 'lg:grid-cols-4'}`}>
        <Kpi label="Заказов сегодня" value={todays.length} note={diff === null ? '' : `${diff >= 0 ? '+' : ''}${diff}% ко вчера`} />
        <Kpi label="Выполнено" value={done.length} note={finished ? `${Math.round((done.length / finished) * 100)}% закрытых` : ''} />
        <Kpi label="Сумма поездок" value={som(sum)} note="сегодня" />
        {isAdmin && <Kpi label="Ваша комиссия" value={som(done.reduce((n, r) => n + (r.priceSom * rateAt(cfg, r.createdAt)) / 100, 0))} note={`примерно ${cfg.commissionPercent}%`} />}
        <Kpi label="Без водителя" value={`${todays.length ? Math.round((noDriver / todays.length) * 100) : 0}%`} note={`заказов: ${noDriver}`} warn={noDriver > 0} />
        <Kpi label="Машины на линии" value={cars.length} note={isAdmin && !city ? `из ${driverCount} водителей` : `свободны ${free.length}`} />
      </div>

      {attention.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 flex flex-wrap items-center gap-2 text-sm text-amber-900">
          <b>Требует внимания:</b>
          {attention.map(([label, go]) => (
            <button key={label} className="px-3 py-1 rounded-full bg-white border border-amber-300 font-semibold" onClick={go}>
              {label} →
            </button>
          ))}
        </div>
      )}

      <div className="grid lg:grid-cols-[1.35fr_1fr] gap-3 items-start">
        <div className={card}>
          <input className={`${input} mb-2`} placeholder="🔍 Найти машину: имя или номер" value={find} onChange={(e) => setFind(e.target.value)} />
          <RidesMap rides={active} cars={shownCars} viewKey={`${city}|${q}`} />
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs mt-2">
            <span className="text-emerald-700">🚕 свободна: {shownCars.filter((c) => !c.busy).length}</span>
            <span className="text-orange-700">🚕 на заказе: {shownCars.filter((c) => c.busy).length}</span>
            <span className="text-red-700">● ждёт водителя: {count('search')}</span>
            <span className="text-cyan-700">● заказ в работе: {count('coming') + count('trip')}</span>
          </div>
        </div>

        <div className="space-y-2">
          <Chips<Stage>
            items={[
              ['all', `Все ${active.length}`],
              ['search', `Ищем ${count('search')}`],
              ['coming', `Едет к клиенту ${count('coming')}`],
              ['trip', `В поездке ${count('trip')}`],
              ...(count('later') ? ([['later', `Предзаказы ${count('later')}`]] as [Stage, string][]) : [])
            ]}
            value={stage}
            onChange={setStage}
          />
          {details && <RideDetails ride={details} commission={rateAt(cfg, details.createdAt)} onClose={() => setDetails(null)} />}
          <div className="space-y-2 lg:max-h-[520px] lg:overflow-y-auto lg:pr-1">
            {shown.length === 0 && <div className={`${card} text-sm text-neutral-500`}>Здесь сейчас заказов нет.</div>}
            {shown.map((r) => {
              const waitMin = Math.round((now - r.createdAt) / 60000);
              const late = lateOrders.includes(r);
              const near = free.filter((c) => r.pickupLat && kmBetween(r.pickupLat, r.pickupLng, c.lat, c.lng) <= 3).length;
              const step = STAGE_STEP[stageOf(r)];
              return (
                <div key={r.id} className={`rounded-2xl border p-3 ${late ? 'border-red-300 bg-red-50' : 'border-neutral-200 bg-white'}`}>
                  <div className="flex justify-between gap-2">
                    <div className={`font-bold ${late ? 'text-red-700' : ''}`}>
                      {r.status === 'SEARCHING' && !r.scheduledAt ? `Ждёт ${waitMin} мин` : STATUS_RU[r.status] || r.status}
                      {r.scheduledAt ? ` • на ${fmt(r.scheduledAt)}` : ''}
                    </div>
                    <div className="font-black whitespace-nowrap">{som(r.priceSom)}</div>
                  </div>
                  <div className="text-sm mt-1">{r.pickupAddress} → {r.dropoffAddress}</div>
                  <div className="text-xs mt-1 text-neutral-600">
                    {r.tariffName} • {r.paymentMethod} • {r.city} • {r.passengerName}
                    {r.driverName ? ` • водитель ${r.driverName} ${r.driverCar} ${r.driverPlate}` : ''}
                  </div>
                  {r.comment && <div className="text-xs text-amber-700 mt-1">{r.comment.replace(/ • PIN \d{4}/, '')}</div>}
                  <div className="flex gap-1 mt-2" aria-hidden="true">
                    {[1, 2, 3].map((i) => <span key={i} className={`h-1 flex-1 rounded ${i <= step + (step === 2 ? 1 : 0) ? 'bg-teal-500' : 'bg-neutral-200'}`} />)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    {r.status === 'SEARCHING' && !r.scheduledAt && (
                      <button className={btnDark} onClick={() => setAssigning(assigning === r.id ? null : r.id)}>Назначить водителя</button>
                    )}
                    <button className={btn} onClick={() => setDetails(r)}>Подробнее</button>
                    {r.passengerPhone && <a className={btn} href={telHref(r.passengerPhone)}>Позвонить</a>}
                    {r.passengerPhone && <a className={btn} href={waHref(r.passengerPhone)} target="_blank" rel="noreferrer">WhatsApp</a>}
                    {r.status === 'SEARCHING' && <span className="text-xs text-neutral-600">Свободных рядом (3 км): <b>{near}</b></span>}
                    {r.passengerId === dispatcherUid && ['SEARCHING', 'BOOKED', 'ASSIGNED', 'ARRIVED'].includes(r.status) && (
                      <button
                        className={btnRed}
                        onClick={async () => {
                          try { await cancelOwnRide(r.id, 'Отменил диспетчер'); setMsg('Заказ отменён'); } catch (e: any) { setMsg(e.message); }
                        }}
                      >
                        Отменить
                      </button>
                    )}
                  </div>
                  {assigning === r.id && r.status === 'SEARCHING' && (
                    <div className="mt-2 border-t border-neutral-200 pt-1">
                      {candidates(r).map(({ car, km }) => (
                        <div key={car.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                          <span>{car.name} <span className="text-neutral-500">{car.car} {car.plate} • {km.toFixed(1)} км</span></span>
                          <button className={`${btn} !py-1`} onClick={() => assign(r, car.id, car.name)}>Назначить</button>
                        </div>
                      ))}
                      {candidates(r).length === 0 && <div className="text-sm text-neutral-500 py-1">Свободных водителей на линии нет.</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-xs text-neutral-500">
            Красным — заказ ждёт водителя больше 5 минут. Отменить можно заказы, созданные по телефону; заказ пассажира отменяет сам пассажир.
          </p>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-3 items-start">
        <div className={card}>
          <div className="text-sm font-bold mb-3">Заказы по часам сегодня</div>
          <div className="flex items-end gap-px h-28">
            {hours.map((n, h) => (
              <span key={h} title={`${h}:00 — ${n}`} className="flex-1 bg-teal-500 rounded-t" style={{ height: `${(n / peak) * 100}%` }} />
            ))}
          </div>
          <div className="flex justify-between text-xs text-neutral-500 mt-1"><span>00:00</span><span>сейчас</span></div>
          <div className="text-xs text-neutral-500 mt-1">Больше всего за час: {Math.max(0, ...hours)}</div>
        </div>
        <div className={card}>
          <div className="text-sm font-bold mb-1">Свободные водители: {free.length}</div>
          {target && <div className="text-xs text-neutral-500 mb-1">Ближайшие к заказу «{target.pickupAddress}»</div>}
          {nearest.slice(0, 5).map(({ car, km }) => (
            <div key={car.id} className="flex justify-between gap-2 text-sm py-1.5 border-t border-neutral-100">
              <span>{car.name} <span className="text-neutral-500">{car.car} {car.plate}</span></span>
              {km !== null && <span className="text-neutral-500 whitespace-nowrap">{km.toFixed(1)} км</span>}
            </div>
          ))}
          {nearest.length > 5 && <div className="text-xs text-neutral-500 pt-1">Ещё {nearest.length - 5}</div>}
          {nearest.length === 0 && <div className="text-sm text-neutral-500">Свободных машин сейчас нет.</div>}
        </div>
        <div className={card}>
          <div className="text-sm font-bold mb-1">Последние заказы</div>
          {todays.slice(0, 6).map((r) => (
            <div key={r.id} className="flex justify-between gap-2 text-sm py-1.5 border-t border-neutral-100">
              <span>
                <span className={r.status === 'CANCELLED' ? 'text-red-700' : ''}>{STATUS_RU[r.status] || r.status}</span>{' '}
                <span className="text-neutral-500">{som(r.priceSom)}</span>
              </span>
              <span className="text-neutral-500 whitespace-nowrap">{ago(r.createdAt)}</span>
            </div>
          ))}
          {todays.length === 0 && <div className="text-sm text-neutral-500">Сегодня заказов ещё не было.</div>}
        </div>
      </div>

      {showPhone && (
        <PhoneOrderDialog
          dispatcherUid={dispatcherUid}
          cfg={cfg}
          onClose={() => setShowPhone(false)}
          onDone={(t) => { setShowPhone(false); setMsg(t); }}
        />
      )}
    </div>
  );
};

const Stat: React.FC<{ label: string; value: React.ReactNode; warn?: boolean }> = ({ label, value, warn }) => (
  <div className={`rounded-2xl p-3 ${warn ? 'bg-red-50 text-red-800' : 'bg-white border border-neutral-200'}`}>
    <div className="text-xs text-neutral-500">{label}</div>
    <div className="text-xl font-black">{value}</div>
  </div>
);

/** Map of active orders and of the cars on the line. It moves only when the city or the search changes. */
const RidesMap: React.FC<{ rides: AppRide[]; cars: DriverLocation[]; viewKey: string }> = ({ rides, cars, viewKey }) => {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitted = useRef<string | null>(null);
  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { zoomControl: true }).setView([42.8746, 74.6122], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current?.remove(); map.current = null; fitted.current = null; };
  }, []);
  useEffect(() => {
    if (!layer.current || !map.current) return;
    layer.current.clearLayers();
    const pts: L.LatLngExpression[] = [];
    rides.forEach((r) => {
      if (r.pickupLat) {
        const color = r.status === 'SEARCHING' ? '#d32f2f' : '#0097a7';
        L.circleMarker([r.pickupLat, r.pickupLng], { radius: 8, color, fillColor: color, fillOpacity: 0.8 })
          .bindTooltip(tooltipText(`${STATUS_RU[r.status] || r.status}: ${r.pickupAddress}`))
          .addTo(layer.current!);
        pts.push([r.pickupLat, r.pickupLng]);
      }
    });
    cars.forEach((c) => {
      const color = c.busy ? '#e65100' : '#05944f';
      L.marker([c.lat, c.lng], {
        icon: L.divIcon({ className: '', html: `<div style="font-size:16px;border:3px solid ${color};border-radius:50%;background:#fff;width:26px;height:26px;line-height:20px;text-align:center">🚕</div>`, iconSize: [26, 26], iconAnchor: [13, 13] })
      })
        .bindTooltip(tooltipText(`${c.busy ? 'На заказе' : 'Свободен'}: ${c.name} ${c.car} ${c.plate}`))
        .addTo(layer.current!);
      pts.push([c.lat, c.lng]);
    });
    if (pts.length > 0 && fitted.current !== viewKey) {
      map.current.fitBounds(L.latLngBounds(pts).pad(0.2), { maxZoom: 14 });
      fitted.current = viewKey;
    }
  }, [rides, cars, viewKey]);
  return <div ref={el} style={{ height: 460, borderRadius: 12 }} className="relative z-0" />;
};

const PhoneOrderDialog: React.FC<{ dispatcherUid: string; cfg: AppConfig; onClose: () => void; onDone: (m: string) => void }> = ({
  dispatcherUid, cfg, onClose, onDone
}) => {
  const [city, setCity] = useState<CityConfig>(CITIES[0]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+996 ');
  const [from, setFrom] = useState<{ name: string; lat: number; lng: number } | null>(null);
  const [to, setTo] = useState<{ name: string; lat: number; lng: number } | null>(null);
  const [tariff, setTariff] = useState('econom');
  const [km, setKm] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const t = APP_TARIFFS.find((x) => x.id === tariff)!;
  const priceCfg = cfg.cityTariffs[city.name.ru]?.[tariff] ?? cfg.tariffs[tariff];
  const base = priceCfg?.baseSom ?? t.base;
  const perKm = priceCfg?.perKmSom ?? t.perKm;
  const price = km != null ? Math.round(base + km * perKm) : null;
  useEffect(() => {
    if (!from || !to) { setKm(null); return; }
    fetchRoadRoute(from, to).then((r) => setKm(Math.round(r.distanceKm * 10) / 10)).catch(() => setKm(null));
  }, [from, to]);
  const submit = async () => {
    if (!from || !to || price == null) { setErr('Укажите откуда и куда'); return; }
    if (phone.replace(/\D/g, '').length < 9) { setErr('Введите телефон клиента'); return; }
    setBusy(true);
    try {
      await createPhoneOrder({
        dispatcherUid, clientName: name, clientPhone: phone.trim(), city: city.name.ru,
        pickupAddress: from.name, pickupLat: from.lat, pickupLng: from.lng,
        dropoffAddress: to.name, dropoffLat: to.lat, dropoffLng: to.lng,
        priceSom: price, tariffId: tariff, tariffName: t.name
      });
      onDone(`Заказ для ${name || 'клиента'} отправлен водителям • ${price} сом`);
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[2000] bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl p-5 w-full max-w-md space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-black">Заказ по телефону</h3>
        <select className={input} value={city.id} onChange={(e) => setCity(CITIES.find((c) => c.id === e.target.value) || CITIES[0])}>
          {CITIES.filter((c) => c.id !== 'intercity').map((c) => <option key={c.id} value={c.id}>{c.name.ru}</option>)}
        </select>
        <input className={input} placeholder="Имя клиента" value={name} onChange={(e) => setName(e.target.value)} />
        <input className={input} placeholder="Телефон клиента" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <AddressSearch label="Откуда" city={city} value={from} onPick={setFrom} />
        <AddressSearch label="Куда" city={city} value={to} onPick={setTo} />
        <select className={input} value={tariff} onChange={(e) => setTariff(e.target.value)}>
          {APP_TARIFFS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <div className="text-sm">{km != null ? `${km} км • цена ${price} сом (оплата наличными водителю)` : 'Цена появится после выбора адресов'}</div>
        {err && <div className="text-sm text-red-700">{err}</div>}
        <div className="flex gap-2 justify-end">
          <button className={btn} onClick={onClose}>Отмена</button>
          <button className={btnDark} disabled={busy} onClick={submit}>{busy ? 'Отправляем…' : 'Отправить водителям'}</button>
        </div>
      </div>
    </div>
  );
};

const AddressSearch: React.FC<{
  label: string;
  city: CityConfig;
  value: { name: string } | null;
  onPick: (p: { name: string; lat: number; lng: number }) => void;
}> = ({ label, city, value, onPick }) => {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<{ name: string; address: string; lat: number; lng: number }[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return; }
    const id = setTimeout(() => searchKyrgyzstanAddresses(q, city).then((r) => setRes(r as any)).catch(() => setRes([])), 350);
    return () => clearTimeout(id);
  }, [q, city]);
  return (
    <div>
      <input className={input} placeholder={value ? `${label}: ${value.name}` : `${label}: улица, дом или место`} value={q} onChange={(e) => setQ(e.target.value)} />
      {res.length > 0 && (
        <div className="border border-neutral-200 rounded-xl mt-1 max-h-48 overflow-y-auto">
          {res.map((r, i) => (
            <button
              key={i}
              className="block w-full text-left px-3 py-2 text-sm hover:bg-neutral-50"
              onClick={() => { onPick({ name: r.name, lat: r.lat, lng: r.lng }); setQ(''); setRes([]); }}
            >
              <div className="font-semibold">{r.name}</div>
              <div className="text-xs text-neutral-500">{r.address}</div>
            </button>
          ))}
        </div>
      )}
      {value && <div className="text-xs text-emerald-700 mt-1">✓ {label}: {value.name}</div>}
    </div>
  );
};

// ------------------------------------------------------------------ stats
const DAY = 24 * 60 * 60_000;
const COLOR = { done: '#0d9488', none: '#e5484d', cancelled: '#f5a524', other: '#a3a3a3' };

/** "No driver": cancelled before anybody accepted the order. */
const outcome = (r: AppRide): keyof typeof COLOR =>
  r.status === 'COMPLETED' ? 'done' : r.status === 'CANCELLED' ? (r.driverId ? 'cancelled' : 'none') : 'other';

const dayStart = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** yyyy-mm-dd of the local day, as date inputs use it. */
const isoDay = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const shortDay = (t: number) => new Date(t).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });

const StackedBars: React.FC<{ bars: { label: string; title: string; parts: [string, number][] }[] }> = ({ bars }) => {
  const max = Math.max(1, ...bars.map((b) => b.parts.reduce((n, p) => n + p[1], 0)));
  const every = Math.ceil(bars.length / 12);
  return (
    <div className="flex items-end gap-0.5 h-32">
      {bars.map((b, i) => (
        <div key={i} className="flex-1 min-w-0 flex flex-col justify-end h-full" title={b.title}>
          {b.parts.map(([color, n], k) => (n > 0 ? <div key={k} style={{ height: `${(n / max) * 80}%`, minHeight: 3, background: color }} /> : null))}
          <div className="text-[10px] text-neutral-500 text-center h-4 whitespace-nowrap">{i % every === 0 ? b.label : ''}</div>
        </div>
      ))}
    </div>
  );
};

const Legend: React.FC = () => (
  <div className="flex flex-wrap gap-3 text-xs text-neutral-600 mt-2">
    {([['done', 'выполнено'], ['none', 'нет водителя'], ['cancelled', 'отменено'], ['other', 'в работе']] as const).map(([k, label]) => (
      <span key={k}><span className="inline-block w-2.5 h-2.5 rounded-full mr-1" style={{ background: COLOR[k] }} />{label}</span>
    ))}
  </div>
);

/** Where orders were left without a car. */
const UnservedMap: React.FC<{ rides: AppRide[] }> = ({ rides }) => {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { zoomControl: true }).setView([42.8746, 74.6122], 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current?.remove(); map.current = null; };
  }, []);
  const points = rides.filter((r) => r.pickupLat);
  const key = points.map((r) => r.id).join();
  useEffect(() => {
    if (!layer.current || !map.current) return;
    layer.current.clearLayers();
    points.forEach((r) => {
      L.circleMarker([r.pickupLat, r.pickupLng], { radius: 7, stroke: false, fillColor: COLOR.none, fillOpacity: 0.6 })
        .bindTooltip(tooltipText(`${fmt(r.createdAt)}: ${r.pickupAddress}`))
        .addTo(layer.current!);
    });
    if (points.length > 0) map.current.fitBounds(L.latLngBounds(points.map((r) => [r.pickupLat, r.pickupLng])).pad(0.2), { maxZoom: 14 });
  }, [key]);
  return <div ref={el} style={{ height: 300, borderRadius: 12 }} />;
};

const StatsTab: React.FC<{ cfg: AppConfig; taxPeriods: TaxPeriod[] }> = ({ cfg, taxPeriods }) => {
  const today = dayStart(Date.now());
  const [period, setPeriod] = useState<number | 'custom'>(7);
  const [fromDay, setFromDay] = useState(() => isoDay(today - 6 * DAY));
  const [toDay, setToDay] = useState(() => isoDay(today));
  const [city, setCity] = useState('');
  const [all, setAll] = useState<AppRide[]>([]);
  const [earlier, setEarlier] = useState<Set<string> | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const parsed = (v: string) => new Date(`${v}T00:00:00`).getTime();
  const to = period === 'custom' ? parsed(toDay) || today : today;
  const from = Math.min(period === 'custom' ? parsed(fromDay) || today : today - (period - 1) * DAY, to);
  const end = dayStart(to + DAY + DAY / 2);

  useEffect(() => {
    setErr(null);
    return watchRidesBetween(from, end, setAll, (e) => setErr(e.message));
  }, [from, end]);
  useEffect(() => {
    let alive = true;
    setEarlier(null);
    fetchEarlierPassengers(from).then((p) => alive && setEarlier(p)).catch(() => {});
    return () => { alive = false; };
  }, [from]);

  const cities = [...new Set(all.map((r) => r.city).filter(Boolean))].sort();
  const rides = city ? all.filter((r) => r.city === city) : all;
  const by = (k: keyof typeof COLOR) => rides.filter((r) => outcome(r) === k);
  const done = by('done');
  const none = by('none');
  const cancelled = by('cancelled');
  const other = by('other');
  const share = (n: number) => (rides.length ? Math.round((n / rides.length) * 100) : 0);
  const revenue = done.reduce((s, r) => s + r.priceSom, 0);
  const commission = Math.round(done.reduce((s, r) => s + (r.priceSom * rateAt(cfg, r.createdAt)) / 100, 0));
  const tax = taxOfRides(done, taxPeriods);
  const newPassengers = earlier ? new Set(rides.map((r) => r.passengerId).filter((id) => id && !earlier.has(id))).size : null;

  const parts = (list: AppRide[]): [string, number][] =>
    (['other', 'none', 'cancelled', 'done'] as const).map((k) => [COLOR[k], list.filter((r) => outcome(r) === k).length]);
  const describe = (list: AppRide[]) =>
    `заказов ${list.length}, выполнено ${list.filter((r) => outcome(r) === 'done').length}, без водителя ${list.filter((r) => outcome(r) === 'none').length}`;

  // One bar per day; long periods are shown by weeks.
  const dayCount = Math.max(1, Math.round((end - from) / DAY));
  const step = dayCount > 31 ? 7 : 1;
  const days = Array.from({ length: Math.ceil(dayCount / step) }, (_, i) => {
    const start = dayStart(from + i * step * DAY + DAY / 2);
    const stop = dayStart(from + (i + 1) * step * DAY + DAY / 2);
    const list = rides.filter((r) => r.createdAt >= start && r.createdAt < stop);
    return { label: shortDay(start), title: `${shortDay(start)}: ${describe(list)}`, parts: parts(list) };
  });
  const hours = Array.from({ length: 24 }, (_, h) => {
    const list = rides.filter((r) => new Date(r.createdAt).getHours() === h);
    return { label: String(h).padStart(2, '0'), title: `${h}:00 — ${describe(list)}`, parts: parts(list) };
  });

  const reasons = Object.entries(
    [...none, ...cancelled].reduce<Record<string, number>>((m, r) => { const k = r.cancelReason || 'Без причины'; m[k] = (m[k] || 0) + 1; return m; }, {})
  ).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const top = Object.entries(
    done.reduce<Record<string, { trips: number; sum: number }>>((m, r) => {
      const k = r.driverName || 'Без имени';
      m[k] = m[k] || { trips: 0, sum: 0 };
      m[k].trips++;
      m[k].sum += r.priceSom;
      return m;
    }, {})
  ).sort((a, b) => b[1].trips - a[1].trips).slice(0, 10);

  const exportCsv = () => {
    const head = ['Дата', 'Город', 'Откуда', 'Куда', 'Тариф', 'Цена', 'Статус', 'Оплата', 'Пассажир', 'Водитель', 'Причина отмены'];
    const rows = rides.map((r) => [fmt(r.createdAt), r.city, r.pickupAddress, r.dropoffAddress, r.tariffName, r.priceSom, STATUS_RU[r.status] || r.status, r.paymentMethod, r.passengerName, r.driverName, r.cancelReason]);
    // A leading = + - @ would run as a formula in Excel.
    const cell = (c: unknown) => `"${String(c ?? '').replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`;
    const csv = '\ufeff' + [head, ...rows].map((row) => row.map(cell).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `kgtaxi-${isoDay(from)}_${isoDay(to)}.csv`;
    a.click();
  };

  // Ring of outcomes.
  let angle = 0;
  const ring = ([['done', done], ['none', none], ['cancelled', cancelled], ['other', other]] as const)
    .map(([k, list]) => {
      const start = angle;
      angle += rides.length ? (list.length / rides.length) * 100 : 0;
      return `${COLOR[k]} ${start}% ${angle}%`;
    })
    .join(', ');

  return (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap items-center">
        <Chips<number | 'custom'> items={[[1, 'Сегодня'], [7, '7 дней'], [30, '30 дней'], [90, '90 дней'], ['custom', '📅 Даты']]} value={period} onChange={setPeriod} />
        <select className="px-3 py-2 rounded-xl border border-neutral-300 text-sm bg-white" value={city} onChange={(e) => setCity(e.target.value)} aria-label="Город">
          <option value="">Все города</option>
          {cities.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <button className={`${btn} ml-auto`} onClick={exportCsv} disabled={rides.length === 0}>Скачать Excel</button>
      </div>
      {period === 'custom' && (
        <div className="flex gap-2 items-center flex-wrap text-sm">
          <input type="date" className="px-3 py-2 rounded-xl border border-neutral-300 bg-white" value={fromDay} onChange={(e) => setFromDay(e.target.value)} aria-label="С даты" />
          —
          <input type="date" className="px-3 py-2 rounded-xl border border-neutral-300 bg-white" value={toDay} onChange={(e) => setToDay(e.target.value)} aria-label="По дату" />
        </div>
      )}
      {err && <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-sm">Не загрузилось: {err}</div>}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Stat label={`Заказов • выполнено ${done.length}`} value={rides.length} />
        <Stat label={`Нет водителя • ${none.length}`} value={`${share(none.length)}%`} warn={none.length > 0} />
        <Stat label="Отменено" value={cancelled.length} />
        <Stat label={taxPeriods.length ? `Ваш доход • налог ${som(tax)}` : `Ваш доход (комиссия ${cfg.commissionPercent}%)`} value={som(commission)} />
        <Stat label="Новые пассажиры" value={newPassengers ?? '…'} />
      </div>
      <div className="text-sm text-neutral-600">Сумма выполненных заказов: <b>{som(revenue)}</b></div>
      <div className={card}>
        <div className="font-bold mb-2">{step === 7 ? 'Заказы по неделям' : 'Заказы по дням'}</div>
        <StackedBars bars={days} />
        <Legend />
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <div className={card}>
          <div className="font-bold mb-2">Итоги заказов</div>
          <div className="flex items-center gap-4">
            <div className="w-28 h-28 rounded-full shrink-0 flex items-center justify-center" style={{ background: rides.length ? `conic-gradient(${ring})` : '#e5e5e5' }}>
              <div className="w-20 h-20 rounded-full bg-white flex items-center justify-center font-black text-lg">{share(done.length)}%</div>
            </div>
            <div className="text-sm space-y-1">
              <div>Выполнено: <b>{done.length}</b></div>
              <div>Нет водителя: <b>{none.length}</b></div>
              <div>Отменено: <b>{cancelled.length}</b></div>
              {other.length > 0 && <div>В работе: <b>{other.length}</b></div>}
            </div>
          </div>
        </div>
        <div className={card}>
          <div className="font-bold mb-2">По часам: когда не хватает машин</div>
          <StackedBars bars={hours} />
        </div>
      </div>
      <div className={card}>
        <div className="font-bold mb-1">Где не нашлось водителя ({none.length})</div>
        <div className="text-xs text-neutral-500 mb-2">Сюда стоит звать водителей. Это заказы, отменённые, пока их никто не принял.</div>
        <UnservedMap rides={none} />
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <div className={card}>
          <div className="font-bold mb-2">Почему отменяют</div>
          {reasons.length === 0 && <div className="text-sm text-neutral-500">Отмен нет.</div>}
          {reasons.map(([k, n]) => (
            <div key={k} className="text-sm py-1">
              <div className="flex justify-between gap-2"><span>{k}</span><b>{n}</b></div>
              <div className="h-2 rounded" style={{ width: `${(n / reasons[0][1]) * 100}%`, background: COLOR.cancelled }} />
            </div>
          ))}
        </div>
        <div className={card}>
          <div className="font-bold mb-2">Лучшие водители</div>
          {top.length === 0 && <div className="text-sm text-neutral-500">Пока нет выполненных поездок.</div>}
          {top.map(([n, v], i) => <div key={n} className="flex justify-between text-sm py-1"><span>{i + 1}. {n}</span><span>{v.trips} поезд. • {som(v.sum)}</span></div>)}
        </div>
      </div>
      <TripList rides={rides} cfg={cfg} />
      {all.length >= STATS_LIMIT && <div className="text-xs text-amber-700">Показаны последние {STATS_LIMIT} заказов периода. Для полного отчёта выберите период короче.</div>}
    </div>
  );
};

// ------------------------------------------------------------------ one trip
const RideDetails: React.FC<{ ride: AppRide; commission: number; onClose: () => void }> = ({ ride, commission, onClose }) => {
  const [driverPhone, setDriverPhone] = useState('');
  useEffect(() => {
    let alive = true;
    if (ride.driverId) fetchDriverPhone(ride.driverId).then((p) => alive && setDriverPhone(p));
    return () => { alive = false; };
  }, [ride.driverId]);
  const done = ride.status === 'COMPLETED';
  const net = driverNet(ride.priceSom, commission);
  const line = (label: string, value: React.ReactNode) => (
    <div className="flex justify-between gap-3"><span className="text-neutral-500">{label}</span><span className="text-right">{value}</span></div>
  );
  return (
    <div className="fixed inset-0 z-[2000] bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-1 text-sm max-h-[90vh] overflow-y-auto" role="dialog" aria-label="Детали поездки" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-black text-lg">Детали поездки</h3>
        <div className="text-neutral-500">{STATUS_RU[ride.status] || ride.status} • {ride.city} • № {ride.id.slice(0, 8)}</div>
        <div className="py-2">
          <div>○ {ride.pickupAddress}</div>
          {ride.stopAddress && <div>◦ {ride.stopAddress}</div>}
          <div>● {ride.dropoffAddress}</div>
          {ride.pickupLat !== 0 && <a className="underline text-teal-700" href={`https://www.openstreetmap.org/?mlat=${ride.pickupLat}&mlon=${ride.pickupLng}#map=17/${ride.pickupLat}/${ride.pickupLng}`} target="_blank" rel="noreferrer">Место посадки на карте</a>}
        </div>
        {([['Заказ создан', ride.createdAt], ['На время', ride.scheduledAt], ['Водитель принял', ride.acceptedAt], ['Водитель на месте', ride.arrivedAt], ['Поехали', ride.startedAt], ['Завершён', ride.completedAt], ['Отменён', ride.cancelledAt]] as [string, number | undefined][])
          .map(([label, at]) => at ? <React.Fragment key={label}>{line(label, new Date(at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }))}</React.Fragment> : null)}
        {ride.startedAt > 0 && ride.completedAt > ride.startedAt && line('В пути', `${Math.floor((ride.completedAt - ride.startedAt) / 60000)} мин ${Math.floor((ride.completedAt - ride.startedAt) / 1000) % 60} сек`)}
        {ride.cancelReason && line('Причина отмены', ride.cancelReason)}
        {line('Пассажир', <>{ride.passengerName}{ride.passengerPhone && ` • ${ride.passengerPhone}`}</>)}
        {line('Водитель', ride.driverName ? `${ride.driverName} • ${ride.driverPlate}` : 'не назначен')}
        {ride.driverCar && line('Машина', ride.driverCar)}
        {line('Тариф, оплата', `${ride.tariffName}, ${ride.paymentMethod}`)}
        {ride.comment && line('Комментарий', ride.comment.replace(/ • PIN \d{4}/, ''))}
        {ride.seats > 0 && line('Мест', ride.seats)}
        {ride.driverRating > 0 && line('Оценка водителю', `${ride.driverRating} из 5`)}
        {!!ride.driverTags?.length && line('Что отметил пассажир', ride.driverTags.join(', '))}
        {ride.passengerRating > 0 && line('Оценка пассажиру', `${ride.passengerRating} из 5`)}
        {!!ride.passengerRatingReasons?.length && line('Что отметил водитель', ride.passengerRatingReasons.join(', '))}
        {ride.waitingFeeSom > 0 && line('В том числе ожидание', som(ride.waitingFeeSom))}
        {ride.tipSom > 0 && line('Чаевые', som(ride.tipSom))}
        {line('Цена', som(ride.priceSom))}
        {done && line(`Ваша комиссия ${commission}%`, som(ride.priceSom - net))}
        {done && line('Водителю', som(net))}
        <div className="flex flex-wrap gap-2 pt-3">
          {ride.passengerPhone && <a className={btn} href={telHref(ride.passengerPhone)}>Позвонить пассажиру</a>}
          {driverPhone && <a className={btn} href={telHref(driverPhone)}>Позвонить водителю</a>}
          <button className={`${btnDark} ml-auto`} onClick={onClose}>Закрыть</button>
        </div>
      </div>
    </div>
  );
};

/** Trips of the chosen period, newest first, 20 at a time. */
const TripList: React.FC<{ rides: AppRide[]; cfg: AppConfig }> = ({ rides, cfg }) => {
  const [limit, setLimit] = useState(20);
  const [open, setOpen] = useState<AppRide | null>(null);
  return (
    <div className={card}>
      <div className="font-bold mb-1">Поездки ({rides.length})</div>
      <div className="text-xs text-neutral-500 mb-2">Нажмите на поездку, чтобы увидеть детали.</div>
      {rides.length === 0 && <div className="text-sm text-neutral-500">За этот период заказов нет.</div>}
      {rides.slice(0, limit).map((r) => (
        <button key={r.id} className="w-full text-left py-2 border-t border-neutral-100 text-sm hover:bg-neutral-50" onClick={() => setOpen(r)}>
          <div className="flex justify-between gap-2"><span className="text-neutral-500">{fmt(r.createdAt)} • {STATUS_RU[r.status] || r.status}</span><b className="whitespace-nowrap">{som(r.priceSom)}</b></div>
          <div>{r.pickupAddress} → {r.dropoffAddress}</div>
        </button>
      ))}
      {rides.length > limit && <button className={`${btn} mt-2`} onClick={() => setLimit(limit + 20)}>Показать ещё</button>}
      {open && <RideDetails ride={open} commission={rateAt(cfg, open.createdAt)} onClose={() => setOpen(null)} />}
    </div>
  );
};

// ------------------------------------------------------------------ applications
const AppsTab: React.FC<{ apps: DriverApplication[]; parks: Park[] }> = ({ apps, parks }) => {
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [picked, setPicked] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const now = Date.now();
  const count = (st: string) => apps.filter((a) => a.status === st).length;
  const pending = apps.filter((a) => a.status === 'pending');
  const lately = (st: string) => apps.filter((a) => a.status === st && now - a.reviewedAt < 7 * DAY).length;
  // New ones: whoever waits longest comes first.
  const shown = apps.filter((a) => a.status === filter).sort((a, b) => (filter === 'pending' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt));
  const open = shown.find((a) => a.uid === picked) || shown[0];
  const old = pending.filter((a) => now - a.createdAt > DAY).length;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Kpi label="Ждут решения" value={pending.length} note="" />
        <Kpi label="Ждут дольше суток" value={old} note="" warn={old > 0} />
        <Kpi label="Одобрено за 7 дней" value={lately('approved')} note="" />
        <Kpi label="Отклонено за 7 дней" value={lately('rejected')} note="" />
      </div>
      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
      <Chips
        items={[['pending', `Новые (${count('pending')})`], ['approved', `Одобренные (${count('approved')})`], ['rejected', `Отклонённые (${count('rejected')})`]]}
        value={filter}
        onChange={setFilter}
      />
      {!open && <div className={`${card} text-sm text-neutral-500`}>{filter === 'pending' ? 'Новых заявок нет.' : 'Здесь пока пусто.'}</div>}
      {open && (
        <div className="grid lg:grid-cols-[1fr_2.4fr] gap-3 items-start">
          <div className="space-y-2 lg:max-h-[760px] lg:overflow-y-auto">
            {shown.map((a) => (
              <button
                key={a.uid}
                onClick={() => { setPicked(a.uid); setMsg(null); }}
                className={`w-full text-left rounded-2xl bg-white p-3 border-2 ${a.uid === open.uid ? 'border-teal-600' : 'border-neutral-200'}`}
              >
                <div className="font-bold">{a.fullName}</div>
                <div className="text-xs text-neutral-500">{a.car} • {a.city}</div>
                <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs ${a.status === 'pending' && now - a.createdAt > DAY ? 'bg-red-50 text-red-700' : 'bg-neutral-100 text-neutral-600'}`}>
                  {a.status === 'pending' && now - a.createdAt > DAY ? `ждёт ${Math.floor((now - a.createdAt) / DAY)} дн.` : ago(a.createdAt)}
                </span>
              </button>
            ))}
          </div>
          <ApplicationView key={open.uid} app={open} parks={parks} onDone={(t) => { setPicked(null); setMsg(t); }} />
        </div>
      )}
    </div>
  );
};

const CHECKS = ['Лицо совпадает с паспортом', 'Права действуют', 'Номер на фото совпадает', 'Машина чистая и целая', 'Есть страховка', 'Есть лицензия такси'];
const MAIN_PHOTOS = ['license', 'passport', 'driver_face', 'car_front', 'car_left', 'car_interior'];
const REASONS = ['Не те фото', 'Фото не читается', 'Права просрочены', 'Машина не подходит'];

/** One application with everything needed to decide, on one screen. */
const ApplicationView: React.FC<{ app: DriverApplication; parks: Park[]; onDone: (message: string) => void }> = ({ app, parks, onDone }) => {
  const [parkId, setParkId] = useState('');
  const [invitedBy, setInvitedBy] = useState('');
  useEffect(() => {
    fetchAllCandidates().then((all) => {
      const found = all[lastDigits(app.phone)] || '';
      if (found && app.phone) {
        setInvitedBy(found);
        setParkId(found);
        // The park looks first: its answer waits next to the approve button.
        // Only to a park the owner has trusted with this.
        const park = parks.find((p) => p.id === found);
        if (app.status === 'pending' && app.checkParkId !== found && park && parkCan(park, 'verify')) handApplicationToPark(app.uid, found).catch(() => {});
      }
    });
  }, [app.uid]);
  const [photos, setPhotos] = useState<Record<string, string> | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [tariffs, setTariffs] = useState<string[]>(app.tariffs);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [big, setBig] = useState<number | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => { fetchPhotos(app.uid).then(setPhotos).catch((e) => { setErr(e.message); setPhotos({}); }); }, [app.uid]);
  const [accountNo, setAccountNo] = useState('');
  useEffect(() => { setAccountNo(''); fetchAccountNumber(app.uid).then(setAccountNo).catch(() => {}); }, [app.uid]);

  const have = photos ? Object.keys(PHOTO_TITLES).filter((k) => photos[k]) : [];
  const slots = [...new Set([...MAIN_PHOTOS, ...have])];
  const same = have.length > 1 && new Set(have.map((k) => photos![k])).size < have.length;
  const pending = app.status === 'pending';

  const act = async (f: () => Promise<void>, done: string) => {
    setBusy(true);
    setErr(null);
    try { await f(); onDone(done); } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  const approve = () => {
    const left = CHECKS.length - checked.length;
    if (!window.confirm(left ? `Не отмечено пунктов: ${left}. Всё равно одобрить?` : `Одобрить водителя ${app.fullName}?`)) return;
    act(() => approveApplication({ ...app, tariffs }, parkId), `${app.fullName}: одобрен`);
  };
  const reject = (why: string) => {
    if (!window.confirm(`Отклонить заявку? Водитель увидит причину: «${why}»`)) return;
    act(() => rejectApplication(app.uid, why), `${app.fullName}: отклонён`);
  };
  const show = (i: number) => { setBig((i + have.length) % have.length); setTurn(0); };

  return (
    <div className={`${card} space-y-4`}>
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <h3 className="text-xl font-black">{app.fullName}</h3>
          <div className="text-sm text-neutral-500">{app.car} • {app.plate}</div>
          {accountNo && <div className="text-sm">Лицевой счёт № <b>{accountNo}</b></div>}
        </div>
        {app.phone && (
          <div className="flex gap-2 items-start">
            <a className={btn} href={telHref(app.phone)}>Позвонить</a>
            <a className={btn} href={waHref(app.phone)} target="_blank" rel="noreferrer">WhatsApp</a>
          </div>
        )}
      </div>
      <div className="grid sm:grid-cols-2 gap-x-6 text-sm">
        <div>Телефон: {app.phone || '—'}</div>
        <div>Город: {app.city}</div>
        <div>Дата рождения: {app.birthDate || '—'}</div>
        <div>Работает: {app.workType || '—'}</div>
        <div>Паспорт: {app.passportNumber}</div>
        <div>Права: {app.licenseNumber} • стаж {app.experienceYears} лет</div>
        <div>ОСАГО до: {app.insuranceUntil || '—'}</div>
        <div>Лицензия такси до: {app.taxiLicenseUntil || 'нет'}</div>
        {app.payPhone && <div>Для переводов: {app.payPhone}</div>}
      </div>

      {same && <div className="p-3 rounded-xl bg-red-50 text-red-800 text-sm font-semibold">Внимание: некоторые фото одинаковые — вместо разных документов загружена одна картинка.</div>}
      <div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {slots.map((k) =>
            photos?.[k] ? (
              <button key={k} onClick={() => show(have.indexOf(k))} className="text-left">
                <img src={photos[k]} alt={PHOTO_TITLES[k]} className="w-full h-36 object-cover rounded-xl border" />
                <div className="text-xs mt-1">{PHOTO_TITLES[k]}</div>
              </button>
            ) : (
              <div key={k}>
                <div className="w-full h-36 rounded-xl bg-neutral-100 flex items-center justify-center text-xs text-neutral-400">{photos === null ? 'Загружаем…' : 'Нет фото'}</div>
                <div className="text-xs mt-1">{PHOTO_TITLES[k]}</div>
              </div>
            )
          )}
        </div>
        {have.length > 0 && <div className="text-xs text-neutral-500 mt-1">Нажмите на фото, чтобы увеличить и повернуть.</div>}
      </div>

      {pending && (
        <div>
          <div className="text-sm font-bold mb-1">Проверьте перед одобрением ({checked.length} из {CHECKS.length})</div>
          <div className="grid sm:grid-cols-2 gap-x-4">
            {CHECKS.map((c) => (
              <label key={c} className="flex items-center gap-2 text-sm py-1">
                <input type="checkbox" checked={checked.includes(c)} onChange={(e) => setChecked(e.target.checked ? [...checked, c] : checked.filter((x) => x !== c))} />
                {c}
              </label>
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="text-sm font-bold mb-1">Тарифы водителя</div>
        <div className="flex flex-wrap gap-2">
          {APP_TARIFFS.map((t) => (
            <button
              key={t.id}
              disabled={!pending}
              aria-pressed={tariffs.includes(t.id)}
              onClick={() => setTariffs(tariffs.includes(t.id) ? tariffs.filter((x) => x !== t.id) : [...tariffs, t.id])}
              className={`px-3 py-1 rounded-full text-sm border ${tariffs.includes(t.id) ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-neutral-300'}`}
            >
              {t.name}
            </button>
          ))}
        </div>
      </div>

      {pending && parks.length > 0 && (
        <div>
          <div className="text-sm font-bold mb-1">Таксопарк</div>
          <select className={input} value={parkId} onChange={(e) => setParkId(e.target.value)}>
            <option value="">Без таксопарка</option>
            {parks.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {invitedBy && <div className="text-xs text-emerald-700 mt-1">Этот номер добавил таксопарк «{parks.find((p) => p.id === invitedBy)?.name}».</div>}
          {app.checkParkId && (
            <div className={`text-sm mt-1 font-semibold ${app.parkCheck ? (app.parkCheck.ok ? 'text-emerald-700' : 'text-red-700') : 'text-neutral-500'}`}>
              {app.parkCheck ? (app.parkCheck.ok ? 'Таксопарк проверил: всё в порядке' : `Таксопарк против: ${app.parkCheck.note || 'без причины'}`) : 'Таксопарк ещё проверяет'}
              {app.parkCheck?.ok && app.parkCheck.note ? ` (${app.parkCheck.note})` : ''}
            </div>
          )}
        </div>
      )}

      {app.status === 'rejected' && app.rejectReason && <div className="text-sm text-red-700">Причина отказа: {app.rejectReason}</div>}
      {err && <div className="p-3 rounded-xl bg-red-50 text-red-800 text-sm">{err}</div>}
      {pending && (
        <>
          <div className="border-t border-neutral-200 pt-3">
            <div className="text-xs text-neutral-500 mb-1">Отклонить с причиной одним нажатием:</div>
            <div className="flex flex-wrap gap-2 mb-2">
              {REASONS.map((r) => <button key={r} className={btnRed} disabled={busy} onClick={() => reject(r)}>{r}</button>)}
            </div>
            <div className="flex gap-2">
              <input className={input} placeholder="Другая причина (увидит водитель)" value={reason} onChange={(e) => setReason(e.target.value)} />
              <button className={btnRed} disabled={busy || !reason.trim()} onClick={() => reject(reason.trim())}>Отклонить</button>
            </div>
          </div>
          <button className={`${btnDark} w-full !py-3 !text-base`} disabled={busy} onClick={approve}>Одобрить водителя</button>
        </>
      )}

      {big !== null && photos && (
        <div className="fixed inset-0 z-[2100] bg-black/85 flex flex-col items-center justify-center gap-3 p-4" onClick={() => setBig(null)}>
          <div className="text-white text-sm">{PHOTO_TITLES[have[big]]} • {big + 1} из {have.length}</div>
          <img src={photos[have[big]]} alt={PHOTO_TITLES[have[big]]} className="max-h-[75vh] max-w-[75vw] rounded-xl" style={{ transform: `rotate(${turn}deg)` }} onClick={(e) => e.stopPropagation()} />
          <div className="relative flex gap-2" onClick={(e) => e.stopPropagation()}>
            <button className={btn} onClick={() => show(big - 1)}>← Назад</button>
            <button className={btn} onClick={() => setTurn((turn + 90) % 360)}>Повернуть</button>
            <button className={btn} onClick={() => show(big + 1)}>Дальше →</button>
            <button className={btn} onClick={() => setBig(null)}>Закрыть</button>
          </div>
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ drivers + debts
const DriversTab: React.FC<{ drivers: DriverRow[]; cfg: AppConfig; taxPeriods: TaxPeriod[]; parks: Park[] }> = ({ drivers, cfg, taxPeriods, parks }) => {
  const [bal, setBal] = useState<Record<string, DriverBalance>>({});
  const [pay, setPay] = useState<DriverRow | null>(null);
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const load = () => {
    drivers.forEach((d) => fetchDriverBalance(d.uid, cfg, taxPeriods).then((b) => setBal((p) => ({ ...p, [d.uid]: b }))).catch(() => {}));
  };
  useEffect(load, [drivers.length, cfg.commissionPercent, cfg.commissionHistory, cfg.goalTrips, cfg.goalBonusSom, taxPeriods]);
  const totalDebt = Object.values(bal).reduce((s, b) => s + Math.max(0, b.debtSom), 0);
  const cars = useCars();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'debt' | 'blocked' | 'license'>('all');
  const [tariffsFor, setTariffsFor] = useState<DriverRow | null>(null);
  const [history, setHistory] = useState<{ driver: DriverRow; list: Topup[] | null } | null>(null);
  const [numbers, setNumbers] = useState<Record<string, string>>({});
  useEffect(() => { fetchAccountNumbers().then(setNumbers).catch(() => {}); }, [drivers.length]);
  const numberOf = (uid: string) => numbers[uid] || (isDemoId(uid) ? String(100100 + Number(uid.replace('demo-d', ''))) : '');
  const openHistory = (d: DriverRow) => {
    setHistory({ driver: d, list: null });
    fetchTopups(d.uid)
      .then((list) => setHistory((h) => (h?.driver.uid === d.uid ? { driver: d, list } : h)))
      .catch((e) => { setHistory(null); setMsg(e.message); });
  };
  // With accounts paid in advance the same filter shows who has nothing left.
  const debtors = drivers.filter((d) => (cfg.prepaid ? bal[d.uid] !== undefined && bal[d.uid].debtSom >= 0 : (bal[d.uid]?.debtSom || 0) > 0));
  const onAccounts = Object.values(bal).reduce((s, b) => s + Math.max(0, -b.debtSom), 0);
  const blocked = drivers.filter((d) => d.blocked);
  // Licences that have ended or end within two weeks.
  const licenseSoon = drivers.filter((d) => (daysLeft(d.taxiLicenseUntil) ?? 99) <= 14);
  const q = search.trim().toLowerCase();
  const shown = (filter === 'debt' ? debtors : filter === 'blocked' ? blocked : filter === 'license' ? licenseSoon : drivers)
    .filter((d) => !q || `${d.name} ${d.payPhone} ${d.car} ${d.plate} ${numberOf(d.uid)}`.toLowerCase().includes(q))
    .sort((a, b) => (bal[b.uid]?.debtSom || 0) - (bal[a.uid]?.debtSom || 0));
  if (drivers.length === 0) return <div className={`${card} text-sm text-neutral-500`}>Водителей пока нет.</div>;
  return (
    <div className="space-y-3">
      <input className={input} placeholder="🔍 Имя, телефон, номер машины или счёта" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Chips
          items={[['all', `Все (${drivers.length})`], ['debt', `${cfg.prepaid ? 'Пустой счёт' : 'Должники'} (${debtors.length})`], ['blocked', `Заблокированы (${blocked.length})`], ['license', `Лицензия кончается (${licenseSoon.length})`]]}
          value={filter}
          onChange={setFilter}
        />
        {cfg.prepaid
          ? <div className="text-sm">На счетах: <b className="text-emerald-700">{som(onAccounts)}</b></div>
          : <div className="text-sm">Общий долг: <b className={totalDebt > 0 ? 'text-red-700' : 'text-emerald-700'}>{som(totalDebt)}</b></div>}
      </div>
      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
      {shown.length === 0 && <div className={`${card} text-sm text-neutral-500`}>Никого не нашлось.</div>}
      <div className="grid md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2">
        {shown.map((d) => {
          const b = bal[d.uid];
          const car = cars.find((c) => c.id === d.uid);
          const limitHit = !cfg.prepaid && b && cfg.debtLimitSom > 0 && b.debtSom > cfg.debtLimitSom;
          return (
            <div key={d.uid} className={`${card} !p-3 !rounded-xl text-sm`}>
              <div className="flex justify-between gap-2">
                <div>
                  <div className="font-bold">{d.name || d.uid.slice(0, 8)}</div>
                  <div className={`text-xs font-semibold ${d.blocked ? 'text-red-700' : car ? 'text-emerald-700' : 'text-neutral-400'}`}>
                    {d.blocked ? '● заблокирован' : car ? (car.busy ? '● на заказе' : '● на линии') : '● не в сети'}
                  </div>
                  <div className="text-xs text-neutral-500">{d.car} • {d.plate}</div>
                  {numberOf(d.uid) && <div className="text-xs">Счёт № <b>{numberOf(d.uid)}</b></div>}
                  <button
                    className={`block text-xs underline ${(daysLeft(d.taxiLicenseUntil) ?? 99) <= 14 ? 'text-red-700 font-semibold' : 'text-neutral-500'}`}
                    onClick={() => {
                      const typed = window.prompt(`Лицензия такси водителя ${d.name} действует до (ДД.ММ.ГГГГ). Пусто — лицензии нет.`, d.taxiLicenseUntil);
                      if (typed === null) return;
                      if (typed.trim() && daysLeft(typed) === null) return setMsg('Дата нужна в виде ДД.ММ.ГГГГ');
                      setTaxiLicense(d.uid, typed).then(() => setMsg('Срок лицензии сохранён')).catch((e) => setMsg(e.message));
                    }}
                  >
                    {d.taxiLicenseUntil ? `лицензия ${(daysLeft(d.taxiLicenseUntil) ?? 0) < 0 ? 'закончилась' : 'до'} ${d.taxiLicenseUntil}` : 'лицензия не указана'}
                  </button>
                  <div className="text-xs text-neutral-500">поездок {b ? b.trips : '…'} • отмен {b ? b.cancelled : '…'}{b && b.taxSom > 0 ? ` • налог ${som(b.taxSom)}` : ''}{b && b.parkSom > 0 ? ` • доля парка ${som(b.parkSom)}` : ''}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-neutral-500">{cfg.prepaid ? 'На счету' : 'Долг'}</div>
                  {cfg.prepaid
                    ? <div className={`text-base font-black ${b && b.debtSom >= 0 ? 'text-red-700' : 'text-emerald-700'}`}>{b ? som(0 - b.debtSom) : '…'}</div>
                    : <div className={`text-base font-black ${b && b.debtSom > 0 ? 'text-red-700' : 'text-emerald-700'}`}>{b ? (b.debtSom > 0 ? som(b.debtSom) : 'нет') : '…'}</div>}
                  {cfg.prepaid && b && b.debtSom >= 0 && <div className="text-xs text-red-700">пусто — заказы не приходят</div>}
                  {limitHit && <div className="text-xs text-red-700">выше лимита — на линию нельзя</div>}
                </div>
              </div>
              {parks.length > 0 && (
                <label className="flex items-center gap-2 mt-1.5 text-xs text-neutral-500">
                  Таксопарк
                  <select
                    className={`${input} !py-0.5 !text-xs`}
                    value={d.parkId}
                    disabled={!b}
                    onChange={(e) => {
                      const to = parks.find((p) => p.id === e.target.value);
                      if (!window.confirm(to ? `Перевести водителя ${d.name} в «${to.name}»?` : `Убрать водителя ${d.name} из таксопарка?`)) return;
                      setDriverPark(d.uid, e.target.value, b?.parkOpenSom || 0)
                        .then(() => { setMsg('Таксопарк водителя изменён'); fetchDriverBalance(d.uid, cfg, taxPeriods).then((nb) => setBal((p) => ({ ...p, [d.uid]: nb }))); })
                        .catch((err) => setMsg(err.message));
                    }}
                  >
                    <option value="">Без таксопарка</option>
                    {parks.filter((p) => p.active || p.id === d.parkId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
              )}
              <div className="flex flex-wrap gap-1.5 mt-2 [&_button]:!py-1 [&_button]:!px-2.5 [&_button]:!text-xs [&_a]:!py-1 [&_a]:!px-2.5 [&_a]:!text-xs">
                {cfg.prepaid
                  ? <button className={btnDark} onClick={() => { setPay(d); setAmount(''); }}>Пополнить</button>
                  : b && b.debtSom > 0 && <button className={btnDark} onClick={() => { setPay(d); setAmount(String(b.debtSom)); }}>Принять оплату</button>}
                <button className={btn} onClick={() => openHistory(d)}>История</button>
                <button className={btn} onClick={() => setTariffsFor(d)}>Тарифы</button>
                {d.payPhone && <a className={btn} href={telHref(d.payPhone)}>Позвонить</a>}
                <button
                  className={d.blocked ? btn : btnRed}
                  onClick={() => {
                    if (!d.blocked && !window.confirm(`Заблокировать водителя ${d.name}? Он не сможет брать заказы.`)) return;
                    setDriverBlocked(d.uid, !d.blocked).catch((e) => setMsg(e.message));
                  }}
                >
                  {d.blocked ? 'Разблокировать' : 'Заблокировать'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {tariffsFor && <TariffsDialog driver={tariffsFor} onClose={() => setTariffsFor(null)} onDone={(t) => { setTariffsFor(null); setMsg(t); }} />}
      {pay && (
        <div className="fixed inset-0 z-[2000] bg-black/40 flex items-center justify-center p-4" onClick={() => setPay(null)}>
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-black">{cfg.prepaid ? `Пополнить счёт: ${pay.name}` : `Оплата от ${pay.name}`}</h3>
            <input className={input} inputMode="numeric" autoFocus placeholder="Сколько сом получено" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />
            <div className="flex gap-2 justify-end">
              <button className={btn} onClick={() => setPay(null)}>Отмена</button>
              <button
                className={btnDark}
                disabled={!Number(amount)}
                onClick={async () => {
                  try {
                    await addDriverPayment(pay.uid, Number(amount));
                    setMsg(cfg.prepaid ? `Счёт водителя ${pay.name} пополнен на ${amount} сом` : `Оплата ${amount} сом от ${pay.name} записана`);
                    setPay(null);
                    load();
                  } catch (e: any) { setMsg(e.message); }
                }}
              >
                Записать
              </button>
            </div>
          </div>
        </div>
      )}
      {history && (
        <div className="fixed inset-0 z-[2000] bg-black/40 flex items-center justify-center p-4" onClick={() => setHistory(null)}>
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-black">Поступления: {history.driver.name}</h3>
            {history.list === null && <div className="text-sm text-neutral-500">Загрузка…</div>}
            {history.list?.length === 0 && <div className="text-sm text-neutral-500">Записей пока нет. Здесь видны пополнения, сделанные после этого обновления.</div>}
            <div className="max-h-80 overflow-y-auto">
              {history.list?.map((t, i) => (
                <div key={i} className="flex justify-between gap-2 py-2 border-t border-neutral-100 text-sm">
                  <span>{fmt(t.createdAt)}{t.source === 'withdraw' ? ' • вывод на карту' : t.source === 'withdraw_back' ? ' • вернулось на счёт' : t.source === 'bank' ? ' • через банк' : t.amountSom < 0 ? ' • исправление' : ''}</span>
                  <b className={`whitespace-nowrap ${t.amountSom < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{t.amountSom > 0 ? '+' : ''}{som(t.amountSom)}</b>
                </div>
              ))}
            </div>
            <div className="flex justify-between gap-2">
              <button
                className={btnRed}
                onClick={() => {
                  const d = history.driver;
                  const typed = window.prompt(`Ошиблись при пополнении? Сколько сом убрать со счёта водителя ${d.name}?`, '');
                  const sum = Math.round(Number(typed));
                  if (!typed || !(sum > 0)) return;
                  addDriverPayment(d.uid, -sum)
                    .then(() => { setMsg(`Со счёта водителя ${d.name} убрано ${sum} сом`); openHistory(d); load(); })
                    .catch((e) => { setHistory(null); setMsg(e.code === 'permission-denied' ? 'Не получилось: нельзя убрать больше, чем было внесено.' : e.message); });
                }}
              >
                Убрать ошибочную сумму
              </button>
              <button className={btn} onClick={() => setHistory(null)}>Закрыть</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ prices
// Same keys and names as OrderOptions in the app.
const ORDER_OPTIONS: [string, string][] = [
  ['schedule', 'Заказ на другое время'], ['comment', 'Комментарий водителю'], ['speed', 'Скорость подачи'],
  ['prefs', 'Пожелания (тихо, багаж, животные)'], ['access', 'Помощь водителя'], ['other', 'Заказ другому человеку'],
  ['stop', 'Остановка по пути'], ['breakdown', 'Детализация цены и промокод']
];

const PricesTab: React.FC<{ cfg: AppConfig; drivers: DriverRow[]; taxPeriods: TaxPeriod[] }> = ({ cfg, drivers, taxPeriods }) => {
  const [c, setC] = useState<AppConfig>(cfg);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => setC(cfg), [cfg]);
  const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;
  // '' = prices for all cities; otherwise the prices that differ in this city.
  const [scope, setScope] = useState('');
  const [section, setSection] = useState<'tariffs' | 'money' | 'tax' | 'promo' | 'screen'>('tariffs');
  const dirty = JSON.stringify(c) !== JSON.stringify(cfg);
  const common = (id: string) => {
    const t = APP_TARIFFS.find((x) => x.id === id)!;
    return c.tariffs[id] || { baseSom: t.base, perKmSom: t.perKm };
  };
  const shown = (id: string) => c.cityTariffs[scope]?.[id] || common(id);
  const setT = (id: string, k: 'baseSom' | 'perKmSom', v: number) => {
    const next = { ...shown(id), [k]: v };
    if (!scope) {
      setC({ ...c, tariffs: { ...c.tariffs, [id]: next } });
      return;
    }
    setC({ ...c, cityTariffs: { ...c.cityTariffs, [scope]: { ...(c.cityTariffs[scope] || {}), [id]: next } } });
  };
  const resetCity = () => {
    const rest = { ...c.cityTariffs };
    delete rest[scope];
    setC({ ...c, cityTariffs: rest });
  };
  return (
    <div className="space-y-3">
      <Chips
        items={[['tariffs', 'Тарифы'], ['money', 'Комиссия и оплата'], ['tax', 'Налог'], ['promo', 'Скидки'], ['screen', 'Экран заказа']]}
        value={section}
        onChange={setSection}
      />
      {section === 'tariffs' && (
        <div className={card}>
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="text-sm">Город:</span>
            <select className="px-3 py-2 rounded-xl border border-neutral-300 text-sm bg-white" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Город для цен">
              <option value="">Все города (общие цены)</option>
              {SETTLEMENT_NAMES.map((n) => (
                <option key={n} value={n}>{n}{c.cityTariffs[n] ? ' • свои цены' : ''}</option>
              ))}
            </select>
            {scope && c.cityTariffs[scope] && <button className={btn} onClick={resetCity}>Вернуть общие цены</button>}
          </div>
          <div className="grid grid-cols-[1.4fr_1fr_1fr_1fr] gap-2 items-center text-sm">
            <span className="text-xs text-neutral-500">Тариф</span>
            <span className="text-xs text-neutral-500">Посадка, сом</span>
            <span className="text-xs text-neutral-500">1 км, сом</span>
            <span className="text-xs text-neutral-500">Поездка 5 км</span>
            {APP_TARIFFS.map((t) => {
              const p = shown(t.id);
              return (
                <React.Fragment key={t.id}>
                  <span>{t.name}</span>
                  <input className={input} inputMode="numeric" aria-label={`${t.name}: посадка`} value={p.baseSom} onChange={(e) => setT(t.id, 'baseSom', num(e.target.value))} />
                  <input className={input} inputMode="numeric" aria-label={`${t.name}: за километр`} value={p.perKmSom} onChange={(e) => setT(t.id, 'perKmSom', num(e.target.value))} />
                  <b>{som(p.baseSom + p.perKmSom * 5)}</b>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}
      {section === 'money' && (
        <div className={`${card} grid sm:grid-cols-2 gap-3`}>
          <div className="sm:col-span-2">
            <Field label="Комиссия сервиса, %" value={c.commissionPercent} onChange={(v) => setC({ ...c, commissionPercent: v })} />
            <div className="text-xs text-neutral-500 mt-1">Новый процент действует на заказы после сохранения. Старые поездки не пересчитываются.</div>
          </div>
          <label className="sm:col-span-2 flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={c.prepaid} onChange={(e) => setC({ ...c, prepaid: e.target.checked })} />
            <span>
              <b>Водители платят заранее (лицевой счёт)</b>
              <span className="block text-xs text-neutral-500">Пустой счёт — водитель уходит с линии и заказы не получает. Включайте, когда у водителей уже стоит новая версия приложения.</span>
            </span>
          </label>
          {!c.prepaid && <Field label="Макс. долг для выхода на линию, сом (0 — без лимита)" value={c.debtLimitSom} onChange={(v) => setC({ ...c, debtLimitSom: v })} />}
          <label className="block">
            <div className="text-xs text-neutral-500 mb-1">Номер для перевода от водителей (MBank)</div>
            <input className={input} inputMode="tel" placeholder="+996…" value={c.payPhone} onChange={(e) => setC({ ...c, payPhone: e.target.value })} />
          </label>
          <label className="block">
            <div className="text-xs text-neutral-500 mb-1">Имя получателя</div>
            <input className={input} value={c.payName} onChange={(e) => setC({ ...c, payName: e.target.value })} />
          </label>
          <Field label="Цель дня: поездок (0 — выключено)" value={c.goalTrips} onChange={(v) => setC({ ...c, goalTrips: v })} />
          <Field label="Цель дня: бонус водителю, сом" value={c.goalBonusSom} onChange={(v) => setC({ ...c, goalBonusSom: v })} />
        </div>
      )}
      {section === 'tax' && <TaxCard periods={taxPeriods} commissionPercent={c.commissionPercent} drivers={drivers} />}
      {section === 'promo' && (
        <div className={`${card} grid sm:grid-cols-2 gap-3`}>
          <Field label="«Пригласи друга»: скидка, %" value={c.referralPercent} onChange={(v) => setC({ ...c, referralPercent: v })} />
          <div>
            <div className="text-xs text-neutral-500 mb-1">Промокод на первую поездку и скидка, %</div>
            <div className="flex gap-2">
              <input className={input} placeholder="Код" value={c.promoCode} onChange={(e) => setC({ ...c, promoCode: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20) })} />
              <input className="w-24 px-3 py-2 rounded-xl border border-neutral-300 text-sm bg-white" placeholder="%" value={c.promoPercent} onChange={(e) => setC({ ...c, promoPercent: num(e.target.value) })} />
            </div>
            <label className="text-sm flex items-center gap-2 mt-2">
              <input type="checkbox" checked={c.promoActive} onChange={(e) => setC({ ...c, promoActive: e.target.checked })} /> Промокод включён
            </label>
          </div>
        </div>
      )}
      {section === 'screen' && (
        <div className={card}>
          <div className="font-bold mb-2">Что видят пассажиры на странице заказа</div>
          <div className="grid sm:grid-cols-2 gap-2">
            {ORDER_OPTIONS.map(([key, title]) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!c.hiddenOptions.includes(key)}
                  onChange={(e) => setC({ ...c, hiddenOptions: e.target.checked ? c.hiddenOptions.filter((k) => k !== key) : [...c.hiddenOptions, key] })}
                />
                {title}
              </label>
            ))}
          </div>
        </div>
      )}
      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
      {(section !== 'tax' || dirty) && (
        <div className="sticky bottom-0 flex items-center justify-between gap-3 flex-wrap bg-white border border-neutral-200 rounded-2xl p-3">
          <span className={`text-sm ${dirty ? 'text-amber-700 font-semibold' : 'text-neutral-500'}`}>{dirty ? 'Есть несохранённые изменения' : 'Изменений нет'}</span>
          <button
            className={btnDark}
            disabled={!dirty}
            onClick={async () => {
              try { await saveConfig(c); setMsg('Сохранено. Новые цены сразу видят все пассажиры и водители.'); } catch (e: any) { setMsg(`Не удалось сохранить: ${e.message}`); }
            }}
          >
            Сохранить для всех
          </button>
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ state tax
const TaxCard: React.FC<{ periods: TaxPeriod[]; commissionPercent: number; drivers: DriverRow[] }> = ({ periods, commissionPercent, drivers }) => {
  const open = periods.find((p) => p.to === 0);
  const [enabled, setEnabled] = useState(false);
  const [income, setIncome] = useState(1);
  const [social, setSocial] = useState(1);
  const [msg, setMsg] = useState<string | null>(null);
  const [month, setMonth] = useState(() => `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`);
  const [rows, setRows] = useState<TaxReportRow[] | null>(null);
  useEffect(() => {
    const last = open || periods[periods.length - 1];
    setEnabled(Boolean(open));
    if (last) { setIncome(last.income); setSocial(last.social); }
  }, [periods]);
  useEffect(() => {
    const [y, m] = month.split('-').map(Number);
    if (!y || !m) return;
    let alive = true;
    setRows(null);
    fetchTaxReport(new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime(), periods)
      .then((r) => alive && setRows(r))
      .catch((e) => { if (alive) { setRows([]); setMsg(`Отчёт не загрузился: ${e.message}`); } });
    return () => { alive = false; };
  }, [month, periods]);

  const total = (rows || []).reduce(
    (s, r) => ({ base: s.base + r.baseSom, income: s.income + r.incomeSom, social: s.social + r.socialSom }),
    { base: 0, income: 0, social: 0 }
  );
  const exampleCommission = Math.round(200 * commissionPercent / 100);
  const exampleTax = Math.round(200 * income / 100) + Math.round(200 * social / 100);

  const save = async () => {
    try {
      await saveTax(periods, enabled, Math.min(20, income), Math.min(20, social));
      setMsg(enabled ? 'Сохранено. Налог начисляется на новые заказы.' : 'Сохранено. Налог не начисляется.');
    } catch (e: any) { setMsg(`Не удалось сохранить: ${e.message}`); }
  };

  const download = () => {
    const name = (uid: string) => drivers.find((d) => d.uid === uid)?.name || uid;
    const cell = (v: string | number) => `"${String(v).replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`;
    const lines = [
      ['Водитель', 'Заказы, сом', 'Подоходный налог, сом', 'Соцфонд, сом', 'Итого, сом'],
      ...(rows || []).map((r) => [name(r.driverId), r.baseSom, r.incomeSom, r.socialSom, r.incomeSom + r.socialSom]),
      ['Всего', total.base, total.income, total.social, total.income + total.social]
    ];
    // BOM so that Excel reads Cyrillic correctly.
    const blob = new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kgtaxi-nalog-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const line = (label: string, value: number) => (
    <div className="flex justify-between py-1.5 text-sm"><span>{label}</span><span>{rows ? som(value) : '…'}</span></div>
  );

  return (
    <div className={card}>
      <div className="flex justify-between items-center gap-3 flex-wrap mb-3">
        <div className="font-bold">Налог государству (КР)</div>
        <label className="text-sm flex items-center gap-2">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Удерживать с водителей
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Подоходный налог, %" value={income} onChange={setIncome} />
        <Field label="Соцфонд, %" value={social} onChange={setSocial} />
      </div>
      <div className="mt-3 p-3 rounded-xl bg-teal-50 text-sm">
        Заказ 200 сом: комиссия {exampleCommission} + налог и Соцфонд {exampleTax}. Водителю остаётся <b>{200 - exampleCommission - exampleTax} сом</b>.
      </div>
      <button className={`${btnDark} mt-3`} onClick={save}>Сохранить налог</button>
      {msg && <div className="mt-3 p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
      <div className="flex justify-between items-center gap-3 mt-4 pt-3 border-t border-neutral-100">
        <div className="font-bold">К оплате государству</div>
        <input type="month" className={`${input} max-w-[180px]`} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Месяц отчёта" />
      </div>
      {line('Заказы с налогом за месяц', total.base)}
      {line('Подоходный налог', total.income)}
      {line('Соцфонд', total.social)}
      <div className="flex justify-between py-1.5 font-bold border-t border-neutral-100"><span>Итого</span><span>{rows ? som(total.income + total.social) : '…'}</span></div>
      <button className={`${btn} mt-2`} disabled={!rows || rows.length === 0} onClick={download}>Скачать отчёт по водителям (Excel)</button>
    </div>
  );
};

const Field: React.FC<{ label: string; value: number; onChange: (v: number) => void }> = ({ label, value, onChange }) => (
  <label className="block">
    <div className="text-xs text-neutral-500 mb-1">{label}</div>
    <input className={input} inputMode="numeric" value={value} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || 0)} />
  </label>
);

// ------------------------------------------------------------------ support
type Topic = 'money' | 'lost' | 'complaint' | 'idea' | 'delete' | 'other';
const TOPICS: Record<Topic, { name: string; style: string; words?: RegExp }> = {
  money: { name: 'Оплата и долг', style: 'bg-amber-100 text-amber-900', words: /долг|комисс|оплат|перев|деньг|сдач|карыз|төл|акча/i },
  lost: { name: 'Забытые вещи', style: 'bg-sky-100 text-sky-900', words: /забыл|потерял|оставил|сумк|кошел|унутуп|жоготт/i },
  complaint: { name: 'Жалобы', style: 'bg-red-50 text-red-700', words: /груб|жалоб|хам|опозд|не приехал|опасн|курил|обман|даттан/i },
  idea: { name: 'Предложения', style: 'bg-emerald-50 text-emerald-800' },
  delete: { name: 'Удалить данные', style: 'bg-purple-50 text-purple-800' },
  other: { name: 'Другое', style: 'bg-neutral-100 text-neutral-700' }
};
/** Topic names the site form and both apps send: site complaint/idea/lost/delete, passenger pay/lost, driver «Оплата»/«Жалоба». */
const CHOSEN: Record<string, Topic> = {
  complaint: 'complaint', 'Жалоба': 'complaint', idea: 'idea', lost: 'lost', delete: 'delete', pay: 'money', 'Оплата': 'money'
};
/** The topic the writer chose; otherwise guessed from the words of the message. */
const topicOf = (t: SupportTicket): Topic =>
  CHOSEN[t.topic] ||
  (['money', 'lost', 'complaint'] as Topic[]).find((k) => TOPICS[k].words!.test(t.text)) || 'other';
const emailOf = (t: SupportTicket) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t.contact.trim()) ? t.contact.trim() : '');

const SupportTab: React.FC<{ tickets: SupportTicket[]; drivers: DriverRow[]; cfg: AppConfig; taxPeriods: TaxPeriod[] }> = ({ tickets, drivers, cfg, taxPeriods }) => {
  const [filter, setFilter] = useState<'all' | Topic | 'resolved'>('all');
  const [picked, setPicked] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const now = Date.now();
  const waiting = tickets.filter((t) => t.status === 'open');
  const old = waiting.filter((t) => now - t.createdAt > DAY).length;
  // Whoever waits longest comes first.
  const shown =
    filter === 'resolved'
      ? tickets.filter((t) => t.status !== 'open')
      : waiting.filter((t) => filter === 'all' || topicOf(t) === filter).sort((a, b) => a.createdAt - b.createdAt);
  const open = shown.find((t) => t.id === picked) || shown[0];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Kpi label="Ждут ответа" value={waiting.length} note="" />
        <Kpi label="Ждут дольше суток" value={old} note="" warn={old > 0} />
        <Kpi label="Решено за 7 дней" value={tickets.filter((t) => t.status !== 'open' && now - t.resolvedAt < 7 * DAY).length} note="" />
        <Kpi label="Новые сегодня" value={tickets.filter((t) => t.createdAt >= dayStart(now)).length} note="" />
      </div>
      <Chips
        items={[
          ['all', `Все (${waiting.length})`],
          ...(Object.keys(TOPICS) as Topic[]).map((k) => [k, `${TOPICS[k].name} (${waiting.filter((t) => topicOf(t) === k).length})`] as [Topic, string]),
          ['resolved', `Отвечено и решено (${tickets.length - waiting.length})`]
        ]}
        value={filter}
        onChange={setFilter}
      />
      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
      {!open && <div className={`${card} text-sm text-neutral-500`}>{filter === 'all' ? 'Все обращения решены.' : 'Здесь пока пусто.'}</div>}
      {open && (
        <div className="grid lg:grid-cols-[1fr_2.2fr] gap-3 items-start">
          <div className="space-y-2 lg:max-h-[720px] lg:overflow-y-auto">
            {shown.map((t) => (
              <button
                key={t.id}
                onClick={() => { setPicked(t.id); setMsg(null); }}
                className={`w-full text-left rounded-2xl bg-white p-3 border-2 ${t.id === open.id ? 'border-teal-600' : 'border-neutral-200'}`}
              >
                <div className="flex justify-between gap-2">
                  <span className="font-bold">{t.name || 'Без имени'}</span>
                  <span className="text-xs text-neutral-500 whitespace-nowrap">{ago(t.createdAt)}</span>
                </div>
                <div className="text-xs text-neutral-500 truncate">{t.text}</div>
                <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs ${TOPICS[topicOf(t)].style}`}>{TOPICS[topicOf(t)].name}</span>
                {t.source === 'site' && <span className="inline-block mt-1 ml-1 px-2 py-0.5 rounded-full text-xs bg-teal-50 text-teal-800">сайт</span>}
              </button>
            ))}
          </div>
          <TicketView
            key={open.id}
            ticket={open}
            earlier={tickets.filter((t) => t.userId === open.userId && t.id !== open.id).length}
            driver={drivers.find((d) => d.uid === open.userId)}
            cfg={cfg}
            taxPeriods={taxPeriods}
            onDone={(t) => { setPicked(null); setMsg(t); }}
          />
        </div>
      )}
    </div>
  );
};

/** One message with who wrote it, ready replies and what can be done about it. */
const TicketView: React.FC<{
  ticket: SupportTicket;
  earlier: number;
  driver?: DriverRow;
  cfg: AppConfig;
  taxPeriods: TaxPeriod[];
  onDone: (message: string) => void;
}> = ({ ticket, earlier, driver, cfg, taxPeriods, onDone }) => {
  const [ride, setRide] = useState<{ route: string; driver: string; phone: string } | null>(null);
  const [balance, setBalance] = useState<DriverBalance | null>(null);
  const [reply, setReply] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<TicketLine[]>([]);
  useEffect(() => watchTicketLines(ticket.id, setLines), [ticket.id]);
  useEffect(() => { if (ticket.rideId) fetchTicketRide(ticket.rideId).then(setRide).catch(() => {}); }, [ticket.rideId]);
  const loadBalance = () => { if (driver) fetchDriverBalance(driver.uid, cfg, taxPeriods).then(setBalance).catch((e) => setErr(e.message)); };
  useEffect(loadBalance, [driver?.uid, cfg.commissionPercent, cfg.commissionHistory, taxPeriods]);

  const phone = ticket.phone || driver?.payPhone || '';
  const debt = balance ? Math.max(0, balance.debtSom) : 0;
  const payTo = cfg.payPhone ? `на MBank ${cfg.payPhone}${cfg.payName ? ` (${cfg.payName})` : ''}` : '';
  const replies: [string, string][] = [
    cfg.prepaid
      ? ['Номер для пополнения счёта', `Здравствуйте! Чтобы получать заказы, пополните счёт: переведите сумму ${payTo || 'на наш номер'} и пришлите чек.`]
      : ['Номер для перевода долга', `Здравствуйте! Переведите, пожалуйста, ${debt ? `${debt} сом` : 'долг по комиссии'} ${payTo || 'на наш номер'} и пришлите чек.`],
    ['Нашли вашу вещь', 'Здравствуйте! Ваша вещь найдена. Когда и где вам удобно её забрать?'],
    ['Разбираемся, перезвоним', 'Здравствуйте! Получили ваше обращение, разбираемся и скоро перезвоним.'],
    ['Извините за неудобство', 'Здравствуйте! Приносим извинения за неудобство. Спасибо, что написали, мы примем меры.']
  ];
  const run = async (f: () => Promise<void>, after: () => void) => {
    setBusy(true);
    setErr(null);
    try { await f(); after(); } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className={`${card} space-y-3`}>
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <h3 className="text-xl font-black">{ticket.name || 'Без имени'}</h3>
          <div className="text-sm text-neutral-500">{ticket.source === 'site' ? 'С сайта' : driver ? `Водитель • ${driver.car} ${driver.plate}` : 'Пассажир'} • {fmt(ticket.createdAt)}</div>
          {ticket.source === 'site' && ticket.contact && <div className="text-sm">Для ответа: <b>{ticket.contact}</b></div>}
        </div>
        {phone ? (
          <div className="flex gap-2 items-start">
            <a className={btn} href={telHref(phone)}>Позвонить</a>
            <a className={btn} href={waHref(phone)} target="_blank" rel="noreferrer">WhatsApp</a>
          </div>
        ) : emailOf(ticket) ? (
          <a className={btn} href={`mailto:${emailOf(ticket)}`}>Написать на почту</a>
        ) : (
          <span className="text-xs text-neutral-500">Номер телефона не указан</span>
        )}
      </div>
      <div className="rounded-xl bg-neutral-100 p-3 text-sm whitespace-pre-wrap">{ticket.text}</div>
      {ticket.source === 'site' && <div className="text-xs text-amber-800 bg-amber-50 rounded-xl p-2">Человек писал с сайта: ответ в приложении он не увидит. Позвоните или напишите на почту, потом нажмите «Решено».</div>}
      {lines.map((l, i) => (
        <div key={i} className={`rounded-xl p-3 text-sm whitespace-pre-wrap ${l.fromSupport ? 'bg-teal-50 ml-8' : 'bg-neutral-100 mr-8'}`}>
          <div className="text-xs text-neutral-500 mb-1">{l.fromSupport ? 'Вы ответили' : 'Пользователь написал'} • {fmt(l.createdAt)}</div>
          {l.text}
        </div>
      ))}
      {ride && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Поездка: {ride.route}{ride.driver ? ` • водитель ${ride.driver}` : ''}</span>
          {ride.phone && <a className={btn} href={telHref(ride.phone)}>Позвонить водителю</a>}
        </div>
      )}
      <div className={`grid gap-2 ${driver ? 'grid-cols-3' : 'grid-cols-1'}`}>
        {driver && (cfg.prepaid
          ? <Kpi label="На счету" value={balance ? som(0 - balance.debtSom) : '…'} note="" warn={!!balance && balance.debtSom >= 0} />
          : <Kpi label="Долг сейчас" value={balance ? som(debt) : '…'} note="" warn={debt > 0} />)}
        {driver && <Kpi label="Поездок всего" value={balance ? balance.trips : '…'} note="" />}
        <Kpi label="Обращений раньше" value={earlier} note="" />
      </div>
      <div>
        <div className="text-xs text-neutral-500 mb-1">Готовые ответы:</div>
        <div className="flex flex-wrap gap-2 mb-2">
          {replies.map(([title, text]) => <button key={title} className={`${btn} !py-1`} onClick={() => { setReply(text); setNote(null); }}>{title}</button>)}
        </div>
        <textarea className={input} rows={3} placeholder="Ответ — выберите готовый или напишите свой" value={reply} onChange={(e) => setReply(e.target.value)} />
        {!cfg.payPhone && reply.includes('на наш номер') && <div className="text-xs text-red-700">Номер для перевода не задан: впишите его в «Цены и правила» → «Комиссия и оплата».</div>}
      </div>
      {note && <div className="text-sm text-emerald-800">{note}</div>}
      {err && <div className="p-3 rounded-xl bg-red-50 text-red-800 text-sm">{err}</div>}
      <div className="flex flex-wrap gap-2">
        <button
          className={btnDark}
          disabled={busy || !reply.trim()}
          onClick={() => run(() => replyTicket(ticket.id, reply), () => { setReply(''); setNote('Ответ отправлен в приложение'); })}
        >
          Ответить в приложении
        </button>
        {phone && (
          <a
            className={`${btn} ${reply.trim() ? '' : 'opacity-50 pointer-events-none'}`}
            href={`${waHref(phone)}?text=${encodeURIComponent(reply.trim())}`}
            target="_blank"
            rel="noreferrer"
          >
            Отправить в WhatsApp
          </a>
        )}
        <button
          className={btn}
          disabled={!reply.trim()}
          onClick={() => navigator.clipboard.writeText(reply.trim()).then(() => setNote('Ответ скопирован'), () => setErr('Не удалось скопировать'))}
        >
          Скопировать ответ
        </button>
        {driver && (cfg.prepaid || debt > 0) && (
          <button
            className={btn}
            disabled={busy}
            onClick={() => {
              const typed = window.prompt(`Сколько сом получено от водителя ${driver.name}?`, cfg.prepaid ? '' : String(debt));
              const amount = Math.round(Number(typed));
              if (!typed || !(amount > 0)) return;
              run(() => addDriverPayment(driver.uid, amount), () => { setNote(`Оплата ${som(amount)} записана`); loadBalance(); });
            }}
          >
            {cfg.prepaid ? 'Пополнить счёт' : 'Принять оплату'}
          </button>
        )}
        {ticket.status !== 'resolved' && (
          <button className={btn} disabled={busy} onClick={() => run(() => resolveTicket(ticket.id), () => onDone(`Обращение «${ticket.name}» решено`))}>✓ Решено</button>
        )}
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ SOS
/** Three short high tones. Browsers allow sound only after the page has been clicked once. */
const beep = () => {
  try {
    const ctx = new AudioContext();
    [0, 0.35, 0.7].forEach((at) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.25;
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.22);
    });
    setTimeout(() => ctx.close(), 1500);
  } catch { /* no sound on this device */ }
};

const PointMap: React.FC<{ lat: number; lng: number }> = ({ lat, lng }) => {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current) return;
    const map = L.map(el.current).setView([lat, lng], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map);
    L.circleMarker([lat, lng], { radius: 11, color: '#d32f2f', fillColor: '#d32f2f', fillOpacity: 0.8 }).addTo(map);
    return () => { map.remove(); };
  }, [lat, lng]);
  return <div ref={el} style={{ height: 260, borderRadius: 12 }} className="relative z-0" />;
};

const SosTab: React.FC<{ alerts: SosAlert[]; staffUid: string }> = ({ alerts, staffUid }) => {
  const [filter, setFilter] = useState<'new' | 'done'>('new');
  const waiting = alerts.filter((a) => !a.resolved);
  const shown = filter === 'new' ? waiting : alerts.filter((a) => a.resolved);
  return (
    <div className="space-y-3">
      <Chips items={[['new', `Новые (${waiting.length})`], ['done', `Разобранные (${alerts.length - waiting.length})`]]} value={filter} onChange={setFilter} />
      {shown.length === 0 && <div className={`${card} text-sm text-neutral-500`}>{filter === 'new' ? 'Тревожных сигналов нет.' : 'Здесь пока пусто.'}</div>}
      {shown.map((a) => <SosCard key={a.id} alert={a} staffUid={staffUid} />)}
      <p className="text-xs text-neutral-500">Звук и красная полоса работают, только пока эта панель открыта в браузере.</p>
    </div>
  );
};

const SosCard: React.FC<{ alert: SosAlert; staffUid: string }> = ({ alert: a, staffUid }) => {
  const [who, setWho] = useState({ name: '', phone: '', driverPhone: '' });
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { fetchSosPeople(a).then(setWho).catch(() => {}); }, [a.id]);
  return (
    <div className={`rounded-2xl p-4 grid md:grid-cols-[1.2fr_1fr] gap-3 bg-white border-2 ${a.resolved ? 'border-neutral-200' : 'border-red-400'}`}>
      <div className="space-y-2">
        <div className={`font-black ${a.resolved ? 'text-neutral-500' : 'text-red-700'}`}>
          {a.resolved ? `Разобран ${fmt(a.resolvedAt)}` : '🚨 Новый сигнал'} • {ago(a.createdAt)}
        </div>
        {sosReason(a) && <div className={`font-black ${sosUrgent(a) ? 'text-red-700' : ''}`}>Причина: {sosReason(a)}</div>}
        <div className="text-lg font-bold">{who.name || 'Имя не указано'}</div>
        <div className="text-sm">{a.address}{a.city ? `, ${a.city}` : ''}</div>
        <div className="text-sm text-neutral-500">
          {a.driverName ? `Водитель: ${a.driverName}${a.carInfo ? `, ${a.carInfo}` : ''}` : 'Не во время поездки'}
        </div>
        <div className="flex flex-wrap gap-2">
          {who.phone && <a className={btnRed} href={telHref(who.phone)}>Позвонить нажавшему</a>}
          {who.driverPhone && <a className={btn} href={telHref(who.driverPhone)}>Позвонить водителю</a>}
          <a className={btn} href="tel:112">112 единый</a>
          <a className={btn} href="tel:102">102 милиция (полиция)</a>
          <a className={btn} href="tel:103">103 скорая</a>
          <a className={btn} href="tel:101">101 пожарные</a>
          <a className={btn} href={`https://www.openstreetmap.org/?mlat=${a.lat}&mlon=${a.lng}#map=17/${a.lat}/${a.lng}`} target="_blank" rel="noreferrer">Открыть место</a>
          {!a.resolved && (
            <button
              className={btnDark}
              onClick={() => {
                if (!window.confirm('Отметить сигнал как разобранный?')) return;
                resolveSos(a.id, staffUid).catch((e) => setErr(e.message));
              }}
            >
              Разобрано
            </button>
          )}
        </div>
        {err && <div className="text-sm text-red-700">{err}</div>}
      </div>
      <PointMap lat={a.lat} lng={a.lng} />
    </div>
  );
};

// ------------------------------------------------------------------ money
type MoneyPeriod = 'today' | 'week' | 'month' | 'last';

/** [from, end) of the chosen period. */
const moneyRange = (p: MoneyPeriod): [number, number] => {
  const today = dayStart(Date.now());
  const d = new Date(today);
  if (p === 'today') return [today, today + DAY];
  if (p === 'week') return [today - 6 * DAY, today + DAY];
  const first = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return p === 'month' ? [first, today + DAY] : [new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), first];
};

/** The same rounding as the driver's balance. */
const commissionOf = (price: number, pct: number) => Math.min(price, Math.max(0, Math.round((price * Math.min(35, Math.max(1, pct))) / 100)));

const MoneyTab: React.FC<{ drivers: DriverRow[]; cfg: AppConfig; taxPeriods: TaxPeriod[] }> = ({ drivers, cfg, taxPeriods }) => {
  const [period, setPeriod] = useState<MoneyPeriod>('month');
  const [rides, setRides] = useState<AppRide[]>([]);
  const [tax, setTax] = useState<TaxReportRow[] | null>(null);
  const [balances, setBalances] = useState<Record<string, DriverBalance>>({});
  const [reload, setReload] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [from, end] = moneyRange(period);

  useEffect(() => watchRidesBetween(from, end, setRides, (e) => setMsg(e.message)), [from, end]);
  useEffect(() => {
    let alive = true;
    setTax(null);
    fetchTaxReport(from, end, taxPeriods).then((r) => alive && setTax(r)).catch((e) => { if (alive) { setTax([]); setMsg(e.message); } });
    return () => { alive = false; };
  }, [from, end, taxPeriods]);
  useEffect(() => {
    let alive = true;
    Promise.all(drivers.map((d) => fetchDriverBalance(d.uid, cfg, taxPeriods).then((b) => [d.uid, b] as const).catch(() => null)))
      .then((all) => alive && setBalances(Object.fromEntries(all.filter((x) => x !== null) as (readonly [string, DriverBalance])[])));
    return () => { alive = false; };
  }, [drivers.length, cfg.commissionPercent, cfg.commissionHistory, taxPeriods, reload]);

  const done = rides.filter((r) => r.status === 'COMPLETED');
  const total = done.reduce((n, r) => n + r.priceSom, 0);
  const commission = done.reduce((n, r) => n + commissionOf(r.priceSom, rateAt(cfg, r.createdAt)), 0);
  const taxSum = (tax || []).reduce((n, r) => n + r.incomeSom + r.socialSom, 0);
  const debtors = drivers
    .map((d) => ({ d, debt: balances[d.uid]?.debtSom || 0 }))
    .filter((x) => (cfg.prepaid ? balances[x.d.uid] !== undefined && x.debt >= 0 : x.debt > 0))
    .sort((a, b) => b.debt - a.debt);
  const debtSum = debtors.reduce((n, x) => n + x.debt, 0);
  const onAccounts = Object.values(balances).reduce((n, b) => n + Math.max(0, -b.debtSom), 0);
  /** What goes into the Excel column: money on the account, or the debt. */
  const shownBalance = (uid: string) => (balances[uid] ? (cfg.prepaid ? 0 - balances[uid].debtSom : balances[uid].debtSom) : '');
  const paidSum = Object.values(balances).reduce((n, b) => n + b.paidSom, 0);

  const days = Math.max(1, Math.round((end - from) / DAY));
  const bars = Array.from({ length: days }, (_, i) => {
    const day = from + i * DAY;
    return { day, sum: done.filter((r) => r.createdAt >= day && r.createdAt < day + DAY).reduce((n, r) => n + commissionOf(r.priceSom, rateAt(cfg, r.createdAt)), 0) };
  });
  const peak = Math.max(1, ...bars.map((b) => b.sum));

  const perDriver = Object.values(
    done.reduce<Record<string, { uid: string; name: string; trips: number; sum: number; commission: number }>>((m, r) => {
      if (!r.driverId) return m;
      const x = m[r.driverId] || { uid: r.driverId, name: r.driverName, trips: 0, sum: 0, commission: 0 };
      m[r.driverId] = { ...x, trips: x.trips + 1, sum: x.sum + r.priceSom, commission: x.commission + commissionOf(r.priceSom, rateAt(cfg, r.createdAt)) };
      return m;
    }, {})
  ).sort((a, b) => b.commission - a.commission);
  const taxOf = (uid: string) => (tax || []).filter((r) => r.driverId === uid).reduce((n, r) => n + r.incomeSom + r.socialSom, 0);

  const download = () => {
    const cell = (v: string | number) => `"${String(v).replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`;
    const lines = [
      ['Водитель', 'Поездок', 'Сумма поездок, сом', 'Комиссия, сом', 'Налог и Соцфонд, сом', cfg.prepaid ? 'На счету, сом' : 'Долг сейчас, сом'],
      ...perDriver.map((x) => [x.name, x.trips, x.sum, x.commission, taxOf(x.uid), shownBalance(x.uid)]),
      ['Всего', done.length, total, commission, taxSum, cfg.prepaid ? onAccounts : debtSum]
    ];
    // BOM so that Excel reads Cyrillic correctly.
    const url = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `kgtaxi-dengi-${isoDay(from)}_${isoDay(end - 1)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pay = async (d: DriverRow, debt: number) => {
    const typed = window.prompt(`Сколько сом получено от водителя ${d.name}?`, cfg.prepaid ? '' : String(Math.round(debt)));
    const amount = Math.round(Number(typed));
    if (!typed || !(amount > 0)) return;
    try { await addDriverPayment(d.uid, amount); setMsg(`Оплата ${som(amount)} от ${d.name} записана`); setReload((n) => n + 1); }
    catch (e: any) { setMsg(e.message); }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Chips<MoneyPeriod> items={[['today', 'Сегодня'], ['week', '7 дней'], ['month', 'Этот месяц'], ['last', 'Прошлый месяц']]} value={period} onChange={setPeriod} />
        <button className={btn} onClick={download} disabled={perDriver.length === 0}>Скачать Excel</button>
      </div>
      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        <Kpi label="Сумма поездок" value={som(total)} note={`поездок: ${done.length}`} />
        <Kpi label="Ваша комиссия" value={som(commission)} note={`сейчас ставка ${cfg.commissionPercent}%`} />
        <Kpi label="Налог государству" value={tax === null ? '…' : som(taxSum)} note="налог и Соцфонд" />
        {cfg.prepaid
          ? <Kpi label="На счетах водителей" value={som(onAccounts)} note={`пустых счетов: ${debtors.length}`} />
          : <Kpi label="Долги водителей" value={som(debtSum)} note={`должников: ${debtors.length}`} warn={debtSum > 0} />}
        <Kpi label="Получено от водителей" value={som(paidSum)} note="за всё время" />
      </div>
      <div className={card}>
        <div className="text-sm font-bold mb-3">Комиссия по дням</div>
        <div className="flex items-end gap-1 h-32">
          {bars.map((b) => (
            <span key={b.day} title={`${shortDay(b.day)} — ${som(b.sum)}`} className="flex-1 bg-teal-500 rounded-t" style={{ height: `${(b.sum / peak) * 100}%` }} />
          ))}
        </div>
        <div className="flex justify-between text-xs text-neutral-500 mt-1"><span>{shortDay(from)}</span><span>{shortDay(end - 1)}</span></div>
      </div>
      <div className="grid lg:grid-cols-2 gap-3 items-start">
        <div className={card}>
          <div className="text-sm font-bold mb-1">{cfg.prepaid ? 'У кого пустой счёт' : 'Кто должен сейчас'}</div>
          {debtors.length === 0 && <div className="text-sm text-neutral-500">{cfg.prepaid ? 'Пустых счетов нет.' : 'Долгов нет.'}</div>}
          <div className="max-h-96 overflow-y-auto">
            {debtors.map(({ d, debt }) => (
              <div key={d.uid} className="flex items-center justify-between gap-2 py-2 border-t border-neutral-100 text-sm">
                <span>{d.name} <span className="text-neutral-500">{d.plate}</span></span>
                <span className="flex items-center gap-2 whitespace-nowrap">
                  <b className="text-red-700">{som(cfg.prepaid ? 0 - debt : debt)}</b>
                  {d.payPhone && <a className={`${btn} !py-1`} href={telHref(d.payPhone)}>Позвонить</a>}
                  <button className={`${btn} !py-1`} onClick={() => pay(d, debt)}>{cfg.prepaid ? 'Пополнить' : 'Принять оплату'}</button>
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className={card}>
          <div className="text-sm font-bold mb-1">Кто принёс больше комиссии за период</div>
          {perDriver.length === 0 && <div className="text-sm text-neutral-500">За этот период поездок нет.</div>}
          {perDriver.slice(0, 10).map((x) => (
            <div key={x.uid} className="flex justify-between gap-2 py-2 border-t border-neutral-100 text-sm">
              <span>{x.name} <span className="text-neutral-500">поездок: {x.trips}</span></span>
              <b className="whitespace-nowrap">{som(x.commission)}</b>
            </div>
          ))}
        </div>
      </div>
      <p className="text-xs text-neutral-500">
        Комиссия посчитана по нынешней ставке и без межгородних мест; счёт водителя учитывает всё. Даты оплат видны в «Водители» → «История».
      </p>
    </div>
  );
};

// ------------------------------------------------------------------ announcements
const AUDIENCE: Record<Announcement['audience'], string> = { drivers: 'Водителям', passengers: 'Пассажирам', all: 'Всем', park: 'Водителям таксопарка (от парка)' };

const NewsTab: React.FC<{ staffUid: string; drivers: number }> = ({ staffUid, drivers }) => {
  const [news, setNews] = useState<Announcement[]>([]);
  const [audience, setAudience] = useState<Announcement['audience']>('drivers');
  const [city, setCity] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const explain = (e: any) => setErr(e.code === 'permission-denied' ? 'Не получилось: правила базы для объявлений ещё не опубликованы.' : e.message);
  useEffect(() => watchNews(setNews, explain), []);

  const send = async () => {
    if (!window.confirm(`Отправить объявление (${AUDIENCE[audience].toLowerCase()}, ${city || 'все города'})?`)) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try { await sendNews(audience, city, text, staffUid); setText(''); setMsg('Объявление отправлено'); } catch (e: any) { explain(e); }
    setBusy(false);
  };

  return (
    <div className="space-y-3">
      <div className={`${card} space-y-3`}>
        <Chips<Announcement['audience']> items={[['drivers', 'Водителям'], ['passengers', 'Пассажирам'], ['all', 'Всем']]} value={audience} onChange={setAudience} />
        <select className={`${input} !w-auto`} value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">Все города</option>
          {CITIES.map((c) => <option key={c.name.ru} value={c.name.ru}>{c.name.ru}</option>)}
        </select>
        <textarea className={input} rows={4} maxLength={500} placeholder="Например: с понедельника новые цены. Хороших поездок!" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-neutral-500">{text.length} из 500{audience === 'drivers' && !city ? ` • водителей: ${drivers}` : ''}</span>
          <button className={btnDark} disabled={busy || !text.trim()} onClick={send}>Отправить</button>
        </div>
        {msg && <div className="text-sm text-emerald-800">{msg}</div>}
        {err && <div className="p-3 rounded-xl bg-red-50 text-red-800 text-sm">{err}</div>}
      </div>
      <div className={card}>
        <div className="text-sm font-bold mb-1">Отправленные</div>
        {news.length === 0 && <div className="text-sm text-neutral-500">Объявлений ещё не было.</div>}
        {news.map((n) => (
          <div key={n.id} className="flex justify-between gap-3 py-2 border-t border-neutral-100 text-sm">
            <div>
              <div className="whitespace-pre-wrap">{n.text}</div>
              <div className="text-xs text-neutral-500">{AUDIENCE[n.audience]} • {n.city || 'все города'} • {fmt(n.createdAt)}</div>
            </div>
            <button
              className={`${btnRed} !py-1 self-start`}
              onClick={() => { if (window.confirm('Убрать это объявление?')) deleteNews(n.id).catch(explain); }}
            >
              Убрать
            </button>
          </div>
        ))}
      </div>
      <p className="text-xs text-neutral-500">
        Человек увидит объявление, когда откроет приложение (нужен вход в аккаунт и новая версия). Старше 7 дней не показывается. Если приложение закрыто, уведомление не придёт.
      </p>
    </div>
  );
};
