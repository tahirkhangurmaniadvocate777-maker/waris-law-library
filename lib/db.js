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
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    const res = await fetch('/data/judgments.json');
    if (res.ok) {
      const nightlyCases = await res.json();
      if (nightlyCases.length) await db.cases.bulkPut(nightlyCases);
    }
    const { data } = await supabase.from('cases').select('*');
    if (data && data.length) {
      await db.cases.bulkPut(data);
    }
  } catch (err) {
    console.warn('Offline mode active or sync skipped:', err);
  }
}