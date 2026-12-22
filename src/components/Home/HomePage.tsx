import React, { useState } from 'react';

/** The dispatcher's number, e.g. '+996 700 000 000'. While empty, the call and WhatsApp buttons are not shown. */
export const DISPATCHER_PHONE: string = '';

type Lang = 'RU' | 'KG' | 'EN';

const TEXT = {
  RU: {
    title: 'Такси по Кыргызстану', cities: 'Бишкек, Ош и другие города Кыргызстана', services: 'Такси, межгород, еда и доставка', cta: 'Скачать KG Taxi',
    call: 'Вызвать такси по телефону', whatsapp: 'Написать в WhatsApp',
    soon: 'Заказывайте в приложении. Вопросы и жалобы пишите через форму на сайте.',
    passenger: 'Приложение пассажира', driver: 'Приложение водителя', download: 'Скачать',
    prices: 'Цены и тарифы', from: 'от 90 сом', join: 'Водителям: как подключиться',
    partner: 'Кафе и магазинам: подключиться', staff: 'Вход для диспетчера и владельца', who: 'Кто вы?', pas: 'Пассажир', pasSub: 'Скачать приложение', drv: 'Водитель или курьер', drvSub: 'Зарабатывать с KG Driver', park: 'Таксопарк', parkSub: 'Регистрация и вход', shop: 'Кафе и магазин', shopSub: 'Регистрация и вход', support: 'Жалобы и предложения', privacy: 'Конфиденциальность', offer: 'Оферта', rules: 'Правила'
  },
  KG: {
    title: 'Кыргызстан боюнча такси', cities: 'Бишкек, Ош жана Кыргызстандын башка шаарлары', services: 'Такси, шаар аралык, тамак жана жеткирүү', cta: 'KG Taxi жүктөө',
    call: 'Телефон менен такси чакыруу', whatsapp: 'WhatsApp аркылуу жазуу',
    soon: 'Тиркемеден буйрутма бериңиз. Суроо жана даттанууларды сайттагы форма аркылуу жазыңыз.',
    passenger: 'Жүргүнчүнүн тиркемеси', driver: 'Айдоочунун тиркемеси', download: 'Жүктөө',
    prices: 'Баалар жана тарифтер', from: '90 сомдон', join: 'Айдоочуларга: кантип кошулуу керек',
    partner: 'Кафе жана дүкөндөргө: кошулуу', staff: 'Диспетчер жана ээси үчүн кирүү', who: 'Сиз кимсиз?', pas: 'Жүргүнчү', pasSub: 'Тиркемени жүктөө', drv: 'Айдоочу же курьер', drvSub: 'KG Driver менен акча табуу', park: 'Таксопарк', parkSub: 'Катталуу жана кирүү', shop: 'Кафе жана дүкөн', shopSub: 'Буйрутма кабыл алуу', support: 'Даттануу жана сунуштар', privacy: 'Купуялуулук', offer: 'Оферта', rules: 'Эрежелер'
  },
  EN: {
    title: 'Taxi across Kyrgyzstan', cities: 'Bishkek, Osh and other cities of Kyrgyzstan', services: 'Taxi, intercity, food and delivery', cta: 'Download KG Taxi',
    call: 'Call a taxi by phone', whatsapp: 'Message on WhatsApp',
    soon: 'Order in the app. Send questions and complaints through the form on the site.',
    passenger: 'Passenger app', driver: 'Driver app', download: 'Download',
    prices: 'Prices and tariffs', from: 'from 90 som', join: 'Drivers: how to join',
    partner: 'For cafes and shops: join', staff: 'Dispatcher and owner sign-in', who: 'Who are you?', pas: 'Passenger', pasSub: 'Download the app', drv: 'Driver or courier', drvSub: 'Earn with KG Driver', park: 'Taxi park', parkSub: 'Register or sign in', shop: 'Cafe or shop', shopSub: 'Take orders', support: 'Complaints and ideas', privacy: 'Privacy', offer: 'Offer', rules: 'Rules'
  }
};

const storedLang = (): Lang => {
  try {
    const l = localStorage.getItem('kg_lang');
    return l === 'KG' || l === 'EN' ? l : 'RU';
  } catch {
    return 'RU';
  }
};

const who = 'flex items-center gap-3 w-full text-left rounded-2xl bg-teal-50 border border-teal-100 px-4 py-3';

const Who: React.FC<{ icon: string; title: string; sub: string }> = ({ icon, title, sub }) => (
  <>
    <span className="text-2xl" aria-hidden="true">{icon}</span>
    <span className="flex-1">
      <span className="block font-semibold">{title}</span>
      <span className="block text-sm text-neutral-500">{sub}</span>
    </span>
    <span aria-hidden="true">→</span>
  </>
);

const row = 'flex items-center justify-between gap-3 py-4 border-t border-neutral-200 text-left w-full';

export const HomePage: React.FC<{ onDrivers: () => void; onOwner: () => void; onPartner: () => void; onPark: () => void; onSupport?: () => void }> = ({ onDrivers, onOwner, onPartner, onPark, onSupport }) => {
  const [lang, setLang] = useState<Lang>(storedLang);
  const t = TEXT[lang];
  const pick = (l: Lang) => {
    setLang(l);
    try { localStorage.setItem('kg_lang', l); } catch { /* private mode */ }
  };
  const digits = DISPATCHER_PHONE.replace(/\D/g, '');

  return (
    <div className="max-w-md mx-auto min-h-full bg-white px-5 py-5 sm:my-6 sm:min-h-0 sm:rounded-3xl">
      <header className="flex items-center justify-between">
        <span className="text-xl font-black">KG Taxi</span>
        <div className="flex gap-1">
          {(['RU', 'KG', 'EN'] as Lang[]).map((l) => (
            <button key={l} onClick={() => pick(l)} aria-pressed={l === lang}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold ${l === lang ? 'bg-black text-white' : 'text-neutral-500'}`}>
              {l}
            </button>
          ))}
        </div>
      </header>

      <h1 className="text-2xl font-black mt-8">{t.title}</h1>
      <p className="text-neutral-700 mt-1 font-semibold">{t.services}</p>
      <p className="text-neutral-500">{t.cities}</p>

      <div className="mt-5 space-y-2.5">
        {digits ? (
          <>
            <a href={`tel:+${digits}`} className="block rounded-2xl bg-black text-white text-center font-bold py-3.5">
              {t.call}<span className="block text-sm font-semibold text-neutral-300">{DISPATCHER_PHONE}</span>
            </a>
            <a href={`https://wa.me/${digits}`} className="block rounded-2xl border border-neutral-300 text-center font-bold py-3.5">
              {t.whatsapp}
            </a>
          </>
        ) : (
          <>
            <a href="/download.html" className="block rounded-2xl bg-black text-white text-center font-bold py-3.5">{t.cta}</a>
            <p className="rounded-2xl bg-neutral-100 text-sm text-neutral-600 px-4 py-3">
              {t.soon} <button onClick={onSupport} className="underline font-semibold">{t.support}</button>
            </p>
          </>
        )}
      </div>

      <h2 className="text-lg font-black mt-6">{t.who}</h2>
      <nav className="mt-2 space-y-2">
        <a href="/download.html" className={who}><Who icon="🙋" title={t.pas} sub={t.pasSub} /></a>
        <button onClick={onDrivers} className={who}><Who icon="🚕" title={t.drv} sub={t.drvSub} /></button>
        <button onClick={onPark} className={who}><Who icon="🏢" title={t.park} sub={t.parkSub} /></button>
        <button onClick={onPartner} className={who}><Who icon="🍽️" title={t.shop} sub={t.shopSub} /></button>
      </nav>
      <a href="/download.html#prices" className={`${row} mt-4`}><span className="font-semibold">{t.prices}</span><span className="text-neutral-500">{t.from}</span></a>

      <footer className="border-t border-neutral-200 pt-4 text-center space-y-3">
        <button onClick={onOwner} className="text-sm text-neutral-500 underline">{t.staff}</button>
        <div className="flex justify-center gap-4 text-xs text-neutral-400">
          <button onClick={onSupport} className="underline">{t.support}</button><a href="/privacy.html">{t.privacy}</a><a href="/offer.html">{t.offer}</a><a href="/rules.html">{t.rules}</a>
        </div>
      </footer>
    </div>
  );
};
