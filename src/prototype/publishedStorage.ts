import { projectPublishedLedger, updatePublishedEntry, type PublishedLedger } from './legacyProjection.ts';
import type { Entry, Store } from './model.ts';

export const PUBLISHED_KEY = 'pao_tim_money_mock_v5';
export type PublishedSnapshot = { raw: string; source: PublishedLedger; projection: Store };
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;

// Read without modifying either browser ledger. Invalid/unsupported data stops here.
export function readPublishedSnapshot(storage: StorageAccess): PublishedSnapshot | null {
  const raw = storage.getItem(PUBLISHED_KEY);
  if (raw === null) return null;
  let source: PublishedLedger;
  try { source = JSON.parse(raw) as PublishedLedger; }
  catch { throw new Error('อ่านข้อมูลเดิมไม่ได้ ข้อมูลต้นฉบับยังคงอยู่'); }
  return { raw, source, projection: projectPublishedLedger(source) };
}

// This is intentionally not wired to the UI yet: both versions must coordinate
// writes and all mutations must be supported before turning on live sync.
export function prepareEntryUpdate(snapshot: PublishedSnapshot, entry: Entry): PublishedSnapshot {
  const source = updatePublishedEntry(snapshot.source, entry);
  return { raw: JSON.stringify(source), source, projection: projectPublishedLedger(source) };
}

export function writePublishedSnapshot(storage: StorageAccess, expected: PublishedSnapshot, next: PublishedSnapshot): void {
  if (storage.getItem(PUBLISHED_KEY) !== expected.raw) throw new Error('ข้อมูลเดิมเปลี่ยนระหว่างแก้ไข กรุณาโหลดข้อมูลใหม่');
  storage.setItem(PUBLISHED_KEY, next.raw);
}
