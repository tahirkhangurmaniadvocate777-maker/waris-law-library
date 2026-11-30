import re
from datetime import datetime
from urllib.parse import quote_plus, urljoin
import urllib3
import requests
from bs4 import BeautifulSoup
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
    "Accept": "text/html,application/json,*/*"
}

def search_pak_legal_db(query: str):
    matches = []
    seen = set()
    urls = [
        f"https://paklegaldatabase.com{quote_plus(query)}",
        f"https://paklegaldatabase.com{quote_plus(query)}"
    ]

    for url in urls:
        try:
            res = requests.get(url, headers=HEADERS, timeout=15, verify=False)
            if res.status_code != 200:
                continue
            soup = BeautifulSoup(res.text, "html.parser")
            blocks = soup.select("article, .post, .search-item, .entry-content > div, .jet-listing-grid__item")
            if not blocks:
                blocks = soup.find_all(["article", "li"])

            for block in blocks:
                text = block.get_text(" ", strip=True)
                if len(text) < 40 or "Citation:" not in text:
                    continue

                cit_match = re.search(
                    r"Citation:\s*([0-9]{4}\s+(?:PLD|SCMR|LHC|SCP|CLC|PCrLJ|PTD|PLC|CLD|YLR|MLD|PLJ|GBLR)\s+[0-9]+)",
                    text,
                    re.IGNORECASE
                )
                case_id = cit_match.group(1).upper() if cit_match else f"PLD-DB-{abs(hash(text[:80])) % 100000}"
                if case_id in seen:
                    continue
                seen.add(case_id)

                title_el = block.find(["h2", "h3", "h4", "a"])
                title = title_el.get_text(" ", strip=True) if title_el else text[:120]
                link_el = block.find("a", href=True)
                link_url = urljoin(url, link_el.get("href", "")) if link_el else ""

                court = "Supreme Court / High Court (Pakistan)"
                if "Lahore High Court" in text:
                    court = "Lahore High Court"
                elif "Supreme Court of Pakistan" in text:
                    court = "Supreme Court of Pakistan"
                elif "Sindh" in text:
                    court = "High Court of Sindh"
                elif "Peshawar" in text:
                    court = "Peshawar High Court"
                elif "Islamabad" in text:
                    court = "Islamabad High Court"

                matches.append({
                    "id": case_id,
                    "title": title[:160],
                    "court": court,
                    "topic_or_ground": query,
                    "full_text": text[:45000],
                    "pdf_url": link_url,
                    "saved_at": datetime.utcnow().isoformat()
                })
                if len(matches) >= 6:
                    return matches
        except Exception:
            continue

    return matches

def search_scp_open_dataset(query: str):
    matches = []
    api_url = (
        "https://huggingface.co"
        "?dataset=Ibtehaj10%2Fsupreme-court-of-pak-judgments"
        "&config=default&split=train"
        f"&query={quote_plus(query)}&length=5"
    )
    try:
        res = requests.get(api_url, headers=HEADERS, timeout=15)
        if res.status_code != 200:
            return []
        payload = res.json()
        for item in payload.get("rows", []):
            row = item.get("row", {})
            full_text = (row.get("text") or "").strip()
            if not full_text:
                continue

            raw_cit = str(row.get("citation_number") or "").replace(".pdf", "").strip()
            first_lines = [ln.strip() for ln in full_text.splitlines() if ln.strip()][:8]
            header_preview = " | ".join(first_lines)

            case_no_match = re.search(
                r"\b(?:CIVIL|CRIMINAL|CONSTITUTION)\s+(?:APPEAL|PETITION|REVIEW)[^\n]{0,45}\b20\d{2}\b",
                full_text,
                re.IGNORECASE
            )
            case_id = case_no_match.group(0).upper() if case_no_match else (raw_cit or f"SCP-{abs(hash(full_text[:100])) % 100000}")

            matches.append({
                "id": case_id[:80],
                "title": header_preview[:160] or case_id,
                "court": "Supreme Court of Pakistan",
                "topic_or_ground": query,
                "full_text": full_text[:45000],
                "pdf_url": "",
                "saved_at": datetime.utcnow().isoformat()
            })
    except Exception:
        pass
    return matches

@app.post("/api/search-judgments")
def search_online_judgments(req: SearchRequest):
    q = req.query.strip()
    if not q:
        raise HTTPException(status_code=400, detail="Search query cannot be empty")

    results = search_pak_legal_db(q) + search_scp_open_dataset(q)
    if not results:
        return {
            "cases": [],
            "message": f"No judgments matched '{q}'. Try a legal keyword (e.g., Bail, Pre-emption, Rent, Specific Performance, 497 CrPC) or add manually."
        }
    return {"cases": results}