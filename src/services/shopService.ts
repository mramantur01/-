/**
 * Cafes and shops: the venue's own page and menu (shops/{uid}) and its orders (shop_orders/{rideId}).
 * firestore.rules lets a venue change only its own data; showing it to customers needs the owner's approval.
 */
import { collection, doc, limit, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';

export type ShopKind = 'Из кафе' | 'Продукты' | 'Аптека';
/** qty: how many the venue has; 0 means run out. Empty in the form until the venue types it. */
export interface MenuItem { name: string; price: number; qty?: number }
export interface ShopForm {
  name: string;
  kind: ShopKind;
  city: string;
  address: string;
  phone: string;
  hours: string;
  active: boolean;
  menu: MenuItem[];
}
export interface Shop extends ShopForm { id: string; approved: boolean }
export type OrderStatus = 'new' | 'accepted' | 'cooking' | 'ready' | 'onway' | 'delivered' | 'rejected' | 'cancelled';
export interface ShopOrder {
  id: string;
  number: string;
  customer: string;
  items: string;
  totalSom: number;
  readyMin: number;
  reason: string;
  status: OrderStatus;
  createdAt: number;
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
  menu: Array.isArray(d.menu) ? d.menu.filter((m: any) => m?.name).map((m: any) => ({ name: String(m.name), price: Number(m.price) || 0, qty: typeof m.qty === 'number' ? m.qty : 0 })) : []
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
    menu: form.menu.filter((m) => m.name.trim()).map((m) => ({ name: m.name.trim().slice(0, 40), price: Math.max(0, Math.round(m.price) || 0), qty: Math.max(0, Math.round(m.qty || 0)) }))
  };
  return existing
    ? updateDoc(doc(db, 'shops', uid), data)
    : setDoc(doc(db, 'shops', uid), { ...data, approved: false, createdAt: serverTimestamp() });
};

export const watchShopOrders = (uid: string, onValue: (orders: ShopOrder[]) => void, onError: (e: Error) => void) =>
  onSnapshot(
    query(collection(db, 'shop_orders'), where('shopId', '==', uid), limit(200)),
    (snap) =>
      onValue(
        snap.docs
          .map((d) => {
            const x: any = d.data({ serverTimestamps: 'estimate' });
            return { id: d.id, number: x.number || '', customer: x.passengerName || '', items: x.items || '', totalSom: x.totalSom || 0, readyMin: x.readyMin || 0, reason: x.reason || '', status: x.status || 'new', createdAt: x.createdAt?.toMillis?.() || 0 };
          })
          .sort((a, b) => b.createdAt - a.createdAt)
      ),
    onError
  );

export const setOrderStatus = (id: string, status: OrderStatus, extra: { readyMin?: number; reason?: string } = {}) =>
  updateDoc(doc(db, 'shop_orders', id), { status, ...extra });

/** Takes an accepted order's "Лагман ×2, Чай ×1" off the stock. */
export const takeFromStock = (uid: string, menu: MenuItem[], items: string) => {
  const taken = new Map<string, number>();
  items.split(', ').forEach((part) => {
    const found = /^(.*) ×(\d+)$/.exec(part);
    if (found) taken.set(found[1], Number(found[2]));
  });
  return updateDoc(doc(db, 'shops', uid), { menu: menu.map((m) => ({ ...m, qty: Math.max(0, (m.qty || 0) - (taken.get(m.name) || 0)) })) });
};

export const watchAllShops = (onValue: (shops: Shop[]) => void, onError: (e: Error) => void) =>
  onSnapshot(query(collection(db, 'shops'), limit(300)), (snap) => onValue(snap.docs.map((d) => toShop(d.id, d.data()))), onError);

export const setShopApproved = (id: string, approved: boolean) => updateDoc(doc(db, 'shops', id), { approved });
