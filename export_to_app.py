import csv, glob, json, os
from datetime import datetime

ELAB_DIR = r"C:\Users\muham\e-lab\data\holding_cards"
OUT_JSON = r"C:\Users\muham\Desktop\waris-law-library\public\data\judgments.json"
os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)

cards = {}
for path in glob.glob(os.path.join(ELAB_DIR, "*.csv")):
    with open(path, "r", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            cit = (row.get("citation") or "").strip()
            if not cit:
                continue
            stance = (row.get("stance") or "").strip().upper()
            domain = (row.get("domain") or "Criminal").strip()
            topic = (row.get("topic") or "").strip()
            title = (row.get("case_title") or "").strip()
            court = (row.get("court") or "Supreme Court of Pakistan").strip()
            holding = (row.get("core_holding") or "").strip()
            distinction = (row.get("key_distinction") or "").strip()
            tags = (row.get("search_tags") or "").strip()

            cards[cit] = {
                "id": cit,
                "title": f"[{stance}] {title}" if stance else title,
                "court": court,
                "topic_or_ground": f"{topic} ({stance})" if stance else topic,
                "full_text": f"[{stance} | {domain}] {topic}\n\nCORE HOLDING:\n{holding}\n\nKEY DISTINCTION:\n{distinction}\n\nSEARCH TAGS: {tags}",
                "pdf_url": "",
                "saved_at": datetime.utcnow().isoformat()
            }

items = list(cards.values())
with open(OUT_JSON, "w", encoding="utf-8") as out:
    json.dump(items, out, ensure_ascii=False, indent=2)
print(f"SUCCESS: Packed {len(items)} Holding Cards into {OUT_JSON}")