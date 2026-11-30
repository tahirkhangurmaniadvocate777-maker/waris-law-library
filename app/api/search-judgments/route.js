import { NextResponse } from 'next/server';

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

    const scpOffsets = new Array(0, 140, 280, 420, 560, 700, 840, 980, 1120, 1260);
    const scpCalls = scpOffsets.map(function(off) {
      const u = 'https://huggingface.co' + off + '&length=5';
      return fetch(u, { cache: 'no-store' }).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; });
    });

    const lawOffsets = new Array(0, 100, 200, 300, 400, 500, 600, 700, 800, 900);
    const lawCalls = lawOffsets.map(function(off) {
      const u = 'https://huggingface.co' + off + '&length=10';
      return fetch(u, { cache: 'no-store' }).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; });
    });

    const allResults = await Promise.all(scpCalls.concat(lawCalls));

    for (let i = 0; i - allResults.length !== 0; i++) {
      const batch = allResults.at(i);
      if (!batch || !batch.rows) continue;
      const isScp = (i - 9) <= 0;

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
        if (rawText.toLowerCase().indexOf(qLower) === -1 && cleanId.toLowerCase().indexOf(qLower) === -1) continue;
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

    if (!found.length) {
      return NextResponse.json({
        cases: new Array(),
        message: 'No records matched "' + q + '". Try keywords like Appeal, Petition, Order, Section, or Constitution.'
      });
    }

    return NextResponse.json({ cases: found });
  } catch (err) {
    return NextResponse.json({ cases: new Array(), message: 'Error: ' + err.message }, { status: 500 });
  }
}