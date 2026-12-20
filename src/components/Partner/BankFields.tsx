import React from 'react';
import type { BankDetails } from '../../services/parkJoinService';
import { Chips, input } from '../Dispatcher/panelUi';

const BANKS = ['МБанк', 'Элдик Банк (РСК)', 'Оптима Банк', 'Айыл Банк', 'Бакай Банк', 'DemirBank', 'KICB'];
const digits = (s: string, n: number) => s.replace(/\D/g, '').slice(0, n);

const Label: React.FC<{ text: string; children: React.ReactNode }> = ({ text, children }) => (
  <label className="block">
    <span className="text-xs text-neutral-500">{text}</span>
    {children}
  </label>
);

/** Where the park's share is sent: a current account or an MBank / O!Money number. */
export const BankFields: React.FC<{ value: BankDetails; onChange: (b: BankDetails) => void }> = ({ value, onChange }) => {
  const set = (part: Partial<BankDetails>) => onChange({ ...value, ...part });
  return (
    <div className="space-y-2">
      <Chips<BankDetails['kind']> items={[['account', 'Расчётный счёт'], ['phone', 'MBank / O!Деньги']]} value={value.kind} onChange={(kind) => set({ kind })} />
      <Label text="Получатель (как в свидетельстве)"><input className={input} value={value.holder} onChange={(e) => set({ holder: e.target.value })} /></Label>
      {value.kind === 'phone' ? (
        <Label text="Номер телефона"><input className={input} type="tel" placeholder="+996 700 123 456" value={value.phone} onChange={(e) => set({ phone: e.target.value })} /></Label>
      ) : (
        <>
          <Label text="ИНН, 14 цифр"><input className={input} inputMode="numeric" value={value.inn} onChange={(e) => set({ inn: digits(e.target.value, 14) })} /></Label>
          <Label text="Банк">
            <input className={input} list="kg-banks" value={value.bank} onChange={(e) => set({ bank: e.target.value })} />
            <datalist id="kg-banks">{BANKS.map((b) => <option key={b} value={b} />)}</datalist>
          </Label>
          <Label text="Расчётный счёт"><input className={input} inputMode="numeric" value={value.account} onChange={(e) => set({ account: digits(e.target.value, 20) })} /></Label>
          <Label text="БИК банка"><input className={input} inputMode="numeric" value={value.bik} onChange={(e) => set({ bik: digits(e.target.value, 12) })} /></Label>
        </>
      )}
    </div>
  );
};
