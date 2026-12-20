/** A park's talk with the owner, and the park's goal for its drivers. Access: firestore.rules. */
import { addDoc, collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';

export interface ChatMessage {
  id: string;
  from: 'park' | 'owner';
  text: string;
  createdAt: number;
}

/** The latest messages, oldest first. */
export const watchParkChat = (parkId: string, count: number, onData: (m: ChatMessage[]) => void, onError: (e: Error) => void) =>
  onSnapshot(
    query(collection(db, 'park_chat', parkId, 'messages'), orderBy('createdAt', 'desc'), limit(count)),
    (s) =>
      onData(
        s.docs
          .map((d) => {
            const x = d.data({ serverTimestamps: 'estimate' });
            return { id: d.id, from: x.from === 'owner' ? 'owner' as const : 'park' as const, text: x.text || '', createdAt: x.createdAt?.toMillis?.() || Date.now() };
          })
          .reverse()
      ),
    onError
  );

export const sendParkChat = (parkId: string, from: 'park' | 'owner', text: string) =>
  addDoc(collection(db, 'park_chat', parkId, 'messages'), { from, text: text.trim().slice(0, 500), createdAt: serverTimestamp() });

export interface ParkBonus {
  /** Trips in a week to earn the bonus; 0: no goal. */
  trips: number;
  som: number;
}

export const watchParkBonus = (parkId: string, onData: (b: ParkBonus) => void, onError: (e: Error) => void) =>
  onSnapshot(doc(db, 'park_bonus', parkId), (s) => onData({ trips: Number(s.data()?.trips) || 0, som: Number(s.data()?.som) || 0 }), onError);

export const saveParkBonus = (parkId: string, b: ParkBonus) =>
  setDoc(doc(db, 'park_bonus', parkId), { trips: b.trips, som: b.som, updatedAt: serverTimestamp() });
