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

    // 1. Search Open Supreme Court of Pakistan Full-Text Judgments Dataset
    try {
      const hfUrl =
        'https://huggingface.co' +
        '&config=default&split=train&query=' + encodeURIComponent(q) + '&length=5';
      const hfRes = await fetch(hfUrl, { cache: 'no-store' });
      if (hfRes.ok) {
        const hfData = await hfRes.json();
        const rows = hfData.rows || [];
        for (const item of rows) {
          const row = item.row || {};
          const fullText = (row.text || '').trim();
          if (!fullText) continue;

          const rawCit = String(row.citation_number || '').replace('.pdf', '').trim();
          const lines = fullText.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 6);
          const title = lines.join(' | ').slice(0, 150) || rawCit || 'Supreme Court Judgment';
          const caseId = rawCit || ('SCP-' + Math.abs(fullText.length + cases.length));

          if (!seen.has(caseId)) {
            seen.add(caseId);
            cases.push({
              id: caseId,
              title: title,
              court: 'Supreme Court of Pakistan',
              topic_or_ground: q,
              full_text: fullText.slice(0, 45000),
              pdf_url: '',
              saved_at: new Date().toISOString()
            });
          }
        }
      }
    } catch (e) {}

    // 2. Search Pak Legal Database (SCMR, PLD, LHC, MLD, YLR, CLC citations & headnotes)
    try {
      const pldUrl = 'https://paklegaldatabase.com' + encodeURIComponent(q);
      const pldRes = await fetch(pldUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        cache: 'no-store'
      });
      if (pldRes.ok) {
        const html = await pldRes.text();
        const plain = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        const citRegex = /([0-9]{4}\s+(?:PLD|SCMR|LHC|SCP|CLC|PCrLJ|PTD|PLC|CLD|YLR|MLD|PLJ|GBLR)\s+[0-9]+)/gi;
        let match;
        while ((match = citRegex.exec(plain)) !== null && cases.length < 10) {
          const cit = match[1].toUpperCase();
          if (seen.has(cit)) continue;
          seen.add(cit);
          const start = Math.max(0, match.index - 120);
          const snippet = plain.slice(start, start + 600).trim();
          cases.push({
            id: cit,
            title: cit + ' - ' + snippet.slice(0, 110),
            court: snippet.includes('Lahore High Court') ? 'Lahore High Court' : 'Supreme Court / High Court (Pakistan)',
            topic_or_ground: q,
            full_text: snippet,
            pdf_url: pldUrl,
            saved_at: new Date().toISOString()
          });
        }
      }
    } catch (e) {}

    if (cases.length === 0) {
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