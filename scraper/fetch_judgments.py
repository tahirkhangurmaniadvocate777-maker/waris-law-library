import json, os, requests
from bs4 import BeautifulSoup
from datetime import datetime
DATA_FILE = "public/data/judgments.json"
COURT_URL = "scp.gov.pk"
def run():
existing = json.load(open(DATA_FILE, encoding="utf-8")) if os.path.exists(DATA_FILE) else []
existing_ids = {c["id"] for c in existing}
res = requests.get(COURT_URL, headers={"User-Agent": "Mozilla/5.0"}, timeout=30)
soup = BeautifulSoup(res.text, "html.parser")
added = []
for row in soup.select("table tr")[1:]:
cols = row.find_all("td")
if len(cols) < 3: continue
cid = cols[0].get_text(strip=True)
if cid and cid not in existing_ids:
added.append({
"id": cid,
"title": cols.get_text(strip=True),
"court": "Supreme Court of Pakistan",
"topic_or_ground": "Latest Judgment",
"full_text": "",
"saved_at": datetime.utcnow().isoformat()
})
if added:
with open(DATA_FILE, "w", encoding="utf-8") as f:
json.dump(added + existing, f, ensure_ascii=False, indent=2)
if name == "main":
run()
