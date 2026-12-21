import React from 'react';
import { card, input } from '../Dispatcher/panelUi';
import { ShopForm } from '../../services/shopService';

const Time: React.FC<{ label: string; value?: string; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
  <label className="text-sm block">{label}<input className={input} type="time" value={value || ''} onChange={(e) => onChange(e.target.value)} /></label>
);

/** Opening hours by day type. The app opens and closes the venue by itself; empty means open all day. */
export const ShopSchedule: React.FC<{ form: ShopForm; onChange: (p: Partial<ShopForm>) => void }> = ({ form, onChange }) => (
  <div className={`${card} space-y-2`}>
    <div className="font-bold">График работы</div>
    <p className="text-sm text-neutral-600">Вне этих часов клиенты видят «Закрыто» и не могут заказать. Оставьте пустым, если работаете без перерыва.</p>
    <div className="text-sm font-semibold">Будни (пн–пт)</div>
    <div className="grid grid-cols-2 gap-2"><Time label="С" value={form.openFrom} onChange={(v) => onChange({ openFrom: v })} /><Time label="До" value={form.openTo} onChange={(v) => onChange({ openTo: v })} /></div>
    <div className="text-sm font-semibold">Выходные (сб–вс)</div>
    <div className="grid grid-cols-2 gap-2"><Time label="С" value={form.weekendFrom} onChange={(v) => onChange({ weekendFrom: v })} /><Time label="До" value={form.weekendTo} onChange={(v) => onChange({ weekendTo: v })} /></div>
    <p className="text-xs text-neutral-500">Если «До» раньше «С», заведение работает за полночь. Один день закрыть можно кнопкой «Закрыть» сверху. Не забудьте нажать «Сохранить».</p>
  </div>
);
