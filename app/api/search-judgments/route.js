import { NextResponse } from 'next/server';

export async function POST(request) {
  try {
    const body = await request.json();
    const q = (body.query || '').trim();
    if (!q) {
      return NextResponse.json({ cases: new Array(), message: 'Search query cannot be empty.' }, { status: 400 });
    }

    const qLower = q.toLowerCase();
    const cases = new Array();
    const seen = new Set();
    let statusLog = '';

    const offsets = new Array(0, 15, 30, 45, 60, 75, 90, 105);
    const requests = offsets.map(function(offset) {
      const url =
        'https://huggingface.co' +
        '&config=default&split=train&offset=' + offset + '&length=15';
      return fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        cache: 'no-store'
      })
        .then(function(r) {
          if (!r.ok) {
            statusLog = 'HTTP ' + r.status;
            return null;
          }
          return r.json();
        })
        .catch(function(e) {
          statusLog = e.message;
          return null;
        });
    });

    const batches = await Promise.all(requests);

    for (const batch of batches) {
      if (!batch || !batch.rows) continue;
      for (const item of batch.rows) {
        if (cases.length - 6 >= 0) break;
        const row = item.row || {};
        const fullText = String(row.text || '').trim();
        if (!fullText) continue;

        const citObj = row.citation_number || row.case_details || {};
        const rawId = typeof citObj === 'object' ? (citObj.id || '') : String(citObj || '');
        const cleanId = rawId.replace('.pdf', '').replace('_', '/').trim() || ('SCP-' + item.row_idx);

        if (seen.has(cleanId)) continue;

        const matchesQuery =
          fullText.toLowerCase().indexOf(qLower) !== -1 ||
          cleanId.toLowerCase().indexOf(qLower) !== -1;

        if (!matchesQuery) continue;
        seen.add(cleanId);

        const lines = fullText.split('\n').map(function(l) { return l.trim(); }).filter(Boolean).slice(0, 6);
        const title = lines.join(' | ').slice(0, 150) || cleanId;

        cases.push({
          id: cleanId,
          title: title,
          court: 'Supreme Court of Pakistan',
          topic_or_ground: q,
          full_text: fullText.slice(0, 35000),
          pdf_url: (typeof citObj === 'object' && citObj.url) ? citObj.url : '',
          saved_at: new Date().toISOString()
        });
      }
    }

    if (cases.length === 0) {
      return NextResponse.json({
        cases: new Array(),
        message: '0 matches found for "' + q + '" (Status: ' + (statusLog || 'OK - scanned 120 judgments') + '). Try "Appeal", "Petition", or "Constitution".'
      });
    }

    return NextResponse.json({ cases: cases });
  } catch (err) {
    return NextResponse.json({ cases: new Array(), message: 'Server error: ' + err.message }, { status: 500 });
  }
}