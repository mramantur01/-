/**
 * A taxi park asks to join: the director fills a form on the site, the owner checks and approves it.
 * Approving creates the park and lets the director's Google e-mail into the park cabinet.
 * Bank details are where the owner sends the park's share. Access: firestore.rules.
 */
import { collection, doc, getDoc, getDocs, increment, onSnapshot, query, serverTimestamp, setDoc, where, writeBatch } from 'firebase/firestore';
import { logAction } from './auditService';
import { auth, db } from '../firebase';

export interface BankDetails {
  kind: 'account' | 'phone';
  holder: string;
  inn: string;
  bank: string;
  account: string;
  bik: string;
  phone: string;
}

export const NO_BANK: BankDetails = { kind: 'account', holder: '', inn: '', bank: '', account: '', bik: '', phone: '' };

/** What is wrong with the bank details, or '' when they can be saved. */
export function bankProblem(b: BankDetails): string {
  if (b.holder.trim().length < 3) return 'Напишите получателя';
  if (b.kind === 'phone') return b.phone.replace(/\D/g, '').length === 12 ? '' : 'Номер телефона: +996 и 9 цифр';
  if (b.inn.length !== 14) return 'ИНН получателя: 14 цифр';
  if (b.bank.trim().length < 2) return 'Напишите банк';
  if (b.account.length < 16) return 'Расчётный счёт: не меньше 16 цифр';
  if (b.bik.length < 6) return 'Напишите БИК банка';
  return '';
}

export const bankFields = (b: BankDetails): BankDetails => ({
  kind: b.kind,
  holder: b.holder.trim().slice(0, 120),
  inn: b.inn.slice(0, 14),
  bank: b.bank.trim().slice(0, 80),
  account: b.account.slice(0, 20),
  bik: b.bik.slice(0, 12),
  phone: b.phone.trim().slice(0, 16)
});

export const bankFrom = (x: any): BankDetails => ({
  kind: x?.kind === 'phone' ? 'phone' : 'account',
  holder: x?.holder || '',
  inn: x?.inn || '',
  bank: x?.bank || '',
  account: x?.account || '',
  bik: x?.bik || '',
  phone: x?.phone || ''
});

export type ParkDocKind = 'certificate' | 'passport' | 'license' | 'contract';

export const PARK_DOCS: { kind: ParkDocKind; title: string; required: boolean }[] = [
  { kind: 'certificate', title: 'Свидетельство о регистрации', required: true },
  { kind: 'passport', title: 'Паспорт руководителя', required: true },
  { kind: 'license', title: 'Лицензия такси (если есть)', required: false },
  { kind: 'contract', title: 'Договор с KG Taxi (можно позже)', required: false }
];

export interface ParkApplication {
  uid: string;
  form: 'ОсОО' | 'ИП';
  name: string;
  inn: string;
  okpo: string;
  address: string;
  cities: string[];
  director: string;
  phone: string;
  email: string;
  cars: number;
  about: string;
  bank: BankDetails | null;
  status: 'pending' | 'approved' | 'rejected';
  rejectReason: string;
  createdAt: number;
}

const applicationFrom = (uid: string, x: any): ParkApplication => ({
  uid,
  form: x.form === 'ИП' ? 'ИП' : 'ОсОО',
  name: x.name || '',
  inn: x.inn || '',
  okpo: x.okpo || '',
  address: x.address || '',
  cities: Array.isArray(x.cities) ? x.cities : [],
  director: x.director || '',
  phone: x.phone || '',
  email: x.email || '',
  cars: Number(x.cars) || 0,
  about: x.about || '',
  bank: x.bank ? bankFrom(x.bank) : null,
  status: x.status === 'approved' || x.status === 'rejected' ? x.status : 'pending',
  rejectReason: x.rejectReason || '',
  createdAt: x.createdAt?.toMillis?.() || 0
});

export async function fetchMyParkApplication(uid: string): Promise<ParkApplication | null> {
  const s = await getDoc(doc(db, 'park_applications', uid));
  return s.exists() ? applicationFrom(uid, s.data()) : null;
}

/** A photo as a small JPEG text: the database keeps at most 900 thousand characters in one document. */
export async function shrinkPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  for (const [side, quality] of [[1600, 0.75], [1280, 0.7], [1000, 0.65], [800, 0.6]] as const) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', quality);
    if (data.length < 850_000) return data;
  }
  throw new Error('Фото слишком большое');
}

export async function submitParkApplication(
  a: Omit<ParkApplication, 'uid' | 'email' | 'status' | 'rejectReason' | 'createdAt'>,
  docs: Partial<Record<ParkDocKind, string>>
): Promise<void> {
  const user = auth.currentUser;
  if (!user?.email) throw new Error('Войдите через Google');
  for (const [kind, data] of Object.entries(docs)) {
    await setDoc(doc(db, 'park_applications', user.uid, 'docs', kind), { data, createdAt: serverTimestamp() });
  }
  await setDoc(doc(db, 'park_applications', user.uid), {
    form: a.form,
    name: a.name.trim().slice(0, 80),
    inn: a.inn,
    okpo: a.okpo,
    address: a.address.trim().slice(0, 160),
    cities: a.cities.slice(0, 80),
    director: a.director.trim().slice(0, 100),
    phone: a.phone.trim().slice(0, 20),
    email: user.email.toLowerCase(),
    cars: Math.min(10000, Math.max(0, Math.round(a.cars))),
    about: a.about.trim().slice(0, 500),
    ...(a.bank ? { bank: bankFields(a.bank) } : {}),
    status: 'pending',
    createdAt: serverTimestamp()
  });
}

export const watchParkApplications = (onData: (a: ParkApplication[]) => void, onError: (e: Error) => void) =>
  onSnapshot(
    collection(db, 'park_applications'),
    (s) => onData(s.docs.map((d) => applicationFrom(d.id, d.data())).sort((a, b) => b.createdAt - a.createdAt)),
    onError
  );

export async function fetchParkDocs(uid: string): Promise<Partial<Record<ParkDocKind, string>>> {
  const s = await getDocs(collection(db, 'park_applications', uid, 'docs'));
  return Object.fromEntries(s.docs.map((d) => [d.id, d.data().data as string]));
}

/** The signed contract may come after the application was approved. */
export const addParkContract = (uid: string, data: string) =>
  setDoc(doc(db, 'park_applications', uid, 'docs', 'contract'), { data, createdAt: serverTimestamp() });

export async function approvePark(a: ParkApplication, maxPercent: number): Promise<void> {
  logAction(`Одобрен таксопарк ${a.name}, лимит ${maxPercent}%`);
  const invite = await getDoc(doc(db, 'park_invites', a.email));
  if (invite.exists() && invite.data().parkId !== a.uid) throw new Error(`Адрес ${a.email} уже привязан к другому таксопарку`);
  const batch = writeBatch(db);
  batch.set(doc(db, 'parks', a.uid), {
    name: `${a.form} ${a.name}`.slice(0, 80),
    maxPercent: Math.min(20, Math.max(0, Math.round(maxPercent))),
    active: true,
    updatedAt: serverTimestamp()
  }, { merge: true });
  batch.set(doc(db, 'park_invites', a.email), { parkId: a.uid });
  if (a.bank) batch.set(doc(db, 'park_bank', a.uid), { ...bankFields(a.bank), confirmed: false, updatedAt: serverTimestamp() });
  batch.update(doc(db, 'park_applications', a.uid), { status: 'approved', reviewedAt: serverTimestamp() });
  await batch.commit();
}

export async function rejectPark(uid: string, reason: string): Promise<void> {
  logAction(`Отклонена заявка таксопарка: ${reason.slice(0, 60)}`);
  const batch = writeBatch(db);
  batch.update(doc(db, 'park_applications', uid), { status: 'rejected', rejectReason: reason.trim().slice(0, 200), reviewedAt: serverTimestamp() });
  await batch.commit();
}

export type ParkBank = BankDetails & { confirmed: boolean };

export const watchParkBank = (parkId: string, onData: (b: ParkBank | null) => void, onError: (e: Error) => void) =>
  onSnapshot(
    doc(db, 'park_bank', parkId),
    (s) => onData(s.exists() ? { ...bankFrom(s.data()), confirmed: s.data().confirmed === true } : null),
    onError
  );

/** New details always wait for the owner's confirmation. */
export const saveParkBank = (parkId: string, b: BankDetails) =>
  setDoc(doc(db, 'park_bank', parkId), { ...bankFields(b), confirmed: false, updatedAt: serverTimestamp() });

export const confirmParkBank = (parkId: string, b: BankDetails) =>
  setDoc(doc(db, 'park_bank', parkId), { ...bankFields(b), confirmed: true, updatedAt: serverTimestamp() });

/** A park asks the owner to send part of its share to the confirmed details; the owner marks it paid. */
export interface ParkPayout {
  id: string;
  parkId: string;
  amountSom: number;
  to: BankDetails;
  status: 'pending' | 'paid' | 'rejected';
  note: string;
  createdAt: number;
}

export const watchParkPayouts = (parkId: string, onData: (p: ParkPayout[]) => void, onError: (e: Error) => void) =>
  onSnapshot(
    query(collection(db, 'park_payouts'), where('parkId', '==', parkId)),
    (s) =>
      onData(
        s.docs
          .map((d) => {
            const x = d.data({ serverTimestamps: 'estimate' });
            return {
              id: d.id,
              parkId,
              amountSom: Number(x.amountSom) || 0,
              to: bankFrom(x.to),
              status: x.status === 'paid' || x.status === 'rejected' ? x.status as 'paid' | 'rejected' : 'pending' as const,
              note: x.note || '',
              createdAt: x.createdAt?.toMillis?.() || Date.now()
            };
          })
          .sort((a, b) => b.createdAt - a.createdAt)
      ),
    onError
  );

export const requestParkWithdrawal = (parkId: string, amountSom: number, to: BankDetails) =>
  setDoc(doc(collection(db, 'park_payouts')), { parkId, amountSom: Math.round(amountSom), to: bankFields(to), status: 'pending', createdAt: serverTimestamp() });

/** Paid: the amount is also added to what the park has received, so the balance goes down. */
export async function settleParkPayout(p: ParkPayout, paid: boolean, note: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'park_payouts', p.id), { status: paid ? 'paid' : 'rejected', note: note.trim().slice(0, 200), paidAt: serverTimestamp() });
  if (paid) batch.set(doc(db, 'park_balances', p.parkId), { paidSom: increment(p.amountSom), updatedAt: serverTimestamp() }, { merge: true });
  await batch.commit();
}
