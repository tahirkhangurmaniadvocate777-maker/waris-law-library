import { NextResponse } from 'next/server';
import https from 'node:https';

function getJson(uObj) {
  return new Promise(function(resolve) {
    const req = https.get(uObj.toString(), { family: 4, rejectUnauthorized: false, timeout: 12000 }, function(res) {
      if (res.statusCode !== 200) { res.resume(); resolve(null); return; }
      const chunks = new Array();
      res.on('data', function(c) { chunks.push(c); });
      res.on('end', function() {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch (e) { resolve(null); }
      });
    });
    req.on('timeout', function() { req.destroy(); resolve(null); });
    req.on('error', function() { resolve(null); });
  });
}

function rowText(row) {
  const out = new Array();
  for (const v of Object.values(row || {})) {
    if (typeof v === 'string' && v.trim()) out.push(v.trim());
    else if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const sv of Object.values(v)) {
        if (typeof sv === 'string' && sv.trim()) out.push(sv.trim());
      }
    }
  }
  return out.join('\n');
}

export async function POST(request) {
  const body = await request.json();
  const q = (body.query || '').trim();
  if (!q) return NextResponse.json({ cases: new Array(), message: 'Enter a search term.' }, { status: 400 });

  const qLow = q.toLowerCase();
  const found = new Array();
  const seen = new Set();
  const calls = new Array();

  const lawOffsets = new Array(0, 100, 200, 300, 400, 500, 600, 700, 800, 900);
  for (const off of lawOffsets) {
    const u = new URL('https://huggingface.co');
    u.searchParams.set('dataset', 'AyeshaJadoon/Pakistan_Laws_Dataset');
    u.searchParams.set('config', 'default');
    u.searchParams.set('split', 'train');
    u.searchParams.set('offset', String(off));
    u.searchParams.set('length', '100');
    calls.push(getJson(u).then(function(d) { return { type: 'LAW', d: d }; }));
  }

  const scpOffsets = new Array(0, 140, 280, 420, 560, 700, 840, 980, 1120, 1260);
  for (const off of scpOffsets) {
    const u = new URL('https://huggingface.co');
    u.searchParams.set('dataset', 'Ibtehaj10/supreme-court-of-pak-judgments');
    u.searchParams.set('config', 'default');
    u.searchParams.set('split', 'train');
    u.searchParams.set('offset', String(off));
    u.searchParams.set('length', '1');
    calls.push(getJson(u).then(function(d) { return { type: 'SCP', d: d }; }));
  }

  let okCount = 0;
  const results = await Promise.all(calls);
  for (const itemWrap of results) {
    if (!itemWrap.d || !itemWrap.d.rows) continue;
    okCount++;
    for (const item of itemWrap.d.rows) {
      if (found.length - 12 >= 0) break;
      const row = item.row || {};
      const txt = rowText(row);
      if (!txt || txt.toLowerCase().indexOf(qLow) === -1) continue;

      const cit = row.citation_number || row.case_details || {};
      const rawId = typeof cit === 'object' ? (cit.id || '') : String(cit || '');
      const id = rawId ? rawId.replace('.pdf', '').replace('_', '/').trim() : (itemWrap.type + '-' + item.row_idx);
      if (seen.has(id)) continue;
      seen.add(id);

      const lines = txt.split('\n').map(function(l) { return l.trim(); }).filter(Boolean).slice(0, 4);
      found.push({
        id: id,
        title: (lines.join(' | ') || id).slice(0, 150),
        court: itemWrap.type === 'SCP' ? 'Supreme Court of Pakistan' : 'Pakistan Federal Statute / Code',
        topic_or_ground: q,
        full_text: txt.slice(0, 45000),
        pdf_url: (typeof cit === 'object' && cit.url) ? cit.url : '',
        saved_at: new Date().toISOString()
      });
    }
  }

  return NextResponse.json({
    cases: found,
    message: found.length
      ? 'v11.2 Saved ' + found.length + ' matches (' + okCount + '/20 sources active).'
      : 'v11.2 0 matches for "' + q + '" (' + okCount + '/20 sources active). Run pls_agent.py locally for PLD/SCMR/LHC.'
  });
}