import os
import re
from datetime import datetime
from urllib.parse import urljoin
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

def get_col(cols_dict, idx, default=""):
    return cols_dict.get(idx, default)

def extract_pdf_text(pdf_url: str, session=None) -> str:
    try:
        client = session or requests
        res = client.get(pdf_url, headers={"User-Agent": "Mozilla/5.0"}, timeout=15, verify=False)
        if res.status_code == 200 and b"%PDF" in res.content[:10]:
            doc = fitz.open(stream=res.content, filetype="pdf")
            pages = [page.get_text() for page in doc]
            return "\n".join(pages)[:45000]
    except Exception:
        pass
    return ""

def scrape_scp(query: str):
    matches = []
    url = "https://scp.gov.pk/LatestJudgments"
    try:
        res = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=20, verify=False)
        soup = BeautifulSoup(res.text, "html.parser")
        q_lower = query.lower()
        for row in soup.select("table tr"):
            row_text = row.get_text(" ", strip=True)
            if q_lower not in row_text.lower():
                continue
            raw_cols = [c.get_text(" ", strip=True) for c in row.find_all("td")]
            if len(raw_cols) < 4:
                continue
            cols = dict(enumerate(raw_cols))
            subject = get_col(cols, 1)
            case_no = get_col(cols, 2)
            title = get_col(cols, 3)
            judge = get_col(cols, 4)
            date_str = get_col(cols, 5)
            citation = get_col(cols, 7) or get_col(cols, 8)
            link_tag = row.find("a", href=True)
            pdf_url = urljoin(url, link_tag.get("href", "")) if link_tag else ""
            pdf_text = extract_pdf_text(pdf_url) if pdf_url else ""
            summary = f"Case No: {case_no}\nSubject: {subject}\nAuthor Judge: {judge}\nDate: {date_str}\nCitation: {citation}\n\n{pdf_text}"
            matches.append({
                "id": citation or case_no or f"SCP-{abs(hash(row_text)) % 100000}",
                "title": title or case_no,
                "court": "Supreme Court of Pakistan",
                "topic_or_ground": f"{subject} ({query})",
                "full_text": summary.strip(),
                "pdf_url": pdf_url,
                "saved_at": datetime.utcnow().isoformat()
            })
            if len(matches) >= 5:
                break
    except Exception:
        pass
    return matches

def scrape_lhc(query: str):
    matches = []
    urls = [
        "https://data.lhc.gov.pk/reported_judgments/judgments_approved_for_reporting",
        "https://lhc.gov.pk",
        "https://lhc.gov.pk"
    ]
    q_lower = query.lower()
    seen_ids = set()

    for url in urls:
        try:
            res = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=20, verify=False)
            soup = BeautifulSoup(res.text, "html.parser")
            rows = soup.select("table tr")
            row_map = dict(enumerate(rows))
            for idx, row in row_map.items():
                row_text = row.get_text(" ", strip=True)
                next_row = row_map.get(idx + 1)
                next_text = next_row.get_text(" ", strip=True) if next_row else ""
                combined = f"{row_text} {next_text}"
                if q_lower not in combined.lower():
                    continue
                raw_cols = [c.get_text(" ", strip=True) for c in row.find_all("td")]
                if len(raw_cols) < 2:
                    continue
                cols = dict(enumerate(raw_cols))
                if "tag line:" in get_col(cols, 0).lower():
                    continue
                case_no = get_col(cols, 1)
                title = get_col(cols, 2) or get_col(cols, 1)
                citation = get_col(cols, 4) if len(raw_cols) > 4 else ""
                case_id = citation or case_no or f"LHC-{abs(hash(row_text)) % 100000}"
                if case_id in seen_ids:
                    continue
                seen_ids.add(case_id)
                link_tag = row.find("a", href=True)
                pdf_url = urljoin(url, link_tag.get("href", "")) if link_tag else ""
                pdf_text = extract_pdf_text(pdf_url) if pdf_url else ""
                matches.append({
                    "id": case_id,
                    "title": title,
                    "court": "Lahore High Court",
                    "topic_or_ground": query,
                    "full_text": pdf_text or combined,
                    "pdf_url": pdf_url,
                    "saved_at": datetime.utcnow().isoformat()
                })
                if len(matches) >= 5:
                    return matches
        except Exception:
            continue
    return matches

def search_pakistan_law_site(query: str, search_type: str):
    username = os.environ.get("PLS_USERNAME", "").strip()
    password = os.environ.get("PLS_PASSWORD", "").strip()
    if not username or not password:
        return []
    matches = []
    base_url = "https://www.pakistanlawsite.com"
    session = requests.Session()
    session.headers.update({"User-Agent": "Mozilla/5.0", "Referer": base_url})
    try:
        login_page = session.get(f"{base_url}/Login/Login", timeout=15, verify=False)
        soup = BeautifulSoup(login_page.text, "html.parser")
        payload = {"UserName": username, "Password": password, "Agree": "true"}
        for hidden in soup.select("input[type='hidden']"):
            if hidden.get("name"):
                payload[hidden.get("name")] = hidden.get("value", "")
        session.post(f"{base_url}/Login/Login", data=payload, timeout=15, verify=False)
        res = session.post(f"{base_url}/Login/SearchCaseLaw", data={"searchText": query, "searchType": search_type}, timeout=20, verify=False)
        if res.status_code == 200 and "Invalid" not in res.text:
            res_soup = BeautifulSoup(res.text, "html.parser")
            for row in res_soup.select("table tr, .case-row, .search-result")[:5]:
                text = row.get_text(" ", strip=True)
                if len(text) < 20:
                    continue
                m = re.search(r"\b(19|20)\d{2}\s+(PLD|SCMR|CLC|PCrLJ|PTD|PLC|CLD|YLR|MLD|GBLR)\s+\d+\b", text)
                cid = m.group(0) if m else f"PLS-{abs(hash(text)) % 100000}"
                matches.append({
                    "id": cid,
                    "title": text[:140],
                    "court": "Pakistan Law Site (PLD Publishers)",
                    "topic_or_ground": query,
                    "full_text": text,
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
    results = search_pakistan_law_site(q, req.search_type) + scrape_scp(q) + scrape_lhc(q)
    return {"cases": results}