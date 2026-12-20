/** A park's staff (with limited rights) and its own cars with rent. Access: firestore.rules. */
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';

export type ParkRole = 'director' | 'dispatcher' | 'accountant';

export const ROLE_TITLES: Record<ParkRole, string> = { director: 'Директор', dispatcher: 'Диспетчер', accountant: 'Бухгалтер' };
export const ROLE_NOTES: Record<ParkRole, string> = {
  director: 'Видит и делает всё',
  dispatcher: 'Водители, заказы, карта, проверка документов, машины. Деньги не видит',
  accountant: 'Деньги, отчёты, вывод, аренда. Водителей не регистрирует и не блокирует'
};

export interface StaffMember {
  email: string;
  role: ParkRole;
}

export const watchParkStaff = (parkId: string, onData: (s: StaffMember[]) => void, onError: (e: Error) => void) =>
  onSnapshot(
    query(collection(db, 'park_invites'), where('parkId', '==', parkId)),
    (s) =>
      onData(
        s.docs
          .filter((d) => d.data().role === 'dispatcher' || d.data().role === 'accountant')
          .map((d) => ({ email: d.id, role: d.data().role as ParkRole }))
          .sort((a, b) => a.email.localeCompare(b.email))
      ),
    onError
  );

export const addParkStaff = (parkId: string, email: string, role: ParkRole) =>
  setDoc(doc(db, 'park_invites', email.trim().toLowerCase()), { parkId, role });

export const removeParkStaff = (email: string) => deleteDoc(doc(db, 'park_invites', email));

export interface ParkCar {
  id: string;
  name: string;
  plate: string;
  year: number;
  /** The driver who has the car, or empty. */
  driverUid: string;
  rentPerDay: number;
  /** When the current rent began, and what the driver has paid since. */
  rentFrom: number;
  rentPaidSom: number;
  insuranceUntil: string;
  inspectionUntil: string;
}

export const watchParkCars = (parkId: string, onData: (c: ParkCar[]) => void, onError: (e: Error) => void) =>
  onSnapshot(
    query(collection(db, 'park_cars'), where('parkId', '==', parkId)),
    (s) =>
      onData(
        s.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              name: x.name || '',
              plate: x.plate || '',
              year: Number(x.year) || 0,
              driverUid: x.driverUid || '',
              rentPerDay: Number(x.rentPerDay) || 0,
              rentFrom: Number(x.rentFrom) || 0,
              rentPaidSom: Number(x.rentPaidSom) || 0,
              insuranceUntil: x.insuranceUntil || '',
              inspectionUntil: x.inspectionUntil || ''
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name))
      ),
    onError
  );

const carFields = (c: Omit<ParkCar, 'id'>) => ({
  name: c.name.trim().slice(0, 60),
  plate: c.plate.trim().toUpperCase().slice(0, 15),
  year: Math.round(c.year) || 0,
  driverUid: c.driverUid,
  rentPerDay: Math.max(0, Math.round(c.rentPerDay)),
  rentFrom: c.rentFrom,
  rentPaidSom: Math.max(0, Math.round(c.rentPaidSom)),
  insuranceUntil: c.insuranceUntil.trim().slice(0, 10),
  inspectionUntil: c.inspectionUntil.trim().slice(0, 10)
});

export const saveParkCar = (parkId: string, id: string | null, c: Omit<ParkCar, 'id'>) =>
  id
    ? setDoc(doc(db, 'park_cars', id), { parkId, ...carFields(c), updatedAt: serverTimestamp() })
    : addDoc(collection(db, 'park_cars'), { parkId, ...carFields(c), updatedAt: serverTimestamp() });

export const deleteParkCar = (id: string) => deleteDoc(doc(db, 'park_cars', id));

export const addRentPayment = (id: string, newTotal: number) => updateDoc(doc(db, 'park_cars', id), { rentPaidSom: Math.round(newTotal) });

const DAY = 86_400_000;
/** Rent still to be paid: full days since the rent began times the daily rate, minus what was paid. */
export const rentOwed = (c: ParkCar) => (c.driverUid && c.rentPerDay && c.rentFrom ? Math.max(0, Math.floor((Date.now() - c.rentFrom) / DAY)) * c.rentPerDay - c.rentPaidSom : 0);

/** Every park's cars (owner only), to warn about papers that run out. */
export const watchAllParkCars = (onData: (c: (ParkCar & { parkId: string })[]) => void) =>
  onSnapshot(collection(db, 'park_cars'), (s) =>
    onData(s.docs.map((d) => ({ id: d.id, parkId: d.data().parkId as string, name: d.data().name || '', plate: d.data().plate || '', year: 0, driverUid: d.data().driverUid || '', rentPerDay: 0, rentFrom: 0, rentPaidSom: 0, insuranceUntil: d.data().insuranceUntil || '', inspectionUntil: d.data().inspectionUntil || '' }))),
    () => {}
  );

/** Withdrawal requests from parks that still wait for the owner. */
export const watchPendingParkPayouts = (onData: (n: number) => void) =>
  onSnapshot(query(collection(db, 'park_payouts'), where('status', '==', 'pending')), (s) => onData(s.size), () => {});
