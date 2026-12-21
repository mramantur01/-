/**
 * A cafe, shop or pharmacy registers itself: login and password, the organization, documents and bank details.
 * The owner checks the application and approves it; only then customers see the venue. Access: firestore.rules.
 */
import { collection, doc, getDoc, getDocs, onSnapshot, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { logAction } from './auditService';
import { auth, db } from '../firebase';
import { BankDetails, bankFields, bankFrom } from './parkJoinService';
import { Shop, ShopKind, saveShop } from './shopService';

export type ShopDocKind = 'certificate' | 'passport' | 'permit' | 'contract';

export const shopDocs = (kind: ShopKind): { kind: ShopDocKind; title: string; required: boolean }[] => [
  { kind: 'certificate', title: 'Свидетельство о регистрации', required: true },
  { kind: 'passport', title: 'Паспорт руководителя', required: true },
  { kind: 'permit', title: kind === 'Аптека' ? 'Лицензия на аптеку' : 'Разрешение или санитарная книжка (если есть)', required: kind === 'Аптека' },
  { kind: 'contract', title: 'Договор с KG Taxi (можно позже)', required: false }
];

export interface ShopApplication {
  uid: string;
  kind: ShopKind;
  form: 'ОсОО' | 'ИП';
  name: string;
  inn: string;
  okpo: string;
  address: string;
  city: string;
  director: string;
  phone: string;
  email: string;
  hours: string;
  about: string;
  bank: BankDetails | null;
  status: 'pending' | 'approved' | 'rejected';
  rejectReason: string;
  createdAt: number;
}

const applicationFrom = (uid: string, x: any): ShopApplication => ({
  uid,
  kind: x.kind === 'Продукты' || x.kind === 'Аптека' ? x.kind : 'Из кафе',
  form: x.form === 'ИП' ? 'ИП' : 'ОсОО',
  name: x.name || '',
  inn: x.inn || '',
  okpo: x.okpo || '',
  address: x.address || '',
  city: x.city || '',
  director: x.director || '',
  phone: x.phone || '',
  email: x.email || '',
  hours: x.hours || '',
  about: x.about || '',
  bank: x.bank ? bankFrom(x.bank) : null,
  status: x.status === 'approved' || x.status === 'rejected' ? x.status : 'pending',
  rejectReason: x.rejectReason || '',
  createdAt: x.createdAt?.toMillis?.() || 0
});

export async function fetchMyShopApplication(uid: string): Promise<ShopApplication | null> {
  const s = await getDoc(doc(db, 'shop_applications', uid));
  return s.exists() ? applicationFrom(uid, s.data()) : null;
}

/** Saves the documents and the application, and makes the venue's page (hidden until approved) when it has none. */
export async function submitShopApplication(
  a: Omit<ShopApplication, 'uid' | 'email' | 'status' | 'rejectReason' | 'createdAt'>,
  docs: Partial<Record<ShopDocKind, string>>,
  hasShop: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!user?.email) throw new Error('Войдите в аккаунт');
  for (const [kind, data] of Object.entries(docs)) {
    await setDoc(doc(db, 'shop_applications', user.uid, 'docs', kind), { data, createdAt: serverTimestamp() });
  }
  await setDoc(doc(db, 'shop_applications', user.uid), {
    kind: a.kind,
    form: a.form,
    name: a.name.trim().slice(0, 80),
    inn: a.inn,
    okpo: a.okpo,
    address: a.address.trim().slice(0, 80),
    city: a.city,
    director: a.director.trim().slice(0, 100),
    phone: a.phone.trim().slice(0, 20),
    email: user.email.toLowerCase(),
    hours: a.hours.trim().slice(0, 30),
    about: a.about.trim().slice(0, 500),
    ...(a.bank ? { bank: bankFields(a.bank) } : {}),
    status: 'pending',
    createdAt: serverTimestamp()
  });
  if (!hasShop) {
    await saveShop(user.uid, { name: a.name.slice(0, 60), kind: a.kind, city: a.city, address: a.address, phone: a.phone, hours: a.hours, active: true, menu: [] }, null);
  }
}

export const addShopContract = (uid: string, data: string) =>
  setDoc(doc(db, 'shop_applications', uid, 'docs', 'contract'), { data, createdAt: serverTimestamp() });

export const watchShopApplications = (onData: (a: ShopApplication[]) => void, onError: (e: Error) => void) =>
  onSnapshot(
    collection(db, 'shop_applications'),
    (s) => onData(s.docs.map((d) => applicationFrom(d.id, d.data())).sort((a, b) => b.createdAt - a.createdAt)),
    onError
  );

export async function fetchShopDocs(uid: string): Promise<Partial<Record<ShopDocKind, string>>> {
  const s = await getDocs(collection(db, 'shop_applications', uid, 'docs'));
  return Object.fromEntries(s.docs.map((d) => [d.id, d.data().data as string]));
}

export async function approveShopApplication(uid: string): Promise<void> {
  logAction(`Одобрено кафе или магазин ${uid.slice(0, 6)}`);
  const batch = writeBatch(db);
  batch.update(doc(db, 'shops', uid), { approved: true });
  batch.update(doc(db, 'shop_applications', uid), { status: 'approved', reviewedAt: serverTimestamp() });
  await batch.commit();
}

export const rejectShopApplication = (uid: string, reason: string) => {
  logAction(`Отклонена заявка кафе или магазина: ${reason.slice(0, 60)}`);
  return writeBatch(db)
    .update(doc(db, 'shop_applications', uid), { status: 'rejected', rejectReason: reason.trim().slice(0, 200), reviewedAt: serverTimestamp() })
    .commit();
};

export type { Shop };
