'use client';
import React, { useState, useEffect, useMemo } from 'react';
import { db, supabase, syncOfflineLibrary } from '../lib/db';

const h = React.createElement;

export default function CaseLawLibrary() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isOnline, setIsOnline] = useState(true);
  const [tab, setTab] = useState('library');
  const [fontSize, setFontSize] = useState(15);
  const [sepia, setSepia] = useState(false);

  const [query, setQuery] = useState('');
  const [courtFilter, setCourtFilter] = useState('ALL');
  const [journal, setJournal] = useState('ALL');
  const [cases, setCases] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  const [regList, setRegList] = useState([]);
  const [regQuery, setRegQuery] = useState('');
  const [regForm, setRegForm] = useState({
    case_no: '',
    parties: '',
    court_name: 'District & Sessions Court, DG Khan',
    next_date: '',
    stage: 'Arguments / Evidence',
    linked_citation: '',
    notes: ''
  });

  const [onlineQ, setOnlineQ] = useState('');
  const [searchType, setSearchType] = useState('topic');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [manual, setManual] = useState({
    id: '',
    title: '',
    court: 'Supreme Court of Pakistan',
    topic_or_ground: '',
    pdf_url: '',
    full_text: ''
  });

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    syncOfflineLibrary().then(loadLocal);
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
  }, []);

  async function loadLocal() {
    const all = await db.cases.toArray();
    setCases(all);
    if (all.length && !selectedId) setSelectedId(all[0].id);
    if (db.register) {
      const regs = await db.register.toArray();
      setRegList(regs);
    }
  }

  const courts = useMemo(() => ['ALL', ...Array.from(new Set(cases.map((c) => c.court).filter(Boolean)))], [cases]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return cases.filter((c) =>
      (courtFilter === 'ALL' || c.court === courtFilter) &&
      (journal === 'ALL' || (c.id || '').toUpperCase().includes(journal)) &&
      (!q ||
        (c.id || '').toLowerCase().includes(q) ||
        (c.title || '').toLowerCase().includes(q) ||
        (c.topic_or_ground || '').toLowerCase().includes(q) ||
        (c.full_text || '').toLowerCase().includes(q))
    );
  }, [cases, courtFilter, journal, query]);

  const active = useMemo(() => filtered.find((c) => c.id === selectedId) || filtered[0] || null, [filtered, selectedId]);

  const filteredReg = useMemo(() => {
    const q = regQuery.toLowerCase();
    return regList.filter((r) =>
      !q ||
      (r.case_no || '').toLowerCase().includes(q) ||
      (r.parties || '').toLowerCase().includes(q) ||
      (r.linked_citation || '').toLowerCase().includes(q) ||
      (r.notes || '').toLowerCase().includes(q)
    );
  }, [regList, regQuery]);

  async function handleLogin(e) {
    e.preventDefault();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) alert(error.message);
    else {
      setUser(data.user);
      setTab('admin');
    }
  }

  async function saveAll(list) {
    await db.cases.bulkPut(list);
    if (navigator.onLine) await supabase.from('cases').upsert(list);
    await loadLocal();
  }

  async function delCase(id) {
    if (!confirm('Delete this judgment?')) return;
    await db.cases.delete(id);
    if (navigator.onLine) await supabase.from('cases').delete().eq('id', id);
    await loadLocal();
  }

  async function addReg(e) {
    e.preventDefault();
    await db.register.put({ id: 'REG-' + Date.now(), ...regForm });
    setRegForm({
      case_no: '',
      parties: '',
      court_name: 'District & Sessions Court, DG Khan',
      next_date: '',
      stage: 'Arguments / Evidence',
      linked_citation: '',
      notes: ''
    });
    await loadLocal();
    alert('Saved to Lawyer Register!');
  }

  async function delReg(id) {
    await db.register.delete(id);
    await loadLocal();
  }

  function linkReg(c) {
    setRegForm({
      ...regForm,
      linked_citation: c.id + ' - ' + (c.title || '').slice(0, 50),
      notes: 'Ground: ' + (c.topic_or_ground || '')
    });
    setTab('register');
  }

  async function autoSearch(e) {
    e.preventDefault();
    setLoading(true);
    setStatusMsg('Searching...');
    try {
      const r = await fetch('/api/search-judgments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: onlineQ, search_type: searchType })
      });
      const d = await r.json();
      if (d.cases?.length) {
        await saveAll(d.cases);
        setStatusMsg('Saved ' + d.cases.length + ' records.');
      } else {
        setStatusMsg(d.message || 'No matches');
      }
    } catch (err) {
      setStatusMsg(err.message);
    }
    setLoading(false);
  }

  async function addMan(e) {
    e.preventDefault();
    await saveAll([{ ...manual, saved_at: new Date().toISOString() }]);
    setManual({ id: '', title: '', court: 'Supreme Court of Pakistan', topic_or_ground: '', pdf_url: '', full_text: '' });
    alert('Saved!');
  }

  const inp = { padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px' };
  const card = { background: '#fff', padding: '18px', borderRadius: '10px', border: '1px solid #cbd5e1', marginBottom: '16px' };
  const tb = (a) => ({
    padding: '10px 16px',
    border: 'none',
    borderRadius: '8px 8px 0 0',
    cursor: 'pointer',
    fontWeight: 'bold',
    background: a ? '#f1f5f9' : '#1e293b',
    color: a ? '#0f172a' : '#fff'
  });

  return h('div', { style: { minHeight: '100vh', background: '#f1f5f9', fontFamily: 'system-ui' } },
    h('header', { style: { background: '#0f172a', color: '#fff', padding: '18px 20px 0', borderBottom: '4px solid #b45309' } },
      h('div', { style: { maxWidth: '1200px', margin: '0 auto' } },
        h('h1', { style: { margin: '0 0 12px', fontSize: '20px' } }, 'WARIS LAW FIRM — DIGITAL CHAMBERS (v11.0)'),
        h('nav', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
          h('button', { onClick: () => setTab('library'), style: tb(tab === 'library') }, 'Case Law Library (' + cases.length + ')'),
          h('button', { onClick: () => setTab('register'), style: tb(tab === 'register') }, 'Lawyer Register (' + regList.length + ')'),
          h('button', { onClick: () => setTab('admin'), style: tb(tab === 'admin') }, user ? 'Admin Controls' : 'Admin Login')
        )
      )
    ),
    h('main', { style: { maxWidth: '1200px', margin: '0 auto', padding: '20px' } },
      tab === 'library' ? h('div', null,
        h('section', { style: card },
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' } },
            h('input', { placeholder: 'Search Citation, Title, Ground, Text...', value: query, onChange: (e) => setQuery(e.target.value), style: { ...inp, flex: '1 1 260px' } }),
            h('select', { value: courtFilter, onChange: (e) => setCourtFilter(e.target.value), style: inp },
              courts.map((c) => h('option', { key: c, value: c }, c))
            )
          ),
          h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
            ['ALL', 'SCMR', 'PLD', 'LHC', 'PCrLJ', 'YLR', 'MLD'].map((j) =>
              h('button', {
                key: j,
                onClick: () => setJournal(j),
                style: { padding: '4px 10px', borderRadius: '12px', border: '1px solid #cbd5e1', background: journal === j ? '#0f172a' : '#fff', color: journal === j ? '#fff' : '#000', cursor: 'pointer' }
              }, j)
            ),
            h('button', { onClick: () => setFontSize(Math.max(12, fontSize - 2)), style: inp }, 'A-'),
            h('button', { onClick: () => setFontSize(Math.min(22, fontSize + 2)), style: inp }, 'A+'),
            h('button', { onClick: () => setSepia(!sepia), style: inp }, sepia ? 'Light' : 'Sepia')
          )
        ),
        filtered.length === 0
          ? h('div', { style: card }, 'No judgments in offline storage.')
          : h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' } },
              h('div', { style: { maxHeight: '70vh', overflowY: 'auto' } },
                filtered.map((c) =>
                  h('div', {
                    key: c.id,
                    onClick: () => setSelectedId(c.id),
                    style: { ...card, padding: '12px', marginBottom: '8px', cursor: 'pointer', borderLeft: '4px solid #0f172a', background: active?.id === c.id ? '#eff6ff' : '#fff' }
                  },
                    h('strong', null, c.id),
                    h('p', { dir: 'auto', style: { margin: '4px 0', fontWeight: 'bold' } }, c.title),
                    h('small', null, c.court)
                  )
                )
              ),
              active ? h('article', { style: { ...card, background: sepia ? '#fbf5e6' : '#fff' } },
                h('h2', { dir: 'auto', style: { marginTop: 0 } }, active.id + ' — ' + active.title),
                h('div', { style: { display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' } },
                  h('button', { onClick: () => { navigator.clipboard.writeText(active.id); alert('Copied!'); }, style: inp }, 'Copy'),
                  h('button', { onClick: () => linkReg(active), style: { ...inp, background: '#b45309', color: '#fff' } }, '+ Register'),
                  active.pdf_url ? h('a', { href: active.pdf_url, target: '_blank', rel: 'noreferrer', style: { ...inp, background: '#1e40af', color: '#fff', textDecoration: 'none' } }, 'PDF') : null,                  user ? h('button', { onClick: () => delCase(active.id), style: inp }, 'Delete') : null
                ),
                h('div', { dir: 'auto', style: { fontSize: fontSize + 'px', lineHeight: '1.7', whiteSpace: 'pre-wrap' } }, active.full_text)
              ) : null
            )
      ) : null,

      tab === 'register' ? h('div', null,
        h('section', { style: card },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', marginBottom: '10px' } },
            h('h2', { style: { margin: 0 } }, 'Lawyer Case & Judgment Register'),
            h('button', { onClick: () => window.print(), style: inp }, 'Print')
          ),
          h('form', { onSubmit: addReg, style: { display: 'grid', gap: '8px' } },
            h('input', { placeholder: 'Case / Writ No.', value: regForm.case_no, onChange: (e) => setRegForm({ ...regForm, case_no: e.target.value }), required: true, style: inp }),
            h('input', { placeholder: 'Parties', value: regForm.parties, onChange: (e) => setRegForm({ ...regForm, parties: e.target.value }), required: true, style: inp }),
            h('input', { placeholder: 'Court', value: regForm.court_name, onChange: (e) => setRegForm({ ...regForm, court_name: e.target.value }), style: inp }),
            h('input', { type: 'date', value: regForm.next_date, onChange: (e) => setRegForm({ ...regForm, next_date: e.target.value }), style: inp }),
            h('input', { placeholder: 'Relied Citation', value: regForm.linked_citation, onChange: (e) => setRegForm({ ...regForm, linked_citation: e.target.value }), style: inp }),
            h('textarea', { dir: 'auto', placeholder: 'Arguments & Brief Notes...', value: regForm.notes, onChange: (e) => setRegForm({ ...regForm, notes: e.target.value }), rows: 3, style: inp }),
            h('button', { type: 'submit', style: { ...inp, background: '#b45309', color: '#fff' } }, 'Save Entry')
          )
        ),
        h('section', { style: card },
          h('input', { placeholder: 'Filter Register...', value: regQuery, onChange: (e) => setRegQuery(e.target.value), style: { ...inp, width: '100%', boxSizing: 'border-box', marginBottom: '10px' } }),
          filteredReg.map((r) =>
            h('div', { key: r.id, style: { borderBottom: '1px solid #e2e8f0', padding: '10px 0' } },
              h('strong', null, r.case_no + ' — ' + r.parties),
              h('p', { style: { margin: '4px 0', fontSize: '13px' } }, r.court_name + ' | Date: ' + r.next_date + ' | Precedent: ' + r.linked_citation),
              h('p', { dir: 'auto', style: { whiteSpace: 'pre-wrap' } }, r.notes),
              h('button', { onClick: () => delReg(r.id), style: inp }, 'Remove')
            )
          )
        )
      ) : null,

      tab === 'admin' ? (
        user ? h('section', { style: card },
          h('form', { onSubmit: autoSearch, style: { marginBottom: '16px' } },
            h('h3', null, '1. Automated Online Search'),
            h('input', { placeholder: 'Topic / Citation...', value: onlineQ, onChange: (e) => setOnlineQ(e.target.value), required: true, style: inp }),
            ' ',
            h('button', { type: 'submit', style: inp }, loading ? 'Searching...' : 'Search & Save'),
            h('p', null, statusMsg)
          ),
          h('form', { onSubmit: addMan, style: { display: 'grid', gap: '8px' } },
            h('h3', null, '2. Add Judgment Manually'),
            h('input', { placeholder: 'Citation ID', value: manual.id, onChange: (e) => setManual({ ...manual, id: e.target.value }), required: true, style: inp }),
            h('input', { placeholder: 'Title', value: manual.title, onChange: (e) => setManual({ ...manual, title: e.target.value }), required: true, style: inp }),
            h('input', { placeholder: 'Court', value: manual.court, onChange: (e) => setManual({ ...manual, court: e.target.value }), style: inp }),
            h('input', { placeholder: 'Ground / Topic', value: manual.topic_or_ground, onChange: (e) => setManual({ ...manual, topic_or_ground: e.target.value }), required: true, style: inp }),
            h('input', { placeholder: 'PDF Link', value: manual.pdf_url, onChange: (e) => setManual({ ...manual, pdf_url: e.target.value }), style: inp }),
            h('textarea', { dir: 'auto', placeholder: 'Full Text...', value: manual.full_text, onChange: (e) => setManual({ ...manual, full_text: e.target.value }), rows: 4, style: inp }),
            h('button', { type: 'submit', style: { ...inp, background: '#b45309', color: '#fff' } }, 'Save Case')
          )
        ) : h('section', { style: { ...card, maxWidth: '400px', margin: '0 auto' } },
          h('h3', null, 'Admin Login'),
          h('form', { onSubmit: handleLogin, style: { display: 'grid', gap: '8px' } },
            h('input', { type: 'email', placeholder: 'Email', value: email, onChange: (e) => setEmail(e.target.value), required: true, style: inp }),
            h('input', { type: 'password', placeholder: 'Password', value: password, onChange: (e) => setPassword(e.target.value), required: true, style: inp }),
            h('button', { type: 'submit', style: { ...inp, background: '#0f172a', color: '#fff' } }, 'Sign In')
          )
        )
      ) : null
    )
  );
}

