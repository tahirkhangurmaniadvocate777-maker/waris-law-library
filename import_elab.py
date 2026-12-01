import csv
import glob
import os
from datetime import datetime
import requests

SUPABASE_URL = ""
SUPABASE_KEY = ""
env_path = os.path.join(os.path.dirname(__file__), ".env.local")
if os.path.exists(env_path):
    with open(env_path, "r", encoding="utf-8-sig") as f:
        for line in f:
            line = line.strip()
            if line.startswith("NEXT_PUBLIC_SUPABASE_URL="):
                SUPABASE_URL = line.split("=", 1).pop().strip()
            elif line.startswith("NEXT_PUBLIC_SUPABASE_ANON_KEY="):
                SUPABASE_KEY = line.split("=", 1).pop().strip()

ELAB_DIR = r"C:\Users\muham\e-lab\data\holding_cards"
csv_files = glob.glob(os.path.join(ELAB_DIR, "*.csv"))

cases_map = {}

for path in csv_files:
    with open(path, "r", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        for row in reader:
            citation = (row.get("citation") or "").strip()
            if not citation:
                continue
            stance = (row.get("stance") or "").strip().upper()
            domain = (row.get("domain") or "Criminal").strip()
            topic = (row.get("topic") or "").strip()
            title = (row.get("case_title") or "").strip()
            court = (row.get("court") or "Supreme Court of Pakistan").strip()
            holding = (row.get("core_holding") or "").strip()
            distinction = (row.get("key_distinction") or "").strip()
            tags = (row.get("search_tags") or "").strip()

            full_text = (
                f"[{stance} | {domain}] {topic}\n\n"
                f"CORE HOLDING:\n{holding}\n\n"
                f"KEY DISTINCTION:\n{distinction}\n\n"
                f"SEARCH TAGS: {tags}"
            ).strip()

            cases_map[citation] = {
                "id": citation,
                "title": f"[{stance}] {title}" if stance else title,
                "court": court,
                "topic_or_ground": f"{topic} ({stance})" if stance else topic,
                "full_text": full_text,
                "pdf_url": "",
                "saved_at": datetime.utcnow().isoformat()
            }

all_cases = list(cases_map.values())
print(f"Loaded {len(all_cases)} unique Holding Cards from {len(csv_files)} CSV files.")

if all_cases and SUPABASE_URL and SUPABASE_KEY:
    endpoint = f"{SUPABASE_URL}/rest/v1/cases"
    headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates"
    }
    res = requests.post(endpoint, json=all_cases, headers=headers, timeout=20)
    if res.status_code in (200, 201):
        print(f"SUCCESS! Imported all {len(all_cases)} Holding Cards into waris-law-library.vercel.app!")
    else:
        print(f"Supabase response ({res.status_code}): {res.text[:250]}")
