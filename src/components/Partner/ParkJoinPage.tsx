import React, { useEffect, useRef, useState } from 'react';
import { User, createUserWithEmailAndPassword, sendEmailVerification, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'firebase/auth';
import { auth } from '../../firebase';
import { REGIONS } from '../../data/regions';
import {
  BankDetails,
  NO_BANK,
  PARK_DOCS,
  ParkApplication,
  ParkDocKind,
  addParkContract,
  bankProblem,
  fetchMyParkApplication,
  shrinkPhoto,
  submitParkApplication
} from '../../services/parkJoinService';
import { btn, btnDark, card, Chips, input } from '../Dispatcher/panelUi';
import { BankFields } from './BankFields';

const digits = (s: string, n: number) => s.replace(/\D/g, '').slice(0, n);

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block">
    <span className="text-xs text-neutral-500">{label}</span>
    {children}
  </label>
);

const Shell: React.FC<{ onExit: () => void; children: React.ReactNode }> = ({ onExit, children }) => (
  <div className="max-w-md mx-auto space-y-3">
    <button className={btn} onClick={onExit}>← На главную</button>
    <h1 className="text-2xl font-black">Таксопарк</h1>
    {children}
  </div>
);

const Cities: React.FC<{ value: string[]; onChange: (v: string[]) => void }> = ({ value, onChange }) => {
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const toggle = (c: string) => onChange(value.includes(c) ? value.filter((x) => x !== c) : [...value, c]);
  return (
    <div>
      <div className="text-xs text-neutral-500">Города работы{value.length ? `: выбрано ${value.length}` : ''}</div>
      <input className={input} placeholder="Найти город или село" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Найти город или село" />
      <div className="max-h-72 overflow-y-auto mt-2 border border-neutral-200 rounded-xl p-2 space-y-2">
        {REGIONS.map(([region, towns]) => {
          const shown = towns.filter((c) => c.toLowerCase().includes(q));
          if (!shown.length) return null;
          const all = towns.every((c) => value.includes(c));
          return (
            <div key={region}>
              <div className="flex justify-between text-xs text-neutral-500">
                <span>{region}</span>
                <button type="button" className="text-teal-700" onClick={() => onChange(all ? value.filter((c) => !towns.includes(c)) : [...new Set([...value, ...towns])])}>
                  {all ? 'убрать все' : 'вся область'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1 mt-1">
                {shown.map((c) => (
                  <button type="button" key={c} aria-pressed={value.includes(c)} onClick={() => toggle(c)}
                    className={`px-3 py-1 rounded-full text-sm border ${value.includes(c) ? 'bg-teal-600 border-teal-600 text-white' : 'border-neutral-300'}`}>
                    {c}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const loginProblem = (code: string) =>
  code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found' ? 'Неверная почта или пароль.'
    : code === 'auth/email-already-in-use' ? 'Эта почта уже зарегистрирована с другим паролем. Откройте раздел «Войти».'
      : code === 'auth/invalid-email' ? 'Почта написана неверно.'
        : code === 'auth/too-many-requests' ? 'Слишком много попыток. Попробуйте позже.'
          : 'Не получилось. Проверьте интернет и попробуйте снова.';

/** The cabinet opens only for a confirmed e-mail, so an unconfirmed one is asked to confirm first. */
const Confirm: React.FC<{ user: User; onDone: () => void }> = ({ user, onDone }) => {
  const [msg, setMsg] = useState('');
  const check = () =>
    user.reload()
      .then(async () => {
        if (!auth.currentUser?.emailVerified) return setMsg('Почта ещё не подтверждена. Откройте письмо и нажмите на ссылку.');
        await auth.currentUser.getIdToken(true);
        onDone();
      })
      .catch(() => setMsg('Не получилось проверить. Проверьте интернет.'));
  return (
    <div className={`${card} space-y-2`}>
      <p className="font-bold">Подтвердите почту</p>
      <p className="text-sm text-neutral-600">Мы отправили письмо на {user.email}. Нажмите ссылку в письме, потом кнопку ниже.</p>
      <button className={btnDark} onClick={check}>Я подтвердил</button>{' '}
      <button className={btn} onClick={() => sendEmailVerification(user).then(() => setMsg('Письмо отправлено ещё раз.')).catch(() => setMsg('Письмо уже отправлено. Подождите несколько минут.'))}>Отправить ещё раз</button>
      {msg && <p className="text-sm text-neutral-600">{msg}</p>}
    </div>
  );
};

const SignIn: React.FC<{ authUser: User | null; onGoogleLogin: () => void; onCabinet: () => void }> = ({ authUser, onGoogleLogin, onCabinet }) => {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  if (authUser && !authUser.emailVerified) {
    return (
      <>
        <Confirm user={authUser} onDone={onCabinet} />
        <button className={btn} onClick={() => signOut(auth)}>Выйти</button>
      </>
    );
  }
  if (authUser) {
    return (
      <div className={`${card} space-y-2`}>
        <p className="text-sm text-neutral-600">Вы вошли как {authUser.email}</p>
        <button className={btnDark} onClick={onCabinet}>Открыть кабинет</button>{' '}
        <button className={btn} onClick={() => signOut(auth)}>Выйти</button>
      </div>
    );
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    signInWithEmailAndPassword(auth, email.trim(), pass)
      .then((r) => { if (r.user.emailVerified) onCabinet(); })
      .catch((err) => setMsg(loginProblem(err?.code)))
      .finally(() => setBusy(false));
  };
  return (
    <form className={`${card} space-y-3`} onSubmit={submit}>
      <Field label="Логин (почта)"><input className={input} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label="Пароль"><input className={input} type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
      {msg && <p className="text-sm text-neutral-700">{msg}</p>}
      <button className={`${btnDark} w-full`} disabled={busy || !email.trim() || !pass}>{busy ? 'Входим…' : 'Войти'}</button>
      <div className="flex flex-wrap justify-between gap-2">
        <button type="button" className="text-sm text-teal-700" onClick={() => (email.trim()
          ? sendPasswordResetEmail(auth, email.trim()).then(() => setMsg('Письмо для смены пароля отправлено.')).catch((err) => setMsg(loginProblem(err?.code)))
          : setMsg('Сначала напишите почту.'))}>Забыли пароль?</button>
        <button type="button" className="text-sm text-teal-700" onClick={onGoogleLogin}>Войти через Google</button>
      </div>
    </form>
  );
};

/** The taxi park registers itself in three steps; the owner approves it in the panel. */
export const ParkJoinPage: React.FC<{ authUser: User | null; onGoogleLogin: () => void; onExit: () => void; onCabinet: () => void }> = ({ authUser, onGoogleLogin, onExit, onCabinet }) => {
  const [section, setSection] = useState<'join' | 'signin'>('join');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const sending = useRef(false);
  const [mine, setMine] = useState<ParkApplication | null | undefined>(undefined);
  const [again, setAgain] = useState(false);
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<'ОсОО' | 'ИП'>('ОсОО');
  const [name, setName] = useState('');
  const [inn, setInn] = useState('');
  const [okpo, setOkpo] = useState('');
  const [address, setAddress] = useState('');
  const [cities, setCities] = useState<string[]>([]);
  const [director, setDirector] = useState('');
  const [phone, setPhone] = useState('');
  const [cars, setCars] = useState('');
  const [about, setAbout] = useState('');
  const [withBank, setWithBank] = useState(false);
  const [bank, setBank] = useState<BankDetails>(NO_BANK);
  const [docs, setDocs] = useState<Partial<Record<ParkDocKind, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // Sending signs the park in: the answer is set by send() itself then.
    if (sending.current) return;
    if (!authUser) { setMine(null); return; }
    setMine(undefined);
    fetchMyParkApplication(authUser.uid)
      .then((a) => {
        setMine(a);
        // A rejected application is filled in again from what was sent before.
        if (a) {
          setForm(a.form); setName(a.name); setInn(a.inn); setOkpo(a.okpo); setAddress(a.address); setCities(a.cities);
          setDirector(a.director); setPhone(a.phone); setCars(a.cars ? String(a.cars) : ''); setAbout(a.about);
          if (a.bank) { setBank(a.bank); setWithBank(true); }
        }
      })
      .catch(() => { setMine(null); setError('Не удалось проверить прошлую заявку. Проверьте интернет.'); });
  }, [authUser]);

  const tabs = (
    <div className="grid grid-cols-2 gap-2">
      {([['join', 'Регистрация'], ['signin', 'Войти']] as const).map(([id, label]) => (
        <button key={id} aria-pressed={section === id} onClick={() => setSection(id)}
          className={`py-3 rounded-xl font-bold ${section === id ? 'bg-teal-600 text-white' : 'bg-white border border-neutral-300'}`}>
          {label}
        </button>
      ))}
    </div>
  );
  if (section === 'signin') return <Shell onExit={onExit}>{tabs}<SignIn authUser={authUser} onGoogleLogin={onGoogleLogin} onCabinet={onCabinet} /></Shell>;
  if (mine === undefined) return <Shell onExit={onExit}>{tabs}<div className={card}>Проверяем…</div></Shell>;
  if (mine && mine.status !== 'rejected') {
    return (
      <Shell onExit={onExit}>
        {tabs}
        {authUser && !authUser.emailVerified && <Confirm user={authUser} onDone={onCabinet} />}
        <div className={card}>
          <p className="font-bold">{mine.status === 'approved' ? 'Таксопарк одобрен' : 'Заявка на проверке'}</p>
          <p className="text-sm text-neutral-600 mt-1">{mine.form} {mine.name}. {mine.status === 'approved' ? 'Кабинет открыт для вашей почты.' : 'Мы проверим данные и откроем кабинет.'}</p>
          {mine.status === 'approved' && (
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <button className={btnDark} onClick={onCabinet}>Открыть кабинет</button>
              <label className={`${btn} cursor-pointer`}>
                Добавить договор с KG Taxi
                <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) shrinkPhoto(file).then((data) => addParkContract(mine.uid, data)).then(() => setError('Договор отправлен.')).catch(() => setError('Не удалось отправить договор.'));
                }} />
              </label>
              {error && <p className="text-sm text-neutral-600 w-full">{error}</p>}
            </div>
          )}
        </div>
      </Shell>
    );
  }
  if (mine && !again) {
    return (
      <Shell onExit={onExit}>
        {tabs}
        <div className={card}>
          <p className="font-bold text-red-700">Заявка отклонена</p>
          <p className="text-sm text-neutral-600 mt-1">{mine.rejectReason || 'Данные не прошли проверку.'}</p>
          <button className={`${btnDark} mt-3`} onClick={() => setAgain(true)}>Подать заново</button>
        </div>
      </Shell>
    );
  }

  const phoneDigits = phone.replace(/\D/g, '').length;
  const problem =
    step === 1
      ? !authUser && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) ? 'Напишите почту: это будет ваш логин' : !authUser && pass.length < 6 ? 'Пароль: не меньше 6 символов' : !authUser && pass !== pass2 ? 'Пароли не совпадают' : name.trim().length < 2 ? 'Напишите название' : inn.length !== 14 ? 'ИНН: 14 цифр' : address.trim().length < 5 ? 'Напишите юридический адрес' : !cities.length ? 'Выберите город' : ''
      : step === 2
        ? director.trim().length < 3 ? 'Напишите ФИО руководителя' : phoneDigits < 9 ? 'Напишите телефон' : !(Number(cars) > 0) ? 'Сколько у вас машин?' : withBank ? bankProblem(bank) : ''
        : PARK_DOCS.some((d) => d.required && !docs[d.kind]) ? 'Добавьте свидетельство и паспорт' : '';

  const send = async () => {
    setBusy(true);
    setError('');
    sending.current = true;
    try {
      let user = auth.currentUser;
      if (!user) {
        try {
          user = (await createUserWithEmailAndPassword(auth, email.trim(), pass)).user;
          await sendEmailVerification(user).catch(() => {});
        } catch (err: any) {
          // The account may be left from an attempt that did not finish: the same password lets it go on.
          if (err?.code !== 'auth/email-already-in-use') throw err;
          user = (await signInWithEmailAndPassword(auth, email.trim(), pass).catch(() => { throw err; })).user;
        }
      }
      await submitParkApplication({ form, name, inn, okpo, address, cities, director, phone, cars: Number(cars), about, bank: withBank ? bank : null }, docs);
      setMine(await fetchMyParkApplication(user.uid));
    } catch (err: any) {
      setError(err?.code?.startsWith('auth/') ? loginProblem(err.code) : 'Не удалось отправить. Проверьте интернет и попробуйте снова.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const pick = (kind: ParkDocKind, file?: File) => {
    if (!file) return;
    setError('');
    shrinkPhoto(file).then((data) => setDocs((d) => ({ ...d, [kind]: data }))).catch(() => setError('Это фото не открылось. Выберите другое.'));
  };

  return (
    <Shell onExit={onExit}>
      {tabs}
      <div className={`${card} space-y-3`}>
        <div className="text-xs text-neutral-500">Шаг {step} из 3: {['организация', 'руководитель и деньги', 'документы'][step - 1]}</div>
        {step === 1 && (
          <>
            {authUser ? (
              <Field label="Логин (почта)"><input className={`${input} text-neutral-500`} value={authUser.email || ''} readOnly /></Field>
            ) : (
              <>
                <Field label="Логин (почта)"><input className={input} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
                <Field label="Придумайте пароль (от 6 символов)"><input className={input} type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
                <Field label="Повторите пароль"><input className={input} type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} /></Field>
              </>
            )}
            <Chips<'ОсОО' | 'ИП'> items={[['ОсОО', 'ОсОО'], ['ИП', 'ИП']]} value={form} onChange={setForm} />
            <Field label="Название"><input className={input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="ИНН, 14 цифр"><input className={input} inputMode="numeric" value={inn} onChange={(e) => setInn(digits(e.target.value, 14))} /></Field>
            {form === 'ОсОО' && <Field label="ОКПО"><input className={input} inputMode="numeric" value={okpo} onChange={(e) => setOkpo(digits(e.target.value, 12))} /></Field>}
            <Field label="Юридический адрес"><input className={input} value={address} maxLength={160} onChange={(e) => setAddress(e.target.value)} /></Field>
            <Cities value={cities} onChange={setCities} />
          </>
        )}
        {step === 2 && (
          <>
            <Field label={form === 'ИП' ? 'ФИО предпринимателя' : 'ФИО контактного ответственного лица'}><input className={input} value={director} maxLength={100} onChange={(e) => setDirector(e.target.value)} /></Field>
            <Field label="Телефон"><input className={input} type="tel" placeholder="+996 700 123 456" value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value)} /></Field>
            <Field label="Сколько машин"><input className={input} inputMode="numeric" value={cars} onChange={(e) => setCars(digits(e.target.value, 5))} /></Field>
            <Field label="О таксопарке (необязательно)">
              <textarea className={input} rows={4} maxLength={500} placeholder="Сколько лет работаете, какие машины, что ещё нам знать" value={about} onChange={(e) => setAbout(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={withBank} onChange={(e) => setWithBank(e.target.checked)} />
              Привязать банковские данные сейчас (можно позже)
            </label>
            {withBank && <BankFields value={bank} onChange={setBank} />}
          </>
        )}
        {step === 3 && PARK_DOCS.map((d) => (
          <label key={d.kind} className="flex items-center gap-3 border border-neutral-200 rounded-xl p-2 cursor-pointer">
            {docs[d.kind] ? <img src={docs[d.kind]} alt="" className="w-14 h-14 object-cover rounded-lg" /> : <span className="w-14 h-14 rounded-lg bg-teal-50 flex items-center justify-center text-xl">📷</span>}
            <span className="text-sm">
              <span className="block font-semibold">{d.title}</span>
              <span className="text-teal-700">{docs[d.kind] ? 'Заменить' : 'Добавить фото'}</span>
            </span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => pick(d.kind, e.target.files?.[0])} />
          </label>
        ))}
        {step === 3 && <p className="text-sm rounded-xl bg-amber-50 text-amber-800 p-3">Мы проверим заявку и одобрим. Тогда откроется кабинет таксопарка.</p>}
        {(problem || error) && <p className="text-sm text-red-600">{error || problem}</p>}
        <div className="flex gap-2">
          {step > 1 && <button className={btn} disabled={busy} onClick={() => setStep(step - 1)}>Назад</button>}
          <button className={`${btnDark} flex-1`} disabled={!!problem || busy} onClick={() => (step < 3 ? setStep(step + 1) : send())}>
            {step < 3 ? 'Далее' : busy ? 'Отправляем…' : 'Подать заявку'}
          </button>
        </div>
      </div>
    </Shell>
  );
};
