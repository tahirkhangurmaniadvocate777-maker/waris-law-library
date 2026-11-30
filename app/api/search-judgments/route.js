import { NextResponse } from 'next/server';
import https from 'node:https';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36';

function nodeGetJson(uObj) {
  return new Promise(function(resolve) {
    const req = https.get(
      uObj.toString(),
      {
        family: 4,
        rejectUnauthorized: false,
        timeout: 12000,
        headers: { 'User-Agent': UA, 'Accept': 'application/json' }
      },
      function(res) {
        if (res.statusCode !== 200) {
          res.resume();
          resolve({ ok: false, status: res.statusCode });
          return;
        }
        const chunks = new Array();
        res.on('data', function(c) { chunks.push(c); });
        res.on('end', function() {
          try {
            resolve({ ok: true, data: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
          } catch (e) {
            resolve({ ok: false, status: 'JSONErr' });
          }
        });
      }
    );
    req.on('timeout', function() { req.destroy(); resolve({ ok: false, status: 'Timeout' }); });
    req.on('error', function(e) { resolve({ ok: false, status: e.message }); });
  });
}

function extractText(row) {
  const parts = new Array();
  if (!row || typeof row !== 'object') return '';
  for (const val of Object.values(row)) {
    if (typeof val === 'string' && val.trim()) parts.push(val.trim());
    else if (val && typeof val === 'object' && !Array.isArray(val)) {
      for (const sv of Object.values(val)) {
        if (typeof sv === 'string' && sv.trim()) parts.push(sv.trim());
      }
    }
  }
  return parts.join('\n');
}

export async function POST(request) {
  try {
    const body = await request.json();
    const q = (body.query || '').trim();
    if (!q) {
      return NextResponse.json({ cases: new Array(), message: 'Search query cannot be empty.' }, { status: 400 });
    }

    const qLower = q.toLowerCase();
    const found = new Array();
    const seen = new Set();
    let okBatches = 0;

    // Fetch lightweight /rows slices across Pakistan Federal Laws & Supreme Court Judgments
    const lawOffsets = new Array(0, 100, 200, 300, 400, 500, 600, 700, 800, 900);
    const scpOffsets = new Array(0, 150, 300, 450, 600, 750, 900, 1050, 1200, 1350);

    const calls = new Array();
    for (const off of lawOffsets) {
      const u = new URL('https://example.com');
      u.hostname = 'datasets-server.huggingface.co';
      u.pathname = '/rows';
      u.searchParams.set('dataset', 'AyeshaJadoon/Pakistan_Laws_Dataset');
      u.searchParams.set('config', 'default');
      u.searchParams.set('split', 'train');
      u.searchParams.set('offset', String(off));
      u.searchParams.set('length', '15');
      calls.push(nodeGetJson(u).then(function(r) { return { type: 'LAW', res: r }; }));
    }

    for (const off of scpOffsets) {
      const u = new URL('https://example.com');
      u.hostname = 'datasets-server.huggingface.co';
      u.pathname = '/rows';
      u.searchParams.set('dataset', 'Ibtehaj10/supreme-court-of-pak-judgments');
      u.searchParams.set('config', 'default');
      u.searchParams.set('split', 'train');
      u.searchParams.set('offset', String(off));
      u.searchParams.set('length', '3');
      calls.push(nodeGetJson(u).then(function(r) { return { type: 'SCP', res: r }; }));
    }

    const responses = await Promise.all(calls);
    for (const itemWrap of responses) {
      if (!itemWrap.res || !itemWrap.res.ok || !itemWrap.res.data) continue;
      okBatches++;
      const rows = itemWrap.res.data.rows || new Array();
      for (const item of rows) {
        if ((found.length - 12) >= 0) break;
        const row = item.row || {};
        const text = extractText(row);
        if (!text || text.toLowerCase().indexOf(qLower) === -1) continue;

        const citObj = row.citation_number || row.case_details || {};
        const rawId = typeof citObj === 'object' ? (citObj.id || '') : String(citObj || '');
        const cleanId = rawId
          ? rawId.replace('.pdf', '').replace('_', '/').trim()
          : (itemWrap.type === 'SCP' ? ('SCP-' + item.row_idx) : ('PAK-LAW-' + item.row_idx));

        if (seen.has(cleanId)) continue;
        seen.add(cleanId);

        const lines = text.split('\n').map(function(l) { return l.trim(); }).filter(Boolean).slice(0, 4);
        found.push({
          id: cleanId,
          title: (lines.join(' | ') || cleanId).slice(0, 150),
          court: itemWrap.type === 'SCP' ? 'Supreme Court of Pakistan' : 'Pakistan Federal Statute / Code',
          topic_or_ground: q,
          full_text: text.slice(0, 45000),
          pdf_url: (typeof citObj === 'object' && citObj.url) ? citObj.url : '',
          saved_at: new Date().toISOString()
        });
      }
    }

    return NextResponse.json({
      cases: found,
      message: found.length
        ? 'v10.0 Found ' + found.length + ' records across ' + okBatches + ' live slices.'
        : 'v10.0 0 matches for "' + q + '" (Batches OK: ' + okBatches + '/20). Try "Section", "Order", "Appeal", or run pls_agent.py locally for PLD.'
    });
  } catch (err) {
    return NextResponse.json({ cases: new Array(), message: 'v10.0 Error: ' + err.message }, { status: 500 });
  }
}