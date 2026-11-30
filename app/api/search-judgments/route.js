import { NextResponse } from 'next/server';
import https from 'node:https';
import http from 'node:http';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36';

function nodeGet(targetUrl, redirectsLeft) {
  const maxRedir = typeof redirectsLeft === 'number' ? redirectsLeft : 4;
  return new Promise(function(resolve, reject) {
    const isHttps = targetUrl.indexOf('https:') === 0;
    const mod = isHttps ? https : http;
    const req = mod.get(
      targetUrl,
      {
        family: 4,
        rejectUnauthorized: false,
        timeout: 12000,
        headers: {
          'User-Agent': UA,
          'Accept': 'text/html,application/json,*/*'
        }
      },
      function(res) {
        const code = res.statusCode || 0;
        if ((code === 301 || code === 302 || code === 303 || code === 307 || code === 308) && res.headers.location && maxRedir !== 0) {
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          res.resume();
          resolve(nodeGet(nextUrl, maxRedir - 1));
          return;
        }
        const chunks = new Array();
        res.on('data', function(c) { chunks.push(c); });
        res.on('end', function() {
          resolve({ status: code, body: Buffer.concat(chunks).toString('utf8') });
        });
      }
    );
    req.on('timeout', function() { req.destroy(new Error('Timeout')); });
    req.on('error', function(err) { reject(err); });
  });
}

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

async function searchCommonLii(query) {
  const results = new Array();
  const seen = new Set();
  const u = new URL('http://example.com');
  u.hostname = 'www.commonlii.org';
  u.pathname = '/cgi-bin/sinosrch.cgi';
  u.searchParams.set('method', 'auto');
  u.searchParams.set('meta', '/commonlii');
  u.searchParams.set('mask_path', 'pk/cases');
  u.searchParams.set('query', query);

  const res = await nodeGet(u.toString());
  if (res.status !== 200) throw new Error('HTTP ' + res.status);

  const linkRegex = /href="([^"]*\/pk\/cases\/[^"]+\.html)"/gi;
  const urls = new Array();
  let m;
  while ((m = linkRegex.exec(res.body)) !== null && (urls.length - 6) !== 0) {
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
    urls.map(function(pageUrl) {
      return nodeGet(pageUrl)
        .then(function(r) { return r.status === 200 ? { url: pageUrl, html: r.body } : null; })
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
  const u = new URL('https://example.com');
  u.hostname = 'datasets-server.huggingface.co';
  u.pathname = '/search';
  u.searchParams.set('dataset', 'AyeshaJadoon/Pakistan_Laws_Dataset');
  u.searchParams.set('config', 'default');
  u.searchParams.set('split', 'train');
  u.searchParams.set('query', query);
  u.searchParams.set('length', '5');

  const res = await nodeGet(u.toString());
  if (res.status !== 200) throw new Error('HTTP ' + res.status);

  const data = JSON.parse(res.body);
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
      const courtCases = await searchCommonLii(q);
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
        ? 'v9.0 Found ' + found.length + ' records (' + diag.join(', ') + ').'
        : 'v9.0 0 matches for "' + q + '" (' + diag.join(', ') + ').'
    });
  } catch (err) {
    return NextResponse.json({ cases: new Array(), message: 'v9.0 Fatal: ' + err.message }, { status: 500 });
  }
}