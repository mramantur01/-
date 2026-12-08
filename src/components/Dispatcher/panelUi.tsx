import React from 'react';

export const fmt = (t: number) => (t ? new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
export const som = (n: number) => `${Math.round(n).toLocaleString('ru-RU')} сом`;

export const card = 'bg-white rounded-2xl border border-neutral-200 p-4';
export const btn = 'inline-block px-3 py-2 rounded-xl text-sm font-semibold border border-teal-500 text-teal-800 bg-white hover:bg-teal-50 disabled:opacity-50';
export const btnDark = 'inline-block px-3 py-2 rounded-xl text-sm font-semibold bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50';
export const btnRed = 'inline-block px-3 py-2 rounded-xl text-sm font-semibold border border-red-300 text-red-700 bg-white hover:bg-red-50';
export const input = 'w-full px-3 py-2 rounded-xl border border-neutral-300 text-sm bg-white';

export const Chips = <T extends string | number>({ items, value, onChange }: { items: [T, string][]; value: T; onChange: (v: T) => void }) => (
  <div className="flex flex-wrap gap-2">
    {items.map(([id, label]) => (
      <button
        key={id}
        onClick={() => onChange(id)}
        className={`px-4 py-2 rounded-full text-sm font-semibold border ${value === id ? 'bg-neutral-900 border-neutral-900 text-white' : 'bg-white border-neutral-200'}`}
      >
        {label}
      </button>
    ))}
  </div>
);

export const telHref = (phone: string) => `tel:${phone.replace(/[^+\d]/g, '')}`;
export const Kpi: React.FC<{ label: string; value: React.ReactNode; note: string; warn?: boolean }> = ({ label, value, note, warn }) => (
  <div className={`rounded-2xl p-3 border ${warn ? 'bg-red-50 border-red-200 text-red-800' : 'bg-white border-neutral-200'}`}>
    <div className="text-xs text-neutral-500">{label}</div>
    <div className="text-xl font-black whitespace-nowrap">{value}</div>
    <div className="text-xs text-neutral-500 min-h-4">{note}</div>
  </div>
);
