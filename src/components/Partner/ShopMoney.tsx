import React, { useEffect, useMemo, useState } from 'react';
import { btnDark, card, input, som } from '../Dispatcher/panelUi';
import { ShopOrder, ShopPayout, requestShopPayout, watchShopPayouts } from '../../services/shopService';

const STATUS = { pending: 'Ждёт выплаты', paid: 'Выплачено', rejected: 'Отклонено' } as const;

/** What the venue earned from delivered orders, what was already paid out, and a request for the rest. */
export const ShopMoney: React.FC<{ shopId: string; orders: ShopOrder[] }> = ({ shopId, orders }) => {
  const [list, setList] = useState<ShopPayout[]>([]);
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => watchShopPayouts(shopId, setList, () => setMsg('Не удалось загрузить выплаты.')), [shopId]);
  const earned = useMemo(() => orders.filter((o) => o.status === 'delivered').reduce((s, o) => s + o.totalSom, 0), [orders]);
  const taken = list.filter((p) => p.status !== 'rejected').reduce((s, p) => s + p.amountSom, 0);
  const free = Math.max(0, earned - taken);
  const ask = () => {
    const n = Number(amount.replace(/\D/g, '')) || free;
    if (n < 100) return setMsg('Минимум 100 сом.');
    if (n > free) return setMsg('Больше, чем доступно к выводу.');
    requestShopPayout(shopId, n).then(() => { setAmount(''); setMsg('Запрос отправлен. Владелец переведёт деньги и отметит выплату.'); }).catch(() => setMsg('Не удалось отправить запрос.'));
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <div className={`${card} !p-3`}><div className="text-xs text-neutral-500">Заработано</div><div className="font-black">{som(earned)}</div></div>
        <div className={`${card} !p-3`}><div className="text-xs text-neutral-500">Запрошено и выплачено</div><div className="font-black">{som(taken)}</div></div>
        <div className={`${card} !p-3`}><div className="text-xs text-neutral-500">Можно вывести</div><div className="font-black text-teal-700">{som(free)}</div></div>
      </div>
      <div className={`${card} space-y-2`}>
        <div className="font-bold">Запросить выплату</div>
        <input className={input} inputMode="numeric" placeholder={`Сумма, сом (всё: ${free})`} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))} />
        <button className={btnDark} disabled={free < 100} onClick={ask}>Запросить</button>
        {msg && <p className="text-sm text-neutral-600">{msg}</p>}
        <p className="text-xs text-neutral-500">Деньги переводятся на реквизиты, которые вы указали при регистрации. Автоматический перевод подключим вместе с банком.</p>
      </div>
      <div className={`${card} space-y-1`}>
        <div className="font-bold text-sm">История</div>
        {list.length === 0 && <p className="text-sm text-neutral-500">Запросов пока не было.</p>}
        {list.map((p) => <div key={p.id} className="flex justify-between text-sm"><span>{new Date(p.createdAt).toLocaleDateString('ru-RU')} · {STATUS[p.status]}</span><b>{som(p.amountSom)}</b></div>)}
      </div>
    </div>
  );
};
