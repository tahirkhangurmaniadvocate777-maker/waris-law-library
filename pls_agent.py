import os
import re
import time
from datetime import datetime
import requests
from playwright.sync_api import sync_playwright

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

PLS_USER = "ELibraryDGK"
PLS_PASS = "law12345"

def push_to_supabase(cases):
    if not cases:
        return
    if not SUPABASE_URL or not SUPABASE_KEY:
        print("Warning: Supabase keys missing in .env.local")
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
        print(f"SUCCESS: Synced {len(cases)} judgments to your live website & offline library!")
    else:
        print(f"Supabase sync status ({res.status_code}): {res.text[:200]}")

def research_pakistan_law_site(page, query):
    print(f"[1/3] Opening Pakistan Law Site (ELibraryDGK) for '{query}'...")
    found = []
    try:
        page.goto("https://pakistanlawsite.com", timeout=30000, wait_until="domcontentloaded")
        page.wait_for_timeout(1500)

        # Fill login form if login inputs are present
        if page.locator("input[name='UserName'], #UserName").count():
            page.locator("input[name='UserName'], #UserName").first.fill(PLS_USER)
            page.locator("input[name='Password'], #Password").first.fill(PLS_PASS)
            if page.locator("input[type='checkbox']").count():
                try:
                    page.locator("input[type='checkbox']").first.check()
                except Exception:
                    pass
            page.locator("button[type='submit'], input[type='submit'], #btnLogin").first.click()
            page.wait_for_timeout(3000)

        body_text = page.inner_text("body")
        if "Already" in body_text or "Session" in body_text:
            print("  Note: ELibraryDGK session alert detected on PLS — attempting to continue...")
            if page.locator("button:has-text('Yes'), button:has-text('Continue'), input[value*='Login']").count():
                page.locator("button:has-text('Yes'), button:has-text('Continue'), input[value*='Login']").first.click()
                page.wait_for_timeout(2500)

        # Look for keyword/topic/citation search input on PLS dashboard
        search_inputs = page.locator("input[type='text']:visible")
        count = search_inputs.count()
        print(f"  PLS page loaded ({count} visible search boxes).")

        # Check if query is a citation like "2024 SCMR 112"
        cit_match = re.match(r"^\s*((?:19|20)\d{2})\s+([A-Za-z]+)\s+(\d+)\s*$", query)
        if cit_match and count >= 2:
            year, journal, pg = cit_match.group(1), cit_match.group(2).upper(), cit_match.group(3)
            print(f"  Running Citation Search: Year={year}, Journal={journal}, Page={pg}")
            if page.locator("select:visible").count():
                try:
                    page.locator("select:visible").first.select_option(label=journal)
                except Exception:
                    pass
            search_inputs.nth(0).fill(year)
            search_inputs.nth(1).fill(pg)
            page.keyboard.press("Enter")
            page.wait_for_timeout(3500)
        elif count >= 1:
            # Fill the main keyword search input
            target_box = search_inputs.last
            target_box.fill(query)
            page.keyboard.press("Enter")
            page.wait_for_timeout(3500)

        result_text = page.inner_text("body")
        citations = list(dict.fromkeys(re.findall(r"\b(?:19|20)\d{2}\s+(?:PLD|SCMR|CLC|PCrLJ|PTD|PLC|CLD|YLR|MLD|PLJ)\s+\d+\b", result_text)))
        print(f"  PLS citations detected: {len(citations)}")

        for cit in citations[:6]:
            idx = result_text.find(cit)
            excerpt = result_text[max(0, idx - 80):idx + 2500].strip()
            found.append({
                "id": cit,
                "title": f"{cit} - {excerpt[:110]}",
                "court": "Pakistan Law Site (PLD Publishers)",
                "topic_or_ground": query,
                "full_text": excerpt,
                "pdf_url": "https://pakistanlawsite.com",
                "saved_at": datetime.utcnow().isoformat()
            })
    except Exception as e:
        print(f"  PLS note: {e}")
    return found

def research_lhc_and_scp(page, query):
    found = []
    q_low = query.lower()

    # 2. Lahore High Court Reported Judgments
    print(f"[2/3] Scanning Lahore High Court portal for '{query}'...")
    try:
        page.goto("https://lhc.gov.pk", timeout=30000, wait_until="networkidle")
        page.wait_for_timeout(2000)
        rows = page.locator("table tr")
        row_count = rows.count()
        print(f"  LHC table rows loaded: {row_count}")
        for i in range(row_count):
            txt = rows.nth(i).inner_text().strip()
            if q_low in txt.lower() and len(txt) > 25:
                link = rows.nth(i).locator("a").first
                pdf_url = link.get_attribute("href") if link.count() else ""
                if pdf_url and not pdf_url.startswith("http"):
                    pdf_url = "https://lhc.gov.pk" + ("" if pdf_url.startswith("/") else "/") + pdf_url
                cit_m = re.search(r"\b20\d{2}\s+LHC\s+\d+\b", txt)
                cid = cit_m.group(0) if cit_m else f"LHC-{abs(hash(txt)) % 100000}"
                found.append({
                    "id": cid,
                    "title": txt[:140],
                    "court": "Lahore High Court",
                    "topic_or_ground": query,
                    "full_text": txt,
                    "pdf_url": pdf_url or "",
                    "saved_at": datetime.utcnow().isoformat()
                })
                if len(found) >= 5:
                    break
    except Exception as e:
        print(f"  LHC note: {e}")

    # 3. Supreme Court of Pakistan Latest Judgments
    print(f"[3/3] Scanning Supreme Court of Pakistan portal for '{query}'...")
    try:
        page.goto("https://scp.gov.pk", timeout=30000, wait_until="networkidle")
        page.wait_for_timeout(2000)
        rows = page.locator("table tr")
        row_count = rows.count()
        print(f"  SCP table rows loaded: {row_count}")
        for i in range(row_count):
            txt = rows.nth(i).inner_text().strip()
            if q_low in txt.lower() and len(txt) > 25:
                link = rows.nth(i).locator("a").first
                pdf_url = link.get_attribute("href") if link.count() else ""
                if pdf_url and not pdf_url.startswith("http"):
                    pdf_url = "https://scp.gov.pk" + ("" if pdf_url.startswith("/") else "/") + pdf_url
                cit_m = re.search(r"\b20\d{2}\s+(?:SCMR|PLD|SCP)\s+\d+\b", txt)
                cid = cit_m.group(0) if cit_m else f"SCP-{abs(hash(txt)) % 100000}"
                found.append({
                    "id": cid,
                    "title": txt[:140],
                    "court": "Supreme Court of Pakistan",
                    "topic_or_ground": query,
                    "full_text": txt,
                    "pdf_url": pdf_url or "",
                    "saved_at": datetime.utcnow().isoformat()
                })
                if len(found) >= 10:
                    break
    except Exception as e:
        print(f"  SCP note: {e}")

    return found

if __name__ == "__main__":
    print("=== WARIS LAW FIRM: PLAYWRIGHT AUTOMATED CASE LAW RESEARCH ENGINE ===")
    with sync_playwright() as p:
        # headless=False opens a visible Chrome window so you can watch it log in & search live!
        browser = p.chromium.launch(headless=False)
        context = browser.new_context(ignore_https_errors=True)
        page = context.new_page()

        while True:
            q = input("\nEnter Citation (e.g. 2024 SCMR 112), Legal Ground, or Topic (or 'exit'): ").strip()
            if not q or q.lower() == "exit":
                break
            pls_cases = research_pakistan_law_site(page, q)
            court_cases = research_lhc_and_scp(page, q)
            all_cases = pls_cases + court_cases
            print(f"\nTotal judgments extracted: {len(all_cases)}")
            if all_cases:
                push_to_supabase(all_cases)
            else:
                print("Tip: Check the opened browser window to see if PLS asked for a specific menu click.")

        browser.close()