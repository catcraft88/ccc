/* พรีวิวโฟโต้การ์ด (หน้า #photocard)
   การ์ด 3D หมุน/พลิกได้ · ลองใส่รูปของตัวเอง (อยู่ในเครื่องเท่านั้น ไม่อัปโหลด) · จำลองฟิล์มแต่ละแบบ
   ตัวเลือกการเคลือบอ่าน/เปลี่ยนผ่าน window.cccPhotocard ซึ่งกล่องสั่งซื้อใน index.html สร้างไว้
   ฟิล์ม/ฟอยล์ที่ยังไม่อยู่ใน READY จะขึ้นว่า "รออัปเดต" (ยังสั่งได้ตามปกติ) */
(function () {
    'use strict';
    if (window.cccPhotocardPreview) return;
    window.cccPhotocardPreview = true;
    const $ = (id) => document.getElementById(id);
    const Q = (s, r) => (r || document).querySelector(s);
    const QA = (s, r) => Array.from((r || document).querySelectorAll(s));
    const card = $('pvCard'),
        scene = $('pvScene'),
        front = $('pvFront'),
        back = $('pvBack');
    if (!card || !scene) return;
    const CARD_IN = 5.5 / 2.54;
    const SAMPLE = 'assets/images/photocard-sample.webp';
    const SAMPLE_FOIL = "url('assets/images/photocard-sample-foil.png')";
    const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* ===== ไฟกลาง: ไฟชุดเดียวใช้ร่วมกันทุกฟิล์ม (ตั้งค่าที่นี่ที่เดียว) =====
       3 ส่วนแบบไฟถ่ายสินค้า: ไฟหลัก (ซ้ายหน้า ดวงใหญ่นุ่ม 100%) + ไฟเสริม (ขวาหน้า FILL) + แสงรอบห้อง (AMB ทุกมุม)
       → ทิศแสงชัดว่ามาจากซ้ายหน้า แต่หันออกจากไฟหลักก็ยังเห็นฟิล์ม ไม่มืดสนิท
       ทุกฟิล์มอ่านค่าชุดเดียวกันจากหน้าการ์ด:
         --lx/--ly = จุดสะท้อนไฟหลักบนการ์ด (%, ออกนอกการ์ดได้) · --fx/--fy = จุดสะท้อนไฟเสริม
         --lg = ไฟหลักตกบนการ์ดแค่ไหน (0–1) · --lt = เอียงออกจากท่าวางตรงแล้วแค่ไหน (0–1, ครบที่ ~10°) · --ls = แบบเดียวกันแต่ช้ากว่า (ครบที่ ~20°)
         --px/--py = มุมเอียงรวม (50 = วางตรง) สำหรับสีที่เลื่อนตามมุม
       ทิศแสง = มุมเอียงการ์ด (ลากนิ้ว/เมาส์) + เอียงมือถือ (ไจโร) · กลิตเตอร์ลอยช้าๆ เองตอนไม่แตะด้วย
       (ฟิล์มอื่นนิ่งตอนไม่แตะ: อัปเดต CSS ทุกเฟรมกินเครื่อง)
       ตอนวางตรง จุดแสงอยู่นอกขอบซ้ายบน (เห็นแสงจางๆ ที่มุม) · หันการ์ดเข้าหาไฟ (เอียงซ้าย/เงยขึ้น) จุดแสงเลื่อนเข้ากลาง */
    const LIGHT_X = -9, // องศา (ครึ่งมุม): ไฟหลักอยู่ซ้ายหน้า ~18° จากแนวสายตา
        LIGHT_Y = -5, // องศา (ครึ่งมุม): สูงกว่าสายตา ~10°
        FILL_X = 10, // ไฟเสริมอยู่ขวาหน้า ~20°
        FILL_Y = -5,
        FILL = 0.4, // ความแรงไฟเสริม
        AMB = 0.12, // แสงรอบห้อง (ฟิล์มไม่หายทุกมุม)
        LIGHT_K = 300, // จุดแสงเลื่อน ~5% ของความกว้างการ์ดต่อการเอียง 1°
        CARD_AR = 55 / 85,
        DEG = Math.PI / 180;
    const lightX = (tx) => 50 + LIGHT_K * Math.tan(Math.max(-70, Math.min(70, tx)) * DEG),
        lightY = (ty) => 50 + LIGHT_K * CARD_AR * Math.tan(Math.max(-70, Math.min(70, ty)) * DEG);
    const LX0 = lightX(LIGHT_X).toFixed(1); // ตำแหน่งจุดแสงตอนวางตรง
    const LIGHT_AT = 'calc(var(--lx,50) * 1%) calc(var(--ly,50) * 1%)';
    const FILL_AT = 'calc(var(--fx,50) * 1%) calc(var(--fy,50) * 1%)';
    /* มาสก์ "ส่วนที่โดนแสง" ของลาย: ลาย ∩ (ไฟหลัก + ไฟเสริม + แสงรอบห้อง) · kw/kh = ขนาดวงไฟหลัก (%) */
    /* ox = เลื่อนวงไฟไปทางขวา (%) ให้ลายชุดนี้สว่างคนละมุมกับชุดอื่น
       hold = ไม่ให้วงไฟออกนอกการ์ดเกินนี้ (% ของการ์ด) → เอียงสุดลายที่ขอบยังสว่าง ไม่มืดทั้งใบ */
    function setLitMask(el, pattern, kw, kh, ox = 0, hold = 0) {
        const at = (x, y) => {
            let ax = ox ? `calc(var(${x},50) * 1% + ${ox}%)` : `calc(var(${x},50) * 1%)`,
                ay = `calc(var(${y},50) * 1%)`;
            if (hold) {
                ax = `clamp(${-hold}%, ${ax}, ${100 + hold}%)`;
                ay = `clamp(${-hold}%, ${ay}, ${100 + hold}%)`;
            }
            return `${ax} ${ay}`;
        },
            key = `radial-gradient(ellipse ${kw}% ${kh}% at ${at('--lx', '--ly')},#000 0%,#000 45%,transparent 92%)`,
            fill = `radial-gradient(ellipse ${kw * 1.2}% ${kh * 1.2}% at ${at('--fx', '--fy')},rgba(0,0,0,${FILL}) 0%,rgba(0,0,0,${FILL}) 35%,transparent 92%)`,
            amb = `linear-gradient(rgba(0,0,0,${AMB}),rgba(0,0,0,${AMB}))`,
            st = el.style;
        st.maskImage = st.webkitMaskImage = `${pattern},${key},${fill},${amb}`;
        st.maskSize = st.webkitMaskSize = '100% 100%';
        st.maskRepeat = st.webkitMaskRepeat = 'no-repeat';
        st.maskComposite = 'intersect,add,add,add';
        st.webkitMaskComposite = 'source-in,source-over,source-over,source-over';
    }

    /* ===== ลายฟิล์ม ===== */
    const R = Math.random;
    const svgUrl = (s) => `url('data:image/svg+xml,${encodeURIComponent(s).replace(/'/g, '%27')}')`;
    const canvasUrl = (n, draw) => {
        const c = document.createElement('canvas');
        c.width = c.height = n;
        draw(c.getContext('2d'), n);
        return `url(${c.toDataURL()})`;
    };
    /* ลายฟิล์มโฮโลแกรม (ดาว/หัวใจ): วาดบน canvas ขนาดเทียบการ์ดกว้าง 55 มม.
       สุ่มแบบมีเมล็ด (ทุกครั้งได้ลายเดิม) วางไม่ให้ทับกัน → ใช้เป็น mask ของชั้นสี
       เป็น generator: ตัววาด yield เป็นช่วงๆ → แบ่งวาดทีละชิ้นเล็กได้ (ไม่ค้าง) · canvas อยู่ใน CPU (แปลงเป็นรูปไม่ต้องดึงจาก GPU) */
    function* holoMask(draw, layers = 1) {
        const W = 600,
            H = Math.round((600 * 85) / 55),
            mm = W / 55;
        const xs = Array.from({ length: layers }, () => {
            const c = document.createElement('canvas');
            c.width = W;
            c.height = H;
            const x = c.getContext('2d', { willReadFrequently: true });
            x.fillStyle = x.strokeStyle = '#000';
            return x;
        });
        let seed = 7;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const pts = [];
        const place = (r) => {
            for (let k = 0; k < 40; k++) {
                const px = rnd() * W,
                    py = rnd() * H;
                if (pts.every(([qx, qy, qr]) => Math.hypot(px - qx, py - qy) > (r + qr) * 1.15)) {
                    pts.push([px, py, r]);
                    return [px, py];
                }
            }
            return null;
        };
        yield* draw(xs[0], mm, rnd, place, xs);
        return xs.map((x) => x.canvas);
    }
    /* canvas → url สำหรับ mask: toBlob แปลงเบื้องหลัง หน้าเว็บไม่ต้องรอ (toDataURL ทำให้ค้าง) */
    const canvasToUrl = (c) =>
        new Promise((res) => {
            if (!c.toBlob) return res(`url(${c.toDataURL()})`);
            c.toBlob((b) => res(b ? `url(${URL.createObjectURL(b)})` : `url(${c.toDataURL()})`));
        });
    /* ลายฟิล์ม (ดาว/หัวใจ/ละอองดาว) เตรียมเมื่อต้องใช้เท่านั้น:
       การ์ดใหญ่ = ทำทันที · รูปย่อ = ทยอยทำทีละฟิล์มตอนเครื่องว่าง → เปิดหน้า/รีเฟรชไม่ค้าง
       ระหว่างรอ หน้านั้นยังไม่แสดงฟิล์ม · ลายเสร็จแล้ว applyCoat ซ้ำด้วยค่าล่าสุด (face._coat) */
    const MASK = {},
        MASK_BUILD = {},
        maskJob = {},
        maskWait = {},
        maskQ = [];
    let maskIdle = 0;
    const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 80));
    /* งานเบื้องหลัง (ลายรูปย่อ/กลิตเตอร์รูปย่อ) หยุดรอระหว่างการ์ดกำลังเอียงโชว์ (sweep) ไม่ให้แย่งเฟรม */
    let busyUntil = 0;
    const calm = (fn) =>
        idle(function go(dl) {
            const w = busyUntil - performance.now();
            if (w > 0) setTimeout(() => idle(go), w + 50);
            else fn(dl);
        });
    /* now = ทำให้เสร็จเดี๋ยวนี้ (การ์ดใหญ่) · ไม่งั้นแค่สร้างงานไว้ ให้ maskPump ทยอยทำ */
    function maskBuild(name, now) {
        let j = maskJob[name];
        if (!j) {
            j = maskJob[name] = { gen: MASK_BUILD[name](), done: false };
            j.p = new Promise((res) => (j.res = res)).then((m) => {
                MASK[name] = m;
                (maskWait[name] || []).forEach((f) => f._coat && applyCoat(f, ...f._coat));
                delete maskWait[name];
                return m;
            });
        }
        if (now) maskStep(j, Infinity);
        return j.p;
    }
    /* วาดต่ออีก ms มิลลิวินาที · วาดเสร็จแล้วแปลงเป็นรูปเบื้องหลัง → true */
    function maskStep(j, ms) {
        if (j.done) return true;
        const end = performance.now() + ms;
        let r;
        do r = j.gen.next();
        while (!r.done && performance.now() < end);
        if (!r.done) return false;
        j.done = true;
        const { cvs, ...extra } = r.value;
        Promise.all(cvs.map(canvasToUrl)).then((urls) => j.res({ urls, ...extra }));
        return true;
    }
    /* รูปย่อ: ทยอยวาดตอนเครื่องว่าง ครั้งละไม่เกิน ~8 มิลลิวินาที (ไม่ทันรู้สึกสะดุด) */
    function maskPump(dl) {
        maskIdle = 0;
        const name = maskQ[0];
        if (!name) return;
        if (!maskJob[name]) maskBuild(name);
        const ms = dl && dl.timeRemaining ? Math.max(4, Math.min(8, dl.timeRemaining())) : 6;
        if (maskStep(maskJob[name], ms)) maskQ.shift();
        if (maskQ.length) maskIdle = calm(maskPump);
    }
    function needMask(face, name) {
        if (MASK[name]) return MASK[name];
        (maskWait[name] || (maskWait[name] = new Set())).add(face);
        if (!face.closest('.pv-thumb')) maskBuild(name, true);
        else if (!(maskJob[name] && maskJob[name].done) && !maskQ.includes(name)) {
            maskQ.push(name);
            if (!maskIdle) maskIdle = calm(maskPump);
        }
        return null;
    }
    /* ดาว (ตามฟิล์มจริง): ประกาย 4 แฉกปลายยาว + แฉกเฉียงสั้น (ใหญ่ ไม่กี่ดวง) · ดาว 4 แฉกอ้วน (มากสุด)
       · ดาว 4 แฉกจิ๋ว · จุด */
    MASK_BUILD.star = function* () {
        const cvs = yield* holoMask(function* (x, mm, rnd, place) {
            // tips = รัศมีปลายแฉกแต่ละแฉก (วนรอบ) · inner = รัศมีเอวระหว่างแฉก
            const spark = (cx, cy, tips, inner) => {
                const n = tips.length;
                x.beginPath();
                for (let i = 0; i < n; i++) {
                    const a = (i * 2 * Math.PI) / n - Math.PI / 2,
                        b = a + Math.PI / n;
                    x.lineTo(cx + Math.cos(a) * tips[i], cy + Math.sin(a) * tips[i]);
                    x.lineTo(cx + Math.cos(b) * inner, cy + Math.sin(b) * inner);
                }
                x.closePath();
                x.fill();
            };
            for (let i = 0; i < 14; i++) {
                const r = (1.9 + rnd() * 0.8) * mm,
                    q = place(r * 0.5);
                if (q) spark(q[0], q[1], [r, r * 0.42, r, r * 0.42, r, r * 0.42, r, r * 0.42], r * 0.17);
            }
            yield;
            for (let i = 0; i < 110; i++) {
                const r = (0.8 + rnd() * 0.45) * mm,
                    q = place(r * 0.85);
                if (q) spark(q[0], q[1], [r, r, r, r], r * 0.42);
                if (i % 10 === 9) yield;
            }
            for (let i = 0; i < 70; i++) {
                const r = (0.45 + rnd() * 0.25) * mm,
                    q = place(r * 0.9);
                if (q) spark(q[0], q[1], [r, r, r, r], r * 0.42);
                if (i % 10 === 9) yield;
            }
            for (let i = 0; i < 50; i++) {
                const r = (0.25 + rnd() * 0.15) * mm,
                    q = place(r);
                if (q) {
                    x.beginPath();
                    x.arc(q[0], q[1], r, 0, Math.PI * 2);
                    x.fill();
                }
                if (i % 10 === 9) yield;
            }
        });
        return { cvs };
    };
    /* หัวใจ (ตามฟิล์มจริง): หัวใจ 3 ขนาด ตั้งตรง + สี่เหลี่ยมจิ๋วเส้นประ
       หัวใจ 1 ดวง = ร่องหัวใจซ้อนกันละเอียดจากจุดกลางถึงขอบ → ตอนเอียง วงที่สว่างย่อ/ขยายต่อเนื่อง 35% ↔ 95% ของดวง
       (ไม่เป็นชั้น) · ตอนไม่โดนไฟเห็นเป็นแผ่นหัวใจใสจางๆ ขอบนูนสีเงิน
       เส้นแสงแบบโฮโลแกรม: เนื้อเส้นยังเห็นรูปทะลุ ขอบเส้นสว่างกว่า สีขอบนอก/ขอบในเหลื่อมกันนิด + ฟุ้งจางๆ
       ใกล้จุดสะท้อนไฟหลัก กลางเส้นวาวขาวเงิน · ขอบร่องเข้มบางๆ (multiply) ให้เห็นบนรูปสีอ่อน
       วาดบน canvas (เฉพาะตอนแสงเปลี่ยน) ซ้อนแบบ screen · ความสว่างตามไฟ 3 ส่วน (setLitMask)
       วงสีมีชมพูต่อจากม่วงกลับไปแดง ช่วงฟ้า–น้ำเงิน–คราม ~45% · ท่าวางตรงอยู่ช่วงฟ้า/น้ำเงิน (HEART_HOFF) */
    const HEART_ST = [
        [0, [255, 59, 79]],
        [0.08, [255, 138, 42]],
        [0.15, [255, 225, 74]],
        [0.24, [79, 240, 122]],
        [0.33, [47, 216, 255]],
        [0.45, [40, 120, 255]],
        [0.58, [52, 72, 255]],
        [0.7, [120, 70, 255]],
        [0.84, [255, 79, 200]],
        [1, [255, 59, 79]],
    ];
    const HEART_HOFF = 0.42;
    /* ความเร็ว: ย่อ/ขยายครบรอบทุก ~37° ของการเอียง · สีเลื่อนครบวงทุก ~75° */
    const HEART_SPD = 1.5;
    const HEART_TINT = 0.6; // ความเข้มสีบนพื้นสว่าง
    const HEART_DS = 0.2; // ความหนาเส้น (สัดส่วนของขนาดดวง) ≈ 0.8 มม. ที่หัวใจ 8 มม.
    const heartRGB = (f) => {
        f = ((f % 1) + 1) % 1;
        let i = 0;
        while (HEART_ST[i + 1][0] < f) i++;
        const [p0, A] = HEART_ST[i],
            [p1, B] = HEART_ST[i + 1],
            a = (f - p0) / (p1 - p0);
        return `rgb(${A.map((v, k) => Math.round(v + (B[k] - v) * a)).join(',')})`;
    };
    // รูปหัวใจ (u,v ใน -1..1) · จุดกลางย่อ/ขยาย = (cx,cy)
    const HEART_BZ = [
        [-0.55, 0.38, -1, 0.05, -0.97, -0.38],
        [-0.93, -0.78, -0.42, -0.95, 0, -0.5],
        [0.42, -0.95, 0.93, -0.78, 0.97, -0.38],
        [1, 0.05, 0.55, 0.38, 0, 0.78],
    ];
    const heartPath = (p, cx, cy, h) => {
        const X = (u) => cx + u * h,
            Y = (v) => cy + (v + 0.08) * h;
        p.moveTo(X(0), Y(0.78));
        for (const b of HEART_BZ) p.bezierCurveTo(X(b[0]), Y(b[1]), X(b[2]), Y(b[3]), X(b[4]), Y(b[5]));
        p.closePath();
    };
    /* ตำแหน่งลาย (สุ่มมีเมล็ด ได้ลายเดิมทุกครั้ง) · ชั้น 0 = สี่เหลี่ยม · 1 = แผ่นหัวใจทึบ + สี่เหลี่ยม (ทำเงาใส)
       list = หัวใจ [cx, cy, ครึ่งความกว้าง] เป็นสัดส่วนของความกว้างการ์ด */
    MASK_BUILD.heart = function* () {
        const list = [];
        const cvs = yield* holoMask(
            function* (x0, mm, rnd, place, xs) {
                const W = x0.canvas.width;
                const box = (x, cx, cy, sz) => {
                    x.save();
                    x.translate(cx, cy);
                    x.lineWidth = sz * 0.2;
                    x.setLineDash([sz * 0.42, sz * 0.16]);
                    x.strokeRect(-sz / 2, -sz / 2, sz, sz);
                    x.restore();
                };
                for (const [n, w0, dw] of [
                    [8, 7.6, 1.4],
                    [11, 5.8, 1],
                    [12, 4.2, 0.7],
                ])
                    for (let i = 0; i < n; i++) {
                        const w = (w0 + rnd() * dw) * mm,
                            q = place(w * 0.6);
                        rnd(); // (เดิมใช้สุ่มมุมเอียง) หัวใจตั้งตรงทุกดวง · ยังเรียกไว้ให้ตำแหน่งลายเหมือนเดิม
                        if (!q) continue;
                        list.push([q[0] / W, q[1] / W, w / 2 / W]);
                        const p = new Path2D();
                        heartPath(p, q[0], q[1], w / 2);
                        // เงาใส: แผ่นหัวใจจางๆ + ขอบนูนสีเงิน
                        xs[1].globalAlpha = 0.3;
                        xs[1].fill(p);
                        xs[1].globalAlpha = 1;
                        xs[1].lineWidth = 0.22 * mm * Math.max(0.6, Math.min(1, w / (8 * mm)));
                        xs[1].stroke(p);
                        if (i % 4 === 3) yield;
                    }
                for (let i = 0; i < 75; i++) {
                    const sz = (1.25 + rnd() * 0.5) * mm,
                        q = place(sz * 0.8);
                    if (q) {
                        box(xs[0], q[0], q[1], sz);
                        xs[1].globalAlpha = 0.6;
                        box(xs[1], q[0], q[1], sz);
                        xs[1].globalAlpha = 1;
                    }
                    if (i % 15 === 14) yield;
                }
            },
            2,
        );
        return { cvs, list };
    };
    /* ขนาดวงที่สว่าง (0–1 ของดวง) + เลื่อนสี ตามมุมเอียง px/py (เฟสเดียวกับสี่เหลี่ยม) */
    const heartPhase = (px, py) => {
        const off = px * HEART_SPD + py * HEART_SPD * 0.5,
            v = off / 100,
            u = 1 - Math.abs(2 * (v - Math.floor(v)) - 1);
        return [0.35 + 0.6 * u * u * (3 - 2 * u), off / 100];
    };
    const heartFaces = new Set();
    function heartOn(face) {
        let g = face._ht;
        if (!g) {
            const mk = (blend) => {
                const c = document.createElement('canvas');
                c.className = 'pv-heart';
                c.setAttribute('aria-hidden', 'true');
                c.style.cssText = `position:absolute;inset:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:${blend}`;
                setLitMask(c, 'linear-gradient(#000,#000)', 100, 75, 0, 30);
                return c;
            };
            // shade = ขอบร่องเข้มบางๆ (multiply → เห็นบนรูปสีอ่อน) · cv = เส้นแสง (screen)
            const shade = mk('multiply'),
                cv = mk('screen');
            cv.style.filter = 'brightness(calc(1.1 + var(--g,0)*.15))';
            Q('.pv-pat', face).after(shade);
            shade.after(cv);
            g = face._ht = { cv, shade, ctx: cv.getContext('2d'), sx: shade.getContext('2d'), W: 0, H: 0, key: '', px: 50, py: 50, lx: 50, ly: 50 };
            if (window.ResizeObserver) new ResizeObserver(() => heartFaces.has(face) && heartDraw(face, g.px, g.py, g.lx, g.ly)).observe(face);
        }
        g.cv.style.display = g.shade.style.display = '';
        heartFaces.add(face);
        g.key = '';
        const v = (k, d) => {
            const n = parseFloat(face.style.getPropertyValue(k));
            return isNaN(n) ? d : n;
        };
        heartDraw(face, v('--px', 50), v('--py', 50), v('--lx', 50), v('--ly', 50));
    }
    function heartOff(face) {
        if (!face._ht) return;
        face._ht.cv.style.display = face._ht.shade.style.display = 'none';
        heartFaces.delete(face);
    }
    /* px/py = มุมเอียง (ขนาดวง/สี) · lx/ly = จุดสะท้อนไฟหลักบนการ์ด (%) → หัวใจใกล้จุดนี้กลางเส้นวาวขาวเงิน */
    function heartDraw(face, px, py, lx, ly) {
        const g = face._ht;
        if (!g || !MASK.heart) return;
        g.px = px;
        g.py = py;
        g.lx = lx;
        g.ly = ly;
        const dpr = Math.min(3, window.devicePixelRatio || 1),
            W = Math.round(face.clientWidth * dpr),
            H = Math.round(face.clientHeight * dpr);
        if (!W || !H) return;
        const key = `${W},${H},${px.toFixed(1)},${py.toFixed(1)},${lx.toFixed(0)},${ly.toFixed(0)}`;
        if (key === g.key) return;
        g.key = key;
        if (W !== g.W || H !== g.H) {
            g.cv.width = g.shade.width = g.W = W;
            g.cv.height = g.shade.height = g.H = H;
        }
        const x = g.ctx,
            sx = g.sx,
            [r, sh] = heartPhase(px, py),
            D = HEART_DS,
            { list } = MASK.heart,
            kx = Math.max(-30, Math.min(130, lx)),
            ky = Math.max(-30, Math.min(130, ly));
        x.clearRect(0, 0, W, H);
        sx.fillStyle = '#fff';
        sx.fillRect(0, 0, W, H);
        // สีตามตำแหน่งบนการ์ด (บน→ล่าง ครึ่งวงสี) · วงเล็กสีเยื้องนิด · ds = สีเหลื่อมข้ามความกว้างเส้น
        const hueAt = (yCard, ds) => heartRGB(HEART_HOFF + (yCard + sh) / 2 - (1 - r) * 0.1 + ds);
        for (const [fx, fy, fh] of list) {
            const cx = fx * W,
                cy = fy * CARD_AR * H, // ลายวาดบนแผ่นสัดส่วนการ์ด (รูปย่อสี่เหลี่ยม = ยืดตามแนวตั้งเหมือนชั้นอื่น)
                h = fh * W;
            const yc = cy / H,
                hy = (h * 0.9) / H;
            const ring = (a, b) => {
                const p = new Path2D();
                heartPath(p, cx, cy, h * Math.min(1, r + b * D));
                if (r + a * D > 0.01) heartPath(p, cx, cy, h * (r + a * D));
                return p;
            };
            const band = (a, b, alpha, ds) => {
                const gr = x.createLinearGradient(0, cy - h * 0.9, 0, cy + h * 0.9);
                gr.addColorStop(0, hueAt(yc - hy, ds));
                gr.addColorStop(0.5, hueAt(yc, ds));
                gr.addColorStop(1, hueAt(yc + hy, ds));
                x.globalAlpha = alpha;
                x.fillStyle = gr;
                x.fill(ring(a, b), 'evenodd');
            };
            band(-1, 1, 0.04, 0); // ฟุ้งจางๆ
            band(-0.7, 0.7, 0.07, 0);
            band(-0.5, 0.5, 0.85, 0); // เนื้อเส้น (ยังโปร่ง เห็นรูปทะลุ)
            band(-0.46, -0.26, 0.6, -0.018); // ขอบใน
            band(0.26, 0.46, 0.6, 0.018); // ขอบนอก
            // จุดที่ไฟหลักตก: กลางเส้นวาวขาวเงิน (ขอบยังเป็นสี)
            const d = Math.hypot(((fx * 100 - kx) / 60) * 1, ((fy * CARD_AR * 100 - ky) / 45) * 1),
                sp = Math.max(0, Math.min(1, 1 - d));
            if (sp > 0.01) {
                x.globalAlpha = 0.85 * sp * sp * (3 - 2 * sp);
                x.fillStyle = '#fbfaff';
                x.fill(ring(-0.2, 0.2), 'evenodd');
            }
            // ขอบร่องเข้มบางๆ (เห็นบนพื้นสว่าง)
            sx.globalAlpha = 0.22;
            sx.fillStyle = '#3a3550';
            sx.fill(ring(-0.58, -0.47), 'evenodd');
            sx.fill(ring(0.47, 0.58), 'evenodd');
        }
        // สีเส้นแสงซ้ำลงชั้น multiply (จางๆ) → เห็นลายรุ้งบนพื้นขาว/รูปสีอ่อน (screen อย่างเดียวหายบนขาว)
        sx.globalAlpha = HEART_TINT;
        sx.drawImage(g.cv, 0, 0);
        x.globalAlpha = sx.globalAlpha = 1;
    }
    /* ละอองดาว (ตามฟิล์มจริง): ละอองละเอียดมาก (~0.3 มม. หลายพันเม็ด ความสว่างต่างกัน) + ดาว 5 แฉกเล็ก (~1.5 มม.)
       ชั้น 0 = ละออง · 1 = ดาว */
    MASK_BUILD.dust = function* () {
        const cvs = yield* holoMask(
            function* (x0, mm, rnd, place, xs) {
                const W = x0.canvas.width,
                    H = x0.canvas.height,
                    xd = xs[0];
                for (let i = 0; i < 17000; i++) {
                    xd.globalAlpha = 0.45 + rnd() * 0.55;
                    const r = (0.09 + rnd() * 0.08) * mm;
                    xd.beginPath();
                    xd.arc(rnd() * W, rnd() * H, r, 0, Math.PI * 2);
                    xd.fill();
                    if (i % 400 === 399) yield;
                }
                xd.globalAlpha = 1;
                // ดาววาดลงชั้น 1 และเจาะละอองตรงที่เป็นดาวออก (บนฟิล์มจริงในดาวไม่มีละออง)
                const xs1 = xs[1];
                for (let i = 0; i < 130; i++) {
                    const r = (0.68 + rnd() * 0.22) * mm,
                        q = place(r * 2.2);
                    if (!q) continue;
                    const rot = rnd() * Math.PI * 2;
                    for (const [x, k0] of [
                        [xs1, 1],
                        [xd, 1.25],
                    ]) {
                        x.globalCompositeOperation = x === xd ? 'destination-out' : 'source-over';
                        x.beginPath();
                        for (let k = 0; k < 10; k++) {
                            const a = rot + (k * Math.PI) / 5,
                                rr = (k % 2 ? r * 0.46 : r) * k0;
                            x.lineTo(q[0] + Math.cos(a) * rr, q[1] + Math.sin(a) * rr);
                        }
                        x.closePath();
                        x.fill();
                    }
                    if (i % 10 === 9) yield;
                }
                xd.globalCompositeOperation = 'source-over';
            },
            2,
        );
        return { cvs };
    };
    /* ดาว: สีรุ้งไล่ช้าๆ ทั้งใบ (ราว 1 รอบสีต่อความยาวการ์ด ดาวใกล้กันสีเดียวกัน) สีเลื่อนตามมุมเอียง
       × ช่วงแสงเป็นวงกว้างครึ่งใบที่เลื่อนตามมุม (นอกวงเหลือเงาเทาเงิน) · ใกล้กลางวงแสงดาววาบเป็นสีขาวเงิน */
    const STAR_HUE =
        'repeating-linear-gradient(172deg,#ff2d3d 0%,#ff8a1f 5.5%,#ffe23a 11%,#3ff06a 16.5%,#14e0ff 22%,#2f55ff 27.5%,#7a3dff 33%,#ff2d3d 38.5%)';
    const STAR_SPOT = LIGHT_AT;
    const STAR_FLASH = `radial-gradient(ellipse 30% 20% at ${STAR_SPOT},rgba(255,255,255,.95),rgba(255,255,255,0) 100%)`;
    /* ละอองดาว: ละอองสว่างเป็นแถบรุ้งโค้ง (วงกลมใหญ่ที่จุดศูนย์กลางอยู่นอกการ์ด) แถบกวาดผ่านตามมุมเอียง
       ดาวสว่างอีกจังหวะ (วงแสงเลื่อนสวนทางกับแถบละออง) สีไล่ช้าๆ ทั้งใบเหมือนฟิล์มดาว */
    /* --dk = แถบเลื่อนเข้า/ออกจากจุดศูนย์กลาง (โค้งคงทิศเดิม) ตามมุมเอียง */
    const DUST_ARC =
        'radial-gradient(circle at -38% calc(98% + (var(--py,50) - 50) * .8%),' +
        `rgba(215,215,235,${AMB}) 0%,rgba(215,215,235,${AMB}) calc(30% + var(--dk))` + ',#ff3b3b calc(36% + var(--dk)),#ff9a2e calc(41% + var(--dk)),#ffe03a calc(46% + var(--dk)),#4cf27a calc(52% + var(--dk)),#2fd6ff calc(58% + var(--dk)),#3d5bff calc(64% + var(--dk)),#8a45ff calc(70% + var(--dk)),rgba(100,70,255,.55) calc(82% + var(--dk)),' + `rgba(215,215,235,${AMB}) calc(96% + var(--dk))` + `,rgba(215,215,235,${AMB}) 100%)`;
    /* แถบเลื่อนออกจากจุดศูนย์กลาง (ไปทางขวาบน) เมื่อจุดแสงเลื่อนไปทางขวา */
    const DUST_DK = `calc((var(--lx,50) - ${LX0}) * .2%)`;
    /* รุ้ง (ตามฟิล์มจริง 3 คลิป: แผ่นเปล่า / ใบเดียวใกล้ๆ / แผ่นพิมพ์) ผิวเรียบ ไม่มีลาย
       ฟิล์มเป็นปริซึมแผ่นบาง: ไฟแต่ละดวงกลายเป็น "แถบรุ้งโค้ง" ของตัวเอง เกิดข้างจุดสะท้อนของไฟดวงนั้น
       สีเรียงจากแดง (ใกล้จุดแสง) → ส้ม เหลือง เขียว ฟ้า น้ำเงิน ม่วง (ไกลออกไป) · นอกแถบภาพปกติ ไม่มีสี
       ตามไฟ 3 ส่วน: ไฟหลัก = แถบรุ้งหลักสีสด · ไฟเสริม = แถบรองจางกว่า (เอียงหนีไฟหลักก็ยังเห็นรุ้ง)
       แสงรอบห้อง = ไม่มีสี · แถบกว้างราว 1.6 เท่าความกว้างการ์ด → ใบเดียวเห็น 2–3 สี โค้งนิดๆ
       วงกลมรัศมีเท่าความกว้างการ์ด = ellipse 100% × 64.7% (การ์ด 55×85) · เอียงแล้วแถบเลื่อนตามจุดแสง สีไล่ตามลำดับ */
    const RB_RING = (at) =>
        `radial-gradient(ellipse 100% 64.7% at ${at},` +
        'rgba(255,64,64,0) 0%,rgba(255,64,64,0) 62%,#ff4040 84%,#ff9a2a 102%,#ffd83a 120%,#46f05a 142%,#1fc4ff 164%,#4d62ff 184%,#7a4dff 202%,rgba(122,77,255,0) 226%)';
    /* แถบรุ้งเลื่อนตามจุดแสงแต่ช้ากว่า (×0.35) และไม่ออกนอกการ์ดเกินไป → เอียงสุดยังเห็นรุ้งจากไฟหลักที่ขอบ + ไฟเสริม ไม่หายเกลี้ยง
       จุดศูนย์กลางวงอยู่เลยจุดแสงออกไปนอกการ์ด (ไฟหลัก: ซ้ายบน · ไฟเสริม: ขวาบน) → แถบโค้งอ้อมผ่านการ์ด */
    const RB_AT = (v, lo = -60, hi = 70) => `clamp(${lo}%, calc(var(${v},50) * .35% + 30%), ${hi}%)`;
    const RB_KEY = RB_RING(`calc(${RB_AT('--lx')} - 70%) calc(${RB_AT('--ly')} - 30%)`),
        RB_FILL = RB_RING(`calc(${RB_AT('--fx', 30, 160)} + 70%) calc(${RB_AT('--fy')} - 30%)`);
    /* ช่วงที่เห็นแถบ (ความยาวแถบ): ก้อนนุ่มเยื้องจากจุดแสงเข้าหาการ์ด ขอบจางยาว */
    const RB_LOBE = (x, y) => `radial-gradient(ellipse 95% 70% at ${x} ${y},#000 0%,#000 30%,rgba(0,0,0,.45) 65%,transparent 100%)`;
    const RB_KEY_LOBE = RB_LOBE(`calc(${RB_AT('--lx')} + 18%)`, `calc(${RB_AT('--ly')} + 12%)`),
        RB_FILL_LOBE = RB_LOBE(`calc(${RB_AT('--fx', 30, 160)} - 18%)`, `calc(${RB_AT('--fy')} + 12%)`);

    /* ด้าน (ตามฟิล์มจริง): มองตรงและเอียงผ่านมุมแสงไปแล้ว สีเข้มคมชัดเต็มที่ ไม่มีลาย
       เฉพาะช่วงมุมที่รับแสงพอดี ฝ้าเงินขาวนวลจะกวาดเข้ามาคลุมเกือบทั้งใบ (ส่วนดำกลายเป็นเทาอ่อนอมฟ้า)
       แล้วหายไปเร็ว สีกลับมาชัดเหมือนเดิม → ฝ้าก้อนใหญ่ที่จุดแสง ความแรงตาม --lg (มีเฉพาะตอนจุดแสงอยู่บนการ์ด) */
    const HAZE = (a) =>
        `radial-gradient(ellipse 130% 130% at ${LIGHT_AT},` +
        `rgba(210,218,232,${a}) 0%,rgba(210,218,232,${(a * 0.93).toFixed(2)}) 50%,rgba(210,218,232,${(a * 0.43).toFixed(2)}) 78%,rgba(210,218,232,0) 100%)`;
    /* มันวาว: แสงสะท้อนขาวสว่าง (screen = ไม่ทำให้ส่วนสว่างหมองลง) แกนกลางจ้ากว่าขอบ ให้รู้สึกเงา */
    const GLOSS_LOBE = (at, size, a) =>
        `radial-gradient(ellipse ${size}% ${size}% at ${at},` +
        `rgba(255,255,255,${a.toFixed(2)}) 0%,rgba(255,255,255,${(a * 0.8).toFixed(2)}) 18%,rgba(255,255,255,${(a * 0.45).toFixed(2)}) 45%,rgba(255,255,255,${(a * 0.15).toFixed(2)}) 70%,rgba(255,255,255,0) 100%)`;
    /* ไฟหลักดวงใหญ่นุ่ม + ไฟเสริม + แสงรอบห้องจางๆ (เงาเฉียงอ่อนจากซ้ายบน) */
    const GLOSS = (a) =>
        `${GLOSS_LOBE(LIGHT_AT, 95, a)},${GLOSS_LOBE(FILL_AT, 105, a * FILL)},` +
        `linear-gradient(135deg,rgba(255,255,255,${(a * AMB).toFixed(3)}) 0%,rgba(255,255,255,${(a * AMB * 0.4).toFixed(3)}) 100%)`;
    /* หัวใจ: ลายเป็น "ช่อง" ที่มองเห็นแผ่นรุ้งข้างใต้ → ดวงใกล้กันสีเดียวกัน ไล่สีบน→ล่างราวครึ่งวงสีต่อการ์ด
       วงสีมีชมพูต่อจากม่วงกลับไปแดง (ต่างจากฟิล์มรุ้ง) · เอียงแล้วสีเลื่อนครบวงทุก ~25° (HEART_SPD · ภาพ 1 แผ่น = 1 วงสี สูง 2 เท่าการ์ด) */
    const HEART_HUE = `linear-gradient(180deg,${HEART_ST.map(([q, c]) => `rgb(${c.join(',')}) ${q * 100}%`).join(',')})`;
    const GOLD = 'linear-gradient(115deg,#5c3d06,#f7d77a 22%,#8a5e0c 40%,#fff1b8 52%,#9a6b12 66%,#f5d06a 84%,#5c3d06)';
    const SILVER = 'linear-gradient(115deg,#4b5160,#eef1f6 22%,#7b8292 40%,#ffffff 52%,#7b8292 66%,#e6e9f0 84%,#4b5160)';
    const HOLO = 'linear-gradient(115deg,#5a4bd6,#5ce1ff 14%,#7dff9c 26%,#fff36b 38%,#ff9f5a 50%,#ff5fb8 62%,#8a5cff 76%,#5ce1ff 90%)';
    const MATTE_FILTER = 'contrast(.93) saturate(.9) brightness(1.04)';
    /* name = ชื่อเดียวกับใน assets/data/products.json */
    const COATS = {
        /* การ์ดทุกใบเคลือบร้อนผิวมันวาวอยู่แล้ว ฟิล์มอื่นเคลือบเย็นทับอีกชั้น → มันวาว = ผิวเริ่มต้น */
        /* มันวาว: แสงเงาสะท้อนกวาดผ่านการ์ดชัดๆ เฉพาะช่วงมุมรับแสง (ลักษณะเดียวกับด้าน แต่แรงกว่า) */
        none: { label: 'มันวาว', shine: 0, haze: 1, gloss: true },
        glossy: { short: 'มันวาว', label: 'มันวาว', shine: 0, haze: 1, gloss: true },
        matte: { name: 'ด้าน', label: 'ฟิล์มด้าน', group: 'film', shine: 0, haze: 0.1 },
        rainbow: {
            name: 'รุ้ง',
            label: 'ฟิล์มรุ้ง',
            group: 'film',
            shine: 0.8,
            rainbow: true,
        },
        glitter: { name: 'กลิตเตอร์', label: 'ฟิล์มกลิตเตอร์', group: 'film', shine: 0, glitter: true },
        crystal: { name: 'คริสตัล', label: 'ฟิล์มคริสตัล', group: 'film' },
        star: { name: 'ดาว', label: 'ฟิล์มดาว', group: 'film', shine: 0.8, stars: true },
        dust: { name: 'ละอองดาว', label: 'ฟิล์มละอองดาว', group: 'film', shine: 0.8, dust: true },
        snow: { name: 'หิมะ', label: 'ฟิล์มหิมะ', group: 'film' },
        heart: { name: 'หัวใจ', label: 'ฟิล์มหัวใจ', group: 'film', shine: 0.8, hearts: true },
        gold: { name: 'ฟอยล์ทอง', label: 'ฟอยล์ทอง', short: 'ทอง', group: 'foil', foil: GOLD },
        silver: { name: 'ฟอยล์เงิน', label: 'ฟอยล์เงิน', short: 'เงิน', group: 'foil', foil: SILVER },
        holo: { name: 'ฟอยล์โฮโลแกรม', label: 'ฟอยล์โฮโลแกรม', short: 'โฮโลแกรม', group: 'foil', foil: HOLO },
    };
    /* พรีวิวที่ร้านตรวจแล้ว — เพิ่มชื่อที่นี่เมื่อพรีวิวฟิล์ม/ฟอยล์แบบอื่นพร้อม */
    const READY = ['none', 'glossy', 'matte', 'rainbow', 'glitter', 'star', 'heart', 'dust'];
    const ready = (k) => READY.includes(k);
    const keyOf = (name) => Object.keys(COATS).find((k) => COATS[k].name === name) || 'none';
    /* ถ้ายังไม่พร้อม การ์ดแสดงแบบไม่มีเอฟเฟกต์ */
    const shown = (k) => (ready(k) ? k : 'none');
    /* มันวาว (ฟิล์ม) กับไม่เคลือบ หน้าตาเหมือนกัน */
    const same = (k) => (k === 'glossy' ? 'none' : k);

    /* ===== กลิตเตอร์ (ตามการ์ดจริง) — 2 ชั้น วาดบน canvas ทับรูป (screen) =====
       ชั้น 1 เนื้อกากเพชร: จุด 1px (1 px ของ CSS ตรงตารางพิกเซลจริง) 30% ของพิกเซล สว่างกว่าพื้น +10..+35 เห็นตลอด
              กระพริบเบาๆ ตามมุม · บนพื้นสว่างเป็นจุดเทาจางๆ แทน (ชั้น multiply แยก วาดครั้งเดียว)
       ความแรงตามความสว่างของรูป: ประกายชัดถึงโทนกลาง ค่อยๆ ลดบนพื้นสว่าง (ตามที่วัดจากคลิปจริง)
       ขาวในภาพลดลง ~8% ตอนเลือกกลิตเตอร์ ให้ประกายสว่างกว่าพื้นขาวได้
       ชั้น 2 จุดวิ้ง: 1 เกล็ดต่อ ~17 px² ทิศเกล็ดสุ่มรอบทิศ ความสว่าง = dot¹⁶ × ค่าประจำเกล็ด random³
              (ส่วนใหญ่จาง จ้าจริงไม่กี่จุด) · แกน 1px คม · 3% ที่จ้าที่สุดมี glow 2px (40%) · 1% มีดาวสี่แฉกสั้น
       ทุกเม็ดเป็นสีเงินขาว สีที่เห็นมาจากภาพที่พิมพ์อยู่ข้างใต้
       ทิศแสงมาจากการเอียงการ์ด + เมาส์ (คอม) / ไจโร (มือถือ) + ลอยช้าๆ เมื่อไม่มีการขยับ */
    /* สีเม็ด: เงินขาวอมอุ่นนิดๆ (ฟิล์มจริงไม่มีเกล็ดสี) และรับโทนจากภาพใต้เม็ดเล็กน้อย (ตามคลิปจริง) */
    const GLIT_SILVER = [255, 250, 240],
        GLIT_TINT = 0.3;
    const GLIT_MIN = Math.pow(0.03, 1 / 16); // จุดวิ้งที่ความสว่าง < 0.03 ไม่วาด
    const glitFaces = new Set();
    let lightRaf = 0,
        lightLast = 0,
        lightVis = true,
        lightOx = 0,
        lightOy = 0,
        lightDx = 0,
        lightDy = 0;
    const lightIn = { x: 0, y: 0, gx: 0, gy: 0 };
    const seeded = (a) => () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    /* เนื้อฟิล์ม: noise ละเอียดมาก คอนทราสต์ต่ำ (ไม่ขยับ) */
    let glitTex = null;
    const GLIT_TEX = () =>
        glitTex ||
        (glitTex = canvasUrl(128, (x, n) => {
            const d = x.createImageData(n, n),
                rnd = seeded(11);
            for (let i = 0; i < d.data.length; i += 4) {
                const v = 128 + (rnd() - 0.5) * 70;
                d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
                d.data[i + 3] = 255;
            }
            x.putImageData(d, 0, 0);
        }));
    /* ทิศสุ่มรอบทิศบนครึ่งทรงกลม */
    const hemi = (rnd, nx, ny, nz, i) => {
        const z = rnd(),
            f = rnd() * Math.PI * 2,
            r = Math.sqrt(1 - z * z);
        nx[i] = r * Math.cos(f);
        ny[i] = r * Math.sin(f);
        nz[i] = z;
    };
    /* ดาวสี่แฉกสั้น (แฉกไม่เกิน ~5px) */
    function glitStar(dpr, [r, g, b]) {
        const rs = Math.max(7, Math.round(10 * dpr)) | 1,
            c = document.createElement('canvas');
        c.width = c.height = rs;
        const x = c.getContext('2d'),
            w = Math.max(1, 0.6 * dpr),
            col = `rgba(${Math.round((r + 255) / 2)},${Math.round((g + 255) / 2)},${Math.round((b + 255) / 2)},1)`;
        const lh = x.createLinearGradient(0, 0, rs, 0),
            lv = x.createLinearGradient(0, 0, 0, rs);
        [lh, lv].forEach((l) => {
            l.addColorStop(0, 'rgba(255,255,255,0)');
            l.addColorStop(0.5, col);
            l.addColorStop(1, 'rgba(255,255,255,0)');
        });
        x.fillStyle = lh;
        x.fillRect(0, (rs - w) / 2, rs, w);
        x.fillStyle = lv;
        x.fillRect((rs - w) / 2, 0, w, rs);
        return c;
    }
    function glitBuild(g, W, H, dpr) {
        g.W = g.cv.width = W;
        g.H = g.cv.height = H;
        g.dpr = dpr;
        g.img = g.ctx.createImageData(W, H);
        g.u32 = new Uint32Array(g.img.data.buffer);
        g.dust = new Uint32Array(W * H); // ชั้น 1 ที่คำนวณไว้ (อัปเดตทุก 3 เฟรม)
        g.tick = 0;
        const rnd = seeded(W * 7 + H);
        // ชั้น 1: เนื้อกากเพชร (ตาราง 1px ของ CSS = q×q พิกเซลจริง)
        const P = W * H,
            q = (g.q = Math.max(1, Math.round(dpr))),
            cw = Math.floor(W / q),
            ch = Math.floor(H / q),
            m = Math.round(cw * ch * 0.32),
            d = (g.d = { n: m, idx: new Uint32Array(m), nx: new Float32Array(m), ny: new Float32Array(m), nz: new Float32Array(m), raw: new Uint8Array(m), base: new Float32Array(m), kr: new Float32Array(m), kg: new Float32Array(m), kb: new Float32Array(m) });
        let k = 0;
        for (let i = 0; i < cw * ch && k < m; i++) if (rnd() < 0.3) d.idx[k++] = ((i / cw) | 0) * q * W + (i % cw) * q;
        d.n = k;
        for (let i = 0; i < k; i++) {
            hemi(rnd, d.nx, d.ny, d.nz, i);
            d.raw[i] = 11 + Math.round(rnd() * 27);
        }
        // ชั้น 2: จุดวิ้ง
        const n = Math.round(P / 17),
            f = (g.f = { n, o: new Uint32Array(n), x: new Float32Array(n), y: new Float32Array(n), nx: new Float32Array(n), ny: new Float32Array(n), nz: new Float32Array(n), amp: new Float32Array(n), cr: new Uint8Array(n), cg: new Uint8Array(n), cb: new Uint8Array(n), str: new Float32Array(n) });
        // แกน 1px คม (q×q พิกเซลจริง ไม่เบลอ) · glow 2px รอบแกน ความทึบ 40% → 15%
        const core = [],
            glow = [];
        for (let y = -2 * q; y < 3 * q; y++)
            for (let x = -2 * q; x < 3 * q; x++) {
                const o = (y * W + x) * 4;
                if (x >= 0 && x < q && y >= 0 && y < q) core.push(o);
                else {
                    const dx = Math.max(0, -x, x - q + 1) / q,
                        dy = Math.max(0, -y, y - q + 1) / q,
                        r = Math.hypot(dx, dy);
                    if (r <= 2.05) glow.push(o, r <= 1.05 ? 0.4 : 0.15);
                }
            }
        g.kc = core;
        g.kg = glow;
        const M = 3 * q;
        for (let i = 0; i < n; i++) {
            // ปัดตำแหน่งให้ตรงตารางพิกเซล
            f.x[i] = Math.round((M + rnd() * (W - 2 * M)) / q) * q;
            f.y[i] = Math.round((M + rnd() * (H - 2 * M)) / q) * q;
            f.o[i] = (f.y[i] * W + f.x[i]) * 4;
            hemi(rnd, f.nx, f.ny, f.nz, i);
            f.amp[i] = Math.pow(rnd(), 3); // ความสว่างประจำเกล็ดแบบเบ้: ส่วนใหญ่จาง
        }
        g.star = glitStar(dpr, GLIT_SILVER);
    }
    /* ความแรงตามความสว่างของรูป (ทำครั้งเดียวต่อรูป/การจัดวาง) */
    function glitLum(face, g) {
        const base = Q('.pv-base', face),
            img = Q('img', base),
            gw = 64,
            gh = Math.round((64 * g.H) / g.W);
        let lum = null,
            rgb = null;
        if (img && img.complete && img.naturalWidth) {
            try {
                const c = document.createElement('canvas');
                c.width = gw;
                c.height = gh;
                const x = c.getContext('2d'),
                    f = face === front ? F.front : face === back ? F.back : null;
                x.fillStyle = '#fff';
                x.fillRect(0, 0, gw, gh);
                if (!img.classList.contains('fill') && f && f.L.W) {
                    const k = gw / f.L.W;
                    x.drawImage(img, f.L.x * k, f.L.y * k, f.iw * f.L.s * k, f.ih * f.L.s * k);
                } else {
                    const s = Math.max(gw / img.naturalWidth, gh / img.naturalHeight);
                    x.drawImage(img, (gw - img.naturalWidth * s) / 2, (gh - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
                }
                const d = (rgb = x.getImageData(0, 0, gw, gh).data);
                lum = new Float32Array(gw * gh);
                for (let i = 0; i < lum.length; i++) lum[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
            } catch (e) {
                lum = null;
            }
        } else if (img && !img.complete) img.addEventListener('load', () => face._gl && glitLum(face, face._gl), { once: true });
        const cell = (x, y) => Math.min(gh - 1, ((y / g.H) * gh) | 0) * gw + Math.min(gw - 1, ((x / g.W) * gw) | 0),
            at = (c) => (lum ? lum[c] : 0.15),
            S = GLIT_SILVER,
            T = GLIT_TINT;
        // สีเม็ด = เงินขาว ผสมสีภาพตรงนั้น (ทำให้สว่างเต็มก่อน) 30%
        const tint = (c, k) => {
            if (!rgb) return S[k];
            const r = rgb[c * 4],
                gg = rgb[c * 4 + 1],
                b = rgb[c * 4 + 2],
                m = Math.max(r, gg, b);
            return m < 12 ? S[k] : S[k] * (1 - T) + (([r, gg, b][k] * 255) / m) * T;
        };
        const d = g.d;
        for (let i = 0; i < d.n; i++) {
            const p = d.idx[i],
                c = cell(p % g.W, (p / g.W) | 0);
            d.base[i] = d.raw[i] * (0.35 + 0.65 * Math.pow(1 - at(c), 0.8));
            d.kr[i] = tint(c, 0) / 255;
            d.kg[i] = tint(c, 1) / 255;
            d.kb[i] = tint(c, 2) / 255;
        }
        const f = g.f;
        for (let i = 0; i < f.n; i++) {
            const c = cell(f.x[i], f.y[i]);
            f.str[i] = 1 - 0.3 * Math.pow(at(c), 1.5); // มืด 1 → กลาง ~0.9 → ขาว 0.7
            f.cr[i] = tint(c, 0);
            f.cg[i] = tint(c, 1);
            f.cb[i] = tint(c, 2);
        }
        // เนื้อทรายบนพื้นสว่าง: จุดเทาจางๆ (multiply) เพราะประกายสว่างกว่าขาวจัดบนจอไม่ได้ · วาดครั้งเดียวต่อรูป
        const sh = g.shade;
        sh.width = g.W;
        sh.height = g.H;
        const sx = sh.getContext('2d'),
            si = sx.createImageData(g.W, g.H),
            su = new Uint32Array(si.data.buffer),
            q = g.q;
        for (let i = 0; i < d.n; i += 3) {
            // ~1 ใน 3 ของจุดทราย (ของจริงบนพื้นขาวเห็นจุดเทาแค่ประปราย)
            const p = d.idx[i],
                L = at(cell(p % g.W, (p / g.W) | 0)),
                w = Math.min(1, Math.max(0, (L - 0.5) / 0.4));
            if (w <= 0) continue;
            const v = 255 - Math.round((4 + (d.raw[i] - 11) * 0.3) * w * w * (3 - 2 * w)),
                u = 0xff000000 | (v << 16) | (v << 8) | v;
            for (let y = 0; y < q; y++) su.fill(u, p + y * g.W, p + y * g.W + q);
        }
        sx.putImageData(si, 0, 0);
        g.key = '';
        g.lumV = (g.lumV || 0) + 1;
    }
    function glitOn(face) {
        let g = face._gl;
        if (!g) {
            const cv = document.createElement('canvas');
            cv.className = 'pv-glit';
            cv.setAttribute('aria-hidden', 'true');
            cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:screen;image-rendering:auto';
            const shade = document.createElement('canvas');
            shade.className = 'pv-glit';
            shade.setAttribute('aria-hidden', 'true');
            shade.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:multiply;image-rendering:auto';
            Q('.pv-shine', face).after(shade);
            shade.after(cv);
            g = face._gl = { cv, shade, ctx: cv.getContext('2d'), thumb: !!face.closest('.pv-thumb'), W: 0, H: 0 };
        }
        g.cv.style.display = g.shade.style.display = '';
        const dpr = Math.min(3, window.devicePixelRatio || 1),
            W = Math.round(face.clientWidth * dpr),
            H = Math.round(face.clientHeight * dpr);
        if (W && H && (W !== g.W || H !== g.H)) glitBuild(g, W, H, dpr);
        if (g.W) glitLum(face, g);
        glitFaces.add(face);
        if (g.thumb) glitDraw(face, 11, 4);
        else lightKick();
    }
    function glitOff(face) {
        if (!face._gl) return;
        face._gl.cv.style.display = face._gl.shade.style.display = 'none';
        glitFaces.delete(face);
    }
    /* วาด 1 เฟรม: tx/ty = ทิศไฟเทียบกับหน้าการ์ด (องศา จากไฟกลาง) */
    function glitDraw(face, tx, ty) {
        const g = face._gl;
        if (!g || !g.W) return;
        const hx = Math.sin(tx * DEG),
            hy = Math.sin(ty * DEG),
            hz = Math.sqrt(Math.max(0, 1 - hx * hx - hy * hy)),
            key = hx.toFixed(4) + ',' + hy.toFixed(4);
        if (key === g.key) return;
        g.key = key;
        const u32 = g.u32,
            px = g.img.data;
        // ชั้น 1: เนื้อกากเพชร (กระพริบช้าๆ จึงคำนวณใหม่ทุก 3 เฟรม)
        if (g.tick++ % 3 === 0 || g.dustKey !== g.lumV) {
            g.dustKey = g.lumV;
            const d = g.d,
                B = g.dust;
            B.fill(0);
            const W = g.W,
                q = g.q;
            for (let i = 0; i < d.n; i++) {
                let c = d.nx[i] * hx + d.ny[i] * hy + d.nz[i] * hz;
                c = c > 0 ? c * c : 0;
                const v = d.base[i] * (0.7 + 0.3 * c * c),
                    u = 0xff000000 | ((v * d.kb[i]) << 16) | ((v * d.kg[i]) << 8) | (v * d.kr[i]),
                    o = d.idx[i];
                for (let y = 0; y < q; y++) B.fill(u, o + y * W, o + y * W + q);
            }
        }
        u32.set(g.dust);
        // ชั้น 2: จุดวิ้ง (บวกแสงลงพิกเซลโดยตรง)
        const f = g.f,
            stars = [];
        for (let i = 0; i < f.n; i++) {
            const c = f.nx[i] * hx + f.ny[i] * hy + f.nz[i] * hz;
            if (c < GLIT_MIN) continue;
            let p = c * c;
            p *= p;
            p *= p;
            p *= p; // c¹⁶
            const b = p * f.str[i] * f.amp[i];
            if (b < 0.03) continue;
            const o0 = f.o[i],
                r = f.cr[i] * b * 1.25,
                gg = f.cg[i] * b * 1.25,
                bb = f.cb[i] * b * 1.25;
            for (let j = 0; j < g.kc.length; j++) {
                const o = o0 + g.kc[j];
                px[o] += r;
                px[o + 1] += gg;
                px[o + 2] += bb;
                px[o + 3] = 255;
            }
            // 3% ที่จ้าที่สุด: glow 2px รอบแกน
            if (b > 0.55) {
                const K = g.kg;
                for (let j = 0; j < K.length; j += 2) {
                    const o = o0 + K[j],
                        w = K[j + 1];
                    px[o] += r * w;
                    px[o + 1] += gg * w;
                    px[o + 2] += bb * w;
                    px[o + 3] = 255;
                }
                if (b > 0.68) stars.push(i, b); // 1% ที่จ้าที่สุด: ดาวสี่แฉกสั้น
            }
        }
        const x = g.ctx;
        x.putImageData(g.img, 0, 0);
        // ดาวสี่แฉกสั้นเฉพาะเกล็ดที่สว่างที่สุด
        if (stars.length) {
            x.globalCompositeOperation = 'lighter';
            for (let j = 0; j < stars.length; j += 2) {
                const i = stars[j],
                    s = g.star;
                x.globalAlpha = stars[j + 1] * 0.55;
                x.drawImage(s, f.x[i] + g.q / 2 - s.width / 2, f.y[i] + g.q / 2 - s.height / 2);
            }
            x.globalAlpha = 1;
            x.globalCompositeOperation = 'source-over';
        }
    }
    /* ใส่ค่าแสงลงหน้าการ์ด 1 ด้าน: ang/rx = มุมเอียงการ์ด · ox/oy = ส่วนเพิ่มจากไจโร (องศา)
       ลอยช้าๆ (lightDx/Dy) ใช้กับกลิตเตอร์เท่านั้น */
    function setLight(el, ang, rx, ox, oy) {
        const tx = LIGHT_X - ang + ox,
            ty = LIGHT_Y + rx + oy,
            lx = lightX(tx),
            ly = lightY(ty),
            px = Math.max(0, Math.min(100, 50 + (tx - LIGHT_X) * 1.8)),
            py = Math.max(0, Math.min(100, 50 + (ty - LIGHT_Y) * 2.4)),
            // ระยะที่จุดแสงอยู่นอกการ์ด (หน่วย = ความกว้างการ์ด) → 0 ที่ห่างเกิน 0.35 ใบ
            ox2 = Math.max(0, Math.abs(lx - 50) - 50) / 100,
            oy2 = Math.max(0, Math.abs(ly - 50) - 50) / 100 / CARD_AR,
            q = Math.max(0, 1 - Math.hypot(ox2, oy2) / 0.35),
            fx = lightX(FILL_X - ang + ox),
            fy = lightY(FILL_Y + rx + oy),
            d = Math.hypot(tx - LIGHT_X, ty - LIGHT_Y),
            m = Math.min(1, d / 10),
            ms = Math.min(1, d / 20),
            r2 = (v) => (Math.round(v * 2) / 2).toFixed(1), // ปัด 0.5% กันไจโรสั่นทำให้วาดใหม่ตลอด
            key = `${r2(lx)},${r2(ly)},${r2(px)},${r2(py)},${r2(fx)},${r2(fy)}`;
        if (el._lk !== key) {
            el._lk = key;
            const st = el.style;
            st.setProperty('--lx', r2(lx));
            st.setProperty('--ly', r2(ly));
            st.setProperty('--lg', (q * q * (3 - 2 * q)).toFixed(2));
            st.setProperty('--lt', (m * m * (3 - 2 * m)).toFixed(2));
            st.setProperty('--ls', (ms * ms * (3 - 2 * ms)).toFixed(2));
            st.setProperty('--fx', r2(fx));
            st.setProperty('--fy', r2(fy));
            st.setProperty('--px', r2(px));
            st.setProperty('--py', r2(py));
            if (heartFaces.has(el)) heartDraw(el, px, py, lx, ly);
        }
        if (glitFaces.has(el)) {
            const g = el._gl;
            if (el.clientWidth && (Math.min(3, window.devicePixelRatio || 1) !== g.dpr || Math.round(el.clientWidth * g.dpr) !== g.W)) glitOn(el);
            glitDraw(el, tx + lightDx, ty + lightDy);
        }
    }
    /* ลูปแสง ~25 fps เฉพาะตอนเห็นการ์ด: ลอยช้าๆ + ไจโร (ลาก/เมาส์อัปเดตทันทีใน render) */
    function lightLoop(t) {
        lightRaf = 0;
        if (document.hidden || !lightVis || !scene.offsetParent) return;
        if (t - lightLast < 40) {
            lightRaf = requestAnimationFrame(lightLoop);
            return;
        }
        lightLast = t;
        const I = lightIn,
            still = reduced();
        I.x += (I.gx - I.x) * 0.15;
        I.y += (I.gy - I.y) * 0.15;
        const s = t / 1000;
        // เอียงมือถือไปทางขวา = การ์ดหันขวา (ไฟซ้ายไกลออกไป) · เอนหลัง = หันขึ้นหาไฟ
        lightOx = -I.x;
        lightOy = -I.y;
        lightDx = still ? 0 : 3.2 * Math.sin(s * 0.55) + 1.4 * Math.sin(s * 1.3 + 2);
        lightDy = still ? 0 : 2.6 * Math.sin(s * 0.41 + 1) + 1.1 * Math.sin(s * 1.1);
        let any = false,
            glit = false;
        for (const f of [front, back]) {
            const ang = f._ang || 0;
            if (Math.abs(ang) >= 90) {
                const g = f._gl;
                if (g && g.key) {
                    g.ctx.clearRect(0, 0, g.W, g.H);
                    g.key = '';
                }
                continue;
            }
            any = true;
            if (glitFaces.has(f)) glit = true;
            setLight(f, ang, f._rx || 0, lightOx, lightOy);
        }
        const moving = (glit && !still) || Math.abs(I.gx - I.x) + Math.abs(I.gy - I.y) > 0.05;
        if (any && moving) lightRaf = requestAnimationFrame(lightLoop);
    }
    function lightKick() {
        if (!lightRaf) lightRaf = requestAnimationFrame(lightLoop);
    }
    // มือถือ: เอียงเครื่อง (ไจโร) เลื่อนทิศแสง · ค่ากลางค่อยๆ ตามมุมที่ถือ
    {
        let g0 = null;
        window.addEventListener('deviceorientation', (e) => {
            if (e.gamma == null || e.beta == null) return;
            if (!g0) g0 = { b: e.beta, g: e.gamma };
            g0.b += (e.beta - g0.b) * 0.02;
            g0.g += (e.gamma - g0.g) * 0.02;
            lightIn.gx = Math.max(-25, Math.min(25, e.gamma - g0.g));
            lightIn.gy = Math.max(-25, Math.min(25, e.beta - g0.b));
            lightKick();
        });
        document.addEventListener('visibilitychange', lightKick);
        if ('IntersectionObserver' in window)
            new IntersectionObserver((es) => {
                lightVis = es[es.length - 1].isIntersecting;
                lightKick();
            }).observe(scene);
    }

    function setMask(el, img, size, repeat) {
        el.style.maskImage = el.style.webkitMaskImage = img;
        el.style.maskSize = el.style.webkitMaskSize = size;
        el.style.maskRepeat = el.style.webkitMaskRepeat = repeat;
        el.style.maskComposite = el.style.webkitMaskComposite = '';
    }
    /* foilMask = ตำแหน่งฟอยล์ (รูป) · 'none' = ยังไม่มีไฟล์ฟอยล์ */
    function applyCoat(face, id, scale, foilMask) {
        const c = COATS[id] || COATS.none,
            t = Q('.pv-tint', face),
            p = Q('.pv-pat', face),
            sh = Q('.pv-shine', face),
            base = Q('.pv-base', face);
        face._coat = [id, scale, foilMask];
        face.classList.toggle('coat-none', id === 'none' && !c.haze);
        // ชั้นวงหัวใจ (สร้างครั้งแรกที่ใช้ ต่อจาก .pv-tint)
        let rings = QA('.pv-ring', face);
        const extra = c.dust || c.rainbow || c.stars ? 2 : c.hearts ? 1 : 0;
        if (extra && !rings.length) {
            rings = [0, 1, 2, 3].map(() => {
                const r = document.createElement('span');
                r.className = 'pv-ring';
                r.style.cssText = 'position:absolute;inset:0;pointer-events:none';
                t.after(r);
                return r;
            }).reverse();
        }
        rings.forEach((r, k) => (r.style.display = k < extra ? '' : 'none'));
        if (!c.glitter) glitOff(face);
        if (!c.hearts) heartOff(face);
        t.style.filter = '';
        t.style.backgroundBlendMode = '';
        setMask(p, 'none', 'auto', 'repeat');
        // ลายฟิล์มยังไม่พร้อม: ซ่อนชั้นฟิล์มไว้ก่อน (พร้อมแล้ว needMask เรียก applyCoat ใหม่)
        const wait = () => {
            t.style.display = p.style.display = 'none';
            rings.forEach((r) => (r.style.display = 'none'));
            heartOff(face);
            sh.style.opacity = '0';
            base.style.filter = '';
        };
        if (c.stars) {
            // ดาวโฮโลแกรม: สีรุ้ง × วงแสง เห็นเฉพาะรูปดาว (screen = เด่นบนส่วนมืด จางบนส่วนสว่างเหมือนของจริง)
            const M = needMask(face, 'star');
            if (!M) return wait();
            const m = M.urls[0];
            t.style.display = '';
            t.style.background = STAR_HUE;
            t.style.backgroundSize = '100% 500%';
            t.style.backgroundPosition = '0 calc(var(--px,50)*.9% + var(--py,50)*.4%)';
            t.style.mixBlendMode = 'screen';
            t.style.opacity = '1';
            t.style.filter = 'saturate(1.45) brightness(calc(1.05 + var(--g,0)*.2))';
            setLitMask(t, m, 95, 68);
            // ดาวบนส่วนสว่างของรูป: สีเดียวกันแบบปกติจางๆ ใต้ชั้น screen (screen อย่างเดียวหายบนพื้นขาว)
            const sg = rings[0];
            sg.style.background = STAR_HUE;
            sg.style.backgroundBlendMode = '';
            sg.style.backgroundSize = '100% 500%';
            sg.style.backgroundPosition = '0 calc(var(--px,50)*.9% + var(--py,50)*.4%)';
            sg.style.mixBlendMode = 'normal';
            sg.style.opacity = '.45';
            sg.style.filter = 'saturate(1.45)';
            setLitMask(sg, m, 95, 68);
            // กลางวงแสง: ดาววาบขาวเงิน
            const f = rings[1];
            f.style.background = STAR_FLASH;
            f.style.backgroundSize = '100% 100%';
            f.style.mixBlendMode = 'screen';
            f.style.opacity = 'calc(.25 + var(--g,0)*.6)';
            f.style.filter = '';
            setMask(f, m, '100% 100%', 'no-repeat');
            // ดาวที่ไม่โดนแสง: เงาสีเทาเงิน
            p.style.display = '';
            p.style.background = '#d6d5df';
            p.style.backgroundSize = '';
            p.style.backgroundPosition = '';
            p.style.mixBlendMode = 'normal';
            p.style.opacity = '.24';
            p.style.filter = '';
            setMask(p, m, '100% 100%', 'no-repeat');
            sh.style.opacity = `calc(${0.25 * c.shine} + var(--g,0)*${0.75 * c.shine})`;
            base.style.filter = '';
            return;
        }
        if (c.haze) {
            t.style.display = '';
            t.style.background = c.gloss ? GLOSS(c.haze) : HAZE(c.haze);
            t.style.backgroundBlendMode = '';
            t.style.backgroundSize = '100% 100%';
            t.style.backgroundPosition = '0 0';
            t.style.mixBlendMode = c.gloss ? 'screen' : 'normal';
            // วางตรง: แสงจางๆ ให้ภาพลูกค้าชัด · เอียง ~10° ขึ้นไปแสงเต็ม · ด้าน: ฝ้าเฉพาะตอนเอียงผ่านไฟหลัก
            t.style.opacity = c.gloss ? 'calc(.3 + var(--lt,0) * .7)' : 'calc(var(--lg,0) * var(--lt,0))';
            t.style.filter = '';
            setMask(t, 'none', 'auto', 'repeat');
            p.style.display = 'none';
            sh.style.opacity = '0';
            base.style.filter = c.gloss ? 'saturate(1.06) contrast(1.03)' : '';
            return;
        }
        if (c.rainbow) {
            // แถบรุ้งไฟหลัก (t, p) + แถบรองจากไฟเสริม (rings) · hard-light = สีสดทั้งบนส่วนมืดและขาว · screen จางๆ เสริมบนส่วนมืด
            // วางตรง: รุ้งจางๆ ให้ภาพชัด · ค่อยๆ เข้มขึ้น เอียง ~20° เต็ม (--ls)
            // ใช้ --ls (ครบที่ ~20°) แทน --lt: รุ้งคลุมทั้งใบ ถ้าขึ้นเร็วจะดูเหมือนเปิดปิดสีตอนเริ่มเอียง/ผ่านกลาง
            const hl = 'calc(.08 + var(--ls,0) * .67)',
                sc = 'calc(.02 + var(--ls,0) * .31)';
            for (const [el, bg, lobe, blend, op, f] of [
                [t, RB_KEY, RB_KEY_LOBE, 'hard-light', hl, 'saturate(1.7) brightness(1.1)'],
                [p, RB_KEY, RB_KEY_LOBE, 'screen', sc, 'saturate(1.4)'],
                [rings[0], RB_FILL, RB_FILL_LOBE, 'hard-light', `calc(${hl} * ${FILL})`, 'saturate(1.7) brightness(1.1)'],
                [rings[1], RB_FILL, RB_FILL_LOBE, 'screen', `calc(${sc} * ${FILL})`, 'saturate(1.4)'],
            ]) {
                el.style.display = '';
                el.style.background = bg;
                el.style.backgroundBlendMode = '';
                el.style.backgroundSize = '100% 100%';
                el.style.backgroundPosition = '0 0';
                el.style.mixBlendMode = blend;
                el.style.opacity = op;
                el.style.filter = f;
                setMask(el, lobe, '100% 100%', 'no-repeat');
            }
            sh.style.opacity = `calc(${0.3 * c.shine} + var(--g,0)*${0.8 * c.shine})`;
            base.style.filter = '';
            return;
        }
        if (c.glitter) {
            // ตัวฟิล์ม: ยกเงาขึ้นนิดๆ (ขาว 4%) + เนื้อ noise ละเอียดคอนทราสต์ต่ำ (ไม่ขยับ) · ประกายวาดบน canvas
            t.style.display = '';
            t.style.background = 'linear-gradient(rgba(255,255,255,.04),rgba(255,255,255,.04))';
            t.style.backgroundSize = '100% 100%';
            t.style.backgroundPosition = '0 0';
            t.style.mixBlendMode = 'normal';
            t.style.opacity = '1';
            t.style.filter = '';
            setMask(t, 'none', 'auto', 'repeat');
            p.style.display = '';
            p.style.background = GLIT_TEX();
            p.style.backgroundSize = '64px 64px';
            p.style.backgroundPosition = '0 0';
            p.style.mixBlendMode = 'overlay';
            p.style.opacity = '.08';
            p.style.filter = '';
            sh.style.opacity = '0';
            // เว้นที่ให้ประกาย: ขาวในภาพลดลงราว 8% (ฟิล์มจริงทำให้ขาวเป็นขาวอมเงิน) ส่วนมืดแทบไม่เปลี่ยน
            base.style.filter = 'brightness(.92)';
            // รูปย่อ: เตรียมประกายตอนเครื่องว่าง (ไม่ถ่วงตอนเปิดหน้า)
            if (face.closest('.pv-thumb')) calm(() => face._coat && face._coat[0] === id && glitOn(face));
            else glitOn(face);
            return;
        }
        if (c.dust) {
            const M = needMask(face, 'dust');
            if (!M) return wait();
            const [dm, sm] = M.urls;
            // ละออง: แถบรุ้งโค้ง (screen = เด่นบนส่วนมืด)
            t.style.display = '';
            t.style.background = DUST_ARC;
            t.style.setProperty('--dk', DUST_DK);
            t.style.backgroundSize = '100% 100%';
            t.style.backgroundPosition = '0 0';
            t.style.mixBlendMode = 'screen';
            t.style.opacity = '1';
            t.style.filter = 'saturate(1.4) brightness(calc(1.1 + var(--g,0)*.25))';
            setMask(t, dm, '100% 100%', 'no-repeat');
            // ละอองบนส่วนสว่างของรูป: ทับสีแบบปกติจางๆ ให้เห็นเม็ดสีบนพื้นขาวเหมือนการ์ดจริง
            p.style.display = '';
            p.style.background = DUST_ARC;
            p.style.setProperty('--dk', DUST_DK);
            p.style.backgroundSize = '100% 100%';
            p.style.backgroundPosition = '0 0';
            p.style.mixBlendMode = 'normal';
            p.style.opacity = '.42';
            p.style.filter = 'saturate(1.3)';
            setMask(p, dm, '100% 100%', 'no-repeat');
            // ดาว 5 แฉก: สีไล่ช้าๆ × วงแสงของดาวเอง
            const [sg, st] = rings; // เงาอยู่ใต้ดาวสี
            st.style.background = STAR_HUE;
            st.style.backgroundBlendMode = '';
            st.style.backgroundSize = '100% 240%';
            st.style.backgroundPosition = '0 calc(var(--px,50)*.9% + var(--py,50)*.4%)';
            st.style.mixBlendMode = 'screen';
            st.style.opacity = '1';
            st.style.filter = 'saturate(1.4) brightness(calc(1.05 + var(--g,0)*.2))';
            setLitMask(st, sm, 90, 65);
            // ชั้นล่างของดาว: สีเดียวกันแบบปกติ (เห็นบนพื้นสว่าง · ดาวที่ไม่โดนแสงเป็นจุดเข้ม)
            sg.style.background = STAR_HUE;
            sg.style.backgroundBlendMode = '';
            sg.style.backgroundSize = '100% 240%';
            sg.style.backgroundPosition = '0 calc(var(--px,50)*.9% + var(--py,50)*.4%)';
            sg.style.mixBlendMode = 'normal';
            sg.style.opacity = '.4';
            sg.style.filter = 'saturate(1.4)';
            setLitMask(sg, sm, 90, 65);
            sh.style.opacity = `calc(${0.25 * c.shine} + var(--g,0)*${0.75 * c.shine})`;
            base.style.filter = '';
            return;
        }
        if (c.hearts) {
            // หัวใจโฮโลแกรม (ไฟ 3 ส่วน): เส้นแสงในหัวใจวาดบน canvas (heartDraw) · สว่างเต็มในวงไฟหลัก ครึ่งๆ ในวงไฟเสริม
            // นอกนั้นเหลือจางเท่าแสงรอบห้อง · สี่เหลี่ยม = แผ่นรุ้ง (HEART_HUE) มองผ่านลาย ใช้วงไฟเยื้องขวา 40%
            // → สว่างคนละมุมกับหัวใจ (ตามคลิปการ์ดขาว) · เงาใส = แผ่นหัวใจจางๆ + ขอบนูนสีเงิน (ไม่ขึ้นกับไฟ)
            const M = needMask(face, 'heart');
            if (!M) return wait();
            const [boxes, all] = M.urls;
            const pos = (dh) => `0 calc((var(--px,50) * ${HEART_SPD} + var(--py,50) * ${HEART_SPD * 0.5}) * 1% + ${dh}%)`;
            t.style.display = '';
            t.style.background = HEART_HUE;
            t.style.backgroundBlendMode = '';
            t.style.backgroundSize = '100% 200%';
            t.style.backgroundRepeat = 'repeat';
            t.style.backgroundPosition = pos(HEART_HOFF * 200);
            t.style.mixBlendMode = 'screen';
            t.style.opacity = '1';
            t.style.filter = 'saturate(1.6) brightness(1.3)';
            setLitMask(t, boxes, 100, 75, 40, 30);
            // สี่เหลี่ยมบนส่วนสว่างของรูป: สีเดียวกันแบบปกติจางๆ (screen อย่างเดียวหายบนพื้นขาว)
            const bx = rings[0];
            bx.style.background = HEART_HUE;
            bx.style.backgroundBlendMode = '';
            bx.style.backgroundSize = '100% 200%';
            bx.style.backgroundRepeat = 'repeat';
            bx.style.backgroundPosition = pos(HEART_HOFF * 200);
            bx.style.mixBlendMode = 'normal';
            bx.style.opacity = '.4';
            bx.style.filter = 'saturate(1.4)';
            setLitMask(bx, boxes, 100, 75, 40, 30);
            p.style.display = '';
            p.style.background = '#e9e8f2';
            p.style.backgroundSize = '';
            p.style.backgroundRepeat = '';
            p.style.backgroundPosition = '';
            p.style.mixBlendMode = 'normal';
            p.style.opacity = '.26';
            p.style.filter = '';
            setMask(p, all, '100% 100%', 'no-repeat');
            heartOn(face);
            sh.style.opacity = `calc(${0.25 * c.shine} + var(--g,0)*${0.75 * c.shine})`;
            base.style.filter = '';
            return;
        }
        if (c.foil) {
            // การ์ดที่ทำฟอยล์เคลือบด้านทั้งใบ ฟอยล์เฉพาะจุด มืดตอนมองตรง วาบตอนเอียง
            base.style.filter = MATTE_FILTER;
            sh.style.opacity = '0';
            p.style.display = 'none';
            if (foilMask === 'none') {
                t.style.display = 'none';
                return;
            }
            t.style.display = '';
            t.style.background = c.foil;
            t.style.backgroundSize = '300% 300%';
            t.style.backgroundPosition = 'calc(var(--px,50)*1%) calc(var(--py,50)*1%)';
            t.style.mixBlendMode = 'normal';
            t.style.opacity = '1';
            t.style.filter = 'brightness(calc(.8 + var(--g,0)*.55)) saturate(calc(.7 + var(--g,0)*.6))';
            if (foilMask) setMask(t, foilMask, '100% 100%', 'no-repeat');
            else setMask(t, 'none', 'auto', 'repeat');
            return;
        }
        if (c.tint) {
            const [bg, size, blend, op] = c.tint();
            t.style.display = '';
            t.style.background = bg;
            t.style.backgroundSize = size;
            t.style.mixBlendMode = blend;
            t.style.opacity = op;
            t.style.backgroundPosition = 'calc(var(--px,50)*1%) calc(var(--py,50)*1%)';
            t.style.backgroundBlendMode = '';
            t.style.filter = '';
            setMask(t, 'none', 'auto', 'repeat');
        } else t.style.display = 'none';
        if (c.tex) {
            const [u, sz, b, a] = c.tex();
            p.style.display = '';
            p.style.background = u;
            p.style.backgroundSize = `${sz * scale}px ${sz * scale}px`;
            p.style.backgroundPosition = '0 0';
            p.style.mixBlendMode = 'normal';
            p.style.opacity = `calc(${b * 0.35} + var(--g,0)*${a + b * 0.5})`;
            p.style.filter = 'hue-rotate(calc(var(--px,50)*3deg)) brightness(calc(.9 + var(--g,0)*.4))';
        } else p.style.display = 'none';
        sh.style.opacity = c.shine ? `calc(${0.25 * c.shine} + var(--g,0)*${0.75 * c.shine})` : '0';
        base.style.filter = c.filter || '';
    }

    /* ===== ลายน้ำ: ข้อความเล็กจางๆ กลางขอบล่าง (เฉพาะด้านที่เป็นรูปของลูกค้า) ===== */
    const WM_TEXT = 'CCC 猫 SAMPLE';
    /* ทำเฉพาะตอนมีรูปของลูกค้า (รูปตัวอย่างร้านไม่มีลายน้ำ) · ทำใหม่เมื่อขนาดการ์ดเปลี่ยน */
    let wmMade = 0,
        wmUrl = '';
    function makeWM() {
        if (!(front.classList.contains('wm') || back.classList.contains('wm'))) return;
        const W = frontBase.clientWidth,
            H = frontBase.clientHeight;
        if (!W || !H) return;
        wmMade = W;
        const k = Math.min(3, window.devicePixelRatio || 1) * 1.5,
            c = document.createElement('canvas');
        c.width = Math.round(W * k);
        c.height = Math.round(H * k);
        const x = c.getContext('2d'),
            fs = Math.max(8, W * 0.042);
        x.scale(k, k);
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillStyle = '#fff';
        x.font = `500 ${fs}px Mitr,"Noto Sans JP",sans-serif`;
        if ('letterSpacing' in x) x.letterSpacing = `${(fs * 0.12).toFixed(1)}px`;
        x.globalAlpha = 0.5;
        x.shadowColor = 'rgba(40,30,70,.35)';
        x.shadowBlur = 3;
        x.fillText(WM_TEXT, W / 2, H - H * 0.035 - fs / 2);
        canvasToUrl(c).then((url) => {
            if (wmUrl.startsWith('url(blob:')) URL.revokeObjectURL(wmUrl.slice(4, -1));
            wmUrl = url;
            QA('.pv-wm').forEach((e) => (e.style.backgroundImage = url));
        });
    }

    /* ===== สถานะ: ตัวเลือกการเคลือบมาจากกล่องสั่งซื้อจริง ===== */
    const bridge = () => window.cccPhotocard || null;
    function derived() {
        const b = bridge(),
            s = b && b.state();
        if (!s) return { front: 'none', back: 'none', backPrinted: false, wt: 'normal' };
        const wt = s.workType;
        if (wt === 'normal') return { front: 'none', back: 'none', backPrinted: s.opt === 1, wt };
        if (wt === 'mix' || s.opt === 2) return { front: keyOf(s.front), back: keyOf(s.back), backPrinted: true, wt };
        // เคลือบ 1 ด้าน: ปกติด้านหน้า แต่เลือกจากพรีวิวให้เป็นด้านหลังได้ (พิมพ์ 2 ด้าน)
        if (s.opt === 1 && s.oneSide === 'back') return { front: 'none', back: keyOf(s.front), backPrinted: true, wt };
        return { front: keyOf(s.front), back: 'none', backPrinted: s.opt === 1, wt };
    }
    const src = { front: 'shop', back: 'shop' };
    let foilImgF = null,
        foilImgB = null;

    /* ===== รูปตัวอย่างของร้าน (หลัง: โลโก้ร้าน) ===== */
    const BACK_SVG = (fill) =>
        `<svg xmlns="http://www.w3.org/2000/svg" width="650" height="1004" viewBox="0 0 650 1004" preserveAspectRatio="none">${fill ? '<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6defc"/><stop offset="1" stop-color="#d6ebfa"/></linearGradient></defs><rect width="650" height="1004" fill="url(#b)"/>' : ''}` +
        `<g fill="none" stroke="${fill ? '#a794e6' : 'black'}" stroke-opacity="${fill ? 0.35 : 1}" stroke-width="${fill ? 2 : 5}">${Array.from({ length: 9 }, (_, i) => `<circle cx="325" cy="502" r="${60 + i * 48}"/>`).join('')}</g>` +
        `<text x="325" y="520" font-family="Mitr,sans-serif" font-size="64" fill="${fill ? '#8f78e0' : 'black'}" text-anchor="middle" letter-spacing="4">CCC 猫</text>` +
        `<text x="325" y="570" font-family="Mitr,sans-serif" font-size="24" fill="${fill ? '#8f78e0' : 'black'}" text-anchor="middle" letter-spacing="2">Cat Craft Custom</text></svg>`;
    const SHOP_BACK = URL.createObjectURL(new Blob([BACK_SVG(true)], { type: 'image/svg+xml' }));
    const SHOP_BACK_FOIL = svgUrl(BACK_SVG(false));

    /* ===== รูปของลูกค้า: จัดตำแหน่ง/ซูมได้ทั้งหน้าและหลัง ===== */
    const frontBase = Q('.pv-base', front),
        backBase = Q('.pv-base', back);
    const userBackEl = document.createElement('img');
    userBackEl.alt = 'รูปด้านหลัง';
    const F = {
        front: { base: frontBase, img: $('pvImg'), iw: 0, ih: 0, zoom: 1, ox: 0, oy: 0, L: {} },
        back: { base: backBase, img: userBackEl, iw: 0, ih: 0, zoom: 1, ox: 0, oy: 0, L: {} },
    };
    let editSide = 'front',
        userFront = null,
        userBack = null;
    const E = () => F[editSide];
    function layoutFace(f) {
        if (!f.iw || !f.img.isConnected) return;
        const W = f.base.clientWidth,
            H = f.base.clientHeight;
        if (!W) return;
        const s = Math.max(W / f.iw, H / f.ih) * f.zoom,
            dw = f.iw * s,
            dh = f.ih * s,
            mx = (dw - W) / 2 / W,
            my = (dh - H) / 2 / W;
        f.ox = Math.max(-mx, Math.min(mx, f.ox));
        f.oy = Math.max(-my, Math.min(my, f.oy));
        const x = W / 2 - dw / 2 + f.ox * W,
            y = H / 2 - dh / 2 + f.oy * W;
        f.L = { W, H, s, x, y };
        f.img.classList.remove('fill');
        // วางรูปที่ขนาดที่แสดงจริง (ไม่ใช้ scale() ย่อรูปใหญ่) เบราว์เซอร์จะย่อรูปแบบคมชัด ไม่แตกเป็นพิกเซลตอนเอียง
        f.img.style.width = dw + 'px';
        f.img.style.height = dh + 'px';
        f.img.style.transform = `translate(${x}px,${y}px)`;
    }
    function layout() {
        layoutFace(F.front);
        layoutFace(F.back);
        const e = E();
        $('pvLow').hidden = !(mode === 'edit' && e.L.s && Math.round(e.L.W / e.L.s / CARD_IN) < 150);
        queueFoil();
    }
    function setImage(f, url, done) {
        const t = new Image();
        t.onload = () => {
            f.iw = t.naturalWidth;
            f.ih = t.naturalHeight;
            f.img.src = url;
            f.zoom = 1;
            f.ox = f.oy = 0;
            if (f === F.front) scene.classList.add('ready');
            if (done) done();
            layout();
        };
        if (done) t.onerror = () => scene.classList.remove('picking'); // ไฟล์เปิดไม่ได้
        t.src = url;
    }
    let wmW = 0;
    if (window.ResizeObserver)
        new ResizeObserver(() => {
            layout();
            if (frontBase.clientWidth !== wmW) {
                wmW = frontBase.clientWidth;
                makeWM();
            }
        }).observe(frontBase);
    if (document.fonts) document.fonts.load('500 13px Mitr').then(makeWM, () => {});

    /* ตำแหน่งฟอยล์: PNG พื้นโปร่งใส ส่วนที่ทึบ = ฟอยล์ วางทับรูปด้วยตำแหน่ง/ซูมเดียวกัน */
    const maskFrom = (draw) => {
        const w = 220,
            h = Math.round((220 * 85) / 55),
            c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        draw(c.getContext('2d'), w, h);
        return `url(${c.toDataURL()})`;
    };
    let foilT = 0,
        frontFoil = SAMPLE_FOIL,
        backFoil = SHOP_BACK_FOIL;
    function queueFoil() {
        clearTimeout(foilT);
        foilT = setTimeout(() => {
            calcFoil();
            paintCoats();
        }, 60);
    }
    function calcFoil() {
        frontFoil =
            src.front === 'shop'
                ? SAMPLE_FOIL
                : foilImgF && F.front.L.W
                  ? maskFrom((x, w) => drawFoil(x, w, foilImgF, F.front))
                  : 'none';
        backFoil =
            src.back === 'shop'
                ? SHOP_BACK_FOIL
                : foilImgB && F.back.L.W
                  ? maskFrom((x, w) => drawFoil(x, w, foilImgB, F.back))
                  : 'none';
    }
    function drawFoil(x, w, im, f) {
        const k = w / f.L.W;
        x.drawImage(im, f.L.x * k, f.L.y * k, f.iw * f.L.s * k, f.ih * f.L.s * k);
    }
    function drawBack() {
        const d = derived();
        if (!d.backPrinted) backBase.innerHTML = '<div class="pv-blank">ด้านหลังไม่พิมพ์<br><small>แตะไอคอนเพื่อใส่รูปด้านหลัง</small></div>';
        else if (src.back === 'user') {
            if (userBackEl.parentNode !== backBase || backBase.children.length > 1) {
                backBase.textContent = '';
                backBase.appendChild(userBackEl);
                layoutFace(F.back);
            }
        } else if (!Q('img.fill', backBase)) backBase.innerHTML = `<img class="fill" src="${SHOP_BACK}" alt="ด้านหลัง">`;
        $('pvUpBack').classList.toggle('used', d.backPrinted && src.back === 'user');
    }
    function paintCoats() {
        const d = derived();
        applyCoat(front, shown(d.front), 1, frontFoil);
        applyCoat(back, d.backPrinted ? shown(d.back) : 'none', 1, backFoil);
    }

    /* ===== หมุนและแสง ===== */
    let ry = 0, // เปิดหน้า: การ์ดหันตรงรอก่อน (เอียงโชว์เมื่อหน้าโหลดเสร็จ)
        rx = 0,
        mode = 'view',
        sweeping = 0,
        introT = 0, // รอบรอเอียงตอนเปิดหน้า (เพิ่มค่า = ยกเลิกที่รออยู่)
        side = 'front',
        pressed = null;
    function render() {
        card.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
        const a = (((ry % 360) + 540) % 360) - 180,
            b = a > 0 ? a - 180 : a + 180;
        const set = (el, ang) => {
            const q = Math.min(1, (Math.abs(ang) + Math.abs(rx) * 0.8) / 50);
            el.style.setProperty('--g', (q * q * (3 - 2 * q)).toFixed(3));
            el._ang = ang;
            el._rx = rx;
            if (Math.abs(ang) < 90) setLight(el, ang, rx, lightOx, lightOy);
        };
        set(front, a);
        set(back, b);
        lightKick();
        const s = Math.abs(a) < 90 ? 'front' : 'back';
        if (s !== side) {
            side = s;
            caption();
            tools();
        }
    }
    const nearest = () => Math.round(ry / 180) * 180;
    function snapTo(y, x) {
        cancelAnimationFrame(sweeping);
        card.classList.add('snap');
        ry = y;
        rx = x || 0;
        render();
        clearTimeout(snapTo.t);
        snapTo.t = setTimeout(() => card.classList.remove('snap'), 560);
    }
    let sweepT = 0;
    const sweepActive = () => performance.now() - sweepT < 1800;
    /* เอียงซ้ายขวาให้เห็นแสงบนฟิล์ม */
    function sweep() {
        if (reduced() || !scene.offsetParent) return;
        sweepT = performance.now();
        introT++; // เอียงแล้ว ไม่ต้องรอเอียงตอนเปิดหน้าอีก
        cancelAnimationFrame(sweeping);
        card.classList.remove('snap');
        const y0 = nearest(),
            t0 = performance.now(),
            D = 1700;
        busyUntil = t0 + D + 100;
        const step = (t) => {
            const p = Math.min(1, (t - t0) / D);
            ry = y0 - Math.sin(p * Math.PI * 2) * (1 - p * 0.5) * 30; // หันเข้าหาไฟหลักก่อน
            rx = Math.sin(p * Math.PI) * 9; // เงยขึ้นหาไฟ
            render();
            if (p < 1) sweeping = requestAnimationFrame(step);
            else snapTo(y0);
        };
        sweeping = requestAnimationFrame(step);
    }
    const showBack = () => side !== 'back' && snapTo(nearest() + 180);
    const showFront = () => side !== 'front' && snapTo(nearest() + 180);
    let onThumb = '';
    function caption() {
        const d = derived(),
            k = side === 'front' ? d.front : d.back;
        // รูปย่อที่เลือก = การเคลือบของด้านที่กำลังเห็น (ด้านหลังที่ไม่พิมพ์ = ไม่เลือกอะไร)
        const vis = side === 'back' && !d.backPrinted ? '' : k === 'none' ? 'glossy' : k;
        QA('.pv-thumb').forEach((b) => b.classList.toggle('on', b.dataset.coat === vis));
        if (vis !== onThumb) {
            onThumb = vis;
            railTo(vis);
        }
        const c = COATS[k];
        let t = c.label;
        if (!ready(k)) t += ' (ตัวอย่างรออัปเดต)';
        else if (c.foil && (side === 'front' ? frontFoil : backFoil) === 'none') t += ' (ยังไม่มีไฟล์ฟอยล์)';
        $('pvCap').textContent = side === 'front' ? `${t} · ด้านหน้า` : d.backPrinted ? `${t} · ด้านหลัง` : 'ด้านหลัง · ไม่พิมพ์';
    }
    function hideHint() {
        $('pvTry').classList.add('hide');
    }

    /* ===== ลาก / ถ่างนิ้ว ===== */
    const pts = new Map();
    let last = null,
        pinch0 = 0,
        zoom0 = 1;
    scene.addEventListener('contextmenu', (e) => e.preventDefault());
    scene.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button,input')) return;
        scene.setPointerCapture(e.pointerId);
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        introT++; // ลูกค้าจับการ์ดเองแล้ว ไม่เอียงโชว์
        cancelAnimationFrame(sweeping);
        card.classList.remove('snap');
        hideHint();
        last = { x: e.clientX, y: e.clientY };
        if (pts.size === 2) {
            const [a, b] = [...pts.values()];
            pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
            zoom0 = E().zoom;
        }
    });
    scene.addEventListener('pointermove', (e) => {
        if (!pts.has(e.pointerId)) {
            // เมาส์: เอียงตามตำแหน่งเมาส์เล็กน้อย
            if (e.pointerType === 'mouse' && mode === 'view' && !card.classList.contains('snap') && !sweepActive()) {
                const r = scene.getBoundingClientRect();
                ry = nearest() + ((e.clientX - r.left) / r.width - 0.5) * 34;
                rx = -((e.clientY - r.top) / r.height - 0.5) * 22;
                render();
            }
            return;
        }
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size === 2 && mode === 'edit') {
            const [a, b] = [...pts.values()];
            E().zoom = Math.max(1, Math.min(3, (zoom0 * Math.hypot(a.x - b.x, a.y - b.y)) / pinch0));
            $('pvZoom').value = E().zoom;
            layout();
            return;
        }
        const dx = e.clientX - last.x,
            dy = e.clientY - last.y;
        last = { x: e.clientX, y: e.clientY };
        if (mode === 'edit') {
            const f = E(),
                W = f.base.clientWidth;
            f.ox += dx / W;
            f.oy += dy / W;
            layout();
        } else {
            ry += dx * 0.55;
            rx = Math.max(-28, Math.min(28, rx - dy * 0.35));
            render();
        }
    });
    const up = (e) => {
        pts.delete(e.pointerId);
        if (!pts.size && mode === 'view') snapTo(nearest());
        if (pts.size === 1) last = [...pts.values()][0];
    };
    scene.addEventListener('pointerup', up);
    scene.addEventListener('pointercancel', up);
    scene.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse' && !pts.size && mode === 'view' && !sweepActive()) snapTo(nearest());
    });
    scene.addEventListener(
        'wheel',
        (e) => {
            if (mode !== 'edit') return;
            e.preventDefault();
            const f = E();
            f.zoom = Math.max(1, Math.min(3, f.zoom * (e.deltaY < 0 ? 1.06 : 1 / 1.06)));
            $('pvZoom').value = f.zoom;
            layout();
        },
        { passive: false },
    );
    scene.addEventListener('keydown', (e) => {
        if (mode === 'edit') {
            const m = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
            if (m) {
                e.preventDefault();
                E().ox += m[0];
                E().oy += m[1];
                layout();
            }
            return;
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            hideHint();
            snapTo(nearest() + (e.key === 'ArrowLeft' ? -180 : 180));
        }
    });

    /* ===== ใส่รูป (อ่านในเครื่อง ไม่ส่งไปไหน) ===== */
    let got = false; // เลือกไฟล์แล้ว (รอรูปขึ้น)
    const pick = (f, cb) => {
        got = true;
        if (f && f.type.startsWith('image/')) cb(URL.createObjectURL(f));
        else pickEnd();
    };
    const markUploaded = () => {
        try {
            localStorage.setItem('pvUploaded', '1');
        } catch (e) {}
    };
    function useFront(url) {
        userFront = url;
        src.front = 'user';
        foilImgF = null;
        markUploaded();
        hideHint();
        setImage(F.front, url, () => {
            pickEnd();
            refresh();
            setMode('edit', 'front');
        });
    }
    function useBack(url) {
        setImage(F.back, url, () => {
            pickEnd();
            userBack = url;
            src.back = 'user';
            foilImgB = null;
            markUploaded();
            hideHint();
            // ใส่รูปหลังแล้วแต่ยังพิมพ์ด้านเดียว → เปลี่ยนเป็นพิมพ์ 2 ด้าน
            if (!derived().backPrinted && bridge())
                bridge().apply((s, applyChoice) => {
                    if (s.workType === 'mix') return;
                    if (s.workType === 'normal') s.opt = 1;
                    else if (s.opt === 0) applyChoice(s, 'opt', 1);
                });
            refresh();
            setMode('edit', 'back');
        });
    }
    /* กำลังเลือกรูป: ไอคอนใส่รูปโผล่กลางรูป จนรูปใหม่ขึ้น หรือปิดหน้าเลือกรูปโดยไม่เลือก */
    let picking = 0;
    const pickEnd = () => {
        clearTimeout(picking);
        picking = 0;
        scene.classList.remove('picking');
    };
    function choose(input) {
        got = false;
        scene.classList.add('picking');
        clearTimeout(picking);
        picking = setTimeout(pickEnd, 60000);
        // ยกเลิก: บางเครื่องไม่มี event cancel → กลับมาที่หน้าแล้วไม่มีไฟล์ = ยกเลิก
        window.addEventListener(
            'focus',
            () =>
                setTimeout(() => {
                    if (!got) pickEnd();
                }, 1200),
            { once: true },
        );
        input.click();
    }
    ['pvFileFront', 'pvFileBack'].forEach((id) => $(id).addEventListener('cancel', pickEnd));
    $('pvUpFront').addEventListener('click', () => choose($('pvFileFront')));
    $('pvUpBack').addEventListener('click', () => choose($('pvFileBack')));
    $('pvFileFront').addEventListener('change', (e) => {
        pick(e.target.files[0], useFront);
        e.target.value = '';
    });
    $('pvFileBack').addEventListener('change', (e) => {
        pick(e.target.files[0], useBack);
        e.target.value = '';
    });
    $('pvFileFoil').addEventListener('change', (e) => {
        pick(e.target.files[0], (url) => {
            const t = new Image();
            t.onload = () => {
                if (side === 'back') foilImgB = t;
                else foilImgF = t;
                refresh();
                sweep();
            };
            t.src = url;
        });
        e.target.value = '';
    });
    ['dragenter', 'dragover'].forEach((t) =>
        scene.addEventListener(t, (e) => {
            e.preventDefault();
            scene.classList.add('drop');
        }),
    );
    ['dragleave', 'drop'].forEach((t) =>
        scene.addEventListener(t, (e) => {
            e.preventDefault();
            scene.classList.remove('drop');
        }),
    );
    scene.addEventListener('drop', (e) => pick(e.dataTransfer.files[0], side === 'back' ? useBack : useFront));

    /* ===== แถบเครื่องมือ: ปุ่มที่ควรกดต่อจะยืดพร้อมคำ ปุ่มที่ไม่ใช้ยุบหายแบบ liquid ===== */
    function show(el, on) {
        el.classList.toggle('gone', !on);
        el.toggleAttribute('inert', !on);
        el.setAttribute('aria-hidden', String(!on));
    }
    // s = คำบนปุ่ม (สั้น ให้พอดีแถบบนจอแคบ) · full = ชื่อเต็มสำหรับโปรแกรมอ่านหน้าจอ
    const setLb = (el, s, full) => {
        Q('.pv-tb-lb', el).textContent = s;
        el.setAttribute('aria-label', full || s);
    };
    const ICON_ADJ =
        '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6.5 2.5v13a2 2 0 0 0 2 2h13M2.5 6.5h13a2 2 0 0 1 2 2v13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const ICON_DONE =
        '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    function setMode(m, s) {
        mode = m;
        scene.classList.toggle('edit', m === 'edit');
        show($('pvZoomBox'), m === 'edit');
        if (m !== 'edit') $('pvLow').hidden = true;
        else {
            editSide = s || side;
            // หันด้านที่จะจัดมาตรงๆ
            snapTo(editSide === 'front' ? Math.round(ry / 360) * 360 : Math.round((ry - 180) / 360) * 360 + 180, 0);
            $('pvZoom').value = E().zoom;
            layout();
            dockInView();
        }
        tools();
    }
    /* ===== แถบสรุปราคาที่ลอยอยู่ล่างจอ (มือถือ) ไม่บังแถบปุ่มการ์ด =====
       แถบปุ่มอยู่หลังแถบลอยเมื่อไหร่ แถบลอยหลบลงไป · เลื่อนจอจนแถบปุ่มพ้นแล้วแถบลอยกลับมา */
    const dock = Q('#photocard .pv-dock');
    const floatBar = () => {
        const b = Q('#photocard .pcx-bar');
        if (!b) return null;
        const cs = getComputedStyle(b),
            dy = parseFloat(cs.getPropertyValue('--bar-dy')) || 0; // เมนูล่างหลบอยู่ = แถบลงไปแทนที่
        return cs.position === 'fixed' ? { b, top: innerHeight - parseFloat(cs.bottom) + dy - b.offsetHeight, nav: parseFloat(cs.bottom) - dy } : { b };
    };
    let avoidQ = 0;
    function barAvoid() {
        avoidQ = 0;
        const f = floatBar();
        if (!f) return;
        let away = false;
        if (f.top !== undefined && !f.b.classList.contains('open') && $('photocard').classList.contains('active')) {
            const r = dock.getBoundingClientRect();
            away = r.height > 0 && r.bottom > f.top - 6 && r.top < innerHeight;
        }
        if (f.b.classList.contains('pv-away') !== away) {
            f.b.classList.toggle('pv-away', away);
            f.b.toggleAttribute('inert', away);
        }
    }
    const avoidSoon = () => avoidQ || (avoidQ = requestAnimationFrame(barAvoid));
    addEventListener('scroll', avoidSoon, { passive: true });
    addEventListener('resize', () => {
        fitBar();
        avoidSoon();
    });
    // เข้าโหมดจัดรูป: เลื่อนจอให้เห็นแถบซูม/ปุ่มเสร็จ (ไม่ให้อยู่หลังแถบเมนูล่าง)
    function dockInView() {
        const f = floatBar();
        if (!f || f.top === undefined) return;
        const by = dock.getBoundingClientRect().bottom - (innerHeight - f.nav - 10);
        if (by > 0) scrollBy({ top: by, behavior: reduced() ? 'auto' : 'smooth' });
    }
    function tools() {
        const d = derived(),
            onBack = side === 'back',
            userFace = onBack ? src.back === 'user' : src.front === 'user';
        const coat = onBack ? (d.backPrinted ? d.back : 'none') : d.front,
            foilHere = !!COATS[coat].foil && ready(coat);
        const hasFile = onBack ? !!foilImgB : !!foilImgF,
            ed = mode === 'edit';
        // ปุ่มใส่รูปอยู่ที่เดิมเสมอ (หลังใส่แล้ว = เปลี่ยนรูป) · ลำดับ: ใส่รูป > จัดรูป > ฟอยล์ > พลิก > รีเซ็ต
        show($('pvUpBtn'), !ed);
        setLb($('pvUpBtn'), userFace ? 'เปลี่ยนรูป' : onBack ? 'ใส่รูปหลัง' : 'ใส่รูป', userFace ? 'เปลี่ยนรูป' : onBack ? 'ใส่รูปด้านหลัง' : 'ใส่รูป');
        const ab = $('pvAdjust');
        show(ab, userFace && (!onBack || d.backPrinted));
        ab.classList.toggle('on', ed);
        if (ab.dataset.ed !== String(ed)) {
            ab.dataset.ed = String(ed);
            Q('.pv-tb-ic', ab).innerHTML = ed ? ICON_DONE : ICON_ADJ;
            setLb(ab, ed ? 'เสร็จ' : 'จัดรูป');
        }
        show($('pvFoilBtn'), userFace && foilHere && !ed);
        setLb($('pvFoilBtn'), hasFile ? 'เปลี่ยนไฟล์ฟอยล์' : 'ใส่ไฟล์ฟอยล์');
        $('pvFoilHelp').hidden = !(userFace && foilHere && !hasFile);
        show($('pvReset'), (src.front === 'user' || src.back === 'user') && !ed);
        show($('pvFlip'), !ed);
        const vis = (id) => !$(id).classList.contains('gone');
        let prim = ed ? 'pvAdjust' : userFace && foilHere && !hasFile ? 'pvFoilBtn' : !userFace ? 'pvUpBtn' : vis('pvAdjust') ? 'pvAdjust' : 'pvFlip';
        if (pressed && vis(pressed)) prim = pressed;
        QA('.pv-tb').forEach((b) => b.classList.toggle('x', b.id === prim));
        fitBar();
        avoidSoon();
    }
    /* ปุ่มที่ยืดพร้อมคำต้องอยู่ในแถบ: กว้างไม่พอ (จอแคบมาก) → เหลือแต่ไอคอน */
    function fitBar() {
        const bar = Q('.pv-bar'),
            bs = QA('.pv-tb', bar).filter((b) => !b.classList.contains('gone'));
        if (mode === 'edit' || !bs.length) return bar.classList.remove('tight');
        const need = bs.reduce((w, b) => w + (b.classList.contains('x') ? 54 + Q('.pv-tb-lb', b).scrollWidth : 40), 10 + 2 * (bs.length - 1));
        bar.classList.toggle('tight', need > dock.clientWidth);
    }
    $('pvFlip').addEventListener('click', () => {
        hideHint();
        pressed = 'pvFlip';
        if (mode === 'edit') setMode('view');
        snapTo(nearest() + 180);
        tools();
    });
    $('pvAdjust').addEventListener('click', (e) => {
        pressed = null;
        setMode(mode === 'edit' ? 'view' : 'edit');
        e.currentTarget.blur();
    });
    $('pvFoilBtn').addEventListener('click', () => {
        pressed = null;
        $('pvFileFoil').click();
    });
    $('pvUpBtn').addEventListener('click', () => {
        pressed = null;
        choose($(side === 'back' ? 'pvFileBack' : 'pvFileFront'));
    });
    $('pvReset').addEventListener('click', (e) => {
        e.currentTarget.blur();
        pressed = null;
        src.front = src.back = 'shop';
        userFront = userBack = foilImgF = foilImgB = null;
        F.back.iw = 0;
        setMode('view');
        setImage(F.front, SAMPLE);
        refresh();
        showFront();
        sweep();
    });
    $('pvZoom').addEventListener('input', (e) => {
        E().zoom = +e.target.value;
        layout();
    });

    /* ===== รูปย่อฟิล์ม: กดแล้วเลือกการเคลือบในกล่องสั่งซื้อให้ด้วย ===== */
    const THUMBS = ['glossy', 'matte', 'rainbow', 'glitter', 'star', 'heart', 'dust', 'crystal', 'snow', 'gold', 'silver', 'holo'];
    const SW = '<span class="pv-sw pv-face"><span class="pv-base"></span><span class="pv-tint"></span><span class="pv-pat"></span><span class="pv-shine"></span></span>';
    $('pvThumbs').innerHTML = THUMBS.map((k, i) => {
        const c = COATS[k],
            ok = ready(k);
        const sep = i && ready(THUMBS[i - 1]) !== ok ? '<span class="pv-tsep" aria-hidden="true"></span>' : '';
        return (
            sep +
            `<button type="button" class="pcx-thumb pv-thumb${ok ? '' : ' soon'}" data-coat="${k}"${ok ? '' : ' aria-disabled="true"'} aria-label="${ok ? 'ดูตัวอย่าง ' + c.label : c.label + ' ตัวอย่างรออัปเดต'}">` +
            `<span class="pcx-thumb-img">${SW}${ok ? '' : '<span class="pv-soon-tag">รออัปเดต</span>'}</span><span class="pcx-thumb-label">${c.short || c.name}</span></button>`
        );
    }).join('');
    QA('.pv-thumb').forEach((b) => {
        const f = Q('.pv-sw', b),
            k = b.dataset.coat;
        applyCoat(f, ready(k) ? k : 'none', 0.45);
        if (!ready(k)) Q('.pv-shine', f).style.opacity = '0';
        f.style.setProperty('--px', 30);
        f.style.setProperty('--py', 40);
        f.style.setProperty('--lx', 24);
        f.style.setProperty('--ly', 28);
        f.style.setProperty('--lg', 1);
        f.style.setProperty('--lt', 1);
        f.style.setProperty('--ls', 1);
        f.style.setProperty('--fx', 92);
        f.style.setProperty('--fy', 32);
        f.style.setProperty('--g', 0.85);
        if (f._ht) heartDraw(f, 30, 40, 24, 28);
    });
    $('pvThumbs').addEventListener('click', (e) => {
        const b = e.target.closest('.pv-thumb');
        if (!b || !ready(b.dataset.coat)) return;
        chooseCoat(b.dataset.coat);
    });
    /* แถบฟิล์มด้านข้าง: เลื่อนให้รูปย่อที่เลือกอยู่กลางแถบ + จางขอบบน/ล่างเมื่อยังเลื่อนต่อได้ */
    const rail = $('pvRail');
    function railEdge() {
        rail.classList.toggle('top', rail.scrollTop < 4);
        rail.classList.toggle('end', rail.scrollTop + rail.clientHeight > rail.scrollHeight - 4);
    }
    function railTo(k) {
        const t = k && Q(`.pv-thumb[data-coat="${k}"]`, rail);
        if (!t || !rail.clientHeight) return railEdge();
        rail.scrollTo({ top: t.offsetTop - (rail.clientHeight - t.offsetHeight) / 2, behavior: reduced() ? 'auto' : 'smooth' });
    }
    rail.addEventListener('scroll', railEdge, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(() => railTo(onThumb)).observe(rail);

    /* กดรูปย่อ = เปลี่ยนการเคลือบของ "ด้านที่กำลังเห็น" แล้วแปลงเป็นตัวเลือกในกล่องสั่งซื้อ
       มันวาว = ผิวเริ่มต้นของการ์ด (ไม่เคลือบเพิ่ม) */
    function chooseCoat(k) {
        const b = bridge();
        if (!b) return;
        hideHint();
        const d = derived(),
            nm = (key) => (key === 'none' ? null : COATS[key].name),
            val = k === 'glossy' ? null : COATS[k].name;
        let f = nm(d.front),
            bk = d.backPrinted ? nm(d.back) : null;
        if (side === 'back' && d.backPrinted) bk = val;
        else f = val;
        if (f === nm(d.front) && bk === (d.backPrinted ? nm(d.back) : null)) return;
        b.apply((s) => setCoats(s, f, bk, d.backPrinted, b.kind));
    }
    /* หน้า/หลัง (null = มันวาว) + พิมพ์กี่ด้าน → workType / opt / ชื่อฟิล์ม-ฟอยล์ */
    function setCoats(s, f, bk, two, kind) {
        s.oneSide = 'front';
        const one = (x, sideName, opt) => {
            const kd = kind(x);
            s.workType = kd;
            s.opt = opt;
            s[kd] = s.front = s.back = x;
            s.backLinked = true;
            s.oneSide = sideName;
        };
        if (!two) {
            if (f) one(f, 'front', 0);
            else (s.workType = 'normal'), (s.opt = 0);
        } else if (!f && !bk) (s.workType = 'normal'), (s.opt = 1);
        else if (!f || !bk) one(f || bk, f ? 'front' : 'back', 1);
        else if (kind(f) === kind(bk)) {
            s.workType = kind(f);
            s.opt = 2;
            s[kind(f)] = f;
            s.front = f;
            s.back = bk;
            s.backLinked = f === bk;
        } else {
            s.workType = 'mix';
            s.opt = 0;
            s.front = f;
            s.back = bk;
            s[kind(f)] = f;
            s[kind(bk)] = bk;
            s.backLinked = false;
        }
    }

    /* ===== วาดใหม่เมื่อกล่องสั่งซื้อเปลี่ยน ===== */
    let prev = null;
    function refresh() {
        pressed = null;
        $('pvUpFront').classList.toggle('used', src.front === 'user');
        front.classList.toggle('wm', src.front === 'user');
        back.classList.toggle('wm', src.back === 'user');
        if ((src.front === 'user' || src.back === 'user') && wmMade !== frontBase.clientWidth) makeWM();
        drawBack();
        calcFoil();
        paintCoats();
        caption();
        tools();
    }
    function onOrderChange() {
        const d = derived(),
            p = prev;
        prev = d;
        refresh();
        if (!p) return;
        // ด้านไหนเปลี่ยน หันด้านนั้นมาให้ดู (เปลี่ยนทั้งสองด้าน = อยู่ด้านเดิม) แล้วเอียงให้เห็นแสงบนฟิล์ม
        const fc = same(p.front) !== same(d.front),
            bc = same(p.back) !== same(d.back) || p.backPrinted !== d.backPrinted;
        if (!fc && !bc) return;
        let to = fc && bc ? side : fc ? 'front' : 'back';
        if (to === 'back' && !d.backPrinted) to = 'front';
        if (to === 'back') showBack();
        else showFront();
        if (same(to === 'back' ? d.back : d.front) !== 'none') sweep();
    }
    document.addEventListener('ccc:photocard-change', onOrderChange);
    document.addEventListener('ccc:photocard-ready', onOrderChange);

    setImage(F.front, SAMPLE);
    onOrderChange();
    render();
    try {
        if (localStorage.getItem('pvUploaded')) hideHint();
    } catch (e) {}
    /* เปิดหน้า: เอียงให้เห็นว่าหมุนได้ (ทุกครั้งที่เข้าหน้า) */
    document.addEventListener('ccc:photocard-shown', avoidSoon);
    /* เปิดหน้า/รีเฟรช: การ์ดหันตรงรอก่อน จนรูปการ์ดขึ้น หน้าโหลดเสร็จ และเครื่องว่าง แล้วค่อยเอียงโชว์
       (ระหว่างโหลดเครื่องยังทำงานหนัก เอียงตอนนั้นจะกระตุก) · รอนานสุด cap ms แล้วเอียงเลย */
    function introSweep(cap) {
        const run = ++introT;
        let done = false;
        const go = () => {
            if (done || run !== introT) return;
            done = true;
            sweep();
        };
        setTimeout(go, cap);
        const check = () => {
            if (done || run !== introT) return;
            if (!scene.classList.contains('ready') || document.readyState !== 'complete') return setTimeout(check, 100);
            // เครื่องว่าง = เฟรมเดินลื่นติดกัน 8 เฟรม (ไม่มีงานหนักค้าง)
            let n = 0,
                last = 0;
            const frame = (t) => {
                if (done || run !== introT) return;
                n = last && t - last < 50 ? n + 1 : 0;
                last = t;
                if (n >= 8) go();
                else requestAnimationFrame(frame);
            };
            requestAnimationFrame(frame);
        };
        setTimeout(check, 300);
    }
    document.addEventListener('ccc:photocard-shown', () => introSweep(2500));
    introSweep(3000);
})();
