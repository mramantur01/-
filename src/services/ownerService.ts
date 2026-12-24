/**
 * Owner / dispatcher data — the same collections the KG Taxi app's owner panel uses.
 * Access is checked by firestore.rules through roles/{uid} (admin or dispatcher).
 */
import {
  addDoc,
  collection,
  doc,
  getDoc,
  deleteDoc,
  deleteField,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  where,
  limit,
  writeBatch,
  updateDoc,
  setDoc,
  increment,
  serverTimestamp,
  Timestamp
} from 'firebase/firestore';
import { getAllDocs } from './allDocs';
import { logAction } from './auditService';
import { db } from '../firebase';
import { demoNews, demoSos, demoActiveRides, demoApplications, demoBalance, demoCars, demoDrivers, demoOn, demoRides, demoTickets, isDemoId, refuseDemo } from './demo';
import { fetchParkPeriods, spansOf, type ParkSpan } from './parkService';

/** Adds the sample rows while examples are switched on (see demo.ts). */
const withDemo = <T>(rows: T[], samples: () => T[]): T[] => (demoOn() ? [...rows, ...samples()] : rows);

export type AppRole = 'admin' | 'dispatcher' | 'driver' | 'driver_blocked' | 'passenger' | null;

export async function fetchMyRole(uid: string): Promise<AppRole> {
  try {
    const snap = await getDoc(doc(db, 'roles', uid));
    return (snap.data()?.role as AppRole) || null;
  } catch {
    return null;
  }
}

export interface AppRide {
  id: string;
  status: string;
  city: string;
  passengerId: string;
  passengerName: string;
  passengerPhone: string;
  driverId: string | null;
  driverName: string;
  driverCar: string;
  driverPlate: string;
  pickupAddress: string;
  dropoffAddress: string;
  pickupLat: number;
  pickupLng: number;
  driverLat?: number;
  driverLng?: number;
  priceSom: number;
  tariffName: string;
  paymentMethod: string;
  comment: string;
  cancelReason: string;
  createdAt: number;
  scheduledAt?: number;
  stopAddress: string;
  seats: number;
  waitingFeeSom: number;
  tipSom: number;
  driverRating: number;
  passengerRating: number;
  /** What the one rating disliked (chosen under the stars). */
  driverTags?: string[];
  passengerRatingReasons?: string[];
  acceptedAt: number;
  arrivedAt: number;
  startedAt: number;
  completedAt: number;
  cancelledAt: number;
}

const ms = (t: any): number => (t instanceof Timestamp ? t.toMillis() : t?.toMillis ? t.toMillis() : 0);

export function rideFromDoc(id: string, d: any): AppRide {
  return {
    id,
    status: d.status || '',
    city: d.city || '',
    passengerId: d.passengerId || '',
    passengerName: d.passengerName || 'Пассажир',
    passengerPhone: d.passengerPhone || '',
    driverId: d.driverId || null,
    driverName: d.driverName || '',
    driverCar: d.driverCar || '',
    driverPlate: d.driverPlate || '',
    pickupAddress: d.pickupAddress || '',
    dropoffAddress: d.dropoffAddress || '',
    pickupLat: Number(d.pickupLat) || 0,
    pickupLng: Number(d.pickupLng) || 0,
    driverLat: typeof d.driverLat === 'number' ? d.driverLat : undefined,
    driverLng: typeof d.driverLng === 'number' ? d.driverLng : undefined,
    priceSom: Number(d.priceSom) || 0,
    tariffName: d.tariffName || (d.serviceType === 'INTERCITY' ? 'Межгород' : 'Такси'),
    paymentMethod: d.paymentMethod === 'CARD' ? 'Карта' : 'Наличные / QR',
    comment: d.comment || '',
    cancelReason: d.cancelReason || '',
    createdAt: ms(d.createdAt),
    scheduledAt: d.scheduledAt ? ms(d.scheduledAt) : undefined,
    stopAddress: d.stopAddress || '',
    seats: Number(d.seats) || 0,
    waitingFeeSom: Number(d.waitingFeeSom) || 0,
    tipSom: Number(d.tipSom) || 0,
    driverRating: Number(d.driverRating) || 0,
    passengerRating: Number(d.passengerRating) || 0,
    driverTags: Array.isArray(d.driverTags) ? d.driverTags.map(String) : [],
    passengerRatingReasons: Array.isArray(d.passengerRatingReasons) ? d.passengerRatingReasons.map(String) : [],
    acceptedAt: ms(d.acceptedAt),
    arrivedAt: ms(d.arrivedAt),
    startedAt: ms(d.startedAt),
    completedAt: ms(d.completedAt),
    cancelledAt: ms(d.cancelledAt)
  };
}

/** A live statistics view holds at most this many orders (Firestore refuses a larger limit); the screen says so when it is reached. */
export const STATS_LIMIT = 10000;

/** Rides created in [from, end), newest first (statistics). */
export function watchRidesBetween(fromMillis: number, endMillis: number, onData: (rides: AppRide[]) => void, onError: (e: Error) => void) {
  const q = query(
    collection(db, 'rides'),
    where('createdAt', '>=', Timestamp.fromMillis(fromMillis)),
    where('createdAt', '<', Timestamp.fromMillis(endMillis)),
    orderBy('createdAt', 'desc'),
    limit(STATS_LIMIT)
  );
  return onSnapshot(q, (s) => onData(withDemo(s.docs.map((d) => rideFromDoc(d.id, d.data())), () => demoRides(fromMillis, endMillis))), onError);
}

/** Passengers who ordered before the period; everyone else in it is new. */
export async function fetchEarlierPassengers(beforeMillis: number): Promise<Set<string>> {
  const s = await getAllDocs(
    query(collection(db, 'rides'), where('createdAt', '<', Timestamp.fromMillis(beforeMillis)), orderBy('createdAt', 'desc'))
  );
  return new Set(s.docs.map((d) => String(d.data().passengerId || '')));
}

/** Active and booked rides (whatever their age). */
export function watchActiveRides(onData: (rides: AppRide[]) => void, onError: (e: Error) => void) {
  const q = query(
    collection(db, 'rides'),
    where('status', 'in', ['SEARCHING', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'BOOKED']),
    orderBy('createdAt', 'desc'),
    limit(2000)
  );
  return onSnapshot(q, (s) => onData(withDemo(s.docs.map((d) => rideFromDoc(d.id, d.data())), demoActiveRides)), onError);
}

// ---------- driver applications ----------
export interface DriverApplication {
  uid: string;
  fullName: string;
  phone: string;
  city: string;
  car: string;
  plate: string;
  licenseNumber: string;
  passportNumber: string;
  experienceYears: number;
  payPhone: string;
  tariffs: string[];
  status: string;
  rejectReason: string;
  birthDate: string;
  workType: string;
  insuranceUntil: string;
  taxiLicenseUntil: string;
  createdAt: number;
  reviewedAt: number;
  /** The park that is asked to look at this application first. */
  checkParkId: string;
  parkCheck: { ok: boolean; note: string; at: number } | null;
}

const applicationFrom = (uid: string, x: any): DriverApplication => ({
  uid,
  fullName: x.fullName || '',
  phone: x.phone || '',
  city: x.city || '',
  car: x.car || '',
  plate: x.plate || '',
  licenseNumber: x.licenseNumber || '',
  passportNumber: x.passportNumber || '',
  experienceYears: Number(x.experienceYears) || 0,
  payPhone: x.payPhone || '',
  tariffs: Array.isArray(x.tariffs) ? x.tariffs : [],
  status: x.status || 'pending',
  rejectReason: x.rejectReason || '',
  birthDate: x.birthDate || '',
  workType: x.workType || '',
  insuranceUntil: x.insuranceUntil || '',
  taxiLicenseUntil: x.taxiLicenseUntil || '',
  createdAt: ms(x.createdAt),
  reviewedAt: ms(x.reviewedAt),
  checkParkId: x.checkParkId || '',
  parkCheck: x.parkCheck ? { ok: x.parkCheck.ok === true, note: x.parkCheck.note || '', at: ms(x.parkCheck.at) } : null
});

/** The park looks at its own drivers' applications first; the owner still decides. */
export function watchParkApplications(parkId: string, onData: (a: DriverApplication[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    query(collection(db, 'driver_applications'), where('checkParkId', '==', parkId)),
    (s) => onData(s.docs.map((d) => applicationFrom(d.id, d.data())).sort((a, b) => a.createdAt - b.createdAt)),
    onError
  );
}

export const handApplicationToPark = (uid: string, parkId: string) =>
  updateDoc(doc(db, 'driver_applications', uid), { checkParkId: parkId });

export const parkChecksApplication = (uid: string, ok: boolean, note: string) =>
  updateDoc(doc(db, 'driver_applications', uid), { parkCheck: { ok, note: note.trim().slice(0, 200), at: serverTimestamp() } });

export function watchApplications(onData: (a: DriverApplication[]) => void, onError: (e: Error) => void) {
  const q = query(collection(db, 'driver_applications'), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (s) =>
      onData(
        withDemo(
        s.docs.map((d) => applicationFrom(d.id, d.data())),
        demoApplications)
      ),
    onError
  );
}

export const PHOTO_TITLES: Record<string, string> = {
  driver_face: 'Лицо водителя',
  passport: 'Паспорт — лицевая',
  passport_back: 'Паспорт — обратная',
  selfie_passport: 'Селфи с паспортом',
  license: 'Права — лицевая',
  license_back: 'Права — обратная',
  tech_passport: 'Техпаспорт',
  insurance: 'ОСАГО',
  taxi_license: 'Лицензия такси',
  no_criminal: 'Справка о несудимости',
  car_front: 'Авто спереди',
  car_back: 'Авто сзади',
  car_left: 'Авто слева',
  car_right: 'Авто справа',
  car_interior: 'Салон'
};

export async function fetchPhotos(uid: string): Promise<Record<string, string>> {
  if (isDemoId(uid)) return {};
  const s = await getDocs(collection(db, 'registrations', uid, 'photos'));
  const out: Record<string, string> = {};
  s.docs.forEach((d) => {
    const data = d.data().data;
    if (typeof data === 'string') out[d.id] = data.startsWith('data:') ? data : `data:image/jpeg;base64,${data.replace(/\s/g, '')}`;
  });
  return out;
}

/** Same as the app: role "driver", face photo for passengers, application approved. */
export async function approveApplication(a: DriverApplication, parkId = ''): Promise<void> {
  logAction(`Одобрен водитель ${a.fullName}`);
  refuseDemo(a.uid);
  const batch = writeBatch(db);
  try {
    const face = await getDoc(doc(db, 'registrations', a.uid, 'photos', 'driver_face'));
    const data = face.data()?.data;
    if (typeof data === 'string' && data.length > 100) {
      batch.set(doc(db, 'driver_avatars', a.uid), { data, updatedAt: serverTimestamp() });
    }
  } catch {
    /* no face photo: approve anyway */
  }
  // Park history and document dates of an earlier approval are kept.
  const old = (await getDoc(doc(db, 'roles', a.uid))).data() || {};
  const spans = spansOf(old).map((s) => (s.to === 0 ? { ...s, to: Date.now() } : s));
  if (parkId) spans.push({ park: parkId, from: Date.now(), to: 0 });
  const dates = {
    insuranceUntil: a.insuranceUntil || old.insuranceUntil || '',
    inspectionUntil: old.inspectionUntil || '',
    taxiLicenseUntil: a.taxiLicenseUntil || old.taxiLicenseUntil || ''
  };
  batch.set(doc(db, 'roles', a.uid), {
    ...Object.fromEntries(Object.entries(dates).filter(([, v]) => v)),
    ...(parkId ? { parkId } : {}),
    ...(spans.length ? { parkSpans: spans } : {}),
    role: 'driver',
    name: a.fullName,
    car: a.car,
    plate: a.plate,
    payPhone: a.payPhone || a.phone,
    tariffs: a.tariffs,
    blocked: false,
    approvedAt: serverTimestamp()
  });
  batch.update(doc(db, 'driver_applications', a.uid), { status: 'approved', reviewedAt: serverTimestamp() });
  await batch.commit();
}

export async function rejectApplication(uid: string, reason: string): Promise<void> {
  logAction(`Отклонена заявка водителя: ${reason.slice(0, 60)}`);
  refuseDemo(uid);
  await updateDoc(doc(db, 'driver_applications', uid), {
    status: 'rejected',
    rejectReason: reason.slice(0, 200),
    reviewedAt: serverTimestamp()
  });
}

// ---------- drivers, balances ----------
export interface DriverRow {
  uid: string;
  name: string;
  car: string;
  plate: string;
  payPhone: string;
  tariffs: string[];
  blocked: boolean;
  /** Taxi park the driver is in now, or empty. */
  parkId: string;
  parkSpans: ParkSpan[];
  /** "ДД.ММ.ГГГГ" or empty. */
  taxiLicenseUntil: string;
  insuranceUntil: string;
  inspectionUntil: string;
  /** Park that blocked the driver; empty when the owner did. */
  blockedByPark: string;
  /** The park asks the owner to take this driver out. */
  leaveAsked: boolean;
}

export const driverFromDoc = (uid: string, x: any): DriverRow => ({
  uid,
  name: x.name || '',
  car: x.car || '',
  plate: x.plate || '',
  payPhone: x.payPhone || '',
  tariffs: Array.isArray(x.tariffs) ? x.tariffs : [],
  blocked: x.role === 'driver_blocked',
  parkId: x.parkId || '',
  parkSpans: spansOf(x),
  taxiLicenseUntil: x.taxiLicenseUntil || '',
  insuranceUntil: x.insuranceUntil || '',
  inspectionUntil: x.inspectionUntil || '',
  blockedByPark: x.blockedByPark || '',
  leaveAsked: x.leaveAsked === true
});

export function watchDrivers(onData: (d: DriverRow[]) => void, onError: (e: Error) => void) {
  const q = query(collection(db, 'roles'), where('role', 'in', ['driver', 'driver_blocked']), limit(10000) /* Firestore allows no more */);
  return onSnapshot(
    q,
    (s) =>
      onData(
        withDemo(
        s.docs.map((d) => driverFromDoc(d.id, d.data())),
        demoDrivers)
      ),
    onError
  );
}

/** Days left of a "ДД.ММ.ГГГГ" date including today; null when empty or wrong. */
export function daysLeft(date: string): number | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(date.trim());
  if (!m) return null;
  const end = new Date(+m[3], +m[2] - 1, +m[1]);
  if (end.getDate() !== +m[1] || end.getMonth() !== +m[2] - 1) return null;
  return Math.floor((end.getTime() + 86_400_000 - Date.now()) / 86_400_000);
}

export async function setTaxiLicense(uid: string, until: string): Promise<void> {
  refuseDemo(uid);
  await updateDoc(doc(db, 'roles', uid), { taxiLicenseUntil: until.trim().slice(0, 10) });
}

export async function fetchDriverPhone(uid: string): Promise<string> {
  if (isDemoId(uid)) return '';
  try {
    return String((await getDoc(doc(db, 'roles', uid))).data()?.payPhone || '');
  } catch {
    return '';
  }
}

export async function setDriverBlocked(uid: string, blocked: boolean): Promise<void> {
  logAction(`${blocked ? 'Заблокирован' : 'Разблокирован'} водитель ${uid.slice(0, 6)}`);
  refuseDemo(uid);
  // The owner's own block must not be lifted by a park.
  await updateDoc(doc(db, 'roles', uid), { role: blocked ? 'driver_blocked' : 'driver', blocked, blockedByPark: deleteField() });
}

export async function parkSetBlocked(uid: string, parkId: string, blocked: boolean): Promise<void> {
  refuseDemo(uid);
  await updateDoc(doc(db, 'roles', uid), { role: blocked ? 'driver_blocked' : 'driver', blocked, blockedByPark: blocked ? parkId : deleteField() });
}

export type DocDate = 'insuranceUntil' | 'inspectionUntil' | 'taxiLicenseUntil';

export async function setDocDate(uid: string, field: DocDate, until: string): Promise<void> {
  refuseDemo(uid);
  await updateDoc(doc(db, 'roles', uid), { [field]: until.trim().slice(0, 10) });
}

export async function setLeaveAsked(uid: string, asked: boolean): Promise<void> {
  refuseDemo(uid);
  await updateDoc(doc(db, 'roles', uid), { leaveAsked: asked ? true : deleteField() });
}

export interface DriverBalance {
  trips: number;
  commissionSom: number;
  intercityCommissionSom: number;
  cardPayoutSom: number;
  bonusSom: number;
  paidSom: number;
  taxSom: number;
  /** Taxi park share, all time. */
  parkSom: number;
  /** The part of it that belongs to the park the driver is in now. */
  parkOpenSom: number;
  debtSom: number;
  cancelled: number;
}

export const driverNet = (price: number, pct: number) => price - Math.min(price, Math.max(0, Math.round(price * (Math.min(35, Math.max(1, pct)) / 100))));

// ---------- state tax (config/tax) ----------
/** A time span in which the tax is withheld; past spans keep their own rates. to = 0: still running. */
export interface TaxPeriod {
  from: number;
  to: number;
  income: number;
  social: number;
}

const covers = (p: TaxPeriod, millis: number) => millis >= p.from && (p.to === 0 || millis < p.to);
/** Rounded separately, the same as in the app (TaxPeriod.taxOn). */
const taxParts = (p: TaxPeriod, base: number) => ({ income: Math.round((base * p.income) / 100), social: Math.round((base * p.social) / 100) });
const seatsGross = (t: any) => Math.max(0, (Number(t.seatsTotal) || 0) - (Number(t.seatsLeft) || 0)) * (Number(t.pricePerSeat) || 0);

export function watchTax(onData: (p: TaxPeriod[]) => void) {
  return onSnapshot(
    doc(db, 'config', 'tax'),
    (s) => onData(Array.isArray(s.data()?.periods) ? (s.data()!.periods as TaxPeriod[]) : []),
    () => onData([])
  );
}

/** Switching off or changing a rate closes the running period, so old orders are never recounted. */
export async function saveTax(periods: TaxPeriod[], enabled: boolean, income: number, social: number): Promise<void> {
  const now = Date.now();
  const next = periods.map((p) => (p.to === 0 && (!enabled || p.income !== income || p.social !== social) ? { ...p, to: now } : p));
  if (enabled && !next.some((p) => p.to === 0)) next.push({ from: now, to: 0, income, social });
  await setDoc(doc(db, 'config', 'tax'), { periods: next.slice(-40), updatedAt: serverTimestamp() });
}

/** Tax on completed orders, rounded per driver like the report. */
export function taxOfRides(rides: { driverId: string | null; createdAt: number; priceSom: number }[], periods: TaxPeriod[]): number {
  return periods.reduce((total, p) => {
    const bases: Record<string, number> = {};
    rides.forEach((r) => { if (covers(p, r.createdAt)) bases[r.driverId || ''] = (bases[r.driverId || ''] || 0) + r.priceSom; });
    return total + Object.values(bases).reduce((sum, base) => sum + taxParts(p, base).income + taxParts(p, base).social, 0);
  }, 0);
}

export async function setDriverTariffs(uid: string, tariffs: string[]): Promise<void> {
  refuseDemo(uid);
  await updateDoc(doc(db, 'roles', uid), { tariffs: tariffs.slice(0, 25) });
}

/** Route and driver of the ride a support message is about. */
export async function fetchTicketRide(rideId: string): Promise<{ route: string; driver: string; phone: string } | null> {
  if (isDemoId(rideId)) return { route: 'Ала-Тоо → Аэропорт (пример)', driver: 'Бакыт', phone: '' };
  const ride = (await getDoc(doc(db, 'rides', rideId))).data();
  if (!ride) return null;
  const role = ride.driverId ? (await getDoc(doc(db, 'roles', ride.driverId))).data() : undefined;
  return { route: `${ride.pickupAddress || '?'} → ${ride.dropoffAddress || '?'}`, driver: ride.driverName || '', phone: role?.payPhone || '' };
}

export interface TaxReportRow {
  driverId: string;
  baseSom: number;
  incomeSom: number;
  socialSom: number;
}

/** Per driver: taxed orders and intercity seats between the two moments. */
export async function fetchTaxReport(start: number, end: number, periods: TaxPeriod[]): Promise<TaxReportRow[]> {
  const range = (field: string) => [where(field, '>=', Timestamp.fromMillis(start)), where(field, '<', Timestamp.fromMillis(end))];
  const [rides, trips] = await Promise.all([
    getAllDocs(query(collection(db, 'rides'), ...range('createdAt'))),
    getAllDocs(query(collection(db, 'intercity_trips'), ...range('departureAt')))
  ]);
  const bases = new Map<string, number[]>();
  const add = (driverId: string, millis: number, sum: number) => {
    const i = periods.findIndex((p) => covers(p, millis));
    if (!driverId || i < 0 || sum <= 0) return;
    const list = bases.get(driverId) || periods.map(() => 0);
    list[i] += sum;
    bases.set(driverId, list);
  };
  rides.docs.forEach((d) => {
    const r = d.data();
    if (r.status === 'COMPLETED') add(r.driverId, r.createdAt?.toMillis?.() || 0, Number(r.priceSom) || 0);
  });
  trips.docs.forEach((d) => {
    const t = d.data();
    const at = t.departureAt?.toMillis?.() || 0;
    if (t.status !== 'cancelled' && at <= Date.now()) add(t.driverId, at, seatsGross(t));
  });
  if (demoOn()) {
    const shown = periods.find((p) => p.to === 0) || { from: 0, to: 0, income: 1, social: 1 };
    const sample: Record<string, number> = {};
    demoRides(start, end).forEach((r) => { if (r.status === 'COMPLETED' && r.driverId) sample[r.driverId] = (sample[r.driverId] || 0) + r.priceSom; });
    const rows = Object.entries(sample).map(([driverId, base]) => {
      const part = taxParts(shown, base);
      return { driverId, baseSom: base, incomeSom: part.income, socialSom: part.social };
    });
    if (bases.size === 0) return rows;
  }
  return [...bases.entries()].map(([driverId, list]) =>
    list.reduce(
      (row, base, i) => {
        const part = taxParts(periods[i], base);
        return { driverId, baseSom: row.baseSom + base, incomeSom: row.incomeSom + part.income, socialSom: row.socialSom + part.social };
      },
      { driverId, baseSom: 0, incomeSom: 0, socialSom: 0 }
    )
  );
}

/** Same formula as the app (DriverBalance.compute). */
export async function fetchDriverBalance(uid: string, cfg: AppConfig, taxPeriods: TaxPeriod[] = [], ridesFrom: 'rides' | 'park_rides' = 'rides'): Promise<DriverBalance> {
  if (isDemoId(uid)) return demoBalance(uid);
  const rides = await getAllDocs(query(collection(db, ridesFrom), where('driverId', '==', uid)));
  let commission = 0;
  let cardPayout = 0;
  let cancelled = 0;
  const perDay: Record<string, number> = {};
  let trips = 0;
  const parkPeriods = await fetchParkPeriods(spansOf((await getDoc(doc(db, 'roles', uid))).data()));
  const taxBase = taxPeriods.map(() => 0);
  const parkBase = parkPeriods.map(() => 0);
  const addTaxBase = (millis: number, sum: number) => {
    const i = taxPeriods.findIndex((p) => covers(p, millis));
    if (i >= 0) taxBase[i] += sum;
    const k = parkPeriods.findIndex((p) => covers(p, millis));
    if (k >= 0) parkBase[k] += sum;
  };
  rides.docs.forEach((d) => {
    const r = d.data();
    if (r.status === 'CANCELLED') cancelled++;
    if (r.status !== 'COMPLETED') return;
    trips++;
    const price = Number(r.priceSom) || 0;
    addTaxBase(r.createdAt?.toMillis?.() || 0, price);
    const net = driverNet(price, rateAt(cfg, r.createdAt?.toMillis?.() || Date.now()));
    // Counted for the driver only once the bank confirmed the money (the server writes paidOnline).
    if (r.paidOnline === true) cardPayout += net;
    else commission += price - net;
    const day = r.createdAt?.toDate ? r.createdAt.toDate().toDateString() : '';
    perDay[day] = (perDay[day] || 0) + 1;
  });
  const bonusDays =
    cfg.goalTrips > 0 && cfg.goalBonusSom > 0 ? Object.values(perDay).filter((n) => n >= cfg.goalTrips).length : 0;
  // Seats sold on the driver's own intercity trips: charged after departure, cancelled trips are free.
  const intercity = await getAllDocs(query(collection(db, 'intercity_trips'), where('driverId', '==', uid)));
  let intercityCommission = 0;
  intercity.docs.forEach((d) => {
    const t = d.data();
    if (t.status === 'cancelled' || !t.departureAt?.toMillis || t.departureAt.toMillis() > Date.now()) return;
    const gross = Math.max(0, (Number(t.seatsTotal) || 0) - (Number(t.seatsLeft) || 0)) * (Number(t.pricePerSeat) || 0);
    intercityCommission += gross - driverNet(gross, rateAt(cfg, t.departureAt.toMillis()));
    addTaxBase(t.departureAt.toMillis(), gross);
  });
  const paidSnap = await getDoc(doc(db, 'driver_balances', uid)).catch((e) => {
    if (ridesFrom === 'park_rides') return null;
    throw e;
  });
  // Money the driver has taken out to a card (written by the server) lowers the account.
  const paid = (Number(paidSnap?.data()?.paidSom) || 0) - (Number(paidSnap?.data()?.withdrawnSom) || 0);
  const bonus = bonusDays * cfg.goalBonusSom;
  const tax = taxPeriods.reduce((sum, p, i) => {
    const part = taxParts(p, taxBase[i]);
    return sum + part.income + part.social;
  }, 0);
  const parkOf = (open: boolean | null) => parkPeriods.reduce((sum, p, i) => sum + (open === null || p.open === open ? taxParts(p, parkBase[i]).income : 0), 0);
  const park = parkOf(null);
  return { trips, commissionSom: commission, intercityCommissionSom: intercityCommission, cardPayoutSom: cardPayout, bonusSom: bonus, paidSom: paid, taxSom: tax, parkSom: park, parkOpenSom: parkOf(true), debtSom: commission + intercityCommission + tax + park - cardPayout - bonus - paid, cancelled };
}

export async function addDriverPayment(uid: string, amountSom: number): Promise<void> {
  refuseDemo(uid);
  const sum = Math.round(amountSom);
  // A stray extra zero is easy to type: ask once before booking a big sum.
  if (sum >= 20000 && typeof window !== 'undefined' && !window.confirm(`Записать ${sum} сом? Проверьте, нет ли лишнего нуля.`)) return;
  const batch = writeBatch(db);
  batch.set(doc(db, 'driver_balances', uid), { paidSom: increment(sum), updatedAt: serverTimestamp() }, { merge: true });
  // One line per payment, so the owner can see when money came in.
  batch.set(doc(collection(db, 'driver_balances', uid, 'topups')), { amountSom: sum, createdAt: serverTimestamp() });
  await batch.commit();
}

/** Driver id -> the six-digit account number the driver names when sending money. */
export async function fetchAccountNumbers(): Promise<Record<string, string>> {
  const snap = await getDocs(collection(db, 'driver_account_ids'));
  return Object.fromEntries(snap.docs.map((d) => [d.id, String(d.data().number || '')]));
}

export async function fetchAccountNumber(uid: string): Promise<string> {
  if (isDemoId(uid)) return '';
  const snap = await getDoc(doc(db, 'driver_account_ids', uid));
  return String(snap.data()?.number || '');
}

export interface Topup { amountSom: number; createdAt: number; source?: string }

export async function fetchTopups(uid: string): Promise<Topup[]> {
  if (isDemoId(uid)) return [];
  const snap = await getDocs(query(collection(db, 'driver_balances', uid, 'topups'), orderBy('createdAt', 'desc'), limit(100)));
  return snap.docs.map((d) => ({ amountSom: Number(d.data().amountSom) || 0, createdAt: d.data().createdAt?.toMillis?.() || 0, source: d.data().source }));
}

// ---------- prices and settings (config/app) ----------
export interface AppConfig {
  commissionPercent: number;
  /** Rates by date (config/commission); empty until the rate is changed for the first time. */
  commissionHistory: CommissionPeriod[];
  tariffs: Record<string, { baseSom: number; perKmSom: number }>;
  /** Prices that differ in one city: city name -> tariff id -> price. */
  cityTariffs: Record<string, Record<string, { baseSom: number; perKmSom: number }>>;
  /** Order page extras switched off in the app (same keys as OrderOptions). */
  hiddenOptions: string[];
  promoCode: string;
  promoPercent: number;
  promoActive: boolean;
  intercity: Record<string, number>;
  referralPercent: number;
  goalTrips: number;
  goalBonusSom: number;
  debtLimitSom: number;
  /** Drivers pay in advance: an empty account gets no orders. */
  prepaid: boolean;
  /** Where drivers send the commission. */
  payPhone: string;
  payName: string;
  /** Night, holiday and late-cancel settings made in the app: kept as they are on save. */
  extra: Record<string, number>;
}

const EXTRA_KEYS = ['nightPercent', 'nightFromHour', 'nightToHour', 'holidayPercent', 'lateCancelSom'];

export const DEFAULT_CONFIG: AppConfig = {
  commissionPercent: 14,
  commissionHistory: [],
  tariffs: {},
  cityTariffs: {},
  hiddenOptions: [],
  promoCode: '',
  promoPercent: 0,
  promoActive: false,
  intercity: {},
  referralPercent: 20,
  goalTrips: 0,
  goalBonusSom: 0,
  debtLimitSom: 0,
  prepaid: false,
  payPhone: '',
  payName: '',
  extra: {}
};

/** App tariffs with their default prices (same as the app). */
export const APP_TARIFFS: { id: string; name: string; base: number; perKm: number }[] = [
  ['econom', 'Эконом', 90, 20], ['econom_plus', 'Эконом+', 110, 23], ['comfort', 'Комфорт', 130, 26],
  ['comfort_plus', 'Комфорт+', 170, 32], ['business', 'Бизнес', 250, 42], ['premium', 'Премиум', 420, 60],
  ['minivan', 'Минивэн', 190, 32], ['microbus', 'Микроавтобус', 400, 42], ['airport', 'Аэропорт', 600, 15],
  ['hourly', 'Почасовая', 1400, 0], ['child', 'Детский', 150, 28], ['lady', 'Леди-такси', 145, 26],
  ['green_ev', 'Электро', 110, 22], ['inva', 'Инва-такси', 200, 28], ['courier', 'Курьер', 120, 18],
  ['sober_driver', 'Трезвый водитель', 450, 45], ['wedding', 'Свадебный кортеж', 3000, 60], ['tow', 'Эвакуатор', 1500, 60],
  ['cargo_15', 'Грузовой 1,5 т', 550, 38], ['cargo_35', 'Грузовой 3,5 т', 900, 45], ['cargo_5', 'Грузовой 5 т', 1400, 55],
  ['cargo_10', 'Грузовой 10 т', 2200, 70], ['cargo_loaders', 'Грузчики', 1700, 45]
].map(([id, name, base, perKm]) => ({ id: id as string, name: name as string, base: base as number, perKm: perKm as number }));

/** The commission that applies to orders made from `from` on. Kept oldest first. */
export interface CommissionPeriod { from: number; percent: number }

const commissionPeriods = (d: any): CommissionPeriod[] =>
  (Array.isArray(d?.periods) ? d.periods : [])
    .filter((p: any) => typeof p?.from === 'number' && typeof p?.percent === 'number')
    .sort((a: CommissionPeriod, b: CommissionPeriod) => a.from - b.from);

/** Percent for an order made at `ms`, so a new rate never changes what old orders cost. */
export const rateAt = (cfg: AppConfig, ms: number): number => {
  const h = cfg.commissionHistory || [];
  if (!h.length) return cfg.commissionPercent;
  return ([...h].reverse().find((p) => p.from <= ms) || h[0]).percent;
};

/** Prices and settings together with the commission history, so a balance is never counted with only half of them. */
export function watchConfig(onData: (c: AppConfig) => void) {
  let config: AppConfig | null = null;
  let history: CommissionPeriod[] | null = null;
  const send = () => { if (config && history) onData({ ...config, commissionHistory: history }); };
  const stopHistory = onSnapshot(
    doc(db, 'config', 'commission'),
    (s) => { history = commissionPeriods(s.data()); send(); },
    () => { history = []; send(); }
  );
  const stopConfig = onSnapshot(
    doc(db, 'config', 'app'),
    (s) => {
      const d = s.data() || {};
      config = {
        commissionHistory: [],
        commissionPercent: Number(d.commissionPercent) || 14,
        tariffs: d.tariffs || {},
        cityTariffs: d.cityTariffs || {},
        hiddenOptions: Array.isArray(d.hiddenOptions) ? d.hiddenOptions : [],
        promoCode: d.promoCode || '',
        promoPercent: Number(d.promoPercent) || 0,
        promoActive: d.promoActive === true,
        intercity: d.intercity || {},
        referralPercent: typeof d.referralPercent === 'number' ? d.referralPercent : 20,
        goalTrips: Number(d.goalTrips) || 0,
        goalBonusSom: Number(d.goalBonusSom) || 0,
        debtLimitSom: Number(d.debtLimitSom) || 0,
        prepaid: d.prepaid === true,
        payPhone: d.payPhone || '',
        payName: d.payName || '',
        extra: Object.fromEntries(EXTRA_KEYS.filter((k) => typeof d[k] === 'number').map((k) => [k, d[k]]))
      };
      send();
    },
    () => { config = DEFAULT_CONFIG; send(); }
  );
  return () => { stopConfig(); stopHistory(); };
}

export async function saveConfig(c: AppConfig): Promise<void> {
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));
  const percent = clamp(c.commissionPercent, 0, 50);
  const [saved, savedHistory] = await Promise.all([getDoc(doc(db, 'config', 'app')), getDoc(doc(db, 'config', 'commission'))]);
  const previous = Number(saved.data()?.commissionPercent) || 14;
  const history = commissionPeriods(savedHistory.data());
  const batch = writeBatch(db);
  if (percent !== (history.length ? history[history.length - 1].percent : previous)) {
    const periods = [...(history.length ? history : [{ from: 0, percent: previous }]), { from: Date.now(), percent }].slice(-100);
    batch.set(doc(db, 'config', 'commission'), { periods, updatedAt: serverTimestamp() });
  }
  batch.set(doc(db, 'config', 'app'), {
    commissionPercent: percent,
    tariffs: Object.fromEntries(
      Object.entries(c.tariffs).map(([id, p]) => [id, { baseSom: clamp(p.baseSom, 0, 5000), perKmSom: clamp(p.perKmSom, 0, 500) }])
    ),
    cityTariffs: Object.fromEntries(
      Object.entries(c.cityTariffs || {}).map(([city, list]) => [
        city,
        Object.fromEntries(Object.entries(list).map(([id, p]) => [id, { baseSom: clamp(p.baseSom, 0, 5000), perKmSom: clamp(p.perKmSom, 0, 500) }]))
      ])
    ),
    hiddenOptions: (c.hiddenOptions || []).slice(0, 20),
    promoCode: (c.promoCode || '').trim().toUpperCase().slice(0, 20),
    promoPercent: clamp(c.promoPercent, 0, 90),
    promoActive: Boolean(c.promoActive && c.promoCode),
    intercity: Object.fromEntries(Object.entries(c.intercity).map(([k, v]) => [k, clamp(v, 0, 50000)])),
    referralPercent: clamp(c.referralPercent, 0, 90),
    goalTrips: clamp(c.goalTrips, 0, 100),
    goalBonusSom: clamp(c.goalBonusSom, 0, 100000),
    debtLimitSom: clamp(c.debtLimitSom, 0, 1000000),
    ...c.extra,
    ...(c.prepaid ? { prepaid: true } : {}),
    ...(c.payPhone.trim() ? { payPhone: c.payPhone.trim().slice(0, 20) } : {}),
    ...(c.payName.trim() ? { payName: c.payName.trim().slice(0, 60) } : {}),
    updatedAt: serverTimestamp()
  });
  await batch.commit();
}

// ---------- live cars (driver_locations) ----------
export interface DriverLocation {
  id: string;
  lat: number;
  lng: number;
  city: string;
  name: string;
  car: string;
  plate: string;
  busy: boolean;
  updatedAt: number;
}

/** Cars that stopped reporting for 3 minutes are hidden. */
export const STALE_AFTER_MS = 3 * 60_000;

export function watchDriverLocations(onData: (cars: DriverLocation[]) => void) {
  return onSnapshot(
    query(collection(db, 'driver_locations'), limit(500)),
    (s) =>
      onData(
        withDemo(
        s.docs.map((d) => {
          const v = d.data();
          return {
            id: d.id,
            lat: Number(v.lat),
            lng: Number(v.lng),
            city: v.city || '',
            name: v.name || '',
            car: v.car || '',
            plate: v.plate || '',
            busy: v.busy === true,
            updatedAt: v.updatedAt?.toMillis ? v.updatedAt.toMillis() : Date.now()
          };
        }),
        demoCars)
      ),
    () => onData([])
  );
}

// ---------- SOS ----------
export interface SosAlert {
  id: string;
  userId: string;
  tripId: string;
  lat: number;
  lng: number;
  address: string;
  city: string;
  driverName: string;
  carInfo: string;
  reason?: string;
  note?: string;
  resolved: boolean;
  createdAt: number;
  resolvedAt: number;
}

const HELP_REASONS: Record<string, string> = {
  conflict: 'Конфликт с пассажиром', crash: 'Попал в ДТП', stuck: 'Застрял на дороге', breakdown: 'Поломка, не едет',
  battery: 'Сел аккумулятор, нужен прикурить', tire: 'Прокол колеса', fuel: 'Кончился бензин', threat: 'Угрожают или нападают',
  health: 'Мне плохо, нужна помощь', passenger_unwell: 'Пассажир без сознания или пьяный', no_pay: 'Пассажир не платит', other: 'Другое'
};
/** Why the driver called for help; empty for an ordinary SOS. */
export const sosReason = (a: { reason?: string; note?: string }) => (a.reason ? `${HELP_REASONS[a.reason] || 'Другое'}${a.note ? `: ${a.note}` : ''}` : '');
/** Danger to the person: shown red. */
export const sosUrgent = (a: { reason?: string }) => ['threat', 'health', 'crash', 'conflict'].includes(a.reason || '');

export function watchSos(onData: (a: SosAlert[]) => void, onError: (e: Error) => void) {
  const q = query(collection(db, 'sos_alerts'), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (s) =>
      onData(
        withDemo(
          s.docs.map((d): SosAlert => {
            const x = d.data();
            return {
              id: d.id,
              userId: x.userId || '',
              tripId: x.tripId || '',
              lat: Number(x.lat) || 0,
              lng: Number(x.lng) || 0,
              address: x.address || '',
              city: x.city || '',
              driverName: x.driverName || '',
              carInfo: x.carInfo || '',
              reason: x.reason || '',
              note: x.note || '',
              resolved: x.resolved === true,
              createdAt: ms(x.createdAt) || Date.now(),
              resolvedAt: ms(x.resolvedAt)
            };
          }),
          demoSos)
      ),
    onError
  );
}

/** Who pressed the button and whom to call. Each part is optional: not everyone may read everything. */
export async function fetchSosPeople(a: SosAlert): Promise<{ name: string; phone: string; driverPhone: string }> {
  const out = { name: '', phone: '', driverPhone: '' };
  if (isDemoId(a.id)) return { ...out, name: 'Айгуль (пример)' };
  const read = async (path: string, id: string): Promise<any> => {
    try { return (await getDoc(doc(db, path, id))).data() || {}; } catch { return {}; }
  };
  const ride = a.tripId ? await read('rides', a.tripId) : {};
  const own = await read('roles', a.userId);
  const reg = await read('registrations', a.userId);
  out.name = reg.fullName || own.name || (ride.passengerId === a.userId ? ride.passengerName : '') || '';
  out.phone = reg.phone || own.payPhone || (ride.passengerId === a.userId ? ride.passengerPhone : '') || '';
  if (ride.driverId && ride.driverId !== a.userId) out.driverPhone = (await read('roles', ride.driverId)).payPhone || '';
  return out;
}

export async function resolveSos(id: string, staffUid: string): Promise<void> {
  refuseDemo(id);
  await updateDoc(doc(db, 'sos_alerts', id), { resolved: true, resolvedBy: staffUid, resolvedAt: serverTimestamp() });
}

// ---------- announcements ----------
export interface Announcement {
  id: string;
  /** "park": only the drivers of the park in parkId. */
  audience: 'drivers' | 'passengers' | 'all' | 'park';
  city: string;
  text: string;
  createdAt: number;
}

export function watchNews(onData: (n: Announcement[]) => void, onError: (e: Error) => void) {
  const q = query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(20));
  return onSnapshot(
    q,
    (s) =>
      onData(
        withDemo<Announcement>(
          s.docs.map((d) => {
            const x = d.data();
            return { id: d.id, audience: x.audience || 'all', city: x.city || '', text: x.text || '', createdAt: ms(x.createdAt) || Date.now() };
          }),
          demoNews)
      ),
    onError
  );
}

export async function sendNews(audience: Announcement['audience'], city: string, text: string, staffUid: string): Promise<void> {
  await setDoc(doc(collection(db, 'announcements')), { audience, city, text: text.trim().slice(0, 500), createdBy: staffUid, createdAt: serverTimestamp() });
}

export async function deleteNews(id: string): Promise<void> {
  refuseDemo(id);
  await deleteDoc(doc(db, 'announcements', id));
}

// ---------- support ----------
export interface SupportTicket {
  id: string;
  userId: string;
  name: string;
  phone: string;
  text: string;
  rideId: string;
  status: string;
  createdAt: number;
  resolvedAt: number;
  /** Chosen on the site form: complaint, idea, lost, delete (empty from the app). */
  topic: string;
  /** "site" when written on the site's complaints form. */
  source: string;
  /** Phone or e-mail to answer, from the site form. */
  contact: string;
}

export function watchTickets(onData: (t: SupportTicket[]) => void, onError: (e: Error) => void) {
  const q = query(collection(db, 'support_tickets'), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (s) =>
      onData(
        withDemo(
        s.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            userId: x.userId || '',
            name: x.name || '',
            phone: x.phone || '',
            text: x.text || '',
            rideId: x.rideId || '',
            status: x.status || 'open',
            createdAt: ms(x.createdAt),
            resolvedAt: ms(x.resolvedAt),
            topic: x.topic || '',
            source: x.source || '',
            contact: x.contact || ''
          };
        }),
        demoTickets)
      ),
    onError
  );
}

// ---------- business account requests ----------
export interface BusinessRequest { id: string; company: string; inn: string; contact: string; phone: string; status: string; createdAt: number }

export function watchBusinessRequests(onData: (r: BusinessRequest[]) => void) {
  return onSnapshot(
    query(collection(db, 'business_requests'), limit(100)),
    (s) =>
      onData(
        s.docs
          .map((d) => {
            const x = d.data();
            return { id: d.id, company: x.company || '', inn: x.inn || '', contact: x.contact || '', phone: x.phone || '', status: x.status || 'pending', createdAt: ms(x.createdAt) };
          })
          .sort((a, b) => b.createdAt - a.createdAt)
      ),
    () => onData([])
  );
}

export async function decideBusinessRequest(id: string, approve: boolean): Promise<void> {
  await updateDoc(doc(db, 'business_requests', id), { status: approve ? 'approved' : 'rejected', reviewedAt: serverTimestamp() });
}

export interface TicketLine { fromSupport: boolean; text: string; createdAt: number }

/** The conversation after the first message of a ticket. */
export function watchTicketLines(id: string, onData: (l: TicketLine[]) => void) {
  if (isDemoId(id)) { onData([]); return () => {}; }
  const q = query(collection(db, 'support_tickets', id, 'messages'), orderBy('createdAt'));
  return onSnapshot(
    q,
    (s) => onData(s.docs.map((d) => ({ fromSupport: d.data().from === 'support', text: d.data().text || '', createdAt: ms(d.data().createdAt) }))),
    () => onData([])
  );
}

/** Answer inside the app: the user sees it in "Поддержка" and gets the status "Есть ответ". */
export async function replyTicket(id: string, text: string): Promise<void> {
  refuseDemo(id);
  const t = text.trim().slice(0, 1000);
  if (!t) return;
  await addDoc(collection(db, 'support_tickets', id, 'messages'), { from: 'support', text: t, createdAt: serverTimestamp() });
  await updateDoc(doc(db, 'support_tickets', id), { status: 'answered', lastReplyAt: serverTimestamp() });
}

export async function resolveTicket(id: string): Promise<void> {
  refuseDemo(id);
  await updateDoc(doc(db, 'support_tickets', id), { status: 'resolved', resolvedAt: serverTimestamp() });
}

// ---------- dispatcher actions on rides ----------
/** Phone order: the dispatcher's account places the order for a caller (name and phone go to the driver). */
export async function createPhoneOrder(p: {
  dispatcherUid: string;
  clientName: string;
  clientPhone: string;
  city: string;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  priceSom: number;
  tariffId: string;
  tariffName: string;
}): Promise<string> {
  const ref = doc(collection(db, 'rides'));
  const pin = String(1000 + Math.floor(Math.random() * 9000));
  await setDoc(ref, {
    passengerId: p.dispatcherUid,
    passengerName: p.clientName.trim().slice(0, 80) || 'Клиент',
    passengerPhone: p.clientPhone.trim().slice(0, 20),
    status: 'SEARCHING',
    driverId: null,
    serviceType: 'TAXI',
    city: p.city,
    pickupAddress: p.pickupAddress.slice(0, 200),
    dropoffAddress: p.dropoffAddress.slice(0, 200),
    pickupLat: p.pickupLat,
    pickupLng: p.pickupLng,
    dropoffLat: p.dropoffLat,
    dropoffLng: p.dropoffLng,
    priceSom: Math.max(1, Math.min(100000, Math.round(p.priceSom))),
    paymentMethod: 'CASH',
    comment: `Заказ по телефону • PIN ${pin}`,
    tariffId: p.tariffId,
    tariffName: p.tariffName.slice(0, 30),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return ref.id;
}

/** The dispatcher gives an open order to a driver; the driver's app picks it up by itself. */
export async function assignDriver(rideId: string, driverId: string, dispatcherUid: string): Promise<void> {
  refuseDemo(rideId);
  refuseDemo(driverId);
  const r = (await getDoc(doc(db, 'roles', driverId))).data() || {};
  const change = {
    status: 'ASSIGNED',
    driverId,
    driverName: String(r.name || 'Водитель').slice(0, 80),
    driverCar: String(r.car || '').slice(0, 80),
    driverPlate: String(r.plate || '').slice(0, 20),
    driverPayPhone: String(r.payPhone || '').slice(0, 20),
    assignedBy: dispatcherUid,
    updatedAt: serverTimestamp()
  };
  const ref = doc(db, 'rides', rideId);
  // Without the time if the database does not accept the new field yet.
  await updateDoc(ref, { ...change, acceptedAt: serverTimestamp() }).catch(() => updateDoc(ref, change));
}

/** Only the passenger (or the dispatcher who placed a phone order) can cancel by the rules. */
export async function cancelOwnRide(rideId: string, reason: string): Promise<void> {
  refuseDemo(rideId);
  const ref = doc(db, 'rides', rideId);
  const change = { status: 'CANCELLED', cancelReason: reason.slice(0, 100), updatedAt: serverTimestamp() };
  await updateDoc(ref, { ...change, cancelledAt: serverTimestamp() }).catch(() => updateDoc(ref, change));
}
