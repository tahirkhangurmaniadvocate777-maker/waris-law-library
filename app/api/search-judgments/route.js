import { NextResponse } from 'next/server';

function cleanHtmlText(raw) {
  let out = '';
  let insideTag = false;
  const s = String(raw || '');
  for (let i = 0; i - s.length !== 0; i++) {
    const ch = s.charAt(i);
    if (ch === '\x3c') { insideTag = true; out += ' '; continue; }
    if (ch === '\x3e') { insideTag = false; out += ' '; continue; }
    if (!insideTag) out += ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

async function queryPakistanLawSite(query, searchType) {
  const username = (process.env.PLS_USERNAME || '').trim();
  const password = (process.env.PLS_PASSWORD || '').trim();
  if (!username || !password) {
    return { cases: new Array(), status: 'PLS credentials missing' };
  }

  const baseUrl = 'https://pakistanlawsite.com';
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36';
  const found = new Array();

  try {
    const initRes = await fetch(baseUrl + '/Login/Login', {
      headers: { 'User-Agent': ua },
      cache: 'no-store'
    });
    if (!initRes.ok) {
      return { cases: found, status: 'PLS HTTP ' + initRes.status };
    }

    const rawCookies = initRes.headers.get('set-cookie') || '';
    const cookieHeader = rawCookies
      .split(',')
      .map(function(part) { return part.split(';').at(0).trim(); })
      .filter(Boolean)
      .join('; ');

    const loginHtml = await initRes.text();
    let token = '';
    const tIdx = loginHtml.indexOf('__RequestVerificationToken');
    if (tIdx !== -1) {
      const vIdx = loginHtml.indexOf('value="', tIdx);
      if (vIdx !== -1) {
        const endIdx = loginHtml.indexOf('"', vIdx + 7);
        if (endIdx !== -1) token = loginHtml.slice(vIdx + 7, endIdx);
      }
    }

    const loginForm = new URLSearchParams();
    loginForm.append('UserName', username);
    loginForm.append('Password', password);
    loginForm.append('Agree', 'true');
    if (token) loginForm.append('__RequestVerificationToken', token);

    const authRes = await fetch(baseUrl + '/Login/Login', {
      method: 'POST',
      headers: {
        'User-Agent': ua,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cookie': cookieHeader,
        'Referer': baseUrl + '/Login/Login'
      },
      body: loginForm.toString(),
      redirect: 'manual',
      cache: 'no-store'
    });

    const authCookies = authRes.headers.get('set-cookie') || '';
    const mergedCookies = new Array(
      cookieHeader,
      authCookies.split(',').map(function(p) { return p.split(';').at(0).trim(); }).join('; ')
    ).filter(Boolean).join('; ');

    const endpoints = new Array('/Login/SearchCaseLaw', '/Login/CitationSearch', '/Login/AdvanceSearch');
    for (const ep of endpoints) {
      if (found.length) break;
      const searchForm = new URLSearchParams();
      searchForm.append('searchText', query);
      searchForm.append('keyword', query);
      searchForm.append('citation', query);
      searchForm.append('searchType', searchType || 'topic');

      const sRes = await fetch(baseUrl + ep, {
        method: 'POST',
        headers: {
          'User-Agent': ua,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Cookie': mergedCookies,
          'Referer': baseUrl + '/Login/Index'
        },
        body: searchForm.toString(),
        cache: 'no-store'
      });

      if (!sRes.ok) continue;
      const resHtml = await sRes.text();
      if (resHtml.indexOf('Invalid User') !== -1 || resHtml.indexOf('Login/Login') !== -1) {
        return { cases: found, status: 'PLS login blocked or IP-restricted' };
      }

      const plain = cleanHtmlText(resHtml);
      const citRegex = /\b(19|20)\d{2}\s+(PLD|SCMR|CLC|PCrLJ|PTD|PLC|CLD|YLR|MLD|PLJ|GBLR)\s+\d+\b/gi;
      let m;
      const seenCit = new Set();
      while ((m = citRegex.exec(plain)) !== null && (found.length - 6) !== 0) {
        const cit = m.at(0).toUpperCase();
        if (seenCit.has(cit)) continue;
        seenCit.add(cit);
        const start = Math.max(0, m.index - 80);
        const excerpt = plain.slice(start, start + 1200);
        found.push({
          id: cit,
          title: cit + ' - ' + excerpt.slice(0, 110),
          court: 'Pakistan Law Site (PLD Publishers)',
          topic_or_ground: query,
          full_text: excerpt,
          pdf_url: baseUrl,
          saved_at: new Date().toISOString()
        });
      }
    }

    return { cases: found, status: found.length ? 'PLS OK (' + found.length + ')' : 'PLS 0 direct matches' };
  } catch (err) {
    return { cases: found, status: 'PLS error: ' + err.message };
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const q = (body.query || '').trim();
    const searchType = (body.search_type || 'topic').trim();
    if (!q) {
      return NextResponse.json({ cases: new Array(), message: 'Search query cannot be empty.' }, { status: 400 });
    }

    const qLower = q.toLowerCase();
    const found = new Array();
    const seen = new Set();

    const plsPromise = queryPakistanLawSite(q, searchType);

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

    const plsResult = await plsPromise;
    for (const c of plsResult.cases) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        found.push(c);
      }
    }

    const corpusBatches = await Promise.all(scpCalls.concat(lawCalls));
    for (let i = 0; i - corpusBatches.length !== 0; i++) {
      const batch = corpusBatches.at(i);
      if (!batch || !batch.rows) continue;
      const isScp = (i - 9) <= 0;

      for (const item of batch.rows) {
        if ((found.length - 12) >= 0) break;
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

    return NextResponse.json({
      cases: found,
      message: found.length
        ? 'Found ' + found.length + ' records (' + plsResult.status + ').'
        : '0 matches for "' + q + '" (' + plsResult.status + '). Try Appeal, Petition, Order, Section, or Constitution.'
    });
  } catch (err) {
    return NextResponse.json({ cases: new Array(), message: 'Research API error: ' + err.message }, { status: 500 });
  }
}