import os
import re
from datetime import datetime
import urllib3
import requests

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

SUPABASE_URL = ""
SUPABASE_KEY = ""
env_path = os.path.join(os.path.dirname(__file__), ".env.local")
if os.path.exists(env_path):
    with open(env_path, "r", encoding="utf-8-sig") as f:
        for line in f:
            line = line.strip()
            if line.startswith("NEXT_PUBLIC_SUPABASE_URL="):
                SUPABASE_URL = line.split("=", 1).pop(1).strip()
            elif line.startswith("NEXT_PUBLIC_SUPABASE_ANON_KEY="):
                SUPABASE_KEY = line.split("=", 1).pop(1).strip()

def push_to_supabase(cases):
    if not cases or not SUPABASE_URL or not SUPABASE_KEY:
        return
    endpoint = f"{SUPABASE_URL}/rest/v1/cases"
    headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates"
    }
    res = requests.post(endpoint, json=cases, headers=headers, timeout=20)
    if res.status_code in (200, 201):
        print(f"SUCCESS: Synced {len(cases)} records to waris-law-library.vercel.app!")
    else:
        print(f"Supabase note ({res.status_code}): {res.text[:200]}")

def search_open_pak_corpus(query):
    print(f"Searching Supreme Court of Pakistan & Federal Laws for '{query}'...")
    q_low = query.lower()
    found = []
    seen = set()

    # 1. Search all 969 Pakistani Federal Statutes, Orders & Codes (Qanun-e-Shahadat, CrPC, PPC, CPC)
    for off in range(0, 1000, 100):
        try:
            url = f"https://huggingface.co{off}&length=100"
            r = requests.get(url, timeout=15, verify=False)
            if r.status_code != 200:
                continue
            for item in r.json().get("rows", []):
                row = item.get("row", {})
                txt = "\n".join(str(v) for v in row.values() if isinstance(v, str) and v.strip())
                if q_low in txt.lower():
                    cid = f"PAK-LAW-{item.get('row_idx')}"
                    if cid in seen:
                        continue
                    seen.add(cid)
                    title = " | ".join([l.strip() for l in txt.splitlines() if l.strip()][:3])[:150]
                    found.append({
                        "id": cid,
                        "title": title or cid,
                        "court": "Pakistan Federal Statute / Order",
                        "topic_or_ground": query,
                        "full_text": txt[:45000],
                        "pdf_url": "",
                        "saved_at": datetime.utcnow().isoformat()
                    })
                    if len(found) >= 6:
                        break
        except Exception:
            pass

    # 2. Search Supreme Court of Pakistan Full-Text Judgments (1,414 judgments)
    for off in range(0, 1400, 70):
        if len(found) >= 12:
            break
        try:
            url = f"https://huggingface.co{off}&length=5"
            r = requests.get(url, timeout=15, verify=False)
            if r.status_code != 200:
                continue
            for item in r.json().get("rows", []):
                row = item.get("row", {})
                txt = str(row.get("text") or "").strip()
                if not txt or q_low not in txt.lower():
                    continue
                cit = row.get("citation_number") or {}
                raw_id = cit.get("id", "") if isinstance(cit, dict) else str(cit)
                cid = raw_id.replace(".pdf", "").replace("_", "/").strip() or f"SCP-{item.get('row_idx')}"
                if cid in seen:
                    continue
                seen.add(cid)
                title = " | ".join([l.strip() for l in txt.splitlines() if l.strip()][:5])[:150]
                found.append({
                    "id": cid,
                    "title": title or cid,
                    "court": "Supreme Court of Pakistan",
                    "topic_or_ground": query,
                    "full_text": txt[:45000],
                    "pdf_url": cit.get("url", "") if isinstance(cit, dict) else "",
                    "saved_at": datetime.utcnow().isoformat()
                })
                if len(found) >= 12:
                    break
        except Exception:
            pass

    return found

if __name__ == "__main__":
    print("=== WARIS LAW FIRM: AUTOMATED PAKISTANI LEGAL RESEARCH ENGINE ===")
    while True:
        q = input("\nEnter Legal Ground, Topic, or Citation (or 'exit'): ").strip()
        if not q or q.lower() == "exit":
            break
        matches = search_open_pak_corpus(q)
        print(f"Found {len(matches)} matching judgments & statutory provisions.")
        if matches:
            push_to_supabase(matches)