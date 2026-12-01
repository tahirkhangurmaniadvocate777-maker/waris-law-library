'use client';
import React, { useState, useEffect, useMemo } from 'react';
import { db, supabase, syncOfflineLibrary } from '../lib/db';

const h = React.createElement;

export default function CaseLawLibrary() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isOnline, setIsOnline] = useState(true);

  // Navigation & Reader Controls
  const [activeTab, setActiveTab] = useState('library');
  const [fontSize, setFontSize] = useState(15);
  const [sepiaMode, setSepiaMode] = useState(false);

  // Case Law Library States
  const [offlineQuery, setOfflineQuery] = useState('');
  const [courtFilter, setCourtFilter] = useState('ALL');
  const [journalFilter, setJournalFilter] = useState('ALL');
  const [savedCases, setSavedCases] = useState(new Array());
  const [selectedCaseId, setSelectedCaseId] = useState(null);

  // Lawyer's Register States
  const [registerList, setRegisterList] = useState(new Array());
  const [registerQuery, setRegisterQuery] = useState('');
  const [regForm, setRegForm] = useState({
    case_no: '',
    parties: '',
    court_name: 'District & Sessions Court, DG Khan',
    next_date: '',
    stage: 'Arguments / Evidence',
    linked_citation: '',
    notes: ''
  });

  // Admin Auto-Search & Manual Case Entry States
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
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then(function(regs) {
        for (const r of regs) r.unregister();
      });
    }
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);

    syncOfflineLibrary().then(loadAllLocalData);
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));

    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  async function loadAllLocalData() {
    const allCases = await db.cases.toArray();
    setSavedCases(allCases);
    if (allCases.length && !selectedCaseId) {
      setSelectedCaseId(allCases.at(0).id);
    }
    const allReg = await db.register.toArray();
    allReg.sort(function(a, b) {
      return (a.next_date || '9999-99-99').localeCompare(b.next_date || '9999-99-99');
    });
    setRegisterList(allReg);
  }

  const courtsList = useMemo(() => {
    const unique = new Set(savedCases.map((c) => c.court).filter(Boolean));
    return new Array('ALL', ...Array.from(unique));
  }, [savedCases]);

  const filteredCases = useMemo(() => {
    return savedCases.filter((c) => {
      const matchesCourt = courtFilter === 'ALL' || c.court === courtFilter;
      const idUpper = (c.id || '').toUpperCase();
      const matchesJournal = journalFilter === 'ALL' || idUpper.indexOf(journalFilter) !== -1;
      const q = offlineQuery.toLowerCase();
      const matchesQuery =
        !q ||
        (c.id || '').toLowerCase().indexOf(q) !== -1 ||
        (c.title || '').toLowerCase().indexOf(q) !== -1 ||
        (c.topic_or_ground || '').toLowerCase().indexOf(q) !== -1 ||
        (c.full_text || '').toLowerCase().indexOf(q) !== -1;
      return matchesCourt && matchesJournal && matchesQuery;
    });
  }, [savedCases, courtFilter, journalFilter, offlineQuery]);

  const activeCase = useMemo(() => {
    return filteredCases.find((c) => c.id === selectedCaseId) || filteredCases.at(0) || null;
  }, [filteredCases, selectedCaseId]);

  const filteredRegister = useMemo(() => {
    const q = registerQuery.toLowerCase();
    return registerList.filter((r) => {
      return (
        !q ||
        (r.case_no || '').toLowerCase().indexOf(q) !== -1 ||
        (r.parties || '').toLowerCase().indexOf(q) !== -1 ||
        (r.court_name || '').toLowerCase().indexOf(q) !== -1 ||
        (r.linked_citation || '').toLowerCase().indexOf(q) !== -1 ||
        (r.notes || '').toLowerCase().indexOf(q) !== -1
      );
    });
  }, [registerList, registerQuery]);

  async function handleLogin(e) {
    e.preventDefault();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) alert('Login failed: ' + error.message);
    else {
      setUser(data.user);
      setActiveTab('admin');
    }
  }

  async function saveCasesEverywhere(casesList) {
    await db.cases.bulkPut(casesList);
    if (navigator.onLine) {
      await supabase.from('cases').upsert(casesList);
    }
    await loadAllLocalData();
  }

  async function handleDeleteCase(id) {
    if (!confirm('Delete this judgment permanently from the library?')) return;
    await db.cases.delete(id);
    if (navigator.onLine) {
      await supabase.from('cases').delete().eq('id', id);
    }
    await loadAllLocalData();
  }

  async function handleAddRegisterEntry(e) {
    e.preventDefault();
    const entry = {
      id: 'REG-' + Date.now(),
      ...regForm,
      updated_at: new Date().toISOString()
    };
    await db.register.put(entry);
    setRegForm({
      case_no: '',
      parties: '',
      court_name: 'District & Sessions Court, DG Khan',
      next_date: '',
      stage: 'Arguments / Evidence',
      linked_citation: '',
      notes: ''
    });
    await loadAllLocalData();
    alert('Added to Lawyer Register (Saved Offline)!');
  }

  async function handleDeleteRegister(id) {
    if (!confirm('Remove this entry from Lawyer Register?')) return;
    await db.register.delete(id);
    await loadAllLocalData();
  }

  function linkCaseToRegister(c) {
    setRegForm({
      ...regForm,
      linked_citation: c.id + ' (' + (c.title || '').slice(0, 60) + ')',
      notes: 'Relied upon ground: ' + (c.topic_or_ground || '')
    });
    setActiveTab('register');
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
    setStatusMsg('Searching legal databases...');
    try {
      const res = await fetch('/api/search-judgments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, search_type: searchType })
      });
      const data = await res.json();
      if (data.cases && data.cases.length) {
        await saveCasesEverywhere(data.cases);
        setStatusMsg('Saved ' + data.cases.length + ' records permanently.');
        alert('Saved ' + data.cases.length + ' judgments permanently!');
      } else {
        setStatusMsg(data.message || 'No matching records found.');
        alert(data.message || 'No matching records found.');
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
    alert('Judgment saved permanently!');
  }

  const inputStyle = { padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px' };
  const journals = new Array('ALL', 'SCMR', 'PLD', 'LHC', 'PCrLJ', 'YLR', 'MLD', 'SCP');
  const readerBg = sepiaMode ? '#fbf5e6' : '#ffffff';

  return h('div', { style: { minHeight: '100vh', backgroundColor: '#f1f5f9', fontFamily: 'system-ui, sans-serif', color: '#0f172a' } },
    // TOP HEADER & NAVIGATION TABS
    h('header', { style: { background: '#0f172a', color: '#fff', padding: '18px 20px 0', borderBottom: '4px solid #b45309' } },
      h('div', { style: { maxWidth: '1200px', margin: '0 auto' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', paddingBottom: '16px' } },
          h('div', null,
Use code with caution.
h('h1', { style: { margin: 0, fontSize: '21px', fontFamily: 'Georgia, serif', letterSpacing: '0.4px' } }, 'WARIS LAW FIRM — DIGITAL CHAMBERS'),
h('p', { style: { margin: '4px 0 0', fontSize: '12px', color: '#cbd5e1' } }, 'Offline Case Law Library & Lawyer's Judgment Register (v11.0)')
),
h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
h('span', { style: { padding: '5px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold', backgroundColor: isOnline ? '#065f46' : '#92400e', color: '#fff' } },
isOnline ? 'Online & Synced' : 'Offline Mode Active'
),
user
? h('button', { onClick: () => { supabase.auth.signOut(); setUser(null); setActiveTab('library'); }, style: { padding: '6px 12px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', fontWeight: 'bold' } }, 'Admin Logout')
: null
)
),
// NAVIGATION BAR
h('nav', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
h('button', {
onClick: () => setActiveTab('library'),
style: {
padding: '10px 18px',
border: 'none',
borderTopLeftRadius: '8px',
borderTopRightRadius: '8px',
cursor: 'pointer',
fontWeight: 'bold',
fontSize: '14px',
backgroundColor: activeTab === 'library' ? '#f1f5f9' : '#1e293b',
color: activeTab === 'library' ? '#0f172a' : '#e2e8f0'
}
}, 'Case Law Library (' + savedCases.length + ')'),
h('button', {
onClick: () => setActiveTab('register'),
style: {
padding: '10px 18px',
border: 'none',
borderTopLeftRadius: '8px',
borderTopRightRadius: '8px',
cursor: 'pointer',
fontWeight: 'bold',
fontSize: '14px',
backgroundColor: activeTab === 'register' ? '#f1f5f9' : '#1e293b',
color: activeTab === 'register' ? '#0f172a' : '#e2e8f0'
}
}, 'Lawyer's Judgment Register (' + registerList.length + ')'),
h('button', {
onClick: () => setActiveTab('admin'),
style: {
padding: '10px 18px',
border: 'none',
borderTopLeftRadius: '8px',
borderTopRightRadius: '8px',
cursor: 'pointer',
fontWeight: 'bold',
fontSize: '14px',
backgroundColor: activeTab === 'admin' ? '#f1f5f9' : '#1e293b',
color: activeTab === 'admin' ? '#b45309' : '#fbbf24'
}
}, user ? 'Admin: Add / Auto-Search' : 'Admin Login')
)
)
),
// MAIN WORKSPACE
h('main', { style: { maxWidth: '1200px', margin: '0 auto', padding: '20px' } },
// TAB 1: SPLIT-SCREEN CASE LAW LIBRARY
activeTab === 'library' ? h('div', null,
// Search & Filter Bar
h('section', { style: { background: '#fff', padding: '16px', borderRadius: '10px', border: '1px solid #cbd5e1', marginBottom: '18px' } },
h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' } },
h('input', {
type: 'text',
placeholder: 'Search offline judgments by Citation ID, Case Title, Legal Ground, Topic, or Text...',
value: offlineQuery,
onChange: (e) => setOfflineQuery(e.target.value),
style: { flex: '1 1 320px', padding: '11px 14px', fontSize: '15px', borderRadius: '6px', border: '1px solid #94a3b8' }
}),
h('select', {
value: courtFilter,
onChange: (e) => setCourtFilter(e.target.value),
style: { padding: '11px', fontSize: '14px', borderRadius: '6px', border: '1px solid #94a3b8', background: '#f8fafc' }
},
courtsList.map((court) => h('option', { key: court, value: court }, court === 'ALL' ? 'All Courts' : court))
)
),
// Journal Filter Pills & Reading Controls
h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' } },
h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
journals.map((j) => h('button', {
key: j,
onClick: () => setJournalFilter(j),
style: {
padding: '5px 11px',
borderRadius: '16px',
border: '1px solid #cbd5e1',
fontSize: '12px',
fontWeight: 'bold',
cursor: 'pointer',
backgroundColor: journalFilter === j ? '#0f172a' : '#f8fafc',
color: journalFilter === j ? '#fff' : '#334155'
}
}, j))
),
h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
h('span', { style: { fontSize: '12px', color: '#475569' } }, 'Reader:'),
h('button', { onClick: () => setFontSize(Math.max(12, fontSize - 2)), style: { padding: '4px 9px', borderRadius: '4px', border: '1px solid #cbd5e1', cursor: 'pointer', background: '#fff' } }, 'A-'),
h('button', { onClick: () => setFontSize(Math.min(22, fontSize + 2)), style: { padding: '4px 9px', borderRadius: '4px', border: '1px solid #cbd5e1', cursor: 'pointer', background: '#fff' } }, 'A+'),
h('button', { onClick: () => setSepiaMode(!sepiaMode), style: { padding: '4px 10px', borderRadius: '4px', border: '1px solid #cbd5e1', cursor: 'pointer', background: sepiaMode ? '#fef3c7' : '#fff', fontSize: '12px' } }, sepiaMode ? 'Light Mode' : 'Sepia Mode')
)
)
),
// Split-Screen Grid (Left List + Right Reading Pane)
filteredCases.length === 0
? h('div', { style: { background: '#fff', padding: '40px 20px', textAlign: 'center', borderRadius: '10px', border: '1px dashed #cbd5e1', color: '#64748b' } },
h('p', { style: { margin: 0, fontSize: '16px' } }, 'No matching judgments found in offline storage.'),
h('p', { style: { margin: '6px 0 0', fontSize: '13px' } }, 'Click "Admin Login" tab to add or auto-search case law.')
)
: h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '18px', alignItems: 'start' } },
// Left Column: Judgment Cards List
h('div', { style: { maxHeight: '75vh', overflowY: 'auto', paddingRight: '4px' } },
filteredCases.map((c) => {
const isSelected = activeCase && activeCase.id === c.id;
return h('div', {
key: c.id,
onClick: () => setSelectedCaseId(c.id),
style: {
background: isSelected ? '#eff6ff' : '#fff',
border: isSelected ? '2px solid #1d4ed8' : '1px solid #cbd5e1',
borderLeft: '5px solid #0f172a',
borderRadius: '8px',
padding: '14px',
marginBottom: '10px',
cursor: 'pointer'
}
},
h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' } },
h('span', { style: { background: '#fef3c7', color: '#92400e', fontSize: '11px', fontWeight: 'bold', padding: '2px 7px', borderRadius: '4px' } }, c.id),
h('span', { style: { fontSize: '11px', color: '#64748b' } }, c.court || '')
),
h('h3', { dir: 'auto', style: { margin: '4px 0', fontSize: '15px', color: '#0f172a' } }, c.title),
h('p', { style: { margin: 0, fontSize: '12px', color: '#475569' } }, 'Ground/Topic: ' + (c.topic_or_ground || 'General'))
);
})
),
// Right Column: Full Judgment Reading Pane
activeCase ? h('article', { style: { background: readerBg, border: '1px solid #cbd5e1', borderRadius: '10px', padding: '22px', boxShadow: '0 2px 6px rgba(0,0,0,0.05)' } },
h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap', borderBottom: '1px solid #e2e8f0', paddingBottom: '14px', marginBottom: '14px' } },
h('div', null,
h('span', { style: { background: '#0f172a', color: '#fff', fontSize: '12px', fontWeight: 'bold', padding: '4px 10px', borderRadius: '4px' } }, activeCase.id),
h('h2', { dir: 'auto', style: { margin: '10px 0 4px', fontSize: '20px', fontFamily: 'Georgia, serif' } }, activeCase.title),
h('p', { style: { margin: 0, fontSize: '13px', color: '#475569' } },
'Court: ' + (activeCase.court || 'N/A') + ' | Ground: ' + (activeCase.topic_or_ground || 'General')
)
),
h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
h('button', {
onClick: () => { navigator.clipboard.writeText(activeCase.id + ' - ' + activeCase.title); alert('Citation copied!'); },
style: { padding: '6px 11px', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '5px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }
}, 'Copy Citation'),
h('button', {
onClick: () => linkCaseToRegister(activeCase),
style: { padding: '6px 11px', background: '#b45309', color: '#fff', border: 'none', borderRadius: '5px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }
}, '+ Add to Register'),
activeCase.pdf_url ? h('a', { href: activeCase.pdf_url, target: '_blank', rel: 'noopener noreferrer', style: { padding: '6px 11px', background: '#1e40af', color: '#fff', textDecoration: 'none', borderRadius: '5px', fontSize: '12px', fontWeight: 'bold' } }, 'View PDF') : null,
user ? h('button', { onClick: () => handleDeleteCase(activeCase.id), style: { padding: '6px 10px', background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: '5px', fontSize: '12px', cursor: 'pointer' } }, 'Delete') : null
)
),
h('div', {
dir: 'auto',
style: { fontSize: fontSize + 'px', lineHeight: '1.75', whiteSpace: 'pre-wrap', maxHeight: '62vh', overflowY: 'auto', paddingRight: '6px' }
}, activeCase.full_text || 'No full text saved for this entry.')
) : null
)
) : null,
// TAB 2: LAWYER'S CASE & JUDGMENT REGISTER
activeTab === 'register' ? h('div', null,
h('section', { style: { background: '#fff', padding: '20px', borderRadius: '10px', border: '1px solid #cbd5e1', borderTop: '4px solid #b45309', marginBottom: '20px' } },
h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' } },
h('div', null,
h('h2', { style: { margin: 0, fontSize: '19px', fontFamily: 'Georgia, serif' } }, 'Lawyer's Case & Precedent Register'),
h('p', { style: { margin: '3px 0 0', fontSize: '13px', color: '#475569' } }, 'Prepare court files, next hearing dates, and relied-upon judgments — saved offline for courtroom use.')
),
h('button', { onClick: () => window.print(), style: { padding: '8px 14px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold' } }, 'Print Register / Cause List')
),
h('form', { onSubmit: handleAddRegisterEntry },
h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px', marginBottom: '10px' } },
h('input', { placeholder: 'Case / Suit / Writ No. (e.g. W.P. 1420/2026)', value: regForm.case_no, onChange: (e) => setRegForm({ ...regForm, case_no: e.target.value }), required: true, style: inputStyle }),
h('input', { placeholder: 'Parties (e.g. Muhammad Ali vs. State)', value: regForm.parties, onChange: (e) => setRegForm({ ...regForm, parties: e.target.value }), required: true, style: inputStyle }),
h('input', { placeholder: 'Court / Bench Name', value: regForm.court_name, onChange: (e) => setRegForm({ ...regForm, court_name: e.target.value }), style: inputStyle }),
h('input', { type: 'date', title: 'Next Hearing Date', value: regForm.next_date, onChange: (e) => setRegForm({ ...regForm, next_date: e.target.value }), style: inputStyle })
),
h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px', marginBottom: '10px' } },
h('input', { placeholder: 'Stage / Purpose (e.g. Bail Arguments, Evidence)', value: regForm.stage, onChange: (e) => setRegForm({ ...regForm, stage: e.target.value }), style: inputStyle }),
h('input', { placeholder: 'Relied Judgment Citation (e.g. 2024 SCMR 112)', value: regForm.linked_citation, onChange: (e) => setRegForm({ ...regForm, linked_citation: e.target.value }), style: inputStyle })
),
h('textarea', { dir: 'auto', placeholder: 'Arguments Notes, Legal Grounds, or Urdu/English Brief Points...', value: regForm.notes, onChange: (e) => setRegForm({ ...regForm, notes: e.target.value }), rows: 3, style: { ...inputStyle, width: '100%', boxSizing: 'border-box', marginBottom: '10px' } }),
h('button', { type: 'submit', style: { padding: '10px 20px', background: '#b45309', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' } }, 'Save Entry to Lawyer's Register')
)
),
// Register Search & Entries List
h('section', { style: { background: '#fff', padding: '18px', borderRadius: '10px', border: '1px solid #cbd5e1' } },
h('input', {
type: 'text',
placeholder: 'Filter Register by Case No, Parties, Court, Citation, or Notes...',
value: registerQuery,
onChange: (e) => setRegisterQuery(e.target.value),
style: { ...inputStyle, width: '100%', boxSizing: 'border-box', marginBottom: '14px' }
}),
filteredRegister.length === 0
? h('p', { style: { textAlign: 'center', color: '#64748b', padding: '20px' } }, 'No cases in your Register yet. Add a case above or click "+ Add to Register" on any judgment.')
: filteredRegister.map((r) => h('div', { key: r.id, style: { border: '1px solid #e2e8f0', borderLeft: '4px solid #b45309', borderRadius: '8px', padding: '14px', marginBottom: '10px', background: '#f8fafc' } },
h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' } },
h('div', null,
h('strong', { style: { fontSize: '16px', color: '#0f172a' } }, r.case_no + ' — ' + r.parties),
h('p', { style: { margin: '4px 0', fontSize: '13px', color: '#475569' } },
'Court: ' + r.court_name + ' | Stage: ' + r.stage + (r.next_date ? (' | Next Date: ' + r.next_date) : '')
),
r.linked_citation ? h('p', { style: { margin: '4px 0', fontSize: '13px', color: '#92400e', fontWeight: 'bold' } }, 'Relied Precedent: ' + r.linked_citation) : null
),
h('button', { onClick: () => handleDeleteRegister(r.id), style: { padding: '5px 10px', background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: '5px', fontSize: '12px', cursor: 'pointer' } }, 'Remove')
),
r.notes ? h('p', { dir: 'auto', style: { margin: '8px 0 0', fontSize: '14px', background: '#fff', padding: '10px', borderRadius: '6px', border: '1px solid #e2e8f0', whiteSpace: 'pre-wrap' } }, r.notes) : null
))
)
) : null,
// TAB 3: ADMIN LOGIN & RESEARCH CONTROLS
activeTab === 'admin' ? (
user ? h('section', { style: { background: '#fff', border: '1px solid #cbd5e1', borderTop: '4px solid #0f172a', padding: '20px', borderRadius: '10px' } },
h('h2', { style: { margin: '0 0 16px', fontSize: '18px' } }, 'Admin Research & Library Management'),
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
placeholder: 'Enter Citation, Legal Ground, or Topic...',
value: onlineQuery,
onChange: (e) => setOnlineQuery(e.target.value),
required: true,
style: { ...inputStyle, flex: '1 1 240px' }
}),
h('button', { type: 'submit', disabled: loading, style: { padding: '9px 18px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' } },
loading ? 'Searching...' : 'Search & Save Offline'
)
),
statusMsg ? h('p', { style: { margin: '10px 0 0', fontSize: '13px', fontWeight: 'bold' } }, statusMsg) : null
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
h('textarea', { dir: 'auto', placeholder: 'Judgment Headnotes or Full Text (English or Urdu)...', value: manualCase.full_text, onChange: (e) => setManualCase({ ...manualCase, full_text: e.target.value }), rows: 5, style: { ...inputStyle, width: '100%', boxSizing: 'border-box', marginBottom: '10px' } }),
h('button', { type: 'submit', style: { padding: '9px 18px', background: '#b45309', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' } }, 'Save Case Permanently')
)
) : h('section', { style: { maxWidth: '460px', margin: '20px auto', background: '#fff', padding: '24px', borderRadius: '10px', border: '1px solid #cbd5e1' } },
h('h2', { style: { margin: '0 0 8px', fontSize: '18px' } }, 'Authorized Admin Sign In'),
h('p', { style: { margin: '0 0 16px', fontSize: '13px', color: '#475569' } }, 'Sign in to add new judgments or run automated online research.'),
h('form', { onSubmit: handleLogin, style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
h('input', { type: 'email', placeholder: 'Admin Email', value: email, onChange: (e) => setEmail(e.target.value), required: true, style: inputStyle }),
h('input', { type: 'password', placeholder: 'Password', value: password, onChange: (e) => setPassword(e.target.value), required: true, style: inputStyle }),
h('button', { type: 'submit', style: { padding: '10px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' } }, 'Sign In to Admin Panel')
)
)
) : null
)
);
}