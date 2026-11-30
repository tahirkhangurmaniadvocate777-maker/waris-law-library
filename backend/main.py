import os
import re
from datetime import datetime
from urllib.parse import urljoin, quote_plus, urlparse, parse_qs, unquote
import urllib3
import requests
from bs4 import BeautifulSoup
import fitz
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

class SearchRequest(BaseModel):
    query: str
    search_type: str

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9"
}

def extract_pdf_text(pdf_url: str) -> str:
    try:
        res = requests.get(pdf_url, headers=HEADERS, timeout=12, verify=False)
        if res.status_code == 200 and b"%PDF" in res.content[:10]:
            doc = fitz.open(stream=res.content, filetype="pdf")
            pages = [page.get_text() for page in doc]
            return "\n".join(pages)[:45000]
    except Exception:
        pass
    return ""

def scrape_direct_courts(query: str):
    matches = []
    q_lower = query.lower()
    seen = set()

    # 1. Lahore High Court Reported Judgments (2-column & dynamic tables)
    lhc_urls = [
        "https://data.lhc.gov.pk/reported_judgments/judgments_approved_for_reporting",
        "https://data.lhc.gov.pk/dynamic/approved_judgments_result_new.php?year=2026"
    ]
    for url in lhc_urls:
        try:
            res = requests.get(url, headers=HEADERS, timeout=10, verify=False)
            if res.status_code != 200:
                continue
            soup = BeautifulSoup(res.text, "html.parser")
            for row in soup.select("table tr"):
                text = row.get_text(" ", strip=True)
                if q_lower not in text.lower() or len(text) < 20:
                    continue
                cols = [c.get_text(" ", strip=True) for c in row.find_all("td")]
                if not cols:
                    continue
                cit_match = re.search(r"\b20\d{2}\s+LHC\s+\d+\b", text)
                case_id = cit_match.group(0) if cit_match else f"LHC-{abs(hash(text)) % 100000}"
                if case_id in seen:
                    continue
                seen.add(case_id)
                link = row.find("a", href=True)
                pdf_url = urljoin(url, link.get("href", "")) if link else ""
                matches.append({
                    "id": case_id,
                    "title": text[:140],
                    "court": "Lahore High Court",
                    "topic_or_ground": query,
                    "full_text": extract_pdf_text(pdf_url) or text,
                    "pdf_url": pdf_url,
                    "saved_at": datetime.utcnow().isoformat()
                })
                if len(matches) >= 5:
                    return matches
        except Exception:
            continue

    # 2. Supreme Court of Pakistan Latest Judgments
    scp_url = "https://scp.gov.pk/LatestJudgments"
    try:
        res = requests.get(scp_url, headers=HEADERS, timeout=10, verify=False)
        if res.status_code == 200:
            soup = BeautifulSoup(res.text, "html.parser")
            for row in soup.select("table tr"):
                text = row.get_text(" ", strip=True)
                if q_lower not in text.lower() or len(text) < 20:
                    continue
                cit_match = re.search(r"\b20\d{2}\s+(SCMR|PLD|SCP)\s+\d+\b", text)
                case_id = cit_match.group(0) if cit_match else f"SCP-{abs(hash(text)) % 100000}"
                if case_id in seen:
                    continue
                seen.add(case_id)
                link = row.find("a", href=True)
                pdf_url = urljoin(scp_url, link.get("href", "")) if link else ""
                matches.append({
                    "id": case_id,
                    "title": text[:140],
                    "court": "Supreme Court of Pakistan",
                    "topic_or_ground": query,
                    "full_text": extract_pdf_text(pdf_url) or text,
                    "pdf_url": pdf_url,
                    "saved_at": datetime.utcnow().isoformat()
                })
                if len(matches) >= 5:
                    break
    except Exception:
        pass

    return matches

def search_indexed_court_records(query: str):
    matches = []
    seen = set()
    search_queries = [
        (f"site:scp.gov.pk {query} judgment", "Supreme Court of Pakistan"),
        (f"site:data.lhc.gov.pk {query} judgment", "Lahore High Court")
    ]

    for sq, court_name in search_queries:
        try:
            ddg_url = f"https://duckduckgo.com{quote_plus(sq)}"
            res = requests.get(ddg_url, headers=HEADERS, timeout=15)
            if res.status_code != 200:
                continue
            soup = BeautifulSoup(res.text, "html.parser")
            for item in soup.select(".result"):
                title_el = item.select_one(".result__a")
                snip_el = item.select_one(".result__snippet")
                if not title_el:
                    continue
                title_text = title_el.get_text(" ", strip=True)
                snippet_text = snip_el.get_text(" ", strip=True) if snip_el else ""
                combined = f"{title_text} - {snippet_text}"

                raw_href = title_el.get("href", "")
                target_url = raw_href
                if "uddg=" in raw_href:
                    parsed = parse_qs(urlparse(raw_href).query)
                    target_url = unquote(parsed.get("uddg", [raw_href]).pop(0))

                cit_match = re.search(r"\b(19|20)\d{2}\s+(PLD|SCMR|LHC|SCP|CLC|PCrLJ|YLR|MLD)\s+\d+\b", combined, re.IGNORECASE)
                case_id = cit_match.group(0).upper() if cit_match else f"{court_name[:3].upper()}-{abs(hash(title_text)) % 100000}"
                if case_id in seen:
                    continue
                seen.add(case_id)

                pdf_text = extract_pdf_text(target_url) if target_url.lower().endswith(".pdf") else ""
                matches.append({
                    "id": case_id,
                    "title": title_text[:150],
                    "court": court_name,
                    "topic_or_ground": query,
                    "full_text": pdf_text or f"{title_text}\n\n{snippet_text}",
                    "pdf_url": target_url,
                    "saved_at": datetime.utcnow().isoformat()
                })
                if len(matches) >= 6:
                    return matches
        except Exception:
            continue
    return matches

@app.post("/api/search-judgments")
def search_online_judgments(req: SearchRequest):
    q = req.query.strip()
    if not q:
        raise HTTPException(status_code=400, detail="Search query cannot be empty")

    results = scrape_direct_courts(q)
    if not results:
        results = search_indexed_court_records(q)

    return {"cases": results}