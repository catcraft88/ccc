#!/usr/bin/env python3
"""สร้างลิงก์สั้นของร้าน เช่น ccc-craft.com/line → แชต LINE ร้าน

แต่ละลิงก์เป็นโฟลเดอร์ที่มี index.html เล็ก ๆ ทำหน้าที่พาไปยังปลายทาง
(GitHub Pages ตั้ง redirect เองไม่ได้ จึงใช้หน้าเว็บพาไปแทน)

ใช้งาน:  python3 scripts/make_short_links.py
เพิ่ม/แก้ลิงก์: แก้ LINKS ด้านล่าง แล้วรันใหม่ (โฟลเดอร์ที่ไม่มีใน LINKS แล้วจะไม่ถูกลบเอง)

ถ้า index.html มีโค้ด Cloudflare Web Analytics (data-cf-beacon) หน้าลิงก์สั้นจะใส่โค้ดเดียวกัน
เพื่อนับจำนวนคนที่กดลิงก์/สแกน QR แล้วค่อยพาไปปลายทาง
"""
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://ccc-craft.com/'

# path: (ปลายทาง, ชื่อที่แสดงระหว่างพาไป)
LINKS = {
    # ช่องทางติดต่อ / โซเชียล
    'line': ('https://line.me/R/ti/p/@496czvao', 'LINE @496czvao'),
    'fb': ('https://www.facebook.com/cat.craft.custom', 'Facebook'),
    'ig': ('https://www.instagram.com/ccc.craft', 'Instagram'),
    'tiktok': ('https://www.tiktok.com/@ccc.craft', 'TikTok'),
    'shopee': ('https://shopee.co.th/shop/66062662', 'Shopee'),
    # หน้าในเว็บ
    'tattoo': ('/#tattoo', 'Temporary Tattoo'),
    'polaroid': ('/#polaroid', 'Polaroid / Cheki'),
    'photoprint': ('/#photoprint', 'Photo Print'),
    'photocard': ('/#photocard', 'Photo Card'),
    'namecard': ('/#namecard', 'Name Card'),
    'pvc': ('/#pvc', 'PVC Card'),
    'sticker': ('/#sticker', 'Sticker'),
    'keychain': ('/#keychain', 'Acrylic Keychain'),
    'minicd': ('/#minicd', 'Mini CD Keychain'),
    'roundbadge': ('/#roundbadge', 'Round Badge'),
    'prices': ('/#prices', 'ตารางราคาทั้งหมด'),
    'order': ('/#order', 'สั่งซื้อ'),
    'faq': ('/#faq', 'คำถามที่พบบ่อย'),
    'contact': ('/#contact', 'ติดต่อเรา'),
}

PAGE = """<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · CCC 猫 Cat Craft Custom</title>
<meta name="robots" content="noindex">
<meta property="og:site_name" content="CCC 猫 Cat Craft Custom">
<meta property="og:title" content="{title} · CCC 猫 Cat Craft Custom">
<meta property="og:description" content="รับผลิตแทททูชั่วคราว บริการพิมพ์รูปภาพ โพลารอยด์ และอื่นๆ อีกมากมาย">
<meta property="og:image" content="{site}og-image.png?v=2">
<meta property="og:url" content="{site}{path}/">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="/favicon.png">
{refresh}<style>
body {{ margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: system-ui, sans-serif;
  background: linear-gradient(160deg, #efeaff, #e4f1fb); color: #5f5b6a; text-align: center; }}
a {{ color: #7a62d6; font-weight: 600; }}
img {{ width: 72px; height: 72px; border-radius: 18px; }}
</style>
<script>var go = function () {{ location.replace({dest_js}); }};</script>
{beacon}</head>
<body>
<main>
<img src="/icon-192.png" alt="">
<p>กำลังไปที่ {title}…</p>
<p><a href="{dest}">ถ้าไม่ไปเอง กดที่นี่</a></p>
</main>
</body>
</html>
"""


def beacon_tag():
    """ดึงโค้ด Cloudflare Web Analytics จาก index.html (ถ้ามี)"""
    with open(os.path.join(ROOT, 'index.html'), encoding='utf-8') as f:
        m = re.search(r"data-cf-beacon='([^']+)'", f.read())
    return m.group(1) if m else None


def main():
    token_json = beacon_tag()
    for path, (dest, title) in LINKS.items():
        if token_json:
            # รอโค้ดนับสถิติโหลดก่อน (นานสุด 0.9 วินาที) แล้วค่อยพาไป
            beacon = ("<script defer src=\"https://static.cloudflareinsights.com/beacon.min.js\" "
                      "data-cf-beacon='" + token_json + "' onload=\"setTimeout(go, 150)\" onerror=\"go()\"></script>\n"
                      "<script>setTimeout(go, 900);</script>\n")
            refresh = '<meta http-equiv="refresh" content="2;url=' + html.escape(dest) + '">\n'
        else:
            beacon = '<script>go();</script>\n'
            refresh = '<meta http-equiv="refresh" content="0;url=' + html.escape(dest) + '">\n'
        out = PAGE.format(title=html.escape(title), site=SITE, path=path, dest=html.escape(dest),
                          dest_js=json.dumps(dest), refresh=refresh, beacon=beacon)
        d = os.path.join(ROOT, path)
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, 'index.html'), 'w', encoding='utf-8') as f:
            f.write(out)
    print('สร้าง', len(LINKS), 'ลิงก์' + (' (มีนับสถิติ)' if token_json else ''))


if __name__ == '__main__':
    main()
