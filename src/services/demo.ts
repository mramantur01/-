/**
 * Sample data for the owner panel while the service is being set up.
 * Nothing here is written to the database. To remove it for good: delete this file
 * and the places in ownerService.ts / OwnerWebPanel.tsx that import it.
 */
const KEY = 'kg_owner_examples';

export const demoOn = (): boolean => {
  try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
};

export const setDemo = (on: boolean) => {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ }
  window.location.reload();
};

export const isDemoId = (id: string) => id.startsWith('demo-');

/** Actions on a sample row must not reach the database. */
export const refuseDemo = (id: string) => {
  if (isDemoId(id)) throw new Error('Это пример — настоящие данные не меняются.');
};

const HOUR = 3_600_000;
const NAMES = ['Азамат (пример)', 'Бакыт (пример)', 'Нурлан (пример)'];
const CARS = [['Honda Fit', '08KG456ABC'], ['Toyota Camry', '01KG123ABC'], ['Hyundai Sonata', '01KG777AAA']];

const ride = (i: number, status: string, createdAt: number, extra: Record<string, unknown> = {}) => ({
  id: `demo-r${i}`,
  status,
  city: i % 5 ? 'Бишкек' : 'Ош',
  passengerId: `demo-p${i % 25}`,
  passengerName: 'Айгуль (пример)',
  passengerPhone: '',
  driverId: `demo-d${i % 3}` as string | null,
  driverName: NAMES[i % 3],
  driverCar: CARS[i % 3][0],
  driverPlate: CARS[i % 3][1],
  pickupAddress: 'Площадь Ала-Тоо (пример)',
  dropoffAddress: 'ТРЦ Asia Mall',
  pickupLat: 42.855 + (i % 11) * 0.004,
  pickupLng: 74.57 + (i % 7) * 0.009,
  priceSom: 150 + (i % 6) * 30,
  tariffName: 'Эконом',
  paymentMethod: 'Наличные / QR',
  comment: '',
  cancelReason: '',
  createdAt,
  ...extra
});

export const demoRides = (from: number, end: number) =>
  Array.from({ length: 220 }, (_, i) => {
    const none = i % 8 === 0;
    const cancelled = !none && i % 13 === 0;
    return ride(i, none || cancelled ? 'CANCELLED' : 'COMPLETED', Date.now() - i * 9.7 * HOUR - HOUR, {
      cancelReason: none ? 'Долго искали машину' : cancelled ? 'Передумал' : '',
      ...(none ? { driverId: null, driverName: '' } : {})
    });
  }).filter((r) => r.createdAt >= from && r.createdAt < end);

export const demoActiveRides = () => [
  ride(901, 'SEARCHING', Date.now() - 7 * 60_000, { driverId: null, driverName: '' }),
  ride(902, 'IN_PROGRESS', Date.now() - 20 * 60_000)
];

export const demoCars = () =>
  [0, 1, 2].map((i) => ({
    id: `demo-d${i}`,
    lat: 42.87 + i * 0.006,
    lng: 74.59 + i * 0.012,
    city: 'Бишкек',
    name: NAMES[i],
    car: CARS[i][0],
    plate: CARS[i][1],
    busy: i === 1,
    updatedAt: Date.now()
  }));

export const demoDrivers = () =>
  [0, 1, 2].map((i) => ({
    uid: `demo-d${i}`,
    name: NAMES[i],
    car: CARS[i][0],
    plate: CARS[i][1],
    payPhone: '',
    tariffs: ['econom'],
    blocked: false
  }));

export const demoBalance = (uid: string) => {
  const i = Number(uid.slice(-1)) || 0;
  const commission = [340, 0, 780][i];
  return { trips: [38, 31, 22][i], commissionSom: commission, intercityCommissionSom: 0, cardPayoutSom: 0, bonusSom: 0, paidSom: 0, taxSom: 0, debtSom: commission, cancelled: i };
};

export const demoApplications = () => [
  {
    uid: 'demo-a1', fullName: 'Эрмек (пример)', phone: '', city: 'Бишкек', car: 'Toyota Prius 2016', plate: '01KG555EEE',
    licenseNumber: '—', passportNumber: '—', experienceYears: 6, payPhone: '', tariffs: ['econom'], status: 'pending',
    rejectReason: '', birthDate: '', workType: '', insuranceUntil: '', createdAt: Date.now() - 2 * HOUR
  }
];

export const demoTickets = () => [
  { id: 'demo-t1', userId: 'demo-p1', name: 'Айгуль (пример)', phone: '', text: 'Забыла сумку в машине', rideId: 'demo-r1', status: 'open', createdAt: Date.now() - 3 * HOUR }
];
