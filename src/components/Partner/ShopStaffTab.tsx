import React, { useEffect, useState } from 'react';
import { btn, btnDark, card, Chips, input } from '../Dispatcher/panelUi';
import { SHOP_ROLES, ShopRole, ShopStaff, addShopStaff, removeShopStaff, watchShopStaff } from '../../services/shopService';

/** The owner lets a cook or a cashier in by e-mail; they sign in with that e-mail through Google. */
export const ShopStaffTab: React.FC<{ shopId: string }> = ({ shopId }) => {
  const [list, setList] = useState<ShopStaff[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<ShopRole>('cook');
  const [msg, setMsg] = useState('');
  useEffect(() => watchShopStaff(shopId, setList, () => setMsg('Не удалось загрузить сотрудников.')), [shopId]);
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const mail = email.trim().toLowerCase();
    if (!/^[^@\\s/]+@[^@\\s/]+\\.[^@\\s/]+$/.test(mail)) return setMsg('Напишите почту сотрудника.');
    addShopStaff(shopId, mail, role).then(() => { setEmail(''); setMsg('Добавлен. Пусть войдёт на эту страницу через Google этой почтой.'); }).catch(() => setMsg('Не получилось: эта почта занята другим заведением или нет доступа.'));
  };
  return (
    <div className={`${card} space-y-3`}>
      <div className="font-bold">Сотрудники</div>
      <form className="space-y-2" onSubmit={add}>
        <input className={input} type="email" placeholder="Почта сотрудника (Google)" aria-label="Почта сотрудника" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Chips<ShopRole> items={[['cook', 'Повар'], ['cashier', 'Кассир']]} value={role} onChange={setRole} />
        <div className="text-xs text-neutral-500">{SHOP_ROLES[role].title}: {SHOP_ROLES[role].note}.</div>
        <button className={`${btnDark} w-full`}>Добавить</button>
      </form>
      {msg && <div className="text-sm text-neutral-600">{msg}</div>}
      {list.length === 0 && <div className="text-sm text-neutral-500">Сотрудников пока нет. Вы входите как владелец.</div>}
      {list.map((m) => (
        <div key={m.email} className="flex justify-between items-center gap-2 border-t border-neutral-100 pt-2 text-sm">
          <div><div className="font-semibold">{m.email}</div><div className="text-xs text-neutral-500">{SHOP_ROLES[m.role].title}</div></div>
          <button className={`${btn} !py-1`} onClick={() => window.confirm(`Закрыть доступ для ${m.email}?`) && removeShopStaff(m.email).catch(() => setMsg('Не удалилось.'))}>Убрать</button>
        </div>
      ))}
    </div>
  );
};
