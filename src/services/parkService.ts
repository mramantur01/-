/**
 * Taxi parks. The owner sets the most a park may add on top of the commission, the park picks its own
 * percent. Drivers pay everything to the owner, who then pays each park its share.
 * Access is checked by firestore.rules (park_invites/{director's e-mail}).
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { db } from '../firebase';
import { demoCandidates, demoOn, demoParkBalance, demoParks, demoParkRates, isDemoId, refuseDemo } from './demo';

export const PARK_LIMIT = 20;

export interface Park {
  id: string;
  name: string;
  maxPercent: number;
  active: boolean;
  /** Director's Google e-mail (only the owner sees the list). */
  email: string;
}

/** One stretch of a driver's membership; to = 0: still in the park. */
export interface ParkSpan {
  park: string;
  from: number;
  to: number;
}

export interface ParkRate {
  from: number;
  percent: number;
}

/** Same shape as a tax period, so the same sums work for both. */
export interface ParkPeriod {
  from: number;
  to: number;
  income: number;
  social: number;
  /** Belongs to the park the driver is in now. */
  open: boolean;
}

export const spansOf = (x: any): ParkSpan[] =>
  Array.isArray(x?.parkSpans)
    ? x.parkSpans.map((s: any) => ({ park: String(s.park || ''), from: Number(s.from) || 0, to: Number(s.to) || 0 })).filter((s: ParkSpan) => s.park)
    : [];

const ratesFrom = (docs: { data: () => any }[]): ParkRate[] =>
  docs
    .map((d) => ({ percent: Number(d.data().percent) || 0, from: d.data().from?.toMillis?.() ?? Date.now() }))
    .sort((a, b) => a.from - b.from);

export async function fetchRates(parkId: string): Promise<ParkRate[]> {
  if (isDemoId(parkId)) return demoParkRates(parkId);
  return ratesFrom((await getDocs(collection(db, 'parks', parkId, 'rates'))).docs);
}

export const watchRates = (parkId: string, onData: (r: ParkRate[]) => void) =>
  isDemoId(parkId)
    ? (onData(demoParkRates(parkId)), () => {})
    : onSnapshot(collection(db, 'parks', parkId, 'rates'), (s) => onData(ratesFrom(s.docs)), () => onData([]));

export const currentPercent = (rates: ParkRate[]) => (rates.length ? rates[rates.length - 1].percent : 0);

/** Where the driver's membership and the park's rates overlap. */
export function periodsFor(spans: ParkSpan[], rates: Record<string, ParkRate[]>): ParkPeriod[] {
  const out: ParkPeriod[] = [];
  spans.forEach((span) => {
    const list = rates[span.park] || [];
    list.forEach((rate, i) => {
      const next = list[i + 1]?.from || 0;
      const from = Math.max(span.from, rate.from);
      const ends = [span.to, next].filter((n) => n > 0);
      const to = ends.length ? Math.min(...ends) : 0;
      if (rate.percent > 0 && (to === 0 || to > from)) out.push({ from, to, income: rate.percent, social: 0, open: span.to === 0 });
    });
  });
  return out;
}

export async function fetchParkPeriods(spans: ParkSpan[]): Promise<ParkPeriod[]> {
  const ids = [...new Set(spans.map((s) => s.park))];
  const lists = await Promise.all(ids.map((id) => fetchRates(id).catch(() => [] as ParkRate[])));
  return periodsFor(spans, Object.fromEntries(ids.map((id, i) => [id, lists[i]])));
}

const parkFrom = (id: string, x: any, email = ''): Park => ({
  id,
  name: x.name || '',
  maxPercent: Number(x.maxPercent) || 0,
  active: x.active !== false,
  email
});

/** All parks with their directors' e-mails (owner). */
export function watchParks(onData: (p: Park[]) => void, onError: (e: Error) => void) {
  let parks: Park[] = [];
  let emails: Record<string, string> = {};
  const push = () => {
    const real = parks.map((p) => ({ ...p, email: emails[p.id] || '' }));
    onData(demoOn() ? [...real, ...demoParks()] : real);
  };
  push();
  const a = onSnapshot(collection(db, 'parks'), (s) => { parks = s.docs.map((d) => parkFrom(d.id, d.data())); push(); }, onError);
  const b = onSnapshot(collection(db, 'park_invites'), (s) => { emails = Object.fromEntries(s.docs.map((d) => [d.data().parkId, d.id])); push(); }, onError);
  return () => { a(); b(); };
}

/** The park this account directs, or null. */
export async function fetchMyPark(email: string | null): Promise<string | null> {
  if (!email) return null;
  try {
    const parkId = (await getDoc(doc(db, 'park_invites', email.toLowerCase()))).data()?.parkId;
    if (!parkId) return null;
    const park = (await getDoc(doc(db, 'parks', parkId))).data();
    return park && park.active !== false ? parkId : null;
  } catch {
    return null;
  }
}

export const watchPark = (parkId: string, onData: (p: Park) => void, onError: (e: Error) => void) =>
  onSnapshot(doc(db, 'parks', parkId), (s) => onData(parkFrom(s.id, s.data() || {})), onError);

const parkDoc = (name: string, maxPercent: number, active: boolean) => ({
  name: name.trim().slice(0, 80),
  maxPercent: Math.max(0, Math.min(PARK_LIMIT, Math.round(maxPercent) || 0)),
  active,
  updatedAt: serverTimestamp()
});

export async function createPark(name: string, email: string, maxPercent: number): Promise<void> {
  const ref = doc(collection(db, 'parks'));
  const batch = writeBatch(db);
  batch.set(ref, parkDoc(name, maxPercent, true));
  batch.set(doc(db, 'park_invites', email.trim().toLowerCase()), { parkId: ref.id });
  await batch.commit();
}

/** Saves the park; a lower limit (or switching it off) also lowers the percent from this moment on. */
export async function savePark(old: Park, next: { name: string; email: string; maxPercent: number; active: boolean }): Promise<void> {
  refuseDemo(old.id);
  const data = parkDoc(next.name, next.maxPercent, next.active);
  const now = currentPercent(await fetchRates(old.id));
  const allowed = next.active ? Math.min(now, data.maxPercent) : 0;
  const batch = writeBatch(db);
  batch.set(doc(db, 'parks', old.id), data);
  if (allowed !== now) batch.set(doc(collection(db, 'parks', old.id, 'rates')), { percent: allowed, from: serverTimestamp() });
  const email = next.email.trim().toLowerCase();
  if (email !== old.email) {
    if (old.email) batch.delete(doc(db, 'park_invites', old.email));
    if (email) batch.set(doc(db, 'park_invites', email), { parkId: old.id });
  }
  await batch.commit();
}

export async function setParkPercent(parkId: string, percent: number): Promise<void> {
  refuseDemo(parkId);
  await setDoc(doc(collection(db, 'parks', parkId, 'rates')), { percent: Math.round(percent), from: serverTimestamp() });
}

export interface ParkBalance {
  paidSom: number;
  /** Shares kept from drivers who have since left the park. */
  carriedSom: number;
}

export function watchParkBalance(parkId: string, onData: (b: ParkBalance) => void) {
  if (isDemoId(parkId)) { onData(demoParkBalance(parkId)); return () => {}; }
  return onSnapshot(
    doc(db, 'park_balances', parkId),
    (s) => onData({ paidSom: Number(s.data()?.paidSom) || 0, carriedSom: Number(s.data()?.carriedSom) || 0 }),
    () => onData({ paidSom: 0, carriedSom: 0 })
  );
}

export async function addParkPayment(parkId: string, amountSom: number): Promise<void> {
  refuseDemo(parkId);
  await setDoc(doc(db, 'park_balances', parkId), { paidSom: increment(Math.round(amountSom)), updatedAt: serverTimestamp() }, { merge: true });
}

/**
 * Moves a driver into a park (or out of it, parkId = ''). `earnedSom` is what the old park has earned on
 * this driver so far: it stays with that park.
 */
export async function setDriverPark(uid: string, parkId: string, earnedSom: number): Promise<void> {
  refuseDemo(uid);
  if (parkId) refuseDemo(parkId);
  const ref = doc(db, 'roles', uid);
  const x = (await getDoc(ref)).data();
  if (!x) return;
  const old = String(x.parkId || '');
  if (old === parkId) return;
  const now = Date.now();
  const spans = spansOf(x).map((s) => (s.to === 0 ? { ...s, to: now } : s));
  if (parkId) spans.push({ park: parkId, from: now, to: 0 });
  const next: Record<string, unknown> = { ...x, parkSpans: spans.slice(-30) };
  if (parkId) next.parkId = parkId;
  else delete next.parkId;
  const batch = writeBatch(db);
  batch.set(ref, next);
  if (old && earnedSom > 0) batch.set(doc(db, 'park_balances', old), { carriedSom: increment(Math.round(earnedSom)), updatedAt: serverTimestamp() }, { merge: true });
  await batch.commit();
}

// ---------- drivers a park is bringing in ----------
export const lastDigits = (phone: string) => phone.replace(/\D/g, '').slice(-9);

export function watchCandidates(parkId: string, onData: (phones: string[]) => void) {
  if (isDemoId(parkId)) { onData(demoCandidates()); return () => {}; }
  return onSnapshot(
    doc(db, 'park_candidates', parkId),
    (s) => onData(Array.isArray(s.data()?.phones) ? s.data()!.phones : []),
    () => onData([])
  );
}

export async function saveCandidates(parkId: string, phones: string[]): Promise<void> {
  refuseDemo(parkId);
  await setDoc(doc(db, 'park_candidates', parkId), { phones: phones.slice(-200), updatedAt: serverTimestamp() });
}

/** Phone (last 9 digits) -> the park that invited it. */
export async function fetchAllCandidates(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  try {
    const s = await getDocs(query(collection(db, 'park_candidates'), limit(100)));
    s.docs.forEach((d) => (d.data().phones || []).forEach((p: string) => { out[lastDigits(p)] = d.id; }));
  } catch {
    /* no hints: the owner can still pick the park by hand */
  }
  return out;
}

/** Owner panel: writes the park_rides/ copies the driver app has not written (old app, closed app). */
export async function syncParkRides(uid: string): Promise<void> {
  if (isDemoId(uid)) return;
  const [rides, copies] = await Promise.all([
    getDocs(query(collection(db, 'rides'), where('driverId', '==', uid), limit(2000))),
    getDocs(query(collection(db, 'park_rides'), where('driverId', '==', uid), limit(2000)))
  ]);
  const have = new Map(copies.docs.map((d) => [d.id, `${d.data().status}|${d.data().priceSom}|${d.data().paymentMethod}`]));
  const todo = rides.docs.filter((d) => {
    const r = d.data();
    return r.createdAt && have.get(d.id) !== `${r.status}|${r.priceSom}|${r.paymentMethod || 'CASH'}`;
  });
  // One by one: a batch would run into the rules' read limit.
  for (const d of todo) {
    const r = d.data();
    await setDoc(doc(db, 'park_rides', d.id), {
      driverId: r.driverId,
      status: r.status,
      priceSom: r.priceSom,
      paymentMethod: r.paymentMethod || 'CASH',
      pickupAddress: r.pickupAddress,
      dropoffAddress: r.dropoffAddress,
      createdAt: r.createdAt
    }).catch(() => {});
  }
}

export const parkDriversQuery = (parkId: string) => query(collection(db, 'roles'), where('parkId', '==', parkId), limit(300));
