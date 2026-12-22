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
const FIRST = ['Азамат', 'Бакыт', 'Нурлан', 'Эрмек', 'Тилек', 'Руслан', 'Айбек', 'Улан', 'Канат', 'Марат',
  'Данияр', 'Эльдар', 'Жаныбек', 'Мирлан', 'Талант', 'Чынгыз', 'Адилет', 'Бекзат', 'Самат', 'Кубат'];
const MODELS = ['Honda Fit', 'Toyota Camry', 'Hyundai Sonata', 'Toyota Prius', 'Lexus RX', 'Kia K5', 'Mercedes E-Class', 'Daewoo Matiz'];
const DRIVERS = 100;
const name = (i: number) => `${FIRST[i % 20]} ${'АБЖКТ'[Math.floor(i / 20) % 5]}. (пример)`;
const car = (i: number) => MODELS[i % MODELS.length];
const plate = (i: number) => `01KG${String(100 + i)}ABC`;

const ride = (i: number, status: string, createdAt: number, extra: Record<string, unknown> = {}) => ({
  id: `demo-r${i}`,
  status,
  city: i % 5 ? 'Бишкек' : 'Ош',
  passengerId: `demo-p${i % 25}`,
  passengerName: 'Айгуль (пример)',
  passengerPhone: '',
  driverId: `demo-d${(i * 7) % 40}` as string | null,
  driverName: name((i * 7) % 40),
  driverCar: car((i * 7) % 40),
  driverPlate: plate((i * 7) % 40),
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
  stopAddress: '',
  seats: 0,
  waitingFeeSom: 0,
  tipSom: 0,
  driverRating: status === 'COMPLETED' ? 5 : 0,
  passengerRating: 0,
  acceptedAt: status === 'COMPLETED' ? createdAt + 42_000 : 0,
  arrivedAt: status === 'COMPLETED' ? createdAt + 305_000 : 0,
  startedAt: status === 'COMPLETED' ? createdAt + 391_000 : 0,
  completedAt: status === 'COMPLETED' ? createdAt + 1_338_000 : 0,
  cancelledAt: status === 'CANCELLED' ? createdAt + 96_000 : 0,
  ...extra
});

export const demoRides = (from: number, end: number) =>
  Array.from({ length: 1500 }, (_, i) => {
    const none = i % 8 === 0;
    const cancelled = !none && i % 13 === 0;
    return ride(i, none || cancelled ? 'CANCELLED' : 'COMPLETED', Date.now() - i * 0.6 * HOUR - 0.1 * HOUR, {
      cancelReason: none ? 'Долго искали машину' : cancelled ? 'Передумал' : '',
      ...(none ? { driverId: null, driverName: '' } : {})
    });
  }).filter((r) => r.createdAt >= from && r.createdAt < end);

const PLACES = [['Площадь Ала-Тоо', 'ТРЦ Asia Mall'], ['ЦУМ «Айчүрөк»', 'мкр. Джал'], ['Ошский рынок', 'пр. Чуй, 155'],
  ['Южные ворота', 'Аэропорт «Манас»'], ['мкр. Асанбай', 'Западный автовокзал'], ['Филармония', 'Орто-Сайский рынок']];

/** Orders at every stage, so the board shows how a busy day looks. */
export const demoActiveRides = () =>
  ['SEARCHING', 'SEARCHING', 'SEARCHING', 'ASSIGNED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'IN_PROGRESS', 'IN_PROGRESS', 'IN_PROGRESS'].map((status, i) =>
    ride(901 + i, status, Date.now() - [8, 3, 1, 6, 9, 11, 14, 20, 26, 33][i] * 60_000, {
      city: 'Бишкек',
      pickupAddress: `${PLACES[i % 6][0]} (пример)`,
      dropoffAddress: PLACES[i % 6][1],
      pickupLat: 42.84 + ((i * 5) % 9) * 0.007,
      pickupLng: 74.55 + ((i * 4) % 11) * 0.009,
      ...(status === 'SEARCHING' ? { driverId: null, driverName: '', driverCar: '', driverPlate: '' } : {})
    }));

/** Thirty of the sample drivers are on the line, spread over Bishkek. */
export const demoCars = () =>
  Array.from({ length: 30 }, (_, i) => ({
    id: `demo-d${i}`,
    lat: 42.835 + ((i * 7) % 11) * 0.0065,
    lng: 74.54 + ((i * 3) % 13) * 0.0085,
    city: 'Бишкек',
    name: name(i),
    car: car(i),
    plate: plate(i),
    busy: i % 4 === 1,
    updatedAt: Date.now() + 365 * 24 * HOUR
  }));

export const demoDrivers = () =>
  Array.from({ length: DRIVERS }, (_, i) => ({
    uid: `demo-d${i}`,
    name: name(i),
    car: car(i),
    plate: plate(i),
    payPhone: '',
    tariffs: i % 6 === 0 ? ['econom', 'comfort'] : ['econom'],
    blocked: i % 33 === 32,
    parkId: parkOfDriver(i),
    parkSpans: parkOfDriver(i) ? [{ park: parkOfDriver(i), from: 0, to: 0 }] : [],
    taxiLicenseUntil: i % 3 === 0 ? '' : i % 17 === 1 ? '01.12.2026' : '15.09.2027',
    insuranceUntil: i % 4 === 0 ? '' : '20.06.2027',
    inspectionUntil: i % 5 === 0 ? '' : '10.03.2027',
    blockedByPark: '',
    leaveAsked: i === 2
  }));

/** The first 42 sample drivers are in one sample park, the next 18 in another. */
const parkOfDriver = (i: number) => (i < 42 ? 'demo-park1' : i < 60 ? 'demo-park2' : '');

/** Ticks tried on the sample parks; gone after the page is reloaded. */
export const demoPerms: Record<string, Record<string, boolean>> = {};
export const demoParks = () => [
  { id: 'demo-park1', name: 'Ала-Тоо такси (пример)', maxPercent: 5, active: true, email: '', perms: { ...demoPerms['demo-park1'] } },
  { id: 'demo-park2', name: 'Ош Парк (пример)', maxPercent: 4, active: true, email: '', perms: { ...demoPerms['demo-park2'] } }
];
export const demoParkRates = (id: string) => [{ from: 0, percent: id === 'demo-park1' ? 3 : 2 }];
export const demoParkBalance = (id: string) => ({ paidSom: id === 'demo-park1' ? 2000 : 0, carriedSom: 0 });
export const demoCandidates = () => ['+996 700 000 001'];

export const demoBalance = (uid: string) => {
  const i = Number(uid.replace('demo-d', '')) || 0;
  const trips = 8 + ((i * 13) % 47);
  const park = i < 42 ? trips * 6 : i < 60 ? trips * 4 : 0;
  // Money put in advance and not yet spent; every fifth example account is empty.
  const left = i % 5 === 0 ? 0 : 100 + (i % 9) * 150;
  return { trips, commissionSom: 0, intercityCommissionSom: 0, cardPayoutSom: 0, bonusSom: 0, paidSom: park + left, taxSom: 0, parkSom: park, parkOpenSom: park, debtSom: left ? -left : 0, cancelled: i % 4 };
};

export const demoApplications = () => [
  {
    uid: 'demo-a1', fullName: 'Эрмек (пример)', phone: '', city: 'Бишкек', car: 'Toyota Prius 2016', plate: '01KG555EEE',
    licenseNumber: '—', passportNumber: '—', experienceYears: 6, payPhone: '', tariffs: ['econom'], status: 'pending',
    rejectReason: '', birthDate: '', workType: '', insuranceUntil: '', taxiLicenseUntil: '', createdAt: Date.now() - 2 * HOUR, reviewedAt: 0, checkParkId: '', parkCheck: null
  }
];

export const demoSos = () => [
  { id: 'demo-s1', userId: 'demo-p1', tripId: '', lat: 42.8463, lng: 74.5876, address: 'ул. Ахунбаева, 98 (пример)', city: 'Бишкек', driverName: 'Бакыт (пример)', carInfo: 'Toyota Camry', resolved: false, createdAt: Date.now() - 4 * 60_000, resolvedAt: 0 }
];

export const demoNews = () => [
  { id: 'demo-n1', audience: 'drivers' as const, city: 'Бишкек', text: 'С понедельника в часы пик цена выше на 10%. (пример)', createdAt: Date.now() - 26 * HOUR }
];

export const demoTickets = () => [
  { id: 'demo-t1', topic: '', source: '', contact: '', userId: 'demo-p1', name: 'Айгуль (пример)', phone: '', text: 'Забыла сумку в машине', rideId: 'demo-r1', status: 'open', createdAt: Date.now() - 3 * HOUR, resolvedAt: 0 },
  { id: 'demo-t2', topic: '', source: '', contact: '', userId: 'demo-d0', name: 'Азамат (пример)', phone: '', text: 'Подскажите, куда перевести долг по комиссии?', rideId: '', status: 'open', createdAt: Date.now() - 5 * HOUR, resolvedAt: 0 }
];
