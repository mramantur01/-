import React from 'react';

export const APK_URL = "/download.html?app=driver";

const steps: [string, string][] = [
  ['Скачайте KG Driver', 'Приложение для водителей и курьеров, Android 7 и новее. Кнопка ниже.'],
  ['Выберите, кто вы', '«Водитель» или «Курьер», затем войдите в приложение.'],
  ['Откроется карта', 'Смотреть можно сразу. Заказы откроются после полной регистрации: нажмите GO и заполните анкету.'],
  ['Анкета', 'Всё снимается камерой телефона. Что нужно, смотрите ниже.'],
  ['Проверка', 'Администрация проверит документы. После одобрения нажмите GO, и вы на линии.']
];

const driverNeeds = [
  'Имя, телефон +996, почта и ваше фото (его увидят пассажиры)',
  'Паспорт и водительские права с двух сторон, селфи с паспортом',
  'Машина: марка, модель, год, цвет, число мест и госномер',
  'Техпаспорт и 7 фото машины: спереди, сзади, по бокам, салон и багажник'
];
const driverRules = [
  'Возраст от 21 года',
  'Стаж вождения от 3 лет',
  'Фотоконтроль машины раз в 30 дней',
  'По желанию, чтобы заказы приходили раньше: ОСАГО, справка о несудимости, лицензия такси'
];
const courierNeeds = [
  'Возраст от 18 лет',
  'Имя, телефон +996, почта',
  'Паспорт с двух сторон и селфи с паспортом',
  'Способ доставки: пешком, велосипед, электромопед, мотоцикл или авто'
];
const courierReach: [string, string][] = [
  ['Пешком', 'до кафе до 1,5 км, до клиента до 3 км'],
  ['Велосипед', 'до 4 км и до 8 км'],
  ['Электромопед', 'до 7 км и до 15 км'],
  ['Мотоцикл', 'до 10 км и до 25 км'],
  ['Авто', 'до 20 км и до 60 км']
];

const List: React.FC<{ items: string[] }> = ({ items }) => (
  <ul className="text-sm space-y-1">{items.map((r) => <li key={r}>✓ {r}</li>)}</ul>
);

/** "Водителям и курьерам": how to start working with KG Taxi in the KG Driver app. */
export const DriversLanding: React.FC<{ onExit: () => void }> = ({ onExit }) => (
  <div className="max-w-3xl mx-auto space-y-5">
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <h1 className="text-3xl font-black">Работа водителем и курьером</h1>
      <button className="px-3 py-2 rounded-xl text-sm font-semibold border border-neutral-300 hover:bg-white" onClick={onExit}>
        ← На главную
      </button>
    </div>
    <div className="bg-black text-white rounded-3xl p-6">
      <div className="text-lg font-bold">Зарабатывайте с KG Taxi</div>
      <p className="text-sm text-neutral-300 mt-1">
        Водителям: такси, межгород и доставка. Курьерам: доставка еды и продуктов рядом с вами. Заказы, навигатор, заработок по дням и неделям, режим «Домой» в одном приложении KG Driver.
      </p>
      <a href={APK_URL} className="inline-block mt-4 px-5 py-3 rounded-2xl bg-white text-black font-bold">
        Скачать KG Driver для Android
      </a>
      <p className="text-xs text-neutral-400 mt-2">
        Если телефон спросит, разрешите установку из этого источника. Скоро в Google Play.
      </p>
    </div>
    <div className="bg-white rounded-2xl border border-neutral-200 p-5">
      <div className="font-bold mb-3">Как начать</div>
      <ol className="space-y-3">
        {steps.map(([t, d], i) => (
          <li key={t} className="flex gap-3">
            <span className="w-7 h-7 rounded-full bg-black text-white text-sm font-bold flex items-center justify-center shrink-0">{i + 1}</span>
            <div>
              <div className="font-semibold">{t}</div>
              <div className="text-sm text-neutral-600">{d}</div>
            </div>
          </li>
        ))}
      </ol>
    </div>
    <div className="grid sm:grid-cols-2 gap-5">
      <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-3">
        <div className="font-bold">🚕 Водитель</div>
        <div className="text-xs text-neutral-500">Анкета</div>
        <List items={driverNeeds} />
        <div className="text-xs text-neutral-500">Требования</div>
        <List items={driverRules} />
      </div>
      <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-3">
        <div className="font-bold">🛵 Курьер</div>
        <div className="text-xs text-neutral-500">Анкета</div>
        <List items={courierNeeds} />
        <div className="text-xs text-neutral-500">Заказы приходят по силам: не дальше, чем удобно добраться</div>
        <table className="text-sm w-full">
          <tbody>
            {courierReach.map(([k, v]) => (
              <tr key={k} className="border-t border-neutral-100"><td className="py-1 pr-2 font-semibold">{k}</td><td className="py-1 text-neutral-600">{v}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="text-xs text-neutral-500">Пешему курьеру не дают тяжёлые заказы. Если заказ долго никто не берёт, расстояние понемногу растёт.</div>
      </div>
    </div>
    <InstallHelp />
    <a href="/privacy.html" className="block text-center text-sm text-neutral-500 underline">Политика конфиденциальности</a>
  </div>
);

const installProblems: [string, string][] = [
  [
    '«Приложение не установлено» или «Пакет конфликтует с существующим»',
    'На телефоне стоит старая версия из другого источника. Удалите её: Настройки → Приложения → KG Driver (или KG Taxi) → Удалить. Затем установите заново по кнопке выше.'
  ],
  [
    '«Установка из неизвестных источников запрещена»',
    'Нажмите «Настройки» в этом окне и включите «Разрешить из этого источника» для браузера (Chrome) или «Файлов». Вернитесь назад и нажмите «Установить».'
  ],
  [
    'Окно «Play Защита» / «Рекомендуется проверить приложение»',
    'Обычное окно для приложений не из Google Play. Нажмите «Проверить приложение» (Scan app) — Google проверит и установит. Или «Подробнее» → «Установить без проверки». Не нажимайте «Не устанавливать».'
  ],
  [
    'Ссылка открывается внутри Telegram, WhatsApp или Instagram',
    'Нажмите ⋮ → «Открыть в браузере» (Chrome), и скачайте там. Встроенные браузеры мессенджеров не умеют устанавливать приложения.'
  ],
  [
    'Файл скачался, но ничего не происходит',
    'Откройте «Файлы» → «Загрузки» и нажмите на скачанный файл (KG-Driver.apk или KG-Taxi.apk). Если файл весит меньше 20 МБ — скачайте ещё раз, загрузка прервалась.'
  ]
];

/** Why the APK may not install on a phone and what to do. */
export const InstallHelp: React.FC = () => (
  <div className="bg-white rounded-2xl border border-neutral-200 p-5" id="install-help">
    <div className="font-bold mb-1">Не устанавливается?</div>
    <p className="text-sm text-neutral-600 mb-3">Нужен Android 7 или новее. Найдите своё сообщение:</p>
    <div className="space-y-3">
      {installProblems.map(([q, a]) => (
        <details key={q} className="rounded-xl bg-neutral-50 p-3">
          <summary className="font-semibold text-sm cursor-pointer">{q}</summary>
          <p className="text-sm text-neutral-700 mt-2">{a}</p>
        </details>
      ))}
    </div>
  </div>
);
