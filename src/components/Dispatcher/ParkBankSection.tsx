import React, { useEffect, useState } from 'react';
import { BankDetails, NO_BANK, ParkBank, bankProblem, confirmParkBank, saveParkBank, watchParkBank } from '../../services/parkJoinService';
import { BankFields } from '../Partner/BankFields';
import { btn, btnDark, card } from './panelUi';

/** "Where to get the percents": the park links its account, the owner confirms it. */
export const ParkBankSection: React.FC<{ parkId: string; asOwner?: boolean }> = ({ parkId, asOwner }) => {
  const [saved, setSaved] = useState<ParkBank | null | undefined>(undefined);
  const [draft, setDraft] = useState<BankDetails | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => watchParkBank(parkId, setSaved, () => { setSaved(null); setMsg('Не удалось загрузить реквизиты'); }), [parkId]);
  if (saved === undefined) return null;

  const form = draft || (saved ? null : NO_BANK);
  const problem = form ? bankProblem(form) : '';
  const save = () => {
    saveParkBank(parkId, form!)
      .then(() => { setDraft(null); setMsg('Сохранено. Владелец KG Taxi подтвердит реквизиты.'); })
      .catch(() => setMsg('Не удалось сохранить. Проверьте интернет.'));
  };
  const confirm = () => {
    if (!window.confirm('Подтвердить эти реквизиты? Сверьте получателя и номер.')) return;
    confirmParkBank(parkId, saved!).then(() => setMsg('Реквизиты подтверждены')).catch((e) => setMsg(e.message));
  };

  return (
    <div className={`${card} space-y-2`}>
      <div className="font-bold">Куда получать проценты</div>
      {form ? (
        <>
          <BankFields value={form} onChange={setDraft} />
          {draft && problem && <p className="text-sm text-red-600">{problem}</p>}
          <div className="flex gap-2">
            <button className={`${btnDark} flex-1`} disabled={!!problem} onClick={save}>Привязать</button>
            {saved && <button className={btn} onClick={() => setDraft(null)}>Отмена</button>}
          </div>
        </>
      ) : (
        <>
          <div className="text-sm">{saved!.holder}</div>
          <div className="text-sm text-neutral-600">{saved!.kind === 'phone' ? saved!.phone : `ИНН ${saved!.inn}, ${saved!.bank}, счёт ${saved!.account}, БИК ${saved!.bik}`}</div>
          <div className={`text-xs ${saved!.confirmed ? 'text-emerald-700' : 'text-amber-700'}`}>{saved!.confirmed ? 'Подтверждено' : 'Ждёт подтверждения владельца'}</div>
          <div className="flex gap-2">
            <button className={btn} onClick={() => { setDraft({ ...saved! }); setMsg(''); }}>Изменить</button>
            {asOwner && !saved!.confirmed && <button className={btnDark} onClick={confirm}>Подтвердить</button>}
          </div>
        </>
      )}
      {msg && <p className="text-sm text-neutral-600">{msg}</p>}
      <p className="text-xs text-neutral-500">Видят только ваш таксопарк и владелец KG Taxi.</p>
    </div>
  );
};
