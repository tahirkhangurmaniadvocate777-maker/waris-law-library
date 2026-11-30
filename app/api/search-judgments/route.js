import { NextResponse } from 'next/server';

function extractRowStrings(row) {
  const parts = new Array();
  if (!row || typeof row !== 'object') return '';
  for (const val of Object.values(row)) {
    if (typeof val === 'string' && val.trim()) {
      parts.push(val.trim());
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      for (const subVal of Object.values(val)) {
        if (typeof subVal === 'string' && subVal.trim()) {
          parts.push(subVal.trim());
        }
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

    // 1. Small 2-row slices across all 1,414 Supreme Court Judgments (avoids 1MB truncation)
    const scpOffsets = new Array(
      0, 60, 120, 180, 240, 300, 360, 420, 480, 540,
      600, 660, 720, 780, 840, 900, 960, 1020, 1080, 1140,
      1200, 1260, 1320, 1380
    );
    const scpCalls = scpOffsets.map(function(off) {
      const u = 'https://huggingface.co' + off + '&length=2';
      return fetch(u, { cache: 'no-store' })
        .then(function(r) { return r.ok ? r.json() : null; })
        .catch(function() { return null; });
    });

    // 2. Scan Pakistan Federal Statutes & Codes (CrPC, PPC, CPC, Constitution)
    const lawOffsets = new Array(0, 80, 160, 240, 320, 400, 480, 560, 640, 720, 800, 880);
    const lawCalls = lawOffsets.map(function(off) {
      const u = 'https://huggingface.co' + off + '&length=15';
      return fetch(u, { cache: 'no-store' })
        .then(function(r) { return r.ok ? r.json() : null; })
        .catch(function() { return null; });
    });

    const scpBatches = await Promise.all(scpCalls);
    for (const batch of scpBatches) {
      if (!batch || !batch.rows) continue;
      for (const item of batch.rows) {
        if ((found.length - 8) >= 0) break;
        const row = item.row || {};
        const fullText = extractRowStrings(row);
        if (!fullText) continue;

        const citObj = row.citation_number || row.case_details || {};
        const rawId = typeof citObj === 'object' ? (citObj.id || '') : String(citObj || '');
        const cleanId = rawId
          ? rawId.replace('.pdf', '').replace('_', '/').trim()
          : ('SCP-' + item.row_idx);

        if (seen.has(cleanId)) continue;
        if (fullText.toLowerCase().indexOf(qLower) === -1) continue;
        seen.add(cleanId);

        const lines = fullText.split('\n').map(function(l) { return l.trim(); }).filter(Boolean).slice(0, 5);
        const title = lines.join(' | ').slice(0, 150) || cleanId;

        found.push({
          id: cleanId,
          title: title,
          court: 'Supreme Court of Pakistan',
          topic_or_ground: q,
          full_text: fullText.slice(0, 45000),
          pdf_url: (typeof citObj === 'object' && citObj.url) ? citObj.url : '',
          saved_at: new Date().toISOString()
        });
      }
    }

    const lawBatches = await Promise.all(lawCalls);
    for (const batch of lawBatches) {
      if (!batch || !batch.rows) continue;
      for (const item of batch.rows) {
        if ((found.length - 12) >= 0) break;
        const row = item.row || {};
        const fullText = extractRowStrings(row);
        if (!fullText) continue;

        const actId = 'PAK-LAW-' + item.row_idx;
        if (seen.has(actId)) continue;
        if (fullText.toLowerCase().indexOf(qLower) === -1) continue;
        seen.add(actId);

        const lines = fullText.split('\n').map(function(l) { return l.trim(); }).filter(Boolean).slice(0, 3);
        const title = lines.join(' | ').slice(0, 150) || ('Pakistan Federal Statute #' + item.row_idx);

        found.push({
          id: actId,
          title: title,
          court: 'Pakistan Federal Statute / Code',
          topic_or_ground: q,
          full_text: fullText.slice(0, 45000),
          pdf_url: '',
          saved_at: new Date().toISOString()
        });
      }
    }

    return NextResponse.json({
      cases: found,
      message: found.length
        ? 'Found ' + found.length + ' Supreme Court judgments & statutory provisions for "' + q + '".'
        : '0 matches for "' + q + '". Try Appeal, Petition, Order, Bail, or Constitution.'
    });
  } catch (err) {
    return NextResponse.json({ cases: new Array(), message: 'Research API error: ' + err.message }, { status: 500 });
  }
}