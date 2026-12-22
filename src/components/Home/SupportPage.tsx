import React, { useState } from 'react';
import { signInAnonymously } from 'firebase/auth';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../../firebase';
import { btn, btnDark, card, Chips, input } from '../Dispatcher/panelUi';

/** What the person writes about; stored as "topic" so the owner panel sorts it without guessing. */
type Topic = 'complaint' | 'idea' | 'lost' | 'delete';
const TOPICS: [Topic, string][] = [
  ['complaint', 'Жалоба'],
  ['idea', 'Предложение'],
  ['lost', 'Забытая вещь'],
  ['delete', 'Удалить мои данные']
];
const HINT: Record<Topic, string> = {
  complaint: 'Что случилось, когда и где. Если знаете номер машины или поездки, укажите.',
  idea: 'Что улучшить в приложении или в работе сервиса.',
  lost: 'Что забыли, когда была поездка, откуда и куда ехали.',
  delete: 'Укажите номер телефона или почту, с которыми вы входили в приложение. Удалим данные в течение 30 дней.'
};

/** "0555 123 456", "+996555123456" -> "+996555123456"; anything else -> null. */
export function kgPhone(raw: string): string | null {
  let d = raw.replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('0')) d = '996' + d.slice(1);
  else if (d.length === 9) d = '996' + d;
  return /^996\d{9}$/.test(d) ? '+' + d : null;
}
export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());

const LAST_SENT = 'kg_support_last_sent';

export const SupportPage: React.FC<{ onExit: () => void }> = ({ onExit }) => {
  const [topic, setTopic] = useState<Topic>('complaint');
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [rideId, setRideId] = useState('');
  const [text, setText] = useState('');
  const [trap, setTrap] = useState(''); // hidden field: people leave it empty, bots fill it
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const phone = kgPhone(contact);
  const contactOk = !!phone || isEmail(contact);
  const textOk = text.trim().length >= 10;
  const canSend = contactOk && textOk && !busy;

  const send = async () => {
    setErr(null);
    if (trap) { setSent(true); return; }
    const last = Number(localStorage.getItem(LAST_SENT) || 0);
    if (Date.now() - last < 60_000) { setErr('Вы только что отправили обращение. Подождите минуту.'); return; }
    setBusy(true);
    try {
      const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
      const data: Record<string, unknown> = {
        userId: user.uid,
        name: name.trim().slice(0, 80) || 'С сайта',
        phone: phone ?? '',
        contact: contact.trim().slice(0, 80),
        text: text.trim().slice(0, 1000),
        topic,
        source: 'site',
        status: 'open',
        createdAt: serverTimestamp()
      };
      if (rideId.trim()) data.rideId = rideId.trim().slice(0, 60);
      await addDoc(collection(db, 'support_tickets'), data);
      localStorage.setItem(LAST_SENT, String(Date.now()));
      setSent(true);
    } catch (e: any) {
      console.error('support form', e);
      setErr('Не удалось отправить. Проверьте интернет и попробуйте ещё раз.');
    }
    setBusy(false);
  };

  return (
    <div className="max-w-md mx-auto space-y-3">
      <button className={btn} onClick={onExit}>← На главную</button>
      <h1 className="text-2xl font-black">Жалобы и предложения</h1>
      {sent ? (
        <div className={`${card} space-y-3`} data-testid="support-sent">
          <div className="text-lg font-bold">Спасибо, обращение отправлено</div>
          <p className="text-sm text-neutral-600">Мы ответим по номеру или почте, которые вы указали.</p>
          <button className={btn} onClick={() => { setSent(false); setText(''); setRideId(''); }}>Написать ещё</button>
        </div>
      ) : (
        <div className={`${card} space-y-3`}>
          <p className="text-sm text-neutral-600">Напишите нам. Ответим по телефону или почте, которые вы укажете.</p>
          <Chips items={TOPICS} value={topic} onChange={setTopic} />
          <label className="block">
            <span className="text-xs text-neutral-500">Ваше имя</span>
            <input className={input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-xs text-neutral-500">Телефон +996 или почта для ответа</span>
            <input className={input} value={contact} maxLength={80} placeholder="0555 123 456" onChange={(e) => setContact(e.target.value)} data-testid="support-contact" />
            {contact.trim() && !contactOk && <span className="text-xs text-red-700">Введите номер +996 (0555 123 456) или почту (name@gmail.com)</span>}
          </label>
          {topic !== 'idea' && topic !== 'delete' && (
            <label className="block">
              <span className="text-xs text-neutral-500">Номер поездки или машины (если есть)</span>
              <input className={input} value={rideId} maxLength={60} onChange={(e) => setRideId(e.target.value)} />
            </label>
          )}
          <label className="block">
            <span className="text-xs text-neutral-500">{HINT[topic]}</span>
            <textarea className={input} rows={5} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} data-testid="support-text" />
            <span className="text-xs text-neutral-400">{text.trim().length < 10 ? 'Не меньше 10 знаков' : `${text.length} / 1000`}</span>
          </label>
          <input className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={(e) => setTrap(e.target.value)} />
          {err && <div className="p-3 rounded-xl bg-red-50 text-red-800 text-sm">{err}</div>}
          <button className={`${btnDark} w-full`} disabled={!canSend} onClick={send} data-testid="support-send">{busy ? 'Отправляем…' : 'Отправить'}</button>
          <p className="text-xs text-neutral-500">При угрозе жизни и здоровью сначала звоните 112.</p>
        </div>
      )}
    </div>
  );
};
