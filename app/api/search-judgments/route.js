import { NextResponse } from 'next/server';

function extractStrings(obj) {
  const out = new Array();
  if (!obj || typeof obj !== 'object') return '';
  for (const v of Object.values(obj)) {
    if (typeof v === 'string' && v.trim()) {
      out.push(v.trim());
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const sv of Object.values(v)) {
        if (typeof sv === 'string' && sv.trim()) out.push(sv.trim());
      }
    }
  }
  return out.join('\n');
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
    const diag = new Array();

    // Source A: Full-text indexed search on Pakistan Laws & Codes (compact rows, never truncated)
    try {
      const lawSearchUrl =
        'https://huggingface.co' +
        '&config=default&split=train&query=' + encodeURIComponent(q) + '&length=8';
      const res = await fetch(lawSearchUrl, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const rows = data.rows || new Array();
        diag.push('LawsIndex:' + rows.length);
        for (const item of rows) {
          const row = item.row || {};
          const text = extractStrings(row);
          if (!text) continue;
          const id = 'PAK-STATUTE-' + item.row_idx;
          if (seen.has(id)) continue;
          seen.add(id);
          const lines = text.split('\n').map(function(l) { return l.trim(); }).filter(Boolean).slice(0, 3);
          found.push({
            id: id,
            title: (lines.join(' | ') || id).slice(0, 150),
            court: 'Pakistan Federal Statute / Code',
            topic_or_ground: q,
            full_text: text.slice(0, 45000),
            pdf_url: '',
            saved_at: new Date().toISOString()
          });
        }
      } else {
        diag.push('LawsIndex:HTTP' + res.status);
      }
    } catch (e) {
      diag.push('LawsIndex:Err');
    }

    // Source B: Scan Pakistan Laws slices directly if index returned fewer than 4
    if (found.length - 4 !== 0 && (found.length - 3 <= 0)) {
      const offsets = new Array(0, 120, 240, 360, 480, 600, 720, 840);
      const calls = offsets.map(function(off) {
        const u = 'https://huggingface.co' + off + '&length=25';
        return fetch(u, { cache: 'no-store' }).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; });
      });
      const batches = await Promise.all(calls);
      let scanned = 0;
      for (const b of batches) {
        if (!b || !b.rows) continue;
        for (const item of b.rows) {
          scanned++;
          if ((found.length - 8) >= 0) break;
          const text = extractStrings(item.row || {});
          if (!text || text.toLowerCase().indexOf(qLower) === -1) continue;
          const id = 'PAK-STATUTE-' + item.row_idx;
          if (seen.has(id)) continue;
          seen.add(id);
          const lines = text.split('\n').map(function(l) { return l.trim(); }).filter(Boolean).slice(0, 3);
          found.push({
            id: id,
            title: (lines.join(' | ') || id).slice(0, 150),
            court: 'Pakistan Federal Statute / Code',
            topic_or_ground: q,
            full_text: text.slice(0, 45000),
            pdf_url: '',
            saved_at: new Date().toISOString()
          });
        }
      }
      diag.push('Scanned:' + scanned);
    }

    // Source C: Supreme Court of Pakistan Judgments (extract citation & header metadata)
    try {
      const scpOffsets = new Array(0, 200, 400, 600, 800, 1000, 1200);
      const scpCalls = scpOffsets.map(function(off) {
        const u = 'https://huggingface.co' + off + '&length=10';
        return fetch(u, { cache: 'no-store' }).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; });
      });
      const scpBatches = await Promise.all(scpCalls);
      let scpMatched = 0;
      for (const b of scpBatches) {
        if (!b || !b.rows) continue;
        for (const item of b.rows) {
          if ((found.length - 12) >= 0) break;
          const row = item.row || {};
          const text = extractStrings(row);
          if (!text || text.toLowerCase().indexOf(qLower) === -1) continue;
          const citObj = row.citation_number || row.case_details || {};
          const rawId = typeof citObj === 'object' ? (citObj.id || '') : String(citObj || '');
          const cleanId = rawId ? rawId.replace('.pdf', '').replace('_', '/').trim() : ('SCP-' + item.row_idx);
          if (seen.has(cleanId)) continue;
          seen.add(cleanId);
          scpMatched++;
          const lines = text.split('\n').map(function(l) { return l.trim(); }).filter(Boolean).slice(0, 5);
          found.push({
            id: cleanId,
            title: (lines.join(' | ') || cleanId).slice(0, 150),
            court: 'Supreme Court of Pakistan',
            topic_or_ground: q,
            full_text: text.slice(0, 45000),
            pdf_url: (typeof citObj === 'object' && citObj.url) ? citObj.url : '',
            saved_at: new Date().toISOString()
          });
        }
      }
      diag.push('SCP:' + scpMatched);
    } catch (e) {}

    return NextResponse.json({
      cases: found,
      message: found.length
        ? 'v6.0 Found ' + found.length + ' records (' + diag.join(', ') + ').'
        : 'v6.0 0 matches for "' + q + '" (' + diag.join(', ') + ').'
    });
  } catch (err) {
    return NextResponse.json({ cases: new Array(), message: 'v6.0 Error: ' + err.message }, { status: 500 });
  }
}