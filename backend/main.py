from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import requests
from bs4 import BeautifulSoup
import fitz
from datetime import datetime
app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=[""], allow_methods=[""], allow_headers=["*"])
class SearchRequest(BaseModel):
query: str
search_type: str
def extract_pdf_text(pdf_url: str) -> str:
try:
res = requests.get(pdf_url, timeout=20)
doc = fitz.open(stream=res.content, filetype="pdf")
return "\n".join([page.get_text() for page in doc])[:50000]
except Exception:
return ""
@app.post("/api/search-judgments")
def search_online_judgments(req: SearchRequest):
if not req.query.strip():
raise HTTPException(status_code=400, detail="Query cannot be empty")
results = []
target_url = f"scp.gov.pk{req.query}"
try:
response = requests.get(target_url, headers={"User-Agent": "Mozilla/5.0"}, timeout=25)
soup = BeautifulSoup(response.text, "html.parser")
for row in soup.select("table tr")[1:6]:
cols = row.find_all("td")
if len(cols) < 3:
continue
case_id = cols[0].get_text(strip=True)
title = cols.get_text(strip=True)
link_tag = cols.find("a")
pdf_url = link_tag["href"] if link_tag else ""
results.append({
"id": case_id,
"title": title,
"court": "Supreme Court of Pakistan",
"topic_or_ground": req.query,
"full_text": extract_pdf_text(pdf_url) if pdf_url else "",
"pdf_url": pdf_url,
"saved_at": datetime.utcnow().isoformat()
})
except Exception as e:
raise HTTPException(status_code=500, detail=str(e))
return {"cases": results}
