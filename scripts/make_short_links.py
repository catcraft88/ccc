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
    'order': ('/#order', 'คิดราคา'),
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
<meta property="og:title" content="{og_title}">
<meta property="og:description" content="{og_desc}">
<meta name="description" content="{og_desc}">
<meta property="og:image" content="{site}og-image.png?v=2">
<meta property="og:url" content="{site}{path}/">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="/favicon.png">
{prefetch}{refresh}<style>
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


DEFAULT_DESC = 'รับผลิตแทททูชั่วคราว บริการพิมพ์รูปภาพ โพลารอยด์ และอื่นๆ อีกมากมาย'


def load_products():
    with open(os.path.join(ROOT, 'assets', 'data', 'products.json'), encoding='utf-8') as f:
        return json.load(f)['products']


def all_prices(obj):
    """ราคาทุกตัวที่อยู่ในข้อมูลสินค้า (ทุกระดับ)"""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k == 'price' and isinstance(v, (int, float)):
                yield v
            else:
                yield from all_prices(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from all_prices(v)


def baht(n):
    return f'{n:,.0f}'


def previews(products):
    """ข้อความการ์ดตัวอย่างลิงก์ตอนส่งในแชท: path -> (หัวข้อ, คำอธิบาย)
    ราคาดึงจาก assets/data/products.json จึงตรงกับหน้าเว็บเสมอ (แก้ราคาแล้วรันสคริปต์นี้ใหม่)"""
    p = products
    lo = {k: min(all_prices(v)) for k, v in p.items() if any(True for _ in all_prices(v))}
    # พิมพ์รูป: ใช้ราคาปกติ ไม่นับราคาส่งโปสการ์ด (ต้องสั่ง 31 ใบขึ้นไป)
    lo['photoprint'] = min(s['price'] for s in p['photoprint']['sizes'])
    nc = p['namecard']
    cd = p['minicd']
    film_count = len(p['photocard']['films'])
    rb_tiers = p['roundbadge']['tiers']
    out = {
        'tattoo': ('Temporary Tattoo แทททูลอกลายน้ำ',
                   'กันน้ำ กันเหงื่อ ติดทน · ส่งลายให้ร้านประเมินราคาได้เลย'),
        'polaroid': (f"Polaroid / Cheki · ใบละ {baht(lo['polaroid'])} บาท",
                     'โพลารอยด์ เชกิ ฟิล์มแท้ Fujifilm instax mini · ดูรายละเอียดและราคาในเว็บ'),
        'photoprint': (f"Photo Print พิมพ์รูป · เริ่มต้น {baht(lo['photoprint'])} บาท",
                       'รูปติดบัตร โปสการ์ด 4×6 Photo Booth A5 A4 · เลือกผิวกระดาษได้ · ดูตารางราคาเต็มในเว็บ'),
        'photocard': (f"Photo Card โฟโต้การ์ด · เริ่มต้นใบละ {baht(lo['photocard'])} บาท",
                      f'พิมพ์ 1–2 ด้าน · เคลือบฟิล์ม {film_count} แบบ · ฟอยล์ทอง เงิน โฮโลแกรม · ดูตารางราคาเต็มในเว็บ'),
        'namecard': (f"Name Card นามบัตร · {nc['piecesPerSet']} ใบ เริ่มต้น {baht(min(nc['printPrice'].values()))} บาท",
                     'พิมพ์ 1–2 ด้าน · ผิวด้านหรือเงา · ดูตารางราคาเต็มในเว็บ'),
        'pvc': (f"PVC Card บัตรพลาสติก · เริ่มต้นใบละ {baht(lo['pvc'])} บาท",
                'พิมพ์ 1–2 ด้าน · ผิวมันหรือผิวด้าน · ดูตารางราคาเต็มในเว็บ'),
        'sticker': (f"Sticker สติ๊กเกอร์ · A4 เริ่มต้นแผ่นละ {baht(min(m['price'] for m in p['sticker']['materials']))} บาท",
                    'มันวาว ด้าน · เคลือบฟิล์ม · ไดคัทได้ · ดูตารางราคาเต็มในเว็บ'),
        'keychain': (f"Acrylic Keychain พวงกุญแจอะคริลิค · ชิ้นละ {baht(lo['keychain'])} บาท",
                     f"มีให้เลือก {len(p['keychain']['options'])} ทรง · ดูขนาดและราคาในเว็บ"),
        'minicd': (f"Mini CD Keychain พวงกุญแจซีดีจิ๋ว · ชิ้นละ {baht(cd['price'])} บาท",
                   f"แบบ NFC {baht(cd['nfcPrice'])} บาท · {cd['note']}"),
        'roundbadge': (f"Round Badge เข็มกลัดวงกลม · ชิ้นละ {baht(min(x['price'] for x in rb_tiers))}–{baht(max(x['price'] for x in rb_tiers))} บาท",
                       ' · '.join(
                           f"{a['min']}–{b['min'] - 1} ชิ้น {baht(a['price'])}฿" if b else f"{a['min']} ชิ้นขึ้นไป {baht(a['price'])}฿"
                           for a, b in zip(rb_tiers, rb_tiers[1:] + [None]))
                       + f" · เคลือบฟิล์ม +{baht(p['roundbadge']['filmAdd'])}฿"),
        'prices': ('ตารางราคาทั้งหมด · CCC 猫 Cat Craft Custom',
                   f"โฟโต้การ์ดเริ่ม {baht(lo['photocard'])} บาท · พิมพ์รูปเริ่ม {baht(lo['photoprint'])} บาท · "
                   f"พวงกุญแจ {baht(lo['keychain'])} บาท · ราคาทุกสินค้าในหน้าเดียว ไม่มีมัดจำ"),
    }
    return out


def beacon_tag():
    """ดึงโค้ด Cloudflare Web Analytics จาก index.html (ถ้ามี)"""
    with open(os.path.join(ROOT, 'index.html'), encoding='utf-8') as f:
        m = re.search(r"data-cf-beacon='([^']+)'", f.read())
    return m.group(1) if m else None


def main():
    token_json = beacon_tag()
    cards = previews(load_products())
    for path, (dest, title) in LINKS.items():
        if token_json:
            # รอโค้ดนับสถิติโหลดก่อน (นานสุด 0.6 วินาที) แล้วค่อยพาไป
            # ระหว่างรอ หน้าเว็บหลักโหลดล่วงหน้าไปด้วย (link rel=prefetch) จึงเปิดได้เร็วขึ้น
            beacon = ("<script defer src=\"https://static.cloudflareinsights.com/beacon.min.js\" "
                      "data-cf-beacon='" + token_json + "' onload=\"setTimeout(go, 150)\" onerror=\"go()\"></script>\n"
                      "<script>setTimeout(go, 600);</script>\n")
            refresh = '<meta http-equiv="refresh" content="1;url=' + html.escape(dest) + '">\n'
        else:
            beacon = '<script>go();</script>\n'
            refresh = '<meta http-equiv="refresh" content="0;url=' + html.escape(dest) + '">\n'
        og_title, og_desc = cards.get(path, (title + ' · CCC 猫 Cat Craft Custom', DEFAULT_DESC))
        out = PAGE.format(title=html.escape(title), site=SITE,
                          og_title=html.escape(og_title), og_desc=html.escape(og_desc),
                          prefetch='<link rel="prefetch" href="/">\n' if dest.startswith('/') else '', path=path, dest=html.escape(dest),
                          dest_js=json.dumps(dest), refresh=refresh, beacon=beacon)
        d = os.path.join(ROOT, path)
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, 'index.html'), 'w', encoding='utf-8') as f:
            f.write(out)
    print('สร้าง', len(LINKS), 'ลิงก์' + (' (มีนับสถิติ)' if token_json else ''))


if __name__ == '__main__':
    main()
