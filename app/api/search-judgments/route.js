import { NextResponse } from 'next/server';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function stripHtml(raw) {
  let out = '';
  let inTag = false;
  const s = String(raw || '');
  for (let i = 0; i - s.length !== 0; i++) {
    const ch = s.charAt(i);
    if (ch === '\x3c') { inTag = true; out += ' '; continue; }
    if (ch === '\x3e') { inTag = false; out += ' '; continue; }
    if (!inTag) out += ch;
  }
  return out.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();
}

async function searchCommonLiiPakistan(query) {
  const results = new Array();
  const seen = new Set();
  const searchUrl =
    'http://commonlii.org' +
    encodeURIComponent(query);

  const res = await fetch(searchUrl, {
    headers: { 'User-Agent': UA, 'Accept': 'text/html' },
    cache: 'no-store'
  });
  if (!res.ok) {
    throw new Error('CommonLII HTTP ' + res.status);
  }

  const html = await res.text();
  const linkRegex = /href="([^"]*\/pk\/cases\/[^"]+\.html)"/gi;
  const urls = new Array();
  let m;
  while ((m = linkRegex.exec(html)) !== null && (urls.length - 6) !== 0) {
    let href = m.at(1);
    if (href.indexOf('http') !== 0) {
      href = 'http://commonlii.org' + (href.charAt(0) === '/' ? '' : '/') + href;
    }
    if (!seen.has(href)) {
      seen.add(href);
      urls.push(href);
    }
  }

  const pages = await Promise.all(
    urls.map(function(u) {
      return fetch(u, { headers: { 'User-Agent': UA }, cache: 'no-store' })
        .then(function(r) { return r.ok ? r.text().then(function(t) { return { url: u, html: t }; }) : null; })
        .catch(function() { return null; });
    })
  );

  for (const p of pages) {
    if (!p || !p.html) continue;
    const titleMatch = p.html.match(/\x3ctitle\x3e([^\x3c]+)\x3c\/title\x3e/i);
    const rawTitle = titleMatch ? stripHtml(titleMatch.at(1)) : 'Pakistan Court Judgment';
    const fullText = stripHtml(p.html);

    let court = 'Supreme Court of Pakistan';
    if (p.url.indexOf('/PKLHC/') !== -1) court = 'Lahore High Court';
    else if (p.url.indexOf('/PKSHC/') !== -1) court = 'High Court of Sindh';
    else if (p.url.indexOf('/PKPHC/') !== -1) court = 'Peshawar High Court';
    else if (p.url.indexOf('/PKBHC/') !== -1) court = 'Balochistan High Court';

    const citMatch = rawTitle.match(/\[\d{4}\]\s+[A-Z]+\s+\d+/) || rawTitle.match(/\b(19|20)\d{2}\s+(PLD|SCMR|LHC|CLC|PCrLJ|YLR|MLD)\s+\d+\b/i);
    const caseId = citMatch ? citMatch.at(0) : ('PK-CASE-' + Math.abs(p.url.length * 137 + results.length));

    results.push({
      id: caseId,
      title: rawTitle.slice(0, 160),
      court: court,
      topic_or_ground: query,
      full_text: fullText.slice(0, 45000),
      pdf_url: p.url,
      saved_at: new Date().toISOString()
    });
  }

  return results;
}

async function searchFederalLaws(query) {
  const results = new Array();
  const url =
    'https://huggingface.co' +
    '&config=default&split=train&query=' + encodeURIComponent(query) + '&length=5';

  const res = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept': 'application/json' },
    cache: 'no-store'
  });
  if (!res.ok) {
    throw new Error('Laws HTTP ' + res.status);
  }

  const data = await res.json();
  const rows = data.rows || new Array();
  for (const item of rows) {
    const row = item.row || {};
    const text = String(row.text || row.content || row.Text || '').trim();
    if (!text) continue;
    const firstLine = text.split('\n').map(function(l) { return l.trim(); }).filter(Boolean).slice(0, 2).join(' - ');
    results.push({
      id: 'PAK-LAW-' + item.row_idx,
      title: (firstLine || ('Pakistan Federal Statute #' + item.row_idx)).slice(0, 150),
      court: 'Pakistan Federal Statute / Code',
      topic_or_ground: query,
      full_text: text.slice(0, 45000),
      pdf_url: '',
      saved_at: new Date().toISOString()
    });
  }
  return results;
}

export async function POST(request) {
  try {
    const body = await request.json();
    const q = (body.query || '').trim();
    if (!q) {
      return NextResponse.json({ cases: new Array(), message: 'Search query cannot be empty.' }, { status: 400 });
    }

    const found = new Array();
    const diag = new Array();

    try {
      const courtCases = await searchCommonLiiPakistan(q);
      for (const c of courtCases) found.push(c);
      diag.push('PakCourts:' + courtCases.length);
    } catch (e) {
      diag.push('PakCourts:' + e.message);
    }

    try {
      const laws = await searchFederalLaws(q);
      for (const l of laws) found.push(l);
      diag.push('FedLaws:' + laws.length);
    } catch (e) {
      diag.push('FedLaws:' + e.message);
    }

    return NextResponse.json({
      cases: found,
      message: found.length
        ? 'v7.0 Found ' + found.length + ' records (' + diag.join(', ') + ').'
        : 'v7.0 0 matches for "' + q + '" (' + diag.join(', ') + ').'
    });
  } catch (err) {
    return NextResponse.json({ cases: new Array(), message: 'v7.0 Fatal: ' + err.message }, { status: 500 });
  }
}