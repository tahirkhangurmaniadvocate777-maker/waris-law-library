import os
import re
import xml.etree.ElementTree as ET
from datetime import datetime
from urllib.parse import urljoin, quote_plus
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
    "Accept": "application/rss+xml, application/xml, text/xml, text/html, */*"
}

def extract_pdf_text(pdf_url: str) -> str:
    try:
        res = requests.get(pdf_url, headers=HEADERS, timeout=10, verify=False)
        if res.status_code == 200 and b"%PDF" in res.content[:10]:
            doc = fitz.open(stream=res.content, filetype="pdf")
            pages = [page.get_text() for page in doc]
            return "\n".join(pages)[:45000]
    except Exception:
        pass
    return ""

def search_court_rss(query: str):
    matches = []
    seen = set()
    sources = [
        (f"site:scp.gov.pk {query}", "Supreme Court of Pakistan"),
        (f"site:data.lhc.gov.pk {query}", "Lahore High Court"),
        (f"site:pakistanlawsite.com {query}", "Pakistan Law Site (PLD)")
    ]

    for sq, court_name in sources:
        try:
            rss_url = f"https://bing.com{quote_plus(sq)}&format=rss"
            res = requests.get(rss_url, headers=HEADERS, timeout=12)
            if res.status_code != 200 or not res.text.strip():
                continue

            root = ET.fromstring(res.text)
            for item in root.findall(".//item"):
                title_el = item.find("title")
                link_el = item.find("link")
                desc_el = item.find("description")

                title_text = (title_el.text or "").strip() if title_el is not None else ""
                link_url = (link_el.text or "").strip() if link_el is not None else ""
                desc_text = (desc_el.text or "").strip() if desc_el is not None else ""

                if not title_text or not link_url:
                    continue

                combined = f"{title_text} {desc_text}"
                cit_match = re.search(
                    r"\b(19|20)\d{2}\s+(PLD|SCMR|LHC|SCP|CLC|PCrLJ|PTD|PLC|CLD|YLR|MLD|GBLR)\s+\d+\b",
                    combined,
                    re.IGNORECASE
                )
                case_id = cit_match.group(0).upper() if cit_match else f"{court_name[:3].upper()}-{abs(hash(link_url)) % 100000}"

                if case_id in seen:
                    continue
                seen.add(case_id)

                pdf_text = extract_pdf_text(link_url) if link_url.lower().endswith(".pdf") else ""
                matches.append({
                    "id": case_id,
                    "title": title_text[:160],
                    "court": court_name,
                    "topic_or_ground": query,
                    "full_text": pdf_text or f"{title_text}\n\n{desc_text}",
                    "pdf_url": link_url,
                    "saved_at": datetime.utcnow().isoformat()
                })
                if len(matches) >= 8:
                    return matches
        except Exception:
            continue

    return matches

@app.post("/api/search-judgments")
def search_online_judgments(req: SearchRequest):
    q = req.query.strip()
    if not q:
        raise HTTPException(status_code=400, detail="Search query cannot be empty")

    results = search_court_rss(q)
    if not results:
        return {
            "cases": [],
            "message": f"No indexed court judgments matched '{q}'. Try broader legal terms (e.g., 'Bail', 'Pre-emption', 'Specific Performance', '2025 SCMR') or add manually."
        }
    return {"cases": results}