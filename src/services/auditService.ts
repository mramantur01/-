/**
 * A short, unchangeable record of what the owner did: who approved, paid out, blocked.
 * Only the owner can read or add lines; nobody can edit or delete them (firestore.rules).
 */
import { addDoc, collection, limit, onSnapshot, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';

export interface AuditLine { id: string; by: string; text: string; at: number }

/** Fire and forget: a failed note must never stop the action itself. */
export const logAction = (text: string) => {
  const mail = auth.currentUser?.email?.toLowerCase();
  if (!mail) return;
  addDoc(collection(db, 'audit_log'), { by: mail, text: text.slice(0, 200), createdAt: serverTimestamp() }).catch(() => {});
};

export const watchAudit = (onData: (l: AuditLine[]) => void, onError: (e: Error) => void) =>
  onSnapshot(query(collection(db, 'audit_log'), orderBy('createdAt', 'desc'), limit(200)),
    (s) => onData(s.docs.map((d) => ({ id: d.id, by: d.data().by || '', text: d.data().text || '', at: d.data({ serverTimestamps: 'estimate' }).createdAt?.toMillis?.() || 0 }))), onError);
