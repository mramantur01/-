/**
 * Cafes and shops: the venue's own page and menu (shops/{uid}) and its orders (shop_orders/{rideId}).
 * firestore.rules lets a venue change only its own data; showing it to customers needs the owner's approval.
 */
import { collection, deleteDoc, doc, getDoc, limit, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';

export type ShopKind = 'Из кафе' | 'Продукты' | 'Аптека';
/** qty: how many the venue has; 0 means run out. Empty in the form until the venue types it. */
export interface MenuItem { name: string; price: number; qty?: number; /** How many there were when "закончилось" was pressed; brings them back. */ was?: number }
export interface ShopForm {
  name: string;
  kind: ShopKind;
  city: string;
  address: string;
  phone: string;
  hours: string;
  active: boolean;
  menu: MenuItem[];
  /** Where the courier drives to; marked by the venue while standing there. */
  lat?: number;
  lng?: number;
  /** The venue's own offers to customers; 0 means off. */
  comebackPercent?: number;
  loyaltyEvery?: number;
  loyaltyPercent?: number;
}
export interface Shop extends ShopForm { id: string; approved: boolean }
export type OrderStatus = 'new' | 'accepted' | 'cooking' | 'ready' | 'onway' | 'delivered' | 'rejected' | 'cancelled';
export interface ShopOrder {
  id: string;
  number: string;
  customer: string;
  /** Never shown: only tells one customer from another. */
  customerId: string;
  items: string;
  totalSom: number;
  readyMin: number;
  reason: string;
  status: OrderStatus;
  createdAt: number;
  /** When the kitchen started; 0 until then. */
  cookingAt: number;
}

const toShop = (id: string, d: any): Shop => ({
  id,
  name: d.name || '',
  kind: d.kind || 'Из кафе',
  city: d.city || '',
  address: d.address || '',
  phone: d.phone || '',
  hours: d.hours || '',
  active: d.active !== false,
  approved: d.approved === true,
  comebackPercent: Number(d.comebackPercent) || 0,
  loyaltyEvery: Number(d.loyaltyEvery) || 0,
  loyaltyPercent: Number(d.loyaltyPercent) || 0,
  ...(typeof d.lat === 'number' && typeof d.lng === 'number' ? { lat: d.lat, lng: d.lng } : {}),
  menu: Array.isArray(d.menu) ? d.menu.filter((m: any) => m?.name).map((m: any) => ({ name: String(m.name), price: Number(m.price) || 0, qty: typeof m.qty === 'number' ? m.qty : 0, ...(typeof m.was === 'number' && m.was > 0 ? { was: m.was } : {}) })) : []
});

/** null: not registered yet. */
export const watchMyShop = (uid: string, onValue: (shop: Shop | null) => void, onError: (e: Error) => void) =>
  onSnapshot(doc(db, 'shops', uid), (s) => onValue(s.exists() ? toShop(s.id, s.data()) : null), onError);

/** Registers the venue or saves its changes; "approved" stays what the owner set. */
export const saveShop = (uid: string, form: ShopForm, existing: Shop | null) => {
  const data = {
    name: form.name.trim(),
    kind: form.kind,
    city: form.city,
    address: form.address.trim(),
    phone: form.phone.trim(),
    hours: form.hours.trim(),
    active: form.active,
    comebackPercent: Math.min(50, Math.max(0, Math.round(form.comebackPercent || 0))),
    loyaltyEvery: Math.min(50, Math.max(0, Math.round(form.loyaltyEvery || 0))),
    loyaltyPercent: Math.min(50, Math.max(0, Math.round(form.loyaltyPercent || 0))),
    ...(form.lat !== undefined && form.lng !== undefined ? { lat: form.lat, lng: form.lng } : {}),
    menu: form.menu.filter((m) => m.name.trim()).map((m) => ({ name: m.name.replace(/[,×]+/g, ' ').trim().slice(0, 40) /* the order's list is split by commas */, price: Math.max(0, Math.round(m.price) || 0), qty: Math.max(0, Math.round(m.qty || 0)), ...(m.was && m.was > 0 ? { was: Math.round(m.was) } : {}) }))
  };
  return existing
    ? updateDoc(doc(db, 'shops', uid), data)
    : setDoc(doc(db, 'shops', uid), { ...data, approved: false, createdAt: serverTimestamp() });
};

export const watchShopOrders = (uid: string, onValue: (orders: ShopOrder[]) => void, onError: (e: Error) => void) =>
  onSnapshot(
    query(collection(db, 'shop_orders'), where('shopId', '==', uid), limit(3000)),
    (snap) =>
      onValue(
        snap.docs
          .map((d) => {
            const x: any = d.data({ serverTimestamps: 'estimate' });
            return { id: d.id, number: x.number || '', customer: x.passengerName || '', customerId: x.passengerId || '', items: x.items || '', totalSom: x.totalSom || 0, readyMin: x.readyMin || 0, reason: x.reason || '', status: x.status || 'new', createdAt: x.createdAt?.toMillis?.() || 0, cookingAt: x.cookingAt?.toMillis?.() || 0 };
          })
          .sort((a, b) => b.createdAt - a.createdAt)
      ),
    onError
  );

/** Average mark from customers and how many gave one. */
export const watchMyRating = (uid: string, onValue: (average: number, count: number) => void) =>
  onSnapshot(
    query(collection(db, 'shop_ratings'), where('shopId', '==', uid), limit(500)),
    (snap) => onValue(snap.docs.reduce((sum, d) => sum + Number(d.data().stars || 0), 0) / (snap.size || 1), snap.size),
    () => onValue(0, 0)
  );

/** keepStart: only the promised time changes ("+5 минут"), the cooking clock goes on. */
export const setOrderStatus = (id: string, status: OrderStatus, extra: { readyMin?: number; reason?: string; keepStart?: boolean } = {}) => {
  const { keepStart, ...fields } = extra;
  return updateDoc(doc(db, 'shop_orders', id), { status, ...fields, ...(status === 'cooking' && !keepStart ? { cookingAt: serverTimestamp() } : {}) });
};

/** Takes an accepted order's "Лагман ×2, Чай ×1" off the stock. */
export const takeFromStock = (uid: string, menu: MenuItem[], items: string) => {
  const taken = new Map<string, number>();
  items.split(', ').forEach((part) => {
    const found = /^(.*) ×(\d+)$/.exec(part);
    if (found) taken.set(found[1], Number(found[2]));
  });
  return updateDoc(doc(db, 'shops', uid), { menu: menu.map((m) => ({ ...m, qty: Math.max(0, (m.qty || 0) - (taken.get(m.name) || 0)) })) });
};

/** For the owner: the food sum of every delivered order, by venue. */
export const watchDelivered = (onValue: (byShop: Record<string, number>) => void, onError: (e: Error) => void) =>
  onSnapshot(
    query(collection(db, 'shop_orders'), where('status', '==', 'delivered'), limit(5000)),
    (snap) => {
      const sums: Record<string, number> = {};
      snap.docs.forEach((d) => { const x = d.data(); sums[x.shopId] = (sums[x.shopId] || 0) + Number(x.totalSom || 0); });
      onValue(sums);
    },
    onError
  );

export const watchAllShops = (onValue: (shops: Shop[]) => void, onError: (e: Error) => void) =>
  onSnapshot(query(collection(db, 'shops'), limit(300)), (snap) => onValue(snap.docs.map((d) => toShop(d.id, d.data()))), onError);

export const setShopApproved = (id: string, approved: boolean) => updateDoc(doc(db, 'shops', id), { approved });

export interface ShopReview { id: string; stars: number; comment: string; name: string; reply: string; createdAt: number }

/** Marks with the short reviews customers wrote; newest first. */
export const watchShopReviews = (uid: string, onValue: (r: ShopReview[]) => void, onError: (e: Error) => void) =>
  onSnapshot(
    query(collection(db, 'shop_ratings'), where('shopId', '==', uid), limit(500)),
    (snap) =>
      onValue(
        snap.docs
          .map((d) => {
            const x: any = d.data({ serverTimestamps: 'estimate' });
            return { id: d.id, stars: Number(x.stars) || 0, comment: x.comment || '', name: x.name || '', reply: x.reply || '', createdAt: x.createdAt?.toMillis?.() || 0 };
          })
          .sort((a, b) => b.createdAt - a.createdAt)
      ),
    onError
  );

export const replyToReview = (id: string, reply: string) =>
  updateDoc(doc(db, 'shop_ratings', id), { reply: reply.trim().slice(0, 300), repliedAt: serverTimestamp() });

/** Staff (not the owner) may change only the menu. */
export const saveMenuOnly = (shopId: string, menu: MenuItem[]) =>
  updateDoc(doc(db, 'shops', shopId), {
    menu: menu.filter((m) => m.name.trim()).map((m) => ({ name: m.name.replace(/[,×]+/g, ' ').trim().slice(0, 40), price: Math.max(0, Math.round(m.price) || 0), qty: Math.max(0, Math.round(m.qty || 0)), ...(m.was && m.was > 0 ? { was: Math.round(m.was) } : {}) }))
  });

export type ShopRole = 'cook' | 'cashier';
export const SHOP_ROLES: Record<ShopRole, { title: string; note: string }> = {
  cook: { title: 'Повар', note: 'заказы и меню (стоп-лист). Деньги и клиентов не видит' },
  cashier: { title: 'Кассир', note: 'заказы, клиенты, отчёты, отзывы. Меню и акции не меняет' }
};
export interface ShopStaff { email: string; role: ShopRole }

export const watchShopStaff = (shopId: string, onData: (s: ShopStaff[]) => void, onError: (e: Error) => void) =>
  onSnapshot(query(collection(db, 'shop_invites'), where('shopId', '==', shopId)),
    (s) => onData(s.docs.map((d) => ({ email: d.id, role: d.data().role as ShopRole })).sort((a, b) => a.email.localeCompare(b.email))), onError);

export const addShopStaff = (shopId: string, email: string, role: ShopRole) => setDoc(doc(db, 'shop_invites', email.trim().toLowerCase()), { shopId, role });
export const removeShopStaff = (email: string) => deleteDoc(doc(db, 'shop_invites', email));

/** The venue this e-mail works for, with its role; null when it is nobody's staff. */
export async function fetchMyShopRole(email: string | null): Promise<{ shopId: string; role: ShopRole } | null> {
  if (!email) return null;
  try {
    const d = await getDoc(doc(db, 'shop_invites', email.toLowerCase()));
    return d.exists() ? { shopId: d.data().shopId, role: d.data().role } : null;
  } catch { return null; }
}
