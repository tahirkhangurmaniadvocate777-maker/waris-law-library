import Dexie from 'dexie';
import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://supabase.co',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key'
);

export const db = new Dexie('WarisLawLibraryDB');
db.version(2).stores({
  cases: 'id, title, court, topic_or_ground, saved_at',
  register: 'id, case_no, parties, court_name, next_date, linked_citation, updated_at'
});

export async function syncOfflineLibrary() {
  try {
    const r = await fetch('/data/judgments.json', { cache: 'no-store' });
    if (r.ok) {
      const items = await r.json();
      if (Array.isArray(items) && items.length) {
        await db.cases.bulkPut(items);
      }
    }
  } catch (e) {
    console.warn('Local JSON load skipped:', e);
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  if (supaUrl.startsWith('https://') && !supaUrl.includes('placeholder')) {
    try {
      const { data } = await supabase.from('cases').select('*');
      if (data && data.length) await db.cases.bulkPut(data);
    } catch (e) {}
  }
}