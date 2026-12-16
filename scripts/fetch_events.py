#!/usr/bin/env python3
"""ดึงตารางงานคอสเพลย์จาก Props&Ops (https://propsops.com/event/) มาเก็บเป็น events.json

Props&Ops อนุญาตให้นำข้อมูลไปใช้ โดยให้เครดิตและ/หรือลิงก์กลับไปที่เว็บของเขา
หน้าเว็บของเราจึงแสดง "ข้อมูลจาก Props&Ops" พร้อมลิงก์ทุกครั้ง

ใช้งาน:  python3 scripts/fetch_events.py [ไฟล์ปลายทาง]   (ค่าเริ่มต้น: events.json)

ระบบกันพัง: ถ้าอ่านหน้าเว็บไม่ได้ หรือได้งานน้อยผิดปกติ (เช่น Props&Ops เปลี่ยนหน้าเว็บ)
สคริปต์จะจบด้วย error และไม่เขียนทับไฟล์เดิม หน้าเว็บจึงยังแสดงข้อมูลชุดก่อนหน้า
"""
import datetime as dt
import html
import json
import os
import re
import sys
import urllib.parse
import urllib.request

SOURCE_URL = "https://propsops.com/event/"
MIN_EVENTS = 5  # อ่านได้น้อยกว่านี้ = น่าจะผิดปกติ ไม่เขียนทับ
TH_MONTHS = {
    "ม.ค": 1, "ก.พ": 2, "มี.ค": 3, "เม.ย": 4, "พ.ค": 5, "มิ.ย": 6,
    "ก.ค": 7, "ส.ค": 8, "ก.ย": 9, "ต.ค": 10, "พ.ย": 11, "ธ.ค": 12,
}
# สถานะตามไอคอนของ Props&Ops
STATUSES = {"confirmed", "waiting", "preannounce", "observed", "caution", "postponed", "canceled"}
BANGKOK_TZ = dt.timezone(dt.timedelta(hours=7))
# โลโก้งาน: เก็บสำเนาไว้ในเว็บเรา ไม่ดึงรูปจากเซิร์ฟเวอร์ของ Props&Ops ทุกครั้งที่มีคนเปิดเว็บ
LOGO_DIR = "assets/images/events"
LOGO_HOSTS = {"propsops.net", "propsops.com", "www.propsops.com"}
LOGO_MAX_BYTES = 400_000


def fetch_bytes(url, limit=None):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; ccc-events/1.0)"})
    with urllib.request.urlopen(req, timeout=30) as res:
        return res.read(limit + 1 if limit else -1)


def fetch(url):
    return fetch_bytes(url).decode("utf-8", "replace")


def logo_url(cell):
    m = re.search(r'<img[^>]+src="([^"]*/event/logo/[^"]+\.(?:png|jpe?g|gif|webp))"', cell, re.I)
    if not m:
        return None
    url = urllib.parse.urljoin(SOURCE_URL, m.group(1))
    return url if urllib.parse.urlparse(url).hostname in LOGO_HOSTS else None


def save_logo(url, root):
    """ดาวน์โหลดโลโก้ (ถ้ายังไม่มี) คืน path ในเว็บ เช่น assets/images/events/2027-ERA21.png"""
    parts = urllib.parse.urlparse(url).path.split("/")
    name = re.sub(r"[^A-Za-z0-9._-]", "", "-".join(parts[-2:]))
    if not name or not re.search(r"\.(png|jpe?g|gif|webp)$", name, re.I):
        return None
    rel = f"{LOGO_DIR}/{name}"
    dest = os.path.join(root, rel)
    if os.path.exists(dest):
        return rel
    try:
        data = fetch_bytes(url, LOGO_MAX_BYTES)
    except Exception as exc:  # ไม่มีโลโก้ก็ยังแสดงงานได้
        print(f"  โหลดโลโก้ไม่ได้ {url}: {exc}")
        return None
    sigs = (b"\x89PNG", b"\xff\xd8\xff", b"GIF8", b"RIFF")
    if len(data) > LOGO_MAX_BYTES or not data.startswith(sigs):
        print(f"  ข้ามโลโก้ {url}: ไม่ใช่รูป หรือใหญ่เกิน")
        return None
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "wb") as f:
        f.write(data)
    return rel


def text(fragment):
    fragment = re.sub(r"<br\s*/?>", " ", fragment, flags=re.I)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def parse_dates(raw, year):
    """'19 ธ.ค' / '19-20 ธ.ค' / '31 ธ.ค - 1 ม.ค' -> (start, end) เป็น date"""
    month_re = "|".join(re.escape(m) for m in sorted(TH_MONTHS, key=len, reverse=True))
    parts = re.findall(r"(\d{1,2})(?:\s*-\s*(\d{1,2}))?\s*(" + month_re + r")\.?", raw)
    if not parts:
        return None
    days = []
    for d1, d2, mon in parts:
        m = TH_MONTHS[mon]
        days.append((m, int(d1)))
        if d2:
            days.append((m, int(d2)))
    start_m, start_d = days[0]
    end_m, end_d = days[-1]
    try:
        start = dt.date(year, start_m, start_d)
        end = dt.date(year + (1 if end_m < start_m else 0), end_m, end_d)
    except ValueError:
        return None
    return start, end


PROVINCE_ALIASES = {"กรุงเทพ": "กรุงเทพฯ", "กทม": "กรุงเทพฯ", "โคราช": "นครราชสีมา"}
NOT_PROVINCE = re.compile(r"^(มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)$")


def province_of(venue, tags):
    """จังหวัด: ดู "จ.xxx" ในสถานที่ก่อน ไม่มีค่อยดูแท็กของแถว (Props&Ops ใส่ชื่อจังหวัดไว้ในแท็ก)"""
    m = re.search(r"จ\.\s*([^\s,)]+)", venue)
    if m:
        return m.group(1)
    thai = [t for t in tags.split() if re.match(r"^[\u0E00-\u0E7F]+$", t) and not NOT_PROVINCE.match(t)]
    for t in thai:
        if t in PROVINCE_ALIASES:
            return PROVINCE_ALIASES[t]
    for t in thai:
        if t in KNOWN_PROVINCES:
            return t
    return ""


KNOWN_PROVINCES = set("""กระบี่ กาญจนบุรี กาฬสินธุ์ กำแพงเพชร ขอนแก่น จันทบุรี ฉะเชิงเทรา ชลบุรี ชัยนาท ชัยภูมิ ชุมพร
เชียงราย เชียงใหม่ ตรัง ตราด ตาก นครนายก นครปฐม นครพนม นครราชสีมา นครศรีธรรมราช นครสวรรค์ นนทบุรี นราธิวาส
น่าน บึงกาฬ บุรีรัมย์ ปทุมธานี ประจวบคีรีขันธ์ ปราจีนบุรี ปัตตานี พระนครศรีอยุธยา อยุธยา พะเยา พังงา พัทลุง พิจิตร
พิษณุโลก เพชรบุรี เพชรบูรณ์ แพร่ ภูเก็ต มหาสารคาม มุกดาหาร แม่ฮ่องสอน ยโสธร ยะลา ร้อยเอ็ด ระนอง ระยอง ราชบุรี
ลพบุรี ลำปาง ลำพูน เลย ศรีสะเกษ สกลนคร สงขลา สตูล สมุทรปราการ สมุทรสงคราม สมุทรสาคร สระแก้ว สระบุรี สิงห์บุรี
สุโขทัย สุพรรณบุรี สุราษฎร์ธานี สุรินทร์ หนองคาย หนองบัวลำภู อ่างทอง อำนาจเจริญ อุดรธานี อุตรดิตถ์ อุทัยธานี
อุบลราชธานี พัทยา""".split())


def parse(page):
    # ไล่อ่านตามลำดับในหน้า เพื่อรู้ว่าแต่ละงานอยู่ใต้หัวข้อปีไหน
    token_re = re.compile(
        r"ตารางงานคอสเพลย์ปี พ\.ศ\.\s*(\d{4})"
        r'|<tr class="([^"]*)" bgcolor="#CCCCCC" height="150">(.*?)</tr>',
        re.S,
    )
    year = None
    events = []
    for m in token_re.finditer(page):
        if m.group(1):
            year = int(m.group(1)) - 543
            continue
        if year is None:
            continue
        body = m.group(3)
        cells = re.findall(r"<td\b[^>]*>(.*?)</td>", body, re.S)
        if len(cells) < 6:
            continue
        name_m = re.search(r"\.:\s*(.*?)\s*:\.", cells[1], re.S)
        name = text(name_m.group(1)) if name_m else text(cells[1])
        dates = parse_dates(text(cells[2]), year)
        venue_m = re.search(r'class="location"[^>]*>(.*?)(?:<img|<hr)', cells[3], re.S)
        venue = text(venue_m.group(1) if venue_m else cells[3])
        venue = re.sub(r"\s*-\s*To Be Announced\s*-.*", "", venue).strip()
        links = re.findall(r'href="(https?://[^"]+)"', cells[4])
        status_m = re.search(r"status_([a-z]+)\.gif", cells[5])
        status = status_m.group(1) if status_m else ""
        if not name or not dates:
            continue
        events.append({
            "name": name,
            "start": dates[0].isoformat(),
            "end": dates[1].isoformat(),
            "venue": venue or "รอประกาศสถานที่",
            "province": province_of(venue, m.group(2)),
            "link": links[0] if links else SOURCE_URL,
            "status": status if status in STATUSES else "unknown",
            "contest": "cat_cosplaycontest" in body,
            "_logo_url": logo_url(cells[1]),
        })
    return events


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "events.json"
    events = parse(fetch(SOURCE_URL))
    if len(events) < MIN_EVENTS:
        sys.exit(f"อ่านได้แค่ {len(events)} งาน น้อยผิดปกติ ไม่เขียนทับ {out} (Props&Ops อาจเปลี่ยนหน้าเว็บ)")
    today = dt.datetime.now(BANGKOK_TZ).date().isoformat()
    events = sorted((e for e in events if e["end"] >= today), key=lambda e: (e["start"], e["name"]))
    root = os.path.dirname(os.path.abspath(out))
    used = set()
    for e in events:
        src = e.pop("_logo_url")
        logo = save_logo(src, root) if src and e["status"] == "confirmed" else None
        if logo:
            e["logo"] = logo
            used.add(os.path.basename(logo))
    # ลบโลโก้ของงานที่จบไปแล้ว
    logo_dir = os.path.join(root, LOGO_DIR)
    if os.path.isdir(logo_dir):
        for f in os.listdir(logo_dir):
            if f not in used:
                os.remove(os.path.join(logo_dir, f))
    data = {
        "source": "Props&Ops",
        "source_url": SOURCE_URL,
        "updated": dt.datetime.now(BANGKOK_TZ).isoformat(timespec="minutes"),
        "events": events,
    }
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write("\n")
    counts = {}
    for e in events:
        counts[e["status"]] = counts.get(e["status"], 0) + 1
    print(f"เขียน {out}: {len(events)} งาน {counts}")


if __name__ == "__main__":
    main()
