import { NextResponse } from 'next/server';

export async function POST(request) {
  try {
    const body = await request.json();
    const q = (body.query || '').trim();
    if (!q) {
      return NextResponse.json({ cases: [], message: 'Search query cannot be empty.' }, { status: 400 });
    }

    const qLower = q.toLowerCase();
    const cases = [];
    const seen = new Set();

    // Fetch batches of Supreme Court of Pakistan judgments in parallel (1,414 full-text judgments)
    const offsets = [0, 100, 200, 300, 400, 500, 600];
    const requests = offsets.map((offset) => {
      const url =
        'https://huggingface.co' +
        '&config=default&split=train&offset=' + offset + '&length=100';
      return fetch(url, {
        headers: { 'User-Agent': 'WarisLawLibrary/1.0' },
        cache: 'no-store'
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    });

    const batches = await Promise.all(requests);

    for (const batch of batches) {
      if (!batch || !batch.rows) continue;
      for (const item of batch.rows) {
        if (cases.length >= 8) break;
        const row = item.row || {};
        const fullText = String(row.text || '').trim();
        if (!fullText) continue;

        const citObj = row.citation_number || row.case_details || {};
        const rawId = typeof citObj === 'object' ? (citObj.id || '') : String(citObj || '');
        const cleanId = rawId.replace('.pdf', '').replace('_', '/').trim() || ('SCP-' + item.row_idx);

        if (seen.has(cleanId)) continue;

        const matchesQuery =
          fullText.toLowerCase().includes(qLower) ||
          cleanId.toLowerCase().includes(qLower);

        if (!matchesQuery) continue;
        seen.add(cleanId);

        const lines = fullText.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 6);
        const title = lines.join(' | ').slice(0, 150) || cleanId;

        cases.push({
          id: cleanId,
          title: title,
          court: 'Supreme Court of Pakistan',
          topic_or_ground: q,
          full_text: fullText.slice(0, 45000),
          pdf_url: (typeof citObj === 'object' && citObj.url) ? citObj.url : '',
          saved_at: new Date().toISOString()
        });
      }
      if (cases.length >= 8) break;
    }

    if (!cases.length) {
      return NextResponse.json({
        cases: [],
        message: 'No judgments matched "' + q + '" in the scanned batch. Try keywords like Bail, Appeal, Petition, Service, or Constitution.'
      });
    }

    return NextResponse.json({ cases });
  } catch (err) {
    return NextResponse.json({ cases: [], message: 'Search error: ' + err.message }, { status: 500 });
  }
}