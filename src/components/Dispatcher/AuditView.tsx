import React, { useEffect, useState } from 'react';
import { card } from './panelUi';
import { AuditLine, watchAudit } from '../../services/auditService';

/** Who did what in the owner panel, newest first. */
export const AuditView: React.FC = () => {
  const [list, setList] = useState<AuditLine[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => watchAudit(setList, () => setErr('Не удалось загрузить журнал.')), []);
  return (
    <div className={`${card} space-y-1`}>
      <h3 className="font-black">Журнал действий</h3>
      <p className="text-xs text-neutral-500">Что одобряли, выплачивали и блокировали. Записи нельзя изменить или удалить.</p>
      {err && <p className="text-sm text-red-700">{err}</p>}
      {list.length === 0 && !err && <p className="text-sm text-neutral-500">Пока записей нет.</p>}
      {list.map((l) => (
        <div key={l.id} className="flex justify-between gap-3 border-t border-neutral-100 pt-1 text-sm">
          <span>{l.text}<span className="block text-xs text-neutral-400">{l.by}</span></span>
          <span className="text-xs text-neutral-500 shrink-0">{new Date(l.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
        </div>
      ))}
    </div>
  );
};
