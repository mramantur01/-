import React, { useState } from 'react';

/** The dispatcher's number, e.g. '+996 700 000 000'. While empty, the call and WhatsApp buttons are not shown. */
export const DISPATCHER_PHONE: string = '';

type Lang = 'RU' | 'KG' | 'EN';

const TEXT = {
  RU: {
    title: 'Такси по Кыргызстану', cities: 'Бишкек, Ош, Кант и другие города',
    call: 'Вызвать такси по телефону', whatsapp: 'Написать в WhatsApp',
    soon: 'Телефон диспетчера скоро появится. Пока заказывайте в приложении.',
    passenger: 'Приложение пассажира', driver: 'Приложение водителя', download: 'Скачать',
    prices: 'Цены и тарифы', from: 'от 90 сом', join: 'Водителям: как подключиться',
    partner: 'Кафе и магазинам: подключиться', staff: 'Вход для владельца и диспетчера', privacy: 'Конфиденциальность', offer: 'Оферта', rules: 'Правила'
  },
  KG: {
    title: 'Кыргызстан боюнча такси', cities: 'Бишкек, Ош, Кант жана башка шаарлар',
    call: 'Телефон менен такси чакыруу', whatsapp: 'WhatsApp аркылуу жазуу',
    soon: 'Диспетчердин телефону жакында чыгат. Азырынча тиркемеден буйрутма бериңиз.',
    passenger: 'Жүргүнчүнүн тиркемеси', driver: 'Айдоочунун тиркемеси', download: 'Жүктөө',
    prices: 'Баалар жана тарифтер', from: '90 сомдон', join: 'Айдоочуларга: кантип кошулуу керек',
    partner: 'Кафе жана дүкөндөргө: кошулуу', staff: 'Ээси жана диспетчер үчүн кирүү', privacy: 'Купуялуулук', offer: 'Оферта', rules: 'Эрежелер'
  },
  EN: {
    title: 'Taxi across Kyrgyzstan', cities: 'Bishkek, Osh, Kant and other cities',
    call: 'Call a taxi by phone', whatsapp: 'Message on WhatsApp',
    soon: 'The dispatcher phone number is coming soon. For now, order in the app.',
    passenger: 'Passenger app', driver: 'Driver app', download: 'Download',
    prices: 'Prices and tariffs', from: 'from 90 som', join: 'Drivers: how to join',
    partner: 'For cafes and shops: join', staff: 'Owner and dispatcher sign-in', privacy: 'Privacy', offer: 'Offer', rules: 'Rules'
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

const row = 'flex items-center justify-between gap-3 py-4 border-t border-neutral-200 text-left w-full';

export const HomePage: React.FC<{ onDrivers: () => void; onOwner: () => void; onPartner: () => void }> = ({ onDrivers, onOwner, onPartner }) => {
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
      <p className="text-neutral-500 mt-1">{t.cities}</p>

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
          <p className="rounded-2xl bg-neutral-100 text-sm text-neutral-600 px-4 py-3">{t.soon}</p>
        )}
      </div>

      <nav className="mt-6">
        <a href="/download.html" className={row}><span className="font-semibold">{t.passenger}</span><span className="font-bold text-[#00838f]">{t.download}</span></a>
        <a href="/download.html?app=driver" className={row}><span className="font-semibold">{t.driver}</span><span className="font-bold text-[#00838f]">{t.download}</span></a>
        <a href="/download.html#prices" className={row}><span className="font-semibold">{t.prices}</span><span className="text-neutral-500">{t.from}</span></a>
        <button onClick={onDrivers} className={row}><span className="font-semibold">{t.join}</span><span aria-hidden="true">→</span></button>
        <button onClick={onPartner} className={row}><span className="font-semibold">{t.partner}</span><span aria-hidden="true">→</span></button>
      </nav>

      <footer className="border-t border-neutral-200 pt-4 text-center space-y-3">
        <button onClick={onOwner} className="text-sm text-neutral-500 underline">{t.staff}</button>
        <div className="flex justify-center gap-4 text-xs text-neutral-400">
          <a href="/privacy.html">{t.privacy}</a><a href="/offer.html">{t.offer}</a><a href="/rules.html">{t.rules}</a>
        </div>
      </footer>
    </div>
  );
};
