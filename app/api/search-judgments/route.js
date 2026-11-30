import { NextResponse } from 'next/server';

export async function POST(request) {
  try {
    const body = await request.json();
    const q = (body.query || '').trim();
    if (!q) {
      return NextResponse.json({ cases: [], message: 'Search query cannot be empty.' }, { status: 400 });
    }

    const cases = [];
    const seen = new Set();

    const endpoints = [
      'https://huggingface.co' + encodeURIComponent(q) + '&length=6',
      'https://huggingface.co' + encodeURIComponent('"text" ILIKE \'%' + q.replace(/'/g, '') + '%\'') + '&length=6'
    ];

    for (const url of endpoints) {
      if (cases.length) break;
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const data = await res.json();
        const rows = data.rows || [];

        for (const item of rows) {
          const row = item.row || {};
          const fullText = String(row.text || '').trim();
          if (!fullText) continue;

          const citObj = row.citation_number || row.case_details || {};
          const rawId = typeof citObj === 'object' ? (citObj.id || '') : String(citObj || '');
          const cleanId = rawId.replace('.pdf', '').replace('_', '/').trim() || ('SCP-' + Math.abs(fullText.length + cases.length));

          if (seen.has(cleanId)) continue;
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
      } catch (err) {}
    }

    if (!cases.length) {
      return NextResponse.json({
        cases: [],
        message: 'No judgments matched "' + q + '". Try keywords like Bail, Pre-emption, Rent, Murder, or Constitution.'
      });
    }

    return NextResponse.json({ cases });
  } catch (err) {
    return NextResponse.json({ cases: [], message: 'Search error: ' + err.message }, { status: 500 });
  }
}