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
  const [regForm, setRegForm] = useState({ case_no: '', parties: '', court_name: 'District & Sessions Court, DG Khan', next_date: '', stage: 'Arguments / Evidence', linked_citation: '', notes: '' });
  const [onlineQ, setOnlineQ] = useState('');
  const [searchType, setSearchType] = useState('topic');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [manual, setManual] = useState({ id: '', title: '', court: 'Supreme Court of Pakistan', topic_or_ground: '', pdf_url: '', full_text: '' });
  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) { navigator.serviceWorker.getRegistrations().then((rs) => { for (const r of rs) r.unregister(); }); }
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const on = () => setIsOnline(true); const off = () => setIsOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    syncOfflineLibrary().then(loadLocal);
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  async function loadLocal() {
    const all = await db.cases.toArray(); setCases(all);
    if (all.length && !selectedId) setSelectedId(all[0].id);
    if (db.register) { const regs = await db.register.toArray(); regs.sort((a, b) => (a.next_date || '9999').localeCompare(b.next_date || '9999')); setRegList(regs); }
  }
  const courts = useMemo(() => ['ALL', ...Array.from(new Set(cases.map((c) => c.court).filter(Boolean)))], [cases]);
  const filtered = useMemo(() => { const q = query.toLowerCase(); return cases.filter((c) => (courtFilter === 'ALL' || c.court === courtFilter) && (journal === 'ALL' || (c.id || '').toUpperCase().includes(journal)) && (!q || (c.id || '').toLowerCase().includes(q) || (c.title || '').toLowerCase().includes(q) || (c.topic_or_ground || '').toLowerCase().includes(q) || (c.full_text || '').toLowerCase().includes(q))); }, [cases, courtFilter, journal, query]);
  const active = useMemo(() => filtered.find((c) => c.id === selectedId) || filtered[0] || null, [filtered, selectedId]);
  const filteredReg = useMemo(() => { const q = regQuery.toLowerCase(); return regList.filter((r) => !q || (r.case_no || '').toLowerCase().includes(q) || (r.parties || '').toLowerCase().includes(q) || (r.court_name || '').toLowerCase().includes(q) || (r.linked_citation || '').toLowerCase().includes(q) || (r.notes || '').toLowerCase().includes(q)); }, [regList, regQuery]);
