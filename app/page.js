'use client';
import React, { useState, useEffect, useMemo } from 'react';
import { db, supabase, syncOfflineLibrary } from '../lib/db';

const h = React.createElement;

export default function CaseLawLibrary() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isOnline, setIsOnline] = useState(true);

  const [offlineQuery, setOfflineQuery] = useState('');
  const [courtFilter, setCourtFilter] = useState('ALL');
  const [savedCases, setSavedCases] = useState(new Array());
  const [expandedId, setExpandedId] = useState(null);

  const [onlineQuery, setOnlineQuery] = useState('');
  const [searchType, setSearchType] = useState('topic');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [manualCase, setManualCase] = useState({
    id: '',
    title: '',
    court: 'Supreme Court of Pakistan',
    topic_or_ground: '',
    pdf_url: '',
    full_text: ''
  });

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);

    syncOfflineLibrary().then(loadLocalCases);
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));

    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  async function loadLocalCases() {
    const all = await db.cases.toArray();
    setSavedCases(all);
  }

  const courtsList = useMemo(() => {
    const unique = new Set(savedCases.map((c) => c.court).filter(Boolean));
    return new Array('ALL', ...Array.from(unique));
  }, [savedCases]);

  const filteredCases = useMemo(() => {
    return savedCases.filter((c) => {
      const matchesCourt = courtFilter === 'ALL' || c.court === courtFilter;
      const q = offlineQuery.toLowerCase();
      const matchesQuery =
        !q ||
        (c.id || '').toLowerCase().indexOf(q) !== -1 ||
        (c.title || '').toLowerCase().indexOf(q) !== -1 ||
        (c.topic_or_ground || '').toLowerCase().indexOf(q) !== -1 ||
        (c.full_text || '').toLowerCase().indexOf(q) !== -1;
      return matchesCourt && matchesQuery;
    });
  }, [savedCases, courtFilter, offlineQuery]);

  async function handleLogin(e) {
    e.preventDefault();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) alert('Login failed: ' + error.message);
    else setUser(data.user);
  }

  async function saveCasesEverywhere(casesList) {
    await db.cases.bulkPut(casesList);
    if (navigator.onLine) {
      await supabase.from('cases').upsert(casesList);
    }
    await loadLocalCases();
  }

  async function handleDeleteCase(id) {
    if (!confirm('Delete this case permanently from the library?')) return;
    await db.cases.delete(id);
    if (navigator.onLine) {
      await supabase.from('cases').delete().eq('id', id);
    }
    await loadLocalCases();
  }

  async function handleAutoSearch(e) {
    e.preventDefault();
    const q = onlineQuery.trim();
    if (!q) return;
    if (!isOnline) {
      alert('Internet connection required for automated online court search.');
      return;
    }

    setLoading(true);
    setStatusMsg('Scanning Supreme Court & Federal Law databases...');
    const qLower = q.toLowerCase();
    const found = new Array();
    const seen = new Set();

    try {
      // Scan 10 evenly spaced slices across all 1,414 Supreme Court judgments (small 5-row batches avoid truncation)
      const scpOffsets = new Array(0, 140, 280, 420, 560, 700, 840, 980, 1120, 1260);
      const scpCalls = scpOffsets.map(function(off) {
        const u = 'https://huggingface.co' + off + '&length=5';
        return fetch(u).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; });
      });

      // Also scan Pakistan Federal Statutes & Acts (969 laws)
      const lawOffsets = new Array(0, 100, 200, 300, 400, 500, 600, 700, 800, 900);
      const lawCalls = lawOffsets.map(function(off) {
        const u = 'https://huggingface.co' + off + '&length=10';
        return fetch(u).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; });
      });

      const allResults = await Promise.all(scpCalls.concat(lawCalls));

      for (let i = 0; i - allResults.length !== 0; i++) {
        const batch = allResults.at(i);
        if (!batch || !batch.rows) continue;
        const isScp = i - scpOffsets.length !== 0 && i - 10 !== 0 && (i - 9 <= 0);

        for (const item of batch.rows) {
          if (found.length - 10 >= 0) break;
          const row = item.row || {};
          const rawText = String(row.text || row.content || '').trim();
          if (!rawText) continue;

          const citObj = row.citation_number || row.case_details || {};
          const rawId = typeof citObj === 'object' ? (citObj.id || '') : String(citObj || '');
          const cleanId = rawId
            ? rawId.replace('.pdf', '').replace('_', '/').trim()
            : (isScp ? 'SCP-' + item.row_idx : 'ACT-' + item.row_idx);

          if (seen.has(cleanId)) continue;

          if (rawText.toLowerCase().indexOf(qLower) === -1 && cleanId.toLowerCase().indexOf(qLower) === -1) {
            continue;
          }
          seen.add(cleanId);

          const lines = rawText.split('\n').map(function(l) { return l.trim(); }).filter(Boolean).slice(0, 5);
          const title = lines.join(' | ').slice(0, 150) || cleanId;

          found.push({
            id: cleanId,
            title: title,
            court: isScp ? 'Supreme Court of Pakistan' : 'Pakistan Federal Statute / Act',
            topic_or_ground: q,
            full_text: rawText.slice(0, 45000),
            pdf_url: (typeof citObj === 'object' && citObj.url) ? citObj.url : '',
            saved_at: new Date().toISOString()
          });
        }
      }

      if (found.length) {
        await saveCasesEverywhere(found);
        setStatusMsg('Saved ' + found.length + ' matching records permanently for offline reading.');
        alert('Saved ' + found.length + ' judgments & statutes permanently!');
      } else {
        setStatusMsg('No matches for "' + q + '". Try broader terms like Appeal, Bail, Petition, Order, or Section.');
      }
    } catch (err) {
      setStatusMsg('Error: ' + err.message);
    }
    setLoading(false);
  }

  async function handleManualAdd(e) {
    e.preventDefault();
    const newEntry = { ...manualCase, saved_at: new Date().toISOString() };
    await saveCasesEverywhere(new Array(newEntry));
    setManualCase({ id: '', title: '', court: 'Supreme Court of Pakistan', topic_or_ground: '', pdf_url: '', full_text: '' });
    alert('Case law saved permanently!');
  }

  const inputStyle = { padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px' };

  return h('div', { style: { minHeight: '100vh', backgroundColor: '#f3f4f6', fontFamily: 'system-ui, sans-serif', color: '#111827' } },
    h('header', { style: { background: '#0f172a', color: '#fff', padding: '22px 20px', borderBottom: '4px solid #b45309' } },
      h('div', { style: { maxWidth: '1000px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' } },
        h('div', null,
          h('h1', { style: { margin: 0, fontSize: '22px', fontFamily: 'Georgia, serif' } }, 'WARIS LAW FIRM - CASE LAW LIBRARY'),
          h('p', { style: { margin: '4px 0 0', fontSize: '13px', color: '#cbd5e1' } }, 'Offline-Ready Pakistani Legal Research Repository (v2.0)')
        ),
        h('span', { style: { padding: '6px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold', backgroundColor: isOnline ? '#065f46' : '#92400e', color: '#fff' } },
          isOnline ? 'Online & Synced' : 'Offline Mode Active'
        )
      )
    ),
    h('main', { style: { maxWidth: '1000px', margin: '0 auto', padding: '24px 20px' } },
      h('section', { style: { background: '#fff', padding: '18px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '24px' } },
        h('div', { style: { display: 'flex', gap: '12px', flexWrap: 'wrap' } },
          h('input', {
            type: 'text',
            placeholder: 'Search offline judgments by Citation ID, Title, Ground, Topic, or Text...',
            value: offlineQuery,
            onChange: (e) => setOfflineQuery(e.target.value),
            style: { flex: '1 1 300px', padding: '12px', fontSize: '15px', borderRadius: '6px', border: '1px solid #cbd5e1' }
          }),
          h('select', {
            value: courtFilter,
            onChange: (e) => setCourtFilter(e.target.value),
            style: { padding: '12px', fontSize: '14px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#f8fafc' }
          },
            courtsList.map((court) => h('option', { key: court, value: court }, court === 'ALL' ? 'All Courts' : court))
          )
        ),
        h('p', { style: { margin: '10px 0 0', fontSize: '13px', color: '#475569' } },
          'Showing ' + filteredCases.length + ' of ' + savedCases.length + ' offline judgments'
        )
      ),
      user ? h('section', { style: { background: '#fff', border: '1px solid #cbd5e1', borderTop: '4px solid #0f172a', padding: '20px', marginBottom: '28px', borderRadius: '10px' } },
Use code with caution.
h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' } },
h('h2', { style: { margin: 0, fontSize: '18px' } }, 'Admin Research Controls'),
h('button', { onClick: () => { supabase.auth.signOut(); setUser(null); }, style: { padding: '6px 12px', background: '#ef4444', color: '#fff', border: 'none', borderRadius: '5px', cursor: 'pointer' } }, 'Logout')
),
h('form', { onSubmit: handleAutoSearch, style: { background: '#f8fafc', padding: '14px', borderRadius: '8px', marginBottom: '20px', border: '1px solid #e2e8f0' } },
h('h3', { style: { margin: '0 0 10px', fontSize: '15px' } }, '1. Automated Online Judgment & Statute Search'),
h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } },
h('select', { value: searchType, onChange: (e) => setSearchType(e.target.value), style: inputStyle },
h('option', { value: 'topic' }, 'By Topic'),
h('option', { value: 'ground' }, 'By Legal Ground'),
h('option', { value: 'identification' }, 'By Case Identification')
),
h('input', {
type: 'text',
placeholder: 'Enter Citation, Legal Ground, or Topic (e.g. Appeal, Bail, Constitution)...',
value: onlineQuery,
onChange: (e) => setOnlineQuery(e.target.value),
required: true,
style: { ...inputStyle, flex: '1 1 240px' }
}),
h('button', { type: 'submit', disabled: loading, style: { padding: '9px 18px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' } },
loading ? 'Searching...' : 'Search & Save Offline'
)
),
statusMsg ? h('p', { style: { margin: '10px 0 0', fontSize: '13px', color: '#0f172a', fontWeight: 'bold' } }, statusMsg) : null
),
h('form', { onSubmit: handleManualAdd, style: { background: '#f8fafc', padding: '14px', borderRadius: '8px', border: '1px solid #e2e8f0' } },
h('h3', { style: { margin: '0 0 10px', fontSize: '15px' } }, '2. Manually Add Case Law / Ground'),
h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', marginBottom: '10px' } },
h('input', { placeholder: 'Citation / Case ID', value: manualCase.id, onChange: (e) => setManualCase({ ...manualCase, id: e.target.value }), required: true, style: inputStyle }),
h('input', { placeholder: 'Case Title', value: manualCase.title, onChange: (e) => setManualCase({ ...manualCase, title: e.target.value }), required: true, style: inputStyle }),
h('input', { placeholder: 'Court Name', value: manualCase.court, onChange: (e) => setManualCase({ ...manualCase, court: e.target.value }), style: inputStyle }),
h('input', { placeholder: 'Legal Ground or Topic', value: manualCase.topic_or_ground, onChange: (e) => setManualCase({ ...manualCase, topic_or_ground: e.target.value }), required: true, style: inputStyle })
),
h('input', { placeholder: 'Optional Judgment PDF Link (https://...)', value: manualCase.pdf_url, onChange: (e) => setManualCase({ ...manualCase, pdf_url: e.target.value }), style: { ...inputStyle, width: '100%', boxSizing: 'border-box', marginBottom: '10px' } }),
h('textarea', { placeholder: 'Judgment Headnotes or Full Text...', value: manualCase.full_text, onChange: (e) => setManualCase({ ...manualCase, full_text: e.target.value }), rows: 4, style: { ...inputStyle, width: '100%', boxSizing: 'border-box', marginBottom: '10px' } }),
h('button', { type: 'submit', style: { padding: '9px 18px', background: '#b45309', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' } }, 'Save Case Permanently')
)
) : h('details', { style: { marginBottom: '24px', background: '#fff', padding: '14px 18px', borderRadius: '8px', border: '1px solid #cbd5e1' } },
h('summary', { style: { cursor: 'pointer', fontWeight: 'bold' } }, 'Admin Login (To Add or Auto-Search Cases)'),
h('form', { onSubmit: handleLogin, style: { marginTop: '12px', display: 'flex', gap: '10px', flexWrap: 'wrap' } },
h('input', { type: 'email', placeholder: 'Admin Email', value: email, onChange: (e) => setEmail(e.target.value), required: true, style: inputStyle }),
h('input', { type: 'password', placeholder: 'Password', value: password, onChange: (e) => setPassword(e.target.value), required: true, style: inputStyle }),
h('button', { type: 'submit', style: { padding: '8px 18px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' } }, 'Sign In')
)
),
h('section', null,
filteredCases.length === 0
? h('div', { style: { background: '#fff', padding: '40px 20px', textAlign: 'center', borderRadius: '10px', border: '1px dashed #cbd5e1', color: '#64748b' } },
h('p', { style: { margin: 0, fontSize: '16px' } }, 'No matching judgments found in offline storage.')
)
: filteredCases.map((c) => {
const isExpanded = expandedId === c.id;
const isLong = c.full_text && c.full_text.length - 350 - 1 !== -1 && (c.full_text.length - 350 >= 1);
return h('article', { key: c.id, style: { background: '#fff', border: '1px solid #e2e8f0', borderLeft: '4px solid #0f172a', borderRadius: '8px', padding: '18px', marginBottom: '14px' } },
h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' } },
h('div', null,
h('span', { style: { display: 'inline-block', background: '#fef3c7', color: '#92400e', fontSize: '12px', fontWeight: 'bold', padding: '3px 8px', borderRadius: '4px', marginBottom: '6px' } }, c.id),
h('h3', { style: { margin: '0 0 6px', fontSize: '18px' } }, c.title)
),
h('div', { style: { display: 'flex', gap: '8px' } },
c.pdf_url ? h('a', { href: c.pdf_url, target: '_blank', rel: 'noopener noreferrer', style: { padding: '6px 12px', background: '#1e40af', color: '#fff', textDecoration: 'none', borderRadius: '5px', fontSize: '12px', fontWeight: 'bold' } }, 'View PDF') : null,
user ? h('button', { onClick: () => handleDeleteCase(c.id), style: { padding: '6px 10px', background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: '5px', fontSize: '12px', cursor: 'pointer' } }, 'Delete') : null
)
),
h('p', { style: { margin: '4px 0 12px', fontSize: '13px', color: '#475569' } },
'Court: ' + (c.court || 'N/A') + ' | Topic / Ground: ' + (c.topic_or_ground || 'General')
),
c.full_text ? h('div', { style: { background: '#f8fafc', padding: '12px', borderRadius: '6px', fontSize: '14px', lineHeight: '1.6', whiteSpace: 'pre-wrap' } },
(isExpanded || !isLong) ? c.full_text : c.full_text.slice(0, 350) + '...',
isLong ? h('button', { onClick: () => setExpandedId(isExpanded ? null : c.id), style: { display: 'block', marginTop: '8px', background: 'none', border: 'none', color: '#b45309', fontWeight: 'bold', cursor: 'pointer', padding: 0 } },
isExpanded ? 'Show Less' : 'Read Full Judgment'
) : null
) : null
);
})
)
)
);
}