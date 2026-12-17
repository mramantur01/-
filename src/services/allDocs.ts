import { getDocs, limit, query, startAfter, type DocumentData, type Query, type QueryDocumentSnapshot } from 'firebase/firestore';

/** Every document of a query, read in pages, so totals never stop at some round number. */
export async function getAllDocs(q: Query<DocumentData>): Promise<{ docs: QueryDocumentSnapshot<DocumentData>[] }> {
  const PAGE = 5000;
  const docs: QueryDocumentSnapshot<DocumentData>[] = [];
  for (;;) {
    const last = docs[docs.length - 1];
    const page = await getDocs(last ? query(q, startAfter(last), limit(PAGE)) : query(q, limit(PAGE)));
    docs.push(...page.docs);
    if (page.docs.length < PAGE) return { docs };
  }
}
