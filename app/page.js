'use client';
import React, { useState, useEffect, useMemo } from 'react';
import './globals.css';
import { db, supabase, syncOfflineLibrary } from '../lib/db';

const h = React.createElement;

const CARD_THEMES = [
  'linear-gradient(135deg, #eef2ff 0%, #e0e7ff 100%)',
  'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
  'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)',
  'linear-gradient(135deg, #fce7f3 0%, #fbcfe8 100%)',
  'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)',
  'linear-gradient(135deg, #f3e8ff 0%, #e9d5ff 100%)'
];

const TAXONOMY_TAGS = [
  { label: 'Source of Light', q: 'light' },
  { label: 'Chance Witness', q: 'chance witness' },
  { label: 'Related Witness', q: 'related witness' },
  { label: 'Delay in FIR', q: 'delay' },
  { label: 'Article 140 Confrontation', q: '140' },
  { label: 'Article 129(g) Adverse Inference', q: '129' },
  { label: 'Weapon Forensics / FSL', q: 'firearm' },
  { label: 'Medical vs Ocular', q: 'medical' },
  { label: 'Enmity & Motive', q: 'enmity' }
];

export default function DigitalChambers() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showAdmin, setShowAdmin] = useState(false);

  const [section, setSection] = useState('judgments');
  const [query, setQuery] = useState('');
  const [journal, setJournal] = useState('ALL');
  const [stance, setStance] = useState('ALL');
  const [cases, setCases] = useState([]);
  const [regList, setRegList] = useState([]);
  const [readingItem, setReadingItem] = useState(null);

  const [onlineQ, setOnlineQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [manualJ, setManualJ] = useState({
    id: '',
    title: '',
    court: 'Supreme Court of Pakistan',
    topic_or_ground: '',
    pdf_url: '',
    full_text: ''
  });
  const [regForm, setRegForm] = useState({
    case_no: '',
    parties: '',
    court_name: 'District & Sessions Court, DG Khan',
    next_date: '',
    stage: 'Arguments / Evidence',
    linked_citation: '',
    notes: ''
  });

  useEffect(() => {
    syncOfflineLibrary().then(loadLocal);
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
  }, []);

  async function loadLocal() {
    const allJ = await db.cases.toArray();
    setCases(allJ);
    if (db.register) {
      const allC = await db.register.toArray();
      setRegList(allC);
    }
  }

  const filteredJudgments = useMemo(() => {
    const q = query.toLowerCase();
    return cases.filter((c) => {
      const idUp = (c.id || '').toUpperCase();
      const titleUp = ((c.title || '') + ' ' + (c.topic_or_ground || '')).toUpperCase();
      const okJ = journal === 'ALL' || idUp.includes(journal);
      const okS =
        stance === 'ALL' ||
        (stance === 'FOR' && titleUp.includes('FOR') && !titleUp.includes('AGAINST')) ||
        (stance === 'AGAINST' && titleUp.includes('AGAINST'));
      const okQ =
        !q ||
        (c.id || '').toLowerCase().includes(q) ||
        (c.title || '').toLowerCase().includes(q) ||
        (c.topic_or_ground || '').toLowerCase().includes(q) ||
        (c.full_text || '').toLowerCase().includes(q);
      return okJ && okS && okQ;
    });
  }, [cases, journal, stance, query]);

  const filteredCases = useMemo(() => {
    const q = query.toLowerCase();
    return regList.filter((r) =>
      !q ||
      (r.case_no || '').toLowerCase().includes(q) ||
      (r.parties || '').toLowerCase().includes(q) ||
      (r.court_name || '').toLowerCase().includes(q) ||
      (r.linked_citation || '').toLowerCase().includes(q) ||
      (r.notes || '').toLowerCase().includes(q)
    );
  }, [regList, query]);

  async function handleLogin(e) {
    e.preventDefault();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) alert(error.message);
    else {
      setUser(data.user);
      setShowAdmin(true);
    }
  }

  async function saveJudgments(list) {
    await db.cases.bulkPut(list);
    if (navigator.onLine) {
      try { await supabase.from('cases').upsert(list); } catch (e) {}
    }
    await loadLocal();
  }

  async function deleteJudgment(id) {
    if (!user || !confirm('Delete this judgment?')) return;
    await db.cases.delete(id);
    if (navigator.onLine) {
      try { await supabase.from('cases').delete().eq('id', id); } catch (e) {}
    }
    setReadingItem(null);
    await loadLocal();
  }

  async function autoSearch(e) {
    e.preventDefault();
    if (!user) return;
    setLoading(true);
    setStatusMsg('Searching Pakistani courts & codes...');
    try {
      const r = await fetch('/api/search-judgments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: onlineQ })
      });
      const d = await r.json();
      if (d.cases?.length) {
        await saveJudgments(d.cases);
        setStatusMsg(d.message);
      } else {
        setStatusMsg(d.message || 'No matches found.');
      }
    } catch (err) {
      setStatusMsg('Error: ' + err.message);
    }
    setLoading(false);
  }

  async function addJudgmentManual(e) {
    e.preventDefault();
    if (!user) return;
    await saveJudgments([{ ...manualJ, saved_at: new Date().toISOString() }]);
    setManualJ({ id: '', title: '', court: 'Supreme Court of Pakistan', topic_or_ground: '', pdf_url: '', full_text: '' });
    alert('Judgment saved!');
  }

  async function addLawyerCase(e) {
    e.preventDefault();
    if (!user) return;
    await db.register.put({ id: 'CASE-' + Date.now(), ...regForm, updated_at: new Date().toISOString() });
    setRegForm({ case_no: '', parties: '', court_name: 'District & Sessions Court, DG Khan', next_date: '', stage: 'Arguments / Evidence', linked_citation: '', notes: '' });
    await loadLocal();
    alert('Lawyer Case saved!');
  }

  async function deleteLawyerCase(id) {
    if (!user || !confirm('Remove this case card?')) return;
    await db.register.delete(id);
    setReadingItem(null);
    await loadLocal();
  }

  function exportBackup(format) {
    const payload = { exported_at: new Date().toISOString(), judgments: cases, lawyer_cases: regList };
    let content = '';
    let mime = 'application/json';
    let ext = 'json';
    if (format === 'csv') {
      mime = 'text/csv;charset=utf-8;';
      ext = 'csv';
      const rows = [['Type', 'ID_or_CaseNo', 'Title_or_Parties', 'Court', 'Ground_or_Stage', 'Details']];
      for (const c of cases) rows.push(['Judgment', c.id, c.title, c.court, c.topic_or_ground, (c.full_text || '').replace(/\r?\n/g, ' ')]);
      for (const r of regList) rows.push(['LawyerCase', r.case_no, r.parties, r.court_name, r.stage + ' ' + (r.next_date || ''), (r.notes || '').replace(/\r?\n/g, ' ')]);
      content = rows.map((row) => row.map((v) => '"' + String(v || '').replace(/"/g, '""') + '"').join(',')).join('\n');
    } else {
      content = JSON.stringify(payload, null, 2);
    }
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'waris-law-chambers-backup.' + ext;
    a.click();
  }
  const inp = { padding: '10px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '14px', outline: 'none' };

  return h('div', { style: { minHeight: '100vh', paddingBottom: '40px' } },
    h('header', {
      className: 'no-print',
      style: { background: 'linear-gradient(120deg, #0f172a 0%, #1e3a8a 55%, #7c2d12 100%)', color: '#fff', padding: '22px 20px', boxShadow: '0 6px 20px rgba(15, 23, 42, 0.25)' }
    },
      h('div', { style: { maxWidth: '1200px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' } },
        h('div', null,
          h('h1', { style: { margin: 0, fontSize: '23px', fontFamily: 'Georgia, serif' } }, 'WARIS LAW FIRM — DIGITAL CHAMBERS'),
          h('p', { style: { margin: '4px 0 0', fontSize: '13px', color: '#fde68a' } }, 'Offline Case Law & Lawyer Register (v12.5)')
        ),
        h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center' } },
          h('button', { onClick: () => window.print(), style: { padding: '8px 16px', borderRadius: '20px', border: 'none', background: '#10b981', color: '#fff', fontWeight: 'bold', cursor: 'pointer' } }, 'Print Page'),
          user
            ? h('div', { style: { display: 'flex', gap: '8px' } },
                h('button', { onClick: () => setShowAdmin(!showAdmin), style: { padding: '8px 16px', borderRadius: '20px', border: 'none', background: '#f59e0b', color: '#0f172a', fontWeight: 'bold', cursor: 'pointer' } }, showAdmin ? 'Hide Admin' : 'Admin Tools'),
                h('button', { onClick: () => { supabase.auth.signOut(); setUser(null); setShowAdmin(false); }, style: { padding: '8px 14px', borderRadius: '20px', border: 'none', background: '#ef4444', color: '#fff', fontWeight: 'bold', cursor: 'pointer' } }, 'Logout')
              )
            : h('button', { onClick: () => setShowAdmin(!showAdmin), style: { padding: '8px 16px', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.4)', background: 'rgba(255,255,255,0.12)', color: '#fff', fontWeight: 'bold', cursor: 'pointer' } }, 'Admin Access')
        )
      )
    ),

    h('main', { style: { maxWidth: '1200px', margin: '0 auto', padding: '24px 20px' } },
      showAdmin ? (
        user ? h('section', { className: 'no-print', style: { background: '#fff', borderRadius: '18px', padding: '22px', marginBottom: '26px', boxShadow: '0 10px 25px rgba(0,0,0,0.08)', border: '2px solid #f59e0b' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' } },
            h('h2', { style: { margin: 0, fontSize: '18px', color: '#b45309' } }, 'Authorized Admin Controls'),
            h('div', { style: { display: 'flex', gap: '8px' } },
              h('button', { onClick: () => exportBackup('json'), style: { ...inp, background: '#0f172a', color: '#fff', fontWeight: 'bold', cursor: 'pointer' } }, 'Export JSON Backup'),
              h('button', { onClick: () => exportBackup('csv'), style: { ...inp, background: '#059669', color: '#fff', fontWeight: 'bold', cursor: 'pointer' } }, 'Export Excel CSV')
            )
          ),
          h('form', { onSubmit: autoSearch, style: { display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '18px', padding: '14px', background: '#eff6ff', borderRadius: '12px' } },
            h('strong', { style: { width: '100%', fontSize: '14px', color: '#1e3a8a' } }, '1. Automated Online Legal Search'),
            h('input', { placeholder: 'Search Citation, Ground, or Topic online...', value: onlineQ, onChange: (e) => setOnlineQ(e.target.value), required: true, style: { ...inp, flex: '1 1 260px' } }),
            h('button', { type: 'submit', disabled: loading, style: { ...inp, background: '#1d4ed8', color: '#fff', fontWeight: 'bold', border: 'none', cursor: 'pointer' } }, loading ? 'Searching...' : 'Auto-Search & Save'),
            statusMsg ? h('p', { style: { width: '100%', margin: '6px 0 0', fontSize: '13px', fontWeight: 'bold', color: '#065f46' } }, statusMsg) : null
          ),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '18px' } },
            h('form', { onSubmit: addJudgmentManual, style: { display: 'grid', gap: '8px', padding: '14px', background: '#fefce8', borderRadius: '12px' } },
              h('strong', { style: { fontSize: '14px', color: '#854d0e' } }, '2. Add Card to Judgment Registerer'),
              h('input', { placeholder: 'Citation ID (e.g. 2026 SCMR 112)', value: manualJ.id, onChange: (e) => setManualJ({ ...manualJ, id: e.target.value }), required: true, style: inp }),
              h('input', { placeholder: 'Case Title', value: manualJ.title, onChange: (e) => setManualJ({ ...manualJ, title: e.target.value }), required: true, style: inp }),
              h('input', { placeholder: 'Court Name', value: manualJ.court, onChange: (e) => setManualJ({ ...manualJ, court: e.target.value }), style: inp }),
              h('input', { placeholder: 'Topic / Legal Ground', value: manualJ.topic_or_ground, onChange: (e) => setManualJ({ ...manualJ, topic_or_ground: e.target.value }), required: true, style: inp }),
              h('textarea', { dir: 'auto', placeholder: 'Core Holding / Full Text...', value: manualJ.full_text, onChange: (e) => setManualJ({ ...manualJ, full_text: e.target.value }), rows: 3, style: inp }),
              h('button', { type: 'submit', style: { ...inp, background: '#b45309', color: '#fff', fontWeight: 'bold', border: 'none', cursor: 'pointer' } }, 'Add Judgment Card')
            ),
            h('form', { onSubmit: addLawyerCase, style: { display: 'grid', gap: '8px', padding: '14px', background: '#f0fdf4', borderRadius: '12px' } },
              h('strong', { style: { fontSize: '14px', color: '#166534' } }, '3. Add Card to Lawyer Case'),
              h('input', { placeholder: 'Case / Writ No.', value: regForm.case_no, onChange: (e) => setRegForm({ ...regForm, case_no: e.target.value }), required: true, style: inp }),
              h('input', { placeholder: 'Parties Name', value: regForm.parties, onChange: (e) => setRegForm({ ...regForm, parties: e.target.value }), required: true, style: inp }),
              h('input', { placeholder: 'Court / Bench', value: regForm.court_name, onChange: (e) => setRegForm({ ...regForm, court_name: e.target.value }), style: inp }),
              h('input', { type: 'date', value: regForm.next_date, onChange: (e) => setRegForm({ ...regForm, next_date: e.target.value }), style: inp }),
              h('input', { placeholder: 'Relied Citation', value: regForm.linked_citation, onChange: (e) => setRegForm({ ...regForm, linked_citation: e.target.value }), style: inp }),
              h('textarea', { dir: 'auto', placeholder: 'Arguments & Brief Notes...', value: regForm.notes, onChange: (e) => setRegForm({ ...regForm, notes: e.target.value }), rows: 3, style: inp }),
              h('button', { type: 'submit', style: { ...inp, background: '#059669', color: '#fff', fontWeight: 'bold', border: 'none', cursor: 'pointer' } }, 'Add Lawyer Case Card')
            )
          )
        ) : h('section', { className: 'no-print', style: { maxWidth: '400px', margin: '0 auto 24px', background: '#fff', padding: '22px', borderRadius: '18px', boxShadow: '0 10px 25px rgba(0,0,0,0.1)' } },
          h('h3', { style: { margin: '0 0 12px' } }, 'Admin Sign In'),
          h('form', { onSubmit: handleLogin, style: { display: 'grid', gap: '10px' } },
            h('input', { type: 'email', placeholder: 'Admin Email', value: email, onChange: (e) => setEmail(e.target.value), required: true, style: inp }),
            h('input', { type: 'password', placeholder: 'Password', value: password, onChange: (e) => setPassword(e.target.value), required: true, style: inp }),
            h('button', { type: 'submit', style: { ...inp, background: '#1e3a8a', color: '#fff', fontWeight: 'bold', border: 'none', cursor: 'pointer' } }, 'Sign In')
          )
        )
      ) : null,

      // TWO SEPARATE MAIN CARDS: LAWYER CASE & JUDGMENT REGISTERER
      h('section', { className: 'no-print', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '22px', marginBottom: '26px' } },
        h('div', {
          onClick: () => { setSection('cases'); setReadingItem(null); },
          className: 'hero-card',
          style: { background: 'linear-gradient(135deg, #059669 0%, #0d9488 50%, #0284c7 100%)', outline: section === 'cases' ? '4px solid #fbbf24' : 'none' }
        },
          h('span', { style: { background: 'rgba(255,255,255,0.22)', padding: '5px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' } }, regList.length + ' Active Case Cards'),
          h('h2', { style: { margin: '14px 0 6px', fontSize: '26px', fontFamily: 'Georgia, serif' } }, 'Lawyer Case'),
          h('p', { style: { margin: 0, fontSize: '14px', opacity: 0.92 } }, 'Court files, hearing dates, parties & relied precedents. Click any card to read or print.')
        ),
        h('div', {
          onClick: () => { setSection('judgments'); setReadingItem(null); },
          className: 'hero-card hero-card-alt',
          style: { background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 50%, #db2777 100%)', outline: section === 'judgments' ? '4px solid #fbbf24' : 'none' }
        },
          h('span', { style: { background: 'rgba(255,255,255,0.22)', padding: '5px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' } }, cases.length + ' Registered Judgments'),
          h('h2', { style: { margin: '14px 0 6px', fontSize: '26px', fontFamily: 'Georgia, serif' } }, 'Judgment Registerer'),
          h('p', { style: { margin: 0, fontSize: '14px', opacity: 0.92 } }, 'SCMR, PLD, MLD, CLC, YLR & PCrLJ precedent cards offline. Click any card to read or print.')
        )
      ),
      // SEARCH + JOURNAL + FOR/AGAINST + SMART TAXONOMY TAGS
      h('section', { className: 'no-print', style: { background: '#fff', padding: '18px', borderRadius: '16px', boxShadow: '0 4px 16px rgba(0,0,0,0.06)', marginBottom: '24px' } },
        h('div', { style: { display: 'flex', gap: '8px', marginBottom: section === 'judgments' ? '12px' : 0 } },
          h('input', {
            type: 'text',
            placeholder: section === 'judgments' ? 'Search Judgment Cards by Citation, Title, Legal Ground, or Tag...' : 'Search Lawyer Case Cards...',
            value: query,
            onChange: (e) => setQuery(e.target.value),
            style: { ...inp, flex: 1 }
          }),
          query ? h('button', { onClick: () => setQuery(''), style: { ...inp, background: '#f1f5f9', cursor: 'pointer', fontWeight: 'bold' } }, 'Clear') : null
        ),
        section === 'judgments' ? h('div', null,
          h('div', { style: { display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' } },
            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
              ['ALL', 'SCMR', 'PLD', 'MLD', 'CLC', 'YLR', 'PCrLJ'].map((j) =>
                h('button', {
                  key: j,
                  onClick: () => setJournal(j),
                  style: { padding: '6px 13px', borderRadius: '20px', border: 'none', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', background: journal === j ? 'linear-gradient(135deg, #4f46e5, #db2777)' : '#f1f5f9', color: journal === j ? '#fff' : '#334155' }
                }, j)
              )
            ),
            h('div', { style: { display: 'flex', gap: '6px' } },
              ['ALL', 'FOR', 'AGAINST'].map((st) =>
                h('button', {
                  key: st,
                  onClick: () => setStance(st),
                  style: {
                    padding: '6px 14px',
                    borderRadius: '20px',
                    border: 'none',
                    fontWeight: 'bold',
                    fontSize: '12px',
                    cursor: 'pointer',
                    background: stance === st ? (st === 'FOR' ? '#059669' : st === 'AGAINST' ? '#dc2626' : '#0f172a') : '#e2e8f0',
                    color: stance === st ? '#fff' : '#1e293b'
                  }
                }, st === 'ALL' ? 'All Stances' : st)
              )
            )
          ),
          h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
            h('span', { style: { fontSize: '12px', fontWeight: 'bold', color: '#64748b' } }, 'Smart Tags:'),
            TAXONOMY_TAGS.map((t) =>
              h('button', {
                key: t.label,
                onClick: () => setQuery(t.q),
                style: { padding: '4px 10px', borderRadius: '14px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '12px', cursor: 'pointer', color: '#1e3a8a', fontWeight: '600' }
              }, t.label)
            )
          )
        ) : null
      ),

      // FULL READER CARD (READ & PRINT ONLY FOR PUBLIC)
      readingItem ? h('article', { className: 'print-sheet', style: { background: '#fff', borderRadius: '18px', padding: '28px', marginBottom: '26px', boxShadow: '0 14px 35px rgba(15, 23, 42, 0.14)', borderTop: '6px solid #4f46e5' } },
        h('div', { className: 'no-print', style: { display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' } },
          h('button', { onClick: () => setReadingItem(null), style: { ...inp, background: '#f1f5f9', fontWeight: 'bold', cursor: 'pointer' } }, 'Back to Cards'),
          h('div', { style: { display: 'flex', gap: '10px' } },
            h('button', { onClick: () => window.print(), style: { ...inp, background: 'linear-gradient(135deg, #059669, #0284c7)', color: '#fff', border: 'none', fontWeight: 'bold', cursor: 'pointer' } }, 'Print Card'),
            user ? h('button', { onClick: () => readingItem.isLawyerCase ? deleteLawyerCase(readingItem.id) : deleteJudgment(readingItem.id), style: { ...inp, background: '#fee2e2', color: '#b91c1c', border: 'none', fontWeight: 'bold', cursor: 'pointer' } }, 'Delete (Admin)') : null
          )
        ),
        h('span', { style: { background: '#e0e7ff', color: '#3730a3', padding: '5px 12px', borderRadius: '14px', fontSize: '12px', fontWeight: 'bold' } }, readingItem.badge),
        h('h2', { dir: 'auto', style: { margin: '12px 0 6px', fontSize: '22px', fontFamily: 'Georgia, serif' } }, readingItem.heading),
        h('p', { style: { margin: '0 0 16px', fontSize: '14px', color: '#475569', fontWeight: 'bold' } }, readingItem.sub),
        h('div', { dir: 'auto', style: { fontSize: '16px', lineHeight: '1.8', whiteSpace: 'pre-wrap', borderTop: '1px solid #e2e8f0', paddingTop: '16px' } }, readingItem.body)
      ) : null,

      // GRID OF CHARMING MOVING & ROTATING CARDS
      !readingItem ? (
        section === 'judgments'
          ? (filteredJudgments.length === 0
              ? h('div', { style: { textAlign: 'center', padding: '40px', background: '#fff', borderRadius: '16px', color: '#64748b' } }, 'No judgment cards match your filter.')
              : h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '20px' } },
                  filteredJudgments.map((c, idx) =>
                    h('div', {
                      key: c.id,
                      className: 'law-card',
                      onClick: () => setReadingItem({ id: c.id, isLawyerCase: false, badge: c.id, heading: c.title, sub: (c.court || '') + ' | ' + (c.topic_or_ground || ''), body: c.full_text || '' }),
                      style: { background: CARD_THEMES.at(idx % CARD_THEMES.length) }
                    },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' } },
                        h('span', { style: { background: '#0f172a', color: '#fff', padding: '4px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 'bold' } }, c.id),
                        h('span', { style: { fontSize: '11px', fontWeight: 'bold', color: '#4338ca' } }, 'Read / Print')
                      ),
                      h('h3', { dir: 'auto', style: { margin: '6px 0 8px', fontSize: '16px', color: '#0f172a' } }, c.title),
                      h('p', { style: { margin: '0 0 8px', fontSize: '12px', fontWeight: 'bold', color: '#334155' } }, c.court || ''),
                      h('p', { style: { margin: 0, fontSize: '13px', color: '#475569' } }, (c.topic_or_ground || '').slice(0, 90))
                    )
                  )
                )
            )
          : (filteredCases.length === 0
              ? h('div', { style: { textAlign: 'center', padding: '40px', background: '#fff', borderRadius: '16px', color: '#64748b' } }, 'No Lawyer Case cards added yet.')
              : h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '20px' } },
                  filteredCases.map((r, idx) =>
                    h('div', {
                      key: r.id,
                      className: 'law-card',
                      onClick: () => setReadingItem({ id: r.id, isLawyerCase: true, badge: r.case_no, heading: r.parties, sub: r.court_name + (r.next_date ? ' | Next Date: ' + r.next_date : ''), body: r.notes || r.stage }),
                      style: { background: CARD_THEMES.at((idx + 2) % CARD_THEMES.length) }
                    },
                      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' } },
                        h('span', { style: { background: '#065f46', color: '#fff', padding: '4px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 'bold' } }, r.case_no),
                        h('span', { style: { fontSize: '11px', fontWeight: 'bold', color: '#047857' } }, 'Read / Print')
                      ),
                      h('h3', { dir: 'auto', style: { margin: '6px 0 8px', fontSize: '16px', color: '#0f172a' } }, r.parties),
                      h('p', { style: { margin: '0 0 6px', fontSize: '12px', fontWeight: 'bold', color: '#334155' } }, r.court_name),
                      r.next_date ? h('p', { style: { margin: 0, fontSize: '12px', color: '#b45309', fontWeight: 'bold' } }, 'Hearing: ' + r.next_date) : null
                    )
                  )
                )
            )
      ) : null
    )
  );
}



