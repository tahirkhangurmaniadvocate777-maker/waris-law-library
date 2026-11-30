from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import requests
from bs4 import BeautifulSoup
import fitz
from datetime import datetime
from urllib.parse import urljoin

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

class SearchRequest(BaseModel):
    query: str
    search_type: str

def extract_pdf_text(pdf_url: str) -> str:
    try:
        res = requests.get(pdf_url, headers={"User-Agent": "Mozilla/5.0"}, timeout=20, verify=False)
        doc = fitz.open(stream=res.content, filetype="pdf")
        return "\n".join([page.get_text() for page in doc])[:50000]
    except Exception:
        return ""

def scrape_court(base_url: str, court_name: str, query: str):
    matches = []
    try:
        res = requests.get(base_url, headers={"User-Agent": "Mozilla/5.0"}, timeout=25, verify=False)
        soup = BeautifulSoup(res.text, "html.parser")
        q_lower = query.lower()
        for row in soup.select("table tr"):
            row_text = row.get_text(" ", strip=True)
            if q_lower not in row_text.lower():
                continue
            cols = row.find_all("td")
            if len(cols) < 2:
                continue
            case_id = cols.get_text(strip=True) or f"{court_name[:3]}-{abs(hash(row_text)) % 100000}"
            title = cols.get_text(strip=True) if len(cols) > 1 else row_text[:120]
            link_tag = row.find("a", href=True)
            pdf_url = urljoin(base_url, link_tag["href"]) if link_tag else ""
            matches.append({
                "id": case_id,
                "title": title,
                "court": court_name,
                "topic_or_ground": query,
                "full_text": extract_pdf_text(pdf_url) if pdf_url.lower().endswith(".pdf") else row_text,
                "pdf_url": pdf_url,
                "saved_at": datetime.utcnow().isoformat()
            })
            if len(matches) >= 5:
                break
    except Exception:
        pass
    return matches

@app.post("/api/search-judgments")
def search_online_judgments(req: SearchRequest):
    if not req.query.strip():
        raise HTTPException(status_code=400, detail="Search query cannot be empty")
    scp = scrape_court("https://scp.gov.pk", "Supreme Court of Pakistan", req.query)
    lhc = scrape_court("https://lhc.gov.pk", "Lahore High Court", req.query)
    return {"cases": scp + lhc}