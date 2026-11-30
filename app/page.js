'use client';
import { useState, useEffect, useMemo } from 'react';
import { db, supabase, syncOfflineLibrary } from '../lib/db';

export default function CaseLawLibrary() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isOnline, setIsOnline] = useState(true);

  // Search & Filter States
  const [offlineQuery, setOfflineQuery] = useState('');
  const [courtFilter, setCourtFilter] = useState('ALL');
  const [savedCases, setSavedCases] = useState([]);
  const [expandedId, setExpandedId] = useState(null);

  // Admin Auto-Search & Manual Entry States
  const [onlineQuery, setOnlineQuery] = useState('');
  const [searchType, setSearchType] = useState('topic');
  const [loading, setLoading] = useState(false);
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
    const all = await db.cases.orderBy('saved_at').reverse().toArray();
    setSavedCases(all);
  }

  const courtsList = useMemo(() => {
    const unique = new Set(savedCases.map((c) => c.court).filter(Boolean));
    return ['ALL', ...Array.from(unique)];
  }, [savedCases]);

  const filteredCases = useMemo(() => {
    return savedCases.filter((c) => {
      const matchesCourt = courtFilter === 'ALL' || c.court === courtFilter;
      const q = offlineQuery.toLowerCase();
      const matchesQuery =
        !q ||
        c.id?.toLowerCase().includes(q) ||
        c.title?.toLowerCase().includes(q) ||
        c.topic_or_ground?.toLowerCase().includes(q) ||
        c.full_text?.toLowerCase().includes(q);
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
    if (!confirm(`Delete case "${id}" permanently from the library?`)) return;
    await db.cases.delete(id);
    if (navigator.onLine) {
      await supabase.from('cases').delete().eq('id', id);
    }
    await loadLocalCases();
  }

  async function handleAutoSearch(e) {
    e.preventDefault();
    if (!isOnline) {
      alert('Internet connection required for automated online court search.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/search-judgments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: onlineQuery, search_type: searchType })
      });
      const data = await res.json();
      if (data.cases?.length) {
        await saveCasesEverywhere(data.cases);
        alert(`Saved ${data.cases.length} new judgments permanently for offline access!`);
      } else {
        alert('No new matching judgments found on court portals.');
      }
    } catch (err) {
      alert('Error connecting to court search service.');
    }
    setLoading(false);
  }

  async function handleManualAdd(e) {
    e.preventDefault();
    const newEntry = { ...manualCase, saved_at: new Date().toISOString() };
    await saveCasesEverywhere([newEntry]);
    setManualCase({ id: '', title: '', court: 'Supreme Court of Pakistan', topic_or_ground: '', pdf_url: '', full_text: '' });
    alert('Case law saved permanently to offline & cloud library!');
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f3f4f6', fontFamily: 'system-ui, -apple-system, sans-serif', color: '#111827' }}>
      {/* TOP LAW FIRM HEADER */}
      <header style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#fff', padding: '24px 20px', borderBottom: '4px solid #b45309' }}>
        <div style={{ maxWidth: '1000px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '24px', letterSpacing: '0.5px', fontFamily: 'Georgia, serif' }}>
              WARIS LAW FIRM — CASE LAW LIBRARY
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#cbd5e1' }}>
              Offline-Ready Pakistani Legal Research &amp; Judgment Repository
            </p>
          </div>
          <span style={{
            padding: '6px 12px',
            borderRadius: '20px',
            fontSize: '12px',
            fontWeight: 'bold',
            backgroundColor: isOnline ? '#065f46' : '#92400e',
            color: '#fff'
          }}>
            {isOnline ? '● Online & Synced' : '● Offline Mode Active'}
          </span>
        </div>
      </header>

      <main style={{ maxWidth: '1000px', margin: '0 auto', padding: '24px 20px' }}>
        {/* SEARCH & COURT FILTER BAR */}
        <section style={{ background: '#fff', padding: '18px', borderRadius: '10px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', marginBottom: '24px' }}>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="Search offline judgments by Citation ID, Case Title, Legal Ground, Topic, or Text..."
              value={offlineQuery}
              onChange={(e) => setOfflineQuery(e.target.value)}
              style={{ flex: '1 1 300px', padding: '12px 14px', fontSize: '15px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
            />
            <select
              value={courtFilter}
              onChange={(e) => setCourtFilter(e.target.value)}
              style={{ padding: '12px', fontSize: '14px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#f8fafc', minWidth: '180px' }}
            >
              {courtsList.map((court) => (
                <option key={court} value={court}>
                  {court === 'ALL' ? 'All Courts' : court}
                </option>
              ))}
            </select>
          </div>
          <div style={{ marginTop: '10px', fontSize: '13px', color: '#475569', display: 'flex', justifyContent: 'space-between' }}>
            <span>Showing <strong>{filteredCases.length}</strong> of <strong>{savedCases.length}</strong> offline judgments</span>
            {offlineQuery && (
              <button onClick={() => { setOfflineQuery(''); setCourtFilter('ALL'); }} style={{ background: 'none', border: 'none', color: '#b45309', cursor: 'pointer', fontWeight: 'bold' }}>
                Clear Filters
              </button>
            )}
          </div>
        </section>

        {/* ADMIN CONTROLS OR LOGIN */}
        {user ? (
          <section style={{ background: '#fff', border: '1px solid #cbd5e1', borderTop: '4px solid #0f172a', padding: '20px', marginBottom: '28px', borderRadius: '10px', boxShadow: '0 2px 6px rgba(0,0,0,0.06)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', color: '#0f172a' }}>Admin Research &amp; Library Controls</h2>
              <button onClick={() => { supabase.auth.signOut(); setUser(null); }} style={{ padding: '6px 12px', background: '#ef4444', color: '#fff', border: 'none', borderRadius: '5px', cursor: 'pointer', fontSize: '13px' }}>
                Logout
              </button>
            </div>

            {/* Automated Online Search */}
            <form onSubmit={handleAutoSearch} style={{ background: '#f8fafc', padding: '14px', borderRadius: '8px', marginBottom: '20px', border: '1px solid #e2e8f0' }}>
              <h3 style={{ margin: '0 0 10px', fontSize: '15px', color: '#1e293b' }}>1. Automated Online Judgment Search (SCP &amp; LHC)</h3>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <select value={searchType} onChange={(e) => setSearchType(e.target.value)} style={{ padding: '9px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
                  <option value="topic">By Topic</option>
                  <option value="ground">By Legal Ground</option>
                  <option value="identification">By Case Identification</option>
                </select>
                <input
                  type="text"
                  placeholder="Enter Identification, Legal Ground, or Topic..."
                  value={onlineQuery}
                  onChange={(e) => setOnlineQuery(e.target.value)}
                  required
                  style={{ flex: '1 1 240px', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
                <button type="submit" disabled={loading} style={{ padding: '9px 18px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>
                  {loading ? 'Researching Courts...' : 'Search & Save Offline'}
Use code with caution.
{/* Manual Entry Form */}
<form onSubmit={handleManualAdd} style={{ background: '#f8fafc', padding: '14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
<h3 style={{ margin: '0 0 10px', fontSize: '15px', color: '#1e293b' }}>2. Manually Add Case Law, Ground, or Topic
<div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', marginBottom: '10px' }}>
<input placeholder="Citation / Case ID (e.g. 2024 SCMR 112)" value={manualCase.id} onChange={(e) => setManualCase({ ...manualCase, id: e.target.value })} required style={{ padding: '9px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
<input placeholder="Case Title (e.g. State vs. Ahmad)" value={manualCase.title} onChange={(e) => setManualCase({ ...manualCase, title: e.target.value })} required style={{ padding: '9px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
<input placeholder="Court Name" value={manualCase.court} onChange={(e) => setManualCase({ ...manualCase, court: e.target.value })} style={{ padding: '9px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
<input placeholder="Legal Ground or Topic" value={manualCase.topic_or_ground} onChange={(e) => setManualCase({ ...manualCase, topic_or_ground: e.target.value })} required style={{ padding: '9px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />

<input placeholder="Optional Judgment PDF Link (https://...)" value={manualCase.pdf_url} onChange={(e) => setManualCase({ ...manualCase, pdf_url: e.target.value })} style={{ width: '100%', boxSizing: 'border-box', padding: '9px', borderRadius: '6px', border: '1px solid #cbd5e1', marginBottom: '10px' }} />
<textarea placeholder="Judgment Headnotes, Ratio Decidendi, or Full Text..." value={manualCase.full_text} onChange={(e) => setManualCase({ ...manualCase, full_text: e.target.value })} rows={4} style={{ width: '100%', boxSizing: 'border-box', padding: '9px', borderRadius: '6px', border: '1px solid #cbd5e1', marginBottom: '10px' }} />
<button type="submit" style={{ padding: '9px 18px', background: '#b45309', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>
Save Case Permanently


) : (
<details style={{ marginBottom: '24px', background: '#fff', padding: '14px 18px', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
<summary style={{ cursor: 'pointer', fontWeight: 'bold', color: '#0f172a', fontSize: '14px' }}>
Admin Login (Authorized Access to Add or Auto-Search Case Law)

<form onSubmit={handleLogin} style={{ marginTop: '12px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
<input type="email" placeholder="Admin Email" value={email} onChange={(e) => setEmail(e.target.value)} required style={{ padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
<input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required style={{ padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
<button type="submit" style={{ padding: '8px 18px', background: '#0f172a', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>
Sign In



)}
{/* OFFLINE CASE LIST */}
{filteredCases.length === 0 ? (
<div style={{ background: '#fff', padding: '40px 20px', textAlign: 'center', borderRadius: '10px', border: '1px dashed #cbd5e1', color: '#64748b' }}>
No matching judgments found in offline storage.
Log in as Admin to add case law manually or run an automated online search.
) : (
filteredCases.map((c) => {
const isExpanded = expandedId === c.id;
return (
<article key={c.id} style={{ background: '#fff', border: '1px solid #e2e8f0', borderLeft: '4px solid #0f172a', borderRadius: '8px', padding: '18px', marginBottom: '14px', boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>

<span style={{ display: 'inline-block', background: '#fef3c7', color: '#92400e', fontSize: '12px', fontWeight: 'bold', padding: '3px 8px', borderRadius: '4px', marginBottom: '6px' }}>
{c.id}

<h3 style={{ margin: '0 0 6px', fontSize: '18px', color: '#0f172a' }}>{c.title}

<div style={{ display: 'flex', gap: '8px' }}>
{c.pdf_url && (
<a href={c.pdf_url} target="_blank" rel="noopener noreferrer" style={{ padding: '6px 12px', background: '#1e40af', color: '#fff', textDecoration: 'none', borderRadius: '5px', fontSize: '12px', fontWeight: 'bold' }}>
View PDF ↗

)}
{user && (
<button onClick={() => handleDeleteCase(c.id)} style={{ padding: '6px 10px', background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: '5px', fontSize: '12px', cursor: 'pointer' }}>
Delete

)}

{c.court || 'N/A'}  |  Topic / Ground: {c.topic_or_ground || 'General'}
{c.full_text && (
<div style={{ background: '#f8fafc', padding: '12px', borderRadius: '6px', fontSize: '14px', lineHeight: '1.6', color: '#334155', whiteSpace: 'pre-wrap' }}>
{isExpanded || c.full_text.length <= 350 ? c.full_text : c.full_text.slice(0, 350) + '...'}
{c.full_text.length > 350 && (
<button
onClick={() => setExpandedId(isExpanded ? null : c.id)}
style={{ display: 'block', marginTop: '8px', background: 'none', border: 'none', color: '#b45309', fontWeight: 'bold', cursor: 'pointer', padding: 0 }}
>
{isExpanded ? '▲ Show Less' : '▼ Read Full Judgment'}

)}

)}

);
})
)}


);
}