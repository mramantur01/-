import React, { useEffect, useRef, useState } from 'react';
import { User, createUserWithEmailAndPassword, sendEmailVerification, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'firebase/auth';
import { auth } from '../../firebase';
import { BankDetails, NO_BANK, bankProblem, shrinkPhoto } from '../../services/parkJoinService';
import { ShopApplication, ShopDocKind, addShopContract, fetchMyShopApplication, shopDocs, submitShopApplication } from '../../services/shopJoinService';
import { ShopKind, ShopRole, fetchMyShopRole, watchMyShop } from '../../services/shopService';
import { btn, btnDark, card, Chips, input } from '../Dispatcher/panelUi';
import { BankFields } from './BankFields';
import { PartnerPage } from './PartnerPage';

const KINDS: [ShopKind, string][] = [['Из кафе', 'Кафе'], ['Продукты', 'Магазин'], ['Аптека', 'Аптека']];
const CITIES = ['Бишкек', 'Кант', 'Ош', 'Чолпон-Ата', 'Каракол', 'Джалал-Абад', 'Талас', 'Нарын', 'Баткен'];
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
    <h1 className="text-2xl font-black">Кафе и магазин</h1>
    {children}
  </div>
);

const loginProblem = (code: string) =>
  code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found' ? 'Неверная почта или пароль.'
    : code === 'auth/email-already-in-use' ? 'Эта почта уже зарегистрирована с другим паролем. Откройте раздел «Войти».'
      : code === 'auth/invalid-email' ? 'Почта написана неверно.'
        : code === 'auth/too-many-requests' ? 'Слишком много попыток. Попробуйте позже.'
          : 'Не получилось. Проверьте интернет и попробуйте снова.';

const SignIn: React.FC<{ authUser: User | null; onGoogleLogin: () => void; onCabinet: () => void }> = ({ authUser, onGoogleLogin, onCabinet }) => {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  if (authUser && !authUser.isAnonymous) {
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
      .then(onCabinet)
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

/** A cafe or shop registers in three steps and the owner approves it; a venue that is already in goes straight to its cabinet. */
export const ShopJoinPage: React.FC<{ authUser: User | null; onGoogleLogin: () => void; onExit: () => void }> = ({ authUser, onGoogleLogin, onExit }) => {
  const uid = authUser && !authUser.isAnonymous ? authUser.uid : null;
  const [section, setSection] = useState<'join' | 'signin'>('join');
  const [hasShop, setHasShop] = useState<boolean | undefined>(undefined);
  /** Set when this e-mail was let in as a cook or a cashier of a venue. */
  const [asStaff, setAsStaff] = useState<{ shopId: string; role: ShopRole } | null | undefined>(undefined);
  const [mine, setMine] = useState<ShopApplication | null | undefined>(undefined);
  const [again, setAgain] = useState(false);
  const sending = useRef(false);
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [kind, setKind] = useState<ShopKind>('Из кафе');
  const [form, setForm] = useState<'ОсОО' | 'ИП'>('ИП');
  const [name, setName] = useState('');
  const [inn, setInn] = useState('');
  const [okpo, setOkpo] = useState('');
  const [city, setCity] = useState('Бишкек');
  const [address, setAddress] = useState('');
  const [director, setDirector] = useState('');
  const [phone, setPhone] = useState('+996 ');
  const [hours, setHours] = useState('09:00–22:00');
  const [about, setAbout] = useState('');
  const [withBank, setWithBank] = useState(false);
  const [bank, setBank] = useState<BankDetails>(NO_BANK);
  const [docs, setDocs] = useState<Partial<Record<ShopDocKind, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!uid) { setHasShop(undefined); setMine(null); return; }
    setHasShop(undefined);
    return watchMyShop(uid, (s) => setHasShop(!!s), () => setHasShop(false));
  }, [uid]);
  useEffect(() => {
    setAsStaff(undefined);
    if (!uid) { setAsStaff(null); return; }
    fetchMyShopRole(authUser?.emailVerified ? authUser.email : null).then(setAsStaff);
  }, [uid, authUser?.email, authUser?.emailVerified]);
  useEffect(() => {
    if (sending.current) return;
    if (!uid) { setMine(null); return; }
    fetchMyShopApplication(uid)
      .then((a) => {
        setMine(a);
        if (a) { setKind(a.kind); setForm(a.form); setName(a.name); setInn(a.inn); setOkpo(a.okpo); setCity(a.city); setAddress(a.address); setDirector(a.director); setPhone(a.phone); setHours(a.hours); setAbout(a.about); if (a.bank) { setBank(a.bank); setWithBank(true); } }
      })
      .catch(() => { setMine(null); setError('Не удалось проверить прошлую заявку. Проверьте интернет.'); });
  }, [uid]);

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

  if (uid && asStaff === undefined) return <Shell onExit={onExit}>{tabs}<div className={card}>Проверяем…</div></Shell>;
  if (uid && asStaff && !hasShop) return <PartnerPage authUser={authUser} onGoogleLogin={onGoogleLogin} onExit={onExit} venueId={asStaff.shopId} role={asStaff.role} />;
  // A venue that already has its page uses the cabinet; a refused application can be sent again.
  if (uid && hasShop && !(mine?.status === 'rejected' && again)) {
    return (
      <>
        {mine?.status === 'rejected' && (
          <div className="max-w-lg mx-auto mb-3 rounded-2xl bg-red-50 border border-red-200 text-sm p-3">
            <b className="text-red-700">Заявка отклонена.</b> {mine.rejectReason || 'Данные не прошли проверку.'}{' '}
            <button className="underline" onClick={() => setAgain(true)}>Подать заново</button>
          </div>
        )}
        {mine?.status === 'approved' && !authUser?.isAnonymous && (
          <div className="max-w-lg mx-auto mb-3 text-sm">
            <label className={`${btn} cursor-pointer inline-block`}>
              Добавить договор с KG Taxi
              <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) shrinkPhoto(file).then((d) => addShopContract(mine.uid, d)).then(() => setError('Договор отправлен.')).catch(() => setError('Не удалось отправить договор.'));
              }} />
            </label>{' '}{error && <span className="text-neutral-600">{error}</span>}
          </div>
        )}
        <PartnerPage authUser={authUser} onGoogleLogin={onGoogleLogin} onExit={onExit} />
      </>
    );
  }
  if (section === 'signin') return <Shell onExit={onExit}>{tabs}<SignIn authUser={authUser} onGoogleLogin={onGoogleLogin} onCabinet={() => setSection('join')} /></Shell>;
  if (uid && (hasShop === undefined || mine === undefined)) return <Shell onExit={onExit}>{tabs}<div className={card}>Проверяем…</div></Shell>;

  const list = shopDocs(kind);
  const phoneDigits = phone.replace(/\D/g, '').length;
  const problem =
    step === 1
      ? !uid && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) ? 'Напишите почту: это будет ваш логин' : !uid && pass.length < 6 ? 'Пароль: не меньше 6 символов' : !uid && pass !== pass2 ? 'Пароли не совпадают' : name.trim().length < 2 ? 'Напишите название' : inn.length !== 14 ? 'ИНН: 14 цифр' : address.trim().length < 3 ? 'Напишите адрес заведения' : ''
      : step === 2
        ? director.trim().length < 3 ? 'Напишите ФИО руководителя' : phoneDigits < 9 ? 'Напишите телефон' : withBank ? bankProblem(bank) : ''
        : list.some((d) => d.required && !docs[d.kind]) ? (kind === 'Аптека' ? 'Добавьте свидетельство, паспорт и лицензию' : 'Добавьте свидетельство и паспорт') : '';

  const send = async () => {
    setBusy(true);
    setError('');
    sending.current = true;
    try {
      let user = auth.currentUser;
      if (!user || user.isAnonymous) {
        try {
          user = (await createUserWithEmailAndPassword(auth, email.trim(), pass)).user;
          await sendEmailVerification(user).catch(() => {});
        } catch (err: any) {
          if (err?.code !== 'auth/email-already-in-use') throw err;
          user = (await signInWithEmailAndPassword(auth, email.trim(), pass).catch(() => { throw err; })).user;
        }
      }
      await submitShopApplication({ kind, form, name, inn, okpo, address, city, director, phone, hours, about, bank: withBank ? bank : null }, docs, !!hasShop);
      setMine(await fetchMyShopApplication(user.uid));
      setAgain(false);
    } catch (err: any) {
      setError(err?.code?.startsWith('auth/') ? loginProblem(err.code) : 'Не удалось отправить. Проверьте интернет и попробуйте снова.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const pick = (k: ShopDocKind, file?: File) => {
    if (!file) return;
    setError('');
    shrinkPhoto(file).then((data) => setDocs((d) => ({ ...d, [k]: data }))).catch(() => setError('Это фото не открылось. Выберите другое.'));
  };

  return (
    <Shell onExit={onExit}>
      {tabs}
      <div className={`${card} space-y-3`}>
        <div className="text-xs text-neutral-500">Шаг {step} из 3: {['заведение', 'руководитель и деньги', 'документы'][step - 1]}</div>
        {step === 1 && (
          <>
            {uid ? (
              <Field label="Логин (почта)"><input className={`${input} text-neutral-500`} value={authUser?.email || ''} readOnly /></Field>
            ) : (
              <>
                <Field label="Логин (почта)"><input className={input} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
                <Field label="Придумайте пароль (от 6 символов)"><input className={input} type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
                <Field label="Повторите пароль"><input className={input} type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} /></Field>
              </>
            )}
            <Chips<ShopKind> items={KINDS} value={kind} onChange={setKind} />
            <Chips<'ОсОО' | 'ИП'> items={[['ИП', 'ИП'], ['ОсОО', 'ОсОО']]} value={form} onChange={setForm} />
            <Field label="Название заведения"><input className={input} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="ИНН, 14 цифр"><input className={input} inputMode="numeric" value={inn} onChange={(e) => setInn(digits(e.target.value, 14))} /></Field>
            {form === 'ОсОО' && <Field label="ОКПО"><input className={input} inputMode="numeric" value={okpo} onChange={(e) => setOkpo(digits(e.target.value, 12))} /></Field>}
            <Field label="Город">
              <select className={input} value={city} onChange={(e) => setCity(e.target.value)}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select>
            </Field>
            <Field label="Адрес заведения"><input className={input} value={address} maxLength={80} onChange={(e) => setAddress(e.target.value)} /></Field>
          </>
        )}
        {step === 2 && (
          <>
            <Field label={form === 'ИП' ? 'ФИО предпринимателя' : 'ФИО руководителя'}><input className={input} value={director} maxLength={100} onChange={(e) => setDirector(e.target.value)} /></Field>
            <Field label="Телефон заведения"><input className={input} type="tel" value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value)} /></Field>
            <Field label="Часы работы"><input className={input} value={hours} maxLength={30} onChange={(e) => setHours(e.target.value)} /></Field>
            <Field label="О заведении (необязательно)">
              <textarea className={input} rows={3} maxLength={500} placeholder="Что готовите или продаёте, сколько лет работаете" value={about} onChange={(e) => setAbout(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={withBank} onChange={(e) => setWithBank(e.target.checked)} />
              Привязать банковские данные сейчас (можно позже)
            </label>
            {withBank && <BankFields value={bank} onChange={setBank} />}
          </>
        )}
        {step === 3 && list.map((d) => (
          <label key={d.kind} className="flex items-center gap-3 border border-neutral-200 rounded-xl p-2 cursor-pointer">
            {docs[d.kind] ? <img src={docs[d.kind]} alt="" className="w-14 h-14 object-cover rounded-lg" /> : <span className="w-14 h-14 rounded-lg bg-teal-50 flex items-center justify-center text-xl">📷</span>}
            <span className="text-sm">
              <span className="block font-semibold">{d.title}</span>
              <span className="text-teal-700">{docs[d.kind] ? 'Заменить' : 'Добавить фото'}</span>
            </span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => pick(d.kind, e.target.files?.[0])} />
          </label>
        ))}
        {step === 3 && <p className="text-sm rounded-xl bg-amber-50 text-amber-800 p-3">Мы проверим заявку и одобрим. Меню можно заполнять сразу после отправки, клиенты увидят заведение после одобрения.</p>}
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
