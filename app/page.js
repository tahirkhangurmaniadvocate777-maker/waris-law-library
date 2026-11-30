'use client';
import { useState, useEffect } from 'react';
import { db, supabase, syncOfflineLibrary } from '../lib/db';

export default function CaseLawLibrary() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [offlineQuery, setOfflineQuery] = useState('');
  const [savedCases, setSavedCases] = useState([]);
  const [onlineQuery, setOnlineQuery] = useState('');
  const [searchType, setSearchType] = useState('topic');
  const [loading, setLoading] = useState(false);
  const [manualCase, setManualCase] = useState({ id: '', title: '', topic_or_ground: '', full_text: '' });

  useEffect(() => {
    syncOfflineLibrary().then(loadLocalCases);
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
  }, []);

  async function loadLocalCases() {
    const all = await db.cases.toArray();
    setSavedCases(all);
  }

  const filteredCases = savedCases.filter((c) => {
    const q = offlineQuery.toLowerCase();
    return (
      c.id?.toLowerCase().includes(q) ||
      c.title?.toLowerCase().includes(q) ||
      c.topic_or_ground?.toLowerCase().includes(q) ||
      c.full_text?.toLowerCase().includes(q)
    );
  });

  async function handleLogin(e) {
    e.preventDefault();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) alert('Login failed: ' + error.message);
    else setUser(data.user);
  }

  async function saveCasesEverywhere(casesList) {
    await db.cases.bulkPut(casesList);
    await supabase.from('cases').upsert(casesList);
    await loadLocalCases();
  }

  async function handleAutoSearch(e) {
    e.preventDefault();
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
        alert(`Saved ${data.cases.length} new judgments permanently!`);
      } else {
        alert('No new judgments found.');
      }
    } catch (err) {
      alert('Error connecting to Python scraper API.');
    }
    setLoading(false);
  }

  async function handleManualAdd(e) {
    e.preventDefault();
    const newEntry = { ...manualCase, court: 'Manual Entry', saved_at: new Date().toISOString() };
    await saveCasesEverywhere([newEntry]);
    setManualCase({ id: '', title: '', topic_or_ground: '', full_text: '' });
    alert('Case law added permanently!');
  }

  return (
    <main style={{ maxWidth: '900px', margin: '0 auto', padding: '20px', fontFamily: 'system-ui, sans-serif' }}>
      <h1>Waris Law Firm — Offline Case Law Library</h1>

      <section style={{ marginBottom: '25px' }}>
        <input
          type="text"
          placeholder="Search offline library by Case ID, Title, Ground, Topic, or Text..."
          value={offlineQuery}
          onChange={(e) => setOfflineQuery(e.target.value)}
          style={{ width: '100%', padding: '12px', fontSize: '16px', borderRadius: '6px', border: '1px solid #ccc' }}
        />
        <p><small>Showing {filteredCases.length} permanently saved offline judgments</small></p>
      </section>

      {user ? (
        <section style={{ background: '#fff', border: '2px solid #111', padding: '20px', marginBottom: '30px', borderRadius: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0 }}>Admin Panel</h2>
            <button onClick={() => { supabase.auth.signOut(); setUser(null); }}>Logout</button>
          </div>

          <form onSubmit={handleAutoSearch} style={{ marginTop: '15px', marginBottom: '25px' }}>
            <h3>1. Automated Online Judgment Search</h3>
            <select value={searchType} onChange={(e) => setSearchType(e.target.value)} style={{ padding: '8px' }}>
              <option value="identification">Case Identification</option>
              <option value="ground">Legal Ground</option>
              <option value="topic">Topic</option>
            </select>
            <input
              type="text"
              placeholder="Enter ID, Ground, or Topic..."
              value={onlineQuery}
              onChange={(e) => setOnlineQuery(e.target.value)}
              required
              style={{ padding: '8px', margin: '0 10px', width: '45%' }}
            />
            <button type="submit" disabled={loading} style={{ padding: '8px 16px', cursor: 'pointer' }}>
              {loading ? 'Searching...' : 'Search & Save Offline'}
            </button>
          </form>

          <form onSubmit={handleManualAdd}>
            <h3>2. Manually Add Case Law / Ground</h3>
            <input placeholder="Citation / Case ID" value={manualCase.id} onChange={(e) => setManualCase({ ...manualCase, id: e.target.value })} required style={{ display: 'block', width: '100%', marginBottom: '8px', padding: '8px' }} />
            <input placeholder="Case Title" value={manualCase.title} onChange={(e) => setManualCase({ ...manualCase, title: e.target.value })} required style={{ display: 'block', width: '100%', marginBottom: '8px', padding: '8px' }} />
            <input placeholder="Ground or Topic" value={manualCase.topic_or_ground} onChange={(e) => setManualCase({ ...manualCase, topic_or_ground: e.target.value })} required style={{ display: 'block', width: '100%', marginBottom: '8px', padding: '8px' }} />
            <textarea placeholder="Judgment Summary / Full Text" value={manualCase.full_text} onChange={(e) => setManualCase({ ...manualCase, full_text: e.target.value })} rows={4} style={{ display: 'block', width: '100%', marginBottom: '8px', padding: '8px' }} />
            <button type="submit" style={{ padding: '8px 16px', cursor: 'pointer' }}>Save Manually</button>
          </form>
        </section>
      ) : (
        <details style={{ marginBottom: '25px', background: '#fff', padding: '12px', borderRadius: '6px', border: '1px solid #ddd' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>Admin Login (To Add or Auto-Search Cases)</summary>
          <form onSubmit={handleLogin} style={{ marginTop: '10px' }}>
            <input type="email" placeholder="Admin Email" value={email} onChange={(e) => setEmail(e.target.value)} required style={{ padding: '6px' }} />
            <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required style={{ margin: '0 8px', padding: '6px' }} />
            <button type="submit" style={{ padding: '6px 14px' }}>Login</button>
          </form>
        </details>
      )}

      <section>
        {filteredCases.map((c) => (
          <div key={c.id} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: '6px', padding: '15px', marginBottom: '12px' }}>
            <h3 style={{ marginTop: 0 }}>{c.id} — {c.title}</h3>
            <p><small><strong>Topic/Ground:</strong> {c.topic_or_ground} | <strong>Court:</strong> {c.court}</small></p>
            <p>{c.full_text ? c.full_text.slice(0, 350) + '...' : 'No text preview available.'}</p>
          </div>
        ))}
      </section>
    </main>
  );
}