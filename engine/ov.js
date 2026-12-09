/* 쿼카 모션랩 · STUDIO 04 OVERLAY — 영상 오버레이
   내 영상(또는 카메라) 속 사람만 오려 내고(MediaPipe 사람 분리) 얼굴 자리를 따라가며 사람 앞뒤로 효과를 얹는다.
   영상은 이 브라우저 안에서만 처리하고 어디에도 올리지 않는다.
   index.html의 'OVERLAY' 단추가 처음 누를 때만 이 파일을 불러온다 (window.QuokaOverlay.open).
   ※ 이 파일은 overlay/build.py가 src/core.js + src/fx_*.js를 묶어 만든 것. 고칠 때는 src/를 고치고 다시 묶는다. */
(() => {
'use strict';
if (window.QuokaOverlay) return;

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35';
const HERE = (document.currentScript && document.currentScript.src) || new URL('overlay/ov.js', document.baseURI).href;
const BASE = new URL('.', HERE).href;
const ROOT = new URL('../', BASE).href;   // 사이트 맨 위 (scenes/ 장면 그림이 있는 곳). 뉴스룸 같은 다른 페이지에서도 같은 곳을 봄
const SANS = '"Pretendard Variable", Pretendard, "Noto Sans KR", sans-serif';
const SERIF = '"Noto Serif KR", serif';
const HAND = '"Nanum Pen Script", "Gaegu", cursive';
const DISPLAY = '"Black Han Sans", "Pretendard Variable", sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';   // 영문·숫자만 있는 줄에만
const LATIN_SERIF = '"Instrument Serif", serif';            // 영문만 있는 줄에만
const KEY = 'qm-ovl-v2';

/* ---------- 작은 도구 (효과 묶음에서 그대로 씀) ---------- */
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const ease = x => 1 - Math.pow(1 - clamp(x), 3);
const easeIO = x => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const spring = x => (x <= 0 ? 0 : x >= 2 ? 1 : 1 - Math.exp(-7 * x) * Math.cos(10 * x));   // x: 초. 살짝 넘어갔다 섬
const lerp = (a, b, k) => a + (b - a) * k;
const hex = h => { h = String(h || '#1d48c8').replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgba = (h, a) => { const c = hex(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };
const mix = (h1, h2, k) => { const a = hex(h1), b = hex(h2); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * clamp(k)).toString(16).padStart(2, '0')).join(''); };
const fmt = s => { s = Math.max(0, s || 0); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
const once = (el, ev) => new Promise(r => el.addEventListener(ev, r, { once: true }));
const $ = id => document.getElementById(id);
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const rnd = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };   // 늘 같은 값을 주는 0~1
const CACHE = new Map();   // 효과가 무거운 그림(지면 등)을 넣어 두는 곳. 크기·글자·색이 바뀌면 비움

function rr(c, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  if (c.roundRect) { c.roundRect(x, y, w, h, r); return; }
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
const font = (c, size, weight = 600, fam = SANS) => { c.font = `${weight} ${Math.max(1, size).toFixed(1)}px ${fam}`; };
function fitSize(c, s, maxW, size, weight = 600, fam = SANS) {
  font(c, size, weight, fam);
  const w = c.measureText(String(s)).width;
  if (w > maxW && w > 0) { size *= maxW / w; font(c, size, weight, fam); }
  return size;
}
function text(c, s, x, y, o = {}) {
  s = String(s == null ? '' : s);
  const fam = o.fam || SANS, wt = o.weight || 600;
  if (o.max) fitSize(c, s, o.max, o.size || 20, wt, fam); else font(c, o.size || 20, wt, fam);
  c.fillStyle = o.color || '#1d1d1f'; c.textAlign = o.align || 'left'; c.textBaseline = o.base || 'alphabetic';
  c.fillText(s, x, y);
}
function cover(c, img, x, y, w, h) {
  if (!img) return;
  const iw = img.videoWidth || img.naturalWidth || img.width, ih = img.videoHeight || img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const s = Math.max(w / iw, h / ih);
  c.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s);
}
function roll(s, k) {   // 숫자는 0부터 굴러 오름 ('92%' → '0%'…'92%')
  const m = /^(\D*)(\d+)(.*)$/.exec(String(s || ''));
  if (!m) return String(s || '');
  return m[1] + Math.round(+m[2] * clamp(k)) + m[3];
}
// 등장: 살짝 아래에서 커지며 또렷해짐. 그릴 것이 없으면 0 (c.save() 안에서 부를 것)
function enter(c, A, d, cx, cy, lift = 0.035) {
  const x = A.t - d;
  if (x <= 0) return 0;
  const k = spring(x), a = ease(x / 0.35), s = 0.92 + 0.08 * k;
  c.globalAlpha *= a;
  c.translate(cx, cy); c.scale(s, s); c.translate(-cx, -cy + (1 - k) * A.u * lift);
  return a;
}
// 유리 패널: 뒤 화면을 흐리게 깔고 옅은 흰빛(밝음)이나 먹빛(어둠)을 덮음
function glass(A, x, y, w, h, r, dark, tint) {
  const c = A.ctx;
  c.save();
  c.shadowColor = dark ? 'rgba(0,0,0,.34)' : 'rgba(16,24,48,.2)'; c.shadowBlur = A.u * 0.045; c.shadowOffsetY = A.u * 0.014;
  rr(c, x, y, w, h, r); c.fillStyle = dark ? 'rgba(12,16,28,.45)' : 'rgba(255,255,255,.3)'; c.fill();
  c.restore();
  c.save(); rr(c, x, y, w, h, r); c.clip();
  c.drawImage(A.blur, 0, 0, A.W, A.H);
  c.fillStyle = dark ? 'rgba(13,17,30,.68)' : 'rgba(255,255,255,.66)'; c.fillRect(x, y, w, h);
  if (tint) { c.fillStyle = tint; c.fillRect(x, y, w, h); }
  const g = c.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, dark ? 'rgba(255,255,255,.09)' : 'rgba(255,255,255,.42)'); g.addColorStop(0.55, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(x, y, w, h);
  c.restore();
  c.save(); rr(c, x + 0.5, y + 0.5, w - 1, h - 1, r); c.lineWidth = Math.max(1, A.u * 0.0016);
  c.strokeStyle = dark ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.88)'; c.stroke(); c.restore();
}
function dot(c, x, y, r, col) { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, Math.PI * 2); c.fillStyle = col; c.fill(); }
function photoCard(c, img, x, y, w, h, rot, u, alpha) {
  c.save(); c.globalAlpha *= alpha; c.translate(x, y); c.rotate(rot);
  const b = Math.max(2, u * 0.005), r = u * 0.012;
  c.shadowColor = 'rgba(0,0,0,.32)'; c.shadowBlur = u * 0.03; c.shadowOffsetY = u * 0.01;
  rr(c, -w / 2 - b, -h / 2 - b, w + 2 * b, h + 2 * b, r + b); c.fillStyle = '#fff'; c.fill();
  c.shadowColor = 'transparent';
  if (img) { c.save(); rr(c, -w / 2, -h / 2, w, h, r); c.clip(); cover(c, img, -w / 2, -h / 2, w, h); c.restore(); }
  c.restore();
}
// 마우스 화살표 (눌렀으면 살짝 작아짐)
function cursor(c, x, y, s, pressed) {
  c.save(); c.translate(x, y); const k = pressed ? 0.88 : 1; c.scale(s * k / 24, s * k / 24);
  c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 17); c.lineTo(4.2, 13.2); c.lineTo(7.2, 20); c.lineTo(10, 18.8); c.lineTo(7.1, 12.2); c.lineTo(12.6, 12.2); c.closePath();
  c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 3; c.shadowOffsetY = 1;
  c.fillStyle = '#111114'; c.fill(); c.shadowColor = 'transparent'; c.lineWidth = 1.4; c.strokeStyle = '#ffffff'; c.stroke();
  c.restore();
}
/* 효과 여럿이 같이 쓰는 도구: 신문 본문 채우기 · 강조 낱말 제목 · 오늘 날짜 · 작은 아이콘 */
const FILLER = '오늘 수업에서 학생들은 자기 생각을 먼저 적고, 짝과 이유를 나눈 뒤 모둠의 답을 다시 고쳐 썼다. 교사는 정답을 알려 주기보다 질문을 하나 더 건넸다. 영상 하나에 효과를 얹는 일도 이제는 몇 번의 클릭이면 된다. 기록은 남고 수업은 이어진다. 선생님들은 서로의 장면을 나누며 다음 수업을 함께 그렸다. ';
function bodyCols(c, x, y, w, h, cols, size, color) {
  const gap = size * 1.5, cw = (w - gap * (cols - 1)) / cols, lh = size * 1.62;
  font(c, size, 400, SANS); c.fillStyle = color; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  let k = 0;
  for (let col = 0; col < cols; col++) {
    for (let yy = y + size; yy < y + h; yy += lh) {
      let line = '';
      for (let g = 0; g < 400; g++) { const ch = FILLER[k % FILLER.length]; if (c.measureText(line + ch).width > cw) break; line += ch; k++; }
      c.fillText(line.trim(), x + col * (cw + gap), yy);
    }
  }
}
function headline(c, s, key, x, y, size, o) {
  const lines = String(s || '').split('|'), lh = size * (o.lh || 1.28);
  let mw = 0;
  font(c, size, o.weight, o.fam);
  lines.forEach(ln => { mw = Math.max(mw, c.measureText(ln).width); });
  if (mw > o.max) { size *= o.max / mw; }
  font(c, size, o.weight, o.fam); c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  const L = size * (o.lh || 1.28);
  lines.forEach((ln, li) => {
    const yy = y + li * L; let xx = o.align === 'center' ? x - c.measureText(ln).width / 2 : x;
    const parts = key ? ln.split(key) : [ln];
    parts.forEach((part, pi) => {
      c.fillStyle = o.color; c.fillText(part, xx, yy); xx += c.measureText(part).width;
      if (pi < parts.length - 1) {
        const kw = c.measureText(key).width;
        c.fillStyle = o.mark; c.fillRect(xx - size * 0.04, yy - size * 0.36, kw + size * 0.08, size * 0.44);
        c.fillStyle = o.keyColor || o.color; c.fillText(key, xx, yy); xx += kw;
      }
    });
  });
  return y + (lines.length - 1) * L;
}
const today = () => { const d = new Date(); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; };

function glyph(c, k, x, y, s) {
  c.save(); c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.lineWidth = s * 0.14; c.lineCap = 'round'; c.lineJoin = 'round';
  if (k === 0) {        // 마이크
    rr(c, x - s * 0.2, y - s * 0.5, s * 0.4, s * 0.62, s * 0.2); c.fill();
    c.beginPath(); c.arc(x, y - s * 0.02, s * 0.34, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
    c.beginPath(); c.moveTo(x, y + s * 0.32); c.lineTo(x, y + s * 0.48); c.stroke();
  } else if (k === 1) { // 카메라
    rr(c, x - s * 0.5, y - s * 0.3, s * 0.68, s * 0.6, s * 0.12); c.fill();
    c.beginPath(); c.moveTo(x + s * 0.24, y - s * 0.08); c.lineTo(x + s * 0.5, y - s * 0.24); c.lineTo(x + s * 0.5, y + s * 0.24); c.lineTo(x + s * 0.24, y + s * 0.08); c.closePath(); c.fill();
  } else {              // 시작
    c.beginPath(); c.moveTo(x - s * 0.26, y - s * 0.38); c.lineTo(x + s * 0.4, y); c.lineTo(x - s * 0.26, y + s * 0.38); c.closePath(); c.fill();
  }
  c.restore();
}



/* ---------- 효과 목록 ---------- */
// 갈래 (화면 왼쪽 칩)
const CATS = [
  ['type', '사람 뒤 글자'], ['card', '사람 뒤 카드'], ['room', '배경 바꾸기'], ['ui', '유리·UI'],
  ['edit', '편집·카메라'], ['frame', '틀·구도'], ['news', '뉴스·방송'], ['class', '수업·교과'], ['speech', '말 따라']
];
// 장면 배경 (scenes/<이름>-v.webp · -h.webp)
const SCENES = [['classroom', '교실'], ['library', '도서관'], ['science', '과학실'], ['artroom', '미술실'], ['music', '음악실'], ['gym', '체육관'], ['hallway', '복도'], ['studydesk', '공부 책상'], ['bookcafe', '북카페'], ['futurelab', '미래 교실'], ['robotclass', '로봇 교실'], ['museum', '박물관'], ['garden', '정원'], ['forest', '숲'], ['sea', '바다'], ['mountain', '산'], ['seoulnight', '서울 밤'], ['hangang', '한강'], ['bukchon', '북촌'], ['space', '우주'], ['observatory', '천문대'], ['stage', '무대'], ['winter', '겨울'], ['spring', '봄'], ['autumn', '가을'], ['christmas', '크리스마스'], ['graduation', '졸업'], ['firstday', '첫날']];
const FX = [];
// e: {id, ko, cat, desc, fields:[{k, ko, v, list?, num?:[최소,최대,간격], opts?:[[값,이름]…]}], draw(A),
//     depth?(사람 앞뒤), cue?(말 따라), needs?:['hist'](사람 지난 모습), thumbT?(썸네일 시각, 기본 3.2),
//     layer?(사람 앞에 얹기만 하는 효과: 다른 효과 위에 겹쳐 쓸 수 있음. 뉴스룸에서 겹침)}
function add(e) { if (!FX.some(x => x.id === e.id)) FX.push(e); }


/* ==== fx_base.js ==== */
/* 기본 7종: 글래스 위젯 · 궤도 썸네일 · 스포트라이트 · 체크리스트 · 편집 타임라인 · 매치컷 신문 · 토글 스위치 */

add({
  id: 'glass', cat: 'ui', ko: '글래스 위젯', desc: '사람 둘레에 숫자·링·막대가 든 유리 패널이 떠요',
  fields: [
    { k: 'KICKER', ko: '왼쪽 카드 머리', v: '쿼카 수업' },
    { k: 'BIG', ko: '큰 숫자', v: '3' },
    { k: 'BIG_SUB', ko: '큰 숫자 설명', v: '차시 · 프로젝트 하나' },
    { k: 'PROG_T', ko: '진행 막대 이름', v: '발표 준비' },
    { k: 'PROG_V', ko: '진행 %', v: '72' },
    { k: 'RING', ko: '링 숫자', v: '92%' },
    { k: 'RING_SUB', ko: '링 설명', v: '참여 예시' },
    { k: 'BAR_T', ko: '막대 카드 이름', v: '이번 주 활동' },
    { k: 'BAR_N', ko: '막대 카드 숫자', v: '12개' },
    { k: 'PILL', ko: '아래 알약', v: 'Made by 쿼카쌤' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P, f } = A, m = u * 0.05, fl = i => Math.sin(A.T * 1.3 + i * 1.9) * u * 0.004;
    A.drawFrame();
    if (A.t <= 0) return;
    // 왼쪽 위: 큰 숫자 카드
    const ax = m, ay = m * 1.1, aw = u * 0.28, ah = u * 0.31, p = u * 0.024;
    c.save();
    if (enter(c, A, 0, ax + aw / 2, ay + ah / 2)) {
      const y = ay + fl(0);
      glass(A, ax, y, aw, ah, u * 0.035);
      dot(c, ax + p + u * 0.006, y + p + u * 0.012, u * 0.0065, P);
      text(c, F.KICKER, ax + p + u * 0.02, y + p + u * 0.019, { size: u * 0.022, weight: 600, color: '#3a3a40', max: aw - p * 2 - u * 0.02 });
      text(c, roll(F.BIG, ease((A.t - 0.15) / 0.9)), ax + p - u * 0.004, y + ah * 0.7, { size: u * 0.14, weight: 800, color: '#111114', max: aw - p * 2 });
      text(c, F.BIG_SUB, ax + p, y + ah - p, { size: u * 0.02, weight: 500, color: '#6e6e73', max: aw - p * 2 });
    }
    c.restore();
    // 오른쪽 위: 진행 막대 카드
    const bw = u * 0.37, bh = u * 0.15, bx = W - m - bw, by = m * 1.1;
    c.save();
    if (enter(c, A, 0.15, bx + bw / 2, by + bh / 2)) {
      const y = by + fl(1), v = clamp((parseFloat(F.PROG_V) || 0) / 100), k = ease((A.t - 0.35) / 1.4);
      glass(A, bx, y, bw, bh, u * 0.032);
      dot(c, bx + p + u * 0.006, y + p + u * 0.012, u * 0.0065, P);
      text(c, F.PROG_T, bx + p + u * 0.02, y + p + u * 0.02, { size: u * 0.024, weight: 700, color: '#1d1d1f', max: bw - p * 2 - u * 0.02 });
      const ty = y + bh * 0.58, th = u * 0.012, tw = bw - p * 2;
      rr(c, bx + p, ty, tw, th, th / 2); c.fillStyle = 'rgba(0,0,0,.08)'; c.fill();
      rr(c, bx + p, ty, Math.max(th, tw * v * k), th, th / 2); c.fillStyle = P; c.fill();
      text(c, Math.round(v * k * 100) + '%', bx + bw - p, y + bh - p * 0.8, { size: u * 0.02, weight: 600, color: '#6e6e73', align: 'right' });
    }
    c.restore();
    // 오른쪽: 링
    const d = u * 0.2, rx = W - m - d / 2 - u * 0.012, ry = by + bh + u * 0.035 + d / 2;
    c.save();
    if (enter(c, A, 0.3, rx, ry)) {
      const y = ry + fl(2), v = clamp((parseFloat(F.RING) || 0) / 100), k = ease((A.t - 0.5) / 1.3);
      glass(A, rx - d / 2, y - d / 2, d, d, d / 2);
      c.lineWidth = u * 0.013; c.lineCap = 'round';
      c.beginPath(); c.arc(rx, y, d * 0.37, 0, Math.PI * 2); c.strokeStyle = 'rgba(0,0,0,.08)'; c.stroke();
      if (v * k > 0.001) { c.beginPath(); c.arc(rx, y, d * 0.37, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * v * k); c.strokeStyle = P; c.stroke(); }
      text(c, roll(F.RING, k), rx, y + u * 0.012, { size: u * 0.046, weight: 800, color: '#111114', align: 'center', max: d * 0.56 });
      text(c, F.RING_SUB, rx, y + u * 0.042, { size: u * 0.016, weight: 500, color: '#6e6e73', align: 'center', max: d * 0.6 });
    }
    c.restore();
    // 왼쪽: 막대 카드
    const cx = m, cy = ay + ah + u * 0.035, cw = u * 0.28, ch = u * 0.27;
    c.save();
    if (enter(c, A, 0.45, cx + cw / 2, cy + ch / 2)) {
      const y = cy + fl(3);
      glass(A, cx, y, cw, ch, u * 0.035);
      text(c, F.BAR_T, cx + p, y + p + u * 0.016, { size: u * 0.02, weight: 600, color: '#6e6e73', max: cw - p * 2 });
      text(c, roll(F.BAR_N, ease((A.t - 0.6) / 0.9)), cx + p, y + p + u * 0.075, { size: u * 0.056, weight: 800, color: P, max: cw - p * 2 });
      const hs = [1, 0.8, 0.9, 0.62, 0.72, 0.5, 0.42, 0.3], n = hs.length, gap = u * 0.006, bwid = (cw - p * 2 - gap * (n - 1)) / n, base = y + ch - p, mh = ch * 0.36;
      hs.forEach((v, i) => {
        const k = ease((A.t - 0.7 - i * 0.05) / 0.6), hh = Math.max(1, mh * v * k);
        rr(c, cx + p + i * (bwid + gap), base - hh, bwid, hh, Math.min(bwid / 2, u * 0.005));
        c.fillStyle = i === 0 ? P : rgba(P, 0.32 + 0.5 * v); c.fill();
      });
    }
    c.restore();
    // 아래: 알약
    font(c, u * 0.026, 600);
    const pw = c.measureText(F.PILL || '').width + u * 0.08, ph = u * 0.064, pcx = clamp(f.x, m + pw / 2, W - m - pw / 2), pcy = clamp(f.y + f.r * 3.3, m + ph, H - m - ph / 2);
    c.save();
    if (F.PILL && enter(c, A, 0.6, pcx, pcy)) {
      const y = pcy - ph / 2 + fl(4);
      glass(A, pcx - pw / 2, y, pw, ph, ph / 2);
      dot(c, pcx - pw / 2 + u * 0.03, y + ph / 2, u * 0.0075, P);
      text(c, F.PILL, pcx + u * 0.012, y + ph / 2 + u * 0.0005, { size: u * 0.026, weight: 600, color: '#1d1d1f', align: 'center', base: 'middle' });
    }
    c.restore();
  }
});

add({
  id: 'orbit', cat: 'card', ko: '궤도 썸네일', desc: '영상 장면 썸네일이 머리 둘레를 돌아요. 뒤로 돌면 사람 뒤로 숨어요', depth: true,
  fields: [
    { k: 'N', ko: '썸네일 수', v: 8, num: [4, 12, 1] },
    { k: 'SPEED', ko: '도는 빠르기', v: 1, num: [0.3, 2.5, 0.1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f } = A;
    A.drawFrame();
    if (A.t <= 0 || !A.thumbs.length) { A.drawPerson(); return; }
    const N = Math.round(clamp(+A.F.N || 8, 4, 12)), k = spring(A.t * 0.8), wide = W > H;
    const cw = Math.min(f.r * (wide ? 1.3 : 0.92), u * (wide ? 0.26 : 0.2)), chh = wide ? cw * 9 / 16 : cw * 16 / 11.2, spd = 0.5 * (+A.F.SPEED || 1);
    const R = Math.min(f.r * 2.8, W / 2 - cw * 0.55, Math.max(f.x, W - f.x) - cw * 0.2), rx = R * (0.35 + 0.65 * k), ry = Math.min(f.r * 0.66, R * 0.26) * (0.35 + 0.65 * k), cx = clamp(f.x, rx * 0.6, W - rx * 0.6), cy = f.y - f.r * 0.1;
    const items = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2 + A.t * spd, z = Math.sin(a);
      items.push({ i, a, z, x: cx + rx * Math.cos(a), y: cy + ry * z });
    }
    items.sort((p, q) => p.z - q.z);
    const card = it => {
      const d = (it.z + 1) / 2, s = 0.64 + 0.44 * d, al = ease((A.t - 0.07 * it.i) / 0.45) * (A.hasMask ? 0.72 + 0.28 * d : 0.45 + 0.55 * d);
      if (al <= 0) return;
      photoCard(c, A.thumbs[it.i % A.thumbs.length], it.x, it.y, cw * s, chh * s, Math.cos(it.a) * 0.13, u, al);
    };
    items.filter(it => it.z < 0).forEach(card);
    A.drawPerson();
    items.filter(it => it.z >= 0).forEach(card);
  }
});

add({
  id: 'spot', cat: 'type', ko: '스포트라이트', desc: '배경은 어둡게, 사람은 밝게. 큰 글자는 사람 뒤에 깔려요', depth: true,
  fields: [
    { k: 'WORD', ko: '큰 글자', v: 'QUOKA' },
    { k: 'SUB', ko: '위 작은 글', v: '오늘의 수업' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const k = ease(A.t / 0.8);
    c.fillStyle = `rgba(5,7,12,${0.88 * k})`; c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(f.x, f.y + f.r * 0.8, f.r * 0.4, f.x, f.y + f.r * 0.8, u * 0.8);
    g.addColorStop(0, `rgba(255,255,255,${0.12 * k})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const word = String(F.WORD || '');
    if (word) {
      const headTop = f.y - f.r * 1.3, m = u * 0.05;
      let size = fitSize(c, word, W * 0.9, u * 0.27, 900, SERIF);
      const room = (headTop - m) / (0.55 * 0.72);           // 글자 높이(≈0.72em)의 55%는 머리 위로 보이게
      if (size > room) { size = Math.max(u * 0.11, room); font(c, size, 900, SERIF); }
      const by = Math.max(size * 0.78 + m, Math.min(f.y - f.r * 0.8, headTop + size * 0.72 * 0.45));
      const chars = Array.from(word), ws = chars.map(ch => c.measureText(ch).width), tot = ws.reduce((a, b) => a + b, 0);
      let x = W / 2 - tot / 2;
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      chars.forEach((ch, i) => {
        const e = ease((A.t - 0.3 - i * 0.07) / 0.55);
        if (e > 0) {
          c.save(); c.globalAlpha = e;
          if (e < 1) c.filter = `blur(${((1 - e) * u * 0.012).toFixed(1)}px)`;
          c.shadowColor = 'rgba(255,255,255,.28)'; c.shadowBlur = u * 0.03;
          c.fillStyle = '#f4f6fb'; c.fillText(ch, x, by + (1 - e) * size * 0.16);
          c.restore();
        }
        x += ws[i];
      });
      if (F.SUB) {
        const e = ease((A.t - 0.2) / 0.6);
        c.save(); c.globalAlpha = e;
        text(c, F.SUB, W / 2, by - size * 0.86, { size: u * 0.03, weight: 600, color: 'rgba(255,255,255,.72)', align: 'center', max: W * 0.8 });
        c.restore();
      }
    }
    A.drawPerson({ filter: `brightness(${(1 + 0.07 * k).toFixed(3)}) contrast(${(1 + 0.05 * k).toFixed(3)})` });
  }
});

add({
  id: 'todo', cat: 'ui', ko: '체크리스트', desc: '말을 시작할 때마다 할 일이 하나씩 체크돼요', cue: true,
  fields: [
    { k: 'TITLE', ko: '제목', v: '쿼카쌤이 수업을 준비하는 중' },
    { k: 'ITEMS', ko: '할 일', v: ['학습 목표 정하기', '활동지 만들기', '모둠 나누기', '발표 연습하기', '성찰 질문 쓰기'], list: true },
    { k: 'METAS', ko: '오른쪽 작은 글', v: ['2분', '5분', '3분', '4분', '1분'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const items = A.list(F.ITEMS).slice(0, 7), metas = Array.isArray(F.METAS) ? F.METAS : [], n = items.length;
    if (!n) return;
    const p = u * 0.032, rh = u * 0.062, hh = u * 0.08, w = Math.min(u * 0.7, W * 0.9), h = hh + n * rh + p * 0.7;
    const x = W > H ? u * 0.06 : u * 0.05, y = clamp(f.y + f.r * 2.1, u * 0.05, H - h - u * 0.06);
    const ck = A.checks(n), done = ck.filter(tt => A.t >= tt).length, hi = mix(P, '#ffffff', 0.28);
    c.save();
    if (enter(c, A, 0, x + w / 2, y + h / 2)) {
      glass(A, x, y, w, h, u * 0.03, true);
      // 머리줄: 도는 표시 + 제목 + 몇 개 했는지
      const sx = x + p + u * 0.01, sy = y + hh * 0.52;
      if (done < n) {
        c.lineWidth = u * 0.004; c.lineCap = 'round';
        c.beginPath(); c.arc(sx, sy, u * 0.011, 0, Math.PI * 2); c.strokeStyle = 'rgba(255,255,255,.2)'; c.stroke();
        c.beginPath(); c.arc(sx, sy, u * 0.011, A.T * 5, A.T * 5 + 1.7); c.strokeStyle = hi; c.stroke();
      } else dot(c, sx, sy, u * 0.011, hi);
      text(c, F.TITLE, sx + u * 0.026, sy, { size: u * 0.025, weight: 600, color: 'rgba(255,255,255,.92)', base: 'middle', max: w - p * 2 - u * 0.12 });
      text(c, `${done} / ${n}`, x + w - p, sy, { size: u * 0.022, weight: 600, color: 'rgba(255,255,255,.5)', align: 'right', base: 'middle' });
      c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(x + p * 0.6, y + hh, w - p * 1.2, Math.max(1, u * 0.0015));
      items.forEach((s, i) => {
        const ry = y + hh + i * rh + rh * 0.56, e = ease((A.t - ck[i]) / 0.35), ea = ease((A.t - 0.2 - i * 0.08) / 0.4);
        if (ea <= 0) return;
        c.save(); c.globalAlpha *= ea;
        if (i === done) { rr(c, x + p * 0.45, ry - rh * 0.42, w - p * 0.9, rh * 0.84, u * 0.014); c.fillStyle = 'rgba(255,255,255,.07)'; c.fill(); }
        const ccx = x + p + u * 0.01, r = u * 0.0145;
        c.beginPath(); c.arc(ccx, ry, r, 0, Math.PI * 2); c.lineWidth = u * 0.0026; c.strokeStyle = 'rgba(255,255,255,.32)'; c.stroke();
        if (e > 0) {
          const s2 = 0.55 + 0.45 * spring((A.t - ck[i]) * 1.1);
          c.beginPath(); c.arc(ccx, ry, r * s2, 0, Math.PI * 2); c.fillStyle = hi; c.fill();
          const L = r * 2.1; c.setLineDash([L * e, L]);
          c.beginPath(); c.moveTo(ccx - r * 0.45, ry + r * 0.02); c.lineTo(ccx - r * 0.1, ry + r * 0.36); c.lineTo(ccx + r * 0.48, ry - r * 0.34);
          c.lineWidth = u * 0.0035; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#0d1120'; c.stroke(); c.setLineDash([]);
        }
        const col = e > 0 ? 'rgba(255,255,255,.95)' : i === done ? 'rgba(255,255,255,.82)' : 'rgba(255,255,255,.5)';
        text(c, s, ccx + u * 0.03, ry, { size: u * 0.025, weight: e > 0 ? 600 : 500, color: col, base: 'middle', max: w - p * 2 - u * 0.15 });
        if (metas[i]) text(c, metas[i], x + w - p, ry, { size: u * 0.02, weight: 500, color: 'rgba(255,255,255,.42)', align: 'right', base: 'middle' });
        c.restore();
      });
    }
    c.restore();
  }
});

add({
  id: 'timeline', cat: 'edit', ko: '편집 타임라인', desc: '썸네일·클립·자막·소리 줄 위로 재생 막대가 지나가요',
  fields: [
    { k: 'TITLE', ko: '제목', v: '쿼카 · 수업 영상' },
    { k: 'RIGHT', ko: '오른쪽 위', v: '1080P · 30FPS' },
    { k: 'CLIPS', ko: '클립 줄', v: ['도입', '활동 1', '활동 2', '정리'], list: true },
    { k: 'CAPS', ko: '자막 줄', v: ['인사', '오늘의 질문', '모둠 활동', '마무리'], list: true },
    { k: 'FXS', ko: '효과 줄', v: ['확대', '강조'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const wide = W > H, h = u * (wide ? 0.36 : 0.42);
    let x = u * 0.04, w = W - u * 0.08, y;
    const atTop = f.y - f.r * 1.35 > h + u * 0.08, side = Math.max(f.x, W - f.x) - f.r * 1.25 - u * 0.04;
    if (wide && !atTop && side >= W * 0.28) { w = Math.min(side, W * 0.5); x = f.x > W / 2 ? u * 0.04 : W - w - u * 0.04; y = H - h - u * 0.05; }
    else y = atTop ? u * 0.05 : H - h - u * 0.05;
    c.save();
    if (!enter(c, A, 0, x + w / 2, y + h / 2)) { c.restore(); return; }
    glass(A, x, y, w, h, u * 0.03, true, rgba(P, 0.16));
    const p = u * 0.028, lw = u * 0.095, tx = x + p + lw, tw = x + w - p - tx;
    // 머리줄
    for (let i = 0; i < 3; i++) dot(c, x + p + u * 0.008 + i * u * 0.022, y + p + u * 0.008, u * 0.0065, 'rgba(255,255,255,.28)');
    text(c, F.TITLE, x + p + u * 0.085, y + p + u * 0.0085, { size: u * 0.02, weight: 600, color: 'rgba(255,255,255,.85)', base: 'middle', max: w * 0.5 });
    text(c, F.RIGHT, x + w - p, y + p + u * 0.0085, { size: u * 0.018, weight: 600, color: 'rgba(255,255,255,.5)', align: 'right', base: 'middle', max: w * 0.3 });
    const prog = A.dur > 0 ? clamp(A.T / A.dur) : 0;
    const rows = [];
    let ry = y + p + u * 0.04;
    const thH = u * (wide ? 0.07 : 0.075); rows.push({ k: 'thumb', y: ry, h: thH, ko: 'V1' }); ry += thH + u * 0.016;
    const trH = u * 0.034;
    rows.push({ k: 'clip', y: ry, h: trH, ko: '클립' }); ry += trH + u * 0.012;
    rows.push({ k: 'cap', y: ry, h: trH, ko: '자막' }); ry += trH + u * 0.012;
    rows.push({ k: 'fx', y: ry, h: trH, ko: '효과' }); ry += trH + u * 0.012;
    rows.push({ k: 'wave', y: ry, h: u * 0.04, ko: '소리' });
    const lanes = (list, gap) => {
      const tot = list.reduce((a, s) => a + s.length + 3, 0) || 1; let px = tx;
      return list.map(s => { const ww = (tw - gap * (list.length - 1)) * (s.length + 3) / tot; const o = { s, x: px, w: ww }; px += ww + gap; return o; });
    };
    rows.forEach((r, i) => {
      const e = ease((A.t - 0.25 - i * 0.1) / 0.6);
      if (e <= 0) return;
      text(c, r.ko, x + p, r.y + r.h / 2, { size: u * 0.017, weight: 600, color: 'rgba(255,255,255,.45)', base: 'middle' });
      c.save(); c.beginPath(); c.rect(tx, r.y - 2, tw * e, r.h + 4); c.clip();
      if (r.k === 'thumb') {
        const cw0 = r.h * (wide ? 16 / 9 : 9 / 16), n = Math.max(4, Math.floor(tw / cw0)), cw = tw / n;
        for (let j = 0; j < n; j++) {
          c.save(); rr(c, tx + j * cw + 1, r.y, cw - 2, r.h, u * 0.006); c.clip();
          if (A.thumbs.length) cover(c, A.thumbs[Math.floor(j / n * A.thumbs.length)], tx + j * cw, r.y, cw, r.h);
          else { c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(tx + j * cw, r.y, cw, r.h); }
          c.restore();
        }
      } else if (r.k === 'wave') {
        const n = Math.floor(tw / (u * 0.006)), bw2 = tw / n;
        for (let j = 0; j < n; j++) {
          const a = A.wave ? A.wave[Math.floor(j / n * A.wave.length)] : 0.3 + 0.3 * Math.abs(Math.sin(j * 0.7) * Math.sin(j * 0.13));
          const hh = Math.max(1, r.h * clamp(a)), past = j / n <= prog;
          c.fillStyle = past ? 'rgba(255,255,255,.75)' : 'rgba(255,255,255,.25)';
          c.fillRect(tx + j * bw2, r.y + (r.h - hh) / 2, Math.max(1, bw2 * 0.55), hh);
        }
      } else {
        const list = A.list(r.k === 'clip' ? F.CLIPS : r.k === 'cap' ? F.CAPS : F.FXS);
        const L = lanes(list, u * 0.008), off = r.k === 'fx' ? tw * 0.12 : 0;
        L.forEach((o, j) => {
          const xx = r.k === 'fx' ? tx + off + j * (tw * 0.42) : o.x, ww = r.k === 'fx' ? tw * 0.3 : o.w;
          rr(c, xx, r.y, ww, r.h, u * 0.008);
          c.fillStyle = r.k === 'clip' ? (j % 2 ? mix(P, '#ffffff', 0.18) : P) : r.k === 'cap' ? mix(P, '#ffffff', 0.62) : 'rgba(255,255,255,.88)';
          c.fill();
          text(c, o.s, xx + u * 0.012, r.y + r.h / 2, { size: u * 0.016, weight: 600, color: r.k === 'clip' ? '#ffffff' : '#14203d', base: 'middle', max: Math.max(4, ww - u * 0.024) });
        });
      }
      c.restore();
    });
    // 아래 진행 줄
    const py = y + h - p * 0.75, pw = tw - u * 0.08;
    rr(c, tx, py - u * 0.004, pw, u * 0.008, u * 0.004); c.fillStyle = 'rgba(255,255,255,.14)'; c.fill();
    rr(c, tx, py - u * 0.004, Math.max(u * 0.008, pw * prog), u * 0.008, u * 0.004); c.fillStyle = mix(P, '#ffffff', 0.35); c.fill();
    text(c, Math.round(prog * 100) + '%', x + w - p, py, { size: u * 0.018, weight: 600, color: 'rgba(255,255,255,.7)', align: 'right', base: 'middle' });
    // 재생 막대
    const phx = tx + tw * prog, top = rows[0].y - u * 0.012, bot = rows[rows.length - 1].y + rows[rows.length - 1].h + u * 0.006;
    c.save(); c.shadowColor = 'rgba(255,255,255,.55)'; c.shadowBlur = u * 0.012;
    c.fillStyle = '#ffffff'; c.fillRect(phx - u * 0.0016, top, u * 0.0032, bot - top);
    c.beginPath(); c.moveTo(phx - u * 0.01, top - u * 0.008); c.lineTo(phx + u * 0.01, top - u * 0.008); c.lineTo(phx, top + u * 0.006); c.closePath(); c.fill();
    c.restore();
    c.restore();
  }
});

/* 매치컷: 지면 4가지 (밝은 종이만 써서 번쩍이지 않게) */
const PAGES = [
  (c, W, H, u, P, mast, head, key, deck, hw) => {   // 신문
    c.fillStyle = '#f7f7f5'; c.fillRect(0, 0, W, H);
    const mx = W * 0.07, ink = '#18181b';
    text(c, today(), mx, H * 0.045, { size: u * 0.018, weight: 500, color: '#6e6e73' });
    text(c, '제 1호 · 예시', W - mx, H * 0.045, { size: u * 0.018, weight: 500, color: '#6e6e73', align: 'right' });
    c.fillStyle = ink; c.fillRect(mx, H * 0.056, W - mx * 2, Math.max(2, u * 0.004));
    const ms = fitSize(c, mast, W - mx * 2, u * 0.12, 900, SERIF);
    text(c, mast, W / 2, H * 0.058 + ms * 1.02, { size: ms, weight: 900, fam: SERIF, color: ink, align: 'center' });
    const ry = H * 0.058 + ms * 1.25;
    c.fillRect(mx, ry, W - mx * 2, Math.max(1, u * 0.0016)); c.fillRect(mx, ry + u * 0.006, W - mx * 2, Math.max(1, u * 0.0016));
    text(c, '교육 · 사회 · 기술 · 문화', W / 2, ry + u * 0.04, { size: u * 0.02, weight: 500, color: '#55555b', align: 'center' });
    const hy = ry + u * 0.11;
    text(c, '새로운 수업', mx, hy, { size: u * 0.022, weight: 700, color: P });
    const end = headline(c, head, key, mx, hy + u * 0.09, u * 0.075, { weight: 800, fam: SERIF, color: ink, mark: mix(P, '#ffffff', 0.74), max: hw });
    text(c, deck, mx, end + u * 0.06, { size: u * 0.024, weight: 400, fam: SERIF, color: '#55555b', max: hw });
    bodyCols(c, mx, end + u * 0.1, W - mx * 2, H - end - u * 0.14, W > H ? 4 : 3, u * 0.019, '#4a4a50');
  },
  (c, W, H, u, P, mast, head, key, deck, hw) => {   // 경제지
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
    const mx = W * 0.07, ink = '#111114';
    c.fillStyle = P; c.fillRect(0, 0, W, H * 0.012);
    const ms = fitSize(c, mast, W * 0.6, u * 0.1, 800, SERIF);
    text(c, mast, mx, H * 0.03 + ms, { size: ms, weight: 800, fam: SERIF, color: ink });
    text(c, 'VOL. 12 · 예시', W - mx, H * 0.03 + ms * 0.5, { size: u * 0.018, weight: 600, color: '#6e6e73', align: 'right' });
    text(c, today(), W - mx, H * 0.03 + ms * 0.95, { size: u * 0.018, weight: 500, color: '#6e6e73', align: 'right' });
    const ry = H * 0.03 + ms * 1.3;
    c.fillStyle = '#d9d9de'; c.fillRect(mx, ry, W - mx * 2, Math.max(1, u * 0.002));
    ['수업', '평가', '기술', '연구', '오피니언'].forEach((s, i) => text(c, s, mx + i * u * 0.11, ry + u * 0.04, { size: u * 0.02, weight: i === 2 ? 700 : 500, color: i === 2 ? P : '#55555b' }));
    const end = headline(c, head, key, mx, ry + u * 0.15, u * 0.072, { weight: 700, fam: SERIF, color: ink, mark: mix(P, '#ffffff', 0.74), max: hw });
    text(c, deck, mx, end + u * 0.055, { size: u * 0.023, weight: 500, color: '#55555b', max: hw });
    bodyCols(c, mx, end + u * 0.09, W - mx * 2, H - end - u * 0.12, W > H ? 3 : 2, u * 0.019, '#4a4a50');
  },
  (c, W, H, u, P, mast, head, key, deck, hw) => {   // 주간지 (차분한 회색 종이)
    c.fillStyle = '#f3f5f9'; c.fillRect(0, 0, W, H);
    const mx = W * 0.07, ink = '#14203d';
    const ms = fitSize(c, mast, W * 0.5, u * 0.07, 900, SANS);
    text(c, mast, mx, H * 0.03 + ms, { size: ms, weight: 900, color: ink });
    c.fillStyle = P; c.fillRect(mx, H * 0.03 + ms * 1.2, ms * 1.6, Math.max(2, u * 0.005));
    ['교실', '정책', '사람', 'AI', '문화'].forEach((s, i) => {
      const xx = W - mx - (4 - i) * u * 0.085;
      text(c, s, xx, H * 0.03 + ms * 0.7, { size: u * 0.02, weight: i === 3 ? 700 : 500, color: i === 3 ? ink : '#6e7891', align: 'right' });
    });
    const hy = H * 0.03 + ms * 2.6;
    const end = headline(c, head, key, mx, hy, u * 0.08, { weight: 800, color: ink, mark: mix(P, '#ffffff', 0.7), max: hw, lh: 1.22 });
    text(c, deck, mx, end + u * 0.055, { size: u * 0.024, weight: 500, color: '#55607a', max: hw });
    text(c, '쿼카기자 · ' + today(), mx, end + u * 0.1, { size: u * 0.018, weight: 500, color: '#8a93a8' });
    c.fillStyle = '#dfe3ec'; c.fillRect(mx, end + u * 0.13, W - mx * 2, Math.max(1, u * 0.002));
    bodyCols(c, mx, end + u * 0.16, W - mx * 2, H - end - u * 0.2, W > H ? 3 : 2, u * 0.019, '#4f586d');
  },
  (c, W, H, u, P, mast, head, key, deck, hw) => {   // 스포츠지 (크림슨 띠)
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
    const mx = W * 0.07, band = u * 0.13, crim = '#a3162e';
    c.fillStyle = crim; c.fillRect(0, H * 0.03, W, band);
    const ms = fitSize(c, mast, W - mx * 2, u * 0.085, 900, SANS);
    text(c, mast, mx, H * 0.03 + band / 2, { size: ms, weight: 900, color: '#ffffff', base: 'middle' });
    const hy = H * 0.03 + band + u * 0.12;
    const end = headline(c, head, key, mx, hy, u * 0.082, { weight: 900, color: '#111114', mark: mix(P, '#ffffff', 0.72), max: hw, lh: 1.2 });
    text(c, deck, mx, end + u * 0.055, { size: u * 0.022, weight: 700, color: crim, max: hw });
    c.fillStyle = '#111114'; c.fillRect(mx, end + u * 0.085, W - mx * 2, Math.max(2, u * 0.003));
    bodyCols(c, mx, end + u * 0.11, W - mx * 2, H - end - u * 0.14, W > H ? 4 : 3, u * 0.019, '#4a4a50');
  }
];
add({
  id: 'match', cat: 'card', ko: '매치컷 신문', desc: '얼굴은 그 자리 그대로, 뒤 배경만 신문 1면으로 바뀌어요', depth: true,
  fields: [
    { k: 'KEY', ko: '강조할 낱말', v: '쿼카' },
    { k: 'MASTS', ko: '신문 이름', v: ['쿼카일보', '수업경제', '주간교실', '에듀스포츠'], list: true },
    { k: 'HEADS', ko: '제목 (| 는 줄바꿈)', v: ['수업도 이제 말로 한다|자막은 쿼카가 붙인다', '영상 하나, 효과 일곱 개|편집은 쿼카가 맡는다', '선생님의 새 동료,|이름은 쿼카', '쇼츠 편집 판을 바꾼|그 이름, 쿼카'], list: true },
    { k: 'DECK', ko: '부제', v: '영상을 올리고 효과를 고르면 끝 — 예시 기사' },
    { k: 'PER', ko: '한 면 머무는 초', v: 0.7, num: [0.4, 3, 0.1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const ms = A.list(F.MASTS), hs = A.list(F.HEADS), n = Math.max(1, Math.min(ms.length, hs.length));
    const per = clamp(+F.PER || 0.7, 0.4, 3), idx = Math.floor(A.t / per), i = idx % n, local = A.t - idx * per;
    const st = W * 0.04, hw = W > H ? Math.floor(clamp(A.f.x - A.f.r * 1.9 - W * 0.07, W * 0.32, W * 0.86) / st) * st : W * 0.86;   // 얼굴이 조금 움직여도 지면을 다시 그리지 않게 계단으로
    const keyS = [i, W, H, P, ms[i], hs[i], F.KEY, F.DECK, Math.round(hw)].join('|');
    let pg = CACHE.get(keyS);
    if (!pg) {
      if (CACHE.size > 24) CACHE.clear();
      pg = mk(W, H); PAGES[i % PAGES.length](pg.getContext('2d'), W, H, u, P, ms[i] || '', hs[i] || '', F.KEY || '', F.DECK || '', hw);
      CACHE.set(keyS, pg);
    }
    const s = 1 + 0.03 * (1 - ease(local / 0.3));
    c.save(); c.translate(W / 2, H / 2); c.scale(s, s); c.translate(-W / 2, -H / 2); c.drawImage(pg, 0, 0); c.restore();
    if (!A.hasMask) { c.save(); c.globalAlpha = 0.35; A.drawFrame(); c.restore(); }
    A.drawPerson({ shadow: 'rgba(0,0,0,.28)' });
  }
});

add({
  id: 'toggle', cat: 'ui', ko: '토글 스위치', desc: '얼굴 아래 스위치가 말할 때마다 하나씩 켜져요', cue: true,
  fields: [
    { k: 'ITEMS', ko: '스위치 이름', v: ['마이크 켜기', '카메라 준비', '수업 시작'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const items = A.list(F.ITEMS).slice(0, 5), n = items.length;
    if (!n) return;
    const rh = u * 0.085, p = u * 0.03, w = Math.min(u * 0.66, W * 0.88), h = n * rh + p * 0.6;
    const x = clamp(f.x - w / 2, u * 0.04, W - w - u * 0.04), y = clamp(f.y + f.r * 1.85, u * 0.05, H - h - u * 0.05);
    const ck = A.checks(n), icol = ['#1f3460', P, '#6e1a2f', '#2f5d50', '#3b3b40'];
    c.save();
    if (enter(c, A, 0, x + w / 2, y + h / 2)) {
      glass(A, x, y, w, h, u * 0.034);
      items.forEach((s, i) => {
        const cy = y + p * 0.3 + i * rh + rh / 2, isz = u * 0.05, ix = x + p;
        if (i) { c.fillStyle = 'rgba(0,0,0,.07)'; c.fillRect(ix + isz + u * 0.022, cy - rh / 2, w - p * 2 - isz - u * 0.022, Math.max(1, u * 0.0014)); }
        rr(c, ix, cy - isz / 2, isz, isz, u * 0.013); c.fillStyle = icol[i % icol.length]; c.fill();
        glyph(c, i % 3, ix + isz / 2, cy, isz * 0.5);
        text(c, s, ix + isz + u * 0.022, cy, { size: u * 0.029, weight: 600, color: '#1d1d1f', base: 'middle', max: w - p * 2 - isz - u * 0.15 });
        const tw = u * 0.094, th = u * 0.056, tx = x + w - p - tw, ty = cy - th / 2, e = clamp(spring((A.t - ck[i]) * 1.2), 0, 1.08);
        rr(c, tx, ty, tw, th, th / 2); c.fillStyle = mix('#e3e3e8', P, clamp(e)); c.fill();
        const kr = th / 2 - u * 0.005, kx = tx + th / 2 + (tw - th) * e;
        c.save(); c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = u * 0.01; c.shadowOffsetY = u * 0.003;
        dot(c, kx, cy, kr, '#ffffff'); c.restore();
      });
    }
    c.restore();
  }
});

/* ==== fx_card.js ==== */
/* 사람 뒤 카드 1: 3D 회전목마 · 카드 부채 · 썸네일 쌓기 · 번호 타일 · 폰 부채 · 헤드라인 벽 (썸네일·타일·폰·종이 카드가 머리 뒤에 놓여요) */
{
const zcTau = Math.PI * 2;
const zcBackA = A => (A.hasMask ? 1 : 0.4);   // 사람 분리 전에는 사람 뒤 카드를 옅게 (얼굴을 가리지 않게)
// 살짝 넘어갔다 서는 0→1 (spring보다 얌전한 끝맺음)
const zcOut = x => { x = clamp(x); const a = 1.15; return 1 + (a + 1) * Math.pow(x - 1, 3) + a * Math.pow(x - 1, 2); };
// 장면 썸네일 i번 (없으면 차분한 색 카드)
function zcThumb(A, i) {
  const n = A.thumbs.length;
  if (n) return A.thumbs[((i % n) + n) % n];
  const wide = A.W > A.H, j = ((i % 5) + 5) % 5, key = 'zc-th|' + j + '|' + A.P + '|' + (wide ? 'h' : 'v');
  let cv = CACHE.get(key);
  if (!cv) {
    cv = mk(wide ? 256 : 144, wide ? 144 : 256);
    const x = cv.getContext('2d'), col = [A.P, '#1f3460', '#2f5d50', '#6e1a2f', '#3b3b40'][j];
    const g = x.createLinearGradient(0, 0, cv.width, cv.height);
    g.addColorStop(0, mix(col, '#ffffff', 0.42)); g.addColorStop(1, col);
    x.fillStyle = g; x.fillRect(0, 0, cv.width, cv.height);
    CACHE.set(key, cv);
  }
  return cv;
}
// 그림에서 ar(가로/세로) 비율로 가운데를 잘라 낼 자리
function zcSrc(img, ar) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  let sw = iw, sh = iw / ar;
  if (sh > ih) { sh = ih; sw = ih * ar; }
  return [(iw - sw) / 2, (ih - sh) / 2, sw, sh];
}
// 네 점(시계 방향)으로 된 모서리 둥근 사각형 길
function zcQuad(c, p, r) {
  c.beginPath(); c.moveTo((p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2);
  for (let i = 1; i <= 4; i++) { const a = p[i % 4], b = p[(i + 1) % 4]; c.arcTo(a[0], a[1], b[0], b[1], r); }
  c.closePath();
}
// 흰 테두리 인화지 (lift: 0 바닥에 붙음 ~ 1 높이 떠 있음 → 그림자가 크고 옅어짐)
function zcPrint(c, img, x, y, w, h, rot, sc, u, lift, al = 1) {
  const b = u * 0.007;
  c.save(); c.globalAlpha *= al; c.translate(x, y); c.rotate(rot); c.scale(sc, sc);
  c.shadowColor = `rgba(8,12,24,${(0.3 - 0.13 * lift).toFixed(3)})`; c.shadowBlur = u * (0.016 + 0.05 * lift); c.shadowOffsetY = u * (0.006 + 0.045 * lift);
  rr(c, -w / 2 - b, -h / 2 - b, w + b * 2, h + b * 2, u * 0.004); c.fillStyle = '#ffffff'; c.fill();
  c.shadowColor = 'transparent';
  c.save(); rr(c, -w / 2, -h / 2, w, h, u * 0.002); c.clip(); cover(c, img, -w / 2, -h / 2, w, h); c.restore();
  c.restore();
}

add({
  id: 'carousel', cat: 'card', ko: '3D 회전목마', desc: '썸네일 카드가 어깨 높이의 큰 원을 따라 천천히 돌아요. 뒤로 돌면 사람 뒤로 숨어요', depth: true, thumbT: 3.2,
  fields: [
    { k: 'N', ko: '카드 수', v: 9, num: [6, 12, 1] },
    { k: 'SPEED', ko: '도는 빠르기', v: 1, num: [0.3, 2.5, 0.1] },
    { k: 'DIR', ko: '도는 방향', v: 'left', opts: [['left', '왼쪽으로'], ['right', '오른쪽으로']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f } = A;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const N = Math.round(clamp(+A.F.N || 9, 6, 12)), wide = W > H, m = u * 0.035, dir = A.F.DIR === 'right' ? -1 : 1;
    const k = ease(A.t / 1.3), pp = wide ? 0.2 : 0.26, sF = 1 / (1 - pp), ba = zcBackA(A);
    // 앞 카드는 턱 아래로 지나가게 (얼굴을 가리지 않게). 뒤 카드는 목 옆으로 살짝 보여 원이 읽히게
    const chin = f.y + f.r * 1.4;
    const ch = clamp((H - chin - u * 0.014) / sF, u * (wide ? 0.15 : 0.12), u * (wide ? 0.21 : 0.27)), cw = ch * (wide ? 1.45 : 0.78);
    const yF = Math.max(chin + u * 0.012 + ch * sF / 2, Math.min(H * 0.8, H - u * 0.014 - ch * sF / 2));
    const R0 = wide ? Math.min(W * 0.36, f.r * 2.6 + cw) : (W / 2 - m - cw * 0.2) / 1.04;
    const R = R0 * (0.62 + 0.38 * k), ry = R * (wide ? 0.22 : 0.33), yc = yF - ry;
    const cx = clamp(f.x, Math.min(W / 2, R0 * 1.04 + m), Math.max(W / 2, W - R0 * 1.04 - m));
    // 원 위 한 점(각 a)의 화면 자리와 원근 배율
    const proj = (a, hh) => { const s = 1 / (1 - pp * Math.cos(a)); return [cx + R * Math.sin(a) * s, yc + ry * Math.cos(a), hh * s]; };
    const spin = dir * (A.t * 0.24 * clamp(+A.F.SPEED || 1, 0.1, 3) + (1 - k) * 1.4);
    const list = [];
    for (let i = 0; i < N; i++) { const th = i / N * zcTau + spin; list.push({ i, th, z: Math.cos(th) }); }
    list.sort((p, q) => p.z - q.z);
    const ar = cw / ch, base = c.getTransform();
    const quad = (p, q) => [[p[0], p[1] - p[2]], [q[0], q[1] - q[2]], [q[0], q[1] + q[2]], [p[0], p[1] + p[2]]];
    const card = it => {
      const e = ease((A.t - 0.05 * it.i) / 0.55);
      if (e <= 0) return;
      const hw = cw / 2 * e, hh = ch / 2 * e, b = u * 0.0055, d = hw / R, db = (hw + b) / R;
      const L = proj(it.th - d, hh), Rt = proj(it.th + d, hh), Lb = proj(it.th - db, hh + b), Rb = proj(it.th + db, hh + b);
      const front = Rt[0] > L[0], ew = Math.abs(Rt[0] - L[0]), dep = (it.z + 1) / 2;
      if (ew < 1) return;
      c.save();
      if (it.z < 0) c.globalAlpha *= ba;
      else { c.shadowColor = `rgba(8,12,24,${(0.08 + 0.24 * dep).toFixed(3)})`; c.shadowBlur = u * (0.008 + 0.03 * dep); c.shadowOffsetY = u * 0.014 * dep; }   // 그림자는 앞 카드만
      zcQuad(c, quad(Lb, Rb), Math.min(u * 0.016, Math.abs(Rb[0] - Lb[0]) * 0.4)); c.fillStyle = front ? '#ffffff' : '#e4e4e9'; c.fill();
      c.shadowColor = 'transparent';
      zcQuad(c, quad(L, Rt), Math.min(u * 0.011, ew * 0.4)); c.clip();
      // 원기둥에 붙은 카드처럼: 세로 띠로 잘라 띠마다 원근을 따로 줌
      const img = zcThumb(A, it.i), sr = zcSrc(img, ar), S = Math.max(2, Math.min(10, Math.round(ew / (u * 0.025))));
      let p0 = L;
      for (let j = 1; j <= S; j++) {
        const p1 = j === S ? Rt : proj(it.th - d + 2 * d * j / S, hh);
        c.setTransform(base); c.transform(p1[0] - p0[0], (p1[1] - p1[2]) - (p0[1] - p0[2]), 0, p0[2] + p1[2], p0[0], p0[1] - p0[2]);
        c.drawImage(img, sr[0] + sr[2] * (j - 1) / S, sr[1], sr[2] / S, sr[3], 0, 0, 1.08, 1);
        p0 = p1;
      }
      c.setTransform(base);
      const sh = 0.5 * Math.pow(1 - dep, 1.4) + (front ? 0.1 * (1 - Math.abs(it.z)) : 0);
      if (!front || sh > 0.01) zcQuad(c, quad(L, Rt), Math.min(u * 0.011, ew * 0.4));
      if (!front) { c.fillStyle = 'rgba(244,245,247,.66)'; c.fill(); }   // 뒷면: 서리 낀 유리처럼
      if (sh > 0.01) { c.fillStyle = `rgba(10,14,28,${sh.toFixed(3)})`; c.fill(); }
      c.restore();
    };
    list.filter(it => it.z < 0).forEach(card);
    A.drawPerson();
    list.filter(it => it.z >= 0).forEach(card);
  }
});

add({
  id: 'fan', cat: 'card', ko: '카드 부채', desc: '썸네일 카드가 한 장씩 날아와 머리 뒤에 부채꼴로 펼쳐져요', depth: true, thumbT: 3.2,
  fields: [
    { k: 'N', ko: '카드 수', v: 7, num: [3, 11, 1] },
    { k: 'SPREAD', ko: '펼침 정도', v: 1, num: [0.5, 1.3, 0.05] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f } = A;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const N = Math.round(clamp(+A.F.N || 7, 3, 11)), m = u * 0.03;
    const px = f.x, py = f.y + f.r * 0.25;
    let ch = clamp(f.r * (W > H ? 1.9 : 2.25), u * 0.17, u * 0.34), cw = ch * 0.68, L = f.r * 0.8 + ch / 2;
    const S = 2.5 * clamp(+A.F.SPREAD || 1, 0.4, 1.35);
    const angs = [];
    for (let i = 0; i < N; i++) angs.push(-Math.PI / 2 + (i / (N - 1) - 0.5) * S);
    // 부채 끝이 화면 안에 들게 한꺼번에 줄이기
    let g = 1;
    const reach = L + ch / 2, pad = cw * 0.45;
    angs.forEach(a => {
      const dx = Math.cos(a) * reach, dy = Math.sin(a) * reach;
      if (dx < -1) g = Math.min(g, (px - m - pad) / -dx);
      if (dx > 1) g = Math.min(g, (W - m - pad - px) / dx);
      if (dy < -1) g = Math.min(g, (py - m - pad) / -dy);
    });
    g = clamp(g, 0.5, 1); ch *= g; cw *= g; L *= g;
    const br = 1 + 0.022 * Math.sin(A.t * 0.55);   // 다 펼친 뒤 아주 느린 숨쉬기
    c.save(); c.globalAlpha *= zcBackA(A);
    for (let i = 0; i < N; i++) {
      const lt = A.t - (0.08 + i * 0.13);
      if (lt <= 0) continue;
      const a = -Math.PI / 2 + (angs[i] + Math.PI / 2) * br, Lb = L * (1 + 0.012 * Math.sin(A.t * 0.45 + i * 0.8));
      const ex = px + Math.cos(a) * Lb, ey = py + Math.sin(a) * Lb;
      const sx = px + (i / (N - 1) - 0.5) * u * 0.25, sy = H + ch * 0.6, fk = ease(lt / 0.6);
      const rk = clamp(spring(lt * 0.75), 0, 1.1), rot = lerp((A.rnd(i + 3) - 0.5) * 0.5, a + Math.PI / 2, rk);
      photoCard(c, zcThumb(A, i), lerp(sx, ex, fk), lerp(sy, ey, fk), cw, ch, rot, u, ease(lt / 0.15));
    }
    c.restore();
    A.drawPerson();
  }
});

add({
  id: 'pile', cat: 'card', ko: '썸네일 쌓기', desc: '썸네일이 위에서 떨어져 머리 뒤에 쌓여요. 말을 시작할 때마다 한 장씩 늘어요', depth: true, cue: true, thumbT: 6,
  fields: [
    { k: 'START', ko: '처음 장 수', v: 3, num: [1, 6, 1] },
    { k: 'MAX', ko: '최대 장 수', v: 12, num: [4, 20, 1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f } = A;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const n0 = Math.round(clamp(+A.F.START || 3, 1, 6)), M = Math.round(clamp(+A.F.MAX || 12, n0, 20)), wide = W > H, m = u * 0.03;
    const ts = [];
    for (let i = 0; i < n0; i++) ts.push(0.1 + i * 0.24);
    A.checks(M - n0).forEach(x => ts.push(Math.max(x, ts[ts.length - 1] + 0.35)));
    // 얼굴 크기는 계단으로 (조금 흔들려도 쌓인 더미를 다시 그리지 않게)
    const q = u * 0.01, fr = Math.max(q, Math.round(f.r / q) * q), fx = f.x, fy = f.y;
    const bs = clamp(fr * 1.4, u * 0.15, u * 0.27);
    // i번 장이 놓일 자리 (얼굴에서 떨어진 거리). 더미는 목 높이에서 시작해 장이 늘수록 머리 위로 쌓여 오름
    const lay = i => {
      const portrait = A.rnd(i * 7 + 1) < 0.4, s = 0.88 + 0.24 * A.rnd(i * 7 + 4);
      const w = (portrait ? bs * 0.76 : bs) * s, h = (portrait ? bs : bs * 0.74) * s;
      const lv = M > 1 ? i / (M - 1) : 0, yy = lerp(fr * 0.2, -fr * (wide ? 1.85 : 2.2), lv) + (A.rnd(i * 7 + 5) - 0.5) * fr * 0.35;
      const hw = fr * (wide ? 2.6 : 2.05) * (1 - 0.5 * lv), lo = yy < -fr * 1.55 ? 0 : 0.5;   // 머리 옆 높이에선 머리에 다 가리지 않게
      const xx = (i % 2 ? 1 : -1) * hw * (lo + (1 - lo) * A.rnd(i * 7 + 2));
      return {
        x: clamp(xx, m + w / 2 - fx, W - m - w / 2 - fx),
        y: clamp(yy, m + h / 2 - fy, H * 0.85 - h / 2 - fy),
        w, h, rot: (A.rnd(i * 7 + 3) - 0.5) * 0.62
      };
    };
    // 다 내려앉은 장들은 한 판에 담아 두고 얼굴을 따라 옮기기만
    const done = ts.filter(x => A.t >= x + 1).length;
    const key = [done, W, H, fr, A.P, A.thumbs.length, n0, M].join('|');
    let Lr = CACHE.get('zc-pile');
    if (!Lr || Lr.key !== key) {
      const cv = Lr && Lr.cv.width === W && Lr.cv.height === H ? Lr.cv : mk(W, H), x = cv.getContext('2d');
      x.clearRect(0, 0, W, H);
      for (let i = 0; i < done; i++) { const p = lay(i); zcPrint(x, zcThumb(A, i), fx + p.x, fy + p.y, p.w, p.h, p.rot, 1, u, 0); }
      Lr = { key, cv, fx, fy }; CACHE.set('zc-pile', Lr);
    }
    c.save(); c.globalAlpha *= zcBackA(A);
    if (done) c.drawImage(Lr.cv, fx - Lr.fx, fy - Lr.fy);
    for (let i = done; i < ts.length; i++) {
      const lt = A.t - ts[i];
      if (lt <= 0) break;
      const p = lay(i), k = clamp(lt / 0.42), fall = 1 - k * k;   // 처음엔 느리게, 내려앉을수록 빨리
      const sc = lt < 0.42 ? 1 + 0.3 * fall : 1 - 0.03 * (1 - spring((lt - 0.42) * 1.3));
      zcPrint(c, zcThumb(A, i), fx + p.x + fall * (A.rnd(i * 7 + 5) - 0.5) * u * 0.1, fy + p.y - fall * u * 0.2,
        p.w, p.h, p.rot + fall * (A.rnd(i * 7 + 6) - 0.5) * 0.9, sc, u, fall, ease(lt / 0.14));
    }
    c.restore();
    A.drawPerson();
  }
});

add({
  id: 'lineup', cat: 'card', ko: '번호 타일', desc: '번호 타일이 머리 위로 부채처럼 하나씩 펼쳐지고, 말할 때마다 다음 단계가 켜져요', depth: true, cue: true, thumbT: 3.2,
  fields: [
    { k: 'ITEMS', ko: '단계 이름', v: ['질문 만들기', '자료 찾기', '모둠 토의', '생각 정리', '함께 발표'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const items = A.list(F.ITEMS).slice(0, 7), n = items.length;
    if (!n) { A.drawPerson(); return; }
    const wide = W > H, m = u * 0.035, fc = f.r * 1.35;   // fc: 얼굴 원
    const th = clamp(f.y - fc - m - u * 0.012, u * 0.09, u * (wide ? 0.15 : 0.18)), tw = th * 0.86;
    const ry = Math.max(fc + th * 0.6, Math.min(f.r * (wide ? 2.3 : 2.6), f.y - m - th / 2));
    const rx = Math.max(ry, f.r * (wide ? 2.9 : 2.6));
    const S = (wide ? 2.75 : 2.2) * Math.min(1, (n + 1) / 6);
    const ck = A.checks(Math.max(0, n - 1));
    // 자리: 부채꼴 위. 얼굴 원에 닿으면 바깥으로 밀어냄. 끝내 닿으면(화면이 좁아서) 사람 뒤에만 둠
    const T = items.map((s, i) => {
      const a = n === 1 ? -Math.PI / 2 : -Math.PI / 2 + (i / (n - 1) - 0.5) * S;
      const on = clamp((i === 0 ? 1 : ease((A.t - ck[i - 1]) / 0.35)) - (i < n - 1 ? ease((A.t - ck[i]) / 0.35) : 0));
      let x = 0, y = 0, clear = false;
      for (let g = 0; g < 14 && !clear; g++) {
        const e = u * (0.014 * on + 0.02 * g);
        x = clamp(f.x + Math.cos(a) * (rx + e), m + tw / 2, W - m - tw / 2); y = Math.max(m + th / 2, f.y + Math.sin(a) * (ry + e));
        const dx = Math.max(Math.abs(x - f.x) - tw * 0.55, 0), dy = Math.max(Math.abs(y - f.y) - th * 0.55, 0);
        clear = dx * dx + dy * dy >= fc * fc;
      }
      return { s, i, a, x, y, on, clear, past: i < n - 1 ? ease((A.t - ck[i]) / 0.35) : 0, lt: A.t - (0.12 + i * 0.17) };
    });
    const tile = (o, al) => {
      const k = zcOut(o.lt / 0.55), x = lerp(f.x, o.x, k), y = lerp(f.y - f.r * 0.5, o.y, k), on = o.on;
      c.save(); c.globalAlpha *= al * ease(o.lt / 0.2);
      c.translate(x, y); c.rotate((o.a + Math.PI / 2) * 0.3 * k); const sc = 0.55 + 0.45 * ease(o.lt / 0.4); c.scale(sc, sc);
      c.shadowColor = `rgba(8,12,24,${(0.22 + 0.1 * on).toFixed(3)})`; c.shadowBlur = u * (0.026 + 0.014 * on); c.shadowOffsetY = u * (0.008 + 0.006 * on);
      rr(c, -tw / 2, -th / 2, tw, th, th * 0.14); c.fillStyle = mix('#ffffff', P, on); c.fill();
      c.shadowColor = 'transparent';
      const pd = tw * 0.13;
      // 지금 단계: 판 전체가 포인트 색 · 지난 단계: 번호만 포인트 색
      text(c, String(o.i + 1).padStart(2, '0'), -tw / 2 + pd, -th / 2 + pd + th * 0.34, { size: th * 0.46, weight: 400, fam: LATIN_SERIF, color: mix(mix('#8e8e93', P, o.past), '#ffffff', on) });
      c.fillStyle = on > 0.5 ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.09)'; c.fillRect(-tw / 2 + pd, th * 0.1, tw - pd * 2, Math.max(1, u * 0.0014));
      text(c, o.s, -tw / 2 + pd, th / 2 - pd * 0.95, { size: th * 0.14, weight: 600, color: mix('#1d1d1f', '#ffffff', on), max: tw - pd * 2 });
      c.restore();
    };
    // 머리 뒤에서 솟아 나와(사람 뒤) 자리에 서면 사람 앞으로 또렷해짐
    const fw = o => (o.clear ? ease((o.lt - 0.22) / 0.35) : 0);
    T.forEach(o => { if (o.lt > 0 && fw(o) < 1) tile(o, zcBackA(A)); });
    A.drawPerson();
    T.forEach(o => { const w = fw(o); if (o.lt > 0 && w > 0) tile(o, w); });
  }
});

// 폰 한 대: 짙은 몸체 · 옅은 테두리 · 화면 위 섬. 짝수는 한 장 가득(쇼츠), 홀수는 위로 천천히 넘어가는 목록
// (돌아간 큰 그림·흐린 그림자는 무거워서 몸체와 그림자는 겹친 판으로 가볍게 그림)
function zcPhone(c, A, x, y, w, h, rot, i, spd) {
  const u = A.u, R = w * 0.17, b = w * 0.038, feed = i % 2 === 1;
  c.save(); c.translate(x, y);
  for (let k = 4; k >= 1; k--) {   // 부드러운 그림자: 조금씩 큰 판을 옅게 겹침 (아래쪽으로 살짝)
    const e = u * 0.007 * k;
    c.save(); c.translate(0, u * 0.004 * k); c.rotate(rot);
    rr(c, -w / 2 - e, -h / 2 - e, w + e * 2, h + e * 2, R + e); c.fillStyle = 'rgba(6,8,16,.075)'; c.fill();
    c.restore();
  }
  c.rotate(rot);
  rr(c, -w / 2, -h / 2, w, h, R); c.fillStyle = '#1d1d1f'; c.fill();
  rr(c, -w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1, R); c.lineWidth = Math.max(1, u * 0.002); c.strokeStyle = 'rgba(255,255,255,.22)'; c.stroke();
  if (feed) { rr(c, -w / 2 + b, -h / 2 + b, w - b * 2, h - b * 2, R - b * 0.8); c.fillStyle = '#f4f5f7'; c.fill(); }
  const sx = -w / 2 + b, sy = -h / 2 + b, sw = w - b * 2, sh = h - b * 2;
  c.save(); rr(c, sx, sy, sw, sh, R - b * 0.8); c.clip();
  if (!feed) {
    const z = 1.06 + 0.05 * Math.sin(A.t * 0.25 + i);   // 아주 느리게 다가가는 한 장
    cover(c, zcThumb(A, i * 3), sx - sw * (z - 1) / 2, sy - sh * (z - 1) / 2, sw * z, sh * z);
    const g = c.createLinearGradient(0, sy + sh * 0.55, 0, sy + sh);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.5)'); c.fillStyle = g; c.fillRect(sx, sy + sh * 0.55, sw, sh * 0.45);
    const lx = sx + sw * 0.08, lw = sw * 0.84, lh = Math.max(2, sw * 0.035);
    rr(c, lx, sy + sh * 0.84, lw * 0.62, lh, lh / 2); c.fillStyle = 'rgba(255,255,255,.88)'; c.fill();
    rr(c, lx, sy + sh * 0.84 + lh * 2, lw * 0.4, lh, lh / 2); c.fillStyle = 'rgba(255,255,255,.5)'; c.fill();
    const pr = (A.t * 0.05 * Math.max(0.2, spd) + i * 0.27) % 1, py = sy + sh * 0.955, bh = Math.max(1.5, sw * 0.014);
    c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(lx, py, lw, bh);
    c.fillStyle = '#ffffff'; c.fillRect(lx, py, lw * pr, bh);
  } else {
    const pad = sw * 0.07, iw = sw - pad * 2, ih = iw * 0.64, step = ih + sw * 0.26, top = sy + sw * 0.2;
    const o = A.t * u * 0.022 * spd + i * step * 0.37, j0 = Math.floor(o / step);
    for (let j = j0; j * step - o < sh; j++) {
      const yy = top + j * step - o;
      c.save(); rr(c, sx + pad, yy, iw, ih, sw * 0.05); c.clip(); cover(c, zcThumb(A, i * 5 + j), sx + pad, yy, iw, ih); c.restore();
      const lh = Math.max(2, sw * 0.032);
      rr(c, sx + pad, yy + ih + sw * 0.05, iw * 0.72, lh, lh / 2); c.fillStyle = '#d6d6dc'; c.fill();
      rr(c, sx + pad, yy + ih + sw * 0.05 + lh * 1.9, iw * 0.45, lh, lh / 2); c.fillStyle = '#e4e4e9'; c.fill();
    }
    const g = c.createLinearGradient(0, sy, 0, sy + sw * 0.24);
    g.addColorStop(0, '#f4f5f7'); g.addColorStop(0.7, 'rgba(244,245,247,.9)'); g.addColorStop(1, 'rgba(244,245,247,0)');
    c.fillStyle = g; c.fillRect(sx, sy, sw, sw * 0.24);
  }
  c.restore();
  rr(c, -w * 0.14, sy + w * 0.035, w * 0.28, w * 0.08, w * 0.04); c.fillStyle = '#0b0b0c'; c.fill();
  c.restore();
}
add({
  id: 'phonefan', cat: 'card', ko: '폰 부채', desc: '휴대폰 몇 대가 머리 뒤에서 손에 쥔 카드처럼 펼쳐지고, 화면 속 장면이 천천히 넘어가요', depth: true, thumbT: 3.2,
  fields: [
    { k: 'N', ko: '폰 수', v: 4, num: [3, 5, 1] },
    { k: 'SCROLL', ko: '화면 넘김 빠르기', v: 1, num: [0, 2, 0.1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f } = A;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const n = Math.round(clamp(+A.F.N || 4, 3, 5)), wide = W > H, m = u * 0.03, spd = clamp(+A.F.SCROLL, 0, 3);
    const pvx = f.x, pvy = f.y + f.r * 1.6;   // 손에 쥔 자리 (목 아래)
    let ph = Math.min(clamp(f.r * 3.9, u * 0.32, u * 0.62), (pvy - m) / 1.05), pw = ph * 0.47;
    const sp = wide ? 0.4 : 0.3, tgt = i => (i - (n - 1) / 2) * sp;
    // 바깥 폰 모서리가 화면 안에 들게
    let g = 1;
    for (let i = 0; i < n; i++) {
      const a = tgt(i), ca = Math.cos(a), sa = Math.sin(a), R = ph * 0.55;
      [[-1, -1], [1, -1]].forEach(([qx, qy]) => {
        const ox = sa * R + ca * qx * pw / 2 - sa * qy * ph / 2, oy = -ca * R + sa * qx * pw / 2 + ca * qy * ph / 2;
        if (pvx + ox > W - m && ox > 0) g = Math.min(g, (W - m - pvx) / ox);
        if (pvx + ox < m && ox < 0) g = Math.min(g, (pvx - m) / -ox);
        if (pvy + oy < m && oy < 0) g = Math.min(g, (pvy - m) / -oy);
      });
    }
    g = clamp(g, 0.55, 1); ph *= g; pw *= g;
    const rise = ease(A.t / 0.65), open = zcOut((A.t - 0.35) / 0.8), br = 1 + 0.03 * Math.sin(A.t * 0.5);
    c.save(); c.globalAlpha *= zcBackA(A) * ease(A.t / 0.3);
    for (let i = 0; i < n; i++) {
      const a = tgt(i) * open * br, R = ph * 0.55;
      zcPhone(c, A, pvx + Math.sin(a) * R, pvy - Math.cos(a) * R + (1 - rise) * ph * 0.9, pw, ph, a, i, spd);
    }
    c.restore();
    A.drawPerson();
  }
});

// 헤드라인 종이 카드 (글줄 나누기 · 한 번 그려 담아 두기)
function zcWrap(c, s, maxW) {
  const out = [];
  String(s || '').split('|').forEach(par => {
    let line = '';
    par.trim().split(/\s+/).filter(Boolean).forEach(w => {
      const t = line ? line + ' ' + w : w;
      if (!line || c.measureText(t).width <= maxW) line = t; else { out.push(line); line = w; }
    });
    if (line) out.push(line);
  });
  return out;
}
function zcPaper(A, s, i, w) {
  const src = String(A.F.SRC || ''), key = ['zc-pp', s, i, Math.round(w), A.P, src].join('|');
  let cv = CACHE.get(key);
  if (cv) return cv;
  let mc = CACHE.get('zc-measure');
  if (!mc) { mc = mk(8, 8); CACHE.set('zc-measure', mc); }
  const x0 = mc.getContext('2d'), pad = w * 0.075, iw = w - pad * 2;
  // 적어 준 줄바꿈(|)대로 들어가게 먼저 조금 줄여 보고, 그래도 넘치면 낱말 단위로 나눔 (세 줄까지)
  const want = String(s || '').split('|').length;
  let fs = w * 0.104, lines = [];
  for (let k = 0; k < 9; k++) {
    font(x0, fs, 900, SERIF); lines = zcWrap(x0, s, iw);
    const fit = lines.every(l => x0.measureText(l).width <= iw);
    if (fit && (lines.length <= want || (k >= 3 && lines.length <= 3))) break;
    fs *= 0.93;
  }
  const kh = w * 0.1, lh = fs * 1.3, h = Math.round(pad * 0.8 + kh + lines.length * lh + pad * 0.5);
  cv = mk(w, h); const x = cv.getContext('2d'), ky = pad * 0.8 + kh * 0.22;
  rr(x, 0, 0, w, h, w * 0.012); x.fillStyle = '#ffffff'; x.fill();
  x.fillStyle = A.P; x.fillRect(pad, ky - Math.max(1, w * 0.004), w * 0.05, Math.max(2, w * 0.008));
  if (src) text(x, src, pad + w * 0.075, ky, { size: w * 0.036, weight: 600, color: '#8e8e93', base: 'middle', max: iw * 0.62 });
  text(x, 'NO.' + String(i + 1).padStart(2, '0'), w - pad, ky, { size: w * 0.032, weight: 500, fam: MONO, color: '#8e8e93', align: 'right', base: 'middle' });
  x.fillStyle = '#e4e4e9'; x.fillRect(pad, pad * 0.8 + kh * 0.58, iw, Math.max(1, w * 0.003));
  font(x, fs, 900, SERIF); x.fillStyle = '#111114'; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  lines.forEach((l, j) => x.fillText(l, pad, pad * 0.8 + kh + fs * 0.92 + j * lh));
  // 벽에 붙은 뒤 모습: 그림자까지 구워 둔 판 (매 프레임 그림자 계산을 줄임)
  const sp = Math.ceil(A.u * 0.04), sv = mk(w + sp * 2, h + sp * 2), sx = sv.getContext('2d');
  sx.shadowColor = 'rgba(8,12,24,.26)'; sx.shadowBlur = A.u * 0.014; sx.shadowOffsetY = A.u * 0.006;
  sx.drawImage(cv, sp, sp);
  cv.rest = sv; cv.sp = sp;
  CACHE.set(key, cv);
  return cv;
}
add({
  id: 'hwall', cat: 'card', ko: '헤드라인 벽', desc: '기사 제목 카드가 머리 뒤 벽에 하나씩 붙고, 마지막에 합계 숫자 카드가 앞으로 떠요', depth: true, thumbT: 3.2,
  fields: [
    { k: 'SRC', ko: '카드 머리', v: '쿼카 교육신문' },
    { k: 'HEADS', ko: '기사 제목 (| 는 줄바꿈)', v: ['교실에 질문이|다시 돌아왔다', 'AI와 함께 쓰는|독서 일기', '모둠 발표,|3분이면 충분하다', '6학년이 다시 그린|우리 동네 지도', '쿼카쌤의|성찰 질문 다섯 가지', '공개수업,|학생이 진행했다'], list: true },
    { k: 'TOTAL_K', ko: '합계 카드 머리', v: '이번 주 모은 기사' },
    { k: 'TOTAL', ko: '합계', v: '6개 기사 · 예시' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const heads = A.list(F.HEADS).slice(0, 8), n = heads.length, wide = W >= H * 0.8, m = u * 0.03;   // 1:1도 가로 배치 (머리 위 여백이 좁아서)
    const cw = u * (wide ? 0.3 : 0.39), DEG = wide ? [-150, -30, -110, -70, -178, -2, -130, -50] : [-146, -34, -116, -64, -172, -8, -92, -128];
    const ry = Math.min(f.r * (wide ? 2.3 : 3.7), f.y - m - u * 0.08), rx = f.r * (wide ? 2.6 : 2.0) + cw * 0.3;
    c.save(); c.globalAlpha *= zcBackA(A);
    heads.forEach((s, i) => {
      const lt = A.t - (0.12 + i * 0.3);
      if (lt <= 0) return;
      const pp = zcPaper(A, s, i, cw), a = DEG[i] * Math.PI / 180;
      const x = clamp(f.x + Math.cos(a) * rx + (A.rnd(i * 5 + 1) - 0.5) * u * 0.03, m + cw / 2, W - m - cw / 2);
      const y = clamp(f.y + Math.sin(a) * ry + (A.rnd(i * 5 + 2) - 0.5) * u * 0.03, m + pp.height / 2, H - m - pp.height / 2);
      const k = easeIO(lt / 0.42), lift = 1 - k, r0 = (A.rnd(i * 5 + 3) - 0.5) * 0.13 + (i % 2 ? 0.02 : -0.02);
      const sc = 1 + 0.14 * lift;
      c.save(); c.globalAlpha *= ease(lt / 0.16); c.translate(x, y); c.rotate(r0 + lift * 0.12 * (i % 2 ? -1 : 1)); c.scale(sc, sc);
      if (lift > 0.001) {
        c.shadowColor = `rgba(8,12,24,${(0.26 - 0.1 * lift).toFixed(3)})`; c.shadowBlur = u * (0.014 + 0.05 * lift); c.shadowOffsetY = u * (0.006 + 0.04 * lift);
        c.drawImage(pp, -pp.width / 2, -pp.height / 2);
      } else c.drawImage(pp.rest, -pp.width / 2 - pp.sp, -pp.height / 2 - pp.sp);
      c.restore();
    });
    c.restore();
    A.drawPerson();
    // 앞: 합계 카드 (얼굴 원 아래, 어깨 쪽)
    const tot = String(F.TOTAL || ''), lt = A.t - (0.12 + n * 0.3 + 0.25);
    if (!tot || lt <= 0) return;
    const bw = u * (wide ? 0.25 : 0.3), bh = bw * 0.5;
    const x = clamp(f.x + f.r * 1.25, m + bw / 2, W - m - bw / 2), y = clamp(f.y + f.r * 1.38 + bh / 2 + u * 0.012, m + bh / 2, H - m - bh / 2);
    const s = 0.6 + 0.4 * clamp(spring(lt * 0.85), 0, 1.15);
    c.save(); c.globalAlpha *= ease(lt / 0.18); c.translate(x, y); c.scale(s, s);
    c.shadowColor = 'rgba(8,12,24,.32)'; c.shadowBlur = u * 0.04; c.shadowOffsetY = u * 0.014;
    rr(c, -bw / 2, -bh / 2, bw, bh, u * 0.02); c.fillStyle = '#ffffff'; c.fill();
    c.shadowColor = 'transparent';
    const pd = bw * 0.08, mt = /^(\D*)(\d+)(.*)$/.exec(tot);
    const big = mt ? mt[1] + mt[2] : tot, rest = mt ? mt[3].trim() : '';
    dot(c, -bw / 2 + pd + u * 0.005, -bh / 2 + pd + bh * 0.06, u * 0.005, P);
    text(c, F.TOTAL_K, -bw / 2 + pd + u * 0.017, -bh / 2 + pd + bh * 0.06, { size: bh * 0.14, weight: 600, color: '#6e6e73', base: 'middle', max: bw - pd * 2 - u * 0.017 });
    font(c, bh * 0.58, 800); const bwid = Math.min(c.measureText(big).width, bw - pd * 2);
    text(c, mt ? roll(big, ease((lt - 0.1) / 0.8)) : big, -bw / 2 + pd - bh * 0.02, bh / 2 - pd * 0.8, { size: bh * 0.58, weight: 800, color: P, max: bw - pd * 2 });
    if (rest) text(c, rest, -bw / 2 + pd + bwid + bw * 0.035, bh / 2 - pd * 0.8, { size: bh * 0.17, weight: 600, color: '#1d1d1f', max: Math.max(4, bw - pd * 2 - bwid - bw * 0.035) });
    c.restore();
  }
});
}

/* ==== fx_card2.js ==== */
/* 사람 뒤 카드 2: 키보드 비 · 프로필 벽 · 그리드 속으로 · 비롤 위·나 아래 · 반 나누기 헤드라인 */
{
/* ---------- 묶음 도구 (c2…) ---------- */
// 화면을 옮기는 효과용: 얼굴 자리를 천천히 따라감 (되감거나 건너뛰면 바로 맞춤)
const c2Sm = new Map();
function c2Face(A, key, tau = 0.7) {
  const k = key + A.W + 'x' + A.H, f = A.f, s = c2Sm.get(k);
  if (!s || A.T < s.T - 1e-6 || A.T - s.T > 0.5) { const n = { x: f.x, y: f.y, r: f.r, T: A.T }; c2Sm.set(k, n); return n; }
  const a = 1 - Math.exp(-(A.T - s.T) / tau);
  s.x += (f.x - s.x) * a; s.y += (f.y - s.y) * a; s.r += (f.r - s.r) * a; s.T = A.T;
  return s;
}
// 카드를 둘 쪽 (1 오른쪽 · -1 왼쪽). 얼굴이 가운데를 조금 넘나들어도 뒤집히지 않게
const c2Sd = new Map();
function c2Side(A, key) {
  const k = key + A.W + 'x' + A.H, s = c2Sd.get(k), fx = A.f.x / A.W;
  if (!s || A.T < s.T - 1e-6 || A.T - s.T > 0.5) { const n = { side: fx < 0.56 ? 1 : -1, T: A.T }; c2Sd.set(k, n); return n.side; }
  if (s.side > 0 && fx > 0.62) s.side = -1; else if (s.side < 0 && fx < 0.38) s.side = 1;
  s.T = A.T; return s.side;
}
// 사각형이 얼굴 원과 겹치는지 · 겹치지 않을 때까지 한쪽으로 밀기
const c2Hit = (x, y, w, h, f, R) => { const nx = clamp(f.x, x, x + w), ny = clamp(f.y, y, y + h); return (nx - f.x) * (nx - f.x) + (ny - f.y) * (ny - f.y) < R * R; };
function c2Push(r, f, R, dx, dy, step) { for (let i = 0; i < 90 && c2Hit(r.x, r.y, r.w, r.h, f, R); i++) { r.x += dx * step; r.y += dy * step; } return r; }
// 반 나누기: 세로·정사각은 위/아래, 가로는 왼/오른. 사람 칸으로 원본을 옮길 값(ox, oy)과 줄임(sc)
function c2Half(A, fc, lift) {
  const { W, H } = A, wide = W > H * 1.15;
  if (wide) {
    const sc = clamp(W * 0.5 * 0.92 / (fc.r * 3.2), 0.6, 1);
    return { wide, sc, ox: clamp(W * 0.75 - fc.x, 0, W / 2), oy: 0 };
  }
  const sc = clamp(H * 0.5 * 0.95 / (fc.r * 3.5), 0.6, 1), ty = lift ? H / 2 + fc.r * sc * lift : H * 0.75;
  return { wide, sc, ox: 0, oy: clamp(ty - fc.y, 0, H / 2) };
}
// 원본(또는 사람)을 얼굴 기준으로 옮기고 줄여 그림
function c2Shift(A, ox, oy, sc, fc, person, o) {
  const c = A.ctx;
  if (!person && sc < 0.999) c.drawImage(A.blur, 0, 0, A.W, A.H);   // 줄여서 생긴 틈 메우기
  c.save(); c.translate(fc.x + ox, fc.y + oy); c.scale(sc, sc); c.translate(-fc.x, -fc.y);
  if (person) A.drawPerson(o); else A.drawFrame();
  c.restore();
}
// 판 가장자리 그림자 (사람 칸 쪽으로 옅게)
function c2Edge(c, wide, e, W, H, u, a) {
  const d = u * 0.045, g = wide ? c.createLinearGradient(e, 0, e + d, 0) : c.createLinearGradient(0, e, 0, e + d);
  g.addColorStop(0, `rgba(6,8,14,${a})`); g.addColorStop(1, 'rgba(6,8,14,0)');
  c.fillStyle = g; if (wide) c.fillRect(e, 0, d, H); else c.fillRect(0, e, W, d);
}
// 담아 두기: 같은 머리표(c2ig| 등)의 옛 것은 지우고 넣음 (글을 고칠 때마다 큰 판이 쌓이지 않게)
function c2Put(key, v) { const pre = key.slice(0, key.indexOf('|') + 1); for (const k of Array.from(CACHE.keys())) if (typeof k === 'string' && k.startsWith(pre)) CACHE.delete(k); CACHE.set(key, v); return v; }
// 글자 사이 띄우기 (되는 브라우저에서만)
const c2LS = (c, v) => { if ('letterSpacing' in c) c.letterSpacing = v; };

/* ---------- 1. 키보드 비 ---------- */
const C2SYM = { '⌘': 1, '⇧': 1, '⌥': 1, '⌃': 1, '⏎': 1, '⌫': 1, '←': 1, '→': 1, '↑': 1, '↓': 1 };
const c2KW = l => (C2SYM[l] || Array.from(l).length === 1) ? 1 : clamp(1.15 + Array.from(l).length * 0.13, 1.4, 2.1);
// 키 기호를 선으로 그림 (글꼴에 기호가 없어도 늘 같게)
function c2Glyph(c, k, s, col) {
  c.save(); c.strokeStyle = col; c.fillStyle = col; c.lineWidth = s * 0.05; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath();
  if (k === '⌘') {
    const a = s * 0.085, r = s * 0.075;
    [-1, 1].forEach(q => { c.moveTo(q * a, -(a + r)); c.lineTo(q * a, a + r); c.moveTo(-(a + r), q * a); c.lineTo(a + r, q * a); });
    [-1, 1].forEach(sx => [-1, 1].forEach(sy => {
      const cx = sx * (a + r), cy = sy * (a + r), th = Math.atan2(-sy, -sx);
      c.moveTo(cx + r * Math.cos(th + Math.PI / 4), cy + r * Math.sin(th + Math.PI / 4));
      c.arc(cx, cy, r, th + Math.PI / 4, th - Math.PI / 4 + Math.PI * 2);
    }));
    c.stroke();
  } else if (k === '⇧') {
    const h = s * 0.19, w = s * 0.2, b = s * 0.085;
    c.moveTo(0, -h); c.lineTo(w, 0); c.lineTo(b, 0); c.lineTo(b, h); c.lineTo(-b, h); c.lineTo(-b, 0); c.lineTo(-w, 0); c.closePath(); c.stroke();
  } else if (k === '⌥') {
    const w = s * 0.2, h = s * 0.12;
    c.moveTo(-w, -h); c.lineTo(-w * 0.35, -h); c.lineTo(w * 0.35, h); c.lineTo(w, h); c.moveTo(w * 0.15, -h); c.lineTo(w, -h); c.stroke();
  } else if (k === '⌃') {
    c.moveTo(-s * 0.15, s * 0.06); c.lineTo(0, -s * 0.09); c.lineTo(s * 0.15, s * 0.06); c.stroke();
  } else if (k === '⏎') {
    c.moveTo(s * 0.17, -s * 0.15); c.lineTo(s * 0.17, s * 0.06); c.lineTo(-s * 0.16, s * 0.06);
    c.moveTo(-s * 0.06, -s * 0.05); c.lineTo(-s * 0.17, s * 0.06); c.lineTo(-s * 0.06, s * 0.17); c.stroke();
  } else if (k === '⌫') {
    c.moveTo(-s * 0.21, 0); c.lineTo(-s * 0.1, -s * 0.12); c.lineTo(s * 0.2, -s * 0.12); c.lineTo(s * 0.2, s * 0.12); c.lineTo(-s * 0.1, s * 0.12); c.closePath();
    c.moveTo(s * 0.01, -s * 0.05); c.lineTo(s * 0.11, s * 0.05); c.moveTo(s * 0.11, -s * 0.05); c.lineTo(s * 0.01, s * 0.05); c.stroke();
  } else {   // 화살표: 작은 삼각형
    const rot = { '→': 0, '↓': Math.PI / 2, '←': Math.PI, '↑': -Math.PI / 2 }[k] || 0, z = s * 0.09;
    c.rotate(rot); c.moveTo(z, 0); c.lineTo(-z * 0.7, -z * 0.85); c.lineTo(-z * 0.7, z * 0.85); c.closePath(); c.fill();
  }
  c.restore();
}
// 키캡 한 개 그림 (그림자 포함, 가운데 기준)
function c2Cap(label, s, acc, P) {
  const w = s * c2KW(label), h = s, pad = Math.ceil(s * 0.45), cv = mk(w + pad * 2, h + pad * 2), c = cv.getContext('2d'), r = s * 0.17;
  c.translate(pad, pad);
  c.save(); c.shadowColor = 'rgba(16,24,48,.28)'; c.shadowBlur = s * 0.3; c.shadowOffsetY = s * 0.13;
  rr(c, 0, 0, w, h, r); c.fillStyle = acc ? mix(P, '#000000', 0.3) : '#d3d6dd'; c.fill(); c.restore();
  let g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, acc ? mix(P, '#000000', 0.12) : '#eceef2'); g.addColorStop(1, acc ? mix(P, '#000000', 0.4) : '#c9ccd4');
  rr(c, 0, 0, w, h, r); c.fillStyle = g; c.fill();
  const ix = s * 0.07, it = s * 0.035, ib = s * 0.15, tw = w - ix * 2, th = h - it - ib;
  g = c.createLinearGradient(0, it, 0, it + th);
  g.addColorStop(0, acc ? mix(P, '#ffffff', 0.16) : '#ffffff'); g.addColorStop(1, acc ? P : '#f1f2f5');
  rr(c, ix, it, tw, th, r * 0.8); c.fillStyle = g; c.fill();
  c.lineWidth = Math.max(1, s * 0.012); c.strokeStyle = acc ? 'rgba(255,255,255,.25)' : 'rgba(255,255,255,.95)'; c.stroke();
  const col = acc ? '#ffffff' : '#2b2b30', cx = w / 2, cy = it + th / 2;
  if (C2SYM[label]) { c.save(); c.translate(cx, cy); c2Glyph(c, label, s, col); c.restore(); }
  else if (Array.from(label).length === 1) text(c, label, cx, cy + s * 0.012, { size: s * 0.34, weight: 600, color: col, align: 'center', base: 'middle' });
  else text(c, label, ix + s * 0.09, it + th - s * 0.08, { size: s * 0.19, weight: 600, color: col, max: tw - s * 0.16 });
  return { cv, pad, w, h };
}
// 떨어질 자리 계산 (높이 지도에 차례로 쌓기). 한 번만 계산해 담아 둠
function c2KeyLayout(W, H, u, s, N, labels, hi) {
  const key = ['c2kl', W, H, Math.round(s), N, labels.join('\u0001'), hi].join('|');
  let L = CACHE.get(key);
  if (L) return L;
  const res = s * 0.2, nc = Math.ceil(W / res) + 1, hm = new Float32Array(nc).fill(H - s * 0.02), wide = W > H * 1.15;
  const D = H + s * 2.2, g = H * 4.4, tf = Math.sqrt(2 * D / g), v1 = g * tf * 0.2, T1 = 2 * v1 / g, gap = Math.min(0.07, 1.45 / N);
  const keys = [], mc = W * (wide ? 0.31 : 0.27);   // 두 무더기: 사람 양옆
  const topAt = (x, w) => { const a = Math.max(0, Math.floor((x - w / 2) / res)), b = Math.min(nc - 1, Math.ceil((x + w / 2) / res)); let m = Infinity; for (let j = a; j <= b; j++) m = Math.min(m, hm[j]); return m; };
  if (labels.length > 3) labels = labels.filter(l => l !== hi);
  const gcd = (p, q) => q ? gcd(q, p % q) : p, step = [7, 5, 3, 11, 1].find(k => gcd(k, labels.length) === 1);   // 글자를 고루 돌려 씀 (같은 키가 붙어 나오지 않게)
  for (let i = 0; i < N; i++) {
    const acc = i === N - 1, label = acc ? hi : labels[(i * step + 3) % labels.length], w = s * c2KW(label);
    const lo = w / 2 + u * 0.012, hi2 = W - w / 2 - u * 0.012;
    let x;
    if (acc) x = clamp(W / 2 + mc + s * 0.8, lo, hi2);   // 포인트 키: 오른쪽 무더기 바깥 비탈 (사람에 안 가리게)
    else {
      const a = rnd(i * 3.7 + 1), b = (rnd(i * 5.3 + 2) + rnd(i * 7.9 + 6) - 1) * s * 1.8;   // 가운데로 모이는 흩어짐
      x = clamp(a < 0.18 ? W / 2 + (a / 0.18 - 0.5) * W * 0.5 : W / 2 + (a < 0.59 ? -1 : 1) * mc + b, lo, hi2);
      // 무너짐: 옆이 반 키 넘게 낮으면 그쪽으로 굴러 내려감 (무더기가 비탈이 되게)
      for (let it = 0; it < 10; it++) {
        const tc = topAt(x, w * 0.5), xl = clamp(x - w * 0.55, lo, hi2), xr = clamp(x + w * 0.55, lo, hi2), tl = topAt(xl, w * 0.5), tr = topAt(xr, w * 0.5);
        const pick = tl === tr ? (rnd(i * 2.3 + it) < 0.5 ? xl : xr) : tl > tr ? xl : xr, tp = Math.max(tl, tr);
        if (tp - tc > s * 0.3 && Math.abs(pick - x) > 1) x = pick; else break;
      }
    }
    const top = topAt(x, w * 0.5);   // 가운데 절반이 받쳐야 섬 (모서리만 걸치면 미끄러져 내려감)
    // 받침 기울기: 왼쪽·오른쪽 받침 높이 차이만큼 살짝 기욺
    const yl = topAt(x - w * 0.3, w * 0.4), yr = topAt(x + w * 0.3, w * 0.4), floor = top >= H - s * 0.05;
    const a = floor ? (rnd(i * 9.1) - 0.5) * 0.12 : clamp(Math.atan2(yr - yl, w * 0.6) * 0.55, -0.3, 0.3) + (rnd(i * 9.1) - 0.5) * 0.08;
    const y = top - s / 2 + Math.min(Math.abs(yr - yl), s * 0.4) * 0.3;
    const a0 = Math.max(0, Math.floor((x - w / 2) / res)), b0 = Math.min(nc - 1, Math.ceil((x + w / 2) / res));
    for (let j = a0; j <= b0; j++) hm[j] = Math.min(hm[j], y - s * 0.44 + (j * res - x) * Math.tan(a));
    keys.push({ label, acc, x, y, a, t0: 0.05 + i * gap, dx: (rnd(i * 2.9 + 7) - 0.5) * s * 1.4, da: (rnd(i * 6.1 + 3) - 0.5) * 1.6, wob: (rnd(i * 4.3 + 5) - 0.5) * 0.3 });
  }
  L = { keys, D, g, tf, v1, T1 };
  return c2Put(key, L);
}
function c2Sprites(s, P) {
  const key = 'c2ks|' + Math.round(s) + '|' + P + '|' + (document.fonts ? document.fonts.status : '');
  let m = CACHE.get(key);
  if (!m) m = c2Put(key, new Map());
  return (label, acc) => { const k = (acc ? '1' : '0') + label; if (!m.has(k)) m.set(k, c2Cap(label, s, acc, P)); return m.get(k); };
}
add({
  id: 'keys', cat: 'card', ko: '키보드 비', desc: '흰 키캡이 사람 뒤로 쏟아져 바닥에 쌓이고, 말할 때마다 포인트 키가 톡 눌려요', depth: true, cue: true, thumbT: 3.2,
  fields: [
    { k: 'KEYS', ko: '키 글자 (⌘ ⇧ ⌥ ⌃ ⏎ ⌫ 화살표는 기호로)', v: ['⌘', 'C', 'V', '⇧', '한/영', 'tab', '⌥', 'Z', 'esc', 'A', '⌃', '⏎', 'S', '⌫', '←', '→'], list: true },
    { k: 'HI', ko: '포인트 색 키', v: '⌘' },
    { k: 'N', ko: '키 개수', v: 24, num: [10, 40, 1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const labels = A.list(F.KEYS); if (!labels.length) labels.push('⌘');
    const N = Math.round(clamp(+F.N || 24, 10, 40)), s = Math.round(u * (W > H * 1.15 ? 0.105 : 0.118));
    const L = c2KeyLayout(W, H, u, s, N, labels, String(F.HI || labels[0]).trim() || labels[0]), cap = c2Sprites(s, P);
    c.save(); if (!A.hasMask) c.globalAlpha = 0.4;
    for (const k of L.keys) {
      const lt = A.t - k.t0;
      if (lt <= 0) continue;
      let x = k.x, y = k.y, a = k.a, sc = 1;
      if (lt < L.tf) { const q = lt / L.tf; y = k.y - L.D + 0.5 * L.g * lt * lt; x = k.x + k.dx * (1 - q); a = k.a + k.da * (1 - q); }
      else {
        const b = lt - L.tf;
        if (b < L.T1) { y = k.y - (L.v1 * b - 0.5 * L.g * b * b); a = k.a + k.wob * Math.sin(Math.PI * b / L.T1); }
        else if (k.acc) {   // 포인트 키: 말 시작마다 톡 눌림
          let pc = -1; for (const q of A.cues) if (q <= A.t && q > k.t0 + L.tf + L.T1) pc = q;
          const kk = pc < 0 ? 1 : (A.t - pc) / 0.32, pr = kk < 1 ? Math.sin(Math.PI * kk) : 0;
          y += pr * s * 0.07; sc = 1 - pr * 0.03;
        }
      }
      const sp = cap(k.label, k.acc);
      c.save(); c.translate(x, y); c.rotate(a); if (sc !== 1) c.scale(sc, sc);
      c.drawImage(sp.cv, -sp.w / 2 - sp.pad, -sp.h / 2 - sp.pad);
      c.restore();
    }
    c.restore();
    A.drawPerson();
  }
});

/* ---------- 2. 프로필 벽 ---------- */
const c2Ids = new WeakMap(); let c2Nid = 0;
const c2Id = o => { if (!o || typeof o !== 'object') return 0; if (!c2Ids.has(o)) c2Ids.set(o, ++c2Nid); return c2Ids.get(o); };
// 벽 한 칸: 썸네일 + 아래 작은 재생 수 (모두 예시 숫자)
function c2Cell(c, A, i, x, y, w, h) {
  const u = A.u, th = A.thumbs;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  if (th.length) cover(c, th[i % th.length], x, y, w, h);
  else { c.fillStyle = mix('#e4e4e9', '#8e8e93', 0.15 + rnd(i * 3.1) * 0.35); c.fillRect(x, y, w, h); }
  const gh = h * 0.28, g = c.createLinearGradient(0, y + h - gh, 0, y + h);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.42)'); c.fillStyle = g; c.fillRect(x, y + h - gh, w, gh);
  const v = Math.round(180 + rnd(i * 13.7 + 1) * 4600), s = v >= 1000 ? (v / 1000).toFixed(1) + '천' : String(v);
  const fs = u * 0.019, bx = x + u * 0.016, by = y + h - u * 0.018;
  c.beginPath(); c.moveTo(bx, by - fs * 0.78); c.lineTo(bx + fs * 0.62, by - fs * 0.4); c.lineTo(bx, by - fs * 0.02); c.closePath(); c.fillStyle = '#ffffff'; c.fill();
  text(c, s, bx + fs * 0.95, by, { size: fs, weight: 600, color: '#ffffff' });
  c.restore();
}
function c2Wall(A, cols, rows, cw, ch, g) {
  const key = ['c2pw', A.W, A.H, cols, rows, c2Id(A.thumbs), A.thumbs.length, document.fonts ? document.fonts.status : ''].join('|');
  let cv = CACHE.get(key);
  if (cv) return cv;
  cv = mk(A.W, A.H); const c = cv.getContext('2d');
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, A.W, A.H);
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) c2Cell(c, A, r * cols + q, q * (cw + g), r * (ch + g), cw, ch);
  return c2Put(key, cv);
}
// 숫자를 자리마다 위로 굴려 세움 (한 바퀴 돈 뒤 제자리)
function c2Odo(c, s, x, y, size, t, col) {
  const chars = Array.from(String(s || '')), lh = size * 1.06;
  font(c, size, 800); c.fillStyle = col; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  let xx = x, j = 0;
  chars.forEach(ch => {
    const w = c.measureText(ch).width;
    if (/\d/.test(ch)) {
      const d = +ch, p = ease((t - j++ * 0.08) / 1.15), pos = p * (10 + d), b = Math.floor(pos), fr = pos - b;
      c.save(); c.beginPath(); c.rect(xx - size * 0.08, y - size * 0.8, w + size * 0.16, size * 0.88); c.clip();
      const d1 = String(b % 10), d2 = String((b + 1) % 10);
      c.fillText(d1, xx + (w - c.measureText(d1).width) / 2, y - fr * lh);
      if (fr > 0.001) c.fillText(d2, xx + (w - c.measureText(d2).width) / 2, y + (1 - fr) * lh);
      c.restore();
    } else c.fillText(ch, xx, y);
    xx += w;
  });
}
add({
  id: 'pwall', cat: 'card', ko: '프로필 벽', desc: '썸네일이 한 칸씩 사람 뒤 벽을 채우고, 어깨 옆 숫자 카드가 굴러 올라요', depth: true, thumbT: 3.2,
  fields: [
    { k: 'LABEL', ko: '카드 이름', v: '수업 영상 누적 조회 · 예시' },
    { k: 'NUM', ko: '숫자', v: '12,480' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const cols = W > H * 1.15 ? 6 : W > H * 0.85 ? 4 : 3, g = Math.max(2, Math.round(u * 0.006)), cw = (W - g * (cols - 1)) / cols, ch = cw * 4 / 3;
    const rows = Math.max(1, Math.ceil((H + g) / (ch + g) - 0.02)), n = rows * cols, step = Math.min(0.075, 1.15 / n), T0 = 0.12, done = T0 + (n - 1) * step + 0.45;
    c.save(); if (!A.hasMask) c.globalAlpha = 0.3;
    if (A.t >= done) c.drawImage(c2Wall(A, cols, rows, cw, ch, g), 0, 0);
    else {
      c.save(); c.globalAlpha *= ease(A.t / 0.35); c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H); c.restore();
      for (let i = 0; i < n; i++) {
        const e = ease((A.t - T0 - i * step) / 0.42);
        if (e <= 0) break;
        const x = (i % cols) * (cw + g), y = Math.floor(i / cols) * (ch + g), s = 0.93 + 0.07 * e;
        c.save(); c.globalAlpha *= e; c.translate(x + cw / 2, y + ch / 2); c.scale(s, s); c.translate(-x - cw / 2, -y - ch / 2);
        c2Cell(c, A, i, x, y, cw, ch); c.restore();
      }
    }
    c.fillStyle = `rgba(10,12,20,${0.2 * ease(A.t / 0.8)})`; c.fillRect(0, 0, W, H);   // 사람이 또렷하게 벽을 살짝 누름
    c.restore();
    A.drawPerson({ shadow: 'rgba(0,0,0,.35)' });
    // 앞: 어깨 옆 숫자 카드
    const fc = c2Face(A, 'pw', 0.35), side = c2Side(A, 'pw'), m = u * 0.045, kw = Math.min(u * 0.46, W * 0.64), kh = u * 0.215, R = fc.r * 1.32;
    const r = { x: clamp(side > 0 ? fc.x + fc.r * 1.15 : fc.x - fc.r * 1.15 - kw, m, W - m - kw), y: clamp(fc.y + fc.r * 1.4, m, H - m - kh), w: kw, h: kh };
    c2Push(r, fc, R, 0, 1, u * 0.01); r.y = Math.min(r.y, H - m - kh);
    if (c2Hit(r.x, r.y, r.w, r.h, fc, R)) { c2Push(r, fc, R, side, 0, u * 0.01); r.x = clamp(r.x, m, W - m - kw); }
    const d = A.t - 0.55;
    if (d <= 0) return;
    const e = spring(d * 1.05), al = ease(d / 0.3), p = u * 0.028, { x, y } = r;
    c.save(); c.globalAlpha *= al;
    c.translate(x + kw / 2, y + kh); c.scale(1, 0.55 + 0.45 * clamp(e, 0, 1.1)); c.translate(-x - kw / 2, -y - kh + (1 - e) * u * 0.07);
    c.save(); c.shadowColor = 'rgba(16,24,48,.3)'; c.shadowBlur = u * 0.05; c.shadowOffsetY = u * 0.016;
    rr(c, x, y, kw, kh, u * 0.03); c.fillStyle = '#ffffff'; c.fill(); c.restore();
    dot(c, x + p + u * 0.006, y + p + u * 0.011, u * 0.0065, P);
    text(c, F.LABEL, x + p + u * 0.022, y + p + u * 0.018, { size: u * 0.02, weight: 600, color: '#6e6e73', max: kw - p * 2 - u * 0.022 });
    const ns = fitSize(c, String(F.NUM || ''), kw * 0.58, u * 0.074, 800);
    c2Odo(c, F.NUM, x + p - u * 0.002, y + kh - p * 1.05, ns, A.t - 0.75, '#111114');
    // 오른쪽 작은 오름선
    const sx0 = x + kw * 0.66, sx1 = x + kw - p, sy0 = y + kh * 0.46, sy1 = y + kh - p * 1.15, k2 = ease((A.t - 0.95) / 1.1);
    if (k2 > 0) {
      const pts = []; for (let j = 0; j < 8; j++) pts.push([lerp(sx0, sx1, j / 7), lerp(sy1, sy0, clamp(0.1 + 0.75 * j / 7 + (rnd(j * 3.3 + 2) - 0.5) * 0.3))]);
      const last = k2 * 7, jn = Math.floor(last), fr = last - jn, end = jn < 7 ? [lerp(pts[jn][0], pts[jn + 1][0], fr), lerp(pts[jn][1], pts[jn + 1][1], fr)] : pts[7];
      c.beginPath(); c.moveTo(pts[0][0], sy1);
      for (let j = 0; j <= jn; j++) c.lineTo(pts[j][0], pts[j][1]);
      c.lineTo(end[0], end[1]); c.lineTo(end[0], sy1); c.closePath();
      const ga = c.createLinearGradient(0, sy0, 0, sy1); ga.addColorStop(0, rgba(P, 0.16)); ga.addColorStop(1, rgba(P, 0)); c.fillStyle = ga; c.fill();
      c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
      for (let j = 1; j <= jn; j++) c.lineTo(pts[j][0], pts[j][1]);
      c.lineTo(end[0], end[1]); c.lineWidth = u * 0.004; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = P; c.stroke();
      dot(c, end[0], end[1], u * 0.0075, '#ffffff'); dot(c, end[0], end[1], u * 0.0048, P);
    }
    c.restore();
  }
});

/* ---------- 3. 그리드 속으로 ---------- */
const C2RING = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]];   // 왼쪽 위부터 시계 방향
add({
  id: 'ingrid', cat: 'card', ko: '그리드 속으로', desc: '화면이 3×3 격자 가운데 칸으로 줄어들고, 둘레 여덟 칸에 장면과 번호표가 차례로 떠요', thumbT: 2.6,
  fields: [
    { k: 'NOW', ko: '가운데 이름표', v: '지금 이 수업' },
    { k: 'LABELS', ko: '둘레 이름표 (8개)', v: ['도입', '질문 열기', '자료 탐색', '모둠 토의', '발표', '피드백', '정리', '다음 차시'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P, f } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const m = u * 0.04, g = u * 0.016, s = Math.min((W - 2 * m - 2 * g) / (3 * W), (H - 2 * m - 2 * g) / (3 * H));
    const cw = W * s, ch = H * s, gx = (W - 3 * cw - 2 * g) / 2, gy = (H - 3 * ch - 2 * g) / 2, cr = u * 0.02;
    const k = easeIO(A.t / 0.95), labels = A.list(F.LABELS), th = A.thumbs;
    const cellX = q => gx + q * (cw + g), cellY = q => gy + q * (ch + g), mx = cellX(1) + cw / 2, my = cellY(1) + ch / 2;
    // 둘레 여덟 칸 (가운데에서 살짝 밀려 나오며 톡). 다 자리 잡으면 한 장으로 담아 두고 그 뒤로는 그대로 씀
    const ring = (c, tt) => { c.fillStyle = '#f4f5f7'; c.fillRect(0, 0, W, H); C2RING.forEach(([q, r], i) => {
      const d = tt - 0.7 - i * 0.085;
      if (d <= 0) return;
      const e = spring(d * 1.15), al = ease(d / 0.28), x = cellX(q), y = cellY(r), ox = (1 - clamp(e, 0, 1)) * (mx - x - cw / 2) * 0.16, oy = (1 - clamp(e, 0, 1)) * (my - y - ch / 2) * 0.16, sc = 0.84 + 0.16 * e;
      c.save(); c.globalAlpha *= al;
      c.translate(x + cw / 2 + ox, y + ch / 2 + oy); c.scale(sc, sc); c.translate(-x - cw / 2, -y - ch / 2);
      c.save(); c.shadowColor = 'rgba(16,24,48,.14)'; c.shadowBlur = u * 0.025; c.shadowOffsetY = u * 0.008;
      rr(c, x, y, cw, ch, cr); c.fillStyle = '#e4e4e9'; c.fill(); c.restore();
      c.save(); rr(c, x, y, cw, ch, cr); c.clip();
      if (th.length) cover(c, th[(i * 5 + 1) % th.length], x, y, cw, ch);
      else text(c, String(i + 1).padStart(2, '0'), x + cw / 2, y + ch / 2, { size: Math.min(cw, ch) * 0.3, weight: 800, color: '#cfd1d8', align: 'center', base: 'middle' });
      c.restore();
      // 번호표
      const te = ease((d - 0.12) / 0.3);
      if (te > 0) {
        const num = String(i + 1).padStart(2, '0'), lab = labels[i] || '', ph = Math.max(u * 0.032, Math.min(cw, ch) * 0.13), pad = ph * 0.42, maxW = cw - u * 0.03;
        let fs = ph * 0.5; font(c, fs, 800); let nw = c.measureText(num).width; font(c, fs, 600); let lw = lab ? c.measureText(lab).width : 0;
        let pw = pad * 2 + nw + (lab ? ph * 0.28 + lw : 0);
        if (pw > maxW) { const z = (maxW - pad * 2) / (pw - pad * 2); fs *= z; nw *= z; lw *= z; pw = maxW; }
        const px = x + u * 0.014, py = y + ch - u * 0.014 - ph;
        c.save(); c.globalAlpha *= te; c.translate(0, (1 - te) * u * 0.012);
        rr(c, px, py, pw, ph, ph / 2); c.fillStyle = 'rgba(255,255,255,.95)'; c.fill();
        text(c, num, px + pad, py + ph / 2 + fs * 0.03, { size: fs, weight: 800, color: P, base: 'middle' });
        if (lab) text(c, lab, px + pad + nw + ph * 0.28, py + ph / 2 + fs * 0.03, { size: fs, weight: 600, color: '#1d1d1f', base: 'middle' });
        c.restore();
      }
      c.restore();
    }); };
    const settle = 0.7 + 7 * 0.085 + 2.1;
    if (A.t < settle) ring(c, A.t);
    else {
      const key = ['c2ig', W, H, P, c2Id(th), th.length, labels.join('\u0001'), document.fonts ? document.fonts.status : ''].join('|');
      let cv = CACHE.get(key);
      if (!cv) { cv = mk(W, H); ring(cv.getContext('2d'), settle); c2Put(key, cv); }
      c.drawImage(cv, 0, 0);
    }
    // 가운데: 원본 전체가 줄어들어 들어감
    const x = lerp(0, cellX(1), k), y = lerp(0, cellY(1), k), w = lerp(W, cw, k), h = lerp(H, ch, k), r = cr * k;
    if (k > 0.001) { c.save(); c.shadowColor = `rgba(16,24,48,${0.3 * k})`; c.shadowBlur = u * 0.05; c.shadowOffsetY = u * 0.016; rr(c, x, y, w, h, r); c.fillStyle = '#111114'; c.fill(); c.restore(); }
    c.save(); rr(c, x, y, w, h, r); c.clip(); c.translate(x, y); c.scale(w / W, h / H); A.drawFrame(); c.restore();
    const ke = ease((A.t - 0.85) / 0.45);
    if (ke > 0) {
      c.save(); c.globalAlpha *= ke;
      rr(c, x - u * 0.004, y - u * 0.004, w + u * 0.008, h + u * 0.008, r + u * 0.004); c.lineWidth = u * 0.004; c.strokeStyle = P; c.stroke();
      // 가운데 이름표: 얼굴과 겹치면 아래쪽으로
      const now = String(F.NOW || '');
      if (now) {
        const ph = Math.max(u * 0.034, Math.min(cw, ch) * 0.13), fs = ph * 0.48, pad = ph * 0.45;
        font(c, fs, 700); const tw = Math.min(c.measureText(now).width, cw - u * 0.03 - pad * 2 - ph * 0.5), pw = pad * 2 + ph * 0.5 + tw;
        const fx = x + f.x * w / W, fy = y + f.y * h / H, R = f.r * w / W * 1.3, px = x + u * 0.014;
        let py = y + u * 0.014;
        if (c2Hit(px, py, pw, ph, { x: fx, y: fy }, R)) py = y + h - u * 0.014 - ph;
        rr(c, px, py, pw, ph, ph / 2); c.fillStyle = P; c.fill();
        const pulse = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(A.T * 2.4));
        dot(c, px + pad + ph * 0.12, py + ph / 2, ph * 0.12, `rgba(255,255,255,${pulse.toFixed(3)})`);
        text(c, now, px + pad + ph * 0.5, py + ph / 2 + fs * 0.03, { size: fs, weight: 700, color: '#ffffff', base: 'middle', max: tw });
      }
      c.restore();
    }
  }
});

/* ---------- 4. 비롤 위·나 아래 ---------- */
function c2Broll(A, bx, by, bw, bh, p1, wide) {
  const c = A.ctx, th = A.thumbs, sc = A.F.SCENE;
  // 아주 느린 켄 번스(멈추지 않고 몇 분이 지나도 같은 결) + 들어올 때 판보다 늦게 따라오는 그림
  const ks = 1.08 + 0.035 * Math.sin(A.T * 0.19), panX = Math.sin(A.T * 0.11) * bw * 0.012, lag = (1 - p1) * 0.3;
  const put = (img, al) => {
    if (!img || al <= 0) return;
    c.save(); c.globalAlpha *= al;
    c.translate(bx + bw / 2 + panX + (wide ? lag * bw : 0), by + bh / 2 + (wide ? 0 : lag * bh)); c.scale(ks, ks);
    cover(c, img, -bw / 2, -bh / 2, bw, bh); c.restore();
  };
  const gb = c.createLinearGradient(bx, by, bx, by + bh); gb.addColorStop(0, '#2a4170'); gb.addColorStop(1, '#16264a');
  c.fillStyle = gb; c.fillRect(bx, by, bw, bh);
  if (sc !== 'thumbs') {
    const im = A.img(sc || 'science', bw > bh ? 'h' : 'v');   // 판 모양에 맞는 쪽 그림 (불러오는 동안은 남색 판)
    if (im) put(im, 1);
    return;
  }
  if (!th.length) return;
  const per = 4, i = Math.floor(Math.max(0, A.t) / per), lt = Math.max(0, A.t) - i * per;
  put(th[(i + th.length - 1) % th.length], i ? 1 : 0); put(th[i % th.length], i ? ease(lt / 0.7) : 1);
}
add({
  id: 'broll', cat: 'frame', ko: '비롤 위·나 아래', desc: '위 칸에 수업 장면이 내려와 꼬리표가 붙고, 나는 아래 칸 가운데로 옮겨 가요', thumbT: 2.4,
  fields: [
    { k: 'TAG', ko: '꼬리표', v: '오늘의 준비물' },
    { k: 'SCENE', ko: '위 칸 장면', v: 'science', opts: [['thumbs', '내 영상 장면']].concat(SCENES) }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const fc = c2Face(A, 'br'), L = c2Half(A, fc, 0), p1 = easeIO(A.t / 0.8), p2 = easeIO((A.t - 0.08) / 0.8);
    c.fillStyle = '#0b0d12'; c.fillRect(0, 0, W, H);
    const sc = lerp(1, L.sc, p2), ox = L.ox * p2, oy = L.oy * p2;
    c2Shift(A, ox, oy, sc, fc);
    // 비롤 판 (세로: 위 절반 · 가로: 왼 절반)
    const bw = L.wide ? W / 2 : W, bh = L.wide ? H : H / 2, bx = L.wide ? -bw * (1 - p1) : 0, by = L.wide ? 0 : -bh * (1 - p1), edge = L.wide ? bx + bw : by + bh;
    c2Edge(c, L.wide, edge, W, H, u, 0.34);
    c.save(); c.beginPath(); c.rect(bx, by, bw, bh); c.clip(); c2Broll(A, bx, by, bw, bh, p1, L.wide); c.restore();
    c.fillStyle = 'rgba(255,255,255,.9)';
    if (L.wide) c.fillRect(edge - Math.max(1, u * 0.002), 0, Math.max(1, u * 0.002), H); else c.fillRect(0, edge - Math.max(1, u * 0.002), W, Math.max(1, u * 0.002));
    // 꼬리표: 두 칸 경계에 걸친 흰 알약 (얼굴과 겹치면 비롤 쪽으로)
    const tag = String(F.TAG || ''), d = A.t - 0.72;
    if (!tag || d <= 0) return;
    const ph = u * 0.082, fs = u * 0.036;
    font(c, fs, 700); const tw = Math.min(c.measureText(tag).width, (L.wide ? W / 2 : W) - u * 0.2), pw = tw + ph * 1.25;
    const ff = { x: fc.x + ox, y: fc.y + oy }, R = fc.r * sc * 1.3;
    const rct = L.wide ? { x: W / 2 - pw / 2, y: H - u * 0.07 - ph, w: pw, h: ph } : { x: u * 0.05, y: H / 2 - ph / 2, w: pw, h: ph };
    c2Push(rct, ff, R, L.wide ? -1 : 0, L.wide ? 0 : -1, u * 0.01);
    const e = spring(d * 1.1), al = ease(d / 0.25), cx = rct.x + pw / 2, cy = rct.y + ph / 2, rot = -0.035 - (1 - clamp(e, 0, 1.2)) * 0.12;
    c.save(); c.globalAlpha *= al; c.translate(cx, cy); c.rotate(rot); c.scale(0.7 + 0.3 * e, 0.7 + 0.3 * e);
    c.save(); c.shadowColor = 'rgba(10,14,28,.32)'; c.shadowBlur = u * 0.03; c.shadowOffsetY = u * 0.01;
    rr(c, -pw / 2, -ph / 2, pw, ph, ph / 2); c.fillStyle = '#ffffff'; c.fill(); c.restore();
    dot(c, -pw / 2 + ph * 0.48, 0, u * 0.0085, P);
    text(c, tag, -pw / 2 + ph * 0.8, fs * 0.03, { size: fs, weight: 700, color: '#1d1d1f', base: 'middle', max: tw });
    c.restore();
  }
});

/* ---------- 5. 반 나누기 헤드라인 ---------- */
add({
  id: 'split', cat: 'frame', ko: '반 나누기 헤드라인', desc: '흰 헤드라인 카드가 위에서 내려와 반을 덮고, 사람은 아래 칸으로 밀려나요', depth: true, thumbT: 2.4,
  fields: [
    { k: 'KICKER', ko: '머리말', v: '3교시 · 과학' },
    { k: 'HEAD', ko: '헤드라인 (| 는 줄바꿈)', v: '하늘은 왜|파랗게 보일까?' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const fc = c2Face(A, 'sp'), L = c2Half(A, fc, 1.75);
    // 카드는 빠르게 밀고 들어와 아주 살짝 넘어갔다 섬. 사람도 같은 힘으로 밀림
    const p = 1 - Math.exp(-6 * A.t) * Math.cos(5.2 * A.t);
    const sc = lerp(1, L.sc, clamp(p)), ox = L.ox * p, oy = L.oy * p;
    c.fillStyle = '#0b0d12'; c.fillRect(0, 0, W, H);
    c2Shift(A, ox, oy, sc, fc);
    const kw = L.wide ? W / 2 : W, kh = L.wide ? H : H / 2, kx = L.wide ? kw * p - kw : 0, ky = L.wide ? 0 : kh * p - kh, edge = L.wide ? kx + kw : ky + kh;
    c2Edge(c, L.wide, edge, W, H, u, 0.3);
    c.fillStyle = '#ffffff'; if (L.wide) c.fillRect(0, 0, edge, H); else c.fillRect(0, 0, W, edge);
    // 글: 머리말 + 가는 줄(위) · 헤드라인(아래쪽)
    const pad = u * (L.wide ? 0.07 : 0.065), lines = String(F.HEAD || '').split('|').map(s => s.trim()).filter(Boolean).slice(0, 3);
    const ke = ease((A.t - 0.3) / 0.45);
    if (F.KICKER && ke > 0) {
      c.save(); c.globalAlpha *= ke;
      const ky0 = ky + pad + u * 0.02;
      dot(c, kx + pad + u * 0.008, ky0, u * 0.008, P);
      c2LS(c, (u * 0.002).toFixed(1) + 'px');
      text(c, F.KICKER, kx + pad + u * 0.03, ky0 + u * 0.001, { size: u * 0.033, weight: 700, color: '#1d1d1f', base: 'middle', max: kw - pad * 2 - u * 0.04 });
      c2LS(c, '0px');
      c.restore();
    }
    const re = easeIO((A.t - 0.45) / 0.9), ry = ky + pad + u * 0.065;
    if (re > 0) { c.fillStyle = '#d9dbe1'; c.fillRect(kx + pad, ry, (kw - pad * 2) * re, Math.max(1, u * 0.0016)); c.fillStyle = P; c.fillRect(kx + pad, ry - Math.max(1, u * 0.0016), Math.min(u * 0.06, (kw - pad * 2) * re), Math.max(2, u * 0.0045)); }
    if (lines.length) {
      const maxW = kw - pad * 2, maxH = kh * (L.wide ? 0.5 : 0.52);
      font(c, u * 0.12, 800, SERIF); let mw = 0; lines.forEach(s => { mw = Math.max(mw, c.measureText(s).width); });
      let size = u * 0.12; if (mw > maxW) size *= maxW / mw;
      size = Math.min(size, maxH / (lines.length * 1.2));
      const lh = size * 1.2, base = ky + kh - pad * (L.wide ? 1.3 : 1.25);
      lines.forEach((s, i) => {
        const e = ease((A.t - 0.4 - i * 0.12) / 0.55);
        if (e <= 0) return;
        const by = base - (lines.length - 1 - i) * lh;
        c.save(); c.beginPath(); c.rect(kx, by - size * 1.02, kw, size * 1.3); c.clip();
        text(c, s, kx + pad - size * 0.03, by + (1 - e) * size * 0.9, { size, weight: 800, fam: SERIF, color: '#111114' });
        c.restore();
      });
    }
    // 사람 머리만 카드 앞에 한 번 더: 머리가 카드 끝을 살짝 넘어 앞으로 (손은 글을 가리지 않게 빼고)
    if (A.hasMask) {
      const hx = fc.x + ox, hy = fc.y + oy, hr = fc.r * sc;
      c.save(); c.beginPath(); c.rect(hx - hr * 1.9, hy - hr * 3.2, hr * 3.8, hr * 3.75); c.clip();
      c2Shift(A, ox, oy, sc, fc, true); c.restore();
    }
  }
});
}

/* ==== fx_class.js ==== */
/* 수업·교과 1: 칠판 판서 · 발표 화면 · 역사 연표 · 실험 관찰 · 수식 쓰기 · 단어 카드 (교실 수업 장면을 영상 위로) */
{
/* ---------- 묶음 전용 도구 (cl…) ---------- */
const clKeep = (key, make) => { let v = CACHE.get(key); if (!v) { if (CACHE.size > 60) CACHE.clear(); v = make(); CACHE.set(key, v); } return v; };
const clHan = s => /[ㄱ-힝]/.test(String(s || ''));
// 한글 글꼴은 글자 묶음별로 늦게 받아짐 → 아직이면 받게 하고 0 (CACHE 열쇠에 넣어 받은 뒤 다시 그리게)
const clFontOk = (fam, s) => {
  try {
    if (!document.fonts) return 1;
    const spec = `400 16px ${fam}`, txt = String(s || 'ㄱ');
    if (document.fonts.check(spec, txt)) return 1;
    document.fonts.load(spec, txt).catch(() => 0); return 0;
  } catch (e) { return 1; }
};
const clTop = f => f.y - f.r * 1.75;   // 머리 꼭대기 어림 (모자·머리카락 몫까지 넉넉히)
// 얼굴 옆 넓은 쪽 빈 띠. 고른 쪽을 기억해 두고 다른 쪽이 꽤 넓어질 때만 바꿈 (가운데 선 사람이 흔들려도 좌우로 튀지 않게)
const clMemo = new Map();
function clSide(A, gap = 1.45, tag = '', pref = 'right') {
  const { W, H, u, f } = A, m = u * 0.045, L = f.x - f.r * gap - m, R = W - m - (f.x + f.r * gap), key = `${tag}|${W}x${H}`;
  let right = clMemo.get(key);
  if (right == null) right = pref === 'left' ? R > L * 1.18 : R >= L * 0.85;
  else if (right ? L > R * 1.3 + u * 0.03 : R > L * 1.3 + u * 0.03) right = !right;
  if (clMemo.size > 40) clMemo.clear();
  clMemo.set(key, right);
  return right ? { right: true, x0: f.x + f.r * gap, x1: W - m, w: R } : { right: false, x0: m, x1: f.x - f.r * gap, w: L };
}
// 자리 고르기: 점수가 가장 큰 쪽. 앞서 고른 쪽은 다른 쪽이 15% 넘게 나아질 때만 바꿈 (자리 경계에서 흔들려도 튀지 않게)
function clPick(A, tag, sc) {
  const key = `pick|${tag}|${A.W}x${A.H}`, prev = clMemo.get(key);
  let best = 0; sc.forEach((s, i) => { if (s > sc[best]) best = i; });
  const pick = prev != null && prev < sc.length && sc[best] <= sc[prev] * 1.15 ? prev : best;
  if (clMemo.size > 40) clMemo.clear();
  clMemo.set(key, pick);
  return pick;
}
// 사람 분리 전: 바꾼 배경 위로 얼굴·몸 둘레만 원본이 비치게
function clWindow(A) {
  const { W, H, f } = A, s = clKeep(`cl|win|${W}x${H}`, () => mk(W, H)), x = s.getContext('2d');
  x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H); x.drawImage(A.frame, 0, 0);
  const cy = f.y + f.r * 0.9, g = x.createRadialGradient(f.x, cy, f.r * 1.35, f.x, cy, f.r * 3.2);
  g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalCompositeOperation = 'destination-in'; x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'source-over';
  A.ctx.drawImage(s, 0, 0);
}
// 왼쪽부터 써지듯 드러내는 clip (끝은 살짝 비스듬하고 들쭉날쭉). c.save() 안에서
function clClip(c, x, y0, w, y1, p, seed) {
  const h = y1 - y0;
  c.beginPath();
  if (p >= 1) c.rect(x - h, y0 - h * 0.2, w + h * 2, h * 1.4);
  else {
    const ex = x + w * p;
    c.moveTo(x - h, y0);
    for (let j = 0; j <= 6; j++) c.lineTo(ex + (rnd(seed + j) - 0.5) * h * 0.16 + (j / 6 - 0.5) * h * 0.22, y0 + h * j / 6);
    c.lineTo(x - h, y1); c.closePath();
  }
  c.clip();
}
// 띄어쓰기 단위로 줄바꿈 (지금 글꼴 기준)
function clWrap(c, s, maxW) {
  const ws = String(s || '').split(/\s+/).filter(Boolean), out = []; let cur = '';
  ws.forEach(w => { const t = cur ? cur + ' ' + w : w; if (cur && c.measureText(t).width > maxW) { out.push(cur); cur = w; } else cur = t; });
  if (cur) out.push(cur);
  return out;
}

/* ---------- 1. 칠판 판서 ---------- */
// 분필 결: 색을 채우고 작은 구멍·긁힌 줄을 뚫은 판 → 패턴으로 글씨·선을 칠함
function clChalk(c, col, u) {
  const cv = clKeep('cl|chalk|' + col, () => {
    const g = mk(180, 180), x = g.getContext('2d');
    x.fillStyle = col; x.fillRect(0, 0, 180, 180);
    x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 1300; i++) { x.globalAlpha = 0.25 + rnd(i * 5 + 1) * 0.6; dot(x, rnd(i * 5 + 2) * 180, rnd(i * 5 + 3) * 180, 0.4 + rnd(i * 5 + 4) * 1.1, '#000'); }
    x.lineCap = 'round'; x.strokeStyle = '#000';
    for (let i = 0; i < 90; i++) {
      const px = rnd(i * 7 + 11) * 180, py = rnd(i * 7 + 12) * 180, l = 4 + rnd(i * 7 + 13) * 12;
      x.globalAlpha = 0.2 + rnd(i * 7 + 14) * 0.4; x.lineWidth = 0.6 + rnd(i * 7 + 15) * 0.8;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + l, py - l * 0.3); x.stroke();
    }
    return g;
  });
  const p = c.createPattern(cv, 'repeat'), s = Math.max(1, u / 900);
  if (p && p.setTransform && typeof DOMMatrix !== 'undefined') p.setTransform(new DOMMatrix([s, 0, 0, s, 0, 0]));
  return p || col;
}
// 칠판 (크기마다 한 장): 짙은 초록 + 지운 자국 + 아래 분필 받침
function clBoard(W, H, u) {
  return clKeep(`cl|board|${W}x${H}`, () => {
    const b = mk(W, H), x = b.getContext('2d');
    const g = x.createRadialGradient(W * 0.46, H * 0.4, u * 0.1, W * 0.5, H * 0.48, Math.hypot(W, H) * 0.62);
    g.addColorStop(0, '#294539'); g.addColorStop(0.6, '#1e352c'); g.addColorStop(1, '#12201b');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // 지운 자국: 작은 판에 흐린 흰 붓질을 그려 크게 늘림
    const sw = Math.max(16, Math.round(W / 8)), sh = Math.max(16, Math.round(H / 8)), s = mk(sw, sh), y = s.getContext('2d');
    y.filter = 'blur(2.5px)'; y.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      y.beginPath(); y.ellipse(rnd(i * 3 + 40) * sw, rnd(i * 3 + 41) * sh, sw * (0.18 + rnd(i * 3 + 42) * 0.25), sh * (0.05 + rnd(i * 3 + 43) * 0.07), (rnd(i + 60) - 0.5) * 0.5, Math.PI * 0.9, Math.PI * 2.1);
      y.lineWidth = Math.min(sw, sh) * (0.05 + rnd(i + 70) * 0.06); y.strokeStyle = `rgba(255,255,255,${(0.05 + rnd(i + 80) * 0.05).toFixed(3)})`; y.stroke();
    }
    y.filter = 'none';
    x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, W, H);
    // 고운 분필 가루
    for (let i = 0; i < 2600; i++) { x.globalAlpha = 0.03 + rnd(i * 3 + 900) * 0.06; dot(x, rnd(i * 3 + 901) * W, rnd(i * 3 + 902) * H, u * (0.0008 + rnd(i * 3 + 903) * 0.0016), '#ffffff'); }
    x.globalAlpha = 1;
    // 아래 분필 받침
    const ly = H - u * 0.028;
    x.fillStyle = '#0d1813'; x.fillRect(0, ly, W, H - ly);
    x.fillStyle = 'rgba(255,255,255,.09)'; x.fillRect(0, ly, W, Math.max(1, u * 0.002));
    return b;
  });
}
const clDate = () => { const d = new Date(); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`; };
// 칠판 글 자리: 머리 위 넓은 칸 · 얼굴 옆 넓은 쪽 칸 중 글자가 더 크게 들어가는 곳
function clChalkLay(c, A, title, items) {
  const { W, u, f } = A, m = u * 0.06, y0 = m + u * 0.06, TS = 1.3;
  font(c, 100, 400, HAND);
  const tw = title ? c.measureText(title).width / 100 * TS : 0;
  const iw = items.reduce((a, s, i) => Math.max(a, c.measureText(`${i + 1}. ${s}`).width / 100), 0);
  const bw = Math.max(tw, iw, 1), bh = (title ? TS * 0.95 + 0.5 : 0) + items.length * 1.02 + 0.2;
  const sd = clSide(A, 1.5, 'chalk', 'left'), cand = [
    { x0: m, x1: W - m, y0, y1: clTop(f) - u * 0.01, top: 1 },
    { x0: sd.right ? sd.x0 + u * 0.01 : m, x1: sd.right ? W - m : sd.x1 - u * 0.01, y0, y1: f.y + f.r * 0.85, top: 0 }
  ];
  const Ss = cand.map(z => Math.min(u * 0.11, (z.x1 - z.x0) / bw, (z.y1 - z.y0) / bh)), pi = clPick(A, 'chalk', Ss);
  const best = Object.assign({ S: Ss[pi] }, cand[pi]), S = Math.max(u * 0.034, best.S), w = bw * S;
  return { S, TS, w, x: best.top ? (best.x0 + best.x1) / 2 - w / 2 : best.x0 + u * 0.01, y: best.y0 + (best.top ? Math.max(0, (best.y1 - best.y0 - bh * S) * 0.35) : 0) };
}
// 분필 한 줄 (parts = [[글, 칠]]): p(0~1)까지 써지듯
function clChalkLine(c, parts, x, base, size, p, seed) {
  font(c, size, 400, HAND); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  const ws = parts.map(q => c.measureText(q[0]).width), tot = ws.reduce((a, b) => a + b, 0);
  if (p <= 0) return tot;
  c.save(); clClip(c, x, base - size * 0.9, tot, base + size * 0.3, p, seed);
  c.shadowColor = 'rgba(255,255,255,.16)'; c.shadowBlur = size * 0.1;
  let px = x; parts.forEach((q, i) => { c.fillStyle = q[1]; c.fillText(q[0], px, base); px += ws[i]; });
  c.restore();
  return tot;
}
// 분필 선 (조금 흔들리는 밑줄)
function clChalkRule(c, x0, x1, y, lw, p, pat, seed) {
  if (p <= 0) return;
  const n = 10, len = Math.abs(x1 - x0) * 1.03;
  c.save(); c.beginPath();
  for (let j = 0; j <= n; j++) { const xx = lerp(x0, x1, j / n), yy = y + Math.sin(j * 1.1 + seed) * lw * 0.3 - (j / n) * lw * 0.8; j ? c.lineTo(xx, yy) : c.moveTo(xx, yy); }
  c.setLineDash([len * clamp(p), len * 2]); c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = pat; c.stroke();
  c.restore();
}
// 분필 동그라미 (한 바퀴 조금 넘게 돌아 겹침)
function clChalkRing(c, cx, cy, rx, ry, lw, p, pat) {
  if (p <= 0) return;
  const a0 = -2.55, sw = Math.PI * 2 * 1.08 * clamp(p), N = Math.max(2, Math.ceil(56 * clamp(p)));
  c.save(); c.beginPath();
  for (let j = 0; j <= N; j++) { const q = j / N, a = a0 + sw * q, g = 1 + 0.07 * q * p + 0.015 * Math.sin(a * 3); const xx = cx + Math.cos(a) * rx * g, yy = cy + Math.sin(a) * ry * g; j ? c.lineTo(xx, yy) : c.moveTo(xx, yy); }
  c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = pat; c.stroke();
  c.restore();
}
add({
  id: 'chalk', ko: '칠판 판서', cat: 'class', depth: true, thumbT: 7,
  desc: '사람 뒤가 초록 칠판이 되고, 분필 글씨가 한 줄씩 써진 뒤 밑줄과 동그라미가 그어져요',
  fields: [
    { k: 'TITLE', ko: '칠판 제목', v: '식물의 한살이' },
    { k: 'LINES', ko: '판서 줄 (마지막 줄에 동그라미)', v: ['씨가 싹 터요', '잎과 줄기가 자라요', '꽃이 피고 열매를 맺어요', '열매 속에 다시 씨가 생겨요'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const t = A.t, k = ease(t / 0.6);
    c.save(); c.globalAlpha = k; c.drawImage(clBoard(W, H, u), 0, 0); c.restore();
    const title = String(F.TITLE || '').trim(), items = A.list(F.LINES).slice(0, 5);
    const wp = clChalk(c, '#f3f5f8', u), sp = clChalk(c, '#a9cbee', u);
    // 오른쪽 위 날짜 (우리 교실 칠판처럼)
    c.save(); c.globalAlpha = k * 0.72;
    font(c, u * 0.044, 400, HAND); c.fillStyle = wp; c.textAlign = 'right'; c.textBaseline = 'alphabetic';
    c.fillText(clDate(), W - u * 0.06, u * 0.092);
    c.restore();
    if (title || items.length) {
      const L = clChalkLay(c, A, title, items), S = L.S, x = L.x;
      let at = 0.45, y = L.y;
      if (title) {
        const ts = S * L.TS, base = y + ts * 0.8, d = clamp(Array.from(title).length * 0.1, 0.5, 1.5);
        const w = clChalkLine(c, [[title, wp]], x, base, ts, clamp((t - at) / d), 3);
        at += d + 0.05;
        clChalkRule(c, x - S * 0.05, x + w + S * 0.15, base + S * 0.2, S * 0.06, (t - at) / 0.3, sp, 1);
        clChalkRule(c, x + S * 0.1, x + w * 0.92, base + S * 0.36, S * 0.05, (t - at - 0.22) / 0.28, sp, 4);
        at += 0.55; y += ts * 0.95 + S * 0.5;
      }
      let last = null;
      items.forEach((s, i) => {
        const base = y + S * 0.8 + i * S * 1.02, d = clamp(Array.from(s).length * 0.065, 0.45, 1.3);
        const num = `${i + 1}. `, w = clChalkLine(c, [[num, sp], [s, wp]], x, base, S, clamp((t - at) / d), 20 + i * 9);
        font(c, S, 400, HAND); const nw = c.measureText(num).width;
        last = { x: x + nw, w: w - nw, base }; at += d + 0.2;
      });
      if (last) clChalkRing(c, last.x + last.w / 2, last.base - S * 0.26, last.w / 2 + S * 0.32, S * 0.5, S * 0.05, (t - at + 0.05) / 0.6, sp);
    }
    if (A.hasMask) A.drawPerson(); else clWindow(A);
  }
});

/* ---------- 2. 발표 화면 ---------- */
// 슬라이드 자리: 머리 위에 통째로(세로 화면) · 크게 뒤에 깔고 글은 얼굴 옆 넓은 쪽 칸(가로·정사각)
// 돌려주는 것: 슬라이드 판 · 작은 글(k) · 제목 칸(t, 줄 수 tl) · 글머리 칸(b, 아래 끝 bmax) · 쪽 번호(p)
function clSlideLay(A) {
  const { W, H, u, f } = A, m = u * 0.045, avail = clTop(f) - m * 1.9;
  let w = W - m * 2, h = w * 9 / 16;
  if (h > avail) { h = avail; w = h * 16 / 9; }
  if (clPick(A, 'slides', [h / (u * 0.34), 1]) === 0) {   // 세로 화면: 머리 위에 슬라이드 통째로
    const sx = (W - w) / 2, sy = m * 1.25, pad = h * 0.08, ks = Math.max(u * 0.026, h * 0.05), top = sy + pad + ks * 0.8;
    return { sx, sy, sw: w, sh: h, ks, kx: sx + pad, ky: top, kw: w * 0.6, ts: h * 0.12, tx: sx + pad, tw: w - pad * 2, tl: 1, bs: Math.max(u * 0.028, h * 0.074), bx: sx + pad, by: 0, bw: w - pad * 2, bmax: sy + h - pad * 0.6, px: sx + w - pad, py: top, pr: 1 };
  }
  // 가로·정사각: 큰 슬라이드를 뒤에 깔고, 사람(발표자) 양옆을 제목 칸 · 글머리 칸으로
  const sw = Math.min(W - m * 2.6, (H - m * 2.8) * 16 / 9), sh = Math.min(sw * 9 / 16, H - m * 2.8), sx = (W - sw) / 2, sy = m * 1.1, pad = Math.min(sh * 0.08, u * 0.055);
  const g = f.r * 1.55, a0 = sx + pad, a1 = Math.min(f.x - g, sx + sw - pad), b0 = Math.max(f.x + g, sx + pad), b1 = sx + sw - pad, ks = u * 0.026, top = sy + pad + ks * 0.8;
  const bmax = Math.min(sy + sh - pad, f.y + f.r * 1.3);
  if (a1 - a0 >= u * 0.17 && b1 - b0 >= u * 0.17)
    return { two: 1, sx, sy, sw, sh, ks, kx: a0, ky: top, kw: a1 - a0, ts: u * 0.072, tx: a0, tw: a1 - a0, tl: 3, bs: clamp((b1 - b0) / 10, u * 0.027, u * 0.034), bx: b0, by: top + ks * 0.6 + u * 0.03, bw: b1 - b0, bmax, px: a0, py: sy + sh - pad, pr: 0 };
  const sd = clSide(A, 1.55, 'slides'), cw = Math.max(u * 0.14, sd.right ? b1 - b0 : a1 - a0), cx = sd.right ? Math.min(b0, b1 - cw) : a0;
  return { sx, sy, sw, sh, ks, kx: cx, ky: top, kw: cw, ts: u * 0.058, tx: cx, tw: cw, tl: 2, bs: clamp(cw / 10, u * 0.026, u * 0.03), bx: cx, by: 0, bw: cw, bmax, px: sd.right ? a0 : b1, py: top, pr: sd.right ? 0 : 1 };
}
// 제목을 칸에 맞춤: 줄 수(tl) 안에 들 때까지 글자를 줄임
function clFitLines(c, s, w, size, tl, weight) {
  let ls = [];
  for (let i = 0; i < 6; i++) { font(c, size, weight); ls = clWrap(c, s, w); if (ls.length <= tl && ls.every(l => c.measureText(l).width <= w)) break; size *= 0.9; }
  return { ls: ls.slice(0, tl), size };
}
add({
  id: 'slides', ko: '발표 화면', cat: 'class', depth: true, cue: true, thumbT: 6.5,
  desc: '사람 뒤가 어두운 발표장의 흰 슬라이드가 되고, 말을 시작할 때마다 글머리가 한 줄씩 떠요',
  fields: [
    { k: 'KICKER', ko: '위 작은 글', v: '과학 · 모둠 발표' },
    { k: 'TITLE', ko: '슬라이드 제목', v: '흐르는 물이 만든 땅' },
    { k: 'BULLETS', ko: '글머리 (말할 때마다 한 줄)', v: ['상류는 경사가 급하고 물살이 빨라요', '중류에서는 강이 구불구불 흘러요', '하류에는 모래와 흙이 쌓여요', '그래서 넓은 들판이 생겨요'], list: true },
    { k: 'PAGE', ko: '쪽 번호', v: '4' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const t = A.t, k = ease(t / 0.5), L = clSlideLay(A);
    // 어두운 발표장 + 슬라이드에서 번지는 빛
    c.save(); c.globalAlpha = k;
    c.fillStyle = '#131418'; c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(L.sx + L.sw / 2, L.sy + L.sh * 0.6, L.sh * 0.2, L.sx + L.sw / 2, L.sy + L.sh * 0.6, Math.max(W, H) * 0.75);
    g.addColorStop(0, 'rgba(70,82,110,.34)'); g.addColorStop(1, 'rgba(70,82,110,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.restore();
    c.save();
    if (enter(c, A, 0.05, L.sx + L.sw / 2, L.sy + L.sh / 2, 0.015)) {
      // 슬라이드 둘레 빛: 작은 흐린 판 한 장을 늘려 씀 (큰 shadowBlur보다 가벼움)
      const glow = clKeep('cl|glow', () => { const g2 = mk(96, 64), x = g2.getContext('2d'); x.filter = 'blur(5px)'; x.fillStyle = 'rgba(190,205,240,.34)'; x.fillRect(16, 16, 64, 32); return g2; });
      c.drawImage(glow, L.sx - L.sw * 0.25, L.sy - L.sh * 0.5, L.sw * 1.5, L.sh * 2);
      rr(c, L.sx, L.sy, L.sw, L.sh, u * 0.008); c.fillStyle = '#fbfbfc'; c.fill();
      const bul = A.list(F.BULLETS).slice(0, 5), n = bul.length, ck = A.checks(n), shown = ck.filter(x => t >= x).length;
      // 쪽 번호
      const pg = String(F.PAGE || '').trim();
      if (pg) {
        const pn = /^\d+$/.test(pg) ? pg.padStart(2, '0') : pg, pf = clHan(pn) ? SANS : MONO;
        text(c, pn, L.px, L.py, { size: L.ks, weight: 500, fam: pf, color: '#8e8e93', align: L.pr ? 'right' : 'left' });
        font(c, L.ks, 500, pf); const pw = c.measureText(pn).width;
        c.fillStyle = P; c.fillRect(L.pr ? L.px - pw - u * 0.018 : L.px + pw + u * 0.01, L.py - L.ks * 0.42, u * 0.008, u * 0.008);
      }
      // 작은 글 · 제목 · 포인트 막대
      const ea = ease((t - 0.25) / 0.5);
      c.save(); c.globalAlpha *= ea;
      text(c, F.KICKER, L.kx, L.ky, { size: L.ks, weight: 700, color: P, max: L.kw });
      const T = clFitLines(c, F.TITLE, L.tw, L.ts, L.tl, 800), ty = L.ky + L.ks * 0.5 + T.size * 1.12;
      T.ls.forEach((s, i) => text(c, s, L.tx, ty + i * T.size * 1.18 + (1 - ea) * u * 0.01, { size: T.size, weight: 800, color: '#111114', max: L.tw }));
      const bar = ty + (T.ls.length - 1) * T.size * 1.18 + T.size * 0.42;
      c.fillStyle = P; c.fillRect(L.tx, bar, Math.min(L.tw, u * 0.06) * ease((t - 0.45) / 0.5), Math.max(2, u * 0.004));
      c.restore();
      // 글머리: 칸이 모자라면 앞 줄부터 위로 밀려 사라짐
      const y0 = (L.by || bar + L.bs * 0.6) + L.bs * 0.95, lh = L.bs * 1.3, gap = L.bs * 0.62, mx = L.bs * 0.95;
      font(c, L.bs, 500);
      const lsA = bul.map(s => clWrap(c, s, L.bw - mx)), hs = lsA.map(ls => (ls.length - 1) * lh + L.bs + gap), room = L.bmax - y0 + L.bs + gap;
      const offAt = k => { let tot = 0, o = 0; for (let i = 0; i < k; i++) tot += hs[i]; for (let i = 0; i < k - 1 && tot - o > room; i++) o += hs[i]; return o; };
      const off = shown ? lerp(offAt(shown - 1), offAt(shown), easeIO((t - ck[shown - 1]) / 0.45)) : 0;
      c.save(); c.beginPath(); c.rect(L.sx, y0 - L.bs * 1.1, L.sw, L.bmax - y0 + L.bs * 1.5); c.clip();
      let yy = y0 - off;
      bul.forEach((s, i) => {
        const ls = lsA[i], e = ease((t - ck[i]) / 0.45) * clamp((yy - y0 + L.bs * 0.9) / L.bs);
        if (e > 0) {
          const now = i === shown - 1;
          c.save(); c.globalAlpha *= e;
          const dx = (1 - ease((t - ck[i]) / 0.45)) * u * 0.025;
          rr(c, L.bx + dx, yy - L.bs * 0.5, L.bs * 0.36, L.bs * 0.36, L.bs * 0.06); c.fillStyle = now ? P : '#c7c7cc'; c.fill();
          ls.forEach((ln, j) => text(c, ln, L.bx + mx + dx, yy + j * lh, { size: L.bs, weight: now ? 600 : 500, color: now ? '#111114' : '#55555b', max: L.bw - mx }));
          c.restore();
        }
        yy += hs[i];
      });
      c.restore();
      // 아래 진행 줄
      const py = L.sy + L.sh - Math.max(2, u * 0.004), pw = L.sw * (n ? shown / n : 0) * ea;
      c.fillStyle = '#e4e4e9'; c.fillRect(L.sx + u * 0.008, py, L.sw - u * 0.016, Math.max(2, u * 0.003));
      c.fillStyle = P; c.fillRect(L.sx + u * 0.008, py, Math.max(0, pw - u * 0.016), Math.max(2, u * 0.003));
    }
    c.restore();
    if (A.hasMask) A.drawPerson(); else clWindow(A);
  }
});

/* ---------- 3. 역사 연표 ---------- */
// 연표 자리: 머리 위에 가로로 길게(세로 화면) · 얼굴 높이에서 머리 뒤를 지나며 사건은 양옆 빈 곳에(가로·정사각)
function clHistLay(A, n) {
  const { W, u, f } = A, m = u * 0.05, g = u * 0.018;
  let ch = u * 0.112, st = u * 0.045;
  const yz0 = m + u * 0.065, yz1 = clTop(f) - u * 0.01, need = (ch + st) * 2 + u * 0.01;
  if (clPick(A, 'hist', [(yz1 - yz0) / need, 1]) === 0 || n < 2) {
    const k = clamp((yz1 - yz0) / need, 1, 1.28); ch *= k; st *= k;   // 머리 위가 넉넉하면 카드도 크게
    const Wz = W - m * 2, cw = Math.min(u * 0.27 * k, n > 1 ? (2 * Wz - g * (n - 1)) / (n + 1) : Wz);
    const xs = [], sp = n > 1 ? (Wz - cw) / (n - 1) : 0;
    for (let i = 0; i < n; i++) xs.push(n > 1 ? m + cw / 2 + sp * i : W / 2);
    return { y: (yz0 + yz1) / 2, x0: m, x1: W - m, xs, segs: xs.map(() => [m, W - m]), cws: xs.map(() => cw), cramp: xs.map(() => false), ch, st, k };
  }
  const gap = f.r * 1.55, lo = [m, f.x - gap], hi = [f.x + gap, W - m];
  const wl = Math.max(0, lo[1] - lo[0]), wr = Math.max(0, hi[1] - hi[0]);
  let nl = Math.round(n * wl / Math.max(1, wl + wr)); nl = clamp(nl, wl > u * 0.1 ? 1 : 0, wr > u * 0.1 ? n - 1 : n);
  const nr = n - nl, cap = (w, k) => k <= 1 ? w : (2 * w - g * (k - 1)) / (k + 1);
  // 칸이 좁아 같은 쪽 카드가 겹칠 곳(cramp)은 지금 사건 카드와 다음 카드만 보여 줌
  const cr = [nl > 1 && cap(wl, nl) < u * 0.1, nr > 1 && cap(wr, nr) < u * 0.1];
  const cw0 = Math.max(u * 0.1, Math.min(u * 0.27, nl && !cr[0] ? cap(wl, nl) : 1e9, nr && !cr[1] ? cap(wr, nr) : 1e9));
  const xs = [], segs = [], cws = [], cramp = [];
  const put = (s, k, crp) => {
    const cw = crp ? Math.min(u * 0.24, s[1] - s[0]) : cw0, sp = k > 1 ? (s[1] - s[0] - cw) / (k - 1) : 0;
    for (let i = 0; i < k; i++) { xs.push(k > 1 ? s[0] + cw / 2 + sp * i : (s[0] + s[1]) / 2); segs.push(s); cws.push(cw); cramp.push(crp); }
  };
  put(lo, nl, cr[0]); put(hi, nr, cr[1]);
  return { y: f.y - f.r * 0.25, x0: m, x1: W - m, xs, segs, cws, cramp, ch, st, k: 1 };
}
add({
  id: 'history', ko: '역사 연표', cat: 'class', depth: true, cue: true, thumbT: 5.2,
  desc: '사람 뒤 벽이 어두워지며 가로 연표가 그려지고, 말을 시작할 때마다 표시가 다음 사건으로 옮겨 가요',
  fields: [
    { k: 'TITLE', ko: '연표 제목', v: '우리 역사 연표 · 예시' },
    { k: 'YEARS', ko: '연도', v: ['기원전 2333년', '676년', '918년', '1446년', '1592년'], list: true },
    { k: 'EVENTS', ko: '사건 (연도와 같은 차례로)', v: ['고조선 건국', '신라 삼국 통일', '고려 건국', '훈민정음 반포', '임진왜란'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const t = A.t, k = ease(t / 0.6), ev = A.list(F.EVENTS).slice(0, 6), yr = Array.isArray(F.YEARS) ? F.YEARS.map(s => String(s || '').trim()) : [];
    // 벽: 남색으로 가라앉힘
    c.save(); c.globalAlpha = k;
    c.fillStyle = 'rgba(13,19,36,.76)'; c.fillRect(0, 0, W, H);
    const vg = c.createLinearGradient(0, 0, 0, H); vg.addColorStop(0, 'rgba(31,52,96,.28)'); vg.addColorStop(1, 'rgba(5,8,16,.3)');
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    c.restore();
    if (F.TITLE) {
      c.save(); c.globalAlpha *= ease((t - 0.2) / 0.5);
      const m = u * 0.05; c.fillStyle = P; c.fillRect(m, m + u * 0.002, u * 0.022, Math.max(2, u * 0.004));
      text(c, F.TITLE, m, m + u * 0.045, { size: u * 0.03, weight: 700, color: 'rgba(255,255,255,.92)', max: W * 0.6 });
      c.restore();
    }
    const n = ev.length;
    if (n) {
      const L = clHistLay(A, n), y = L.y, ck = A.checks(n), act = ck.filter(x => t >= x).length - 1;
      // 표시 자리: 앞 사건 → 지금 사건으로 미끄러짐
      const xAt = i => i < 0 ? L.x0 : L.xs[i];
      const mvk = act >= 0 ? easeIO((t - ck[act]) / 0.75) : 1, mx = lerp(xAt(act - 1), xAt(act), mvk);
      const pl = easeIO((t - 0.1) / 1.0), lx = lerp(L.x0, L.x1, pl), lw = Math.max(1, u * 0.0028);
      // 선: 지나온 몫은 진하게, 남은 몫은 옅게 + 연도 눈금
      c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(L.x0, y - lw / 2, lx - L.x0, lw);
      c.fillStyle = 'rgba(255,255,255,.92)'; c.fillRect(L.x0, y - lw, Math.max(0, Math.min(mx, lx) - L.x0), lw * 2);
      const step = u * 0.022;
      c.fillStyle = 'rgba(255,255,255,.26)';
      for (let x = L.x0 + step, j = 1; x < lx; x += step, j++) { const hh = j % 5 ? u * 0.007 : u * 0.014; c.fillRect(x - 0.5, y + lw, Math.max(1, u * 0.0014), hh); }
      // 사건 카드
      const vis = (i, a) => !L.cramp[i] || i === Math.max(0, a) || i === a + 1, dA = act >= 0 ? t - ck[act] : 9;
      ev.forEach((s, i) => {
        const ex = L.xs[i], cw = L.cws[i];
        let e = ease((t - 0.45 - i * 0.12) / 0.5);
        if (L.cramp[i]) e *= vis(i, act) ? (vis(i, act - 1) ? 1 : ease(dA / 0.4)) : (vis(i, act - 1) ? 1 - ease(dA / 0.3) : 0);
        const up = i % 2 === 0, seg = L.segs[i], cxm = clamp(ex, seg[0] + cw / 2, seg[1] - cw / 2);
        const on = i === act, past = i < act, sk = on ? spring((t - ck[i]) * 1.1) : 0;
        if (e <= 0) {   // 카드 없이 점만
          if (pl * (L.x1 - L.x0) + L.x0 < ex) return;
          c.beginPath(); c.arc(ex, y, u * 0.0075, 0, Math.PI * 2);
          if (past) { c.fillStyle = '#ffffff'; c.fill(); } else { c.fillStyle = '#121a2e'; c.fill(); c.lineWidth = Math.max(1, u * 0.0022); c.strokeStyle = 'rgba(255,255,255,.55)'; c.stroke(); }
          return;
        }
        const ch = L.ch, cy0 = up ? y - L.st - ch : y + L.st;
        c.save(); c.globalAlpha *= e; c.translate(0, (1 - e) * (up ? 1 : -1) * u * 0.02);
        // 줄기 + 점
        c.fillStyle = on ? P : 'rgba(255,255,255,.32)';
        c.fillRect(ex - Math.max(1, u * 0.0014) / 2, up ? cy0 + ch : y, Math.max(1, u * 0.0014), L.st);
        c.beginPath(); c.arc(ex, y, u * 0.0075, 0, Math.PI * 2);
        if (past || on) { c.fillStyle = on ? P : '#ffffff'; c.fill(); } else { c.fillStyle = '#121a2e'; c.fill(); c.lineWidth = Math.max(1, u * 0.0022); c.strokeStyle = 'rgba(255,255,255,.55)'; c.stroke(); }
        // 카드
        const s2 = 1 + 0.05 * sk, ccx = cxm, ccy = cy0 + ch / 2;
        c.translate(ccx, ccy); c.scale(s2, s2); c.translate(-ccx, -ccy);
        const x0 = cxm - cw / 2, r = u * 0.012, pd = u * 0.016 * L.k;
        if (on) {
          c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = u * 0.03; c.shadowOffsetY = u * 0.008;
          rr(c, x0, cy0, cw, ch, r); c.fillStyle = '#ffffff'; c.fill(); c.restore();
          c.save(); rr(c, x0, cy0, cw, ch, r); c.clip(); c.fillStyle = P; c.fillRect(x0, cy0, cw, Math.max(3, u * 0.006)); c.restore();
        } else {
          rr(c, x0, cy0, cw, ch, r); c.fillStyle = past ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.06)'; c.fill();
          c.lineWidth = Math.max(1, u * 0.0016); c.strokeStyle = 'rgba(255,255,255,.22)'; c.stroke();
        }
        const yv = yr[i] || '';
        text(c, yv, x0 + pd, cy0 + pd + u * 0.024 * L.k, { size: u * 0.026 * L.k, weight: 600, fam: clHan(yv) ? SANS : MONO, color: on ? P : 'rgba(255,255,255,.62)', max: cw - pd * 2 });
        text(c, s, x0 + pd, cy0 + ch - pd - u * 0.002, { size: u * 0.03 * L.k, weight: on ? 800 : 600, color: on ? '#14203d' : past ? 'rgba(255,255,255,.8)' : 'rgba(255,255,255,.9)', max: cw - pd * 2 });
        c.restore();
      });
      // 지금 표시: 포인트 점 + 천천히 숨쉬는 고리
      if (pl > 0.05) {
        const br = 0.5 + 0.5 * Math.sin(t * 2.4);
        c.save(); c.globalAlpha *= ease((t - 0.3) / 0.4);
        c.beginPath(); c.arc(mx, y, u * (0.022 + 0.006 * br), 0, Math.PI * 2); c.fillStyle = rgba(P, 0.18 + 0.1 * (1 - br)); c.fill();
        dot(c, mx, y, u * 0.013, '#ffffff'); dot(c, mx, y, u * 0.0085, P);
        c.restore();
      }
    }
    if (A.hasMask) A.drawPerson(); else clWindow(A);
  }
});

/* ---------- 4. 실험 관찰 ---------- */
// 값이 굴러 오름: '98.4°C' 소수 자리 그대로, '06:30' 은 초시계처럼 세고 다 세면 계속 감
function clVal(s, k, live) {
  s = String(s || '');
  let m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (m) { const v = Math.floor((+m[1] * 60 + +m[2]) * clamp(k) + Math.max(0, live)); return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); }
  m = /^(\D*?)(\d+(?:\.\d+)?)(.*)$/.exec(s);
  if (!m) return s;
  const dec = (m[2].split('.')[1] || '').length;
  return m[1] + (parseFloat(m[2]) * clamp(k)).toFixed(dec) + m[3];
}
// 화면 가장자리 모눈 눈금 + 네 모서리 꺾쇠
function clRuler(c, A, e) {
  const { W, H, u } = A, st = u * 0.025, len = u * 0.008, big = u * 0.018, b = u * 0.018;
  const path = () => {
    c.beginPath();
    for (let x = b + st, j = 1; x < (W - b) * e; x += st, j++) { const l = j % 4 ? len : big; c.moveTo(x, 0); c.lineTo(x, l); c.moveTo(x, H); c.lineTo(x, H - l); }
    for (let y = b + st, j = 1; y < (H - b) * e; y += st, j++) { const l = j % 4 ? len : big; c.moveTo(0, y); c.lineTo(l, y); c.moveTo(W, y); c.lineTo(W - l, y); }
    const q = u * 0.04, o = u * 0.024;
    [[o, o, 1, 1], [W - o, o, -1, 1], [o, H - o, 1, -1], [W - o, H - o, -1, -1]].forEach(([x, y, sx, sy]) => { c.moveTo(x, y + sy * q); c.lineTo(x, y); c.lineTo(x + sx * q, y); });
  };
  c.save(); c.lineCap = 'square';
  path(); c.lineWidth = Math.max(2, u * 0.004); c.strokeStyle = 'rgba(0,0,0,.18)'; c.stroke();
  path(); c.lineWidth = Math.max(1, u * 0.0018); c.strokeStyle = 'rgba(255,255,255,.72)'; c.stroke();
  c.restore();
}
// 관찰 패널 자리: 얼굴 옆(세로로 쌓기) · 머리 위(값 왼쪽, 그래프 오른쪽) 중 더 크게 들어가는 곳
function clLabLay(A, n) {
  const { W, H, u, f } = A, m = u * 0.06;
  const head = u * 0.08, row = u * 0.066, gH = u * 0.17, pad = u * 0.028;
  const cW = u * 0.42, cH = head + n * row + u * 0.02 + gH + pad;
  const rW = Math.min(u * 0.9, W - m * 2), rH = head + Math.max(n * row, gH) + pad;
  const y0 = u * 0.12, sd = clSide(A, 1.4, 'lab'), top = clTop(f) - u * 0.01 - y0;   // y0: 왼쪽 위 '관찰 일지' 이름표 아래부터
  const sS = Math.min(1, sd.w / cW, (H - y0 - m) / cH), sT = Math.min(1.2, top / rH);
  if (clPick(A, 'lab', [sS * 1.02, sT]) === 0) {
    const w = cW * sS, h = cH * sS, x = sd.right ? sd.x0 + (sd.w - w) * 0.3 : sd.x1 - w - (sd.w - w) * 0.3;
    return { col: 1, x, y: clamp(f.y - h * 0.42, y0, H - m - h), w, h, s: sS };
  }
  const s = Math.max(0.55, sT), w = Math.min(W - m * 2, rW * Math.max(1, s)), h = rH * s;
  return { col: 0, x: (W - w) / 2, y: y0 + Math.max(0, (top - h) * 0.4), w, h, s };
}
add({
  id: 'lab', ko: '실험 관찰', cat: 'class', thumbT: 4.2,
  desc: '화면 가장자리에 눈금이 서고, 얼굴 옆 관찰 기록판의 온도·시간 숫자가 오르며 작은 그래프가 그려져요',
  fields: [
    { k: 'TITLE', ko: '실험 이름', v: '물을 끓이며 온도 재기' },
    { k: 'ITEMS', ko: '관찰 값 (이름|값, 첫 줄이 그래프)', v: ['온도|98.4°C', '시간|06:30', '물의 모습|거품이 많아요'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const t = A.t, items = A.list(F.ITEMS).slice(0, 4).map(s => { const p = s.split('|'); return { k: (p[0] || '').trim(), v: (p.slice(1).join('|') || '').trim() }; }), n = items.length;
    // 가장자리 눈금 + 왼쪽 위 이름표
    const re = easeIO(t / 1.1);
    c.save(); c.globalAlpha *= ease(t / 0.4); clRuler(c, A, re); c.restore();
    c.save(); c.globalAlpha *= ease((t - 0.3) / 0.5);
    const lm = u * 0.075;
    c.fillStyle = P; c.fillRect(lm, lm - u * 0.019, u * 0.012, u * 0.012);
    c.save(); c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = u * 0.01;
    text(c, '관찰 일지 · 예시', lm + u * 0.022, lm - u * 0.004, { size: u * 0.026, weight: 700, color: '#ffffff' });
    c.restore(); c.restore();
    const L = clLabLay(A, Math.max(1, n)), s = L.s, hi = mix(P, '#ffffff', 0.45);
    c.save();
    if (enter(c, A, 0.15, L.x + L.w / 2, L.y + L.h / 2)) {
      const { x, y, w, h } = L, pd = u * 0.028 * s, fs = v => Math.max(u * 0.024, v * s);
      glass(A, x, y, w, h, u * 0.012, true, 'rgba(4,8,18,.25)');
      // 모서리 꺾쇠
      const q = u * 0.022;
      c.beginPath(); [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]].forEach(([px, py, sx, sy]) => { c.moveTo(px, py + sy * q); c.lineTo(px, py); c.lineTo(px + sx * q, py); });
      c.lineWidth = Math.max(2, u * 0.004); c.strokeStyle = hi; c.stroke();
      // 머리줄: 실험 이름 + 기록 중
      const hy = y + pd + u * 0.03 * s;
      const rec = '기록 중'; font(c, fs(0.024), 600); const rw = c.measureText(rec).width;
      text(c, F.TITLE, x + pd, hy, { size: fs(0.03), weight: 700, color: '#ffffff', max: w - pd * 3 - rw - u * 0.02 });
      dot(c, x + w - pd - rw - u * 0.016, hy - fs(0.024) * 0.36, u * 0.0075, `rgba(238,59,59,${(0.55 + 0.45 * Math.sin(t * 2.2)).toFixed(3)})`);
      text(c, rec, x + w - pd, hy, { size: fs(0.024), weight: 600, color: 'rgba(255,255,255,.6)', align: 'right' });
      const hb = y + u * 0.08 * s;
      c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(x + pd, hb, w - pd * 2, Math.max(1, u * 0.0016));
      // 값 줄
      const vx0 = x + pd, vx1 = L.col ? x + w - pd : x + w * 0.46 - pd, rh = u * 0.066 * s;
      items.forEach((it, i) => {
        const ry = hb + rh * (i + 0.62), e = ease((t - 0.4 - i * 0.12) / 0.4);
        if (e <= 0) return;
        c.save(); c.globalAlpha *= e;
        if (i) { c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(vx0, ry - rh * 0.62, vx1 - vx0, Math.max(1, u * 0.0014)); }
        text(c, it.k, vx0, ry, { size: fs(0.026), weight: 500, color: 'rgba(255,255,255,.6)', base: 'middle', max: (vx1 - vx0) * 0.42 });
        const st0 = 0.45 + i * 0.12, d = 1.5, vs = clVal(it.v, easeIO((t - st0) / d), t - st0 - d), han = clHan(vs);
        text(c, vs, vx1, ry, { size: fs(han ? 0.03 : 0.042), weight: han ? 700 : 600, fam: han ? SANS : MONO, color: '#ffffff', align: 'right', base: 'middle', max: (vx1 - vx0) * 0.56 });
        c.restore();
      });
      // 그래프: 첫 값이 오르는 곡선 (끓는점 근처에서 눕기)
      const gx0 = L.col ? x + pd : x + w * 0.5, gx1 = x + w - pd, gy0 = L.col ? hb + rh * n + u * 0.05 * s : hb + u * 0.05 * s, gy1 = y + h - pd;
      const e2 = ease((t - 0.6) / 0.4);
      if (e2 > 0 && gy1 - gy0 > u * 0.04) {
        c.save(); c.globalAlpha *= e2;
        const cap = items[0] ? `${items[0].k} 변화` : '변화';
        text(c, cap, gx0, gy0 - u * 0.012 * s, { size: fs(0.026), weight: 500, color: 'rgba(255,255,255,.6)', max: gx1 - gx0 });
        c.fillStyle = 'rgba(255,255,255,.08)';
        for (let j = 1; j < 4; j++) c.fillRect(gx0, gy0 + (gy1 - gy0) * j / 4, gx1 - gx0, Math.max(1, u * 0.0012));
        for (let j = 1; j < 6; j++) c.fillRect(gx0 + (gx1 - gx0) * j / 6, gy0, Math.max(1, u * 0.0012), gy1 - gy0);
        c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(gx0, gy1, gx1 - gx0, Math.max(1, u * 0.0018)); c.fillRect(gx0, gy0, Math.max(1, u * 0.0018), gy1 - gy0);
        const N = 48, pr = easeIO((t - 0.7) / 2.4), K = 3.4, yv = q => 0.18 + 0.72 * (1 - Math.exp(-K * q)) / (1 - Math.exp(-K)) + (rnd(Math.round(q * N) + 5) - 0.5) * 0.018;
        const P2 = q => [gx0 + (gx1 - gx0) * q, gy1 - (gy1 - gy0) * yv(q)];
        if (pr > 0) {
          const m2 = Math.max(1, Math.round(N * pr));
          c.beginPath(); c.moveTo(gx0, gy1);
          for (let j = 0; j <= m2; j++) { const p = P2(j / N * pr / (m2 / N)); c.lineTo(p[0], p[1]); }
          const ep = P2(pr); c.lineTo(ep[0], gy1); c.closePath();
          const gf = c.createLinearGradient(0, gy0, 0, gy1); gf.addColorStop(0, rgba(P, 0.38)); gf.addColorStop(1, rgba(P, 0));
          c.fillStyle = gf; c.fill();
          c.beginPath();
          for (let j = 0; j <= m2; j++) { const p = P2(j / N * pr / (m2 / N)); j ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }
          c.lineWidth = Math.max(2, u * 0.004); c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = hi; c.stroke();
          const br = pr >= 1 ? 0.5 + 0.5 * Math.sin((t - 3.1) * 2.2) : 0;
          if (pr >= 1) { c.beginPath(); c.arc(ep[0], ep[1], u * (0.013 + 0.007 * br), 0, Math.PI * 2); c.fillStyle = rgba(P, 0.22 * (1 - br) + 0.08); c.fill(); }
          dot(c, ep[0], ep[1], u * 0.0085, '#ffffff'); dot(c, ep[0], ep[1], u * 0.005, P);
        }
        c.restore();
      }
    }
    c.restore();
  }
});

/* ---------- 5. 수식 쓰기 ---------- */
// 수식 낱조각: 분수 a/b · 기호 = + − × ÷ : · 글
function clMathTok(s) {
  const out = [], re = /(\d+)\s*\/\s*(\d+)|([=+×÷*\-−:\/])|(\s+)|([^\s=+×÷*\-−:\/]+)/g; let m;
  while ((m = re.exec(String(s || '')))) {
    if (m[1]) out.push({ k: 'frac', a: m[1], b: m[2] });
    else if (m[3]) out.push({ k: 'op', s: m[3] === '*' ? '×' : m[3] === '-' ? '−' : m[3] });
    else if (m[4]) out.push({ k: 'sp' });
    else out.push({ k: 'txt', s: m[5] });
  }
  return out;
}
// 손글씨 글꼴 치수 (크기 1 기준): 숫자 높이 dr · 분수 숫자 높이 fr · 한글 높이 hr
const clFR = 0.9;
function clHandM(c) {
  font(c, 100, 400, HAND);
  const m0 = c.measureText('0'), mh = c.measureText('가');
  const dr = clamp((m0.actualBoundingBoxAscent || 55) / 100, 0.3, 0.9), hr = clamp((mh.actualBoundingBoxAscent || 60) / 100, 0.3, 1);
  return { dr, fr: dr * clFR, hr };
}
// 줄 위·아래 높이 (크기 1 기준)
const clMathUD = (M, hasF) => hasF ? { up: M.dr * 0.5 + 0.12 + M.fr + 0.1, dn: 0.12 + M.fr - M.dr * 0.5 + 0.16 } : { up: Math.max(M.dr, M.hr) + 0.14, dn: 0.22 };
// 낱조각 너비 (글자 크기 S)
function clMathW(c, tk, S) {
  if (tk.k === 'sp') return S * 0.2;
  if (tk.k === 'op') return S * 0.58;
  if (tk.k === 'frac') { font(c, S * clFR, 400, HAND); return Math.max(c.measureText(tk.a).width, c.measureText(tk.b).width) + S * 0.3; }
  font(c, S, 400, HAND); return c.measureText(tk.s).width + S * 0.04;
}
// 한 줄 수식을 판에 그림 (흰 손글씨 + 옅은 그림자). 답 자리(= 뒤 조각들)의 테두리를 함께 돌려줌
function clMathLine(c, s, S, isAns, M) {
  const tks = clMathTok(s), hasF = tks.some(q => q.k === 'frac'), UD = clMathUD(M, hasF), up = UD.up * S, dn = UD.dn * S, pad = S * 0.3;
  const ws = tks.map(q => clMathW(c, q, S)), tot = ws.reduce((a, b) => a + b, 0);
  const key = `cl|mw|${s}|${Math.round(S)}|${isAns ? 1 : 0}|${clFontOk(HAND, s)}`;
  return clKeep(key, () => {
    const cv = mk(tot + pad * 2, up + dn + pad * 2), x = cv.getContext('2d'), base = pad + up, D = M.dr * S, Df = M.fr * S;
    x.shadowColor = 'rgba(0,0,0,.42)'; x.shadowBlur = S * 0.09; x.shadowOffsetY = S * 0.025;
    x.fillStyle = '#ffffff'; x.strokeStyle = '#ffffff'; x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = S * 0.05;
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    const mid = base - D * 0.5, ln = (a, b, c2, d) => { x.beginPath(); x.moveTo(a, b); x.lineTo(c2, d); x.stroke(); };
    let px = pad, ab = null, seenEq = false;
    tks.forEach((q, i) => {
      const w = ws[i], cx = px + w / 2, wob = (rnd(i * 13 + s.length) - 0.5) * S * 0.04;
      let t0 = base - Math.max(D, M.hr * S) - S * 0.06, t1 = base + S * 0.06;
      if (q.k === 'frac') {
        font(x, S * clFR, 400, HAND);
        x.fillText(q.a, cx, mid - S * 0.12);
        ln(px + S * 0.1, mid + wob * 0.5, px + w - S * 0.1, mid - wob * 0.5);
        x.fillText(q.b, cx, mid + S * 0.12 + Df);
        t0 = mid - S * 0.12 - Df - S * 0.06; t1 = mid + S * 0.12 + Df + S * 0.06;
      } else if (q.k === 'op') {
        const h = D * 0.42;
        if (q.s === '=') { ln(cx - h, mid - h * 0.42 + wob, cx + h, mid - h * 0.46); ln(cx - h, mid + h * 0.42, cx + h, mid + h * 0.38 - wob); }
        else if (q.s === '+') { ln(cx - h, mid + wob * 0.3, cx + h, mid - wob * 0.3); ln(cx + wob * 0.3, mid - h, cx - wob * 0.3, mid + h); }
        else if (q.s === '−') ln(cx - h, mid + wob * 0.3, cx + h, mid - wob * 0.3);
        else if (q.s === '×') { ln(cx - h * 0.78, mid - h * 0.78, cx + h * 0.78, mid + h * 0.78); ln(cx + h * 0.78, mid - h * 0.78, cx - h * 0.78, mid + h * 0.78); }
        else if (q.s === '÷') { ln(cx - h, mid, cx + h, mid); dot(x, cx, mid - h * 0.62, S * 0.045, '#ffffff'); dot(x, cx, mid + h * 0.62, S * 0.045, '#ffffff'); }
        else if (q.s === ':') { dot(x, cx, mid - h * 0.5, S * 0.045, '#ffffff'); dot(x, cx, mid + h * 0.5, S * 0.045, '#ffffff'); }
        else ln(cx + h * 0.6, mid - h * 1.4, cx - h * 0.6, mid + h * 1.4);
        if (q.s === '=') seenEq = true;
      } else if (q.k === 'txt') { font(x, S, 400, HAND); x.fillText(q.s, cx, base); }
      if (isAns && seenEq && q.k !== 'sp' && !(q.k === 'op' && q.s === '=')) {
        ab = ab ? { x0: ab.x0, x1: px + w, y0: Math.min(ab.y0, t0), y1: Math.max(ab.y1, t1) } : { x0: px, x1: px + w, y0: t0, y1: t1 };
      }
      px += w;
    });
    return { cv, w: tot, pad, up, dn, ab };
  });
}
add({
  id: 'mathwrite', ko: '수식 쓰기', cat: 'class', cue: true, thumbT: 6.6,
  desc: '머리 옆 빈 곳에 손글씨 수식이 말할 때마다 한 줄씩 써지고, 마지막 답에 동그라미가 쳐져요',
  fields: [
    { k: 'LINES', ko: '풀이 줄 (분수는 3/4처럼)', v: ['3/4 + 1/8', '= 6/8 + 1/8'], list: true },
    { k: 'ANSWER', ko: '답', v: '7/8' }
  ],
  draw(A) {
    const { ctx: c, W, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const t = A.t, ans = String(F.ANSWER || '').trim(), rows = A.list(F.LINES).slice(0, 5).map(s => ({ s, a: 0 }));
    if (ans) rows.push({ s: /^[=]/.test(ans) ? ans : '= ' + ans, a: 1 });
    const n = rows.length;
    if (!n) return;
    // 크기 정하기: 크기 1 기준으로 재서 머리 위 / 얼굴 옆 중 크게 들어가는 쪽
    const M = clHandM(c), uds = rows.map(r => clMathUD(M, clMathTok(r.s).some(q => q.k === 'frac')));
    const bw = rows.reduce((a, r) => Math.max(a, clMathTok(r.s).reduce((b, q) => b + clMathW(c, q, 100), 0) / 100), 0.5);
    const gp = 0.16, bh = uds.reduce((a, d) => a + d.up + d.dn, 0) + (n - 1) * gp;
    const m = u * 0.055, sd = clSide(A, 1.45, 'math'), topY1 = clTop(f) - u * 0.01;
    const zS = Math.min(u * 0.15, (sd.w - u * 0.01) / bw, (f.y + f.r * 0.9 - m) / bh), zT = Math.min(u * 0.15, (W - m * 2) / bw, (topY1 - m) / bh);
    const side = clPick(A, 'math', [zS / 0.92, zT]) === 0, S = Math.max(u * 0.05, side ? zS : zT), BW = bw * S, BH = bh * S;
    const bx = side ? (sd.right ? sd.x0 + u * 0.01 : sd.x1 - BW - u * 0.01) : W / 2 - BW / 2;
    const by = side ? clamp(f.y - f.r * 0.3 - BH / 2, m, f.y + f.r * 0.9 - BH) : m + Math.max(0, (topY1 - m - BH) * 0.55);
    const ck = A.checks(n);
    let yy = by, endT = 0, ring = null;
    rows.forEach((r, i) => {
      const Lc = clMathLine(c, r.s, S, r.a, M), base = yy + uds[i].up * S;
      const nch = r.s.replace(/\s/g, '').length, d = clamp(nch * 0.1 + 0.25, 0.5, 1.3), p = clamp((t - ck[i]) / d);
      if (p > 0) {
        const dx = bx - Lc.pad, dy = base - Lc.up - Lc.pad;
        c.save(); clClip(c, bx, dy, Lc.w, dy + Lc.cv.height, p, 40 + i * 7);
        c.drawImage(Lc.cv, dx, dy); c.restore();
        if (r.a && Lc.ab) ring = { x: dx + (Lc.ab.x0 + Lc.ab.x1) / 2, y: dy + (Lc.ab.y0 + Lc.ab.y1) / 2, rx: (Lc.ab.x1 - Lc.ab.x0) / 2 + S * 0.24, ry: (Lc.ab.y1 - Lc.ab.y0) / 2 + S * 0.14 };
      }
      endT = ck[i] + d; yy += (uds[i].up + uds[i].dn + gp) * S;
    });
    // 답 동그라미: 흰 받침선 위에 포인트 색
    const rp = clamp((t - endT - 0.15) / 0.6);
    if (ring && rp > 0) {
      const a0 = -2.3, sw = Math.PI * 2 * 1.08 * rp, N = Math.max(2, Math.ceil(56 * rp));
      const path = () => { c.beginPath(); for (let j = 0; j <= N; j++) { const q = j / N, a = a0 + sw * q, g = 1 + 0.08 * q * rp; const xx = ring.x + Math.cos(a) * ring.rx * g, yv = ring.y + Math.sin(a) * ring.ry * g; j ? c.lineTo(xx, yv) : c.moveTo(xx, yv); } };
      c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
      path(); c.lineWidth = S * 0.11; c.strokeStyle = 'rgba(255,255,255,.55)'; c.stroke();
      path(); c.lineWidth = S * 0.06; c.strokeStyle = P; c.stroke();
      c.restore();
    }
  }
});

/* ---------- 6. 단어 카드 ---------- */
// 카드 자리: 얼굴 옆 넓은 쪽 어깨 높이 · 세로 화면은 얼굴 아래 오른쪽 가슴께 (아래 띠·왼쪽 아래 이름 자막 자리는 비움)
function clCardLay(A) {
  const { W, H, u, f } = A, m = u * 0.05, exH = u * 0.085, sd = clSide(A, 1.4, 'card'), fr = f.r * 1.32, mid = h => clamp(f.y + f.r * 0.2 - h / 2, H * 0.28, H * 0.87 - h - exH);
  let w = u * 0.38;
  if (clPick(A, 'card', [sd.w / (w * 0.9), 1]) === 0) {
    w = Math.max(u * 0.2, Math.min(w, sd.w));
    let x = sd.right ? sd.x0 + (sd.w - w) * 0.35 : sd.x1 - w - (sd.w - w) * 0.35;
    x = sd.right ? Math.max(x, f.x + fr) : Math.min(x, f.x - fr - w);   // 얼굴 원 밖으로
    return { x, y: mid(w * 0.64), w, h: w * 0.64 };
  }
  w = Math.min(w, W - m * 2);
  if (W - m - w >= f.x + fr) return { x: W - m - w, y: mid(w * 0.64), w, h: w * 0.64 };   // 오른쪽 끝이면 얼굴과 안 겹침
  // 얼굴 아래 가슴께: 얼굴 원 아래 ~ 아래 띠 위. 모자라면 카드를 줄이고, 그래도 모자라면 아래 띠 쪽으로 (얼굴을 가리는 것보다 나음)
  const top = f.y + fr, room = H * 0.87 - exH - top;
  if (room < w * 0.64) w = Math.max(u * 0.26, room / 0.64);
  const h = w * 0.64;
  return { x: W - m - w, y: Math.max(top, Math.min(Math.max(f.y + f.r * 1.4, H * 0.28), H - m - h - exH)), w, h };
}
function clCardFace(c, A, L, it, back, idx, n) {
  const { u, P } = A, { x, y, w, h } = L, r = u * 0.022, pd = w * 0.075, num = `${String(idx + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
  c.save(); c.shadowColor = 'rgba(10,16,32,.28)'; c.shadowBlur = u * 0.04; c.shadowOffsetY = u * 0.012;
  rr(c, x, y, w, h, r); c.fillStyle = back ? '#1f3460' : '#ffffff'; c.fill(); c.restore();
  if (!back) {
    rr(c, x + 0.5, y + 0.5, w - 1, h - 1, r); c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,.06)'; c.stroke();
    text(c, 'WORD', x + pd, y + pd + u * 0.02, { size: u * 0.026, weight: 600, fam: MONO, color: P });
    text(c, num, x + w - pd, y + pd + u * 0.02, { size: u * 0.026, weight: 500, fam: MONO, color: '#8e8e93', align: 'right' });
    const fam = clHan(it.en) ? SANS : LATIN_SERIF;
    text(c, it.en, x + w / 2, y + h * 0.66, { size: u * 0.085, weight: 400, fam, color: '#111114', align: 'center', max: w - pd * 2 });
    c.fillStyle = '#e4e4e9'; c.fillRect(x + pd, y + h - pd - u * 0.034, w - pd * 2, Math.max(1, u * 0.0016));
    text(c, '뜻은?', x + pd, y + h - pd, { size: u * 0.026, weight: 600, color: '#8e8e93' });
  } else {
    const fam = clHan(it.en) ? SANS : LATIN_SERIF;
    text(c, it.en, x + pd, y + pd + u * 0.024, { size: u * 0.034, weight: 400, fam, color: 'rgba(255,255,255,.62)', max: w * 0.6 });
    text(c, num, x + w - pd, y + pd + u * 0.02, { size: u * 0.026, weight: 500, fam: MONO, color: 'rgba(255,255,255,.45)', align: 'right' });
    text(c, it.ko, x + w / 2, y + h * 0.64, { size: u * 0.07, weight: 800, color: '#ffffff', align: 'center', max: w - pd * 2 });
    c.fillStyle = mix(P, '#ffffff', 0.3); c.fillRect(x + pd, y + h - pd - u * 0.006, u * 0.05, Math.max(2, u * 0.005));
  }
}
add({
  id: 'wordcard', ko: '단어 카드', cat: 'class', cue: true, layer: true, thumbT: 3.6,
  desc: '어깨 옆 카드가 말할 때마다 뒤집히며 영어 낱말과 뜻이 번갈아 나오고, 아래에 예문 한 줄이 붙어요',
  fields: [
    { k: 'WORDS', ko: '낱말 (영어|뜻|예문)', v: ['harmony|조화|We sing in harmony.', 'courage|용기|It takes courage to try.', 'promise|약속|I always keep my promise.', 'neighbor|이웃|My neighbor is very kind.'], list: true }
  ],
  draw(A) {
    const { ctx: c, u, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const ws = A.list(F.WORDS).slice(0, 12).map(s => { const p = s.split('|').map(x => x.trim()); return { en: p[0] || '', ko: p[1] || '', ex: p[2] || '' }; }), n = ws.length;
    if (!n) return;
    const t = A.t, L = clCardLay(A), fl = A.checks(Math.ceil(t / 0.6) + 2), sN = fl.filter(x => t >= x).length;
    const D = 0.55, dt = sN ? t - fl[sN - 1] : 1, anim = dt < D, th = anim ? Math.PI * easeIO(dt / D) : Math.PI;
    const st = anim && th < Math.PI / 2 ? sN - 1 : sN, wi = Math.floor(st / 2) % n, back = st % 2 === 1;
    const sx = Math.max(0.02, Math.abs(Math.cos(th))), lift = anim ? Math.sin(th) : 0;
    c.save();
    if (enter(c, A, 0, L.x + L.w / 2, L.y + L.h / 2)) {
      const cx = L.x + L.w / 2, cy = L.y + L.h / 2 - lift * u * 0.012;
      c.save(); c.translate(cx, cy); c.scale(sx, 1 + 0.03 * lift); c.translate(-cx, -(L.y + L.h / 2));
      clCardFace(c, A, L, ws[wi], back, wi, n);
      if (lift > 0) { rr(c, L.x, L.y, L.w, L.h, u * 0.022); c.fillStyle = `rgba(10,16,32,${(0.18 * lift).toFixed(3)})`; c.fill(); }
      c.restore();
      // 예문 한 줄: 낱말이 바뀌면 앞 예문은 스르르 사라지고 새 예문이 떠오름
      const wiT = Math.floor(sN / 2) * 2, chT = wiT ? fl[wiT - 1] : 0, dC = t - chT;
      const old = wiT && dC < 0.3, it = ws[(old ? wiT / 2 - 1 : wiT / 2) % n], ee = old ? 1 - ease(dC / 0.25) : ease((dC - (wiT ? 0.3 : 0.35)) / 0.4);
      if (it.ex && ee > 0) {
        const han = clHan(it.ex), fam = han ? SANS : LATIN_SERIF, fz = u * (han ? 0.027 : 0.034), mw = Math.min(A.W - u * 0.1, L.w * 1.3);
        const sz = fitSize(c, it.ex, mw - u * 0.05, fz, han ? 500 : 400, fam), tw = c.measureText(it.ex).width, pw = tw + u * 0.05, ph = sz + u * 0.03;
        const px = clamp(L.x + L.w / 2 - pw / 2, u * 0.03, A.W - u * 0.03 - pw), py = L.y + L.h + u * 0.018;
        c.save(); c.globalAlpha *= ee; c.translate(0, (1 - ee) * u * 0.01);
        glass(A, px, py, pw, ph, ph / 2, true);
        text(c, it.ex, px + pw / 2, py + ph / 2 + sz * 0.05, { size: sz, weight: han ? 500 : 400, fam, color: 'rgba(255,255,255,.94)', align: 'center', base: 'middle' });
        c.restore();
      }
    }
    c.restore();
  }
});
}

/* ==== fx_class2.js ==== */
/* 수업·교과 2: 감정 체크인 · 상장 틀 · 책 표지 · 화면 속 선생님 · 화상 수업 격자 */
{
/* ---------- 묶음 도구 (cl2…) ---------- */
// 얼굴 자리를 천천히 따라감 (되감거나 건너뛰면 바로 맞춤)
const cl2Sm = new Map();
function cl2Face(A, key, tau = 0.6) {
  const k = key + A.W + 'x' + A.H, f = A.f, s = cl2Sm.get(k);
  if (!s || s.fr !== A.frame || A.T < s.T - 1e-6 || A.T - s.T > 0.5) { const n = { x: f.x, y: f.y, r: f.r, T: A.T, fr: A.frame }; cl2Sm.set(k, n); return n; }   // 다른 판(영상)으로 바뀌어도 바로 맞춤
  const a = 1 - Math.exp(-(A.T - s.T) / tau);
  s.x += (f.x - s.x) * a; s.y += (f.y - s.y) * a; s.r += (f.r - s.r) * a; s.T = A.T;
  return s;
}
// 네모가 얼굴 원(반지름 R)에 닿는지
const cl2Hit = (x, y, w, h, f, R) => { const nx = clamp(f.x, x, x + w), ny = clamp(f.y, y, y + h); return (nx - f.x) * (nx - f.x) + (ny - f.y) * (ny - f.y) < R * R; };
// 담아 두기: 같은 머리표(cl2xx|)의 옛 것은 지우고 넣음
function cl2Put(key, v) { const pre = key.slice(0, key.indexOf('|') + 1); for (const k of Array.from(CACHE.keys())) if (typeof k === 'string' && k.startsWith(pre)) CACHE.delete(k); CACHE.set(key, v); return v; }
const cl2LS = (c, v) => { if ('letterSpacing' in c) c.letterSpacing = v; };
const cl2Lum = h => { const a = hex(h); return (0.299 * a[0] + 0.587 * a[1] + 0.114 * a[2]) / 255; };
const cl2Day = () => { const d = new Date(); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
// 원본을 상자(bw×bh)에 담는 값: 얼굴이 (ax, ay) 비율 자리에, 얼굴 반지름이 짧은 변의 fr배쯤. 상자는 늘 꽉 채움
function cl2Fit(A, fc, bw, bh, ax, ay, fr, smax = 1.25) {
  const { W, H } = A, cov = Math.max(bw / W, bh / H);
  const s = Math.max(cov, Math.min(smax, fr * Math.min(bw, bh) / Math.max(1, fc.r)));
  return { s, dx: clamp(bw * ax - fc.x * s, bw - W * s, 0), dy: clamp(bh * ay - fc.y * s, bh - H * s, 0) };
}
// 화면 전체 → 상자로 줄어드는 사이 값 (k: 0 전체 · 1 상자)
const cl2Morph = (A, k, x, y, w, h, F) => ({ x: lerp(0, x, k), y: lerp(0, y, k), w: lerp(A.W, w, k), h: lerp(A.H, h, k), tx: lerp(0, x + F.dx, k), ty: lerp(0, y + F.dy, k), s: lerp(1, F.s, k) });
// 원본에서 상자(x, y, w, h)에 보이는 부분만 옮겨 그림 (원본 전체를 줄여 그리고 잘라 내는 것보다 가벼움)
function cl2Blit(c, A, tx, ty, s, x, y, w, h) {
  const sx = Math.max(0, (x - tx) / s), sy = Math.max(0, (y - ty) / s), ex = Math.min(A.W, (x + w - tx) / s), ey = Math.min(A.H, (y + h - ty) / s);
  if (ex > sx && ey > sy) c.drawImage(A.frame, sx, sy, ex - sx, ey - sy, tx + sx * s, ty + sy * s, (ex - sx) * s, (ey - sy) * s);
}
const cl2Frame = (A, M) => cl2Blit(A.ctx, A, M.tx, M.ty, M.s, M.x, M.y, M.w, M.h);
// 지금 글꼴로 줄 나누기 (띄어쓰기 우선, 너무 긴 낱말은 글자로)
function cl2Wrap(c, s, maxW) {
  const out = []; let line = '';
  for (const w of String(s || '').split(/\s+/).filter(Boolean)) {
    const t = line ? line + ' ' + w : w;
    if (c.measureText(t).width <= maxW) { line = t; continue; }
    if (line) out.push(line);
    if (c.measureText(w).width <= maxW) { line = w; continue; }
    let cur = '';
    for (const ch of Array.from(w)) { if (cur && c.measureText(cur + ch).width > maxW) { out.push(cur); cur = ch; } else cur += ch; }
    line = cur;
  }
  if (line) out.push(line);
  return out;
}
// 문단을 줄 수 안에 맞춤: 글자를 조금씩 줄여 봄 → {size, lines}
function cl2Para(c, s, maxW, size, maxLines, weight, fam, minSize) {
  let lines = [];
  for (let i = 0; i < 10; i++) {
    font(c, size, weight, fam); lines = cl2Wrap(c, s, maxW);
    if (lines.length <= maxLines || size <= minSize) break;
    size = Math.max(minSize, size * 0.92);
  }
  return { size, lines };
}
// 그림자째 한 장으로 담아 두는 작은 판 → {cv, pad} (draw(q)는 pad만큼 옮긴 자리에서 그림)
function cl2Sprite(key, w, h, pad, draw) {
  let s = CACHE.get(key);
  if (!s) { const cv = mk(w + pad * 2, h + pad * 2), q = cv.getContext('2d'); q.translate(pad, pad); draw(q); s = cl2Put(key, { cv, pad }); }
  return s;
}
// 썸네일 묶음 알아보기 (바뀌면 담아 둔 판을 새로)
const cl2Ids = new WeakMap(); let cl2N = 0;
const cl2Id = arr => arr.map(o => { if (!o || typeof o !== 'object') return 0; if (!cl2Ids.has(o)) cl2Ids.set(o, ++cl2N); return cl2Ids.get(o); }).join(',');
// 말소리 크기를 조금 길게 고른 값 0~1 (테두리·고리가 떨리지 않게)
const cl2Talk = A => { let s = 0; for (let i = 0; i < 8; i++) s += A.ampAt(A.t - i * 0.06); return clamp((s / 8 - 0.14) / 0.3); };

/* ---------- 1. 감정 체크인 (무드 미터) ---------- */
// 네 칸: 위(에너지 높음)·아래(낮음) × 왼(기분 나쁨)·오른(좋음)
const CL2Q = [
  { sx: -1, sy: 1, col: '#c8102e' },
  { sx: 1, sy: 1, col: '#1d48c8' },
  { sx: -1, sy: -1, col: '#8e8e93', deep: '#6e6e73' },
  { sx: 1, sy: -1, col: '#2f5d50' }
];
const CL2QL = ['화남·긴장', '신남·설렘', '지침·속상', '편안·차분'];
// 카드 크기 (v: 세로 카드 · h: 가로 카드)
const cl2MDim = (k, U, why) => k === 'v' ? { w: U * 0.43, h: U * (0.58 + (why ? 0.052 : 0)) } : { w: U * 0.7, h: U * 0.412 };
// 자리 후보: [크기, 꼴, 자리] 앞에서부터 맞는 것
const CL2MO = [[1, 'v', 'sA'], [1, 'v', 'sA2'], [1, 'v', 'sB'], [1, 'h', 'bl'], [0.9, 'v', 'sA'], [0.9, 'v', 'sA2'], [0.9, 'v', 'sB'], [0.9, 'h', 'bl'],
  [1, 'h', 'ab'], [0.9, 'h', 'ab'], [1, 'v', 'abS'], [0.9, 'v', 'abS'], [0.8, 'v', 'sA'], [0.8, 'v', 'sA2'], [0.8, 'v', 'sB'], [0.8, 'h', 'bl'], [0.8, 'h', 'ab'],
  [0.7, 'v', 'sA'], [0.7, 'v', 'sA2'], [0.7, 'v', 'sB'], [0.7, 'h', 'bl'], [0.7, 'h', 'ab'], [0.62, 'v', 'sA'], [0.62, 'v', 'sA2'], [0.62, 'h', 'bl'], [0.62, 'h', 'ab'], [0.62, 'v', 'sA2']];
const cl2MSt = new Map();
function cl2MPlace(A, fc, why) {
  const { W, H, u, T } = A, m = u * 0.04, top = Math.max(m, H * 0.1), bot = H * 0.87, R = fc.r * 1.3 + u * 0.012, gap = u * 0.014;
  const key = W + 'x' + H, st = cl2MSt.get(key), fresh = !st || st.fr !== A.frame || T < st.T - 1e-6 || T - st.T > 0.5 || st.why !== why;
  let side = fresh ? (fc.x <= W * 0.58 ? 1 : -1) : st.side;   // 가운데 얼굴이면 오른쪽 (조금 움직여도 뒤집히지 않게)
  const at = (sc, k, p) => {
    const U = u * sc, d = cl2MDim(k, U, why); let x, y;
    if (p === 'sA' || p === 'sA2' || p === 'abS') x = side > 0 ? W - m - d.w : m;
    else if (p === 'sB') x = side > 0 ? m : W - m - d.w;
    else x = clamp(fc.x - d.w / 2, m, W - m - d.w);
    if (p === 'sA' || p === 'sB') y = clamp(fc.y + fc.r * 0.7, top, bot - d.h);
    else if (p === 'sA2') y = clamp(fc.y + R + gap, top, bot - d.h);
    else if (p === 'bl') y = fc.y + R + gap;
    else y = fc.y - R - gap - d.h;
    return { x, y, w: d.w, h: d.h, U, k };
  };
  const ok = (b, r) => b.x >= m - 1 && b.x + b.w <= W - m + 1 && b.y >= top - 1 && b.y + b.h <= bot + 1 && !cl2Hit(b.x, b.y, b.w, b.h, fc, r);
  if (!fresh) { const b = at(...CL2MO[st.i]); if (ok(b, R * 0.9)) { st.T = T; b.sw = st.sw; return b; } side = fc.x <= W * 0.58 ? 1 : -1; }
  let i = CL2MO.findIndex(o => ok(at(...o), R));
  const none = i < 0; if (none) i = CL2MO.length - 1;
  const sw = fresh ? -1 : T;
  cl2MSt.set(key, { i, side, T, why, sw, fr: A.frame });
  const b = at(...CL2MO[i]);
  if (none) { b.x = clamp(b.x, m, W - m - b.w); b.y = clamp(b.y, top, Math.max(top, bot - b.h)); }
  b.sw = sw; return b;
}
// 이어진 곡선 위 한 점 (Catmull-Rom)
function cl2Path(pts, s) {
  const n = pts.length - 1, x = clamp(s) * n, i = Math.min(n - 1, Math.floor(x)), t = x - i;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
  const cr = (a, b, q, d) => 0.5 * (2 * b + (-a + q) * t + (2 * a - 5 * b + 4 * q - d) * t * t + (-a + 3 * b - 3 * q + d) * t * t * t);
  return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])];
}
// 화살 축: (x, y)부터 오른쪽으로 len. 낮음 · 이름 · 높음 글자 사이를 가는 선으로 잇고 끝에 화살촉
function cl2Axis(c, x, y, len, U, lo, mid, hi, col) {
  const fs = U * 0.024, g = U * 0.009, o = { size: fs, weight: 600, color: col, base: 'middle' };
  font(c, fs, 600); const wl = c.measureText(lo).width, wm = c.measureText(mid).width, wh = c.measureText(hi).width;
  text(c, lo, x, y, o); text(c, mid, x + len / 2, y, Object.assign({}, o, { align: 'center', weight: 700 })); text(c, hi, x + len, y, Object.assign({}, o, { align: 'right' }));
  c.save(); c.strokeStyle = col; c.globalAlpha *= 0.55; c.lineWidth = Math.max(1, U * 0.0018); c.lineCap = 'round'; c.lineJoin = 'round';
  const seg = (a, b) => { if (b - a > U * 0.012) { c.beginPath(); c.moveTo(a, y); c.lineTo(b, y); c.stroke(); } };
  seg(x + wl + g, x + len / 2 - wm / 2 - g);
  const e = x + len - wh - g; seg(x + len / 2 + wm / 2 + g, e);
  if (e - (x + len / 2 + wm / 2 + g) > U * 0.012) { c.beginPath(); c.moveTo(e - U * 0.008, y - U * 0.0055); c.lineTo(e, y); c.lineTo(e - U * 0.008, y + U * 0.0055); c.stroke(); }
  c.restore();
}
add({
  id: 'moodmeter', cat: 'class', ko: '감정 체크인', desc: '어깨 옆 무드 미터에서 점이 이 칸 저 칸 움직이다 오늘 감정 칸에 멈추고, 감정 낱말 알약이 붙어요', layer: true, thumbT: 3.2,
  fields: [
    { k: 'TITLE', ko: '카드 제목', v: '오늘 내 마음은?' },
    { k: 'WORD', ko: '감정 낱말', v: '설렘' },
    { k: 'X', ko: '기분 (-1 나쁨 ~ 1 좋음)', v: 0.55, num: [-1, 1, 0.05] },
    { k: 'Y', ko: '에너지 (-1 낮음 ~ 1 높음)', v: 0.5, num: [-1, 1, 0.05] },
    { k: 'WHY', ko: '까닭 한 줄', v: '모둠 발표가 기대돼서' },
    { k: 'LABELS', ko: '네 칸 이름 (왼위·오른위·왼아래·오른아래)', v: CL2QL.slice(), list: true }
  ],
  draw(A) {
    const { ctx: c, F, P } = A, t = A.t;
    A.drawFrame();
    if (t <= 0) return;
    const fc = cl2Face(A, 'mm', 0.8), why = String(F.WHY || '').trim(), b = cl2MPlace(A, fc, !!why);
    const raw = Array.isArray(F.LABELS) ? F.LABELS : String(F.LABELS || '').split('\n'), labs = [0, 1, 2, 3].map(i => String(raw[i] == null ? CL2QL[i] : raw[i]).trim());
    const U = b.U, p = U * 0.026, ax = U * 0.034, v = b.k === 'v';
    c.save();
    if (b.sw >= 0) { const e = ease((A.T - b.sw) / 0.35); c.globalAlpha *= e; }   // 자리를 옮기면 새 자리에서 살짝 다시 나타남
    if (!enter(c, A, 0, b.x + b.w / 2, b.y + b.h / 2)) { c.restore(); return; }
    glass(A, b.x, b.y, b.w, b.h, U * 0.034);
    const gs = v ? b.w - p * 2 - ax : U * 0.31, gx0 = b.x + p + ax, gy0 = v ? b.y + p + U * 0.062 : b.y + p;
    const X = clamp(+F.X || 0, -1, 1), Y = clamp(+F.Y || 0, -1, 1), gx = X >= 0 ? 1 : -1, gy = Y >= 0 ? 1 : -1, qi = Y >= 0 ? (X >= 0 ? 1 : 0) : (X >= 0 ? 3 : 2), Q = CL2Q[qi];
    // 머리줄: 제목 + 날짜
    const day = cl2Day();
    if (v) {
      const hy = b.y + p + U * 0.022;
      font(c, U * 0.022, 600); const dw = c.measureText(day).width;
      dot(c, b.x + p + U * 0.007, hy, U * 0.0065, P);
      text(c, F.TITLE, b.x + p + U * 0.024, hy, { size: U * 0.032, weight: 700, color: '#1d1d1f', base: 'middle', max: Math.max(U * 0.05, b.w - p * 2 - U * 0.024 - dw - U * 0.02) });
      text(c, day, b.x + b.w - p, hy, { size: U * 0.022, weight: 600, color: '#8e8e93', align: 'right', base: 'middle' });
    } else {
      const cx0 = gx0 + gs + U * 0.034, cw = b.x + b.w - p - cx0;
      text(c, day, cx0, gy0 + U * 0.02, { size: U * 0.022, weight: 600, color: '#8e8e93', base: 'middle' });
      const T2 = cl2Para(c, F.TITLE, cw, U * 0.032, 2, 700, SANS, U * 0.024);
      T2.lines.forEach((s, i) => text(c, s, cx0, gy0 + U * 0.07 + i * T2.size * 1.3, { size: T2.size, weight: 700, color: '#1d1d1f', base: 'middle' }));
    }
    // 점이 지나는 길: 가운데 → 맞은편 칸 → 옆 칸 → 오늘 감정 칸
    const t0 = 0.35, t1 = 1.45, sP = easeIO((t - t0) / (t1 - t0));
    let [px, py] = cl2Path([[0, 0], [-0.5 * gx, -0.48 * gy], [-0.46 * gx, 0.5 * gy], [X, Y]], sP);
    if (t > t1) { const w = ease((t - t1) / 1.2); px += Math.sin(A.T * 0.9) * 0.025 * w; py += Math.cos(A.T * 0.7) * 0.025 * w; }
    const on = t > t0;
    // 네 칸
    const qg = U * 0.007, qs = (gs - qg) / 2, qr = U * 0.016;
    CL2Q.forEach((q, i) => {
      const e = ease((t - 0.1 - i * 0.06) / 0.4);
      if (e <= 0) return;
      const a = on ? clamp(Math.min(q.sx * px, q.sy * py) / 0.22) : 0, x = gx0 + (q.sx > 0 ? qs + qg : 0), y = gy0 + (q.sy > 0 ? 0 : qs + qg);
      c.save(); c.globalAlpha *= e;
      rr(c, x, y, qs, qs, qr); c.fillStyle = mix(mix(q.col, '#ffffff', 0.86), q.deep || q.col, a * 0.94); c.fill();
      // 칸 안 작은 점 눈금
      c.fillStyle = rgba(a > 0.5 ? '#ffffff' : q.col, 0.2);
      for (let j = 1; j < 4; j++) for (let k = 1; k < 4; k++) { c.beginPath(); c.arc(x + qs * j / 4, y + qs * k / 4, U * 0.0028, 0, Math.PI * 2); c.fill(); }
      // 칸 이름 (바깥 모서리)
      if (labs[i]) {
        const lx = q.sx > 0 ? x + qs - U * 0.014 : x + U * 0.014, ly = q.sy > 0 ? y + U * 0.028 : y + qs - U * 0.026;
        text(c, labs[i], lx, ly, { size: U * 0.026, weight: 700, color: mix(q.deep || q.col, '#ffffff', a), align: q.sx > 0 ? 'right' : 'left', base: 'middle', max: qs - U * 0.028 });
      }
      c.restore();
    });
    // 축 (왼쪽: 에너지 · 아래: 기분)
    const ae = ease((t - 0.3) / 0.5);
    if (ae > 0) {
      c.save(); c.globalAlpha *= ae;
      c.save(); c.translate(b.x + p + ax * 0.4, gy0 + gs); c.rotate(-Math.PI / 2); cl2Axis(c, 0, 0, gs, U, '낮음', '에너지', '높음', '#6e6e73'); c.restore();
      cl2Axis(c, gx0, gy0 + gs + U * 0.028, gs, U, '나쁨', '기분', '좋음', '#6e6e73');
      c.restore();
    }
    // 움직이는 점 + 멈춘 뒤 천천히 퍼지는 고리
    if (on) {
      const de = ease((t - t0) / 0.25), dx = gx0 + gs / 2 + px * gs / 2 * 0.8, dy = gy0 + gs / 2 - py * gs / 2 * 0.8, r = U * 0.017 * (1 + 0.18 * Math.sin(Math.PI * clamp(sP)));
      if (t > t1) {
        const ph = ((t - t1) % 2.8) / 2.8;
        c.save(); c.beginPath(); c.arc(dx, dy, r * (1.2 + 1.6 * ease(ph)), 0, Math.PI * 2); c.lineWidth = U * 0.003; c.strokeStyle = `rgba(255,255,255,${(0.75 * (1 - ph)).toFixed(3)})`; c.stroke(); c.restore();
      }
      c.save(); c.globalAlpha *= de;
      c.shadowColor = 'rgba(10,14,28,.3)'; c.shadowBlur = U * 0.014; c.shadowOffsetY = U * 0.004;
      dot(c, dx, dy, r, '#ffffff'); c.shadowColor = 'transparent';
      c.beginPath(); c.arc(dx, dy, r, 0, Math.PI * 2); c.lineWidth = U * 0.004; c.strokeStyle = '#1d1d1f'; c.stroke();
      dot(c, dx, dy, r * 0.36, '#1d1d1f');
      c.restore();
    }
    // 감정 낱말 알약 + 까닭
    const pe = t - (t1 - 0.05), word = String(F.WORD || '');
    if (pe > 0 && word) {
      const ph = U * 0.064, fs = U * 0.032, cx0 = v ? b.x + p : gx0 + gs + U * 0.034, cw = v ? b.w - p * 2 : b.x + b.w - p - cx0;
      const py0 = v ? gy0 + gs + U * 0.056 : gy0 + gs - ph - (why ? U * 0.064 : 0);
      font(c, fs, 800); const tw = Math.min(c.measureText(word).width, cw - ph * 0.9), pw = tw + ph * 0.95;
      const s = 0.7 + 0.3 * spring(pe * 1.2), al = ease(pe / 0.25);
      c.save(); c.globalAlpha *= al; c.translate(cx0, py0 + ph / 2); c.scale(s, s); c.translate(-cx0, -(py0 + ph / 2));
      c.save(); c.shadowColor = rgba(Q.deep || Q.col, 0.35); c.shadowBlur = U * 0.02; c.shadowOffsetY = U * 0.006;
      rr(c, cx0, py0, pw, ph, ph / 2); c.fillStyle = Q.deep || Q.col; c.fill(); c.restore();
      dot(c, cx0 + ph * 0.42, py0 + ph / 2, U * 0.0075, '#ffffff');
      text(c, word, cx0 + ph * 0.66, py0 + ph / 2 + fs * 0.03, { size: fs, weight: 800, color: '#ffffff', base: 'middle', max: tw });
      c.restore();
      if (why) {
        const we = ease((pe - 0.2) / 0.45);
        if (we > 0) {
          c.save(); c.globalAlpha *= we;
          text(c, why, cx0, py0 + ph + U * 0.034 + (1 - we) * U * 0.01, { size: U * 0.028, weight: 500, color: '#3a3a40', base: 'middle', max: cw });
          c.restore();
        }
      }
    }
    c.restore();
  }
});

/* ---------- 2. 상장 틀 ---------- */
const CL2WINE = '#6e1a2f', CL2NAVY = '#1f3460';
// 위가 둥근 아치 (rt: 위 둥근 반지름 · rb: 아래 모서리)
function cl2Arch(c, x, y, w, h, rt, rb) {
  rt = Math.max(0, Math.min(rt, w / 2, h)); rb = Math.max(0, Math.min(rb, w / 2, h / 2));
  c.beginPath(); c.moveTo(x, y + h - rb); c.lineTo(x, y + rt);
  if (rt > 0) c.arcTo(x, y, x + rt, y, rt); else c.lineTo(x, y);
  c.lineTo(x + w - rt, y);
  if (rt > 0) c.arcTo(x + w, y, x + w, y + rt, rt); else c.lineTo(x + w, y);
  c.lineTo(x + w, y + h - rb);
  if (rb > 0) { c.arcTo(x + w, y + h, x + w - rb, y + h, rb); c.lineTo(x + rb, y + h); c.arcTo(x, y + h, x, y + h - rb, rb); } else { c.lineTo(x + w, y + h); c.lineTo(x, y + h); }
  c.closePath();
}
// 자리 잡기 (글 길이에 따라 본문 줄 수가 바뀌므로 글과 함께 담아 둠)
function cl2AwLay(A, F) {
  const { W, H, u, ctx: c } = A, port = H > W * 1.15, m3 = u * 0.073;
  const key = ['cl2al', W, H, F.TEXT, port, document.fonts ? document.fonts.status : ''].join('|'), got = CACHE.get(key);
  if (got) return got;
  const L = { port, m3 };
  if (port) {
    const inX = m3 + u * 0.055, colW = W - inX * 2;
    L.cx = W / 2; L.colW = colW; L.align = 'center';
    L.ts = Math.min(u * 0.125, colW * 0.42); L.titleY = m3 + u * 0.06 + L.ts * 0.78; L.flY = L.titleY + u * 0.045;
    L.fromY = H - m3 - u * 0.068; L.dateY = L.fromY - u * 0.056;
    const B = cl2Para(c, F.TEXT, colW - u * 0.02, u * 0.032, 3, 500, SERIF, u * 0.026); L.bs = B.size; L.body = B.lines; L.lh = B.size * 1.62;
    L.bodyY = L.dateY - u * 0.085 - (B.lines.length - 1) * L.lh;
    L.nameY = L.bodyY - u * 0.08; L.awardY = L.nameY - u * 0.07;
    let wt = L.flY + u * 0.045, wb = L.awardY - u * 0.068, wh = wb - wt, ww = Math.min(colW, wh / 1.12);
    if (wh > ww * 1.38) { wt += (wh - ww * 1.38) / 2; wh = ww * 1.38; }
    Object.assign(L, { wx: (W - ww) / 2, wy: wt, ww, wh });
  } else {
    const inX = m3 + u * 0.05, inY = m3 + u * 0.05, winH = H - inY * 2;
    const ww = Math.min(winH / 1.18, (W - inX * 2) * 0.47), wh = Math.min(winH, ww * 1.4);
    Object.assign(L, { wx: inX + u * 0.012, wy: (H - wh) / 2, ww, wh });
    const x0 = L.wx + ww + u * 0.07, x1 = W - inX, colW = x1 - x0;
    L.cx = (x0 + x1) / 2; L.colW = colW; L.align = 'center';
    L.ts = Math.min(u * 0.11, colW * 0.36);
    const B = cl2Para(c, F.TEXT, colW - u * 0.01, Math.min(u * 0.03, colW * 0.058), 5, 500, SERIF, u * 0.024); L.bs = B.size; L.body = B.lines; L.lh = B.size * 1.62;
    const stack = L.ts * 0.8 + u * 0.04 + u * 0.085 + u * 0.068 + u * 0.075 + (B.lines.length - 1) * L.lh + u * 0.085 + u * 0.055 + u * 0.012;
    const y0 = Math.max(inY, (H - stack) / 2);
    L.titleY = y0 + L.ts * 0.8; L.flY = L.titleY + u * 0.04; L.awardY = L.flY + u * 0.085; L.nameY = L.awardY + u * 0.068;
    L.bodyY = L.nameY + u * 0.075; L.dateY = L.bodyY + (B.lines.length - 1) * L.lh + u * 0.085; L.fromY = L.dateY + u * 0.055;
  }
  return cl2Put(key, L);
}
// 종이 + 테두리 장식 (한 번 그려 담아 둠)
function cl2AwPaper(A, L) {
  const { W, H, u } = A, key = ['cl2ap', W, H, Math.round(L.cx), Math.round(L.flY), Math.round(L.colW), Math.round(L.wx), Math.round(L.wy), Math.round(L.ww), Math.round(L.wh)].join('|');
  let cv = CACHE.get(key);
  if (cv) return cv;
  cv = mk(W, H); const c = cv.getContext('2d');
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
  const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
  g.addColorStop(0, 'rgba(244,245,247,0)'); g.addColorStop(1, 'rgba(226,229,236,.6)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const m1 = u * 0.03, m2 = m1 + u * 0.012, m3 = m2 + u * 0.031, mid = (m2 + m3) / 2;
  const box = (m, lw, col) => { c.lineWidth = lw; c.strokeStyle = col; c.strokeRect(m, m, W - 2 * m, H - 2 * m); };
  box(m1, u * 0.0065, CL2WINE); box(m2, Math.max(1, u * 0.0018), CL2WINE); box(m3, Math.max(1, u * 0.0016), CL2NAVY);
  // 띠: 마름모 줄 (남색 테두리 · 와인 점 번갈아)
  const ds = u * 0.0058, step = u * 0.026, cs = u * 0.05;
  const row = (x0, y0, x1, y1) => {
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(len / step));
    for (let i = 1; i < n; i++) {
      const k = i / n, x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k;
      if (i % 2) { c.beginPath(); c.moveTo(x, y - ds); c.lineTo(x + ds, y); c.lineTo(x, y + ds); c.lineTo(x - ds, y); c.closePath(); c.lineWidth = Math.max(1, u * 0.0014); c.strokeStyle = rgba(CL2NAVY, 0.7); c.stroke(); }
      else dot(c, x, y, u * 0.0019, rgba(CL2WINE, 0.75));
    }
  };
  row(mid + cs * 0.6, mid, W - mid - cs * 0.6, mid); row(mid + cs * 0.6, H - mid, W - mid - cs * 0.6, H - mid);
  row(mid, mid + cs * 0.6, mid, H - mid - cs * 0.6); row(W - mid, mid + cs * 0.6, W - mid, H - mid - cs * 0.6);
  // 모서리 무늬: 남색 네모 안 와인 마름모 + 가는 꺾쇠
  [[mid, mid], [W - mid, mid], [mid, H - mid], [W - mid, H - mid]].forEach(([x, y]) => {
    const s = cs * 0.5;
    c.fillStyle = '#ffffff'; c.fillRect(x - s, y - s, s * 2, s * 2);
    c.lineWidth = Math.max(1, u * 0.0018); c.strokeStyle = CL2NAVY; c.strokeRect(x - s, y - s, s * 2, s * 2);
    c.strokeRect(x - s * 0.62, y - s * 0.62, s * 1.24, s * 1.24);
    c.beginPath(); c.moveTo(x, y - s * 0.46); c.lineTo(x + s * 0.46, y); c.lineTo(x, y + s * 0.46); c.lineTo(x - s * 0.46, y); c.closePath(); c.fillStyle = CL2WINE; c.fill();
    dot(c, x, y, s * 0.12, '#ffffff');
  });
  // 위·아래 가운데 작은 마름모
  [[W / 2, mid], [W / 2, H - mid]].forEach(([x, y]) => {
    const s = u * 0.013;
    c.fillStyle = '#ffffff'; c.fillRect(x - s * 1.6, y - s * 1.2, s * 3.2, s * 2.4);
    c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y); c.lineTo(x, y + s); c.lineTo(x - s, y); c.closePath(); c.fillStyle = CL2WINE; c.fill();
  });
  // 제목 아래 장식 줄: 가는 남색 줄 사이 와인 마름모
  const fw = Math.min(L.colW * 0.56, u * 0.36), s = u * 0.0085, fy = L.flY;
  c.fillStyle = CL2NAVY; c.fillRect(L.cx - fw / 2, fy - Math.max(0.5, u * 0.0008), fw / 2 - s * 2.4, Math.max(1, u * 0.0016)); c.fillRect(L.cx + s * 2.4, fy - Math.max(0.5, u * 0.0008), fw / 2 - s * 2.4, Math.max(1, u * 0.0016));
  c.beginPath(); c.moveTo(L.cx, fy - s); c.lineTo(L.cx + s, fy); c.lineTo(L.cx, fy + s); c.lineTo(L.cx - s, fy); c.closePath(); c.fillStyle = CL2WINE; c.fill();
  [-1, 1].forEach(d => dot(c, L.cx + d * s * 1.75, fy, u * 0.0022, CL2NAVY));
  // 액자 그림자 (줄어드는 영상이 늘 이 자리를 덮고 들어오므로 미리 깔아 둠)
  c.save(); c.shadowColor = 'rgba(20,26,44,.22)'; c.shadowBlur = u * 0.04; c.shadowOffsetY = u * 0.012;
  cl2Arch(c, L.wx, L.wy, L.ww, L.wh, L.ww / 2, u * 0.01); c.fillStyle = '#e4e4e9'; c.fill(); c.restore();
  return cl2Put(key, cv);
}
add({
  id: 'award', cat: 'frame', ko: '상장 틀', desc: '화면이 상장 속 아치 액자로 들어가고, 와인·남색 이중 테두리 둘레에 상 이름·이름·칭찬 글·날짜가 차례로 써져요', thumbT: 2.4,
  fields: [
    { k: 'TITLE', ko: '맨 위 글자', v: '상장' },
    { k: 'AWARD', ko: '상 이름', v: '경청상' },
    { k: 'NAME', ko: '받는 사람', v: '6학년 1반 하늘' },
    { k: 'TEXT', ko: '칭찬 글', v: '위 어린이는 친구의 이야기를 끝까지 듣고 따뜻한 말로 답하여 우리 반을 더 다정한 교실로 만들었기에 이 상장을 줍니다.' },
    { k: 'FROM', ko: '주는 사람', v: '6학년 1반 담임 쿼카쌤' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F } = A, t = A.t;
    if (t <= 0) { A.drawFrame(); return; }
    const L = cl2AwLay(A, F), fc = cl2Face(A, 'aw'), k = easeIO(t / 1.0);
    // 종이
    c.save(); c.globalAlpha *= ease(t / 0.45); c.drawImage(cl2AwPaper(A, L), 0, 0); c.restore();
    // 글: 위 큰 글자 → 상 이름 → 받는 사람 → 칭찬 글 → 날짜·주는 사람 (영상보다 먼저 그려서, 줄어드는 영상이 글을 드러내게)
    const step = (d, dur = 0.5) => ease((t - d) / dur);
    let e = step(0.3, 0.6);
    const title = Array.from(String(F.TITLE || '').replace(/\s+/g, ''));
    if (e > 0 && title.length) {
      font(c, L.ts, 900, SERIF);
      const ws = title.map(ch => c.measureText(ch).width), gap = L.ts * (title.length <= 3 ? 0.55 : 0.16) * (1 + 0.6 * (1 - e)), tot = ws.reduce((a, b) => a + b, 0) + gap * (title.length - 1);
      const sc = Math.min(1, L.colW / Math.max(1, tot)); let x = L.cx - tot * sc / 2;
      c.save(); c.globalAlpha *= e; c.fillStyle = '#16181d'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      if (sc < 1) font(c, L.ts * sc, 900, SERIF);
      title.forEach((ch, i) => { c.fillText(ch, x, L.titleY); x += (ws[i] + gap) * sc; });
      c.restore();
    }
    const line = (s, y, o, d) => { const ee = step(d); if (ee <= 0 || !s) return; c.save(); c.globalAlpha *= ee; text(c, s, L.cx, y + (1 - ee) * u * 0.012, Object.assign({ align: 'center', max: L.colW, fam: SERIF }, o)); c.restore(); };
    line(F.AWARD, L.awardY, { size: u * 0.05, weight: 800, color: CL2WINE }, 0.55);
    line(F.NAME, L.nameY, { size: u * 0.042, weight: 700, color: '#16181d' }, 0.7);
    L.body.forEach((s, i) => line(s, L.bodyY + i * L.lh, { size: L.bs, weight: 500, color: '#2c2f36' }, 0.85 + i * 0.06));
    line(today(), L.dateY, { size: u * 0.027, weight: 500, color: '#6e6e73', fam: SANS }, 1.05);
    e = step(1.15);
    if (e > 0 && F.FROM) {
      c.save(); c.globalAlpha *= e; cl2LS(c, (u * 0.004).toFixed(1) + 'px');
      text(c, F.FROM, L.cx, L.fromY + (1 - e) * u * 0.012, { size: u * 0.034, weight: 700, color: '#16181d', align: 'center', fam: SERIF, max: L.colW });
      cl2LS(c, '0px'); c.restore();
    }
    // 영상: 화면 전체 → 아치 액자
    const fit = cl2Fit(A, fc, L.ww, L.wh, 0.5, 0.44, 0.21), M = cl2Morph(A, k, L.wx, L.wy, L.ww, L.wh, fit), rt = L.ww / 2 * k, rb = u * 0.01 * k;
    c.save(); cl2Arch(c, M.x, M.y, M.w, M.h, rt, rb); c.clip(); cl2Frame(A, M); c.restore();
    // 액자 겹선 (안: 남색 · 밖: 와인)
    const fe = ease((t - 0.85) / 0.45);
    if (fe > 0) {
      c.save(); c.globalAlpha *= fe;
      const o1 = u * 0.009, o2 = u * 0.021;
      cl2Arch(c, L.wx - o1, L.wy - o1, L.ww + o1 * 2, L.wh + o1 * 2, L.ww / 2 + o1, rb + o1); c.lineWidth = Math.max(1, u * 0.0024); c.strokeStyle = CL2NAVY; c.stroke();
      cl2Arch(c, L.wx - o2, L.wy - o2, L.ww + o2 * 2, L.wh + o2 * 2, L.ww / 2 + o2, rb + o2); c.lineWidth = Math.max(1, u * 0.0013); c.strokeStyle = CL2WINE; c.stroke();
      c.restore();
    }
  }
});

/* ---------- 3. 책 표지 ---------- */
// 자리: 세로·정사각은 책 위 + 소개 아래, 가로는 책 왼쪽 + 소개 오른쪽
function cl2BkLay(A) {
  const { W, H, u } = A, port = H >= W * 0.95;
  if (port) {
    const bh = Math.min(H * 0.6, W * 0.62 * 1.5), bw = bh / 1.5, capH = u * 0.22, grp = bh + u * 0.1 + capH;
    const by = clamp((H - grp) / 2 - u * 0.02, u * 0.06, H - grp), bx = (W - bw) / 2 - u * 0.008;
    return { port, bw, bh, bx, by, capX: u * 0.08, capW: W - u * 0.16, capY: by + bh + u * 0.1, capH };
  }
  const bh = H * 0.74, bw = bh / 1.5, bx = Math.max(u * 0.09, W * 0.3 - bw / 2), by = (H - bh) / 2 - u * 0.01;
  const capX = bx + bw + u * 0.12;
  return { port, bw, bh, bx, by, capX, capW: W - capX - u * 0.08, capY: H / 2, capH: bh };
}
// 표지 안 글자 자리 (표지 폭 기준)
function cl2BkIn(c, bw, F) {
  const pad = bw * 0.085, ks = bw * 0.042, kindY = pad + ks * 0.8, lines = String(F.TITLE || '').split('|').map(s => s.trim()).filter(Boolean).slice(0, 3);
  font(c, bw * 0.16, 800, SERIF); let mw = 0; lines.forEach(s => { mw = Math.max(mw, c.measureText(s).width); });
  const ts = Math.min(bw * 0.16, mw > 0 ? bw * 0.16 * (bw - pad * 2) / mw : bw * 0.16), ty = kindY + bw * 0.05 + ts * 0.86, lh = ts * 1.16;
  const ruleY = ty + Math.max(0, lines.length - 1) * lh + bw * 0.052;
  return { pad, ks, kindY, lines, ts, ty, lh, ruleY, band: ruleY + pad * 0.8, r: bw * 0.014 };
}
// 표지 위 겹: 띠·제목·지은이·그늘·책등 홈·광택 (x, y에 bw×bh). kb: 띠 · kt: 글자
function cl2BkOverDraw(c, x, y, bw, bh, I, kb, kt, F, P, u) {
  const band = I.band * kb, ink = cl2Lum(P) > 0.62 ? '#14203d' : '#ffffff';
  // 아래 그늘 + 지은이
  const g = c.createLinearGradient(0, y + bh * 0.72, 0, y + bh);
  g.addColorStop(0, 'rgba(8,10,18,0)'); g.addColorStop(1, `rgba(8,10,18,${(0.62 * kt).toFixed(3)})`); c.fillStyle = g; c.fillRect(x, y + bh * 0.72, bw, bh * 0.28);
  if (band > 0.5) {
    c.fillStyle = P; c.fillRect(x, y, bw, band);
    c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(x, y + band - Math.max(1, u * 0.002), bw, Math.max(1, u * 0.002));
  }
  if (kt > 0) {
    c.save(); c.globalAlpha *= kt;
    if (F.KIND) { cl2LS(c, (bw * 0.008).toFixed(1) + 'px'); text(c, F.KIND, x + I.pad, y + I.kindY, { size: I.ks, weight: 700, color: rgba(ink, 0.78), max: bw - I.pad * 2 }); cl2LS(c, '0px'); }
    I.lines.forEach((s, i) => text(c, s, x + I.pad - I.ts * 0.02, y + I.ty + i * I.lh + (1 - kt) * I.ts * 0.3, { size: I.ts, weight: 800, fam: SERIF, color: ink }));
    c.fillStyle = rgba(ink, 0.85); c.fillRect(x + I.pad, y + I.ruleY, bw * 0.12, Math.max(1, u * 0.003));
    if (F.AUTHOR) { cl2LS(c, (bw * 0.006).toFixed(1) + 'px'); text(c, F.AUTHOR, x + I.pad, y + bh - I.pad * 0.9, { size: bw * 0.047, weight: 600, color: '#ffffff', max: bw - I.pad * 2 }); cl2LS(c, '0px'); }
    c.restore();
  }
  // 책등 쪽 접힌 홈 + 옅은 광택
  const sg = c.createLinearGradient(x, 0, x + bw * 0.075, 0);
  sg.addColorStop(0, 'rgba(0,0,0,.34)'); sg.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = sg; c.fillRect(x, y, bw * 0.075, bh);
  c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(x + bw * 0.046, y, Math.max(1, bw * 0.006), bh);
  c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(x + bw * 0.054, y, Math.max(1, bw * 0.004), bh);
  const sh = c.createLinearGradient(x, y, x + bw * 0.9, y + bh * 0.6);
  sh.addColorStop(0, 'rgba(255,255,255,.09)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); c.fillStyle = sh; c.fillRect(x, y, bw, bh);
}
// 다 나온 뒤의 겹은 한 장으로 담아 둠 (매 장 그레이디언트·글자를 다시 그리지 않게)
function cl2BkOver(A, I, bw, bh, F, P) {
  const key = ['cl2bo', Math.round(bw), Math.round(bh), P, F.KIND, F.TITLE, F.AUTHOR, document.fonts ? document.fonts.status : ''].join('|');
  let cv = CACHE.get(key);
  if (!cv) { cv = mk(bw, bh); const q = cv.getContext('2d'); q.save(); rr(q, 0, 0, bw, bh, I.r); q.clip(); cl2BkOverDraw(q, 0, 0, bw, bh, I, 1, 1, F, P, A.u); q.restore(); cl2Put(key, cv); }
  return cv;
}
// 표지 한 장 (x, y에 bw×bh). M: 사진 칸 원본 놓기 값
function cl2BkCover(A, c, x, y, bw, bh, I, M, kb, kt, F, P) {
  c.save(); rr(c, x, y, bw, bh, I.r * clamp(kb)); c.clip();
  c.fillStyle = '#1d1d1f'; c.fillRect(x, y, bw, bh);
  cl2Blit(c, A, M.tx, M.ty, M.s, x, y, bw, bh);   // 따로 판에도 그리므로 원본 판을 바로 씀
  if (kb >= 1 && kt >= 1) c.drawImage(cl2BkOver(A, I, bw, bh, F, P), x, y, bw, bh);
  else cl2BkOverDraw(c, x, y, bw, bh, I, kb, kt, F, P, A.u);
  c.restore();
}
// 배경 + 책 두께(뒤 판·책장). ab: 배경 · kx: 두께. 다 나온 뒤엔 한 장으로 담아 씀
function cl2BkBack(c, A, L, P, ab, kx) {
  const { W, H, u } = A, { bw, bh, bx, by } = L, d = u * 0.016;
  if (ab > 0) {
    c.save(); c.globalAlpha *= ab;
    c.fillStyle = '#0c111d'; c.fillRect(0, 0, W, H);
    const gl = c.createRadialGradient(bx + bw / 2, by + bh * 0.45, u * 0.05, bx + bw / 2, by + bh * 0.45, Math.max(W, H) * 0.62);
    gl.addColorStop(0, 'rgba(58,78,128,.5)'); gl.addColorStop(1, 'rgba(58,78,128,0)'); c.fillStyle = gl; c.fillRect(0, 0, W, H);
    c.restore();
  }
  if (kx > 0) {
    c.save(); c.globalAlpha *= kx;
    c.save(); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = u * 0.06; c.shadowOffsetY = u * 0.028;
    rr(c, bx + d, by + d * 0.7, bw, bh, bw * 0.014); c.fillStyle = mix(P, '#000000', 0.55); c.fill(); c.restore();
    rr(c, bx + d * 0.55, by + d * 0.35, bw - d * 0.05, bh - d * 0.05, bw * 0.01); c.fillStyle = '#e9ebef'; c.fill();
    c.fillStyle = 'rgba(30,34,46,.16)';
    for (let i = 1; i < 5; i++) { c.fillRect(bx + bw + d * 0.1 * i, by + d * 0.4, Math.max(1, u * 0.0012), bh - d * 0.3); c.fillRect(bx + d * 0.6, by + bh + d * 0.065 * i, bw - d * 0.2, Math.max(1, u * 0.0012)); }
    c.restore();
  }
}
function cl2BkBase(A, L, P) {
  const key = ['cl2bb', A.W, A.H, P].join('|');
  let cv = CACHE.get(key);
  if (!cv) { cv = mk(A.W, A.H); cl2BkBack(cv.getContext('2d'), A, L, P, 1, 1); cl2Put(key, cv); }
  return cv;
}
add({
  id: 'bookcover', cat: 'class', ko: '책 표지', desc: '화면이 책 표지가 되어 내가 표지 그림이 되고, 말을 시작하면 표지가 살짝 열렸다 닫히며 한 줄 소개가 나와요', cue: true, thumbT: 2.3,
  fields: [
    { k: 'KIND', ko: '갈래', v: '창작 동화' },
    { k: 'TITLE', ko: '책 제목 (| 는 줄바꿈)', v: '질문하는 교실' },
    { k: 'AUTHOR', ko: '지은이', v: '6학년 1반 쿼카쌤 지음' },
    { k: 'LINE', ko: '한 줄 소개', v: '질문 하나가 우리 반의 일 년을 바꿨어요' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A, t = A.t;
    if (t <= 0) { A.drawFrame(); return; }
    const L = cl2BkLay(A), fc = cl2Face(A, 'bk'), { bw, bh, bx, by } = L, I = cl2BkIn(c, bw, F);
    const k = easeIO(t / 0.95), kb = k, kt = ease((t - 0.75) / 0.5), kx = ease((t - 0.7) / 0.5);   // 띠는 줄어드는 만큼 함께 내려옴 (사진 위 빈틈 없게)
    // 어두운 배경 + 책 뒤 은은한 빛 + 두께(뒤 판·오른쪽·아래로 비치는 책장)
    if (t >= 1.25) c.drawImage(cl2BkBase(A, L, P), 0, 0); else cl2BkBack(c, A, L, P, ease(t / 0.5), kx);
    // 사진 칸 (띠 아래)에 얼굴 맞추기
    const fit = cl2Fit(A, fc, bw, bh - I.band, 0.5, 0.42, 0.2), M = cl2Morph(A, k, bx, by + I.band, bw, bh - I.band, fit);
    const rx = lerp(0, bx, k), ry = lerp(0, by, k), rw = lerp(W, bw, k), rh = lerp(H, bh, k);
    // 열림: 첫 말에 표지가 책등을 축으로 살짝 열렸다 닫힘
    const tc = A.checks(1)[0], dt = t - tc;
    let th = 0;
    if (dt > 0 && k >= 1) th = 0.72 * easeIO(dt / 0.65) * (1 - easeIO((dt - 1.9) / 0.95));   // 0.65초에 열리고 1.9초 뒤 닫힘
    if (th > 0.002) {
      // 안쪽 첫 장 (흰 종이 + 글줄)
      c.save(); rr(c, bx, by, bw, bh, bw * 0.01); c.fillStyle = '#ffffff'; c.fill(); c.clip();
      c.fillStyle = 'rgba(40,44,56,.14)';
      for (let i = 0; i < 16; i++) { const yy = by + bh * (0.22 + i * 0.038); c.fillRect(bx + bw * 0.5, yy, bw * (0.32 + 0.1 * rnd(i + 3)), Math.max(1, bh * 0.006)); }
      text(c, String(F.TITLE || '').split('|')[0], bx + bw * 0.5, by + bh * 0.15, { size: bw * 0.05, weight: 700, fam: SERIF, color: '#3a3a40', max: bw * 0.42 });
      c.restore();
      // 표지: 세로 띠로 잘라 원근을 줌 (가까운 쪽이 커짐)
      const key = 'cl2bc|' + Math.round(bw) + 'x' + Math.round(bh);
      let cv = CACHE.get(key);
      if (!cv) cv = cl2Put(key, mk(bw, bh));
      const q = cv.getContext('2d');
      q.clearRect(0, 0, cv.width, cv.height);
      const M0 = { tx: fit.dx, ty: I.band + fit.dy, s: fit.s };
      cl2BkCover(A, q, 0, 0, bw, bh, I, M0, 1, 1, F, P);
      const D = bw * 11, sn = Math.sin(th), cs = Math.cos(th), N = 26, cy = by + bh / 2;
      const px = X => { const g = D / (D - X * sn); return { x: bx + X * cs * g, g }; };
      const right = px(bw);
      // 표지 그늘이 첫 장에 드리움
      const sgw = bw * 0.16, sg = c.createLinearGradient(right.x, 0, right.x + sgw, 0);
      sg.addColorStop(0, `rgba(0,0,0,${(0.42 * sn).toFixed(3)})`); sg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = sg; c.fillRect(right.x, by, sgw, bh);
      for (let i = 0; i < N; i++) {
        const a = px(bw * i / N), b2 = px(bw * (i + 1) / N), g = (a.g + b2.g) / 2;
        c.drawImage(cv, cv.width * i / N, 0, cv.width / N + 0.6, cv.height, a.x, cy - bh / 2 * g, b2.x - a.x + 0.7, bh * g);
      }
      // 열린 표지에 비치는 빛
      c.save(); c.beginPath(); c.moveTo(bx, by); c.lineTo(right.x, cy - bh / 2 * right.g); c.lineTo(right.x, cy + bh / 2 * right.g); c.lineTo(bx, by + bh); c.closePath(); c.clip();
      const lg = c.createLinearGradient(bx, 0, right.x, 0); lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(1, `rgba(255,255,255,${(0.14 * sn).toFixed(3)})`);
      c.fillStyle = lg; c.fillRect(bx, by - bh, right.x - bx, bh * 3); c.restore();
    } else {
      if (k > 0.02 && kx <= 0) { c.save(); c.shadowColor = `rgba(0,0,0,${(0.45 * k).toFixed(3)})`; c.shadowBlur = u * 0.05; c.shadowOffsetY = u * 0.02; rr(c, rx, ry, rw, rh, bw * 0.014 * k); c.fillStyle = '#000'; c.fill(); c.restore(); }
      cl2BkCover(A, c, rx, ry, rw, rh, I, M, kb, kt, F, P);
    }
    // 소개 글: 작은 머리말은 먼저, 한 줄 소개는 표지가 열릴 때
    const he = ease((t - 0.95) / 0.5), le = ease((dt - 0.4) / 0.7);
    const kick = '한 줄 소개', ls = (u * 0.005).toFixed(1) + 'px';
    if (L.port) {
      const cx = W / 2, y0 = L.capY + u * 0.02;
      if (he > 0) {
        c.save(); c.globalAlpha *= he; cl2LS(c, ls);
        text(c, kick, cx, y0, { size: u * 0.024, weight: 700, color: 'rgba(255,255,255,.55)', align: 'center', base: 'middle' }); cl2LS(c, '0px');
        c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(cx - u * 0.03, y0 + u * 0.03, u * 0.06, Math.max(1, u * 0.0018));
        c.restore();
      }
      if (le > 0 && F.LINE) {
        const B = cl2Para(c, '“' + F.LINE + '”', L.capW, u * 0.044, 2, 600, SERIF, u * 0.03);
        c.save(); c.globalAlpha *= le;
        B.lines.forEach((s, i) => text(c, s, cx, y0 + u * 0.1 + i * B.size * 1.42 + (1 - le) * u * 0.02, { size: B.size, weight: 600, fam: SERIF, color: '#ffffff', align: 'center' }));
        c.restore();
      }
    } else {
      const x0 = L.capX, w = L.capW, B = cl2Para(c, '“' + (F.LINE || '') + '”', w, u * 0.056, 3, 600, SERIF, u * 0.032), lh = B.size * 1.38;
      const blockH = u * 0.08 + B.lines.length * lh + u * 0.08, y0 = H / 2 - blockH / 2;
      if (he > 0) {
        c.save(); c.globalAlpha *= he; cl2LS(c, ls);
        text(c, kick, x0, y0, { size: u * 0.026, weight: 700, color: 'rgba(255,255,255,.55)', base: 'middle' }); cl2LS(c, '0px');
        c.fillStyle = P; c.fillRect(x0, y0 + u * 0.032, u * 0.05, Math.max(2, u * 0.004));
        c.restore();
      }
      if (le > 0 && F.LINE) {
        c.save(); c.globalAlpha *= le;
        B.lines.forEach((s, i) => text(c, s, x0, y0 + u * 0.08 + B.size * 0.9 + i * lh + (1 - le) * u * 0.02, { size: B.size, weight: 600, fam: SERIF, color: '#ffffff' }));
        const sub = [String(F.TITLE || '').replace(/\|/g, ' '), F.AUTHOR].filter(Boolean).join(' · ');
        text(c, sub, x0, y0 + u * 0.08 + B.lines.length * lh + u * 0.035, { size: u * 0.026, weight: 500, color: 'rgba(255,255,255,.5)', base: 'middle', max: w });
        c.restore();
      }
    }
  }
});

/* ---------- 4. 화면 속 선생님 ---------- */
// 썸네일 판의 칸 수: 칸이 8개 이상 들어가는 가장 적은 열
function cl2Board(W, H, u, ta, x0, y0, x1, y1, g) {
  for (let cols = 2; cols <= 6; cols++) {
    const w = (x1 - x0 - (cols - 1) * g) / cols, h = w / ta, rows = Math.floor((y1 - y0 + g) / (h + g));
    if (rows * cols >= 8 || cols === 6) return { cols, rows: Math.max(1, rows), w, h, ox: x0, oy: y0 + Math.max(0, (y1 - y0 - (Math.max(1, rows) * (h + g) - g)) / 2) };
  }
}
add({
  id: 'pip', cat: 'frame', ko: '화면 속 선생님', desc: '뒤 화면은 장면 그림이나 썸네일 판으로 채워지고, 나는 오른쪽 아래 동그란 창 속에서 이름표를 달고 설명해요', thumbT: 2.4,
  fields: [
    { k: 'BG', ko: '뒤 화면', v: 'scene', opts: [['scene', '장면 그림'], ['thumbs', '썸네일 판']] },
    { k: 'SCENE', ko: '장면', v: 'museum', opts: SCENES },
    { k: 'SHAPE', ko: '창 모양', v: 'circle', opts: [['circle', '동그라미'], ['round', '둥근 네모']] },
    { k: 'TITLE', ko: '왼쪽 위 제목', v: '우리 고장의 문화유산' },
    { k: 'NAME', ko: '이름표', v: '쿼카쌤 · 사회' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A, t = A.t;
    if (t <= 0) { A.drawFrame(); return; }
    const fc = cl2Face(A, 'pp'), port = H > W * 1.15, D = u * (port ? 0.46 : 0.42), m = u * 0.055, tagH = u * 0.066, round = F.SHAPE === 'round';
    const bx = W - m - D, by = H - m - tagH * 0.55 - D, cx = bx + D / 2, cy = by + D / 2, rad1 = round ? D * 0.24 : D / 2;
    const k = easeIO(t / 0.95), be = ease(t / 0.5), fs0 = document.fonts ? document.fonts.status : '';
    // 뒤 화면
    c.save(); c.globalAlpha *= be;
    if (F.BG === 'thumbs') {
      const th = A.thumbs, g = u * 0.018, ta = th.length ? th[0].width / th[0].height : (port ? 9 / 16 : 16 / 9);
      const G = cl2Board(W, H, u, ta, m, m + u * 0.11, W - m, H - m, g), vis = [];
      for (let r = 0; r < G.rows; r++) for (let q = 0; q < G.cols; q++) {
        const x = G.ox + q * (G.w + g), y = G.oy + r * (G.h + g);
        if (cl2Hit(x, y, G.w, G.h, { x: cx, y: cy }, D / 2 + g * 1.5) || (x + G.w > bx - g && y + G.h > by - g)) continue;
        vis.push({ x, y, i: r * G.cols + q });
      }
      const cur = vis.length ? vis[Math.floor(Math.max(0, t - 1) / 3.2) % vis.length].i : -1;
      const tile = (q, o, on) => {
        q.save(); q.shadowColor = on ? 'rgba(16,24,48,.28)' : 'rgba(16,24,48,.1)'; q.shadowBlur = u * (on ? 0.035 : 0.015); q.shadowOffsetY = u * 0.006;
        rr(q, o.x, o.y, G.w, G.h, u * 0.016); q.fillStyle = '#e4e4e9'; q.fill(); q.restore();
        q.save(); rr(q, o.x, o.y, G.w, G.h, u * 0.016); q.clip();
        if (th.length) cover(q, th[o.i % th.length], o.x, o.y, G.w, G.h);
        if (!on) { q.fillStyle = 'rgba(236,238,242,.3)'; q.fillRect(o.x, o.y, G.w, G.h); }
        q.restore();
        if (on) { rr(q, o.x - u * 0.005, o.y - u * 0.005, G.w + u * 0.01, G.h + u * 0.01, u * 0.02); q.lineWidth = u * 0.005; q.strokeStyle = P; q.stroke(); }
        const nh = u * 0.04, num = String(o.i + 1).padStart(2, '0');
        rr(q, o.x + u * 0.012, o.y + u * 0.012, nh * 1.55, nh, nh / 2); q.fillStyle = on ? P : 'rgba(255,255,255,.92)'; q.fill();
        text(q, num, o.x + u * 0.012 + nh * 0.775, o.y + u * 0.012 + nh / 2 + u * 0.001, { size: u * 0.022, weight: 700, color: on ? '#ffffff' : '#1d1d1f', align: 'center', base: 'middle' });
      };
      if (t < 0.7 + vis.length * 0.04) {   // 칸이 차례로 뜨는 동안
        c.fillStyle = '#eceef2'; c.fillRect(0, 0, W, H);
        vis.forEach((o, j) => { const e = ease((t - 0.25 - j * 0.04) / 0.4); if (e > 0) { c.save(); c.globalAlpha *= e; tile(c, o, o.i === cur); c.restore(); } });
      } else {   // 다 뜬 판은 한 장으로 담아 두고, 지금 칸만 위에 다시
        const key = ['cl2pb', W, H, cl2Id(th), round, fs0].join('|');
        let cv = CACHE.get(key);
        if (!cv) { cv = mk(W, H); const q = cv.getContext('2d'); q.fillStyle = '#eceef2'; q.fillRect(0, 0, W, H); vis.forEach(o => tile(q, o, false)); cl2Put(key, cv); }
        c.drawImage(cv, 0, 0);
        const o = vis.find(v => v.i === cur); if (o) tile(c, o, true);
      }
    } else {
      // 장면은 화면 크기로 한 번 맞춰 담아 두고 그대로 씀 (움직임은 창 속 영상이 맡음). 받는 동안은 차분한 남색 판
      const sc = F.SCENE || 'museum', img = A.img(sc), key = ['cl2pg', W, H, img ? sc : '-', img ? img.naturalWidth || img.width : 0].join('|');
      let cv = CACHE.get(key);
      if (!cv) {
        cv = mk(W, H); const q = cv.getContext('2d');
        if (img) cover(q, img, 0, 0, W, H);
        else {
          const g = q.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#2a4170'); g.addColorStop(1, '#15233f'); q.fillStyle = g; q.fillRect(0, 0, W, H);
          const r2 = q.createRadialGradient(W * 0.3, H * 0.28, u * 0.05, W * 0.3, H * 0.28, Math.max(W, H) * 0.7); r2.addColorStop(0, 'rgba(255,255,255,.1)'); r2.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = r2; q.fillRect(0, 0, W, H);
        }
        cl2Put(key, cv);
      }
      c.drawImage(cv, 0, 0);
      // 창 둘레 그늘 (장면 위에서도 창이 떠 보이게): 작은 판으로 담아 둠
      const vs = cl2Sprite('cl2pv|' + Math.round(D), D * 2.6, D * 2.6, 0, q => {
        const vg = q.createRadialGradient(D * 1.3, D * 1.3, D * 0.4, D * 1.3, D * 1.3, D * 1.3); vg.addColorStop(0, 'rgba(6,10,20,.32)'); vg.addColorStop(1, 'rgba(6,10,20,0)');
        q.fillStyle = vg; q.fillRect(0, 0, D * 2.6, D * 2.6);
      });
      c.drawImage(vs.cv, cx - D * 1.3, cy - D * 1.3);
    }
    c.restore();
    // 나: 화면 전체 → 창
    const fit = cl2Fit(A, fc, D, D, 0.5, 0.46, 0.3), M = cl2Morph(A, k, bx, by, D, D, fit), rad = lerp(0, rad1, k);
    const shape = (o = 0) => rr(c, M.x - o, M.y - o, M.w + o * 2, M.h + o * 2, rad + o);
    if (k >= 1) {
      const sh = cl2Sprite(['cl2ps', Math.round(D), round].join('|'), D, D, u * 0.1, q => { q.shadowColor = 'rgba(6,10,20,.4)'; q.shadowBlur = u * 0.05; q.shadowOffsetY = u * 0.016; rr(q, 0, 0, D, D, rad1); q.fillStyle = '#1d1d1f'; q.fill(); });
      c.drawImage(sh.cv, bx - sh.pad, by - sh.pad);
    } else if (k > 0.02) { c.save(); c.shadowColor = `rgba(6,10,20,${(0.4 * k).toFixed(3)})`; c.shadowBlur = u * 0.05; c.shadowOffsetY = u * 0.016; shape(); c.fillStyle = '#1d1d1f'; c.fill(); c.restore(); }
    c.save(); shape(); c.clip(); cl2Frame(A, M); c.restore();
    if (k > 0.02) { c.save(); c.globalAlpha *= k; shape(u * 0.004); c.lineWidth = u * 0.008; c.strokeStyle = '#ffffff'; c.stroke(); c.restore(); }
    // 말할 때 포인트 색 고리
    const sp = cl2Talk(A) * ease((t - 0.9) / 0.4);
    if (sp > 0.01) { c.save(); c.globalAlpha *= sp; shape(u * 0.019); c.lineWidth = u * 0.005; c.strokeStyle = P; c.stroke(); c.restore(); }
    // 왼쪽 위 제목 (그림자째 담아 둔 알약)
    const title = String(F.TITLE || '');
    c.save();
    if (title && enter(c, A, 0.55, m + u * 0.2, m + u * 0.035)) {
      const ph = u * 0.07, fs = u * 0.03; font(c, fs, 700);
      const tw = Math.min(c.measureText(title).width, W - m * 2 - ph * 1.2), pw = tw + ph * 1.1;
      const sp2 = cl2Sprite(['cl2pc', title, P, Math.round(pw), Math.round(u), fs0].join('|'), pw, ph, u * 0.05, q => {
        q.save(); q.shadowColor = 'rgba(10,14,28,.22)'; q.shadowBlur = u * 0.025; q.shadowOffsetY = u * 0.006;
        rr(q, 0, 0, pw, ph, ph / 2); q.fillStyle = 'rgba(255,255,255,.96)'; q.fill(); q.restore();
        rr(q, ph * 0.36, ph / 2 - u * 0.009, u * 0.018, u * 0.018, u * 0.005); q.fillStyle = P; q.fill();
        text(q, title, ph * 0.36 + u * 0.03, ph / 2 + u * 0.001, { size: fs, weight: 700, color: '#1d1d1f', base: 'middle', max: tw });
      });
      c.drawImage(sp2.cv, m - sp2.pad, m - sp2.pad);
    }
    c.restore();
    // 이름표 (창 아래에 걸침). 점은 말할 때 포인트 색으로
    const name = String(F.NAME || '');
    c.save();
    if (name && enter(c, A, 0.85, cx, by + D)) {
      const fs = u * 0.028; font(c, fs, 700);
      const tw = Math.min(c.measureText(name).width, W - m - tagH), pw = tw + tagH * 1.05, px = clamp(cx - pw / 2, m * 0.5, W - m * 0.5 - pw), py = by + D - tagH * 0.45;
      const sp3 = cl2Sprite(['cl2pn', name, Math.round(pw), Math.round(u), fs0].join('|'), pw, tagH, u * 0.05, q => {
        q.save(); q.shadowColor = 'rgba(10,14,28,.28)'; q.shadowBlur = u * 0.025; q.shadowOffsetY = u * 0.006;
        rr(q, 0, 0, pw, tagH, tagH / 2); q.fillStyle = '#ffffff'; q.fill(); q.restore();
        text(q, name, tagH * 0.68, tagH / 2 + u * 0.001, { size: fs, weight: 700, color: '#1d1d1f', base: 'middle', max: tw });
      });
      c.drawImage(sp3.cv, px - sp3.pad, py - sp3.pad);
      dot(c, px + tagH * 0.42, py + tagH / 2, u * 0.008, mix('#c7c7cc', P, 0.35 + 0.65 * sp));
    }
    c.restore();
  }
});

/* ---------- 5. 화상 수업 격자 ---------- */
// 작은 선 아이콘 (흰색): share 화면 공유 · chat 대화
function cl2Ico(c, kind, x, y, s) {
  c.save(); c.strokeStyle = '#ffffff'; c.fillStyle = '#ffffff'; c.lineWidth = s * 0.1; c.lineCap = 'round'; c.lineJoin = 'round';
  if (kind === 'share') {
    rr(c, x - s * 0.5, y - s * 0.36, s, s * 0.68, s * 0.1); c.stroke();
    c.beginPath(); c.moveTo(x, y + s * 0.16); c.lineTo(x, y - s * 0.16); c.moveTo(x - s * 0.15, y - s * 0.02); c.lineTo(x, y - s * 0.17); c.lineTo(x + s * 0.15, y - s * 0.02); c.stroke();
  } else {
    rr(c, x - s * 0.5, y - s * 0.38, s, s * 0.62, s * 0.2); c.stroke();
    c.beginPath(); c.moveTo(x - s * 0.18, y + s * 0.24); c.lineTo(x - s * 0.3, y + s * 0.44); c.lineTo(x + s * 0.02, y + s * 0.24); c.stroke();
  }
  c.restore();
}
const CL2AV = ['#1f3460', '#2f5d50', '#6e1a2f'];
add({
  id: 'callgrid', cat: 'frame', ko: '화상 수업 격자', desc: '화면이 화상 수업 격자가 되어 나는 한 칸에 들어가고, 말하면 내 칸 테두리가 포인트 색으로 밝아져요', thumbT: 2.6,
  fields: [
    { k: 'TITLE', ko: '수업 이름', v: '6학년 1반 온라인 수업' },
    { k: 'NAMES', ko: '이름 (첫째가 나)', v: ['쿼카쌤', '하늘', '바다', '이음', '나래', '도담'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A, t = A.t;
    if (t <= 0) { A.drawFrame(); return; }
    const fc = cl2Face(A, 'cg'), wide = W > H * 1.15, cols = wide ? 3 : 2, rows = 2, n = cols * rows;
    const m = u * 0.032, g = u * 0.014, topH = u * 0.07, toolH = u * 0.095;
    const gx0 = m, gy0 = m + topH, gw = W - m * 2, gh = H - gy0 - toolH - m - g;
    const tw = (gw - (cols - 1) * g) / cols, th = (gh - (rows - 1) * g) / rows, tr = u * 0.022;
    const names = A.list(F.NAMES), cell = i => ({ x: gx0 + (i % cols) * (tw + g), y: gy0 + Math.floor(i / cols) * (th + g) });
    const kinds = ['me', 'thumb', 'avatar', 'thumb', 'thumb', 'avatar'], k = easeIO(t / 0.9), sp = cl2Talk(A);
    c.save(); c.globalAlpha *= ease(t / 0.45); c.fillStyle = '#0f1115'; c.fillRect(0, 0, W, H); c.restore();
    const tagH = u * 0.05, fs = u * 0.026;
    // 이름표 (칸 왼쪽 아래): 마이크 표시 + 이름
    const tag = (x, y, s, i, muted) => {
      if (!s) return;
      font(c, fs, 600); const sw = Math.min(c.measureText(s).width, tw - u * 0.12), pw = sw + tagH * 1.3, px = x + u * 0.014, py = y + th - u * 0.014 - tagH;
      rr(c, px, py, pw, tagH, tagH / 2); c.fillStyle = 'rgba(10,12,16,.62)'; c.fill();
      const ix = px + tagH * 0.46, iy = py + tagH / 2;
      if (i === 0) {   // 내 칸: 목소리 막대 셋
        for (let j = 0; j < 3; j++) { const a = clamp(A.ampAt(t - j * 0.09) * 1.2), hh = tagH * (0.18 + 0.36 * a * (j === 1 ? 1 : 0.75)); rr(c, ix - tagH * 0.17 + j * tagH * 0.15, iy - hh / 2, tagH * 0.09, hh, tagH * 0.045); c.fillStyle = mix('#ffffff', P, 0.25 + 0.6 * sp); c.fill(); }
      } else {
        glyph(c, 0, ix, iy, tagH * 0.5);
        if (muted) { c.save(); c.strokeStyle = '#ee3b3b'; c.lineWidth = tagH * 0.07; c.lineCap = 'round'; c.beginPath(); c.moveTo(ix - tagH * 0.2, iy - tagH * 0.24); c.lineTo(ix + tagH * 0.2, iy + tagH * 0.22); c.stroke(); c.restore(); }
      }
      text(c, s, px + tagH * 0.86, iy + fs * 0.03, { size: fs, weight: 600, color: '#ffffff', base: 'middle', max: sw });
    };
    // 다른 칸: 썸네일 또는 카메라 끈 칸 (이니셜 동그라미)
    for (let i = 1; i < n; i++) {
      const e = ease((t - 0.35 - i * 0.07) / 0.35);
      if (e <= 0) continue;
      const { x, y } = cell(i), kind = A.thumbs.length ? kinds[i] : 'avatar', s = 0.94 + 0.06 * e;
      c.save(); c.globalAlpha *= e; c.translate(x + tw / 2, y + th / 2); c.scale(s, s); c.translate(-x - tw / 2, -y - th / 2);
      c.save(); rr(c, x, y, tw, th, tr); c.clip();
      if (kind === 'thumb') {
        const ks = 1.05 + 0.025 * Math.sin(A.T * 0.15 + i * 1.7);
        c.save(); c.translate(x + tw / 2, y + th / 2); c.scale(ks, ks); cover(c, A.thumbs[(i * 3 + 1) % A.thumbs.length], -tw / 2, -th / 2, tw, th); c.restore();
        const gg = c.createLinearGradient(0, y + th * 0.65, 0, y + th); gg.addColorStop(0, 'rgba(0,0,0,0)'); gg.addColorStop(1, 'rgba(0,0,0,.4)'); c.fillStyle = gg; c.fillRect(x, y + th * 0.65, tw, th * 0.35);
      } else {
        const col = CL2AV[Math.floor(i / 3) % CL2AV.length], ar = Math.min(tw, th) * 0.17, nm = names[i] || '';
        c.fillStyle = mix(col, '#0f1115', 0.45); c.fillRect(x, y, tw, th);
        dot(c, x + tw / 2, y + th / 2 - tagH * 0.3, ar, mix(col, '#ffffff', 0.16));
        text(c, Array.from(nm)[0] || '·', x + tw / 2, y + th / 2 - tagH * 0.3 + ar * 0.04, { size: ar * 0.95, weight: 700, color: '#ffffff', align: 'center', base: 'middle' });
      }
      c.restore();
      tag(x, y, names[i] || '', i, kind === 'avatar' || i % 3 === 0);
      c.restore();
    }
    // 내 칸: 화면 전체 → 첫 칸
    const c0 = cell(0), fit = cl2Fit(A, fc, tw, th, 0.5, 0.44, 0.22), M = cl2Morph(A, k, c0.x, c0.y, tw, th, fit), rad = tr * k;
    c.save(); rr(c, M.x, M.y, M.w, M.h, rad); c.clip(); cl2Frame(A, M); c.restore();
    const te = ease((t - 0.8) / 0.4);
    if (te > 0) {
      c.save(); c.globalAlpha *= te;
      tag(c0.x, c0.y, names[0] || '', 0, false);
      if (sp > 0.01) { c.globalAlpha *= sp; rr(c, c0.x - u * 0.003, c0.y - u * 0.003, tw + u * 0.006, th + u * 0.006, tr + u * 0.003); c.lineWidth = u * 0.006; c.strokeStyle = P; c.stroke(); }
      c.restore();
    }
    // 위 막대: 수업 이름 · 예시 · 흐르는 시간
    const ue = ease((t - 0.55) / 0.4);
    if (ue > 0) {
      c.save(); c.globalAlpha *= ue;
      const yy = m + topH * 0.42;
      dot(c, m + u * 0.012, yy, u * 0.008, '#ee3b3b');
      font(c, u * 0.028, 600); const titleW = Math.min(c.measureText(F.TITLE || '').width, W * 0.55);
      text(c, F.TITLE, m + u * 0.034, yy, { size: u * 0.028, weight: 600, color: '#ffffff', base: 'middle', max: titleW });
      text(c, '예시 화면', m + u * 0.05 + titleW, yy, { size: u * 0.022, weight: 500, color: 'rgba(255,255,255,.42)', base: 'middle' });
      const s0 = 12 * 60 + 8 + Math.floor(Math.max(0, t)), tm = [Math.floor(s0 / 3600), Math.floor(s0 / 60) % 60, s0 % 60].map(v => String(v).padStart(2, '0')).join(':');
      text(c, tm, W - m, yy, { size: u * 0.026, weight: 500, fam: MONO, color: 'rgba(255,255,255,.72)', align: 'right', base: 'middle' });
      c.restore();
    }
    // 아래 도구 막대: 마이크 · 카메라 · 화면 공유 · 대화 · 나가기
    const oe = ease((t - 0.7) / 0.45);
    if (oe > 0) {
      const bd = u * 0.062, bg = u * 0.016, lw = u * 0.13, pad = u * 0.016, wTot = pad * 2 + bd * 4 + bg * 4 + lw, bh2 = bd + pad * 2;
      const x0 = W / 2 - wTot / 2, y0 = H - m - toolH / 2 - bh2 / 2 + (1 - oe) * u * 0.03;
      c.save(); c.globalAlpha *= oe;
      rr(c, x0, y0, wTot, bh2, bh2 / 2); c.fillStyle = '#1c1f26'; c.fill();
      c.lineWidth = Math.max(1, u * 0.0015); c.strokeStyle = 'rgba(255,255,255,.06)'; c.stroke();
      for (let j = 0; j < 4; j++) {
        const bx = x0 + pad + bd / 2 + j * (bd + bg), byy = y0 + bh2 / 2;
        dot(c, bx, byy, bd / 2, '#2c3039');
        if (j < 2) glyph(c, j, bx, byy, bd * 0.4); else cl2Ico(c, j === 2 ? 'share' : 'chat', bx, byy, bd * 0.42);
      }
      const lx = x0 + pad + 4 * (bd + bg);
      rr(c, lx, y0 + pad, lw, bd, bd / 2); c.fillStyle = '#c8102e'; c.fill();
      text(c, '나가기', lx + lw / 2, y0 + bh2 / 2 + u * 0.001, { size: u * 0.026, weight: 700, color: '#ffffff', align: 'center', base: 'middle' });
      c.restore();
    }
  }
});
}

/* ==== fx_edit.js ==== */
/* 편집·카메라 1: 웨이브 트림 · 락온 · 린 인 · 헤드라인 박스 · 고스트 트레일 · 클론 줄 (소리를 자르고, 카메라가 다가가고, 사람이 겹쳐 남아요) */
{
// 카메라: 얼굴(A.f)을 화면의 (gx, gy)로 옮기며 s배 확대. 원본이 화면을 늘 꽉 채우도록 자리를 조임
const edView = (A, s, gx, gy) => {
  const { W, H, f } = A;
  s = Math.max(1, s);
  gx = clamp(gx, W - s * (W - f.x), s * f.x); gy = clamp(gy, H - s * (H - f.y), s * f.y);
  return { s, ox: gx - s * f.x, oy: gy - s * f.y, x: gx, y: gy, r: f.r * s };
};
const edShot = (A, v) => { const c = A.ctx; c.save(); c.translate(v.ox, v.oy); c.scale(v.s, v.s); A.drawFrame(); c.restore(); };
// 네모가 얼굴 원에 닿는지 · 후보 가운데 얼굴을 안 가리는 첫 자리
const edHits = (q, fx, fy, R) => { const nx = clamp(fx, q.x, q.x + q.w), ny = clamp(fy, q.y, q.y + q.h); return (nx - fx) * (nx - fx) + (ny - fy) * (ny - fy) < R * R; };
const edPick = (list, fx, fy, R) => { list = list.filter(Boolean); return list.find(q => !edHits(q, fx, fy, R)) || list[0]; };
const edSec = s => { s = Math.max(0, s); return s < 60 ? s.toFixed(1) + '초' : Math.floor(s / 60) + '분 ' + String(Math.floor(s % 60)).padStart(2, '0') + '초'; };

/* 웨이브 트림: 파형 · 조용한 구간 찾기 (파형 배열마다 한 번만) */
let edSyn = null;
const edWaveOf = A => {
  if (A.wave && A.wave.length >= 16) return A.wave;
  if (!edSyn) {
    edSyn = new Float32Array(400);
    for (let i = 0; i < 400; i++) {
      const seg = Math.floor(i / 44), pos = i % 44, quiet = pos >= 44 - 7 - Math.floor(A.rnd(seg + 7) * 7);
      edSyn[i] = quiet ? 0.04 + 0.05 * A.rnd(i + 900) : 0.24 + 0.7 * A.rnd(i) * (0.55 + 0.45 * Math.abs(Math.sin(i * 0.21)));
    }
  }
  return edSyn;
};
const edGapMemo = new WeakMap();
const edGapsOf = w => {
  let g = edGapMemo.get(w);
  if (g) return g;
  const n = w.length, s = Array.from(w).sort((a, b) => a - b), thr = Math.max(0.06, s[Math.floor(n * 0.2)] * 1.15 + 0.01), minL = Math.max(3, Math.round(n * 0.008)), runs = [];
  for (let i = 0; i < n;) {
    if (w[i] < thr) {
      let j = i; while (j < n && w[j] < thr) j++;
      const last = runs[runs.length - 1];
      if (last && i - last[1] <= 2) last[1] = j; else runs.push([i, j]);
      i = j;
    } else i++;
  }
  g = runs.filter(r => r[1] - r[0] >= minL).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
  edGapMemo.set(w, g);
  return g;
};

add({
  id: 'wtrim', cat: 'edit', ko: '웨이브 트림', desc: '아래 유리 띠의 소리 파형에서 조용한 구간이 크림슨으로 표시됐다가 하나씩 잘려 붙어요',
  thumbT: 3.4,
  fields: [
    { k: 'TITLE', ko: '띠 이름', v: '무음 구간 자르기' },
    { k: 'N', ko: '자를 곳 수', v: 5, num: [1, 8, 1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const wv = edWaveOf(A), n = wv.length, N = Math.round(clamp(+F.N || 5, 1, 8));
    const gaps = edGapsOf(wv).slice(0, N).sort((a, b) => a[0] - b[0]), G = gaps.length;
    const m = u * 0.045, ph = u * 0.215, pw = Math.min(W - m * 2, u * 1.2);
    const sideW = Math.min(pw, Math.max(f.x, W - f.x) - f.r * 1.4 - m * 1.5), sideX = f.x > W / 2 ? m : W - m - sideW;
    const box = edPick([
      { x: (W - pw) / 2, y: H - ph - m, w: pw, h: ph },
      sideW > u * 0.46 ? { x: sideX, y: H - ph - m, w: sideW, h: ph } : null,
      { x: (W - pw) / 2, y: m, w: pw, h: ph }
    ], f.x, f.y, f.r * 1.32);
    const { x, y, w, h } = box, p = u * 0.03;
    // 자르기 진행 (자를 곳마다 0→1)
    const T0 = 1.5, GAP = 0.65;
    let cutBins = 0, done = 0;
    const ks = gaps.map((g, i) => { const k = easeIO((A.t - T0 - i * GAP) / 0.5); cutBins += (g[1] - g[0]) * k; if (k >= 1) done++; return k; });
    const dur = A.dur > 0 ? A.dur : 12, now = dur * (1 - cutBins / n), saved = dur - now;
    c.save();
    if (!enter(c, A, 0, x + w / 2, y + h / 2)) { c.restore(); return; }
    glass(A, x, y, w, h, u * 0.032);
    // 머리줄: 이름 · 몇 곳 / 남은 길이
    const hy = y + p + u * 0.02;
    dot(c, x + p + u * 0.006, hy - u * 0.0085, u * 0.0066, '#c8102e');
    text(c, F.TITLE, x + p + u * 0.022, hy, { size: u * 0.027, weight: 700, color: '#1d1d1f', max: w * 0.52 });
    text(c, G ? `조용한 곳 ${done} / ${G} 잘라 냄` : '잘라 낼 조용한 곳이 없어요', x + p, hy + u * 0.032, { size: u * 0.0195, weight: 500, color: '#6e6e73', max: w * 0.5 });
    text(c, edSec(now), x + w - p, hy + u * 0.014, { size: u * 0.05, weight: 700, color: '#1d1d1f', align: 'right', max: w * 0.4 });
    text(c, (saved > 0.05 ? '−' + edSec(saved) + ' · ' : '원래 ' + edSec(dur) + ' · ') + '예시', x + w - p, hy + u * 0.04, { size: u * 0.018, weight: 600, color: saved > 0.05 ? '#c8102e' : '#8e8e93', align: 'right', max: w * 0.4 });
    // 파형 자리
    const wx = x + p, ww = w - p * 2, wy = hy + u * 0.058, wh = y + h - p * 0.8 - wy, mid = wy + wh / 2;
    const ppb0 = ww / n, vis = gaps.map(g => Math.max(g[1] - g[0], u * 0.02 / ppb0));
    const ppb = ww / (n + vis.reduce((a, v, i) => a + v - (gaps[i][1] - gaps[i][0]), 0));
    const step = u * 0.0072, bw = Math.max(1, u * 0.0034), rev = ease((A.t - 0.15) / 0.8);
    const tDone = T0 + Math.max(0, G - 1) * GAP + 0.6, phA = G ? ease((A.t - tDone) / 0.4) : ease((A.t - 1) / 0.4);
    // 마디 나누기: 남기는 곳 · 자를 곳
    const segs = []; let j = 0, vx = 0;
    gaps.forEach((g, i) => {
      if (g[0] > j) { segs.push({ a: j, b: g[0], x: vx, w: (g[0] - j) * ppb, cnt: Math.max(1, Math.round((g[0] - j) * ppb / step)) }); vx += (g[0] - j) * ppb; }
      const full = vis[i] * ppb;
      segs.push({ a: g[0], b: g[1], x: vx, w: full * (1 - ks[i]), cnt: Math.max(1, Math.round(full / step)), gi: i });
      vx += full * (1 - ks[i]); j = g[1];
    });
    if (j < n) { segs.push({ a: j, b: n, x: vx, w: (n - j) * ppb, cnt: Math.max(1, Math.round((n - j) * ppb / step)) }); vx += (n - j) * ppb; }
    const Lv = vx, keptDur = Math.max(0.5, now), phx = wx + Lv * ((((A.t - tDone) / keptDur) % 1 + 1) % 1);
    c.save(); c.beginPath(); c.rect(wx - 2, wy - u * 0.01, ww * rev + 4, wh + u * 0.02); c.clip();
    // 원래 끝까지 남은 자리: 옅은 점선
    if (Lv < ww - 1) {
      c.save(); c.setLineDash([u * 0.004, u * 0.006]); c.lineWidth = Math.max(1, u * 0.0016); c.strokeStyle = 'rgba(29,29,31,.22)';
      c.beginPath(); c.moveTo(wx + Lv + u * 0.008, mid); c.lineTo(wx + ww, mid); c.stroke(); c.restore();
      c.fillStyle = 'rgba(29,29,31,.22)'; c.fillRect(wx + ww - Math.max(1, u * 0.0016), mid - wh * 0.2, Math.max(1, u * 0.0016), wh * 0.4);
    }
    segs.forEach(s => {
      const gap = s.gi != null, k = gap ? ks[s.gi] : 0, hl = gap ? ease((A.t - 0.85 - s.gi * 0.09) / 0.35) : 0;
      if (gap && k >= 1) return;
      if (gap && hl > 0) {
        rr(c, wx + s.x, wy, Math.max(1, s.w), wh, u * 0.006); c.fillStyle = `rgba(200,16,46,${(0.13 * hl).toFixed(3)})`; c.fill();
        c.fillStyle = `rgba(200,16,46,${(0.85 * hl).toFixed(3)})`;
        c.fillRect(wx + s.x, wy, Math.max(1, u * 0.0022), wh); c.fillRect(wx + s.x + Math.max(1, s.w) - Math.max(1, u * 0.0022), wy, Math.max(1, u * 0.0022), wh);
      }
      const col = gap ? mix('#3a3a40', '#c8102e', hl) : null;
      for (let q = 0; q < s.cnt; q++) {
        const a0 = s.a + (s.b - s.a) * q / s.cnt, a1 = Math.max(a0 + 1, s.a + (s.b - s.a) * (q + 1) / s.cnt);
        let amp = 0; for (let jj = Math.floor(a0); jj < Math.min(n, Math.ceil(a1)); jj++) amp = Math.max(amp, wv[jj]);
        const bx = wx + s.x + s.w * (q + 0.5) / s.cnt, hh = Math.max(u * 0.003, wh * 0.86 * (0.06 + 0.94 * clamp(amp)));
        c.fillStyle = gap ? col : (phA > 0 && bx < phx ? P : 'rgba(29,29,31,.72)');
        rr(c, bx - bw * (gap ? 1 - k : 1) / 2, mid - hh / 2, Math.max(0.5, bw * (gap ? 1 - k : 1)), hh, bw / 2); c.fill();
      }
    });
    // 이음매: 잘린 자리에 잠깐 남는 크림슨 줄
    segs.forEach(s => {
      if (s.gi == null) return;
      const e = A.t - T0 - s.gi * GAP;
      if (e < 0.3) return;
      const al = clamp((e - 0.3) / 0.2) * (1 - ease((e - 0.6) / 0.9));
      if (al <= 0.01) return;
      c.fillStyle = `rgba(200,16,46,${al.toFixed(3)})`; c.fillRect(wx + s.x + s.w / 2 - u * 0.0015, wy - u * 0.006, u * 0.003, wh + u * 0.012);
    });
    // 끝 표시 · 다 자른 뒤 천천히 지나가는 재생 막대
    c.fillStyle = '#1d1d1f'; rr(c, wx + Lv - u * 0.002, mid - wh * 0.32, u * 0.004, wh * 0.64, u * 0.002); c.fill();
    if (phA > 0) {
      c.save(); c.globalAlpha *= phA; c.fillStyle = P;
      c.fillRect(phx - u * 0.0014, wy - u * 0.004, u * 0.0028, wh + u * 0.008); dot(c, phx, wy - u * 0.004, u * 0.0055, P);
      c.restore();
    }
    c.restore();
    c.restore();
  }
});

add({
  id: 'lockon', cat: 'edit', ko: '락온', desc: '얼굴에 모서리 괄호 네 개가 조여 들며 잠기고, 화면이 얼굴을 따라 살짝 다가가요',
  thumbT: 2.6,
  fields: [
    { k: 'NAME', ko: '이름표', v: '쿼카쌤' },
    { k: 'STATE', ko: '상태', v: '추적 중' },
    { k: 'CONF', ko: '숫자', v: '98%' },
    { k: 'ZOOM', ko: '확대', v: 1.12, num: [1, 1.3, 0.01] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const Z = clamp(+F.ZOOM || 1.12, 1, 1.4), z = easeIO((A.t - 0.1) / 1.8);
    const v = edView(A, 1 + (Z - 1) * z, lerp(f.x, W / 2, 0.45 * z), lerp(f.y, H * (W > H ? 0.47 : 0.43), 0.45 * z));
    edShot(A, v);
    // 가장자리를 살짝 눌러 시선을 얼굴로
    const vg = c.createRadialGradient(v.x, v.y, v.r * 1.7, v.x, v.y, Math.hypot(W, H) * 0.65);
    vg.addColorStop(0, 'rgba(6,9,18,0)'); vg.addColorStop(1, `rgba(6,9,18,${(0.32 * z).toFixed(3)})`);
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    const lk = spring((A.t - 0.2) * 0.95), a = ease((A.t - 0.05) / 0.3), settle = clamp((A.t - 1.7) / 0.8);
    const hw0 = v.r * 1.22, hh0 = v.r * 1.42, br = 1 + 0.012 * Math.sin(A.T * 1.6) * settle;
    const sc = (1 + 0.75 * (1 - lk)) * br, hw = hw0 * sc, hh = hh0 * sc, rot = 0.2 * (1 - clamp(lk, 0, 1.3)), L = Math.min(hw, hh) * 0.3;
    const cl = ease((A.t - 0.95) / 0.5);
    // 이름표 자리 (괄호 아래 가운데, 자리가 없으면 위)
    const sz = u * 0.022, pad = u * 0.018, ph = u * 0.05, dr = u * 0.0065, na = A.t - 1.0, conf = roll(F.CONF, ease(na / 0.9));
    font(c, sz, 700); const w1 = c.measureText(F.NAME || '').width;
    font(c, sz, 500); const w2 = c.measureText(`${F.STATE || ''} · ${conf}`).width;
    font(c, sz * 0.8, 500); const w3 = c.measureText('예시').width;
    const pw = pad * 2 + dr * 2 + u * 0.036 + w1 + w2 + w3, px = clamp(v.x - pw / 2, u * 0.04, W - u * 0.04 - pw);
    let py = v.y + hh0 + u * 0.03;
    const tagUp = py + ph > H - u * 0.04;
    if (tagUp) py = Math.max(u * 0.04, v.y - hh0 - u * 0.03 - ph);
    // 십자선: 괄호 바깥으로 짧게, 끝은 옅게 사라짐
    if (cl > 0) {
      c.save(); c.globalAlpha *= cl; c.lineWidth = Math.max(1, u * 0.0016);
      const g = u * 0.014, len = v.r * 1.5;
      const hair = (x0, y0, dx, dy) => {
        const gr = c.createLinearGradient(x0, y0, x0 + dx * len, y0 + dy * len);
        gr.addColorStop(0, 'rgba(255,255,255,.8)'); gr.addColorStop(0.3, 'rgba(255,255,255,.8)'); gr.addColorStop(0.31, 'rgba(255,255,255,.24)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        c.strokeStyle = gr; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + dx * len, y0 + dy * len); c.stroke();
      };
      hair(v.x - hw0 - g, v.y, -1, 0); hair(v.x + hw0 + g, v.y, 1, 0);
      hair(v.x, (tagUp ? py : v.y - hh0) - g, 0, -1); hair(v.x, (tagUp ? v.y + hh0 : py + ph) + g, 0, 1);
      c.restore();
    }
    // 잠기는 순간 한 번 퍼지는 테
    const pk = (A.t - 1.0) / 0.75;
    if (pk > 0 && pk < 1) {
      c.save(); c.globalAlpha *= 0.45 * (1 - pk); c.lineWidth = Math.max(1, u * 0.002); c.strokeStyle = '#ffffff';
      const e = 1 + 0.22 * ease(pk); rr(c, v.x - hw0 * e, v.y - hh0 * e, hw0 * 2 * e, hh0 * 2 * e, u * 0.02); c.stroke(); c.restore();
    }
    // 모서리 괄호 넷
    c.save(); c.globalAlpha *= a; c.translate(v.x, v.y); c.rotate(rot);
    c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = u * 0.012;
    c.strokeStyle = '#ffffff'; c.lineWidth = u * 0.0058; c.lineJoin = 'miter'; c.lineCap = 'butt';
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => {
      c.beginPath(); c.moveTo(sx * (hw - L), sy * hh); c.lineTo(sx * hw, sy * hh); c.lineTo(sx * hw, sy * (hh - L)); c.stroke();
    });
    c.restore();
    // 위 오른쪽: 얼굴 자리 (영문·숫자 줄)
    const ta = ease((A.t - 1.05) / 0.4);
    if (ta > 0) {
      c.save(); c.globalAlpha *= ta * 0.78; c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = u * 0.008;
      const ty = tagUp ? Math.min(H - u * 0.03, v.y + hh0 + u * 0.034) : Math.max(u * 0.04, v.y - hh0 - u * 0.016);
      text(c, `LOCK  X ${(f.x / W).toFixed(2)}  Y ${(f.y / H).toFixed(2)}`, clamp(v.x + hw0, u * 0.3, W - u * 0.04), ty, { size: u * 0.0165, weight: 500, fam: MONO, color: '#ffffff', align: 'right' });
      c.restore();
    }
    // 이름표
    if (na > 0) {
      c.save();
      if (enter(c, A, 1.0, px + pw / 2, py + ph / 2)) {
        glass(A, px, py, pw, ph, ph / 2, true);
        const cy = py + ph / 2; let xx = px + pad + dr;
        const lp = mix(P, '#ffffff', 0.3);
        c.save(); c.globalAlpha *= 0.3 + 0.2 * Math.sin(A.T * 2.2); dot(c, xx, cy, dr * 1.9, lp); c.restore(); dot(c, xx, cy, dr, lp);
        xx += dr + u * 0.012;
        text(c, F.NAME, xx, cy, { size: sz, weight: 700, color: '#ffffff', base: 'middle' }); xx += w1 + u * 0.012;
        text(c, `${F.STATE || ''} · ${conf}`, xx, cy, { size: sz, weight: 500, color: 'rgba(255,255,255,.72)', base: 'middle' }); xx += w2 + u * 0.012;
        text(c, '예시', xx, cy, { size: sz * 0.8, weight: 500, color: 'rgba(255,255,255,.42)', base: 'middle' });
      }
      c.restore();
    }
  }
});

/* 린 인: 말 시작(너무 붙은 건 건너뜀)마다 한 번씩 */
const edBeats = A => {
  if (!A.cues.length) { const out = []; for (let t = 0.12; t < A.t + 3; t += 2.6) out.push(t); return out; }
  const out = [0.12];
  A.cues.forEach(x => { if (x - out[out.length - 1] >= 1.1) out.push(x); });
  return out;
};
const edPunch = dt => dt < 0 ? 0 : dt < 0.16 ? ease(dt / 0.16) : dt < 0.32 ? 1 : Math.exp(-(dt - 0.32) / 1.1);

add({
  id: 'leanin', cat: 'edit', ko: '린 인', desc: '말을 시작할 때마다 화면이 얼굴 쪽으로 훅 다가갔다 천천히 풀리고, 턱 아래 낱말이 하나씩 떠요', cue: true,
  thumbT: 3.25,
  fields: [
    { k: 'WORDS', ko: '강조 낱말', v: ['핵심', '질문', '함께', '성장'], list: true },
    { k: 'ZOOM', ko: '다가가는 정도', v: 1.15, num: [1.05, 1.3, 0.01] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const beats = edBeats(A);
    let k = -1; for (let i = 0; i < beats.length; i++) { if (beats[i] <= A.t) k = i; else break; }
    let lvl = 0;
    if (k >= 0) {
      const dt = A.t - beats[k], L0 = k > 0 ? edPunch(beats[k] - beats[k - 1]) : 0;
      lvl = dt < 0.16 ? L0 + (1 - L0) * ease(dt / 0.16) : edPunch(dt);
    }
    const Z = clamp(+F.ZOOM || 1.15, 1, 1.4), v = edView(A, 1 + (Z - 1) * lvl, lerp(f.x, W / 2, 0.15 * lvl), f.y);
    edShot(A, v);
    // 다가갈 때만 가장자리가 살짝 어두워짐
    if (lvl > 0.01) {
      const vg = c.createRadialGradient(v.x, v.y, v.r * 1.8, v.x, v.y, Math.hypot(W, H) * 0.6);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${(0.22 * lvl).toFixed(3)})`);
      c.fillStyle = vg; c.fillRect(0, 0, W, H);
    }
    const words = A.list(F.WORDS);
    if (!words.length || k < 0) return;
    const m = u * 0.05, size0 = u * 0.105;
    // 턱 아래에 자리가 있는지는 가장 다가간 화면으로 한 번 정함 (낱말이 위아래로 오가지 않게)
    const vz = edView(A, Z, lerp(f.x, W / 2, 0.15), f.y), below = vz.y + vz.r * 1.32 + size0 * 1.2 < H - m;
    const place = (s, sz) => {
      font(c, sz, 800); const tw = c.measureText(s).width;
      const cx = clamp(v.x, m + tw / 2, W - m - tw / 2);
      const cy = clamp(below ? v.y + v.r * 1.32 + sz * 0.62 : v.y - v.r * 1.4 - sz * 0.6, m + sz * 0.5, H - m - sz * 0.6);
      return { cx, cy, tw };
    };
    const drawWord = (s, dt, out) => {
      const sz = fitSize(c, s, W - m * 2, size0, 800), pl = place(s, sz);
      const pop = out ? 1 : clamp(spring(dt * 1.35), 0, 1.15), al = out ? 1 - ease(dt / 0.2) : ease(dt / 0.12);
      if (al <= 0) return;
      const sc = out ? 1 - 0.06 * ease(dt / 0.2) : 0.7 + 0.3 * pop;
      c.save(); c.globalAlpha *= al;
      c.translate(pl.cx, pl.cy - (out ? u * 0.02 * ease(dt / 0.2) : 0)); c.scale(sc, sc);
      // 형광펜처럼 글자 아래쪽을 받치는 포인트 띠 (왼쪽부터 그어짐)
      const ul = out ? 1 : ease((dt - 0.06) / 0.3);
      if (ul > 0) { c.fillStyle = P; rr(c, -pl.tw / 2 - sz * 0.1, sz * 0.06, (pl.tw + sz * 0.2) * ul, sz * 0.4, sz * 0.05); c.fill(); }
      c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = u * 0.02; c.shadowOffsetY = u * 0.004;
      text(c, s, 0, 0, { size: sz, weight: 800, color: '#ffffff', align: 'center', base: 'middle' });
      c.restore();
    };
    const dt = A.t - beats[k];
    if (k > 0 && dt < 0.2) drawWord(words[(k - 1) % words.length], dt, true);
    drawWord(words[k % words.length], dt, false);
  }
});

add({
  id: 'hbox', cat: 'edit', ko: '헤드라인 박스', desc: '화면이 살짝 다가가며 위쪽에 두 줄 헤드라인 상자가 한 줄씩 들어와요',
  thumbT: 2.4,
  fields: [
    { k: 'KICKER', ko: '작은 머리글', v: '6학년 사회 · 1차시' },
    { k: 'L1', ko: '첫째 줄', v: '오늘 수업의 질문' },
    { k: 'L2', ko: '둘째 줄 (포인트)', v: '지도는 왜 거꾸로 그릴까?' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    // 위를 축으로 확대: 얼굴이 살짝 내려가며 위에 자리가 남
    const z = easeIO(A.t / 1.6), s = 1 + 0.06 * z, v = edView(A, s, f.x, s * f.y);
    edShot(A, v);
    const L1 = String(F.L1 || ''), L2 = String(F.L2 || ''), K = String(F.KICKER || '');
    if (!L1 && !L2) return;
    const m = u * 0.05, R = v.r * 1.32, base = u * 0.066, minS = u * 0.032;
    font(c, 100, 900); const w100 = Math.max(c.measureText(L1).width, c.measureText(L2).width, 1);
    const kh = K ? u * 0.054 : 0, bhOf = sz => sz * 1.46, gap = u * 0.006;
    const cand = (x, y, maxW, maxH) => {
      const sz = Math.min(base, maxW / (w100 / 100 + 0.84), maxH ? (maxH - kh - gap) / 2.92 : base);
      if (sz < minS) return null;
      const bh = bhOf(sz);
      return { x, y, w: sz * (w100 / 100 + 0.84), h: kh + bh * 2 + gap, sz, bh };
    };
    const leftW = v.x - R - m * 1.6, rightX = v.x + R + m * 0.6;
    const pick = edPick([
      cand(m, m * 1.1, W - m * 2),
      cand(m, m * 1.1, leftW),
      cand(rightX, m * 1.1, W - m - rightX),
      cand(m, m * 0.8, W - m * 2, v.y - R - m * 1.1),   // 위가 좁으면 글자를 줄여서라도 위에
      cand(m, v.y + R + m * 0.4, W - m * 2)
    ], v.x, v.y, R) || cand(m, m, W - m * 2) || { x: m, y: m, sz: minS, bh: bhOf(minS), w: W - m * 2, h: 0 };
    const { x, sz, bh } = pick, padX = sz * 0.42;
    let y = pick.y;
    // 머리글
    if (K) {
      const ka = ease((A.t - 0.05) / 0.4);
      c.save(); c.globalAlpha *= ka; c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = u * 0.012;
      c.fillStyle = P; c.fillRect(x, y + kh * 0.32, u * 0.024 * ka, u * 0.0055);
      text(c, K, x + u * 0.034, y + kh * 0.32 + u * 0.003, { size: u * 0.025, weight: 700, color: '#ffffff', base: 'middle', max: W - x - m - u * 0.034 });
      c.restore();
      y += kh;
    }
    const line = (s, yy, d, bg, fg) => {
      if (!s) return;
      const e = easeIO((A.t - d) / 0.5);
      if (e <= 0) return;
      font(c, sz, 900); const bw = c.measureText(s).width + padX * 2;
      c.save(); c.shadowColor = 'rgba(8,12,24,.28)'; c.shadowBlur = u * 0.024; c.shadowOffsetY = u * 0.007;
      rr(c, x, yy, bw * e, bh, u * 0.004); c.fillStyle = bg; c.fill(); c.restore();
      c.save(); c.beginPath(); c.rect(x, yy, bw * e, bh); c.clip();
      const te = ease((A.t - d - 0.14) / 0.45);
      c.globalAlpha *= te;
      text(c, s, x + padX, yy + bh * 0.53 + (1 - te) * bh * 0.4, { size: sz, weight: 900, color: fg, base: 'middle' });
      c.restore();
    };
    line(L1, y, 0.2, '#ffffff', '#111114');
    line(L2, y + bh + gap, 0.62, P, '#ffffff');
  }
});

/* 고스트 · 클론: 그릴 때마다 새로 만들지 않는 판 */
const edCv = (key, w, h) => { let cv = CACHE.get(key); if (!cv || cv.width !== Math.round(w) || cv.height !== Math.round(h)) { cv = mk(w, h); CACHE.set(key, cv); } return cv; };

add({
  id: 'ghost', cat: 'edit', ko: '고스트 트레일', desc: '사람 뒤로 조금 전 모습들이 포인트 색으로 옅게 겹쳐 남아요. 움직일수록 길게 보여요', depth: true, needs: ['hist'],
  fields: [
    { k: 'N', ko: '남는 모습 수', v: 4, num: [2, 5, 1] },
    { k: 'LAG', ko: '얼마 전까지 (초)', v: 0.6, num: [0.3, 1.2, 0.05] },
    { k: 'TONE', ko: '색조', v: 'point', opts: [['point', '포인트 색'], ['navy', '남색'], ['white', '흰빛']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0 || !A.hasMask) { A.drawPerson(); return; }
    const N = Math.round(clamp(+F.N || 4, 2, 5)), lag = clamp(+F.LAG || 0.6, 0.2, 1.4), k = ease(A.t / 0.8);
    const col = F.TONE === 'white' ? '#ffffff' : F.TONE === 'navy' ? '#1f3460' : P;
    for (let i = N; i >= 1; i--) {   // 오래된 것부터
      const pc = A.past(lag * i / N);
      if (!pc) continue;
      // 오래된 모습일수록 작은 판에 담았다 키워서 부드럽게 (흐림 필터 없이 가볍게)
      const q = 1 / (1.25 + 0.35 * i), tc = edCv(`edGh${i}|${W}x${H}`, pc.width * q, pc.height * q), x = tc.getContext('2d');
      x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, tc.width, tc.height);
      x.imageSmoothingQuality = 'high'; x.drawImage(pc, 0, 0, tc.width, tc.height);
      x.globalCompositeOperation = 'source-atop'; x.fillStyle = rgba(mix(col, '#ffffff', 0.08 * (i - 1)), 0.58 + 0.06 * i); x.fillRect(0, 0, tc.width, tc.height);
      x.globalCompositeOperation = 'source-over';
      // 가만히 있어도 가장자리로 살짝 비치게, 아래 가운데를 축으로 조금씩 벌림
      const sp = 1 + 0.011 * i * k, al = k * (0.55 - 0.38 * (i - 1) / Math.max(1, N - 1));
      c.save(); c.globalAlpha = al;
      c.translate(f.x, H); c.scale(sp, sp); c.translate(-f.x, -H);
      c.drawImage(tc, 0, 0, W, H);
      c.restore();
    }
    A.drawPerson();
  }
});

add({
  id: 'clone', cat: 'edit', ko: '클론 줄', desc: '말을 시작할 때마다 사람 뒤에서 복제 한 명씩 걸어 나와 옆에 줄지어 서요', depth: true, cue: true,
  thumbT: 6.3,
  fields: [
    { k: 'N', ko: '복제 수', v: 4, num: [2, 4, 1] },
    { k: 'LABELS', ko: '머리 위 이름', v: ['1교시', '2교시', '3교시', '4교시'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0 || !A.hasMask) { A.drawPerson(); return; }
    const n = Math.round(clamp(+F.N || 4, 2, 4)), ck = A.checks(n), labels = Array.isArray(F.LABELS) ? F.LABELS : A.list(F.LABELS);
    // 아래로 갈수록 사라지는 사람 판 (반 크기, 한 번만 만들고 매번 다시 칠함)
    const fp = edCv(`edCl|${W}x${H}`, W / 2, H / 2), x = fp.getContext('2d'), fy0 = (f.y + f.r * 1.6) / 2, fy1 = Math.min(H, f.y + f.r * 4.4) / 2;
    x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, fp.width, fp.height); x.drawImage(A.person, 0, 0, fp.width, fp.height);
    x.globalCompositeOperation = 'destination-in';
    const g = x.createLinearGradient(0, fy0, 0, Math.max(fy0 + 1, fy1)); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, fp.width, fp.height);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(228,232,240,.16)'; x.fillRect(0, 0, fp.width, fp.height);
    x.globalCompositeOperation = 'source-over';
    // 자리: 오른쪽 · 왼쪽 · 더 바깥 오른쪽 · 더 바깥 왼쪽
    // 옆자리가 모자라면(세로 화면) 바깥 둘은 뒷줄로: 머리 사이, 조금 위
    const reach = (side, s, d) => Math.max(f.r * 0.6, Math.min(f.r * d, side > 0 ? W - u * 0.03 - f.r * s - f.x : f.x - u * 0.03 - f.r * s));
    const slots = [[1, 0.7, 2.25], [-1, 0.7, 2.25], [1, 0.52, 3.7], [-1, 0.52, 3.7]].slice(0, n).map(([side, s, d], i) => {
      let dx = reach(side, s, d), dy = 0;
      if (i >= 2) { const front = reach(side, 0.7, 2.25); if (dx < front + f.r * 0.9) { dx = (f.r + front) / 2; dy = -f.r * 0.95; } }
      return { i, side, s, dx, dy, at: ck[i] };
    });
    const shown = slots.filter(q => A.t > q.at);
    shown.sort((p, q) => p.s - q.s);   // 먼 줄부터
    shown.forEach(q => {
      const e = A.t - q.at, k = clamp(spring(e * 1.05), 0, 1.1), al = ease(e / 0.4) * (q.s > 0.6 ? 0.82 : 0.6);
      const cx = f.x + q.side * q.dx * (0.25 + 0.75 * k), cy = f.y + q.dy * clamp(k), sc = q.s * (0.92 + 0.08 * clamp(k));
      c.save(); c.globalAlpha = al;
      c.translate(cx, cy); c.scale(sc, sc); c.translate(-f.x, -f.y);
      c.drawImage(fp, 0, 0, W, H);
      c.restore();
      const lb = labels[q.i];
      if (lb) {
        const la = ease((e - 0.35) / 0.4);
        if (la > 0) {
          // 작은 먹빛 알약 이름표 (그림자 없이 가볍게)
          c.save(); c.globalAlpha *= la * (q.s > 0.6 ? 1 : 0.8);
          const sz = u * (q.s > 0.6 ? 0.02 : 0.017), lh = sz * 1.7, ty = Math.max(u * 0.03 + lh / 2, cy - f.r * sc * 1.78);
          font(c, sz, 600); const tw = c.measureText(lb).width, lw = tw + sz * 1.9, lx = clamp(cx - lw / 2, u * 0.02, W - u * 0.02 - lw);
          rr(c, lx, ty - lh / 2, lw, lh, lh / 2); c.fillStyle = 'rgba(13,17,30,.5)'; c.fill();
          dot(c, lx + sz * 0.62, ty, sz * 0.18, mix(P, '#ffffff', 0.3));
          text(c, lb, lx + sz * 1.05, ty + sz * 0.03, { size: sz, weight: 600, color: '#ffffff', base: 'middle' });
          c.restore();
        }
      }
    });
    A.drawPerson();
  }
});
}

/* ==== fx_edit2.js ==== */
/* 편집·카메라 2: 프리즈 스티커 · 일시정지 화살표 · 비포·애프터 · 세로 카드 틀 · 테이프 라벨 */
{
// 손글씨 글꼴은 글자 묶음별로 늦게 받아짐: 쓸 글자를 한 번 미리 불러 두고, 받아지면 다시 그림
const e2Warm = new Set();
function e2Font(fam, s) {
  const key = fam + '|' + s, f = `400 40px ${fam}`;
  if (!s || e2Warm.has(key)) return;
  if (e2Warm.size > 200) e2Warm.clear();
  e2Warm.add(key);
  try {
    if (document.fonts.check(f, s)) return;
    document.fonts.load(f, s).then(() => {
      if (typeof requestDraw === 'function') requestDraw();
      if (typeof thumbsDirty === 'function') thumbsDirty();
    }).catch(() => {});
  } catch (e) {}
}
e2Font(HAND, '질문 던지는 쿼카쌤 6학년 1반 담임 0123456789');
// 네모(x, y, w, h)가 얼굴 원(f.r*k)에 닿는지
const e2Hits = (x, y, w, h, f, k = 1.3) => { const nx = clamp(f.x, x, x + w), ny = clamp(f.y, y, y + h); return Math.hypot(f.x - nx, f.y - ny) < f.r * k; };
// 흉상 모양: 위는 네모, 아래는 어깨처럼 둥글게
function e2Bust(q, x, y, w, h) {
  const R = Math.min(w * 0.4, h * 0.42);
  q.beginPath(); q.moveTo(x, y); q.lineTo(x + w, y); q.lineTo(x + w, y + h - R);
  q.quadraticCurveTo(x + w, y + h, x + w - R, y + h); q.lineTo(x + R, y + h); q.quadraticCurveTo(x, y + h, x, y + h - R); q.closePath();
}
// 붙잡은 순간의 사람으로 흰 테두리 스티커 한 장 (붙잡은 것에 딱 한 번 만들어 둠)
function e2Sticker(sn, A) {
  if (sn.e2s) return sn.e2s;
  const { W, H, u } = A, fc = sn.face, r = fc.r, cut0 = A.hasMask;
  const x0 = clamp(fc.x - r * 2, 0, W), x1 = clamp(fc.x + r * 2, 0, W), y0 = clamp(fc.y - r * 2.05, 0, H), y1 = clamp(fc.y + r * 2.2, 0, H);
  const cw = Math.max(8, x1 - x0), ch = Math.max(8, y1 - y0), k = Math.min(1, u * 0.34 / ch);
  const pw = Math.round(cw * k), ph = Math.round(ch * k), b = Math.max(3, Math.round(ph * 0.034)), pad = b + 3;
  const cut = mk(pw + pad * 2, ph + pad * 2), q = cut.getContext('2d');
  q.save();
  if (cut0) e2Bust(q, pad, pad, pw, ph); else rr(q, pad, pad, pw, ph, ph * 0.05);
  q.clip(); q.drawImage(cut0 ? sn.person : sn.frame, x0, y0, cw, ch, pad, pad, pw, ph); q.restore();
  const out = mk(cut.width, cut.height), g = out.getContext('2d');
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; g.drawImage(cut, Math.cos(a) * b, Math.sin(a) * b); }
  for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * Math.PI * 2; g.drawImage(cut, Math.cos(a) * b * 0.55, Math.sin(a) * b * 0.55); }
  g.globalCompositeOperation = 'source-in'; g.fillStyle = '#ffffff'; g.fillRect(0, 0, out.width, out.height);
  g.globalCompositeOperation = 'source-over'; g.drawImage(cut, 0, 0);
  return (sn.e2s = { c: out, k, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 });
}
// 스티커가 붙을 자리: 세로는 머리 위 띠(모자라면 아래), 가로는 얼굴 옆 넓은 쪽에 위에서부터
function e2Slots(A, n, f) {
  const { W, H, u } = A, m = u * 0.05, R = f.r * 1.4;
  const top = f.y - R - m, bot = H - (f.y + R) - m, lft = f.x - R - m, rgt = W - (f.x + R) - m, side = Math.max(lft, rgt), out = [];
  const useTop = top >= u * 0.16 || top >= bot, band = useTop ? top : bot;
  const shTop = Math.min(band * 0.8, u * 0.34), shSide = side > u * 0.2 ? Math.min(side * 0.84, (H - m * 2) / 2.4, u * 0.32) : 0;
  if (shSide > shTop) {
    const right = rgt >= lft, sh = Math.max(u * 0.15, shSide), bx = right ? W - m - side / 2 : m + side / 2;
    const rot = right ? [0.08, -0.06, 0.04] : [-0.08, 0.06, -0.04];
    for (let i = 0; i < n; i++) out.push({ x: bx + (i % 2 ? -1 : 1) * side * 0.1 * (right ? 1 : -1), y: m + sh * 0.56 + i * sh * 0.8, h: sh, rot: rot[i] });
  } else {
    const sh = Math.max(u * 0.14, shTop), y = useTop ? m + band / 2 : H - m - band / 2;
    const xs = [0.7, 0.3, 0.5], dy = [0.03, 0.09, -0.07], rot = [0.08, -0.09, -0.025];
    for (let i = 0; i < n; i++) out.push({ x: W * xs[i], y: y + dy[i] * sh, h: sh, rot: rot[i] });
  }
  return out;
}

add({
  id: 'freeze', cat: 'edit', ko: '프리즈 스티커', desc: '말을 시작한 순간의 내 모습이 흰 테두리 스티커가 되어 위쪽에 비스듬히 붙어요', cue: true,
  thumbT: 5.2,
  fields: [
    { k: 'N', ko: '스티커 수', v: 3, num: [1, 3, 1] },
    { k: 'LABELS', ko: '스티커 아래 작은 글', v: ['첫 질문', '모둠 생각', '한 줄 정리'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const n = Math.round(clamp(+F.N || 3, 1, 3)), ck = A.checks(n), m = u * 0.035;
    if (A.t <= ck[0]) return;
    // 붙을 자리는 첫 스티커를 붙잡은 순간의 얼굴로 한 번만 정함 (붙은 스티커는 사람을 따라 움직이지 않음)
    const sn0 = A.snap('e2fz0', ck[0]);
    if (!sn0) return;
    const sk = n + '|' + W + 'x' + H;
    if (!sn0.e2slots || sn0.e2sk !== sk) { sn0.e2slots = e2Slots(A, n, sn0.face); sn0.e2sk = sk; }
    const slots = sn0.e2slots;
    const labels = Array.isArray(F.LABELS) ? F.LABELS.map(s => String(s || '').trim()) : A.list(F.LABELS);
    for (let i = 0; i < n; i++) {
      const lt = A.t - ck[i];
      if (lt <= 0) break;
      const sn = i ? A.snap('e2fz' + i, ck[i]) : sn0;
      if (!sn) continue;
      const S = e2Sticker(sn, A), cv = S.c, sl = slots[i];
      const s1 = sl.h / cv.height, sw = cv.width * s1, s0 = 1 / S.k;
      const tx = clamp(sl.x, sw / 2 + m, W - sw / 2 - m), ty = clamp(sl.y, sl.h / 2 + m, H - sl.h / 2 - m);
      const pe = ease(lt / 0.14), e = ease((lt - 0.14) / 0.62), air = Math.sin(Math.PI * e), lift = Math.max(air, pe * (1 - e));
      const press = Math.sin(Math.PI * clamp((lt - 0.62) / 0.24));
      const x = lerp(S.cx, tx, e), y = lerp(S.cy, ty, e) - air * u * 0.05;
      const s = lerp(s0 * (1 + 0.03 * pe), s1, e) * (1 - 0.03 * press);
      const rot = sl.rot * clamp(spring((lt - 0.14) * 1.2), 0, 1.3) + Math.sin(A.T * 0.6 + i * 2.1) * 0.005 * ease((lt - 1) / 1.5);
      c.save();
      c.globalAlpha = ease(lt / 0.1);
      c.translate(x, y); c.rotate(rot);
      c.save();
      c.shadowColor = 'rgba(10,14,28,.3)'; c.shadowBlur = u * (0.012 + 0.035 * lift); c.shadowOffsetY = u * (0.005 + 0.02 * lift);
      c.scale(s, s); c.drawImage(cv, -cv.width / 2, -cv.height / 2);
      c.restore();
      // 붙은 뒤: 그 순간의 시각 + 작은 글
      const pa = ease((lt - 0.72) / 0.35);
      if (pa > 0) {
        const lab = fmt(A.T - A.t + ck[i]) + (labels[i] ? '  ·  ' + labels[i] : ''), ph = u * 0.044;
        font(c, u * 0.02, 600);
        const pw = c.measureText(lab).width + ph * 0.9, py = sl.h * 0.5 - ph * 0.55;
        c.globalAlpha *= pa;
        c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = u * 0.012; c.shadowOffsetY = u * 0.003;
        rr(c, -pw / 2, py + (1 - pa) * u * 0.01, pw, ph, ph / 2); c.fillStyle = 'rgba(22,24,30,.88)'; c.fill();
        c.shadowColor = 'transparent';
        text(c, lab, 0, py + ph / 2 + (1 - pa) * u * 0.01, { size: u * 0.02, weight: 600, color: '#ffffff', align: 'center', base: 'middle' });
      }
      c.restore();
    }
  }
});

// 일시정지 이름표 자리 찾기 (멈춘 얼굴 기준이라 멈춰 있는 동안 흔들리지 않음)
function e2Place(c, A, fz, R, note) {
  const { W, H, u } = A, m = u * 0.05, portrait = H > W * 1.1, face = { x: fz.x, y: fz.y, r: R };
  const pref = portrait ? fz.x <= W / 2 : W - fz.x >= fz.x, angs = portrait ? [0.95, 0.65, 1.25, 0.35] : [0.42, 0.72, 0.15, 1.05];
  let best = null;
  for (const sc of [1, 0.82, 0.66]) {
    let nfs = u * 0.105 * sc;
    font(c, nfs, 400, HAND);
    let nw = note ? c.measureText(note).width : 0;
    if (nw > W - m * 2) { nfs *= (W - m * 2) / nw; nw = W - m * 2; }
    const nh = nfs * 0.62;
    for (const side of [pref, !pref]) for (const a of angs) for (const d of [2.85, 3.4]) {
      const ang = side ? -a : Math.PI + a;
      const Lx = clamp(fz.x + Math.cos(ang) * R * d, m + nw / 2, W - m - nw / 2), Ly = clamp(fz.y + Math.sin(ang) * R * d, m * 2.4 + nh / 2, H - m - nh / 2);
      const o = { Lx, Ly, nw, nh, nfs };
      if (!best) best = o;
      if (e2Hits(Lx - nw / 2, Ly - nh, nw, nh * 2, face, 1.25)) continue;
      let vx = fz.x - Lx, vy = fz.y - Ly; const vl = Math.hypot(vx, vy) || 1; vx /= vl; vy /= vl;
      const ex = Math.min((nw / 2 + u * 0.015) / Math.max(1e-3, Math.abs(vx)), (nh * 0.75 + u * 0.015) / Math.max(1e-3, Math.abs(vy)));
      if (vl - ex - R * 1.32 < u * 0.07) continue;
      return o;
    }
  }
  return best;
}

add({
  id: 'pause', cat: 'edit', ko: '일시정지 화살표', desc: '정한 때에 화면이 멈춘 듯 흑백이 되고, 손그림 화살표가 얼굴을 가리키며 손글씨 이름표를 달아요',
  thumbT: 2.4,
  fields: [
    { k: 'NOTE', ko: '손글씨 이름표', v: '질문 던지는 쿼카쌤' },
    { k: 'AT', ko: '멈출 때 (효과 시작 뒤 초)', v: 1, num: [0.2, 60, 0.1] },
    { k: 'HOLD', ko: '다 보인 뒤 멈춰 있는 초', v: 2, num: [1, 8, 0.5] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F } = A;
    const at = clamp(+F.AT || 1, 0.05, 3600), hold = clamp(+F.HOLD || 2, 0.5, 20), lt = A.t - at;
    if (A.t <= 0 || lt < 0) { A.drawFrame(); return; }
    const sn = A.snap('e2pause', at);
    if (!sn) { A.drawFrame(); return; }
    const end = 1.4 + hold, back = clamp((lt - end) / 0.5);
    if (back >= 1) { A.drawFrame(); return; }
    const keep = 1 - easeIO(back), g = ease(lt / 0.4) * keep, fz = sn.face;
    const z = 1 + (0.045 * ease(lt / 0.7) + 0.02 * clamp(lt / end)) * keep;
    // 멈춘 화면 (다시 흐를 때는 아래 살아 있는 화면 위로 옅어짐)
    if (back > 0) A.drawFrame();
    c.save(); c.globalAlpha = keep;
    c.translate(fz.x, fz.y); c.scale(z, z); c.translate(-fz.x, -fz.y);
    c.filter = `grayscale(${g.toFixed(3)}) contrast(${(1 + 0.06 * g).toFixed(3)}) brightness(${(1 - 0.05 * g).toFixed(3)})`;
    c.drawImage(sn.frame, 0, 0);
    c.restore();
    const vg = c.createRadialGradient(fz.x, fz.y, fz.r * 1.6, fz.x, fz.y, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, 'rgba(8,10,16,0)'); vg.addColorStop(1, `rgba(8,10,16,${(0.32 * g).toFixed(3)})`);
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    const oa = 1 - ease(back * 1.8);
    if (oa <= 0) return;
    // 손글씨 이름표 자리: 세로는 머리 위 비스듬히, 가로는 넓은 쪽 옆. 얼굴에 닿거나 화살표가 너무 짧으면 각도·크기를 바꿔 봄
    const m = u * 0.05, R = fz.r * z, note = String(F.NOTE || '').trim();
    e2Font(HAND, note);
    const { Lx, Ly, nw, nh, nfs } = e2Place(c, A, fz, R, note), right = Lx >= W / 2;
    // 일시정지 표시 (이름표 반대쪽 위 모서리)
    const tm = fmt(A.T - A.t + at), bh = u * 0.068, ts = u * 0.025;
    font(c, ts, 600); const w1 = c.measureText('일시정지').width; font(c, ts, 500); const w2 = c.measureText(tm).width;
    const bw = bh * 0.95 + w1 + u * 0.016 + w2 + bh * 0.45;
    let bx = right ? m : W - m - bw, by = m;
    if (e2Hits(bx, by, bw, bh, { x: fz.x, y: fz.y, r: R }) || (Math.abs(bx + bw / 2 - Lx) < (bw + nw) / 2 && Math.abs(by + bh / 2 - Ly) < (bh + nh) / 2 + u * 0.02)) by = H - m - bh;
    c.save(); c.globalAlpha = oa;
    if (enter(c, A, at + 0.12, bx + bw / 2, by + bh / 2)) {
      rr(c, bx, by, bw, bh, bh / 2); c.fillStyle = 'rgba(18,20,26,.74)'; c.fill();
      c.lineWidth = Math.max(1, u * 0.0016); c.strokeStyle = 'rgba(255,255,255,.16)'; c.stroke();
      const ix = bx + bh * 0.52, bar = bh * 0.1, bhh = bh * 0.34;
      rr(c, ix - bar * 1.25, by + bh / 2 - bhh / 2, bar, bhh, bar * 0.3); c.fillStyle = '#ffffff'; c.fill();
      rr(c, ix + bar * 0.25, by + bh / 2 - bhh / 2, bar, bhh, bar * 0.3); c.fill();
      text(c, '일시정지', bx + bh * 0.95, by + bh / 2, { size: ts, weight: 600, color: '#ffffff', base: 'middle' });
      text(c, tm, bx + bh * 0.95 + w1 + u * 0.016, by + bh / 2, { size: ts, weight: 500, color: 'rgba(255,255,255,.55)', base: 'middle' });
    }
    c.restore();
    if (!note) return;
    // 이름표: 왼쪽부터 써지듯
    const wp = easeIO((lt - 0.3) / 0.6);
    c.save(); c.globalAlpha = oa;
    if (wp > 0) {
      c.save(); c.beginPath(); c.rect(Lx - nw / 2 - u * 0.02, Ly - nh * 1.2, (nw + u * 0.04) * wp, nh * 2.6); c.clip();
      c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = u * 0.012; c.shadowOffsetY = u * 0.002;
      text(c, note, Lx, Ly + nh * 0.45, { size: nfs, weight: 400, fam: HAND, color: '#ffffff', align: 'center' });
      c.shadowColor = 'transparent'; c.lineWidth = nfs * 0.03; c.strokeStyle = '#ffffff'; c.lineJoin = 'round'; c.strokeText(note, Lx, Ly + nh * 0.45);
      c.restore();
    }
    // 손그림 화살표: 이름표 쪽에서 얼굴 가장자리로
    let vx = fz.x - Lx, vy = fz.y - Ly; const vl = Math.hypot(vx, vy) || 1; vx /= vl; vy /= vl;
    const ex = Math.min((nw / 2 + u * 0.015) / Math.max(1e-3, Math.abs(vx)), (nh * 0.75 + u * 0.015) / Math.max(1e-3, Math.abs(vy)));
    const sx = Lx + vx * ex, sy = Ly + vy * ex, tipD = R * 1.32;
    const tx = fz.x - vx * tipD, ty = fz.y - vy * tipD, len = Math.hypot(tx - sx, ty - sy);
    if (len > u * 0.04 && Math.hypot(sx - fz.x, sy - fz.y) > tipD) {
      let px = -vy, py = vx;
      const mx = (sx + tx) / 2, my = (sy + ty) / 2;
      if (Math.hypot(mx + px - fz.x, my + py - fz.y) < Math.hypot(mx - px - fz.x, my - py - fz.y)) { px = -px; py = -py; }
      const qx = mx + px * len * 0.3, qy = my + py * len * 0.3, N = 28, ap = easeIO((lt - 0.75) / 0.5);
      if (ap > 0) {
        c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = u * 0.01; c.shadowOffsetY = u * 0.002;
        c.strokeStyle = '#ffffff'; c.lineCap = 'round'; c.lineJoin = 'round';
        const pt = s => { const a = 1 - s; return [a * a * sx + 2 * a * s * qx + s * s * tx, a * a * sy + 2 * a * s * qy + s * s * ty]; };
        c.beginPath();
        const last = Math.max(1, Math.round(N * ap));
        for (let j = 0; j <= last; j++) {
          const s = j / N, [x, y] = pt(s), wob = Math.sin(s * 9 + 1.3) * u * 0.0022;
          if (j) c.lineTo(x + px * wob, y + py * wob); else c.moveTo(x, y);
        }
        c.lineWidth = u * 0.0072; c.stroke();
        const hp = ease((lt - 1.2) / 0.18);
        if (hp > 0) {
          let gx = tx - qx, gy = ty - qy; const gl = Math.hypot(gx, gy) || 1; gx /= gl; gy /= gl;
          const hl = u * 0.038 * hp;
          [0.5, -0.46].forEach(a => {
            const ca = Math.cos(Math.PI - a), sa = Math.sin(Math.PI - a), hx = gx * ca - gy * sa, hy = gx * sa + gy * ca;
            c.beginPath(); c.moveTo(tx, ty); c.lineTo(tx + hx * hl, ty + hy * hl); c.stroke();
          });
        }
      }
    }
    c.restore();
  }
});

add({
  id: 'swipe', cat: 'frame', ko: '비포·애프터', desc: '세로 손잡이가 좌우로 천천히 오가며 왼쪽은 흑백 원본, 오른쪽은 또렷한 컬러에 사람 뒤 포인트 색 원판으로 보여 줘요', depth: true,
  thumbT: 3.2,
  fields: [
    { k: 'BEFORE', ko: '왼쪽 이름표', v: '편집 전' },
    { k: 'AFTER', ko: '오른쪽 이름표', v: '편집 후' },
    { k: 'SPEED', ko: '오가는 빠르기', v: 1, num: [0.3, 2, 0.1] },
    { k: 'TINT', ko: '오른쪽 덧칠', v: 'point', opts: [['point', '사람 뒤 포인트 색 원판'], ['none', '덧칠 없이']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const k = ease(A.t / 0.7), spd = clamp(+F.SPEED || 1, 0.2, 3), m = u * 0.045;
    const sx = W / 2 - W * 0.27 * ease((A.t - 0.15) / 1.4) * Math.sin(A.t * spd * Math.PI / 3.2);
    const vf = `saturate(${(1 + 0.3 * k).toFixed(3)}) contrast(${(1 + 0.07 * k).toFixed(3)})`;
    // 이름표 자리: 위 (얼굴이 위에 닿으면 아래)
    const lh = u * 0.062, ls = u * 0.026;
    const ly = e2Hits(0, m, W, lh, f, 1.35) ? H - m - lh : m;
    const label = (s, x, dark, alignR) => {
      if (!s) return;
      font(c, ls, 600); const w = c.measureText(s).width + lh * 1.05, x0 = alignR ? x - w : x;
      c.save(); c.globalAlpha *= ease((A.t - 0.35) / 0.5);
      rr(c, x0, ly, w, lh, lh / 2); c.fillStyle = dark ? 'rgba(18,20,26,.58)' : 'rgba(255,255,255,.92)'; c.fill();
      dot(c, x0 + lh * 0.5, ly + lh / 2, lh * 0.1, dark ? 'rgba(255,255,255,.55)' : P);
      text(c, s, x0 + lh * 0.75, ly + lh / 2, { size: ls, weight: 600, color: dark ? '#ffffff' : '#1d1d1f', base: 'middle' });
      c.restore();
    };
    // 왼쪽: 흑백 원본
    c.save(); c.beginPath(); c.rect(0, 0, sx, H); c.clip();
    A.drawFrame({ filter: `grayscale(${k.toFixed(3)}) contrast(${(1 - 0.08 * k).toFixed(3)}) brightness(${(1 - 0.03 * k).toFixed(3)})` });
    label(String(F.BEFORE || '').trim(), m, true, false);
    c.restore();
    // 오른쪽: 또렷한 컬러 + 사람 뒤에 포인트 색 원판을 덧칠, 사람은 그 위에
    c.save(); c.beginPath(); c.rect(sx, 0, W - sx, H); c.clip();
    A.drawFrame({ filter: vf });
    if (F.TINT !== 'none' && A.hasMask) {
      const dk = ease((A.t - 0.1) / 0.8), dr = Math.min(f.r * 1.8, u * 0.4) * (0.86 + 0.14 * dk), dcx = f.x + f.r * 0.1, dcy = f.y - f.r * 0.1;
      const g = c.createRadialGradient(dcx - dr * 0.32, dcy - dr * 0.4, dr * 0.08, dcx, dcy, dr);
      g.addColorStop(0, mix(P, '#ffffff', 0.2)); g.addColorStop(1, mix(P, '#000000', 0.08));
      c.save(); c.globalAlpha = dk;
      c.beginPath(); c.arc(dcx, dcy, dr, 0, Math.PI * 2); c.fillStyle = g; c.fill();
      c.beginPath(); c.arc(dcx, dcy, dr * 1.1, 0, Math.PI * 2); c.lineWidth = Math.max(1, u * 0.0022); c.strokeStyle = rgba(P, 0.55); c.stroke();
      c.restore();
      A.drawPerson({ filter: vf, shadow: 'rgba(8,12,30,.28)' });
    }
    label(String(F.AFTER || '').trim(), W - m, false, true);
    c.restore();
    // 손잡이: 얇은 세로줄(얼굴을 지날 땐 옅게) + 둥근 손잡이
    const ka = ease((A.t - 0.1) / 0.5), lw = Math.max(2, u * 0.0032), kr = u * 0.036;
    const dip = clamp(1 - (Math.abs(sx - f.x) - f.r * 0.7) / (f.r * 0.6)) * 0.72;
    const st = y => clamp(y / H);
    const gr = c.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, 'rgba(255,255,255,.95)');
    gr.addColorStop(st(f.y - f.r * 1.6), 'rgba(255,255,255,.95)');
    gr.addColorStop(st(f.y - f.r * 0.9), `rgba(255,255,255,${(0.95 - dip).toFixed(3)})`);
    gr.addColorStop(st(f.y + f.r * 0.9), `rgba(255,255,255,${(0.95 - dip).toFixed(3)})`);
    gr.addColorStop(st(f.y + f.r * 1.6), 'rgba(255,255,255,.95)');
    gr.addColorStop(1, 'rgba(255,255,255,.95)');
    const below = f.y + f.r * 1.3 + kr + u * 0.01, above = f.y - f.r * 1.3 - kr - u * 0.01;
    const ky = below <= H - m - kr ? clamp(Math.max(below, H * 0.78), m + kr, H - m - kr) : clamp(Math.min(above, H * 0.22), m + kr, H - m - kr);
    c.save(); c.globalAlpha = ka;
    c.shadowColor = 'rgba(0,0,0,.28)'; c.shadowBlur = u * 0.01;
    c.fillStyle = gr; c.fillRect(sx - lw / 2, 0, lw, H);
    c.shadowColor = 'rgba(10,14,28,.32)'; c.shadowBlur = u * 0.03; c.shadowOffsetY = u * 0.008;
    const ks = 0.9 + 0.1 * spring(A.t - 0.1);
    dot(c, sx, ky, kr * ks, '#ffffff');
    c.shadowColor = 'transparent';
    c.strokeStyle = '#1d1d1f'; c.lineWidth = Math.max(1.5, u * 0.0042); c.lineCap = 'round'; c.lineJoin = 'round';
    const a = kr * 0.2, gx = kr * 0.38;
    c.beginPath(); c.moveTo(sx - gx + a * 0.75, ky - a); c.lineTo(sx - gx, ky); c.lineTo(sx - gx + a * 0.75, ky + a); c.stroke();
    c.beginPath(); c.moveTo(sx + gx - a * 0.75, ky - a); c.lineTo(sx + gx, ky); c.lineTo(sx + gx - a * 0.75, ky + a); c.stroke();
    c.restore();
  }
});

// 짧은 영상 화면의 줄 아이콘 (흰 선)
function e2Icon(c, k, x, y, s, col, fill) {
  c.save(); c.strokeStyle = col; c.fillStyle = fill || col; c.lineWidth = s * 0.085; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath();
  if (k === 0) {        // 하트
    c.moveTo(x, y + s * 0.36);
    c.bezierCurveTo(x - s * 0.18, y + s * 0.22, x - s * 0.48, y + s * 0.04, x - s * 0.46, y - s * 0.16);
    c.bezierCurveTo(x - s * 0.44, y - s * 0.38, x - s * 0.14, y - s * 0.44, x, y - s * 0.2);
    c.bezierCurveTo(x + s * 0.14, y - s * 0.44, x + s * 0.44, y - s * 0.38, x + s * 0.46, y - s * 0.16);
    c.bezierCurveTo(x + s * 0.48, y + s * 0.04, x + s * 0.18, y + s * 0.22, x, y + s * 0.36);
    c.closePath();
    if (fill) c.fill(); else c.stroke();
  } else if (k === 1) { // 말풍선
    const a0 = Math.PI * 0.7, a1 = a0 + Math.PI * 2 - 0.42;
    c.ellipse(x, y - s * 0.04, s * 0.44, s * 0.36, 0, a0, a1);
    c.lineTo(x - s * 0.4, y + s * 0.38); c.closePath(); c.stroke();
  } else {              // 보내기 화살
    c.moveTo(x - s * 0.4, y + s * 0.3);
    c.quadraticCurveTo(x - s * 0.34, y - s * 0.12, x + s * 0.08, y - s * 0.12);
    c.stroke();
    c.beginPath(); c.moveTo(x + s * 0.06, y - s * 0.38); c.lineTo(x + s * 0.42, y - s * 0.12); c.lineTo(x + s * 0.06, y + s * 0.14); c.closePath();
    c.stroke();
  }
  c.restore();
}

add({
  id: 'reel', cat: 'frame', ko: '세로 카드 틀', desc: '화면이 줄어들며 둥근 세로 카드 속으로 들어가고, 둘레에 짧은 영상 화면처럼 프로필·아이콘·설명이 붙어요',
  thumbT: 3.2,
  fields: [
    { k: 'NAME', ko: '프로필 이름', v: '쿼카쌤 · 6학년 1반' },
    { k: 'CAPTION', ko: '설명 두 줄 (| 로 나눔)', v: '질문 하나로 40분 수업이 달라져요|#수업나눔 #질문수업 · 숫자는 예시' },
    { k: 'COUNTS', ko: '아이콘 숫자', v: ['2.4천', '128', '공유'], list: true },
    { k: 'BG', ko: '카드 둘레', v: 'blur', opts: [['blur', '흐린 영상'], ['light', '밝은 회색'], ['navy', '남색']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const k = easeIO(A.t / 1.0), portrait = H > W * 1.1, bg = F.BG || 'blur';
    // 카드 자리와 크기 (9:16)
    let ch = H * (portrait ? 0.8 : 0.88), cw = ch * 9 / 16;
    if (cw > W * (portrait ? 0.84 : 0.6)) { cw = W * (portrait ? 0.84 : 0.6); ch = cw * 16 / 9; }
    const cx = (W - cw) / 2, cy = (H - ch) / 2, s1 = ch / H;
    const dx1 = clamp(cx + cw / 2 - f.x * s1, cx + cw - W * s1, cx);
    const rx = lerp(0, cx, k), ry = lerp(0, cy, k), rw = lerp(W, cw, k), rh = lerp(H, ch, k), rad = u * 0.045 * k;
    const s = lerp(1, s1, k), dx = lerp(0, dx1, k), dy = lerp(0, cy, k);
    // 둘레 배경
    if (bg === 'light') {
      c.fillStyle = '#eceef2'; c.fillRect(0, 0, W, H);
      const g = c.createRadialGradient(W / 2, H * 0.45, u * 0.1, W / 2, H * 0.45, Math.max(W, H) * 0.7);
      g.addColorStop(0, '#f6f7f9'); g.addColorStop(1, '#e2e4e9'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    } else if (bg === 'navy') {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#22396a'); g.addColorStop(1, '#141f3b'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    } else {
      c.drawImage(A.blur, -W * 0.06, -H * 0.06, W * 1.12, H * 1.12);
      c.fillStyle = 'rgba(10,12,20,.52)'; c.fillRect(0, 0, W, H);
    }
    // 카드 그림자 + 영상
    c.save();
    c.shadowColor = bg === 'light' ? `rgba(16,24,48,${(0.22 * k).toFixed(3)})` : `rgba(0,0,0,${(0.45 * k).toFixed(3)})`; c.shadowBlur = u * 0.07; c.shadowOffsetY = u * 0.022;
    rr(c, rx, ry, rw, rh, rad); c.fillStyle = '#000'; c.fill();
    c.restore();
    c.save(); rr(c, rx, ry, rw, rh, rad); c.clip();
    c.save(); c.translate(dx, dy); c.scale(s, s); A.drawFrame(); c.restore();
    const ku = ease((A.t - 0.75) / 0.5);
    if (ku <= 0) { c.restore(); return; }
    // 위·아래 어둡게 (글자가 잘 보이게)
    let g = c.createLinearGradient(0, ry, 0, ry + rh * 0.17);
    g.addColorStop(0, `rgba(0,0,0,${(0.34 * ku).toFixed(3)})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(rx, ry, rw, rh * 0.17);
    g = c.createLinearGradient(0, ry + rh * 0.66, 0, ry + rh);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${(0.55 * ku).toFixed(3)})`); c.fillStyle = g; c.fillRect(rx, ry + rh * 0.66, rw, rh * 0.34);
    const p = Math.max(u * 0.026, rw * 0.05), inside = portrait || cx + cw + u * 0.15 > W - u * 0.02;
    const shade = () => { c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = u * 0.008; c.shadowOffsetY = u * 0.002; };
    // 위 프로필 줄: 얼굴 동그라미 + 이름 + 팔로우
    const ar = u * 0.025, ax = rx + p + ar, ay = ry + p + ar;
    c.save();
    if (enter(c, A, 0.75, ax, ay)) {
      c.save(); c.beginPath(); c.arc(ax, ay, ar, 0, Math.PI * 2); c.clip();
      c.fillStyle = '#8e8e93'; c.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
      c.drawImage(A.frame, f.x - f.r * 1.3, f.y - f.r * 1.3, f.r * 2.6, f.r * 2.6, ax - ar, ay - ar, ar * 2, ar * 2);
      c.restore();
      c.beginPath(); c.arc(ax, ay, ar, 0, Math.PI * 2); c.lineWidth = Math.max(1.5, u * 0.003); c.strokeStyle = '#ffffff'; c.stroke();
      const nm = String(F.NAME || ''), ns = u * 0.026, fw = u * 0.11;
      font(c, ns, 700); const nmw = Math.min(c.measureText(nm).width, rw - p * 2 - ar * 2 - u * 0.03 - fw - u * 0.05);
      c.save(); shade(); text(c, nm, ax + ar + u * 0.016, ay, { size: ns, weight: 700, color: '#ffffff', base: 'middle', max: Math.max(u * 0.05, nmw) }); c.restore();
      const fx0 = ax + ar + u * 0.016 + Math.max(u * 0.05, nmw) + u * 0.018, fh = u * 0.042;
      rr(c, fx0, ay - fh / 2, fw, fh, u * 0.011); c.lineWidth = Math.max(1, u * 0.0022); c.strokeStyle = 'rgba(255,255,255,.9)'; c.stroke();
      text(c, '팔로우', fx0 + fw / 2, ay + u * 0.0005, { size: u * 0.02, weight: 600, color: '#ffffff', align: 'center', base: 'middle' });
      [-1, 0, 1].forEach(j => dot(c, rx + rw - p - u * 0.006 + j * u * 0.012, ay, u * 0.0032, '#ffffff'));
    }
    c.restore();
    // 아래 설명 두 줄 + 재생 막대
    const lines = String(F.CAPTION || '').split('|').map(x => x.trim()).filter(Boolean).slice(0, 2);
    const iconCol = inside ? u * 0.11 : 0, capW = rw - p * 2 - iconCol, barY = ry + rh - u * 0.016;
    c.save();
    if (lines.length && enter(c, A, 0.95, rx + rw / 2, barY - u * 0.07)) {
      shade();
      const y2 = barY - u * 0.034, y1 = lines.length > 1 ? y2 - u * 0.046 : y2;
      text(c, lines[0], rx + p, y1, { size: u * 0.029, weight: 600, color: '#ffffff', max: capW });
      if (lines[1]) text(c, lines[1], rx + p, y2, { size: u * 0.023, weight: 500, color: 'rgba(255,255,255,.78)', max: capW });
    }
    c.restore();
    const prog = A.dur > 0 ? clamp(A.T / A.dur) : 0, bw = rw - p * 1.2;
    c.save(); c.globalAlpha *= ku;
    rr(c, rx + p * 0.6, barY, bw, u * 0.005, u * 0.0025); c.fillStyle = 'rgba(255,255,255,.28)'; c.fill();
    rr(c, rx + p * 0.6, barY, Math.max(u * 0.005, bw * prog), u * 0.005, u * 0.0025); c.fillStyle = '#ffffff'; c.fill();
    c.restore();
    c.restore();   // 카드 자르기 끝
    // 오른쪽 아이콘 셋 (세로 화면은 카드 안, 가로 화면은 카드 밖)
    const counts = A.list(F.COUNTS), is = u * 0.055, gap = u * 0.12;
    const ix = inside ? rx + rw - p - is * 0.45 : rx + rw + u * 0.075, iy0 = inside ? ry + rh * 0.56 : ry + rh * 0.5;
    const ink = !inside && bg === 'light' ? '#1d1d1f' : '#ffffff', liked = A.checks(1)[0], lk = A.t - liked;
    for (let i = 0; i < 3; i++) {
      const iy = iy0 + i * gap;
      c.save();
      if (enter(c, A, 0.85 + i * 0.07, ix, iy)) {
        if (!inside) dot(c, ix, iy, is * 0.84, bg === 'light' ? '#e4e4e9' : 'rgba(255,255,255,.14)');
        if (inside) shade();
        if (i === 0 && lk > 0) {
          const sp = 0.55 + 0.45 * spring(lk * 1.4), red = !inside && bg === 'light' ? '#c8102e' : '#ee3b3b';
          c.save(); c.translate(ix, iy); c.scale(sp, sp); e2Icon(c, 0, 0, 0, is, red, red); c.restore();
        } else e2Icon(c, i, ix, iy, is, ink);
        c.shadowColor = 'transparent';
        if (counts[i]) {
          if (inside) shade();
          text(c, roll(counts[i], ease((A.t - 0.9 - i * 0.07) / 0.8)), ix, iy + is * (inside ? 0.62 : 1.18) + u * 0.018, { size: u * 0.02, weight: 600, color: ink, align: 'center', max: inside ? u * 0.1 : u * 0.14 });
        }
      }
      c.restore();
    }
  }
});

// 테이프 모양 (가운데 기준, 두 끝은 톱니)
function e2Tape(c, w, h, tooth) {
  const n = Math.max(3, Math.round(h / tooth)), st = h / n, x0 = -w / 2, x1 = w / 2, y0 = -h / 2;
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y0);
  for (let i = 0; i < n; i++) { c.lineTo(x1 - tooth * (0.45 + 0.35 * rnd(i + 3)), y0 + st * (i + 0.5)); c.lineTo(x1, y0 + st * (i + 1)); }
  c.lineTo(x0, y0 + h);
  for (let i = n - 1; i >= 0; i--) { c.lineTo(x0 + tooth * (0.45 + 0.35 * rnd(i + 11)), y0 + st * (i + 0.5)); c.lineTo(x0, y0 + st * i); }
  c.closePath();
}

add({
  id: 'tape', cat: 'frame', ko: '테이프 라벨', desc: '말을 시작하면 가슴께에 테이프 띠가 비스듬히 탁 붙고 손글씨 한 줄이 써져요', cue: true,
  thumbT: 2.6,
  fields: [
    { k: 'TEXT', ko: '손글씨 한 줄', v: '6학년 1반 담임 쿼카쌤' },
    { k: 'COLOR', ko: '테이프 색', v: 'white', opts: [['white', '흰 테이프'], ['cobalt', '포인트 색 테이프']] },
    { k: 'TILT', ko: '기울기 (도)', v: -5, num: [-12, 12, 1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const s = String(F.TEXT || '').trim();
    if (!s) return;
    const lt = A.t - A.checks(1)[0];
    if (lt <= 0) return;
    const m = u * 0.045, th = u * 0.088, pad = th * 0.55, tilt = isFinite(+F.TILT) ? clamp(+F.TILT, -15, 15) : -5, rot = tilt * Math.PI / 180;
    let fs = th * 1.18;
    e2Font(HAND, s);
    font(c, fs, 400, HAND);
    const t0 = c.measureText(s).width, maxW = W - m * 2;
    let tw = t0 + pad * 2;
    if (tw > maxW) { fs *= (maxW - pad * 2) / t0; tw = maxW; }
    const rise = Math.abs(Math.sin(rot)) * tw / 2;
    const cx = clamp(f.x + f.r * 0.12, m + tw / 2, W - m - tw / 2);
    const cy = clamp(Math.max(f.y + f.r * 1.95, f.y + f.r * 1.35 + th / 2 + rise + u * 0.01), m + th / 2 + rise, H - m - th / 2 - rise);
    const cob = F.COLOR === 'cobalt';
    // 탁: 살짝 크게 위에서 내려와 붙고, 한 번 눌림
    const drop = 1 - ease(lt / 0.15), press = Math.sin(Math.PI * clamp((lt - 0.15) / 0.2));
    const sc = 1 + 0.14 * drop - 0.025 * press, r2 = rot + (rot >= 0 ? 1 : -1) * 0.05 * drop;
    c.save();
    c.globalAlpha = ease(lt / 0.1);
    c.translate(cx, cy - u * 0.03 * drop); c.rotate(r2); c.scale(sc, sc);
    c.save();
    c.shadowColor = 'rgba(10,14,28,.24)'; c.shadowBlur = u * (0.01 + 0.03 * drop); c.shadowOffsetY = u * (0.004 + 0.018 * drop);
    e2Tape(c, tw, th, u * 0.012);
    const g = c.createLinearGradient(0, -th / 2, 0, th / 2);
    if (cob) { g.addColorStop(0, mix(P, '#ffffff', 0.12)); g.addColorStop(1, mix(P, '#000000', 0.06)); }
    else { g.addColorStop(0, 'rgba(255,255,255,.97)'); g.addColorStop(1, 'rgba(240,241,244,.94)'); }
    c.fillStyle = g; c.fill();
    c.restore();
    // 테이프 결: 아주 옅은 세로 섬유 몇 줄 + 위 가장자리 빛
    c.save(); e2Tape(c, tw, th, u * 0.012); c.clip();
    c.fillStyle = cob ? 'rgba(255,255,255,.05)' : 'rgba(30,40,70,.035)';
    for (let i = 0; i < 18; i++) c.fillRect(-tw / 2 + rnd(i + 40) * tw, -th / 2, Math.max(1, u * 0.002), th);
    c.fillStyle = cob ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.9)'; c.fillRect(-tw / 2, -th / 2, tw, Math.max(1, u * 0.0022));
    c.restore();
    // 손글씨: 왼쪽부터 써지듯
    const wp = clamp((lt - 0.22) / 0.7);
    if (wp > 0) {
      c.save(); c.beginPath(); c.rect(-tw / 2, -th, pad + (tw - pad * 2) * easeIO(wp) + u * 0.01, th * 2); c.clip();
      const ink = cob ? '#ffffff' : '#1f3460';
      text(c, s, 0, fs * 0.27, { size: fs, weight: 400, fam: HAND, color: ink, align: 'center' });
      c.lineWidth = fs * 0.028; c.strokeStyle = ink; c.lineJoin = 'round'; c.strokeText(s, 0, fs * 0.27);
      c.restore();
    }
    c.restore();
  }
});
}

/* ==== fx_frame2.js ==== */
/* 틀·꾸밈 2: 즉석 사진 · 말풍선 · 따라다니는 이름표 · 필름 프레임 · 캠코더 화면 · 휴대폰 화면 속 */
{
// 손글씨 글꼴은 글자 묶음별로 늦게 받아짐: 쓸 글자를 한 번 미리 불러 두고, 받아지면 다시 그림
const f2Warm = new Set();
function f2Font(fam, s) {
  const key = fam + '|' + s, f = `400 40px ${fam}`;
  if (!s || f2Warm.has(key)) return;
  if (f2Warm.size > 200) f2Warm.clear();
  f2Warm.add(key);
  try {
    if (document.fonts.check(f, s)) return;
    document.fonts.load(f, s).then(() => {
      if (typeof requestDraw === 'function') requestDraw();
      if (typeof thumbsDirty === 'function') thumbsDirty();
    }).catch(() => {});
  } catch (e) {}
}
f2Font(HAND, '우리 반 첫 발표 날 0123456789');
// 한글이 든 줄은 한글 글꼴, 영문·숫자만 있는 줄은 MONO
const f2Han = s => /[ㄱ-ㆎ가-힣]/.test(String(s || ''));
const f2Fam = s => (f2Han(s) ? SANS : MONO);
const f2Two = n => String(Math.max(0, Math.floor(n))).padStart(2, '0');
// 네모(x, y, w, h)가 얼굴 원(f.r*k)에 닿는지
const f2Hits = (x, y, w, h, f, k = 1.3) => { const nx = clamp(f.x, x, x + w), ny = clamp(f.y, y, y + h); return Math.hypot(f.x - nx, f.y - ny) < f.r * k; };
// 지금 몇 번째 말 시작인지 {i, at}: 서로 gap초 넘게 떨어진 말 시작만 셈. 말소리가 없으면 every초마다
function f2Beat(A, gap, every) {
  let i = -1, at = 0, last = -1e9;
  for (const x of A.cues) {
    if (x > A.t) continue;
    if (x > 0.25 && x - last >= gap) { i++; at = x; last = x; }
  }
  if (!A.cues.length && A.t >= 0.4) { i = Math.floor((A.t - 0.4) / every); at = 0.4 + i * every; }
  return { i, at };
}
// 낱말 단위 줄바꿈 (긴 낱말은 글자로 자름)
function f2Wrap(c, s, maxW) {
  const words = String(s || '').trim().split(/\s+/).filter(Boolean), lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (!cur || c.measureText(t).width <= maxW) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  const out = [];
  for (let ln of lines) {
    while (ln.length > 1 && c.measureText(ln).width > maxW) {
      let i = ln.length - 1;
      while (i > 1 && c.measureText(ln.slice(0, i)).width > maxW) i--;
      out.push(ln.slice(0, i)); ln = ln.slice(i).trim();
    }
    if (ln) out.push(ln);
  }
  return out;
}
// 부드럽게 따라가기 (판 크기별로 하나. 되감거나 건너뛰면 바로 그 자리)
const f2Follow = new Map();
function f2Smooth(key, T, x, y, rate) {
  let s = f2Follow.get(key);
  if (!s || T < s.T - 1e-6 || T - s.T > 0.5) {
    if (f2Follow.size > 8) f2Follow.clear();
    s = { T, x, y }; f2Follow.set(key, s); return s;
  }
  const k = 1 - Math.exp(-(T - s.T) * rate);
  s.x += (x - s.x) * k; s.y += (y - s.y) * k; s.T = T;
  return s;
}

/* ---------- 1. 즉석 사진 ---------- */
// 사진이 놓일 자리: 얼굴 옆(넓은 쪽) · 머리 위 · 아래 중에서 가장 크게 놓이는 곳
function f2PolPlace(A, fc) {
  const { W, H, u } = A, m = u * 0.05, R = fc.r * 1.35, cw = 1.13, chh = 1.385, rb = 1.1, cap = u * 0.42;
  const top = fc.y - R - m * 1.4, bot = H - (fc.y + R) - m * 1.4, lft = fc.x - R - m * 1.4, rgt = W - (fc.x + R) - m * 1.4, side = Math.max(lft, rgt);
  const sTop = Math.min(top / (chh * rb), (W - m * 2) / (cw * rb), cap);
  const sBot = Math.min(bot / (chh * rb), (W - m * 2) / (cw * rb), cap);
  const sSide = Math.min(side / (cw * rb), (H - m * 2) / (chh * rb), cap);
  let S, x, y, from, rot;
  if (sSide >= u * 0.2 && sSide >= Math.max(sTop, sBot) * 0.85) {
    const right = rgt >= lft; S = sSide;
    x = right ? W - m - side / 2 - m * 0.2 : m + side / 2 + m * 0.2; y = clamp(fc.y - fc.r * 0.15, m + S * chh * 0.55, H - m - S * chh * 0.55);
    rot = right ? 0.075 : -0.075; from = { x: right ? W + S * 1.2 : -S * 1.2, y: y + S * 0.25, rot: right ? 0.42 : -0.42 };
  } else if (sTop >= sBot * 0.9 || sTop >= u * 0.2) {
    S = Math.max(sTop, u * 0.16);
    const dir = fc.x <= W / 2 ? 1 : -1;
    x = clamp(fc.x + dir * S * 0.55, m + S * cw * 0.6, W - m - S * cw * 0.6); y = Math.max(m + S * chh * 0.52, (fc.y - R) / 2 + m * 0.3);
    rot = -dir * 0.07; from = { x: x + dir * S * 0.5, y: -S * chh * 0.8, rot: -dir * 0.38 };
  } else {
    S = Math.max(sBot, u * 0.16);
    const dir = fc.x <= W / 2 ? 1 : -1;
    x = clamp(fc.x + dir * S * 0.6, m + S * cw * 0.6, W - m - S * cw * 0.6); y = H - m - Math.max(bot, S * chh) / 2;
    rot = dir * 0.065; from = { x: x + dir * S * 0.4, y: H + S * chh * 0.8, rot: dir * 0.4 };
  }
  return { S, x, y, rot, from };
}
// 사진 한 장 (붙잡은 순간에 한 번만 만들어 둠): 흰 테두리 + 아래 넓은 칸
function f2PolCard(A, sn, S) {
  const { W, H } = A, fc = sn.face, b = Math.round(S * 0.065), bb = Math.round(S * 0.32), s = Math.round(S);
  const cv = mk(s + b * 2, s + b + bb), q = cv.getContext('2d');
  const g = q.createLinearGradient(0, 0, cv.width, cv.height);
  g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#f1f2f5');
  q.fillStyle = g; q.fillRect(0, 0, cv.width, cv.height);
  // 얼굴을 가운데 조금 위에 둔 네모 자르기
  const cs = Math.min(Math.max(fc.r * 4.4, Math.min(W, H) * 0.5), W, H);
  const x0 = clamp(fc.x - cs / 2, 0, W - cs), y0 = clamp(fc.y + fc.r * 0.45 - cs / 2, 0, H - cs);
  q.save(); q.filter = 'contrast(1.05) saturate(.9) brightness(1.02)';
  q.drawImage(sn.frame, x0, y0, cs, cs, b, b, s, s); q.restore();
  // 사진 칸 안쪽 그늘과 윤기
  q.strokeStyle = 'rgba(0,0,0,.12)'; q.lineWidth = Math.max(1, s * 0.004); q.strokeRect(b + 0.5, b + 0.5, s - 1, s - 1);
  const gl = q.createLinearGradient(b, b, b + s, b + s);
  gl.addColorStop(0, 'rgba(255,255,255,.16)'); gl.addColorStop(0.42, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(255,255,255,.04)');
  q.fillStyle = gl; q.fillRect(b, b, s, s);
  return { c: cv, b, bb, s };
}
add({
  id: 'polaroid', cat: 'frame', ko: '즉석 사진', desc: '말을 시작한 순간이 부드럽게 찰칵 찍혀, 손글씨 캡션이 달린 즉석 사진으로 한쪽에 비스듬히 놓여요', cue: true,
  thumbT: 4.4,
  fields: [
    { k: 'CAPTION', ko: '사진 아래 손글씨', v: '우리 반 첫 발표 날' },
    { k: 'INK', ko: '글씨 색', v: 'navy', opts: [['navy', '남색 펜'], ['black', '검은 펜'], ['point', '포인트 색']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const at = A.checks(1)[0], lt = A.t - at;
    if (lt <= 0) return;
    const sn = A.snap('f2pol', at);
    if (!sn) return;
    // 찰칵: 하얗게 번쩍이지 않고 아주 옅은 빛이 한 번 스침
    const fl = Math.sin(Math.PI * clamp(lt / 0.6));
    if (fl > 0) { c.save(); c.globalAlpha = 0.17 * fl; c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H); c.restore(); }
    const key = W + 'x' + H;
    if (!sn.f2 || sn.f2.key !== key) { const L = f2PolPlace(A, sn.face); sn.f2 = Object.assign(L, { key, card: f2PolCard(A, sn, L.S) }); }
    const L = sn.f2, cd = L.card, cv = cd.c, mv = clamp((lt - 0.12) / 0.85), e = ease(mv);
    if (lt < 0.12) return;
    const x = lerp(L.from.x, L.x, e), y = lerp(L.from.y, L.y, e);
    const rot = lerp(L.from.rot, L.rot, clamp(spring((lt - 0.12) * 1.05), 0, 1.15)) + Math.sin(A.T * 0.45) * 0.004 * ease((lt - 1.5) / 2);
    const lift = 1 - ease((lt - 0.6) / 0.5);
    c.save();
    c.translate(x, y); c.rotate(rot);
    const cw = cv.width, ch = cv.height;
    c.save();
    c.shadowColor = 'rgba(10,14,28,.32)'; c.shadowBlur = u * (0.018 + 0.03 * lift); c.shadowOffsetY = u * (0.008 + 0.016 * lift);
    c.drawImage(cv, -cw / 2, -ch / 2);
    c.restore();
    // 현상: 짙은 회색에서 사진이 천천히 떠오름
    const dv = 1 - easeIO((lt - 0.5) / 2.3);
    if (dv > 0) {
      c.fillStyle = `rgba(34,38,48,${(0.96 * dv).toFixed(3)})`;
      c.fillRect(-cw / 2 + cd.b, -ch / 2 + cd.b, cd.s, cd.s);
      const sh = c.createLinearGradient(0, -ch / 2 + cd.b, 0, -ch / 2 + cd.b + cd.s);
      sh.addColorStop(0, `rgba(120,130,150,${(0.18 * dv).toFixed(3)})`); sh.addColorStop(1, 'rgba(120,130,150,0)');
      c.fillStyle = sh; c.fillRect(-cw / 2 + cd.b, -ch / 2 + cd.b, cd.s, cd.s);
    }
    // 손글씨 캡션: 왼쪽부터 써지듯
    const cap = String(F.CAPTION || '').trim();
    if (cap) {
      f2Font(HAND, cap);
      const ink = F.INK === 'black' ? '#1d1d1f' : F.INK === 'point' ? P : '#1f3460';
      let fs = cd.bb * 0.5;
      font(c, fs, 400, HAND);
      const tw = c.measureText(cap).width, maxW = cd.s * 0.92;
      if (tw > maxW) fs *= maxW / tw;
      const wp = easeIO((lt - 1.0) / 0.9), cy = ch / 2 - cd.bb * 0.46;
      if (wp > 0) {
        c.save(); c.beginPath(); c.rect(-maxW / 2 - u * 0.01, cy - fs, (maxW + u * 0.02) * wp, fs * 1.6); c.clip();
        text(c, cap, 0, cy + fs * 0.3, { size: fs, weight: 400, fam: HAND, color: ink, align: 'center' });
        c.lineWidth = fs * 0.025; c.strokeStyle = ink; c.lineJoin = 'round'; c.strokeText(cap, 0, cy + fs * 0.3);
        c.restore();
      }
    }
    c.restore();
  }
});

/* ---------- 2. 말풍선 ---------- */
const f2BubLay = new Map();
function f2Bub(c, u, s, capW) {
  const key = s + '|' + Math.round(capW) + '|' + Math.round(u);
  let L = f2BubLay.get(key);
  if (L) return L;
  const pad = u * 0.03, inner = capW - pad * 2;
  let fs = u * 0.036, lines;
  for (;;) {
    font(c, fs, 700);
    lines = f2Wrap(c, s, inner);
    if (lines.length <= 3 || fs <= u * 0.028) break;
    fs *= 0.92;
  }
  if (lines.length > 3) { lines = lines.slice(0, 3); lines[2] = lines[2].replace(/.$/, '…'); }
  // 줄 길이를 고르게: 줄 수가 그대로인 가장 좁은 폭
  if (lines.length > 1) {
    let lo = inner * 0.45, hi = inner;
    for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (f2Wrap(c, s, mid).length <= lines.length) hi = mid; else lo = mid; }
    const bal = f2Wrap(c, s, hi);
    if (bal.length === lines.length) lines = bal;
  }
  const tw = Math.max(...lines.map(l => c.measureText(l).width)), lh = fs * 1.36;
  L = { lines, fs, lh, w: Math.max(tw + pad * 2.1, u * 0.14), h: lines.length * lh + pad * 1.45 };
  if (f2BubLay.size > 60) f2BubLay.clear();
  f2BubLay.set(key, L);
  return L;
}
add({
  id: 'bubble', cat: 'frame', ko: '말풍선', desc: '입 옆 빈 쪽에 둥근 말풍선이 떠서, 말을 시작할 때마다 다음 문장으로 바뀌어요', cue: true, layer: true,
  thumbT: 2.9,
  fields: [
    { k: 'LINES', ko: '말풍선 문장', v: ['안녕하세요! 우리 반 소식을 전할게요', '이번 주에는 모둠 발표가 있었어요', '질문이 정말 많이 나왔어요', '다음 주도 기대해 주세요'], list: true },
    { k: 'SIDE', ko: '말풍선 자리', v: 'auto', opts: [['auto', '넓은 쪽'], ['left', '왼쪽'], ['right', '오른쪽']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const lines = A.list(F.LINES);
    if (!lines.length) return;
    const { i, at } = f2Beat(A, 1.2, 3);
    if (i < 0) return;
    const lt = A.t - at, n = lines.length, cur = lines[i % n], prev = i > 0 ? lines[(i - 1) % n] : null;
    const m = u * 0.045, R = f.r * 1.3, mx = f.x, my = f.y + f.r * 0.42;
    const roomR = W - m - (f.x + R) - u * 0.015, roomL = f.x - R - m - u * 0.015;
    const side = F.SIDE === 'left' ? -1 : F.SIDE === 'right' ? 1 : (roomR >= roomL ? 1 : -1), room = side > 0 ? roomR : roomL;
    const beside = room >= u * 0.3;
    const capW = beside ? Math.min(room, u * 0.56) : Math.min(W - m * 2, u * 0.6);
    const L1 = f2Bub(c, u, cur, capW), L0 = prev != null && prev !== cur ? f2Bub(c, u, prev, capW) : L1;
    const rk = i > 0 ? easeIO(lt / 0.3) : 1, w = lerp(L0.w, L1.w, rk), h = lerp(L0.h, L1.h, rk);
    let x0, y0;
    if (beside) {
      x0 = side > 0 ? f.x + R + u * 0.015 : f.x - R - u * 0.015 - w;
      y0 = f.y - f.r * 0.62 - h * 0.55;
    } else {
      // 머리 위 비스듬히: 넓은 쪽으로 비켜 서서 꼬리가 사선으로 내려오게
      x0 = f.x + side * Math.max(f.r * 0.85, w * 0.32) - w / 2;
      y0 = f.y - R - u * 0.08 - h;
      if (y0 < m) y0 = f.y + R + u * 0.05 > H - m - h ? m : f.y + R + u * 0.08;
    }
    x0 = clamp(x0, m, W - m - w); y0 = clamp(y0, m, H - m - h);
    const rad = Math.min(h / 2, u * 0.055);
    // 꼬리: 말풍선 안쪽에서 입 쪽으로, 얼굴 원 바로 앞에서 멈춤
    const bx = clamp(mx, x0 + rad * 0.9, x0 + w - rad * 0.9), by = clamp(my, y0 + rad * 0.9, y0 + h - rad * 0.9);
    let dx = mx - bx, dy = my - by;
    const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
    const ox = bx - f.x, oy = by - f.y, Rt = f.r * 1.16, qb = ox * dx + oy * dy, qc = ox * ox + oy * oy - Rt * Rt, disc = qb * qb - qc;
    const sHit = disc >= 0 ? -qb - Math.sqrt(disc) : dl;
    const edge = Math.min(Math.abs(dx) > 1e-3 ? (dx > 0 ? x0 + w - bx : bx - x0) / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-3 ? (dy > 0 ? y0 + h - by : by - y0) / Math.abs(dy) : 1e9);
    const tl = Math.min(sHit, edge + u * 0.07), hasTail = tl > edge + u * 0.018;
    const tx = bx + dx * tl, ty = by + dy * tl;
    // 처음엔 꼬리 끝에서 톡 커지고, 문장이 바뀌면 살짝 숨쉼
    const first = i === 0, sp = first ? 0.4 + 0.6 * clamp(spring(lt * 1.25), 0, 1.06) : 1 + 0.025 * Math.sin(Math.PI * clamp(lt / 0.32));
    const ox0 = hasTail ? tx : x0 + w / 2, oy0 = hasTail ? ty : y0 + h;
    c.save();
    if (first) c.globalAlpha = ease(lt / 0.18);
    c.translate(ox0, oy0); c.scale(sp, sp); c.translate(-ox0, -oy0);
    // 몸통과 꼬리는 따로 채움 (겹친 곳이 비지 않게). 그림자 한 번 → 깨끗하게 한 번 더
    const shape = () => {
      rr(c, x0, y0, w, h, rad); c.fill();
      if (hasTail) {
        const px = -dy, py = dx, hb = Math.min(u * 0.032, h * 0.34), bend = (tl - edge) * 0.22;
        const ax = bx + px * hb, ay = by + py * hb, cx2 = bx - px * hb, cy2 = by - py * hb;
        const qx = (bx + tx) / 2 + px * bend, qy = (by + ty) / 2 + py * bend;
        c.beginPath(); c.moveTo(ax, ay); c.quadraticCurveTo(qx + px * hb * 0.25, qy + py * hb * 0.25, tx, ty); c.quadraticCurveTo(qx - px * hb * 0.35, qy - py * hb * 0.35, cx2, cy2); c.closePath(); c.fill();
      }
    };
    c.save();
    c.shadowColor = 'rgba(10,14,28,.26)'; c.shadowBlur = u * 0.035; c.shadowOffsetY = u * 0.01;
    c.fillStyle = '#ffffff'; shape();
    c.restore();
    c.fillStyle = '#ffffff'; shape();
    // 글: 앞 문장은 빨리 사라지고 새 문장이 살짝 올라오며
    const drawLines = (L, a, dy2) => {
      if (a <= 0) return;
      c.save(); c.globalAlpha *= a;
      const top = y0 + h / 2 - (L.lines.length * L.lh) / 2 + L.lh * 0.5 + dy2;
      L.lines.forEach((s, j) => text(c, s, x0 + w / 2, top + j * L.lh, { size: L.fs, weight: 700, color: '#111114', align: 'center', base: 'middle' }));
      c.restore();
    };
    if (!first && L0 !== L1) drawLines(L0, 1 - ease(lt / 0.12), 0);
    drawLines(L1, first ? 1 : ease((lt - 0.1) / 0.25), (1 - ease((lt - 0.1) / 0.3)) * u * 0.012);
    c.restore();
  }
});

/* ---------- 3. 따라다니는 이름표 ---------- */
add({
  id: 'nametag', cat: 'frame', ko: '따라다니는 이름표', desc: '머리 위 작은 이름표가 가는 선으로 머리와 이어져, 얼굴을 부드럽게 따라다녀요', layer: true,
  thumbT: 2.4,
  fields: [
    { k: 'NAME', ko: '이름', v: '쿼카쌤' },
    { k: 'LINE', ko: '한 줄 소개', v: '6학년 1반 · 오늘의 발표자' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const name = String(F.NAME || '').trim(), line = String(F.LINE || '').trim();
    if (!name && !line) return;
    const m = u * 0.045, two = !!(name && line), th = two ? u * 0.098 : u * 0.072, ns = u * 0.031, ls = u * 0.026;
    const pad = th * 0.16, av = th - pad * 2, gapT = u * 0.018;
    font(c, ns, 700); const nw = name ? c.measureText(name).width : 0;
    font(c, ls, 500); const lw = line ? c.measureText(line).width : 0;
    const tmax = Math.min(W - m * 2, u * 0.62) - pad - av - gapT - th * 0.42;
    const textW = Math.min(Math.max(nw, lw), tmax), tw = pad + av + gapT + textW + th * 0.42;
    // 가고 싶은 자리: 머리 위 (가운데 쪽으로 조금). 자리가 없으면 머리 옆
    const R = f.r * 1.3, headTop = f.y - R, dir = f.x <= W / 2 ? 1 : -1;
    let gx, gy, above = true;
    gy = headTop - Math.max(u * 0.05, f.r * 0.42) - th / 2;
    if (gy - th / 2 < m) { gy = m + th / 2; if (gy + th / 2 > headTop - u * 0.015) above = false; }
    if (above) gx = f.x + dir * Math.min(f.r * 0.55, tw * 0.3);
    else {
      const roomR = W - m - (f.x + R), roomL = f.x - R - m, sd = roomR >= roomL ? 1 : -1;
      gx = f.x + sd * (R + u * 0.03 + tw / 2); gy = f.y - f.r * 0.9;
    }
    gx = clamp(gx, m + tw / 2, W - m - tw / 2); gy = clamp(gy, m + th / 2, H - m - th / 2);
    const sm = f2Smooth('nt' + W + 'x' + H, A.T, gx, gy, 4.5);
    const cx = sm.x, cy = sm.y + Math.sin(A.T * 1.1) * u * 0.003, x0 = cx - tw / 2, y0 = cy - th / 2;
    // 이음선: 머리 꼭대기 점 → 이름표 아래 가장자리
    const ax = f.x + dir * f.r * 0.12, ay = f.y - f.r * 1.22;
    const ex = clamp(ax, x0 + th * 0.5, x0 + tw - th * 0.5), ey = ay < y0 ? y0 : y0 + th;
    const lk = easeIO(A.t / 0.45);
    c.save();
    c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = u * 0.008; c.shadowOffsetY = u * 0.0015;
    c.strokeStyle = 'rgba(255,255,255,.92)'; c.lineWidth = Math.max(1.5, u * 0.0028); c.lineCap = 'round';
    c.beginPath(); c.moveTo(ax, ay); c.lineTo(lerp(ax, ex, lk), lerp(ay, ey, lk)); c.stroke();
    c.beginPath(); c.arc(ax, ay, u * 0.0085 * ease(A.t / 0.25), 0, Math.PI * 2); c.fillStyle = '#ffffff'; c.fill();
    c.shadowColor = 'transparent';
    dot(c, ax, ay, u * 0.0045 * ease(A.t / 0.25), P);
    c.restore();
    // 이름표 알약
    c.save();
    if (enter(c, A, 0.28, ex, ey)) {
      c.save();
      c.shadowColor = 'rgba(8,10,20,.35)'; c.shadowBlur = u * 0.03; c.shadowOffsetY = u * 0.01;
      rr(c, x0, y0, tw, th, th / 2); c.fillStyle = 'rgba(22,24,30,.9)'; c.fill();
      c.restore();
      rr(c, x0 + 0.5, y0 + 0.5, tw - 1, th - 1, th / 2); c.lineWidth = Math.max(1, u * 0.0016); c.strokeStyle = 'rgba(255,255,255,.16)'; c.stroke();
      const acx = x0 + pad + av / 2, acy = cy;
      dot(c, acx, acy, av / 2, P);
      const ini = Array.from(name || line)[0] || '';
      text(c, ini, acx, acy + av * 0.03, { size: av * 0.46, weight: 700, color: '#ffffff', align: 'center', base: 'middle', fam: SANS });
      const tx = acx + av / 2 + gapT;
      if (two) {
        text(c, name, tx, cy - th * 0.11, { size: ns, weight: 700, color: '#ffffff', base: 'alphabetic', max: textW });
        text(c, line, tx, cy + th * 0.29, { size: ls, weight: 500, color: 'rgba(255,255,255,.66)', base: 'alphabetic', max: textW });
      } else text(c, name || line, tx, cy + u * 0.0005, { size: ns, weight: 700, color: '#ffffff', base: 'middle', max: textW });
    }
    c.restore();
  }
});

/* ---------- 4. 필름 프레임 ---------- */
function f2Grain() {
  let g = CACHE.get('f2grain');
  if (g) return g;
  const n = 128; g = mk(n, n);
  const x = g.getContext('2d'), im = x.createImageData(n, n), d = im.data;
  for (let i = 0; i < n * n; i++) {
    const v = 128 + (rnd(i * 1.37 + 5) + rnd(i * 0.71 + 911) - 1) * 120, j = i << 2;
    d[j] = d[j + 1] = d[j + 2] = clamp(v, 0, 255); d[j + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  CACHE.set('f2grain', g);
  return g;
}
add({
  id: 'film', cat: 'frame', ko: '필름 프레임', desc: '화면이 뒤로 물러나며 35mm 필름 띠가 둘러지고, 은은한 흑백과 고운 입자가 덮여요',
  thumbT: 3.2,
  fields: [
    { k: 'TONE', ko: '색', v: 'mono', opts: [['mono', '은은한 흑백'], ['faded', '바랜 색']] },
    { k: 'NO', ko: '프레임 번호', v: 12, num: [1, 36, 1] },
    { k: 'EDGE', ko: '필름 가장자리 글', v: 'QUOKA 400' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const port = H > W * 1.05, k = easeIO(A.t / 1.0), mono = F.TONE !== 'faded';
    // 판짜기: 긴 쪽으로 필름이 흐름. 영상은 창에 그대로(자르지 않고) 들어감
    const band = (port ? W : H) * 0.1;
    let ww, wh, wx, wy;
    if (port) { ww = W - band * 2; wh = ww * H / W; wx = band; wy = (H - wh) / 2; }
    else { wh = H - band * 2; ww = wh * W / H; wy = band; wx = (W - ww) / 2; }
    const s1 = ww / W, fl = (port ? wh : ww) * 0.045, rc = u * 0.01;
    const filt = mono
      ? `grayscale(${k.toFixed(3)}) contrast(${(1 + 0.06 * k).toFixed(3)}) brightness(${(1 + 0.03 * k).toFixed(3)})`
      : `saturate(${(1 - 0.42 * k).toFixed(3)}) contrast(${(1 - 0.1 * k).toFixed(3)}) brightness(${(1 + 0.05 * k).toFixed(3)})`;
    // 뒤로 물러나기: 처음엔 창이 화면을 꽉 채움
    const z = lerp(1 / s1, 1, k);
    c.save();
    c.translate(W / 2, H / 2); c.scale(z, z); c.translate(-W / 2, -H / 2);
    c.fillStyle = '#0c0c0e'; c.fillRect(-W, -H, W * 3, H * 3);
    // 앞뒤 칸 (이웃 프레임이 조금 비침)
    const thumbs = A.thumbs, no = Math.round(clamp(+F.NO || 12, 1, 99));
    const nb = [-2, -1, 1, 2];
    nb.forEach(d => {
      const fx = port ? wx : wx + d * (ww + fl), fy = port ? wy + d * (wh + fl) : wy;
      c.save(); rr(c, fx, fy, ww, wh, rc); c.clip();
      c.filter = (mono ? 'grayscale(1) contrast(1.05)' : 'saturate(.55) contrast(.9)') + ' brightness(.62)';
      const im = thumbs.length ? thumbs[(no + d + 40) % thumbs.length] : A.blur;
      cover(c, im, fx, fy, ww, wh);
      c.restore();
    });
    // 지금 칸: 영상 + 아주 느린 흔들림 + 입자 + 가장자리 어둡게
    const wvx = Math.sin(A.T * 1.7) * u * 0.0011, wvy = Math.cos(A.T * 1.3) * u * 0.0009;
    c.save(); rr(c, wx, wy, ww, wh, rc); c.clip();
    c.save(); c.translate(wx + wvx, wy + wvy); c.scale(s1 * 1.004, s1 * 1.004); A.drawFrame({ filter: filt }); c.restore();
    if (!mono) { c.fillStyle = `rgba(214,224,238,${(0.09 * k).toFixed(3)})`; c.fillRect(wx, wy, ww, wh); }
    const tile = f2Grain(), pat = c.createPattern(tile, 'repeat'), gs = Math.max(1, u / 520), fr = Math.floor(A.T * 12);
    c.save();
    c.globalCompositeOperation = 'overlay'; c.globalAlpha = 0.2 * k;
    c.translate(wx - rnd(fr) * 128 * gs, wy - rnd(fr + 0.37) * 128 * gs); c.scale(gs, gs);
    c.fillStyle = pat; c.fillRect(0, 0, ww / gs + 256, wh / gs + 256);
    c.restore();
    const vg = c.createRadialGradient(wx + ww / 2, wy + wh / 2, Math.min(ww, wh) * 0.42, wx + ww / 2, wy + wh / 2, Math.hypot(ww, wh) * 0.56);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${(0.3 * k).toFixed(3)})`);
    c.fillStyle = vg; c.fillRect(wx, wy, ww, wh);
    c.restore();
    // 구멍 줄: 한 칸에 네 구멍씩, 칸에 맞춰
    const pitchF = port ? wh + fl : ww + fl, N = Math.max(4, Math.round(pitchF / (band * 0.95))), pitch = pitchF / N, start = port ? wy : wx;
    const ha = band * 0.46, hl = Math.min(band * 0.36, pitch * 0.48), hr = hl * 0.24, inset = band * 0.6;
    const L = port ? H : W, i0 = Math.floor((-L - start) / pitch) - 1, i1 = Math.ceil((2 * L - start) / pitch) + 1;
    c.fillStyle = '#e8eaee';
    for (let i = i0; i <= i1; i++) {
      const a = start + (i + 0.5) * pitch;
      for (const sd of [0, 1]) {
        const ac = sd ? (port ? W : H) - inset : inset;
        if (port) rr(c, ac - ha / 2, a - hl / 2, ha, hl, hr); else rr(c, a - hl / 2, ac - ha / 2, hl, ha, hr);
        c.fill();
      }
    }
    // 가장자리 글: 프레임 번호(▸ 반 칸 표시)와 필름 이름
    const ts = u * 0.019, edge = String(F.EDGE || '').trim(), ink = 'rgba(232,234,240,.72)', outer = band * 0.18;
    const label = (s, a, side, fam) => {
      c.save();
      const ac = side ? (port ? W : H) - outer : outer;
      if (port) { c.translate(ac, a); c.rotate(side ? Math.PI / 2 : -Math.PI / 2); } else c.translate(a, ac);
      text(c, s, 0, 0, { size: ts, weight: 500, fam, color: ink, align: 'center', base: 'middle' });
      c.restore();
    };
    const tri = (a, side) => {
      const ac = side ? (port ? W : H) - outer : outer, r = ts * 0.32;
      c.save(); if (port) { c.translate(ac, a); c.rotate(side ? Math.PI / 2 : -Math.PI / 2); } else c.translate(a, ac);
      c.beginPath(); c.moveTo(-r * 0.7, -r); c.lineTo(r * 0.9, 0); c.lineTo(-r * 0.7, r); c.closePath(); c.fillStyle = ink; c.fill();
      c.restore();
    };
    for (let d = -3; d <= 3; d++) {
      const f0 = start + d * pitchF, num = no + d;
      if (num < 1) continue;
      label(String(num), f0 + pitchF * 0.12, 0, MONO);
      tri(f0 + pitchF * 0.58 - ts * 1.25, 0);
      label(num + 'A', f0 + pitchF * 0.58, 0, MONO);
      if (edge && d % 2 === 0) label(edge, f0 + pitchF * 0.36, 1, f2Fam(edge));
      else label(String(num), f0 + pitchF * 0.12, 1, MONO);
    }
    c.restore();
  }
});

/* ---------- 5. 캠코더 화면 ---------- */
function f2Battery(c, x, y, w, h, u) {
  c.lineWidth = Math.max(1.5, u * 0.0028); c.strokeStyle = '#ffffff'; c.fillStyle = '#ffffff';
  rr(c, x, y, w, h, h * 0.18); c.stroke();
  rr(c, x + w + u * 0.002, y + h * 0.3, u * 0.005, h * 0.4, u * 0.002); c.fill();
  const p = h * 0.2, bw = (w - p * 2 - p * 0.8) / 3;
  for (let i = 0; i < 3; i++) { rr(c, x + p + i * (bw + p * 0.4), y + p, bw, h - p * 2, h * 0.06); c.fill(); }
}
add({
  id: 'camcorder', cat: 'frame', ko: '캠코더 화면', desc: '모서리 괄호와 숨쉬는 녹화 점, 흐르는 시간 코드·배터리·날짜가 뷰파인더처럼 화면을 둘러요', layer: true,
  thumbT: 3.2,
  fields: [
    { k: 'LABEL', ko: '녹화 표시 글', v: 'REC' },
    { k: 'NOTE', ko: '아래 작은 글', v: '우리 반 브이로그 · 1일차' },
    { k: 'DATE', ko: '날짜 (비우면 오늘)', v: '' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const k = ease(A.t / 0.6), m = u * 0.055, BL = u * 0.075, lw = Math.max(2, u * 0.0055);
    const vg = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.38, W / 2, H / 2, Math.hypot(W, H) * 0.56);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${(0.34 * k).toFixed(3)})`);
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    const shade = () => { c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = u * 0.008; c.shadowOffsetY = u * 0.0015; };
    // 모서리 괄호: 바깥에서 조여 들어옴
    const off = (1 - clamp(spring(A.t * 1.1), 0, 1.1)) * u * 0.05;
    c.save(); c.globalAlpha = ease(A.t / 0.3); shade();
    c.strokeStyle = '#ffffff'; c.lineWidth = lw; c.lineCap = 'butt'; c.lineJoin = 'miter';
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
      const cx = sx < 0 ? m - off : W - m + off, cy = sy < 0 ? m - off : H - m + off;
      c.beginPath(); c.moveTo(cx, cy - sy * BL); c.lineTo(cx, cy); c.lineTo(cx - sx * BL, cy); c.stroke();
    });
    c.restore();
    const ix = m + u * 0.04, iy = m + u * 0.05, ink = '#ffffff';
    // 왼쪽 위: 녹화 점(숨쉼) + 표시 글, 아래 시간 코드
    c.save();
    if (enter(c, A, 0.2, ix + u * 0.08, iy)) {
      shade();
      const br = 0.5 + 0.5 * Math.cos(A.T * Math.PI * 2 / 1.8);
      c.save(); c.globalAlpha *= 0.45 + 0.55 * br; dot(c, ix + u * 0.012, iy, u * 0.013, '#ee3b3b'); c.restore();
      const lab = String(F.LABEL || '').trim();
      if (lab) text(c, lab, ix + u * 0.036, iy + u * 0.001, { size: u * 0.035, weight: 700, fam: f2Fam(lab), color: ink, base: 'middle', max: u * 0.3 });
      const t = Math.max(0, A.t), tc = `${f2Two(t / 3600)}:${f2Two(t / 60 % 60)}:${f2Two(t % 60)}:${f2Two(t % 1 * 30)}`;
      text(c, tc, ix, iy + u * 0.053, { size: u * 0.029, weight: 500, fam: MONO, color: 'rgba(255,255,255,.92)', base: 'middle' });
    }
    c.restore();
    // 오른쪽 위: AF + 배터리
    const bw = u * 0.058, bh = u * 0.028, bx = W - m - u * 0.04 - bw, by = iy - bh / 2;
    c.save();
    if (enter(c, A, 0.3, bx + bw / 2, iy)) {
      shade(); f2Battery(c, bx, by, bw, bh, u);
      text(c, 'AF', bx - u * 0.022, iy + u * 0.001, { size: u * 0.026, weight: 600, fam: MONO, color: ink, align: 'right', base: 'middle' });
    }
    c.restore();
    // 아래: 작은 글 + 날짜 (왼쪽), 시각 (오른쪽)
    const d = new Date(), date = String(F.DATE || '').trim() || `${d.getFullYear()}. ${f2Two(d.getMonth() + 1)}. ${f2Two(d.getDate())}`;
    const hh = d.getHours(), clock = `${hh < 12 ? 'AM' : 'PM'} ${f2Two(hh % 12 || 12)}:${f2Two(d.getMinutes())}`;
    const dy = H - m - u * 0.045, note = String(F.NOTE || '').trim();
    c.save();
    if (enter(c, A, 0.4, ix + u * 0.1, dy)) {
      shade();
      if (note) text(c, note, ix, dy - u * 0.05, { size: u * 0.03, weight: 600, color: ink, base: 'middle', max: W - m * 2 - u * 0.3 });
      text(c, date, ix, dy, { size: u * 0.03, weight: 500, fam: f2Fam(date), color: ink, base: 'middle', max: W * 0.5 });
      text(c, clock, W - m - u * 0.04, dy, { size: u * 0.03, weight: 500, fam: MONO, color: ink, align: 'right', base: 'middle' });
    }
    c.restore();
    // 가운데 작은 십자 (얼굴 위면 아주 옅게)
    const ca = ease((A.t - 0.5) / 0.4) * (Math.hypot(W / 2 - f.x, H / 2 - f.y) < f.r * 1.3 ? 0.3 : 0.85);
    if (ca > 0) {
      c.save(); c.globalAlpha = ca; shade(); c.strokeStyle = '#ffffff'; c.lineWidth = Math.max(1.5, u * 0.003);
      const g0 = u * 0.009, g1 = u * 0.03;
      c.beginPath();
      c.moveTo(W / 2 - g1, H / 2); c.lineTo(W / 2 - g0, H / 2); c.moveTo(W / 2 + g0, H / 2); c.lineTo(W / 2 + g1, H / 2);
      c.moveTo(W / 2, H / 2 - g1); c.lineTo(W / 2, H / 2 - g0); c.moveTo(W / 2, H / 2 + g0); c.lineTo(W / 2, H / 2 + g1);
      c.stroke(); c.restore();
    }
    // 오른쪽 가운데: 줌 눈금 (얼굴에 닿으면 왼쪽으로)
    const zh = Math.min(u * 0.26, H * 0.24), zx0 = W - m - u * 0.03, zy = H / 2 - zh / 2;
    const zx = f2Hits(zx0 - u * 0.03, zy - u * 0.04, u * 0.06, zh + u * 0.08, f) ? m + u * 0.03 : zx0;
    const za = ease((A.t - 0.55) / 0.4);
    if (za > 0 && !f2Hits(zx - u * 0.03, zy - u * 0.04, u * 0.06, zh + u * 0.08, f)) {
      c.save(); c.globalAlpha = za; shade(); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = Math.max(1, u * 0.0022);
      c.beginPath(); c.moveTo(zx, zy); c.lineTo(zx, zy + zh);
      for (let i = 0; i <= 8; i++) { const yy = zy + zh * i / 8, tl = i % 4 === 0 ? u * 0.012 : u * 0.006; c.moveTo(zx - tl, yy); c.lineTo(zx, yy); }
      c.stroke();
      text(c, 'T', zx, zy - u * 0.022, { size: u * 0.022, weight: 600, fam: MONO, color: ink, align: 'center', base: 'middle' });
      text(c, 'W', zx, zy + zh + u * 0.022, { size: u * 0.022, weight: 600, fam: MONO, color: ink, align: 'center', base: 'middle' });
      const zp = 0.62 - 0.08 * Math.sin(A.T * 0.25), my = zy + zh * zp, r = u * 0.009;
      c.beginPath(); c.moveTo(zx + r * 0.4, my); c.lineTo(zx + r * 2, my - r); c.lineTo(zx + r * 2, my + r); c.closePath(); c.fillStyle = '#ffffff'; c.fill();
      c.restore();
    }
  }
});

/* ---------- 6. 휴대폰 화면 속 ---------- */
function f2Icon(c, k, x, y, s) {
  c.save(); c.strokeStyle = '#ffffff'; c.fillStyle = '#ffffff'; c.lineWidth = s * 0.085; c.lineCap = 'round'; c.lineJoin = 'round';
  if (k === 'mic') {
    rr(c, x - s * 0.15, y - s * 0.42, s * 0.3, s * 0.5, s * 0.15); c.stroke();
    c.beginPath(); c.arc(x, y - s * 0.1, s * 0.3, 0.12 * Math.PI, 0.88 * Math.PI); c.stroke();
    c.beginPath(); c.moveTo(x, y + s * 0.2); c.lineTo(x, y + s * 0.38); c.moveTo(x - s * 0.14, y + s * 0.38); c.lineTo(x + s * 0.14, y + s * 0.38); c.stroke();
  } else if (k === 'cam') {
    rr(c, x - s * 0.42, y - s * 0.24, s * 0.56, s * 0.48, s * 0.1); c.stroke();
    c.beginPath(); c.moveTo(x + s * 0.18, y - s * 0.06); c.lineTo(x + s * 0.42, y - s * 0.2); c.lineTo(x + s * 0.42, y + s * 0.2); c.lineTo(x + s * 0.18, y + s * 0.06); c.closePath(); c.stroke();
  } else {   // 끊기: 옆으로 누운 수화기
    c.lineWidth = s * 0.17;
    c.beginPath(); c.arc(x, y + s * 0.3, s * 0.42, Math.PI * 1.2, Math.PI * 1.8); c.stroke();
    [1.2, 1.8].forEach(a => {
      const px = x + Math.cos(Math.PI * a) * s * 0.42, py = y + s * 0.3 + Math.sin(Math.PI * a) * s * 0.42;
      c.save(); c.translate(px, py); c.rotate(Math.PI * a + Math.PI / 2);
      rr(c, -s * 0.12, -s * 0.06, s * 0.24, s * 0.16, s * 0.05); c.fill(); c.restore();
    });
  }
  c.restore();
}
add({
  id: 'phonecall', cat: 'frame', ko: '휴대폰 화면 속', desc: '화면이 휴대폰 속 영상 통화가 돼요. 연결되면 이름과 통화 시간, 둥근 단추 셋, 작은 내 화면이 떠요',
  thumbT: 3.2,
  fields: [
    { k: 'NAME', ko: '통화 상대 이름', v: '쿼카쌤 · 6학년 1반' },
    { k: 'BG', ko: '휴대폰 둘레', v: 'light', opts: [['light', '밝은 회색'], ['navy', '남색'], ['blur', '흐린 영상']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const port = H >= W * 0.95, bg = F.BG || 'light', name = String(F.NAME || '').trim();
    // 휴대폰 크기와 자리
    const asp = 0.47;
    let pw, ph;
    if (port) { ph = H * 0.9; pw = ph * asp; if (pw > W * 0.9) { pw = W * 0.9; ph = pw / asp; } }
    else { pw = W * 0.84; ph = pw * asp; if (ph > H * 0.88) { ph = H * 0.88; pw = ph / asp; } }
    const px = (W - pw) / 2, py = (H - ph) / 2, short = Math.min(pw, ph), b = short * 0.032, orad = short * 0.13, srad = orad - b;
    const sx0 = px + b, sy0 = py + b, sw0 = pw - b * 2, sh0 = ph - b * 2;
    // 영상을 화면에 꽉 차게 (얼굴을 가운데 쪽으로)
    const sc = Math.max(sw0 / W, sh0 / H);
    const vx = clamp(sx0 + sw0 / 2 - f.x * sc, sx0 + sw0 - W * sc, sx0), vy = clamp(sy0 + sh0 * (port ? 0.5 : 0.52) - f.y * sc, sy0 + sh0 - H * sc, sy0);
    // 들어가기: 화면이 줄어 휴대폰 화면이 됨 (화면 속 글·단추는 줄어드는 화면을 따라감)
    const k = easeIO(A.t / 0.85);
    const rx = lerp(0, sx0, k), ry = lerp(0, sy0, k), rw = lerp(W, sw0, k), rh = lerp(H, sh0, k), rad = lerp(0, srad, k);
    const vs = lerp(1, sc, k), vdx = lerp(0, vx, k), vdy = lerp(0, vy, k), bb = b * Math.max(k, 0.0001);
    const sx = rx, sy = ry, sw = rw, sh = rh;
    // 둘레
    if (bg === 'navy') { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#22396a'); g.addColorStop(1, '#141f3b'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    else if (bg === 'blur') { c.drawImage(A.blur, -W * 0.06, -H * 0.06, W * 1.12, H * 1.12); c.fillStyle = 'rgba(10,12,20,.5)'; c.fillRect(0, 0, W, H); }
    else { const g = c.createRadialGradient(W / 2, H * 0.42, u * 0.1, W / 2, H * 0.45, Math.max(W, H) * 0.72); g.addColorStop(0, '#f5f6f8'); g.addColorStop(1, '#dcdfe5'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    // 몸체: 옆 단추 → 그림자 → 검은 테
    const ox = rx - bb, oy = ry - bb, ow = rw + bb * 2, oh = rh + bb * 2, orr = rad + bb;
    c.fillStyle = '#2a2b31';
    if (port) { rr(c, ox - bb * 0.35, oy + oh * 0.2, bb * 0.6, oh * 0.07, bb * 0.2); c.fill(); rr(c, ox - bb * 0.35, oy + oh * 0.29, bb * 0.6, oh * 0.07, bb * 0.2); c.fill(); rr(c, ox + ow - bb * 0.25, oy + oh * 0.24, bb * 0.6, oh * 0.1, bb * 0.2); c.fill(); }
    else { rr(c, ox + ow * 0.2, oy - bb * 0.35, ow * 0.07, bb * 0.6, bb * 0.2); c.fill(); rr(c, ox + ow * 0.29, oy - bb * 0.35, ow * 0.07, bb * 0.6, bb * 0.2); c.fill(); }
    c.save();
    c.shadowColor = bg === 'light' ? `rgba(16,24,48,${(0.3 * k).toFixed(3)})` : `rgba(0,0,0,${(0.5 * k).toFixed(3)})`; c.shadowBlur = u * 0.07; c.shadowOffsetY = u * 0.03;
    rr(c, ox, oy, ow, oh, orr); c.fillStyle = '#16171b'; c.fill();
    c.restore();
    // 화면: 연결 전엔 흐리게, 연결되면 또렷하게
    const tc = 1.15, blurA = ease((A.t - 0.12) / 0.4) * (1 - ease((A.t - tc) / 0.45));
    c.save(); rr(c, rx, ry, rw, rh, rad); c.clip();
    c.save(); c.translate(vdx, vdy); c.scale(vs, vs);
    A.drawFrame();
    if (blurA > 0) { c.globalAlpha = blurA; c.drawImage(A.blur, 0, 0, W, H); c.fillStyle = 'rgba(12,14,22,.42)'; c.fillRect(0, 0, W, H); }
    c.restore();
    const ua = ease((A.t - tc) / 0.4), sa = ease((A.t - 0.5) / 0.4);
    // 위·아래 어둡게
    let g = c.createLinearGradient(0, sy, 0, sy + sh * 0.22);
    g.addColorStop(0, `rgba(0,0,0,${(0.42 * sa).toFixed(3)})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(sx, sy, sw, sh * 0.22);
    g = c.createLinearGradient(0, sy + sh * 0.74, 0, sy + sh);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${(0.45 * sa).toFixed(3)})`); c.fillStyle = g; c.fillRect(sx, sy + sh * 0.74, sw, sh * 0.26);
    const shade = () => { c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = u * 0.008; c.shadowOffsetY = u * 0.0015; };
    const d = new Date(), now = `${d.getHours()}:${f2Two(d.getMinutes())}`;
    // 카메라 구멍과 상태 줄 (세로일 때)
    const ha = ease((A.t - 0.35) / 0.3);
    if (ha > 0) {
      c.save(); c.globalAlpha = ha;
      if (port) dot(c, sx + sw / 2, sy + sh * 0.026, sw * 0.02, '#050506');
      else dot(c, sx + sw * 0.022, sy + sh / 2, sh * 0.02, '#050506');
      c.restore();
    }
    if (port && sa > 0) {
      c.save(); c.globalAlpha = sa; shade();
      const yy = sy + sh * 0.028;
      text(c, now, sx + sw * 0.1, yy, { size: u * 0.024, weight: 600, fam: MONO, color: '#ffffff', base: 'middle' });
      const rx2 = sx + sw * 0.9;
      f2Battery(c, rx2 - u * 0.04, yy - u * 0.009, u * 0.036, u * 0.018, u * 0.7);
      for (let i = 0; i < 4; i++) { const hh = u * 0.006 + i * u * 0.0035; c.fillStyle = '#ffffff'; c.fillRect(rx2 - u * 0.09 + i * u * 0.008, yy + u * 0.009 - hh, u * 0.005, hh); }
      c.restore();
    }
    // 연결 중: 큰 이름 + 점 셋
    const ca = ease((A.t - 0.45) / 0.35) * (1 - ease((A.t - tc) / 0.3));
    if (ca > 0) {
      c.save(); c.globalAlpha = ca; shade();
      const cy = sy + sh * (port ? 0.2 : 0.3);
      text(c, name, sx + sw / 2, cy, { size: u * 0.048, weight: 700, color: '#ffffff', align: 'center', base: 'middle', max: sw * 0.84 });
      text(c, '영상 통화 연결 중', sx + sw / 2 - u * 0.018, cy + u * 0.058, { size: u * 0.027, weight: 500, color: 'rgba(255,255,255,.78)', align: 'center', base: 'middle' });
      font(c, u * 0.027, 500); const dw = c.measureText('영상 통화 연결 중').width;
      for (let i = 0; i < 3; i++) { const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.cos((A.T * 2.2 - i * 0.55) * Math.PI)); c.save(); c.globalAlpha *= a; dot(c, sx + sw / 2 - u * 0.018 + dw / 2 + u * 0.012 + i * u * 0.012, cy + u * 0.064, u * 0.0035, '#ffffff'); c.restore(); }
      c.restore();
    }
    // 화면 속 얼굴 자리 (내 화면이 얼굴을 덮지 않게)
    const ff = { x: vdx + f.x * vs, y: vdy + f.y * vs, r: f.r * vs };
    // 연결됨: 이름 + 통화 시간 (+ 목소리 막대)
    if (ua > 0) {
      c.save(); c.globalAlpha = ua; shade();
      const nx = sx + sw * (port ? 0.07 : 0.045), ny = sy + sh * (port ? 0.085 : 0.12) + (1 - ua) * u * 0.01;
      text(c, name, nx, ny, { size: u * 0.032, weight: 700, color: '#ffffff', base: 'middle', max: sw * (port ? 0.56 : 0.5) });
      const sec = Math.max(0, A.t - tc), tm = `${f2Two(sec / 60)}:${f2Two(sec % 60)}`, ty = ny + u * 0.044;
      for (let i = 0; i < 3; i++) {
        const a = clamp(A.ampAt(A.t - i * 0.06)), hh = u * (0.006 + 0.016 * a * (i === 1 ? 1 : 0.7));
        rr(c, nx + i * u * 0.008, ty - hh / 2, u * 0.0045, hh, u * 0.002); c.fillStyle = '#ffffff'; c.fill();
      }
      text(c, tm, nx + u * 0.032, ty, { size: u * 0.026, weight: 500, fam: MONO, color: 'rgba(255,255,255,.86)', base: 'middle' });
      c.restore();
    }
    // 내 화면 (오른쪽 위 작은 창)
    const pa = ease((A.t - tc - 0.15) / 0.45);
    if (pa > 0) {
      let qw = port ? sw * 0.27 : sw * 0.19, qh = port ? qw * 1.42 : qw * 0.6;
      const qx = () => sx + sw - qw - sw * (port ? 0.05 : 0.03), qy = sy + sh * (port ? 0.065 : 0.07);
      for (let j = 0; j < 3 && f2Hits(qx(), qy, qw, qh, ff, 1.25); j++) { qw *= 0.82; qh *= 0.82; }
      const x2 = qx() + (1 - pa) * u * 0.04, qr = Math.min(qw, qh) * 0.12;
      c.save(); c.globalAlpha = pa;
      c.save(); c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = u * 0.025; c.shadowOffsetY = u * 0.008;
      rr(c, x2, qy, qw, qh, qr); c.fillStyle = '#2c2e36'; c.fill(); c.restore();
      c.save(); rr(c, x2, qy, qw, qh, qr); c.clip();
      const th = A.thumbs.length ? A.thumbs[Math.min(2, A.thumbs.length - 1)] : null;
      if (th) cover(c, th, x2, qy, qw, qh);
      else {
        c.drawImage(A.blur, x2 - qw * 0.2, qy - qh * 0.2, qw * 1.4, qh * 1.4);
        c.fillStyle = 'rgba(255,255,255,.5)';
        dot(c, x2 + qw / 2, qy + qh * 0.42, Math.min(qw, qh) * 0.16, 'rgba(255,255,255,.55)');
        c.beginPath(); c.ellipse(x2 + qw / 2, qy + qh * 0.92, qw * 0.32, qh * 0.26, 0, Math.PI, 0); c.fill();
      }
      c.restore();
      rr(c, x2 + 0.5, qy + 0.5, qw - 1, qh - 1, qr); c.lineWidth = Math.max(1.5, u * 0.003); c.strokeStyle = 'rgba(255,255,255,.9)'; c.stroke();
      c.restore();
    }
    // 둥근 단추 셋: 마이크 · 카메라 · 끊기
    const kinds = ['mic', 'cam', 'end'];
    kinds.forEach((kd, i) => {
      let bx, by, br;
      if (port) { br = sw * 0.08; bx = sx + sw * (0.22 + i * 0.28); by = sy + sh - sh * 0.085; }
      else { br = sh * 0.075; bx = sx + sw - sw * 0.06; by = sy + sh * (0.48 + i * 0.19); }
      c.save();
      if (enter(c, A, 0.7 + i * 0.08, bx, by)) {
        const end = kd === 'end';
        c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = u * 0.02; c.shadowOffsetY = u * 0.006;
        dot(c, bx, by, br, end ? '#c8102e' : 'rgba(255,255,255,.2)'); c.restore();
        if (!end) { c.beginPath(); c.arc(bx, by, br - 0.5, 0, Math.PI * 2); c.lineWidth = Math.max(1, u * 0.0016); c.strokeStyle = 'rgba(255,255,255,.28)'; c.stroke(); }
        f2Icon(c, kd, bx, by, br * 0.95);
      }
      c.restore();
    });
    c.restore();   // 화면 자르기 끝
    // 테 가장자리 빛
    c.save(); rr(c, ox + 0.5, oy + 0.5, ow - 1, oh - 1, orr); c.lineWidth = Math.max(1.5, u * 0.003); c.strokeStyle = `rgba(255,255,255,${(0.16 * k).toFixed(3)})`; c.stroke(); c.restore();
  }
});
}

/* ==== fx_mood.js ==== */
/* 날씨·무대: 창가 빗방울 · 눈 내림 · 무대 조명 (배경의 날씨와 빛을 바꾸고 사람은 또렷하게) */
{
const MD_TAU = Math.PI * 2;
// 칸 숫자 읽기 (빈칸·글자면 기본값)
const mdNum = (v, d, lo, hi) => { const n = parseFloat(v); return Number.isFinite(n) ? clamp(n, lo, hi) : d; };
// 얼굴 둘레에서 옅어지기: 얼굴 원(f.r*1.3) 안이면 0, 조금 떨어지면 1
const mdAway = (f, x, y, r) => clamp((Math.hypot(x - f.x, y - f.y) - r - f.r * 1.3) / (f.r * 0.5));
// 이름·판 크기마다 하나만 두고, key가 바뀔 때만 다시 그리는 판
const mdLayer = (A, name, w, h, key, paint) => {
  const id = `md:${name}:${A.W}x${A.H}`, ww = Math.max(1, Math.round(w)), hh = Math.max(1, Math.round(h));
  let s = CACHE.get(id);
  if (!s || s.width !== ww || s.height !== hh) { s = mk(ww, hh); s.mdKey = null; CACHE.set(id, s); }
  if (s.mdKey !== key) {
    const x = s.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.filter = 'none'; x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, ww, hh); paint(x); s.mdKey = key;
  }
  return s;
};
// 사람 분리 전: 바꾼 배경 위로 얼굴·몸 둘레만 원본이 비치게
const mdWindow = (A, alpha) => {
  const f = A.f, cy = f.y + f.r * 0.9;
  const s = mdLayer(A, 'win', A.W, A.H, null, () => {});
  const x = s.getContext('2d');
  x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, A.W, A.H); x.drawImage(A.frame, 0, 0);
  const g = x.createRadialGradient(f.x, cy, f.r * 1.35, f.x, cy, f.r * 3.2);
  g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalCompositeOperation = 'destination-in'; x.fillStyle = g; x.fillRect(0, 0, A.W, A.H); x.globalCompositeOperation = 'source-over';
  const c = A.ctx; c.save(); c.globalAlpha *= alpha; c.drawImage(s, 0, 0); c.restore();
};
// 글 상자 자리: 얼굴 원과 겹치지 않는 자리 (왼쪽 위 → 오른쪽 위 → 왼쪽 아래). 고른 자리는 얼굴에 닿기 전까지 그대로
const mdPlace = (A, name, w, h, low) => {
  const { W, H, u, f } = A, m = u * 0.06, R = f.r * 1.4;
  const ps = [[m, m], [W - m - w, m], [m, H - low - h]].map(([x, y]) => [clamp(x, m * 0.5, Math.max(m * 0.5, W - w - m * 0.5)), clamp(y, m * 0.5, Math.max(m * 0.5, H - h - m * 0.5))]);
  const gap = ([x, y]) => Math.hypot(clamp(f.x, x, x + w) - f.x, clamp(f.y, y, y + h) - f.y) - R;
  const id = `md:place:${name}:${A.W}x${A.H}`;
  let i = CACHE.get(id);
  if (i == null || gap(ps[i]) < 0) {
    let best = 0, bd = -1e9;
    for (let j = 0; j < ps.length; j++) { const d = gap(ps[j]); if (d > 0) { best = j; break; } if (d > bd) { bd = d; best = j; } }
    i = best; CACHE.set(id, i);
  }
  return ps[i];
};
// 글자 사이 띄우기 (안 되는 브라우저는 그냥)
const mdSpace = (c, em) => { if ('letterSpacing' in c) c.letterSpacing = em ? `${em}px` : '0px'; };

/* ---------- 1. 창가 빗방울 ---------- */
// 물방울 렌즈 판: 가장자리로 갈수록 어둡고, 아래 안쪽엔 모인 빛, 위 왼쪽엔 반짝 점
const MD_LR = 0.42;   // 판 크기에서 물방울 반지름 비율
const mdLens = () => {
  let s = CACHE.get('md:lens');
  if (s) return s;
  const S = 128, cx = S / 2, cy = S / 2, r = S * MD_LR;
  s = mk(S, S); const x = s.getContext('2d');
  // 안쪽: 가장자리로 갈수록 아주 살짝 어둡게
  let g = x.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
  g.addColorStop(0, 'rgba(255,255,255,.05)'); g.addColorStop(0.75, 'rgba(10,16,30,.03)'); g.addColorStop(1, 'rgba(10,16,30,.2)');
  x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, MD_TAU); x.fill();
  x.lineCap = 'round';
  // 아래쪽 안: 모인 빛이 부드럽게 밝음 · 위 가장자리: 어두운 초승달
  x.save(); x.beginPath(); x.arc(cx, cy, r, 0, MD_TAU); x.clip();
  g = x.createRadialGradient(cx, cy + r * 0.62, 0, cx, cy + r * 0.62, r * 0.7);
  g.addColorStop(0, 'rgba(255,255,255,.3)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  x.restore();
  x.save(); x.filter = 'blur(1.5px)';
  x.beginPath(); x.arc(cx, cy, r * 0.92, Math.PI * 1.1, Math.PI * 1.9); x.lineWidth = r * 0.11; x.strokeStyle = 'rgba(6,10,20,.36)'; x.stroke();
  x.restore();
  x.beginPath(); x.arc(cx, cy, r * 0.97, 0, MD_TAU); x.lineWidth = r * 0.035; x.strokeStyle = 'rgba(255,255,255,.26)'; x.stroke();
  // 위 왼쪽 작은 반짝 점
  const hx = cx - r * 0.3, hy = cy - r * 0.46;
  g = x.createRadialGradient(hx, hy, 0, hx, hy, r * 0.18);
  g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.5, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.beginPath(); x.ellipse(hx, hy, r * 0.18, r * 0.11, -0.5, 0, MD_TAU); x.fill();
  CACHE.set('md:lens', s);
  return s;
};
// 물방울 하나: 안에는 흐린 원본이 거꾸로 작게 비치고(굴절), 위에 렌즈 판
const mdDrop = (A, x, y, rx, ry, a, refract) => {
  if (a <= 0.01 || rx < 0.5) return;
  const c = A.ctx;
  c.save(); c.globalAlpha *= a;
  if (refract) {
    c.save(); c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, MD_TAU); c.clip();
    c.save(); c.translate(x, y); c.scale(-0.3, -0.3); c.translate(-x, -y); c.drawImage(A.blur, 0, 0, A.W, A.H); c.restore();
    c.fillStyle = 'rgba(214,226,250,.12)'; c.fillRect(x - rx, y - ry, rx * 2, ry * 2);
    c.restore();
  }
  c.drawImage(mdLens(), x - rx / MD_LR, y - ry / MD_LR, rx * 2 / MD_LR, ry * 2 / MD_LR);
  c.restore();
};
add({
  id: 'rain', ko: '창가 빗방울', cat: 'room', depth: true, thumbT: 3.2,
  desc: '화면 앞 유리창에 빗방울이 맺히고 몇 방울은 천천히 흘러내려요. 배경은 차갑게 가라앉고 사람은 또렷해요',
  fields: [
    { k: 'LINE', ko: '아래 한 줄', v: '비 오는 날, 창가에서 듣는 이야기' },
    { k: 'AMOUNT', ko: '빗방울 양', v: 1, num: [0.4, 1.8, 0.1] },
    { k: 'RUN', ko: '흘러내리는 물방울 수', v: 6, num: [0, 12, 1] },
    { k: 'COOL', ko: '배경 차갑게', v: 0.7, num: [0, 1, 0.05] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const t = A.t, k = ease(t / 1.1), cool = mdNum(F.COOL, 0.7, 0, 1);
    // 배경: 유리 너머처럼 살짝 뿌옇게, 채도·밝기를 낮추고 푸른 회색으로, 위쪽은 흐린 하늘처럼 조금 더 어둡게
    // (전체 화면 filter 대신 섞기 방식만 써서 가볍게)
    c.save();
    c.globalAlpha = k * 0.5; c.imageSmoothingQuality = 'high'; c.drawImage(A.blur, 0, 0, W, H);
    c.globalCompositeOperation = 'saturation'; c.globalAlpha = k * 0.62 * cool; c.fillStyle = '#808080'; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'multiply'; c.globalAlpha = k; c.fillStyle = mix('#ffffff', '#7f95bd', cool); c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'source-over';
    const sky = c.createLinearGradient(0, 0, 0, H * 0.6);
    sky.addColorStop(0, `rgba(12,20,38,${(0.3 * cool).toFixed(3)})`); sky.addColorStop(1, 'rgba(12,20,38,0)');
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    c.restore();
    // 사람: 제 색 그대로 또렷하게
    if (A.hasMask) A.drawPerson({ alpha: k }); else mdWindow(A, k);
    // 유리에 비낀 아주 옅은 빛
    const sh = c.createLinearGradient(0, 0, W, H);
    sh.addColorStop(0, `rgba(255,255,255,${(0.07 * k).toFixed(3)})`); sh.addColorStop(0.4, 'rgba(255,255,255,0)'); sh.addColorStop(1, `rgba(255,255,255,${(0.03 * k).toFixed(3)})`);
    c.fillStyle = sh; c.fillRect(0, 0, W, H);
    // 맺힌 물방울 (자리는 늘 같음). 처음엔 하나씩 맺히고, 몇 방울은 오래 있다가 스르르 마르고 다시 맺힘
    const amt = mdNum(F.AMOUNT, 1, 0.4, 1.8), N = Math.round(clamp(46 * amt * W * H / (u * u), 10, 170));
    for (let i = 0; i < N; i++) {
      const R = j => A.rnd(i * 6.13 + j);
      const x = R(1) * W, y = R(2) * H, r = u * (0.003 + 0.016 * Math.pow(R(3), 2.4));
      const tt = t - (0.1 + 1.3 * R(4));
      if (tt <= 0) continue;
      let local = tt, a = 1;
      if (R(5) < 0.35) { const per = 11 + 16 * R(6); local = tt % per; a = clamp((per - local) / 0.9); }
      const g = ease(local / 0.3), s = 0.5 + 0.5 * g;
      a *= ease(local / 0.12) * mdAway(f, x, y, r);
      mdDrop(A, x, y, r * s, r * s * 1.07, a, r > u * 0.0065);
    }
    // 흘러내리는 물방울: 맺혀서 머물다가 멈칫멈칫 미끄러지고, 지나간 자리에 물길과 작은 방울을 남김
    const NR = Math.round(mdNum(F.RUN, 6, 0, 12));
    for (let i = 0; i < NR; i++) {
      const Q = j => A.rnd(900 + i * 11.3 + j);
      const r0 = u * (0.013 + 0.009 * Q(1)), v = u * (0.07 + 0.08 * Q(2));
      const begin = 0.45 + i * 0.5 + Q(3) * 0.6, y0 = H * (-0.02 + 0.45 * Q(5)), wait = 0.9 + 1.6 * Q(6);
      const travel = (H + r0 * 3 - y0) / v, rest = 1.5 + 2.5 * Q(4), per = wait + travel + rest;
      const T0 = t - begin;
      if (T0 <= 0) continue;
      const n = Math.floor(T0 / per), tc = T0 - n * per;
      const x0 = W * (0.05 + 0.9 * A.rnd(1500 + i * 7.7 + n * 1.37)), ph = Q(7) * MD_TAU;
      const X = yy => x0 + u * 0.006 * Math.sin(yy / u * 7 + ph) + u * 0.003 * Math.sin(yy / u * 17 + ph * 2);
      const ts = tc - wait, w = 2.4;
      const y = ts <= 0 ? y0 : y0 + v * (ts - 0.8 * Math.sin(w * ts) / w);
      const trailA = ts <= travel ? 1 : clamp(1 - (ts - travel) / 1.4);
      // 물길: 마디마다 얼굴 둘레에서는 옅게
      if (y > y0 + r0 && trailA > 0) {
        const seg = 12, yEnd = Math.min(y - r0 * 0.9, H);
        c.save(); c.lineCap = 'butt'; c.lineWidth = r0 * 0.75;
        for (let j = 0; j < seg; j++) {
          const ya = y0 + (yEnd - y0) * j / seg, yb = y0 + (yEnd - y0) * (j + 1) / seg, ym = (ya + yb) / 2;
          const a = trailA * (0.25 + 0.75 * (j + 1) / seg) * mdAway(f, X(ym), ym, 0);
          if (a <= 0.01) continue;
          c.beginPath(); c.moveTo(X(ya), ya); c.lineTo(X(yb), yb); c.strokeStyle = `rgba(226,236,255,${(0.07 * a).toFixed(3)})`; c.stroke();
        }
        c.restore();
        const gap = u * 0.036;
        for (let j = 0; j < 60; j++) {
          const yj = y0 + (j + 0.5 + 0.7 * (A.rnd(1700 + i * 13.1 + j) - 0.5)) * gap;
          if (yj > y - r0 * 1.8 || yj > H) break;
          if (A.rnd(2000 + i * 13.1 + j) < 0.3) continue;
          const rj = r0 * (0.12 + 0.24 * A.rnd(1800 + i * 13.1 + j)), xj = X(yj) + (A.rnd(1900 + i * 13.1 + j) - 0.5) * r0 * 0.9;
          mdDrop(A, xj, yj, rj, rj * 1.1, trailA * clamp(1 - (y - yj) / (H * 0.85)) * mdAway(f, xj, yj, rj), false);
        }
      }
      if (ts <= travel) {
        const grow = ts <= 0 ? 0.45 + 0.55 * ease(tc / wait) : 1, r = r0 * grow * (1 - 0.25 * clamp((y - y0) / H));
        const xs = X(y);
        mdDrop(A, xs, y, r, r * (ts > 0 ? 1.22 : 1.08), ease(tc / 0.25) * mdAway(f, xs, y, r), true);
      }
    }
    // 아래 한 줄
    if (F.LINE) {
      const m = u * 0.06, size = u * 0.032, by = H - m;
      c.save();
      if (enter(c, A, 0.9, m + u * 0.15, by)) {
        c.shadowColor = 'rgba(6,10,20,.45)'; c.shadowBlur = u * 0.02;
        c.fillStyle = 'rgba(255,255,255,.8)'; c.fillRect(m, by - size * 1.8, u * 0.05, Math.max(1, u * 0.0018));
        text(c, F.LINE, m, by, { size, weight: 500, fam: SERIF, color: 'rgba(255,255,255,.95)', max: W - m * 2 });
      }
      c.restore();
    }
  }
});

/* ---------- 2. 눈 내림 ---------- */
// 눈송이 판: 흐린 것(뒤)과 또렷한 것(앞)
const mdFlake = soft => {
  const key = 'md:flake:' + (soft ? 's' : 'h');
  let s = CACHE.get(key);
  if (s) return s;
  const S = 64, h = S / 2; s = mk(S, S); const x = s.getContext('2d');
  const g = x.createRadialGradient(h, h, 0, h, h, h);
  if (soft) { g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
  else { g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.52, 'rgba(255,255,255,1)'); g.addColorStop(0.64, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  CACHE.set(key, s);
  return s;
};
add({
  id: 'snow', ko: '눈 내림', cat: 'room', depth: true, thumbT: 4,
  desc: '사람 뒤로는 작은 눈이 흐릿하게, 앞으로는 큰 눈송이가 또렷하게 천천히 내리고 화면 아래에 눈이 옅게 쌓여요',
  fields: [
    { k: 'TITLE', ko: '제목', v: '첫눈 오는 날' },
    { k: 'SUB', ko: '제목 위 작은 글', v: '우리 반 겨울 이야기' },
    { k: 'AMOUNT', ko: '눈 양', v: 1, num: [0.3, 2, 0.1] },
    { k: 'SPEED', ko: '내리는 빠르기', v: 1, num: [0.3, 2, 0.1] },
    { k: 'WIND', ko: '바람 (− 왼쪽 · + 오른쪽)', v: 0.2, num: [-1, 1, 0.1] },
    { k: 'PILE', ko: '쌓이는 눈', v: 1, num: [0, 1.5, 0.1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const t = A.t, k = ease(t / 1.1), amt = mdNum(F.AMOUNT, 1, 0.3, 2), sp = mdNum(F.SPEED, 1, 0.3, 2), wind = mdNum(F.WIND, 0.2, -1, 1), pile = mdNum(F.PILE, 1, 0, 1.5);
    // 배경: 겨울 오후처럼 푸르스름하게 가라앉히고, 위에서 흰 하늘빛이 옅게
    c.save();
    c.globalCompositeOperation = 'saturation'; c.globalAlpha = k * 0.55; c.fillStyle = '#808080'; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'multiply'; c.globalAlpha = k; c.fillStyle = '#a5b5d2'; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'screen';
    const sky = c.createLinearGradient(0, 0, 0, H * 0.55); sky.addColorStop(0, 'rgba(214,226,246,.22)'); sky.addColorStop(1, 'rgba(214,226,246,0)');
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    c.restore();
    const mX = u * 0.12, SW = W + mX * 2;
    const fall = (i, front) => {
      const R = j => A.rnd(i * 4.71 + (front ? 700 : 300) + j);
      const r = front ? u * (0.009 + 0.008 * R(1)) : u * (0.003 + 0.005 * R(1) * R(1));
      const vy = (front ? u * (0.1 + 0.05 * R(2)) : u * (0.035 + 0.035 * R(2))) * sp, span = H + r * 10;
      const y = (R(3) * span + t * vy) % span - r * 5;
      const sway = Math.sin(t * (0.35 + 0.45 * R(4)) * sp + R(5) * MD_TAU) * u * (front ? 0.035 : 0.02);
      let x = (R(6) * SW + t * vy * wind * 0.7 + sway) % SW; if (x < 0) x += SW;
      const a = (front ? 0.95 : 0.55 + 0.4 * R(7)) * ease((t - R(8) * 0.9) / 0.6);
      return { x: x - mX, y, r, a };
    };
    // 쌓인 눈 높이 (천천히 쌓였다가 머묾)
    const gh = u * 0.085 * pile * (0.3 + 0.7 * ease((t - 0.3) / 8)) * ease(t / 1.2);
    // 뒤 눈: 작고 흐리게
    const NB = Math.round(clamp(110 * amt * W * H / (u * u), 30, 400)), soft = mdFlake(true);
    c.save();
    for (let i = 0; i < NB; i++) {
      const p = fall(i, false);
      if (p.a <= 0.01) continue;
      const D = p.r * 4.4; c.globalAlpha = p.a; c.drawImage(soft, p.x - D / 2, p.y - D / 2, D, D);
    }
    c.restore();
    // 제목 (사람 뒤)
    if (F.TITLE || F.SUB) {
      const ts = u * 0.072, ss = u * 0.028;
      const tw = F.TITLE ? Math.min(W * 0.8, (font(c, ts, 700, SERIF), c.measureText(F.TITLE).width)) : 0;
      const sw = F.SUB ? Math.min(W * 0.8, (font(c, ss, 600), mdSpace(c, ss * 0.12), c.measureText(F.SUB).width)) : 0;
      mdSpace(c, 0);
      const bw = Math.max(tw, sw, u * 0.05), bh = u * 0.03 + (F.SUB ? ss * 1.5 : 0) + (F.TITLE ? ts * 1.05 : 0);
      const [bx, by] = mdPlace(A, 'snow', bw, bh, gh + u * 0.05);
      c.save();
      if (enter(c, A, 0.5, bx + bw / 2, by + bh / 2)) {
        c.shadowColor = 'rgba(14,24,46,.38)'; c.shadowBlur = u * 0.025;
        c.fillStyle = 'rgba(255,255,255,.85)'; c.fillRect(bx, by, u * 0.05, Math.max(1, u * 0.0018));
        let yy = by + u * 0.03;
        if (F.SUB) { mdSpace(c, ss * 0.12); text(c, F.SUB, bx, yy + ss, { size: ss, weight: 600, color: 'rgba(255,255,255,.9)', max: W * 0.8 }); mdSpace(c, 0); yy += ss * 1.5; }
        if (F.TITLE) text(c, F.TITLE, bx, yy + ts * 0.92, { size: ts, weight: 700, fam: SERIF, color: '#ffffff', max: W * 0.8 });
      }
      c.restore();
    }
    // 사람
    if (A.hasMask) A.drawPerson({ alpha: k }); else mdWindow(A, k);
    // 앞 눈: 크고 또렷하게, 얼굴 둘레에서는 옅게
    const NF = Math.round(clamp(6 * amt * W * H / (u * u), 3, 36)), hard = mdFlake(false);
    c.save();
    for (let i = 0; i < NF; i++) {
      const p = fall(i, true), a = p.a * mdAway(f, p.x, p.y, p.r);
      if (a <= 0.01) continue;
      const D = p.r * 3.4; c.globalAlpha = a; c.drawImage(hard, p.x - D / 2, p.y - D / 2, D, D);
    }
    c.restore();
    // 화면 아래 쌓인 눈 (사람 앞, 창틀에 쌓인 듯)
    if (gh > 0.5) {
      const hq = Math.round(gh * 2) / 2;
      const lay = mdLayer(A, 'drift', W, Math.ceil(u * 0.2), `${hq}`, x => {
        const LH = Math.ceil(u * 0.2), top = xx => LH - hq * (0.62 + 0.24 * Math.sin(xx / u * 3.3 + 0.8) + 0.14 * Math.sin(xx / u * 8.1 + 2.2));
        const path = () => { x.beginPath(); x.moveTo(-2, LH + 2); for (let j = 0; j <= 64; j++) { const xx = W * j / 64; x.lineTo(xx, top(xx)); } x.lineTo(W + 2, LH + 2); x.closePath(); };
        const g = x.createLinearGradient(0, LH - hq * 1.05, 0, LH);
        g.addColorStop(0, 'rgba(255,255,255,.97)'); g.addColorStop(0.45, 'rgba(240,245,252,.96)'); g.addColorStop(1, 'rgba(214,225,241,.96)');
        x.save(); path(); x.shadowColor = 'rgba(255,255,255,.6)'; x.shadowBlur = u * 0.03; x.fillStyle = g; x.fill(); x.restore();
        // 눈더미 마루 아래 옅은 푸른 그늘
        x.save(); path(); x.clip();
        x.beginPath(); for (let j = 0; j <= 64; j++) { const xx = W * j / 64; x.lineTo(xx, top(xx) + hq * 0.3); }
        x.lineWidth = hq * 0.32; x.strokeStyle = 'rgba(150,170,206,.16)'; x.filter = `blur(${Math.max(1, hq * 0.12).toFixed(1)}px)`; x.stroke(); x.filter = 'none';
        x.restore();
        x.beginPath(); for (let j = 0; j <= 64; j++) { const xx = W * j / 64; x.lineTo(xx, top(xx) + 0.5); }
        x.lineWidth = Math.max(1, u * 0.0022); x.strokeStyle = 'rgba(255,255,255,.95)'; x.stroke();
      });
      c.drawImage(lay, 0, H - lay.height);
    }
  }
});

/* ---------- 3. 무대 조명 ---------- */
const MD_CLOTH = { wine: '#6e1a2f', navy: '#1f3460' };
// 주름진 천 판: 굵기·밝기가 조금씩 다른 세로 주름 7개 (골은 어둡고 마루는 부드럽게 밝게)
const mdCloth = (A, col) => {
  const key = 'md:cloth2:' + col;
  let s = CACHE.get(key);
  if (s) return s;
  const w = 256, h = 256; s = mk(w, h); const x = s.getContext('2d');
  const dark = mix(col, '#000000', 0.5);
  const n = 7, ws = []; let tot = 0;
  for (let j = 0; j < n; j++) { const v = 0.6 + 0.8 * A.rnd(j * 3.3 + 41); ws.push(v); tot += v; }
  const g = x.createLinearGradient(0, 0, w, 0); let p = 0;
  g.addColorStop(0, dark);
  for (let j = 0; j < n; j++) {
    const a = p / tot, d = ws[j] / tot, hi = mix(col, '#ffffff', 0.06 + 0.12 * A.rnd(j * 5.7 + 77)); p += ws[j];
    g.addColorStop(Math.min(1, a + d * 0.25), mix(col, '#000000', 0.2)); g.addColorStop(Math.min(1, a + d * 0.5), hi);
    g.addColorStop(Math.min(1, a + d * 0.75), mix(col, '#000000', 0.12)); g.addColorStop(Math.min(1, a + d), dark);
  }
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  const v = x.createLinearGradient(0, 0, 0, h);
  v.addColorStop(0, 'rgba(0,0,0,.5)'); v.addColorStop(0.2, 'rgba(0,0,0,.04)'); v.addColorStop(0.7, 'rgba(0,0,0,.1)'); v.addColorStop(1, 'rgba(0,0,0,.5)');
  x.fillStyle = v; x.fillRect(0, 0, w, h);
  CACHE.set(key, s);
  return s;
};
// 옆 막 하나의 안쪽 가장자리 (가장자리에서 잰 거리). 위는 곧게 내려오다 묶인 자리(60%)로 모이고 아래는 살짝 퍼짐
const mdDrapeEdge = (A, side, o) => {
  const { W, H, u, f } = A, wide = W > H;
  const fx = side < 0 ? f.x : W - f.x;
  const lim = Math.max(u * 0.03, fx - f.r * 1.45);
  const fin = Math.min(lim, u * (wide ? 0.21 : 0.15)), st = Math.min(lim, Math.max(fin, fx - f.r * 1.7));
  const e = easeIO(o), ym = H * 0.6;
  return { xt: lerp(st, fin, e), xm: lerp(st, fin * 0.42, e), xb: lerp(st, fin * 0.74, e), ym };
};
const mdEdgeX = (g, y, H) => y < g.ym ? lerp(g.xt, g.xm, easeIO(y / g.ym)) : lerp(g.xm, g.xb, ease((y - g.ym) / (H - g.ym)));
const mdDrape = (x, A, side, g, col) => {
  const { W, H, u } = A, pad = u * 0.03, NS = Math.round(clamp(H / 3, 120, 640)), sh = H / NS, tex = mdCloth(A, col);
  x.save();
  if (side > 0) { x.translate(W, 0); x.scale(-1, 1); }
  const path = () => {
    x.beginPath(); x.moveTo(-pad, -pad);
    for (let i = 0; i <= 48; i++) { const y = H * i / 48; x.lineTo(mdEdgeX(g, y, H), y); }
    x.lineTo(-pad, H + pad); x.closePath();
  };
  x.save(); path(); x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = u * 0.05; x.shadowOffsetX = (side < 0 ? 1 : -1) * u * 0.012; x.fillStyle = mix(col, '#000000', 0.5); x.fill(); x.restore();
  // 천: 높이마다 그 자리 너비로 늘이고 줄여서 주름이 묶인 자리로 모이게
  x.save(); path(); x.clip();
  for (let j = 0; j < NS; j++) {
    const y0 = j * sh, wj = mdEdgeX(g, y0 + sh / 2, H) + pad;
    x.drawImage(tex, 0, tex.height * j / NS, tex.width, tex.height / NS, -pad, y0 - 0.5, wj + 1, sh + 1);
  }
  // 바깥쪽(화면 가장자리)은 어둡게, 조명 쪽 안쪽은 그대로
  const sg = x.createLinearGradient(-pad, 0, Math.max(g.xt, g.xm, g.xb), 0);
  sg.addColorStop(0, 'rgba(0,0,0,.45)'); sg.addColorStop(0.7, 'rgba(0,0,0,.08)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = sg; x.fillRect(-pad, -pad, Math.max(g.xt, g.xm, g.xb) + pad * 2, H + pad * 2);
  x.restore();
  // 안쪽 가장자리에 조명이 살짝 닿은 선
  x.beginPath(); for (let i = 0; i <= 48; i++) { const y = H * i / 48; x.lineTo(mdEdgeX(g, y, H) - u * 0.002, y); }
  x.lineWidth = Math.max(1, u * 0.003); x.strokeStyle = rgba(mix(col, '#ffffff', 0.4), 0.4); x.stroke();
  x.restore();
};
// 위 막 (자락이 아래로 늘어진 가로 주름)
const mdValance = (x, A, col, vh) => {
  const { W, u } = A;
  let n = Math.max(3, Math.round(W / (u * 0.36))); if (n % 2 === 0) n++;
  const sw = W / n, bot = X => vh * (0.7 + 0.3 * Math.sin(Math.PI * ((X % sw) / sw)));
  const shape = () => { x.beginPath(); x.moveTo(-2, -2); x.lineTo(W + 2, -2); for (let i = n * 24; i >= 0; i--) { const X = i * sw / 24; x.lineTo(X, bot(Math.min(X, W - 0.01))); } x.closePath(); };
  x.save(); shape(); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = u * 0.035; x.shadowOffsetY = u * 0.01; x.fillStyle = col; x.fill(); x.restore();
  x.save(); shape(); x.clip();
  const g = x.createLinearGradient(0, 0, 0, vh);
  g.addColorStop(0, mix(col, '#000000', 0.6)); g.addColorStop(0.55, col); g.addColorStop(1, mix(col, '#000000', 0.22));
  x.fillStyle = g; x.fillRect(0, 0, W, vh * 1.1);
  const fold = (i, l, dy) => {
    x.beginPath();
    for (let s = 0; s <= 24; s++) { const fr = s / 24; x.lineTo(i * sw + fr * sw, vh * (0.08 + 0.15 * l) + vh * (0.04 + 0.055 * l) * Math.sin(Math.PI * fr) + dy); }
  };
  for (let i = 0; i < n; i++) for (let l = 1; l <= 4; l++) {
    fold(i, l, 0); x.lineWidth = vh * 0.07; x.strokeStyle = 'rgba(0,0,0,.22)'; x.stroke();
    fold(i, l, -vh * 0.04); x.lineWidth = vh * 0.028; x.strokeStyle = rgba(mix(col, '#ffffff', 0.45), 0.16); x.stroke();
  }
  for (let i = 1; i < n; i++) {   // 자락이 만나는 곳의 깊은 골
    const gg = x.createLinearGradient(i * sw - vh * 0.08, 0, i * sw + vh * 0.08, 0);
    gg.addColorStop(0, 'rgba(0,0,0,0)'); gg.addColorStop(0.5, 'rgba(0,0,0,.35)'); gg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gg; x.fillRect(i * sw - vh * 0.08, 0, vh * 0.16, vh);
  }
  x.restore();
  x.beginPath(); for (let i = 0; i <= n * 24; i++) { const X = i * sw / 24; x.lineTo(X, bot(Math.min(X, W - 0.01)) - u * 0.0015); }
  x.lineWidth = Math.max(1, u * 0.0028); x.strokeStyle = rgba(mix(col, '#ffffff', 0.35), 0.55); x.stroke();
};
// 조명 원뿔 판 (위가 좁고 밝으며 아래로 넓고 옅어짐, 가장자리는 부드럽게)
const mdBeam = () => {
  let s = CACHE.get('md:beam2');
  if (s) return s;
  const w = 200, h = 400; s = mk(w, h); const x = s.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(240,244,255,1)'); g.addColorStop(0.45, 'rgba(240,244,255,.6)'); g.addColorStop(1, 'rgba(240,244,255,.22)');
  x.filter = 'blur(5px)'; x.fillStyle = g;
  x.beginPath(); x.moveTo(w * 0.47, 10); x.lineTo(w * 0.53, 10); x.lineTo(w * 0.94, h - 2); x.lineTo(w * 0.06, h - 2); x.closePath(); x.fill();
  x.globalAlpha = 0.45;   // 가운데 더 밝은 심
  x.beginPath(); x.moveTo(w * 0.485, 10); x.lineTo(w * 0.515, 10); x.lineTo(w * 0.77, h - 2); x.lineTo(w * 0.23, h - 2); x.closePath(); x.fill();
  x.globalAlpha = 1; x.filter = 'none';
  CACHE.set('md:beam2', s);
  return s;
};
add({
  id: 'stage', ko: '무대 조명', cat: 'room', depth: true, thumbT: 3.2,
  desc: '양옆과 위의 무대 막이 걷히며 열리고, 어두워진 무대 위로 조명 원뿔이 사람을 비춰요',
  fields: [
    { k: 'TITLE', ko: '무대 위 작은 글', v: '우리 반 학예회' },
    { k: 'COLOR', ko: '막 색', v: 'wine', opts: [['wine', '와인'], ['navy', '남색']] },
    { k: 'DARK', ko: '무대 어둡기', v: 0.8, num: [0.4, 0.95, 0.05] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const t = A.t, kd = ease(t / 0.9), kl = ease((t - 0.55) / 0.8), col = MD_CLOTH[F.COLOR] || MD_CLOTH.wine, dark = mdNum(F.DARK, 0.8, 0.4, 0.95);
    // 1. 무대를 어둡게
    c.save(); c.globalAlpha = kd; c.fillStyle = `rgba(5,6,12,${dark})`; c.fillRect(0, 0, W, H); c.restore();
    // 2. 위에서 내려오는 조명 원뿔 + 사람 뒤 빛무리 + 빛 속 먼지 (사람 뒤)
    const sx = f.x + (W > H ? u * 0.16 : u * 0.07), sy = -u * 0.1, tx = f.x, ty = f.y + f.r * 1.2;
    const dx = tx - sx, dy = ty - sy, d = Math.hypot(dx, dy), L = d * 2.2, ang = Math.atan2(-dx, dy);
    const ws = (f.r * 4.4) / (0.06 + 0.88 * d / L), beam = mdBeam();
    if (kl > 0) {
      c.save(); c.globalCompositeOperation = 'screen';
      c.save(); c.translate(sx, sy); c.rotate(ang);
      c.globalAlpha = 0.32 * kl; c.drawImage(beam, -ws / 2, 0, ws, L);
      c.restore();
      const top = c.createRadialGradient(sx, 0, 0, sx, 0, u * 0.18);   // 위 가장자리에 닿은 조명 기구 빛
      top.addColorStop(0, `rgba(240,244,255,${(0.35 * kl).toFixed(3)})`); top.addColorStop(1, 'rgba(240,244,255,0)');
      c.fillStyle = top; c.fillRect(0, 0, W, u * 0.2);
      const hx = f.x, hy = f.y + f.r * 0.5, halo = c.createRadialGradient(hx, hy, f.r * 0.6, hx, hy, f.r * 2.6);
      halo.addColorStop(0, `rgba(232,238,255,${(0.18 * kl).toFixed(3)})`); halo.addColorStop(1, 'rgba(232,238,255,0)');
      c.fillStyle = halo; c.fillRect(hx - f.r * 2.6, hy - f.r * 2.6, f.r * 5.2, f.r * 5.2);
      const ux = dx / d, uy = dy / d;
      for (let i = 0; i < 30; i++) {
        const R = j => A.rnd(1300 + i * 5.3 + j);
        const along = (R(1) + t * (0.006 + 0.01 * R(2))) % 1, dist = along * L * 0.8;
        const lat = (R(3) * 2 - 1) * 0.7 + Math.sin(t * (0.2 + 0.3 * R(4)) + R(5) * MD_TAU) * 0.08;
        const half = ws / 2 * (0.06 + 0.88 * dist / L), px = sx + ux * dist + uy * lat * half, py = sy + uy * dist - ux * lat * half;
        if (py < 0 || py > H) continue;
        const a = 0.75 * kl * (1 - Math.abs(lat)) * Math.sin(Math.PI * along) * (0.65 + 0.35 * Math.sin(t * 0.7 + R(6) * MD_TAU));
        if (a > 0.01) { c.globalAlpha = a; dot(c, px, py, u * (0.0015 + 0.0025 * R(7)), '#f2f5ff'); }
      }
      c.restore();
    }
    // 3. 사람
    if (A.hasMask) A.drawPerson(); else mdWindow(A, kd);
    // 4. 사람 앞: 원뿔이 사람에 닿는 옅은 빛, 얼굴에서 멀수록 어두워지는 조명 끝자락
    if (kl > 0) {
      c.save(); c.globalCompositeOperation = 'screen'; c.translate(sx, sy); c.rotate(ang);
      c.globalAlpha = 0.09 * kl; c.drawImage(beam, -ws / 2, 0, ws, L); c.restore();
    }
    const vx = f.x, vy = f.y + f.r * 0.3, vg = c.createRadialGradient(vx, vy, f.r * 1.7, vx, vy, Math.hypot(W, H) * 0.8);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${(0.6 * kd).toFixed(3)})`);
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    // 5. 무대 막: 위 막이 내려오고, 옆 막이 걷히며 열림
    const vh = Math.min(u * 0.12, Math.max(u * 0.035, (f.y - f.r * 1.45) * 0.6)), vq = Math.round(vh / (u * 0.005)) * u * 0.005;
    const o = clamp((t - 0.3) / 1.25), gL = mdDrapeEdge(A, -1, o), gR = mdDrapeEdge(A, 1, o);
    const vdy = -(1 - ease(t / 0.7)) * vq * 1.3;
    const val = mdLayer(A, 'val', W, Math.ceil(vq * 1.6), `${col}|${vq.toFixed(1)}`, x => mdValance(x, A, col, vq));
    const key = [gL.xt, gL.xm, gL.xb, gR.xt, gR.xm, gR.xb].map(v => Math.round(v)).join(',') + '|' + col;
    const front = mdLayer(A, 'drape', W, H, key, x => { mdDrape(x, A, -1, gL, col); mdDrape(x, A, 1, gR, col); });
    c.save(); c.globalAlpha = ease(t / 0.25);
    const sL = Math.min(W, Math.ceil(Math.max(gL.xt, gL.xm, gL.xb) + u * 0.12)), sR = Math.min(W - sL, Math.ceil(Math.max(gR.xt, gR.xm, gR.xb) + u * 0.12));   // 막이 있는 양옆 띠만
    if (sL > 0) c.drawImage(front, 0, 0, sL, H, 0, 0, sL, H);
    if (sR > 0) c.drawImage(front, W - sR, 0, sR, H, W - sR, 0, sR, H);
    c.drawImage(val, 0, vdy);
    c.restore();
    // 6. 위 막 가운데 작은 글
    if (F.TITLE) {
      const ts = Math.min(u * 0.03, vq * 0.3), e = ease((t - 0.6) / 0.6);
      if (e > 0 && ts > u * 0.012) {
        c.save(); c.globalAlpha = e;
        const ls = ts * 0.18; mdSpace(c, ls);
        const ty2 = vdy + vq * 0.44, maxW = W * 0.6;
        text(c, F.TITLE, W / 2 + ls / 2, ty2, { size: ts, weight: 600, fam: SERIF, color: 'rgba(255,255,255,.9)', align: 'center', base: 'middle', max: maxW });
        const tw = Math.min(maxW, c.measureText(String(F.TITLE)).width);
        mdSpace(c, 0);
        c.fillStyle = 'rgba(255,255,255,.45)';
        const lw = u * 0.04, gap = u * 0.022, lh = Math.max(1, u * 0.0016);
        c.fillRect(W / 2 - tw / 2 - gap - lw, ty2 - lh / 2, lw, lh); c.fillRect(W / 2 + tw / 2 + gap, ty2 - lh / 2, lw, lh);
        c.restore();
      }
    }
  }
});
}

/* ==== fx_news1.js ==== */
/* 뉴스·방송 1: 앵커 데스크 · 속보 자막 · 이름 자막 · 현장 연결 · 날씨 예보 · 스포츠 중계 (우리 반 뉴스를 방송 화면처럼) */
{
/* ---------- 묶음 전용 도구 (nw…) ---------- */
const NW_NAVY = '#1f3460', NW_CRIM = '#c8102e', NW_CRIM_D = '#ee3b3b', NW_INK = '#111114';
// 얼굴 원(f.r*k)이 y0~y1 띠에서 차지하는 가로 범위 [왼, 오]. 안 닿으면 null
const nwSpan = (f, k, y0, y1) => {
  const R = f.r * k, yc = clamp(f.y, y0, y1), dy = Math.abs(yc - f.y);
  if (dy >= R) return null;
  const hw = Math.sqrt(R * R - dy * dy);
  return [f.x - hw, f.x + hw];
};
const nwNow = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const nwW = (c, s, size, wt = 600, fam = SANS) => { font(c, size, wt, fam); return c.measureText(String(s)).width; };
const nwLS = (c, px) => { if ('letterSpacing' in c) c.letterSpacing = (px || 0).toFixed(1) + 'px'; };
// 아래 띠(화면 아래 13% 안)에 높이 hh 띠를 둘 때의 윗변
const nwFoot = (A, hh) => A.H - clamp(A.H * 0.13 - hh, A.u * 0.012, A.u * 0.05) - hh;
// 모서리마다 다른 둥근 네모 (지원 안 하면 같은 모서리)
function nwRR(c, x, y, w, h, rs) {
  if (c.roundRect) { c.beginPath(); c.roundRect(x, y, w, h, rs.map(v => Math.max(0, Math.min(v, w / 2, h / 2)))); }
  else rr(c, x, y, w, h, Math.min.apply(null, rs));
}
// 가장자리 아주 옅은 어둠 (작은 판을 키워 씀)
function nwVig(W, H, a) {
  const w = Math.max(8, Math.round(W / 4)), h = Math.max(8, Math.round(H / 4)), key = ['nwVig', w, h, a].join('|');
  let c = CACHE.get(key);
  if (c) return c;
  if (CACHE.size > 48) CACHE.clear();
  c = mk(w, h); const x = c.getContext('2d');
  const g = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.hypot(w, h) / 2);
  g.addColorStop(0, 'rgba(4,8,20,0)'); g.addColorStop(1, `rgba(4,8,20,${a})`);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  CACHE.set(key, c);
  return c;
}

/* ---------- 1. 앵커 데스크 ---------- */
const NW_SC = [['seoulnight', '서울 밤'], ['hangang', '한강'], ['classroom', '교실'], ['library', '도서관'], ['hallway', '복도'], ['futurelab', '미래 교실'], ['none', '장면 없이']];
// 스튜디오 뒤 벽: 남색 + 아주 흐린 장면 + 영상 벽 이음새 (한 번만 그림)
function nwStudio(A, img) {
  const { W, H, u } = A, key = ['nwStu', W, H, img ? img.src : '-'].join('|');
  let c = CACHE.get(key);
  if (c) return c;
  if (CACHE.size > 48) CACHE.clear();
  c = mk(W, H); const x = c.getContext('2d');
  let g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0a1430'); g.addColorStop(0.55, '#162a55'); g.addColorStop(1, '#0a1430');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  if (img) {
    // 장면을 아주 흐리게 · 색을 빼고 밝게 깐 뒤 남청색을 곱함 → 불빛만 푸른 번짐으로 남음
    const b = Math.max(4, u * 0.022);
    x.save(); x.globalAlpha = 0.85; x.filter = `blur(${b.toFixed(1)}px) grayscale(1) brightness(1.35) contrast(1.15)`;
    cover(x, img, -b * 3, -b * 3, W + b * 6, H + b * 6); x.restore();
    x.save(); x.globalCompositeOperation = 'multiply'; x.fillStyle = '#4a68b8'; x.fillRect(0, 0, W, H); x.restore();
    x.save(); x.globalAlpha = 0.3; x.fillStyle = g; x.fillRect(0, 0, W, H); x.restore();
  }
  // 영상 벽 이음새 (세로줄만, 아주 옅게)
  const cols = W > H ? 5 : 3, lw = Math.max(1, u * 0.0015);
  x.fillStyle = 'rgba(255,255,255,.045)';
  for (let i = 1; i < cols; i++) x.fillRect(W * i / cols - lw / 2, 0, lw, H);
  g = x.createRadialGradient(W / 2, H * 0.42, u * 0.2, W / 2, H * 0.45, Math.max(W, H) * 0.75);
  g.addColorStop(0, 'rgba(5,9,22,0)'); g.addColorStop(1, 'rgba(5,9,22,.62)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  CACHE.set(key, c);
  return c;
}
// 빛 기둥 한 줄 (가운데 밝고 아래로 사라짐)
function nwBeam() {
  let c = CACHE.get('nwBeam');
  if (c) return c;
  c = mk(64, 256); const x = c.getContext('2d');
  let g = x.createLinearGradient(0, 0, 64, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 256);
  x.globalCompositeOperation = 'destination-in';
  g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 256);
  CACHE.set('nwBeam', c);
  return c;
}
add({
  id: 'anchor', cat: 'news', ko: '앵커 데스크', depth: true, thumbT: 3.2,
  desc: '뒤가 남색 뉴스 스튜디오로 바뀌고, 앞에 유리 앵커 책상과 방송 로고·시계가 놓여요',
  fields: [
    { k: 'CH', ko: '방송 이름 (로고)', v: '쿼카 뉴스' },
    { k: 'SHOW', ko: '책상 앞 글', v: '6학년 1반 저녁 뉴스' },
    { k: 'SCENE', ko: '뒤 장면', v: 'seoulnight', opts: NW_SC }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A, wide = W > H;
    A.drawFrame();
    if (A.t <= 0) return;
    const e = easeIO(A.t / 1.0), dTop = Math.min(H * 0.9, Math.max(H * 0.8, f.y + f.r * 1.4));
    if (A.hasMask) {
      const img = F.SCENE && F.SCENE !== 'none' ? A.img(F.SCENE) : null;
      c.save(); c.globalAlpha = e;
      c.drawImage(nwStudio(A, img), 0, 0);
      // 빛 기둥: 위에서 비스듬히, 아주 느리게 숨쉼
      const bm = nwBeam(), bw = u * (wide ? 0.1 : 0.12);
      c.globalCompositeOperation = 'screen';
      [0.08, 0.28, 0.72, 0.92].forEach((p, i) => {
        const a = (0.1 + 0.045 * Math.sin(A.T * 0.42 + i * 1.9)) * ease((A.t - 0.25 - i * 0.08) / 1.2);
        if (a <= 0) return;
        c.save(); c.globalAlpha = e * a; c.translate(W * p, -u * 0.04); c.rotate((p < 0.5 ? -1 : 1) * 0.07);
        c.drawImage(bm, -bw / 2, 0, bw, dTop * 1.05); c.restore();
      });
      c.globalCompositeOperation = 'source-over';
      // 앵커 뒤 은은한 빛
      const gR = f.r * 3.4, gy = f.y + f.r * 0.5, g = c.createRadialGradient(f.x, gy, f.r * 0.4, f.x, gy, gR);
      g.addColorStop(0, rgba(P, 0.32)); g.addColorStop(1, rgba(P, 0));
      c.fillStyle = g; c.fillRect(f.x - gR, gy - gR, gR * 2, gR * 2);
      c.restore();
      A.drawPerson();
    }
    // 앵커 책상 (사람 앞): 아래에서 올라옴
    const lift = H - dTop + u * 0.06, off = (1 - ease((A.t - 0.15) / 0.85)) * lift;
    if (off < lift - 1) {
      const dw = wide ? W * 0.74 : W * 0.94, dx = (W - dw) / 2, sH = u * 0.03, fy = dTop + sH, o = u * 0.014;
      c.save(); c.translate(0, off);
      // 책상 뒤로 드리운 그늘 (사람 아랫부분이 책상 속으로 들어간 듯)
      let g = c.createLinearGradient(0, dTop - u * 0.06, 0, dTop);
      g.addColorStop(0, 'rgba(4,8,20,0)'); g.addColorStop(1, 'rgba(4,8,20,.35)');
      c.fillStyle = g; c.fillRect(dx, dTop - u * 0.06, dw, u * 0.06);
      // 윗판 (유리 모서리)
      c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = u * 0.05; c.shadowOffsetY = -u * 0.006;
      rr(c, dx - o, dTop, dw + o * 2, sH, sH / 2);
      g = c.createLinearGradient(0, dTop, 0, fy); g.addColorStop(0, '#9aabd4'); g.addColorStop(0.45, '#4d6299'); g.addColorStop(1, '#22376a');
      c.fillStyle = g; c.fill(); c.restore();
      // 앞판 (가운데 은은한 포인트 빛)
      g = c.createLinearGradient(0, fy, 0, H); g.addColorStop(0, '#1d3163'); g.addColorStop(1, '#0a1430');
      c.fillStyle = g; c.fillRect(dx, fy, dw, H - fy + 2);
      g = c.createRadialGradient(W / 2, fy, 0, W / 2, fy, dw * 0.5);
      g.addColorStop(0, rgba(P, 0.28)); g.addColorStop(1, rgba(P, 0));
      c.fillStyle = g; c.fillRect(dx, fy, dw, H - fy + 2);
      // 유리 반사: 사람을 뒤집어 아주 옅게
      const rH = Math.min(H - fy, fy);   // 책상 앞판 높이만큼만 뒤집어 그림
      if (A.hasMask && rH > 1) {
        c.save(); c.globalAlpha = 0.18; c.globalCompositeOperation = 'screen';
        c.translate(0, fy * 2); c.scale(1, -1);
        c.drawImage(A.person, dx, fy - rH, dw, rH, dx, fy - rH, dw, rH);
        c.restore();
      }
      g = c.createLinearGradient(0, fy, 0, H); g.addColorStop(0, 'rgba(10,20,48,.05)'); g.addColorStop(0.6, 'rgba(10,20,48,.75)'); g.addColorStop(1, 'rgba(10,20,48,.92)');
      c.fillStyle = g; c.fillRect(dx, fy, dw, H - fy + 2);
      // 모서리 빛 줄 + 포인트 줄
      c.fillStyle = 'rgba(255,255,255,.8)'; c.fillRect(dx - o + sH / 2, dTop, dw + o * 2 - sH, Math.max(1, u * 0.0018));
      c.fillStyle = P; c.fillRect(dx, fy, dw, Math.max(2, u * 0.0042));
      // 아주 느리게 쓸고 가는 빛 (12초에 한 번)
      const ph = (A.T / 12) % 1;
      if (ph < 0.4) {
        const sx = lerp(dx - u * 0.3, dx + dw + u * 0.3, ph / 0.4);
        c.save(); c.beginPath(); c.rect(dx - o, dTop, dw + o * 2, H - dTop); c.clip();
        g = c.createLinearGradient(sx - u * 0.22, 0, sx + u * 0.22, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.fillRect(sx - u * 0.22, dTop, u * 0.44, H - dTop); c.restore();
      }
      // 앞판 안쪽 가는 테 + 책상 앞 글 (양옆 가는 줄)
      const fh = H - fy, ins = u * 0.028;
      if (fh > u * 0.1) {
        rr(c, dx + ins, fy + ins * 0.8, dw - ins * 2, fh + u * 0.05, u * 0.012);
        c.lineWidth = Math.max(1, u * 0.0016); c.strokeStyle = 'rgba(255,255,255,.1)'; c.stroke();
      }
      if (F.SHOW && fh > u * 0.075) {
        const ts = u * 0.034, ty = fy + Math.min(fh * 0.5, u * 0.09);
        nwLS(c, ts * 0.14);
        const tw = Math.min(nwW(c, F.SHOW, ts, 700), dw * 0.66);
        text(c, F.SHOW, W / 2, ty, { size: ts, weight: 700, color: 'rgba(255,255,255,.86)', align: 'center', base: 'middle', max: dw * 0.66 });
        nwLS(c, 0);
        const lw = u * 0.055, lh = Math.max(1, u * 0.0016);
        c.fillStyle = 'rgba(255,255,255,.3)';
        c.fillRect(W / 2 - tw / 2 - u * 0.03 - lw, ty - lh / 2, lw, lh); c.fillRect(W / 2 + tw / 2 + u * 0.03, ty - lh / 2, lw, lh);
      }
      c.restore();
    }
    // 오른쪽 위: 방송 로고 + 시계
    const lm = u * 0.045, ms = u * 0.056, cs = u * 0.034, ch = String(F.CH || '');
    const cw = ch ? nwW(c, ch, cs, 800) : 0, bw = ms + (ch ? u * 0.016 + cw : 0), bx = W - lm - bw, by = lm;
    c.save();
    if (enter(c, A, 0.45, bx + bw / 2, by + ms / 2)) {
      c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = u * 0.02;
      rr(c, bx, by, ms, ms, ms * 0.26); c.fillStyle = P; c.fill(); c.restore();
      c.lineWidth = ms * 0.1; c.strokeStyle = '#ffffff'; c.lineCap = 'round';
      c.beginPath(); c.arc(bx + ms * 0.47, by + ms * 0.47, ms * 0.21, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(bx + ms * 0.6, by + ms * 0.6); c.lineTo(bx + ms * 0.75, by + ms * 0.75); c.stroke();
      c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = u * 0.012;
      if (ch) text(c, ch, bx + ms + u * 0.016, by + ms / 2 + u * 0.001, { size: cs, weight: 800, color: '#ffffff', base: 'middle' });
      const ty = by + ms + u * 0.036, clk = nwNow();
      const kw = nwW(c, clk, u * 0.028, 600, MONO);
      text(c, clk, W - lm, ty, { size: u * 0.028, weight: 600, fam: MONO, color: 'rgba(255,255,255,.82)', align: 'right', base: 'middle' });
      c.restore();
      c.fillStyle = 'rgba(255,255,255,.4)'; c.fillRect(W - lm - kw - u * 0.05, ty, u * 0.036, Math.max(1, u * 0.0016));
    }
    c.restore();
  }
});

/* ---------- 2. 속보 자막 ---------- */
add({
  id: 'breaking', cat: 'news', ko: '속보 자막', layer: true, thumbT: 3.2,
  desc: '아래에 크림슨 속보 꼬리표와 헤드라인 띠가 왼쪽부터 펼쳐지고, 그 아래로 짧은 소식이 천천히 흘러요',
  fields: [
    { k: 'TAG', ko: '꼬리표', v: '속보' },
    { k: 'HEAD', ko: '헤드라인', v: '우리 반 텃밭, 첫 상추 수확 성공' },
    { k: 'TICKER', ko: '흐르는 소식', v: ['도서관에 새 책 30권 도착 (예시)', '내일 3교시는 운동장 체육', '학급 회의 안건을 모으고 있어요', '금요일은 독서의 날'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const zh = H * 0.13, wide = W > H;
    let th = u * (wide ? 0.05 : 0.056), hh = u * (wide ? 0.086 : 0.1);
    const mb = clamp(zh - th - hh, u * 0.012, u * 0.05);
    if (th + hh + mb > zh) { const k = (zh - mb) / (th + hh); th *= k; hh *= k; }
    const x0 = u * 0.035, bw = W - x0 * 2, yT = H - mb - th, yH = yT - hh;
    const tag = String(F.TAG || ''), ts = hh * 0.44, tw = tag ? nwW(c, tag, ts, 800) + hh * 0.72 : 0;
    const rT = easeIO(A.t / 0.32), rH = easeIO((A.t - 0.12) / 0.7), rK = easeIO((A.t - 0.32) / 0.75);
    c.save(); c.translate(0, (1 - ease(A.t / 0.6)) * u * 0.018); c.globalAlpha *= ease(A.t / 0.25);
    // 그림자 한 번에
    c.save(); c.shadowColor = 'rgba(6,10,24,.38)'; c.shadowBlur = u * 0.035; c.shadowOffsetY = u * 0.008;
    c.fillStyle = '#ffffff';
    if (rH > 0) c.fillRect(x0 + tw, yH, (bw - tw) * rH, hh);
    c.fillStyle = '#16284f';
    if (rK > 0) c.fillRect(x0, yT, bw * rK, th);
    c.restore();
    // 헤드라인 줄 (흰 띠) + 아래 포인트 줄
    if (rH > 0) {
      const hx = x0 + tw, hw = (bw - tw) * rH;
      c.fillStyle = P; c.fillRect(hx, yH + hh - Math.max(2, u * 0.004), hw, Math.max(2, u * 0.004));
      const ek = ease((A.t - 0.45) / 0.45);
      if (ek > 0 && F.HEAD) {
        c.save(); c.beginPath(); c.rect(hx, yH, hw, hh); c.clip(); c.globalAlpha *= ek;
        text(c, F.HEAD, hx + hh * 0.36 + (1 - ek) * u * 0.03, yH + hh * 0.5, { size: hh * 0.44, weight: 800, color: NW_INK, base: 'middle', max: bw - tw - hh * 0.72 });
        c.restore();
      }
    }
    // 꼬리표 (크림슨): 4초에 한 번 은은한 빛이 지나감
    if (tag && rT > 0) {
      c.save(); c.beginPath(); c.rect(x0, yH, tw * rT, hh); c.clip();
      c.fillStyle = NW_CRIM; c.fillRect(x0, yH, tw, hh);
      const g0 = c.createLinearGradient(0, yH, 0, yH + hh); g0.addColorStop(0, 'rgba(255,255,255,.12)'); g0.addColorStop(1, 'rgba(0,0,0,.1)');
      c.fillStyle = g0; c.fillRect(x0, yH, tw, hh);
      const ph = ((A.t - 1) / 4) % 1;
      if (A.t > 1 && ph < 0.35) {
        const sx = lerp(x0 - tw * 0.5, x0 + tw * 1.5, ph / 0.35), g = c.createLinearGradient(sx - tw * 0.4, 0, sx + tw * 0.4, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.fillRect(x0, yH, tw, hh);
      }
      text(c, tag, x0 + tw / 2, yH + hh * 0.5, { size: ts, weight: 800, color: '#ffffff', align: 'center', base: 'middle' });
      c.restore();
    }
    // 흐르는 띠 (남색)
    const items = A.list(F.TICKER);
    if (items.length && rK > 0) {
      const fs = Math.max(u * 0.026, th * 0.56), gap = th * 1.3;
      c.save(); c.beginPath(); c.rect(x0, yT, bw * rK, th); c.clip();
      c.globalAlpha *= ease((A.t - 0.75) / 0.5);
      font(c, fs, 600); c.textBaseline = 'middle'; c.textAlign = 'left';
      const ws = items.map(s => c.measureText(s).width), tot = ws.reduce((a, b) => a + b + gap, 0);
      const off = (Math.max(0, A.t - 0.9) * u * 0.075) % tot, cy = yT + th * 0.52;
      let xx = x0 + th * 0.6 - off, guard = 0;
      while (xx < x0 + bw && guard++ < 200) {
        for (let i = 0; i < items.length; i++) {
          if (xx + ws[i] > x0 && xx < x0 + bw) { c.fillStyle = 'rgba(255,255,255,.93)'; c.fillText(items[i], xx, cy); }
          xx += ws[i];
          const q = th * 0.11; c.fillStyle = mix(P, '#ffffff', 0.45); c.fillRect(xx + gap / 2 - q / 2, cy - q / 2, q, q);
          xx += gap;
        }
      }
      // 양끝 스며들기
      const fw = th * 1.1;
      let g = c.createLinearGradient(x0, 0, x0 + fw, 0); g.addColorStop(0, 'rgba(22,40,79,1)'); g.addColorStop(1, 'rgba(22,40,79,0)');
      c.fillStyle = g; c.fillRect(x0, yT, fw, th);
      g = c.createLinearGradient(x0 + bw - fw, 0, x0 + bw, 0); g.addColorStop(0, 'rgba(22,40,79,0)'); g.addColorStop(1, 'rgba(22,40,79,1)');
      c.fillStyle = g; c.fillRect(x0 + bw - fw, yT, fw, th);
      c.restore();
    }
    c.restore();
  }
});

/* ---------- 3. 이름 자막 ---------- */
add({
  id: 'lower3', cat: 'news', ko: '이름 자막', layer: true, thumbT: 3.2,
  desc: '화면 아래쪽 왼편에 포인트 색 막대와 이름·소속 두 줄 띠가 미끄러져 들어와 머물러요',
  fields: [
    { k: 'NAME', ko: '이름', v: '김하늘 기자' },
    { k: 'ROLE', ko: '소속·역할', v: '6학년 1반 · 우리 반 뉴스' },
    { k: 'HIDE', ko: '접히는 때 (초, 0이면 계속)', v: 0, num: [0, 60, 1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A, wide = W > H;
    A.drawFrame();
    if (A.t <= 0) return;
    const hide = Math.max(0, +F.HIDE || 0), out = hide > 0 ? clamp((A.t - hide) / 0.75) : 0;
    if (out >= 1) return;
    const pin = (d, len) => easeIO((A.t - d) / len), pout = (a, b) => 1 - easeIO((out - a) / (b - a));
    const nh = u * 0.084, rh = u * 0.06, h = nh + rh, bar = u * 0.013, x = wide ? u * 0.07 : u * 0.05;
    const yMax = H * 0.87 - u * 0.025 - h;
    const y = clamp(Math.max(f.y + f.r * 1.4, H * (wide ? 0.66 : 0.68)), u * 0.05, yMax);
    const name = String(F.NAME || ''), role = String(F.ROLE || ''), ns = nh * 0.5, rs = rh * 0.5, pd = nh * 0.36;
    let maxW = W - x - bar - u * 0.05;
    const sp = nwSpan(f, 1.3, y, y + h);
    if (sp && sp[0] - u * 0.02 - x - bar > u * 0.3) maxW = Math.min(maxW, sp[0] - u * 0.02 - x - bar);
    const wN = Math.min(maxW, Math.max(u * 0.3, nwW(c, name, ns, 800) + pd * 2));
    const wR = role ? Math.min(maxW, Math.max(u * 0.18, nwW(c, role, rs, 600) + pd * 2)) : 0;
    const kB = pin(0, 0.35) * pout(0.5, 1), kN = pin(0.14, 0.55) * pout(0.25, 0.8), kR = pin(0.3, 0.55) * pout(0, 0.5);
    const tN = ease((A.t - 0.42) / 0.4) * pout(0.2, 0.5), tR = ease((A.t - 0.58) / 0.4) * pout(0, 0.3);
    const px = x + bar;
    // 띠 (그림자 함께)
    c.save(); c.shadowColor = 'rgba(6,10,24,.32)'; c.shadowBlur = u * 0.03; c.shadowOffsetY = u * 0.008;
    if (kN > 0) { c.fillStyle = '#ffffff'; c.fillRect(px, y, wN * kN, nh); }
    if (kR > 0 && wR) { c.fillStyle = NW_NAVY; c.fillRect(px, y + nh, wR * kR, rh); }
    c.restore();
    if (kN > 0 && tN > 0) {
      c.save(); c.beginPath(); c.rect(px, y, wN * kN, nh); c.clip(); c.globalAlpha *= tN;
      text(c, name, px + pd - (1 - tN) * u * 0.02, y + nh * 0.53, { size: ns, weight: 800, color: NW_INK, base: 'middle', max: wN - pd * 2 });
      c.restore();
    }
    if (kR > 0 && tR > 0 && wR) {
      c.save(); c.beginPath(); c.rect(px, y + nh, wR * kR, rh); c.clip(); c.globalAlpha *= tR;
      text(c, role, px + pd - (1 - tR) * u * 0.02, y + nh + rh * 0.52, { size: rs, weight: 600, color: 'rgba(255,255,255,.92)', base: 'middle', max: wR - pd * 2 });
      c.restore();
    }
    // 포인트 세로 막대 (가운데서 위아래로 자람)
    if (kB > 0) { const bh = h * kB; c.fillStyle = P; c.fillRect(x, y + h / 2 - bh / 2, bar, bh); }
  }
});

/* ---------- 4. 현장 연결 ---------- */
// 장소 표시 핀 (선으로)
function nwPin(c, x, y, s, col, lw) {
  c.save(); c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = 'round'; c.lineCap = 'round';
  c.beginPath(); c.arc(x, y - s * 0.12, s * 0.3, Math.PI * 0.8, Math.PI * 2.2); c.lineTo(x, y + s * 0.42); c.closePath(); c.stroke();
  c.beginPath(); c.arc(x, y - s * 0.12, s * 0.1, 0, Math.PI * 2); c.stroke();
  c.restore();
}
add({
  id: 'live', cat: 'news', ko: '현장 연결', layer: true, thumbT: 3.2,
  desc: '왼쪽 위에 크림슨 점이 숨쉬는 LIVE 배지와 장소·시각이 뜨고, 아래 현장 연결 알림이 들어왔다 작아져요',
  fields: [
    { k: 'PLACE', ko: '장소', v: '학교 운동장' },
    { k: 'NOTE', ko: '아래 알림', v: '운동장에 나가 있는 김하늘 기자를 연결합니다' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    // 가장자리 아주 옅은 비네트
    c.save(); c.globalAlpha = ease(A.t / 1.2); c.drawImage(nwVig(W, H, 0.3), 0, 0, W, H); c.restore();
    // 왼쪽 위: LIVE 배지
    const m = u * 0.045, ph = u * 0.068, pad = ph * 0.36, dr = ph * 0.13, ls = ph * 0.42, ks = Math.max(u * 0.026, ph * 0.38), clk = nwNow();
    nwLS(c, ls * 0.1); const lw = nwW(c, 'LIVE', ls, 800); nwLS(c, 0);
    const kw = nwW(c, clk, ks, 600, MONO), g1 = ph * 0.22, g2 = ph * 0.3;
    const pw = pad + dr * 2 + g1 + lw + g2 * 2 + kw + pad;
    c.save();
    if (enter(c, A, 0, m + pw / 2, m + ph / 2)) {
      glass(A, m, m, pw, ph, ph / 2, true);
      const dx = m + pad + dr, dy = m + ph / 2, br = 0.5 + 0.5 * Math.sin(A.T * Math.PI * 2 / 1.8), ring = (A.T / 1.8) % 1;
      c.save(); c.beginPath(); c.arc(dx, dy, dr * (1 + 1.4 * ease(ring)), 0, Math.PI * 2); c.lineWidth = Math.max(1, u * 0.0022);
      c.strokeStyle = rgba(NW_CRIM_D, 0.5 * (1 - ring)); c.stroke(); c.restore();
      dot(c, dx, dy, dr * (0.92 + 0.1 * br), rgba(NW_CRIM_D, 0.8 + 0.2 * br));
      nwLS(c, ls * 0.1);
      text(c, 'LIVE', dx + dr + g1, dy + u * 0.001, { size: ls, weight: 800, color: '#ffffff', base: 'middle' });
      nwLS(c, 0);
      const sx = dx + dr + g1 + lw + g2;
      c.fillStyle = 'rgba(255,255,255,.24)'; c.fillRect(sx, m + ph * 0.28, Math.max(1, u * 0.0016), ph * 0.44);
      text(c, clk, sx + g2, dy + u * 0.001, { size: ks, weight: 600, fam: MONO, color: 'rgba(255,255,255,.8)', base: 'middle' });
    }
    c.restore();
    // 그 아래: 장소
    if (F.PLACE) {
      const ch = u * 0.054, cs = u * 0.028, cy = m + ph + u * 0.012, iw = ch * 0.5;
      const cw = Math.min(W - m * 2, ch * 0.32 + iw + u * 0.012 + nwW(c, F.PLACE, cs, 700) + ch * 0.4);
      c.save();
      if (enter(c, A, 0.2, m + cw / 2, cy + ch / 2)) {
        glass(A, m, cy, cw, ch, u * 0.014, true);
        nwPin(c, m + ch * 0.32 + iw / 2, cy + ch * 0.5, ch * 0.5, 'rgba(255,255,255,.85)', Math.max(1, u * 0.0028));
        text(c, F.PLACE, m + ch * 0.32 + iw + u * 0.012, cy + ch * 0.52, { size: cs, weight: 700, color: '#ffffff', base: 'middle', max: cw - ch * 0.72 - iw - u * 0.012 });
      }
      c.restore();
    }
    // 아래 띠: '현장 연결' 알림 → 5초 뒤 꼬리표만 남기고 작아짐
    const inK = easeIO((A.t - 0.7) / 0.6), sh = easeIO((A.t - 5.2) / 0.9);
    if (inK > 0) {
      const bh = Math.min(u * 0.07, H * 0.13 - u * 0.03), lab = '현장 연결', s = 1 - 0.1 * sh;
      const by = nwFoot(A, bh), bx = u * 0.04, ls2 = Math.max(u * 0.029, bh * 0.42), labW = nwW(c, lab, ls2, 800) + bh * 0.7;
      const note = String(F.NOTE || ''), nw = note ? Math.min(W - bx * 2 - labW, nwW(c, note, bh * 0.4, 600) + bh * 0.8) : 0, nwk = nw * (1 - sh) * easeIO((A.t - 0.95) / 0.6);
      c.save(); c.globalAlpha *= inK;
      c.translate(bx, by + bh); c.scale(s, s); c.translate(-bx, -(by + bh) + (1 - inK) * bh * 0.6);
      if (nwk > 1) {
        glass(A, bx + labW - bh * 0.3, by, nwk + bh * 0.3, bh, u * 0.01, true);
        c.save(); c.beginPath(); c.rect(bx + labW, by, nwk, bh); c.clip();
        text(c, note, bx + labW + bh * 0.4, by + bh * 0.52, { size: bh * 0.4, weight: 600, color: 'rgba(255,255,255,.94)', base: 'middle', max: nw - bh * 0.8 });
        c.restore();
      }
      c.save(); c.shadowColor = 'rgba(6,10,24,.35)'; c.shadowBlur = u * 0.025; c.shadowOffsetY = u * 0.006;
      rr(c, bx, by, labW, bh, u * 0.01); c.fillStyle = NW_CRIM; c.fill(); c.restore();
      text(c, lab, bx + labW / 2, by + bh * 0.52, { size: ls2, weight: 800, color: '#ffffff', align: 'center', base: 'middle' });
      c.restore();
    }
  }
});

/* ---------- 5. 날씨 예보 ---------- */
// 날씨 판 바탕: 남색 + 등압선 같은 옅은 곡선 + 점 격자 (한 번만 그림)
function nwBoard(W, H, u) {
  const key = ['nwBoard', W, H].join('|');
  let c = CACHE.get(key);
  if (c) return c;
  if (CACHE.size > 48) CACHE.clear();
  c = mk(W, H); const x = c.getContext('2d');
  let g = x.createLinearGradient(0, 0, W * 0.4, H); g.addColorStop(0, '#16306a'); g.addColorStop(1, '#0a1634');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(255,255,255,.065)'; x.lineWidth = Math.max(1, u * 0.0016);
  for (let i = 0; i < 9; i++) {
    const cy = H * (i + 0.5) / 9, amp = u * (0.025 + 0.035 * rnd(i + 1)), ph = rnd(i + 11) * 6, fr = 1.2 + rnd(i + 21) * 1.6;
    x.beginPath();
    for (let s = 0; s <= 64; s++) { const xx = W * s / 64, yy = cy + Math.sin(xx / W * Math.PI * fr + ph) * amp; if (s) x.lineTo(xx, yy); else x.moveTo(xx, yy); }
    x.stroke();
  }
  const gs = u * 0.05, d = Math.max(1, u * 0.0028); x.fillStyle = 'rgba(255,255,255,.08)';
  for (let yy = gs / 2; yy < H; yy += gs) for (let xx = gs / 2; xx < W; xx += gs) x.fillRect(xx - d / 2, yy - d / 2, d, d);
  g = x.createRadialGradient(W / 2, H * 0.45, u * 0.25, W / 2, H * 0.45, Math.max(W, H) * 0.78);
  g.addColorStop(0, 'rgba(4,8,22,0)'); g.addColorStop(1, 'rgba(4,8,22,.5)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  CACHE.set(key, c);
  return c;
}
const nwSky = s => { s = String(s || ''); return /눈/.test(s) ? 3 : /비|소나기/.test(s) ? 2 : /맑|해/.test(s) ? 0 : 1; };
// 구름 윤곽 (원 셋이 겹친 바깥 선)
function nwCloud(c, x, y, s) {
  const C = [[x - s * 0.2, y + s * 0.03, s * 0.13], [x + s * 0.02, y - s * 0.04, s * 0.19], [x + s * 0.22, y + s * 0.05, s * 0.11]];
  const cross = (a, b) => {   // 두 원이 만나는 위쪽 점의 각 원 위 각도
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy), k = (a[2] * a[2] - b[2] * b[2] + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, a[2] * a[2] - k * k));
    const mx = a[0] + k * dx / d, my = a[1] + k * dy / d, p1 = [mx + hh * dy / d, my - hh * dx / d], p2 = [mx - hh * dy / d, my + hh * dx / d], p = p1[1] < p2[1] ? p1 : p2;
    const n = v => (v < 0 ? v + Math.PI * 2 : v);
    return [n(Math.atan2(p[1] - a[1], p[0] - a[0])), n(Math.atan2(p[1] - b[1], p[0] - b[0]))];
  };
  const [a1, b1] = cross(C[0], C[1]), [a2, b2] = cross(C[1], C[2]);
  c.beginPath();
  c.arc(C[0][0], C[0][1], C[0][2], Math.PI / 2, a1);
  c.arc(C[1][0], C[1][1], C[1][2], b1, a2);
  c.arc(C[2][0], C[2][1], C[2][2], b2, Math.PI * 2.5);
  c.closePath();
}
// 날씨 아이콘 (선으로): 0 해 · 1 구름 · 2 비 · 3 눈. e: 나타남 0~1
function nwIcon(c, k, x, y, s, T, e, P) {
  if (e <= 0) return;
  c.save(); c.lineWidth = Math.max(1.2, s * 0.065); c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#ffffff';
  const L = s * 3; c.setLineDash([L * e, L]);
  if (k === 0) {
    const r = s * 0.17;
    c.beginPath(); c.arc(x, y, r, -Math.PI / 2, Math.PI * 1.5); c.fillStyle = 'rgba(255,255,255,.12)'; c.fill(); c.stroke();
    c.setLineDash([]);
    const ra = ease((e - 0.45) / 0.55);
    if (ra > 0) {
      c.globalAlpha *= ra;
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2 + T * 0.18;
        c.beginPath(); c.moveTo(x + Math.cos(a) * r * 1.6, y + Math.sin(a) * r * 1.6); c.lineTo(x + Math.cos(a) * r * (1.6 + 0.55 * ra), y + Math.sin(a) * r * (1.6 + 0.55 * ra)); c.stroke();
      }
    }
  } else {
    const bob = Math.sin(T * 0.55 + x * 0.01) * s * 0.025, cy = k === 1 ? y + s * 0.03 : y - s * 0.07, cs = k === 1 ? s : s * 0.86;
    nwCloud(c, x + bob, cy, cs); c.fillStyle = 'rgba(255,255,255,.1)'; c.fill(); c.stroke();
    c.setLineDash([]);
    if (k >= 2) {
      const pa = ease((e - 0.5) / 0.5);
      for (let i = 0; i < 3; i++) {
        const px = x + (i - 1) * s * 0.15, sp = k === 2 ? 0.8 : 0.32, ph = (T * sp + i * 0.37) % 1, al = Math.sin(ph * Math.PI) * pa;
        if (al <= 0) continue;
        c.save(); c.globalAlpha *= al;
        if (k === 2) {
          const yy = cy + s * 0.2 + ph * s * 0.18;
          c.strokeStyle = mix(P, '#ffffff', 0.5); c.beginPath(); c.moveTo(px + s * 0.02, yy); c.lineTo(px - s * 0.015, yy + s * 0.1); c.stroke();
        } else {
          const yy = cy + s * 0.24 + ph * s * 0.2, q = s * 0.045;
          c.lineWidth = Math.max(1, s * 0.04);
          for (let j = 0; j < 3; j++) { const a = j * Math.PI / 3 + T * 0.4; c.beginPath(); c.moveTo(px - Math.cos(a) * q, yy - Math.sin(a) * q); c.lineTo(px + Math.cos(a) * q, yy + Math.sin(a) * q); c.stroke(); }
        }
        c.restore();
      }
    }
  }
  c.restore();
}
// 지역 판 자리: 머리 위 격자와 양옆 줄 가운데 판이 더 큰 쪽
//   머리 위(다 보임)를 조금 더 쳐주고, 한쪽 몰기보다 양쪽 나누기, 얼굴이 조금 움직여도 자리가 뒤바뀌지 않게 지난 선택을 조금 더 쳐줌
function nwWxSlots(W, H, u, f, n, top) {
  const m = u * 0.045, gap = u * 0.02, R = f.r * 1.45, bot = H * 0.88, mem = ['nwWxPick', W, H, n].join('|'), last = CACHE.get(mem);
  let best = null;
  const put = (s, slots, id) => {
    if (s <= 0) return;
    const sc = s * (id === 'top' ? 1.15 : id === 'both' ? 1 : 0.85) * (id === last ? 1.12 : 1);
    if (!best || sc > best.sc) best = { s, sc, slots, id };
  };
  const tb = f.y - R - gap;
  if (tb - top > u * 0.1) {
    const cols = n <= 3 ? n : n === 4 ? 2 : 3, rows = Math.ceil(n / cols);
    const cw = (W - m * 2 - gap * (cols - 1)) / cols, ph = Math.min((tb - top - gap * (rows - 1)) / rows, cw / 1.55);
    if (ph > 0) {
      const pw = Math.min(cw, ph * 2), slots = [];
      for (let i = 0; i < n; i++) {
        const r = Math.floor(i / cols), k = i % cols, inRow = Math.min(cols, n - r * cols), rowW = inRow * pw + (inRow - 1) * gap;
        slots.push({ x: (W - rowW) / 2 + k * (pw + gap), y: top + r * (ph + gap), w: pw, h: ph });
      }
      put(Math.min(ph, pw / 1.55), slots, 'top');
    }
  }
  const lw = f.x - R - gap - m, rw = W - m - (f.x + R + gap);
  [Math.ceil(n / 2), n, 0].forEach(nL => {
    const nR = n - nL, cols = [];
    if (nL) { if (lw < u * 0.15) return; cols.push({ k: nL, w: lw, left: true }); }
    if (nR) { if (rw < u * 0.15) return; cols.push({ k: nR, w: rw, left: false }); }
    const ph = Math.min.apply(null, cols.map(o => Math.min((bot - top - gap * (o.k - 1)) / o.k, o.w / 1.45)));
    if (ph <= 0) return;
    const slots = [];
    cols.forEach(o => {
      const pw = Math.min(o.w, ph * 1.9);
      for (let i = 0; i < o.k; i++) slots.push({ x: o.left ? m : W - m - pw, y: top + i * (ph + gap), w: pw, h: ph });
    });
    put(Math.min(ph, Math.min.apply(null, slots.map(s => s.w)) / 1.55), slots, nL === n ? 'left' : nL === 0 ? 'right' : 'both');
  });
  if (best) CACHE.set(mem, best.id);
  return best;
}
add({
  id: 'weather', cat: 'news', ko: '날씨 예보', depth: true, thumbT: 3.6,
  desc: '사람 뒤가 남색 날씨 판이 되고, 둥근 지역 판마다 이름·기온·날씨 그림이 차례로 떠요',
  fields: [
    { k: 'TITLE', ko: '제목', v: '오늘의 날씨' },
    { k: 'PLACES', ko: '지역', v: ['서울', '강릉', '대전', '광주', '대구', '부산'], list: true },
    { k: 'TEMPS', ko: '기온', v: ['3°', '-1°', '5°', '7°', '6°', '9°'], list: true },
    { k: 'SKIES', ko: '날씨 (맑음·구름·비·눈)', v: ['맑음', '눈', '구름', '비', '맑음', '구름'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const e = easeIO(A.t / 0.9), m = u * 0.045;
    if (A.hasMask) {
      c.save(); c.globalAlpha = e; c.drawImage(nwBoard(W, H, u), 0, 0);
      // 아주 느리게 지나가는 옅은 빛
      const lx = W * (0.5 + 0.45 * Math.sin(A.T * 0.12)), lr = u * 0.7, g = c.createRadialGradient(lx, H * 0.3, 0, lx, H * 0.3, lr);
      g.addColorStop(0, rgba(P, 0.18)); g.addColorStop(1, rgba(P, 0));
      c.fillStyle = g; c.fillRect(lx - lr, H * 0.3 - lr, lr * 2, lr * 2);
      c.restore();
    } else {
      c.save(); c.globalAlpha = 0.4 * e; c.fillStyle = '#0a1634'; c.fillRect(0, 0, W, H); c.restore();
    }
    // 제목 + 날짜
    const ts = u * 0.052, title = String(F.TITLE || '');
    c.save();
    if (title && enter(c, A, 0.15, m + u * 0.15, m + ts)) {
      c.fillStyle = P; c.fillRect(m, m + u * 0.004, u * 0.05, Math.max(2, u * 0.005));
      text(c, title, m, m + u * 0.02 + ts * 0.92, { size: ts, weight: 800, color: '#ffffff', max: W * 0.5 });
      text(c, today() + ' · 기온은 예시', m, m + u * 0.02 + ts + u * 0.042, { size: u * 0.026, weight: 500, color: 'rgba(255,255,255,.62)', max: W * 0.6 });
    }
    c.restore();
    // 지역 판
    const ps = A.list(F.PLACES).slice(0, 8), tps = Array.isArray(F.TEMPS) ? F.TEMPS : A.list(F.TEMPS), sks = Array.isArray(F.SKIES) ? F.SKIES : A.list(F.SKIES), n = ps.length;
    const top = m + u * 0.02 + ts + u * 0.075;
    const L = n ? nwWxSlots(W, H, u, f, n, top) : null;
    if (L) L.slots.forEach((s, i) => {
      const d = 0.55 + i * 0.22, { x, y, w, h } = s;
      c.save();
      if (enter(c, A, d, x + w / 2, y + h / 2)) {
        const rs = [0.44, 0.3, 0.46, 0.26].map((v, j) => h * (v + 0.1 * (rnd(i * 4 + j + 3) - 0.5)));
        nwRR(c, x, y + u * 0.006, w, h, rs); c.fillStyle = 'rgba(3,8,22,.3)'; c.fill();   // 바닥 그늘 (흐림 없이 가볍게)
        nwRR(c, x, y, w, h, rs); c.fillStyle = A.hasMask ? 'rgba(34,60,122,.62)' : 'rgba(14,26,56,.72)'; c.fill();
        const g = c.createLinearGradient(x, y, x, y + h); g.addColorStop(0, 'rgba(255,255,255,.15)'); g.addColorStop(1, 'rgba(255,255,255,.02)');
        c.fillStyle = g; c.fill();
        c.lineWidth = Math.max(1, u * 0.0016); c.strokeStyle = 'rgba(255,255,255,.24)'; c.stroke();
        const pad = h * 0.17, ns = Math.max(u * 0.026, h * 0.17), is = h * 0.56;
        text(c, ps[i], x + pad * 1.15, y + pad + ns * 0.78, { size: ns, weight: 700, color: 'rgba(255,255,255,.8)', max: w - pad * 2.3 });
        nwIcon(c, nwSky(sks[i]), x + pad + is * 0.45, y + h * 0.66, is, A.T + i * 0.7, ease((A.t - d - 0.15) / 0.7), P);
        const tp = String(tps[i] == null ? '' : tps[i]).trim();
        if (tp) text(c, roll(tp, ease((A.t - d - 0.25) / 0.8)), x + w - pad * 1.15, y + h * 0.8, { size: h * 0.36, weight: 800, color: '#ffffff', align: 'right', max: w - pad * 2 - is * 0.9 });
      }
      c.restore();
    });
    if (A.hasMask) A.drawPerson();
  }
});

/* ---------- 6. 스포츠 중계 ---------- */
// 공 (선으로)
function nwBall(c, x, y, r, col, lw) {
  c.save(); c.strokeStyle = col; c.lineWidth = lw;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.moveTo(x - r, y); c.quadraticCurveTo(x, y - r * 0.55, x + r, y); c.stroke();
  c.beginPath(); c.moveTo(x - r * 0.35, y - r * 0.93); c.quadraticCurveTo(x - r * 0.05, y + r * 0.1, x - r * 0.35, y + r * 0.93); c.stroke();
  c.restore();
}
add({
  id: 'scoreboard', cat: 'news', ko: '스포츠 중계', layer: true, cue: true, thumbT: 2.3,
  desc: '오른쪽 위 점수판에 경기 시간이 흐르고, 말을 시작하면 점수가 1 굴러 올라 은은하게 빛나요',
  fields: [
    { k: 'TEAM1', ko: '첫째 팀', v: '청팀' },
    { k: 'SCORE1', ko: '첫째 팀 점수', v: '2' },
    { k: 'TEAM2', ko: '둘째 팀', v: '백팀' },
    { k: 'SCORE2', ko: '둘째 팀 점수', v: '1' },
    { k: 'PERIOD', ko: '경기 구간', v: '후반' },
    { k: 'TIME', ko: '경기 시간 (분:초)', v: '08:20' },
    { k: 'GOAL', ko: '말 시작에 점수', v: '1', opts: [['1', '첫째 팀 +1'], ['2', '둘째 팀 +1'], ['0', '그대로']] },
    { k: 'INFO', ko: '아래 경기 정보', v: '6학년 피구 결승 · 강당 · 점수는 예시' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const m = u * 0.045, rh = u * 0.072, fh = u * 0.054, sw = rh * 1.2, chip = u * 0.011, ns = rh * 0.44;
    const t1 = String(F.TEAM1 || ''), t2 = String(F.TEAM2 || '');
    const nm = Math.max(nwW(c, t1, ns, 700), nwW(c, t2, ns, 700));
    let w = clamp(chip + u * 0.022 + nm + u * 0.03 + sw, u * 0.3, u * 0.5);
    const h = rh * 2 + fh, y = m;
    const sp = nwSpan(f, 1.3, y, y + h);
    if (sp && W - m - w < sp[1] + u * 0.02) w = Math.max(u * 0.26, W - m - sp[1] - u * 0.02);
    const x = W - m - w;
    // 득점: 첫 말 시작(등장 뒤)에 한 번
    const who = String(F.GOAL || '0'), cs = A.cues.filter(v => v > 1.0), tg = (who === '1' || who === '2') && cs.length ? cs[0] : Infinity;
    const gT = who === '1' ? 0 : who === '2' ? 1 : -1, dt = A.t - tg;
    const glow = dt >= 0 ? ease(dt / 0.3) * (1 - easeIO((dt - 0.5) / 1.6)) : 0;
    const num = (s, add) => { const v = parseInt(String(s), 10); return isNaN(v) ? String(s == null ? '' : s) : String(v + add); };
    // 경기 시간: 칸 값에서 흘러감
    const tm = /^(\d+):(\d{1,2})$/.exec(String(F.TIME || '').trim());
    let clock = String(F.TIME || '');
    if (tm) { const s = +tm[1] * 60 + +tm[2] + Math.floor(Math.max(0, A.t)); clock = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
    c.save();
    if (enter(c, A, 0, x + w / 2, y + h / 2)) {
      // '득점' 꼬리표: 점수판 왼쪽에서 잠깐 나왔다 들어감
      const tagK = dt >= 0 ? easeIO(dt / 0.4) * (1 - easeIO((dt - 2.4) / 0.45)) : 0;
      if (tagK > 0 && gT >= 0) {
        const lab = '득점', ls = rh * 0.4, lw = nwW(c, lab, ls, 800) + rh * 0.6, ty = y + gT * rh + rh * 0.14, tH = rh * 0.72;
        c.save(); c.beginPath(); c.rect(x - lw - u * 0.012, ty - 2, lw + u * 0.012, tH + 4); c.clip();
        const tx = x - (lw + u * 0.01) * tagK;
        rr(c, tx, ty, lw, tH, u * 0.008); c.fillStyle = P; c.fill();
        text(c, lab, tx + lw / 2, ty + tH * 0.53, { size: ls, weight: 800, color: '#ffffff', align: 'center', base: 'middle' });
        c.restore();
      }
      c.save(); c.shadowColor = 'rgba(4,8,20,.38)'; c.shadowBlur = u * 0.035; c.shadowOffsetY = u * 0.01;
      rr(c, x, y, w, h, u * 0.014); c.fillStyle = '#14244a'; c.fill(); c.restore();
      c.save(); rr(c, x, y, w, h, u * 0.014); c.clip();
      [[t1, F.SCORE1, P], [t2, F.SCORE2, '#ffffff']].forEach(([nm1, sc, col], r) => {
        const ry = y + r * rh, rk = ease((A.t - 0.04 - r * 0.1) / 0.4), me = r === gT;
        if (rk <= 0) return;
        c.save(); c.globalAlpha *= rk;
        if (me && glow > 0) { c.fillStyle = rgba(P, 0.22 * glow); c.fillRect(x, ry, w, rh); }
        if (r) { c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(x + u * 0.016, ry, w - sw - u * 0.016, Math.max(1, u * 0.0015)); }
        c.fillStyle = col; c.fillRect(x + u * 0.016, ry + rh * 0.3, chip, rh * 0.4);
        text(c, nm1, x + u * 0.016 + chip + u * 0.016 - (1 - rk) * u * 0.02, ry + rh * 0.53, { size: ns, weight: 700, color: '#ffffff', base: 'middle', max: w - sw - chip - u * 0.06 });
        // 점수 칸
        const bx = x + w - sw;
        c.fillStyle = me ? mix('#22355f', P, glow) : '#22355f'; c.fillRect(bx, ry, sw, rh);
        if (r) { c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(bx, ry, sw, Math.max(1, u * 0.0015)); }
        c.save(); c.beginPath(); c.rect(bx, ry, sw, rh); c.clip();
        const ss = rh * 0.56, scx = bx + sw / 2, scy = ry + rh * 0.54;
        if (me && dt >= 0) {
          const k = easeIO(dt / 0.5);
          c.save(); c.globalAlpha *= 1 - k; text(c, num(sc, 0), scx, scy - k * rh * 0.7, { size: ss, weight: 800, color: '#ffffff', align: 'center', base: 'middle' }); c.restore();
          c.save(); c.globalAlpha *= k; text(c, num(sc, 1), scx, scy + (1 - k) * rh * 0.7, { size: ss, weight: 800, color: '#ffffff', align: 'center', base: 'middle' }); c.restore();
        } else text(c, num(sc, 0), scx, scy, { size: ss, weight: 800, color: '#ffffff', align: 'center', base: 'middle' });
        c.restore();
        c.restore();
      });
      // 아래 흰 줄: 경기 구간 + 흐르는 시간
      const fk = ease((A.t - 0.25) / 0.4);
      if (fk > 0) {
        const fy = y + rh * 2;
        c.save(); c.globalAlpha *= fk;
        c.fillStyle = '#ffffff'; c.fillRect(x, fy, w, fh);
        c.fillStyle = P; c.fillRect(x, fy, w, Math.max(2, u * 0.0035));
        text(c, F.PERIOD, x + u * 0.018, fy + fh * 0.55, { size: fh * 0.52, weight: 700, color: NW_NAVY, base: 'middle', max: w * 0.45 });
        text(c, clock, x + w - u * 0.018, fy + fh * 0.55, { size: fh * 0.52, weight: 600, fam: MONO, color: NW_NAVY, align: 'right', base: 'middle', max: w * 0.5 });
        c.restore();
      }
      c.restore();
    }
    c.restore();
    // 아래 띠: 작은 경기 정보
    if (F.INFO) {
      const bh = u * 0.054, is = u * 0.027, by = nwFoot(A, bh);
      const bw = Math.min(W - u * 0.08, bh * 0.5 + bh * 0.5 + u * 0.014 + nwW(c, F.INFO, is, 600) + bh * 0.5), bx = (W - bw) / 2;
      c.save();
      if (enter(c, A, 0.8, W / 2, by + bh / 2)) {
        glass(A, bx, by, bw, bh, bh / 2, true);
        nwBall(c, bx + bh * 0.5 + bh * 0.25, by + bh / 2, bh * 0.22, 'rgba(255,255,255,.8)', Math.max(1, u * 0.0024));
        text(c, F.INFO, bx + bh * 1.0 + u * 0.014, by + bh * 0.53, { size: is, weight: 600, color: 'rgba(255,255,255,.92)', base: 'middle', max: bw - bh * 1.5 - u * 0.014 });
      }
      c.restore();
    }
  }
});
}

/* ==== fx_news2.js ==== */
/* 뉴스·매체 읽기 6종: 인터뷰 화면 · 팩트체크 · 출처 표시 · 광고 표시 · AI 표시 · 지도 핀 (우리 반 뉴스 위에 겹쳐 쓰는 매체 교육 표시들) */
{
const n2INK = '#1d1d1f';
const n2M = u => u * 0.045;                                          // 화면 가장자리 여백
const n2Slot = (u, k) => n2M(u) + u * [0, 0, 0.095, 0.18][k];       // 위쪽 자리: 1 = 모서리(LIVE·로고 몫), 2·3 = 그 아래(출처·광고·AI 표시)
const n2Band = (H, u) => H - H * 0.13 - u * 0.012;                   // 아래 띠(속보·자막 몫) 바로 위
const n2R = A => A.f.r * 1.3 + A.u * 0.022;                          // 피할 얼굴 원 반지름(틈 포함)
// 가로 띠 [y1, y2]에서 얼굴 원이 차지하는 반너비 (안 겹치면 -1)
const n2Ext = (f, y1, y2, R) => { const d = f.y < y1 ? y1 - f.y : f.y > y2 ? f.y - y2 : 0; return d >= R ? -1 : Math.sqrt(R * R - d * d); };
// [y1, y2] 띠에서 왼쪽(L)·오른쪽(R) 여백부터 얼굴 앞까지 쓸 수 있는 너비
const n2Room = (A, y1, y2, side) => {
  const { W, u, f } = A, m = n2M(u), e = n2Ext(f, y1, y2, n2R(A));
  if (e < 0) return W - 2 * m;
  return side === 'L' ? f.x - e - m : W - m - (f.x + e);
};
// 낱말 단위 줄 나누기: maxLines 안에 들어갈 때까지 글자를 조금씩 줄임 (minSize 아래로는 안 줄임)
function n2Wrap(c, s, maxW, size, weight, fam, maxLines, minSize) {
  const words = String(s == null ? '' : s).split(/\s+/).filter(Boolean);
  let sz = size, out = { lines: [], size, w: 0 };
  for (let k = 0; k < 16; k++) {
    font(c, sz, weight, fam);
    const lines = []; let cur = '';
    for (const wd of words) { const nx = cur ? cur + ' ' + wd : wd; if (!cur || c.measureText(nx).width <= maxW) cur = nx; else { lines.push(cur); cur = wd; } }
    if (cur) lines.push(cur);
    const mw = lines.reduce((a, l) => Math.max(a, c.measureText(l).width), 0);
    out = { lines, size: sz, w: Math.min(mw, maxW) };
    if ((lines.length <= maxLines && mw <= maxW) || sz <= minSize) break;
    sz = Math.max(minSize, sz * 0.93);
  }
  if (out.lines.length > maxLines) out.lines = out.lines.slice(0, maxLines - 1).concat([out.lines.slice(maxLines - 1).join(' ')]);
  return out;
}
// 판(w×h)을 어깨 옆에: 얼굴 원 밖, 아래 띠 위. 안 되면 조금씩 줄이고, 그래도 안 되면 아래 띠까지 씀
// 한번 정한 쪽·크기는 웬만하면 지킴 (얼굴이 흔들려도 판이 좌우로 뛰지 않게)
const n2Mem = new Map();
function n2Place(A, id, w, h, prefs, y0) {
  const { W, H, u, f } = A, m = n2M(u), R = n2R(A), yT = m;
  const lims = [n2Band(H, u), H - m];
  const fit = (side, s, yB) => {
    const ww = w * s, hh = h * s;
    if (ww > W - 2 * m || hh > yB - yT) return null;
    const x = side === 'R' ? W - m - ww : m;
    const cd = side === 'R' ? x - f.x : f.x - (x + ww);            // 얼굴 가운데에서 판 가까운 변까지
    const dmin = cd >= R ? 0 : cd <= 0 ? R : Math.sqrt(R * R - cd * cd);
    let y = clamp(y0 - hh / 2, yT, yB - hh);
    if (dmin > 0 && !(y >= f.y + dmin || y + hh <= f.y - dmin)) {
      const below = Math.max(y, f.y + dmin), above = Math.min(y, f.y - dmin - hh);
      if (below + hh <= yB) y = below; else if (above >= yT) y = above; else return null;
    }
    return { x, y, s, side, yB };
  };
  const plan = [];
  [1, 0.95, 0.9, 0.85, 0.8].forEach(s => plan.push([s, lims[0]]));
  [1, 0.95, 0.9, 0.85, 0.8].forEach(s => plan.push([s, lims[1]]));
  [0.75, 0.7, 0.65, 0.6, 0.55, 0.5].forEach(s => plan.push([s, lims[1]]));
  let best = null, rank = 0;
  for (let i = 0; i < plan.length && !best; i++) for (let j = 0; j < prefs.length && !best; j++) { const r = fit(prefs[j], plan[i][0], plan[i][1]); if (r) { best = r; rank = i; } }
  if (!best) { best = { x: W - m - w * 0.5, y: H - m - h * 0.5, s: 0.5, side: 'R', yB: lims[1] }; rank = plan.length; }
  best.rank = rank;
  const key = id + W + 'x' + H, old = n2Mem.get(key);
  if (old && (old.side !== best.side || old.s !== best.s || old.yB !== best.yB) && rank >= old.rank - 2) {
    const keep = fit(old.side, old.s, old.yB);
    if (keep) { keep.rank = old.rank; n2Mem.set(key, keep); return keep; }
  }
  n2Mem.set(key, best);
  return best;
}
// 말 시작에 맞춰 넘어가는 시각들 (너무 자주 바뀌지 않게 gap초 이상 띄움). '고르게' 설정도 A.checks가 따름
const n2Steps = (A, first, gap) => {
  const n = Math.min(4000, Math.ceil(Math.max(0, A.t) / 0.6) + 3), out = [first];
  for (const tt of A.checks(n)) if (tt >= out[out.length - 1] + gap) out.push(tt);
  return out;
};
const n2Shadow = (c, u, a = 0.45, b = 0.012) => { c.shadowColor = `rgba(0,0,0,${a})`; c.shadowBlur = u * b; c.shadowOffsetY = u * 0.002; };

/* ---------- 1. 인터뷰 화면 ---------- */
add({
  id: 'interview', cat: 'news', ko: '인터뷰 화면', layer: true, cue: true, thumbT: 3.6,
  desc: '위에서 질문 카드가 내려오고, 아래에 이름 자막과 말할 때마다 바뀌는 답 요약이 떠요',
  fields: [
    { k: 'Q', ko: '질문', v: '쉬는 시간이 15분으로 늘면 어떨까요?' },
    { k: 'NAME', ko: '이름', v: '김하늘' },
    { k: 'ROLE', ko: '소속·역할', v: '6학년 1반 학생 · 예시' },
    { k: 'SUMS', ko: '답 요약 (말할 때마다 다음 줄)', v: ['친구들과 더 오래 놀 수 있어요', '화장실 다녀올 시간이 넉넉해요', '대신 수업이 조금 늦게 끝나요', '반 친구들과 함께 정하고 싶어요'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A, wide = W > H, m = n2M(u), R = n2R(A);
    A.drawFrame();
    if (A.t <= 0) return;
    // 가장자리 얇은 틀: 네 변이 가운데에서 모서리로 뻗어 만남
    const fi = u * 0.022, kf = easeIO(A.t / 1.2), hx = (W / 2 - fi) * kf, hy = (H / 2 - fi) * kf;
    c.save();
    c.beginPath();
    c.moveTo(W / 2 - hx, fi); c.lineTo(W / 2 + hx, fi); c.moveTo(W / 2 - hx, H - fi); c.lineTo(W / 2 + hx, H - fi);
    c.moveTo(fi, H / 2 - hy); c.lineTo(fi, H / 2 + hy); c.moveTo(W - fi, H / 2 - hy); c.lineTo(W - fi, H / 2 + hy);
    c.strokeStyle = 'rgba(0,0,0,.16)'; c.lineWidth = Math.max(2, u * 0.0055); c.stroke();   // 밝은 배경에서도 보이게 옅은 그늘 선 (그림자 흐림은 무거워서 안 씀)
    c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = Math.max(1, u * 0.0022); c.stroke();
    c.restore();

    // 질문 카드: 머리 바로 위로 내려옴 (자리가 없으면 얼굴 옆으로 비킴)
    const q = String(F.Q || '').trim();
    if (q) {
      const pad = u * 0.026, bs = u * 0.052, qs = u * 0.036;
      const layQ = (maxW, n) => { const L = n2Wrap(c, q, maxW - pad * 3 - bs, qs, 700, SANS, n, u * 0.028); L.cw = L.w + pad * 3 + bs; L.ch = Math.max(bs, L.lines.length * L.size * 1.34) + pad * 2; return L; };
      const spot = L => {
        const y = Math.max(m, f.y - R - L.ch - 1), x0 = clamp(f.x - L.cw / 2, m, W - m - L.cw), e = n2Ext(f, y, y + L.ch, R);
        if (e < 0 || x0 + L.cw <= f.x - e || x0 >= f.x + e) return { x: x0, y };
        if (f.x - e - L.cw >= m) return { x: f.x - e - L.cw, y };
        if (f.x + e + L.cw <= W - m) return { x: f.x + e, y };
        return null;
      };
      let L = layQ(Math.min(W - m * 2, wide ? W * 0.56 : u * 0.92), 2), at = spot(L);
      if (!at) {
        L = layQ(Math.max(u * 0.3, Math.max(f.x - R - m, W - m - f.x - R)), 3);
        at = spot(L) || { x: clamp(f.x - L.cw / 2, m, W - m - L.cw), y: m };
      }
      const kq = A.t - 0.15;
      if (kq > 0) {
        c.save(); c.globalAlpha *= ease(kq / 0.35); c.translate(0, -(1 - spring(kq * 1.15)) * u * 0.07);
        c.save(); c.shadowColor = 'rgba(10,16,32,.28)'; c.shadowBlur = u * 0.04; c.shadowOffsetY = u * 0.012;
        rr(c, at.x, at.y, L.cw, L.ch, u * 0.02); c.fillStyle = 'rgba(255,255,255,.96)'; c.fill(); c.restore();
        rr(c, at.x + pad, at.y + (L.ch - bs) / 2, bs, bs, u * 0.012); c.fillStyle = P; c.fill();
        text(c, 'Q', at.x + pad + bs / 2, at.y + L.ch / 2 + bs * 0.05, { size: bs * 0.78, weight: 400, fam: LATIN_SERIF, color: '#ffffff', align: 'center', base: 'middle' });
        const tx = at.x + pad * 2 + bs, lh = L.size * 1.34, ty = at.y + L.ch / 2 - (L.lines.length - 1) * lh / 2, kr = ease((A.t - 0.45) / 0.7);
        c.save(); c.beginPath(); c.rect(tx - 2, at.y, (L.w + 4) * kr, L.ch); c.clip();
        L.lines.forEach((ln, i) => text(c, ln, tx, ty + i * lh, { size: L.size, weight: 700, color: n2INK, base: 'middle', max: L.w + 1 }));
        c.restore();
        c.restore();
      }
    }

    // 아래 1/3: 이름 줄 + 답 요약 판
    const name = String(F.NAME || '').trim(), role = String(F.ROLE || '').trim(), sums = A.list(F.SUMS);
    const bot = n2Band(H, u), x0 = m + u * 0.012, sumS = u * 0.04, sp = u * 0.032, r1h = u * 0.062, g1 = u * 0.014;
    const panH = Lx => Lx.lines.length * Lx.size * 1.38 + sp * 1.15;
    const lay = mw => sums.map(s => {   // 한 줄로 조금 줄여 보고, 그래도 넘치면 두 줄
      const one = n2Wrap(c, '“' + s + '”', mw - sp * 2, sumS, 700, SERIF, 1, u * 0.033);
      font(c, one.size, 700, SERIF);
      return c.measureText(one.lines[0] || '').width <= mw - sp * 2 + 0.5 ? one : n2Wrap(c, '“' + s + '”', mw - sp * 2, sumS, 700, SERIF, 2, u * 0.028);
    });
    let side = 'L', room = W - 2 * x0, Ls = [], nl = 1, top = bot;
    for (let pass = 0; pass < 2; pass++) {
      top = bot - (r1h + g1 + nl * sumS * 1.38 + sp * 1.15);
      const rl = n2Room(A, top, bot, 'L'), rrt = n2Room(A, top, bot, 'R');
      side = rl >= u * 0.42 || rl >= rrt ? 'L' : 'R';
      room = Math.max(u * 0.36, Math.min(side === 'L' ? rl : rrt, wide ? W * 0.62 : W - 2 * x0));
      Ls = lay(room);
      nl = Ls.reduce((a, Lx) => Math.max(a, Lx.lines.length), 1);
    }
    top = bot - (r1h + g1 + nl * sumS * 1.38 + sp * 1.15);
    const ax = side === 'L' ? x0 : W - x0;   // 붙는 쪽 끝
    // 이름 줄: [인터뷰] 이름 역할
    const tr = A.t - 0.55;
    if (tr > 0 && (name || role)) {
      const tagS = u * 0.027, nameS = u * 0.046, roleS = u * 0.029, gp = u * 0.016;
      font(c, tagS, 700); const tagW = c.measureText('인터뷰').width + u * 0.026;
      font(c, nameS, 800); const nW = name ? c.measureText(name).width : 0;
      font(c, roleS, 500); const rW = role ? c.measureText(role).width : 0;
      const rowW = tagW + gp + nW + (role ? gp + rW : 0), sc = Math.min(1, room / rowW), kx = ease(tr / 0.55), cy = top + r1h / 2;
      c.save();
      c.globalAlpha *= ease(tr / 0.3);
      c.translate(side === 'L' ? ax : ax - rowW * sc, cy); c.scale(sc, sc);
      c.beginPath(); c.rect(-u * 0.02, -r1h, (rowW + u * 0.04) * kx, r1h * 2); c.clip();
      c.translate(-(1 - kx) * u * 0.03, 0);
      const th = u * 0.044;
      rr(c, 0, -th / 2, tagW, th, u * 0.007); c.fillStyle = P; c.fill();
      text(c, '인터뷰', tagW / 2, u * 0.001, { size: tagS, weight: 700, color: '#ffffff', align: 'center', base: 'middle' });
      n2Shadow(c, u, 0.5, 0.014);
      if (name) text(c, name, tagW + gp, u * 0.002, { size: nameS, weight: 800, color: '#ffffff', base: 'middle' });
      if (role) text(c, role, tagW + gp + nW + gp, u * 0.004, { size: roleS, weight: 500, color: 'rgba(255,255,255,.88)', base: 'middle' });
      c.restore();
    }
    // 답 요약: 말할 때마다 다음 줄 (앞 줄은 위로 빠지고 새 줄이 아래에서 올라옴)
    const n = Ls.length;
    if (n && A.t > 0.9) {
      const steps = n2Steps(A, 0.9, 2.2);
      let i = 0; while (i + 1 < steps.length && steps[i + 1] <= A.t) i++;
      const lt = A.t - steps[i], cur = Ls[i % n], prev = i > 0 ? Ls[(i - 1) % n] : null;
      const cw = cur.w + sp * 2, ch = panH(cur), kw = ease(lt / 0.42);
      const pw = prev ? lerp(prev.w + sp * 2, cw, kw) : cw * ease(lt / 0.5), ph = prev ? lerp(panH(prev), ch, kw) : ch;
      const py = top + r1h + g1, px = side === 'L' ? ax : ax - pw;
      if (pw > u * 0.02) {
        c.save(); c.globalAlpha *= prev ? 1 : ease(lt / 0.3);
        glass(A, px, py, pw, ph, u * 0.016, true, 'rgba(31,52,96,.55)');
        c.fillStyle = mix(P, '#ffffff', 0.3); c.fillRect(px + sp * 0.6, py, u * 0.06, Math.max(2, u * 0.004));
        c.beginPath(); c.rect(px, py, pw, ph); c.clip();
        const drawSum = (Lx, dy, al) => {
          if (al <= 0.01) return;
          const lh = Lx.size * 1.38, y1 = py + ph / 2 - (Lx.lines.length - 1) * lh / 2 + dy;
          c.save(); c.globalAlpha *= al;
          Lx.lines.forEach((ln, j) => text(c, ln, px + sp, y1 + j * lh + u * 0.002, { size: Lx.size, weight: 700, fam: SERIF, color: '#ffffff', base: 'middle', max: Lx.w + 1 }));
          c.restore();
        };
        if (prev && lt < 0.3) { const eo = ease(lt / 0.26); drawSum(prev, -ph * 0.5 * eo, 1 - eo); }
        const ein = ease((lt - (prev ? 0.12 : 0.15)) / 0.4);
        drawSum(cur, (1 - ein) * ph * 0.45, ein);
        c.restore();
      }
    }
  }
});

/* ---------- 2. 팩트체크 ---------- */
const n2VERD = [['false', '거짓'], ['mfalse', '대체로 거짓'], ['half', '판단 유보'], ['mtrue', '대체로 사실'], ['true', '사실']];
const n2VCOL = ['#c8102e', '#6e1a2f', '#8e8e93', '#4d7468', '#2f5d50'];
add({
  id: 'factcheck', cat: 'news', ko: '팩트체크', layer: true, thumbT: 4.4,
  desc: '어깨 옆 카드에 주장이 뜨고, 판정 눈금 위 바늘이 흔들리다 판정에 멈춘 뒤 근거 한 줄이 붙어요',
  fields: [
    { k: 'CLAIM', ko: '주장', v: '우리 학교 운동장은 축구장보다 넓다' },
    { k: 'VERDICT', ko: '판정', v: 'mfalse', opts: n2VERD },
    { k: 'BASIS', ko: '근거 한 줄', v: '줄자로 재어 보니 축구장의 절반쯤이었어요' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const vi0 = n2VERD.findIndex(v => v[0] === F.VERDICT), vi = vi0 < 0 ? 1 : vi0, vcol = n2VCOL[vi];
    const p = u * 0.034, CW = W > H ? u * 0.58 : Math.min(u * 0.78, W - n2M(u) * 2), iw = CW - p * 2;
    font(c, u * 0.026, 700); const bLabW = c.measureText('근거').width + u * 0.014;
    const cl = n2Wrap(c, String(F.CLAIM || '').trim() ? '“' + String(F.CLAIM).trim() + '”' : '', iw, u * 0.038, 700, SERIF, 3, u * 0.03);
    const bl = n2Wrap(c, F.BASIS, iw - bLabW, u * 0.028, 500, SANS, 2, u * 0.026);
    // 세로 자리 (가운데 기준선들)
    const yHead = p + u * 0.014, yCL = yHead + u * 0.05, yC0 = yCL + u * 0.044, clLh = cl.size * 1.34, nCl = Math.max(1, cl.lines.length);
    const yPill = yC0 + (nCl - 1) * clLh + u * 0.07, yBar = yPill + u * 0.044, barH = u * 0.016, yLab = yBar + barH + u * 0.026;
    const yRule = yLab + u * 0.054, yB0 = yRule + u * 0.036, blLh = bl.size * 1.42, nBl = Math.max(1, bl.lines.length);
    const CH = yB0 + (nBl - 1) * blLh + bl.size * 0.6 + p * 0.75, CH0 = yRule + p * 0.3;
    const pl = n2Place(A, 'factcheck', CW, CH, ['R', 'L'], f.y + f.r * 0.9);
    // 바늘: 가운데에서 좌우로 흔들리다 판정 칸에 멈춤
    const tau = A.t - 0.9, settle = easeIO((tau - 0.3) / 1.9), done = clamp((tau - 2.4) / 0.4);
    let pos = 2;
    if (tau > 0) pos = lerp(2, vi, settle) + Math.sin(tau * 6.2) * 1.7 * Math.exp(-tau * 0.8) * (1 - clamp(tau / 2.6));
    pos = clamp(pos, -0.3, 4.3);
    c.save();
    if (enter(c, A, 0, pl.x + CW * pl.s / 2, pl.y + CH * pl.s / 2)) {
      c.translate(pl.x, pl.y); c.scale(pl.s, pl.s);
      const kB = ease((tau - 2.7) / 0.5), chh = bl.lines.length ? lerp(CH0, CH, ease((tau - 2.55) / 0.5)) : CH0;   // 근거가 붙을 때 카드가 아래로 자람
      c.save(); c.shadowColor = 'rgba(10,16,32,.3)'; c.shadowBlur = u * 0.045; c.shadowOffsetY = u * 0.014;
      rr(c, 0, 0, CW, chh, u * 0.022); c.fillStyle = 'rgba(255,255,255,.97)'; c.fill(); c.restore();
      c.save(); rr(c, 0, 0, CW, chh, u * 0.022); c.clip();
      c.fillStyle = mix('#c7c7cc', vcol, done); c.fillRect(0, 0, CW, u * 0.009);   // 위 띠: 판정 나면 판정 색
      c.restore();
      text(c, '팩트체크', p, yHead, { size: u * 0.032, weight: 800, color: n2INK, base: 'middle' });
      text(c, '예시', CW - p, yHead, { size: u * 0.026, weight: 500, color: '#8e8e93', align: 'right', base: 'middle' });
      c.fillStyle = 'rgba(0,0,0,.08)'; c.fillRect(p, yHead + u * 0.026, iw, Math.max(1, u * 0.0016));
      text(c, '주장', p, yCL, { size: u * 0.026, weight: 700, color: '#8e8e93', base: 'middle' });
      cl.lines.forEach((ln, i) => text(c, ln, p, yC0 + i * clLh, { size: cl.size, weight: 700, fam: SERIF, color: n2INK, base: 'middle', max: iw }));
      // 눈금 5칸
      const gp = u * 0.008, cw5 = (iw - gp * 4) / 5, cx = i => p + i * (cw5 + gp) + cw5 / 2;
      const kb = ease((A.t - 0.35) / 0.6);
      for (let i = 0; i < 5; i++) {
        const sel = i === vi, al = lerp(0.5, sel ? 1 : 0.18, done), kk = ease((A.t - 0.35 - i * 0.06) / 0.4);
        if (kk <= 0) continue;
        rr(c, p + i * (cw5 + gp), yBar, cw5 * kk, barH, barH / 2); c.fillStyle = rgba(n2VCOL[i], al); c.fill();
      }
      n2VERD.forEach((v, i) => {
        const sel = i === vi;
        c.save(); c.globalAlpha *= kb;
        v[1].split(' ').forEach((s, j) => text(c, s, cx(i), yLab + j * u * 0.031, { size: u * 0.026, weight: sel && done > 0.5 ? 800 : 600, color: sel ? mix('#8e8e93', n2VCOL[i], done) : '#8e8e93', align: 'center', base: 'middle', max: cw5 + gp * 0.8 }));
        c.restore();
      });
      // 바늘
      const nx = p + pos * (cw5 + gp) + cw5 / 2;
      if (kb > 0) {
        c.save(); c.globalAlpha *= kb; c.strokeStyle = n2INK; c.lineWidth = u * 0.0034; c.lineCap = 'round';
        c.beginPath(); c.moveTo(nx, yBar - u * 0.016); c.lineTo(nx, yBar + barH + u * 0.006); c.stroke();
        dot(c, nx, yBar - u * 0.019, u * 0.0068, n2INK);
        c.restore();
      }
      // 판정 알약 (멈춘 뒤) · 그 전엔 '판정 중'
      if (done < 1 && kb > 0) text(c, '판정 중…', CW / 2, yPill, { size: u * 0.026, weight: 600, color: `rgba(142,142,147,${(1 - done) * kb})`, align: 'center', base: 'middle' });
      if (tau > 2.4) {
        const vs = u * 0.028; font(c, vs, 800);
        const pw = c.measureText(n2VERD[vi][1]).width + u * 0.036, ph = u * 0.046, sx = clamp(nx, p + pw / 2, CW - p - pw / 2), k = spring((tau - 2.4) * 1.3);
        c.save(); c.globalAlpha *= ease((tau - 2.4) / 0.25);
        c.translate(sx, yPill); c.scale(0.85 + 0.15 * k, 0.85 + 0.15 * k);
        rr(c, -pw / 2, -ph / 2, pw, ph, ph / 2); c.fillStyle = vcol; c.fill();
        text(c, n2VERD[vi][1], 0, u * 0.001, { size: vs, weight: 800, color: '#ffffff', align: 'center', base: 'middle' });
        c.restore();
      }
      // 근거
      if (kB > 0 && bl.lines.length) {
        c.fillStyle = `rgba(0,0,0,${0.08 * kB})`; c.fillRect(p, yRule, iw, Math.max(1, u * 0.0016));
        c.save(); c.globalAlpha *= kB; c.translate(0, (1 - kB) * u * 0.012);
        text(c, '근거', p, yB0, { size: u * 0.026, weight: 700, color: vcol, base: 'middle' });
        bl.lines.forEach((ln, i) => text(c, ln, p + bLabW, yB0 + i * blLh, { size: bl.size, weight: 500, color: '#3a3a40', base: 'middle', max: iw - bLabW }));
        c.restore();
      }
    }
    c.restore();
  }
});

/* ---------- 3. 출처 표시 ---------- */
// 문서 아이콘 (선)
function n2Doc(c, x, y, s, col, lw) {
  const w = s * 0.74, h = s, fo = s * 0.27, l = x - w / 2, t = y - h / 2;
  c.save(); c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = 'round'; c.lineCap = 'round';
  c.beginPath(); c.moveTo(l, t); c.lineTo(l + w - fo, t); c.lineTo(l + w, t + fo); c.lineTo(l + w, t + h); c.lineTo(l, t + h); c.closePath(); c.stroke();
  c.beginPath(); c.moveTo(l + w - fo, t); c.lineTo(l + w - fo, t + fo); c.lineTo(l + w, t + fo); c.stroke();
  c.beginPath(); c.moveTo(l + w * 0.24, t + h * 0.52); c.lineTo(l + w * 0.76, t + h * 0.52); c.moveTo(l + w * 0.24, t + h * 0.74); c.lineTo(l + w * 0.6, t + h * 0.74); c.stroke();
  c.restore();
}
add({
  id: 'source', cat: 'news', ko: '출처 표시', layer: true, thumbT: 2.2,
  desc: '오른쪽 위에 자료 이름과 날짜가 든 출처 칩이 뜨고, 왼쪽 위에 "자료 화면" 표시가 붙어요',
  fields: [
    { k: 'SOURCE', ko: '자료·기관 이름', v: '6학년 1반 급식 설문' },
    { k: 'DATE', ko: '날짜', v: '2026년 12월 조사 · 예시' },
    { k: 'TAG', ko: '왼쪽 위 표시', v: '자료 화면' }
  ],
  draw(A) {
    const { ctx: c, u, F, P, W } = A, m = n2M(u);
    A.drawFrame();
    if (A.t <= 0) return;
    // 왼쪽 위: 자료 화면
    const tag = String(F.TAG || '').trim(), ka = A.t - 0.35;
    if (tag && ka > 0) {
      const s = u * 0.027, h = u * 0.054;
      font(c, s, 600); const w = c.measureText(tag).width + u * 0.036;
      c.save(); c.globalAlpha *= ease(ka / 0.4); c.translate(-(1 - ease(ka / 0.5)) * u * 0.02, 0);
      rr(c, m, m, w, h, u * 0.006); c.fillStyle = 'rgba(8,10,16,.42)'; c.fill();
      c.lineWidth = Math.max(1, u * 0.0018); c.strokeStyle = 'rgba(255,255,255,.82)'; c.stroke();
      text(c, tag, m + w / 2, m + h / 2 + u * 0.001, { size: s, weight: 600, color: '#ffffff', align: 'center', base: 'middle' });
      c.restore();
    }
    // 오른쪽 위 아래쪽: 출처 칩 (자리가 좁으면 두 줄)
    const src = String(F.SOURCE || '').trim(), date = String(F.DATE || '').trim();
    if (!src && !date) return;
    const y = n2Slot(u, 3), px = u * 0.024, ic = u * 0.032, gp = u * 0.014, labS = u * 0.027, srcS = u * 0.033, dS = u * 0.027;
    font(c, labS, 700); const lw = c.measureText('출처').width;
    font(c, srcS, 700); const sw = src ? c.measureText(src).width : 0;
    font(c, dS, 500); const dw = date ? c.measureText(date).width : 0;
    const h1 = u * 0.07, room1 = Math.max(u * 0.26, n2Room(A, y, y + h1, 'R'));
    const w1 = px * 2 + ic + gp + lw + (src ? gp * 2 + sw : 0) + (date ? gp * 1.2 + dw : 0);
    const one = w1 <= Math.min(room1, W - 2 * m);
    const h = one ? h1 : u * 0.114, room = one ? room1 : Math.max(u * 0.26, n2Room(A, y, y + h, 'R'));
    const w = one ? w1 : Math.min(room, Math.max(px * 2 + ic + gp + lw + (date ? gp * 1.2 + dw : 0), px * 2 + sw));
    const x = W - m - w, kc = ease((A.t - 0.1) / 0.55);
    if (kc <= 0) return;
    c.save();
    c.beginPath(); c.rect(x + w * (1 - kc) - u * 0.004, y - u * 0.06, w * kc + u * 0.08, h + u * 0.12); c.clip();
    c.globalAlpha *= ease((A.t - 0.1) / 0.3);
    glass(A, x, y, w, h, u * 0.014, true);
    const ky = ease((A.t - 0.35) / 0.45);
    c.globalAlpha *= ky;
    const r1 = one ? y + h / 2 : y + u * 0.035, lab = mix(P, '#ffffff', 0.45);
    n2Doc(c, x + px + ic / 2, r1, ic * 0.86, '#ffffff', Math.max(1.2, u * 0.0028));
    let xx = x + px + ic + gp;
    text(c, '출처', xx, r1 + u * 0.001, { size: labS, weight: 700, color: lab, base: 'middle' });
    xx += lw + gp;
    if (one) {
      if (src) {
        c.fillStyle = 'rgba(255,255,255,.26)'; c.fillRect(xx, r1 - h * 0.22, Math.max(1, u * 0.0016), h * 0.44);
        xx += gp;
        text(c, src, xx, r1 + u * 0.001, { size: srcS, weight: 700, color: '#ffffff', base: 'middle' });
        xx += sw + gp * 1.2;
      }
      if (date) text(c, date, xx, r1 + u * 0.002, { size: dS, weight: 500, color: 'rgba(255,255,255,.62)', base: 'middle' });
    } else {
      if (date) text(c, date, xx + gp * 0.2, r1 + u * 0.002, { size: dS, weight: 500, color: 'rgba(255,255,255,.62)', base: 'middle', max: x + w - px - xx });
      if (src) text(c, src, x + px, y + h - u * 0.036, { size: srcS, weight: 700, color: '#ffffff', base: 'middle', max: w - px * 2 });
    }
    c.restore();
  }
});

/* ---------- 4. 광고 표시 ---------- */
add({
  id: 'adlabel', cat: 'news', ko: '광고 표시', layer: true, thumbT: 2.4,
  desc: '왼쪽 위에 "유료 광고 포함" 표시가 또렷하게 뜨고, 그 아래로 누구의 지원인지 알리는 한 줄 띠가 잠깐 나와요',
  fields: [
    { k: 'LABEL', ko: '표시 글', v: '유료 광고 포함' },
    { k: 'NOTE', ko: '아래 한 줄 (잠깐 나옴)', v: '이 영상은 쿼카문구의 지원을 받았어요 · 예시' }
  ],
  draw(A) {
    const { ctx: c, u, F, P, W } = A, m = n2M(u);
    A.drawFrame();
    if (A.t <= 0) return;
    const lab = String(F.LABEL || '').trim(), note = String(F.NOTE || '').trim();
    const x = m, y = n2Slot(u, 2), h = u * 0.066, ls = u * 0.034, ic = u * 0.03, px = u * 0.022;
    font(c, ls, 700); const tw = c.measureText(lab).width;
    const room = Math.max(u * 0.36, Math.min(W - 2 * m, n2Room(A, y, y + h, 'L')));
    const w = Math.min(room, px * 2 + ic + u * 0.014 + tw);
    // 아래 한 줄 띠: 표시 밑에서 내려왔다가 6초쯤 뒤 다시 들어감. 아래 가는 선이 남은 시간
    if (note) {
      const vis = ease((A.t - 0.75) / 0.45) * (1 - ease((A.t - 6.6) / 0.45));
      if (vis > 0.001) {
        const ny = lab ? y + h + u * 0.008 : y, nRoom = Math.max(u * 0.4, Math.min(W - 2 * m, n2Room(A, ny, ny + u * 0.1, 'L')));
        const L = n2Wrap(c, note, nRoom - u * 0.044, u * 0.028, 500, SANS, 2, u * 0.026);
        const lh = L.size * 1.42, nh = L.lines.length * lh + u * 0.032, nw = L.w + u * 0.044, bar = Math.max(1.5, u * 0.003);
        c.save();
        c.beginPath(); c.rect(x - u * 0.03, ny, nw + u * 0.06, nh + u * 0.04); c.clip();
        c.translate(0, -(1 - vis) * (nh + u * 0.012));
        rr(c, x, ny, nw, nh, u * 0.008); c.fillStyle = 'rgba(14,16,22,.8)'; c.fill();
        L.lines.forEach((ln, i) => text(c, ln, x + u * 0.022, ny + u * 0.016 + lh * (i + 0.5), { size: L.size, weight: 500, color: '#ffffff', base: 'middle', max: nw - u * 0.044 }));
        const kp = 1 - clamp((A.t - 1.2) / 5.4);
        c.save(); rr(c, x, ny, nw, nh, u * 0.008); c.clip();
        c.fillStyle = mix(P, '#ffffff', 0.3); c.fillRect(x, ny + nh - bar, nw * kp, bar);
        c.restore();
        c.restore();
      }
    }
    // 표시 (흰 바탕 · 검은 글 · i 아이콘)
    c.save();
    if (lab && enter(c, A, 0, x + w / 2, y + h / 2)) {
      c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = u * 0.022; c.shadowOffsetY = u * 0.006;
      rr(c, x, y, w, h, u * 0.008); c.fillStyle = '#ffffff'; c.fill(); c.restore();
      const icx = x + px + ic / 2, icy = y + h / 2;
      c.save(); c.lineWidth = Math.max(1.2, u * 0.0028); c.strokeStyle = n2INK; c.lineCap = 'round';
      c.beginPath(); c.arc(icx, icy, ic / 2, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(icx, icy - ic * 0.02); c.lineTo(icx, icy + ic * 0.24); c.stroke();
      c.restore();
      dot(c, icx, icy - ic * 0.2, ic * 0.07, n2INK);
      text(c, lab, x + px + ic + u * 0.014, y + h / 2 + u * 0.001, { size: ls, weight: 700, color: n2INK, base: 'middle', max: w - px * 2 - ic - u * 0.014 });
    }
    c.restore();
  }
});

/* ---------- 5. AI 표시 ---------- */
// 반짝 선 아이콘: 네 갈래 별(오목한 변) + 작은 별. rot은 큰 별만 돌림(네 갈래라 90° 돌면 처음 모습)
function n2Spark(c, x, y, s, rot, col, lw, twk) {
  const star = (cx, cy, r, a0) => {
    c.beginPath();
    for (let i = 0; i <= 4; i++) {
      const a = a0 + i * Math.PI / 2, px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
      if (!i) { c.moveTo(px, py); continue; }
      const am = a - Math.PI / 4;
      c.quadraticCurveTo(cx + Math.cos(am) * r * 0.16, cy + Math.sin(am) * r * 0.16, px, py);
    }
    c.closePath(); c.stroke();
  };
  c.save(); c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = 'round';
  star(x - s * 0.1, y + s * 0.08, s * 0.42, rot - Math.PI / 2);
  star(x + s * 0.3, y - s * 0.3, s * 0.16 * (twk || 1), -Math.PI / 2);
  c.restore();
}
add({
  id: 'aitag', cat: 'news', ko: 'AI 표시', layer: true, cue: true, thumbT: 2.6,
  desc: '오른쪽 위에 "AI로 만든 장면 포함" 표시가 뜨고 구석에 옅은 워터마크가 남아요. 말을 시작할 때마다 표시가 살짝 숨쉬어요',
  fields: [
    { k: 'LABEL', ko: '표시 글', v: 'AI로 만든 장면 포함' },
    { k: 'NOTE', ko: '구석 워터마크', v: 'AI 생성 장면 · 예시' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A, m = n2M(u);
    A.drawFrame();
    if (A.t <= 0) return;
    const lab = String(F.LABEL || '').trim(), note = String(F.NOTE || '').trim();
    // 숨쉬기: 마지막 말 시작부터 1.1초 동안 부드럽게 커졌다 돌아옴
    let lc = -1; for (const q of A.cues) if (q <= A.t && q > lc) lc = q;
    const dt = lc < 0.6 ? 99 : A.t - lc, pulse = dt < 1.1 ? Math.sin(Math.PI * clamp(dt / 1.1)) : 0;
    const rot = dt < 1.1 ? Math.PI / 2 * easeIO(dt / 1.1) : 0, twk = 1 + 0.18 * Math.sin(A.T * 1.4);
    if (lab) {
      const h = u * 0.064, ts = u * 0.031, ic = u * 0.036, px = u * 0.024, y = n2Slot(u, 2);
      font(c, ts, 600); const tw = c.measureText(lab).width;
      const room = Math.max(u * 0.34, Math.min(W - 2 * m, n2Room(A, y, y + h, 'R')));
      const w = Math.min(room, px * 2 + ic + u * 0.014 + tw), x = W - m - w;
      c.save();
      if (enter(c, A, 0.05, x + w / 2, y + h / 2)) {
        const sc = 1 + 0.04 * pulse, ex = x + w, ey = y + h / 2;
        c.translate(ex, ey); c.scale(sc, sc); c.translate(-ex, -ey);
        glass(A, x, y, w, h, h / 2, true);
        const g = c.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, rgba(mix(P, '#ffffff', 0.4), 0.6 + 0.35 * pulse)); g.addColorStop(1, `rgba(255,255,255,${0.2 + 0.3 * pulse})`);
        rr(c, x + 0.75, y + 0.75, w - 1.5, h - 1.5, h / 2); c.lineWidth = Math.max(1.2, u * 0.0022); c.strokeStyle = g; c.stroke();
        n2Spark(c, x + px + ic / 2, y + h / 2, ic * (1 + 0.12 * pulse), rot, '#ffffff', Math.max(1.1, u * 0.0026), twk);
        text(c, lab, x + px + ic + u * 0.014, y + h / 2 + u * 0.001, { size: ts, weight: 600, color: '#ffffff', base: 'middle', max: w - px * 2 - ic - u * 0.014 });
      }
      c.restore();
    }
    // 구석 워터마크 (오른쪽 아래, 아래 띠 바로 위)
    if (note) {
      const ka = ease((A.t - 0.6) / 0.9), s = u * 0.028, yb = n2Band(H, u) - u * 0.014;
      font(c, s, 600); const tw = c.measureText(note).width, wx = W - m;
      const e = n2Ext(f, yb - s, yb, n2R(A)), hit = e >= 0 && wx - tw - u * 0.04 < f.x + e && wx > f.x - e;
      c.save(); c.globalAlpha *= 0.46 * ka * (hit ? 0.5 : 1);
      c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = u * 0.006;
      text(c, note, wx, yb, { size: s, weight: 600, color: '#ffffff', align: 'right', base: 'alphabetic' });
      n2Spark(c, wx - tw - u * 0.022, yb - s * 0.36, s * 0.86, 0, '#ffffff', Math.max(1, u * 0.0022), 1);
      c.restore();
    }
  }
});

/* ---------- 6. 지도 핀 ---------- */
// 추상 지도(블록·길·강·공원). 실제 지도 흉내가 아닌 격자 그림. 크기·색이 같으면 다시 그리지 않음
const n2RX = [0.2, 0.46, 0.7, 0.92], n2RY = [0.18, 0.5, 0.8];
function n2MapImg(u, w, h) {
  const key = ['n2map', Math.round(w), Math.round(h)].join('|');
  let cv = CACHE.get(key);
  if (cv) return cv;
  const mine = [...CACHE.keys()].filter(k => String(k).startsWith('n2map|'));
  if (mine.length > 3) mine.forEach(k => CACHE.delete(k));
  cv = mk(w, h); const c = cv.getContext('2d');
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
  const X = [0].concat(n2RX, [1]).map(v => v * w), Y = [0].concat(n2RY, [1]).map(v => v * h), rw = u * 0.014, rw2 = u * 0.006;
  for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Y.length - 1; j++) {
    const x0 = X[i] + (i ? rw / 2 : -rw), x1 = X[i + 1] + (i + 1 < X.length - 1 ? -rw / 2 : rw);
    const y0 = Y[j] + (j ? rw / 2 : -rw), y1 = Y[j + 1] + (j + 1 < Y.length - 1 ? -rw / 2 : rw);
    const park = i === 3 && j === 2;
    rr(c, x0, y0, x1 - x0, y1 - y0, u * 0.005); c.fillStyle = park ? '#d6e2dd' : '#e8ebf0'; c.fill();
    if (park) { for (let k = 0; k < 7; k++) dot(c, lerp(x0, x1, 0.15 + 0.7 * rnd(k * 3.1 + 2)), lerp(y0, y1, 0.15 + 0.7 * rnd(k * 5.7 + 1)), u * 0.007, '#bccfc7'); continue; }
    if (rnd(i * 7 + j * 3 + 1) > 0.42) {   // 작은 골목
      c.fillStyle = '#ffffff';
      if (x1 - x0 > y1 - y0) c.fillRect(lerp(x0, x1, 0.35 + 0.3 * rnd(i + j * 5)), y0, rw2, y1 - y0);
      else c.fillRect(x0, lerp(y0, y1, 0.38 + 0.24 * rnd(i * 3 + j)), x1 - x0, rw2);
    }
  }
  // 강 (오른쪽 아래를 흐름) → 큰길은 다리처럼 강 위로
  c.lineCap = 'round';
  c.beginPath(); c.moveTo(w * 0.48, h * 1.12); c.bezierCurveTo(w * 0.62, h * 0.8, w * 0.84, h * 0.92, w * 1.08, h * 0.58);
  c.strokeStyle = '#b3c4e8'; c.lineWidth = u * 0.044; c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = u * 0.003; c.stroke();
  c.strokeStyle = '#ffffff'; c.lineWidth = rw; c.lineCap = 'butt';
  c.beginPath(); n2RX.forEach(v => { c.moveTo(v * w, 0); c.lineTo(v * w, h); }); n2RY.forEach(v => { c.moveTo(0, v * h); c.lineTo(w, v * h); }); c.stroke();
  CACHE.set(key, cv);
  return cv;
}
// 핀 (x, y = 뾰족한 끝)
function n2Pin(c, x, y, r, col) {
  c.beginPath(); c.moveTo(x, y);
  c.bezierCurveTo(x - r * 0.35, y - r * 0.7, x - r, y - r * 1.05, x - r, y - r * 1.75);
  c.arc(x, y - r * 1.75, r, Math.PI, 0);
  c.bezierCurveTo(x + r, y - r * 1.05, x + r * 0.35, y - r * 0.7, x, y);
  c.closePath(); c.fillStyle = col; c.fill();
  dot(c, x, y - r * 1.75, r * 0.38, '#ffffff');
}
add({
  id: 'mappin', cat: 'news', ko: '지도 핀', layer: true, thumbT: 3.4,
  desc: '어깨 옆에 지도 카드가 펼쳐지고 핀이 톡 떨어진 뒤, 장소 이름과 거리·시간이 붙어요',
  fields: [
    { k: 'PLACE', ko: '장소 이름', v: '쿼카초등학교 텃밭' },
    { k: 'ADDR', ko: '주소·위치 설명', v: '본관 뒤쪽 · 예시 위치' },
    { k: 'NOTE', ko: '거리·시간', v: '교실에서 걸어서 3분' }
  ],
  draw(A) {
    const { ctx: c, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const CW = u * 0.48, MH = u * 0.26, p = u * 0.026, rad = u * 0.022;
    const place = String(F.PLACE || '').trim(), addr = String(F.ADDR || '').trim(), note = String(F.NOTE || '').trim();
    const yP = MH + p + u * 0.02, yA = yP + u * 0.044, yN = (addr ? yA : yP) + u * 0.046, CH = (note ? yN : addr ? yA : yP) + u * 0.018 + p;
    const pl = n2Place(A, 'mappin', CW, CH, ['L', 'R'], f.y + f.r * 0.8);
    const map = n2MapImg(u, CW, MH);
    // 펼침: 세 쪽으로 접힌 지도가 차례로 펴짐 → 아래 이름 칸이 내려옴
    const sw = CW / 3, k1 = easeIO((A.t - 0.25) / 0.45), k2 = easeIO((A.t - 0.55) / 0.45), wv = sw * (1 + k1 + k2);
    const kh = ease((A.t - 1.3) / 0.45), ch = MH + (CH - MH) * kh;
    c.save();
    if (enter(c, A, 0, pl.x + CW * pl.s / 2, pl.y + CH * pl.s / 2)) {
      c.translate(pl.x, pl.y); c.scale(pl.s, pl.s);
      c.save(); c.shadowColor = 'rgba(10,16,32,.3)'; c.shadowBlur = u * 0.045; c.shadowOffsetY = u * 0.014;
      rr(c, 0, 0, wv, ch, rad); c.fillStyle = '#ffffff'; c.fill(); c.restore();
      c.save(); rr(c, 0, 0, wv, ch, rad); c.clip();
      c.drawImage(map, 0, 0, sw, MH, 0, 0, sw, MH);
      if (k1 > 0.002) { c.drawImage(map, sw, 0, sw, MH, sw, 0, sw * k1, MH); c.fillStyle = `rgba(20,28,48,${0.3 * (1 - k1)})`; c.fillRect(sw, 0, sw * k1, MH); }
      if (k2 > 0.002) { c.drawImage(map, sw * 2, 0, sw, MH, sw * (1 + k1), 0, sw * k2, MH); c.fillStyle = `rgba(20,28,48,${0.3 * (1 - k2)})`; c.fillRect(sw * (1 + k1), 0, sw * k2, MH); }
      c.fillStyle = 'rgba(20,28,48,.07)'; c.fillRect(sw - 0.5, 0, 1, MH); if (k1 > 0.5) c.fillRect(sw * (1 + k1) - 0.5, 0, 1, MH);   // 접힌 자국
      const X = v => v * CW, Y = v => v * MH;
      // 도착 블록 물들이기 · 길 안내 점선 · 출발 점
      const kt = ease((A.t - 1.3) / 0.5);
      if (kt > 0) { rr(c, X(0.46) + u * 0.007, Y(0.18) + u * 0.007, X(0.24) - u * 0.014, Y(0.32) - u * 0.014, u * 0.005); c.fillStyle = rgba(P, 0.16 * kt); c.fill(); }
      const pts = [[0.2, 0.8], [0.46, 0.8], [0.46, 0.5], [0.58, 0.5], [0.58, 0.37]].map(q => [X(q[0]), Y(q[1])]);
      const kr = ease((A.t - 1.6) / 1.0);
      if (kr > 0) {
        const segs = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1])), tot = segs.reduce((a, b) => a + b, 0);
        let left = tot * kr;
        c.save(); c.strokeStyle = P; c.lineWidth = u * 0.0055; c.lineCap = 'round'; c.lineJoin = 'round'; c.setLineDash([u * 0.004, u * 0.011]);
        c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
        for (let i = 0; i < segs.length && left > 0; i++) { const k = Math.min(1, left / segs[i]); c.lineTo(lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)); left -= segs[i]; }
        c.stroke(); c.restore();
      }
      const ks = ease((A.t - 1.5) / 0.3);
      if (ks > 0) { dot(c, pts[0][0], pts[0][1], u * 0.011 * ks, '#ffffff'); c.beginPath(); c.arc(pts[0][0], pts[0][1], u * 0.0085 * ks, 0, Math.PI * 2); c.lineWidth = u * 0.004; c.strokeStyle = P; c.stroke(); }
      // 핀: 톡 떨어져 살짝 눌렸다 섬 · 땅에 퍼지는 고리(3초마다 은은하게)
      const tau = A.t - 1.0, pr = u * 0.022, tx = X(0.58), ty = Y(0.35);
      if (tau > 0) {
        const fall = 0.28, land = tau - fall, yo = tau < fall ? -u * 0.11 * (1 - Math.pow(tau / fall, 2)) : 0;
        const sq = land > 0 ? 1 - 0.2 * Math.exp(-land * 7) * Math.cos(land * 20) : 1;
        if (land > 0) {
          const rt = land % 3, ra = rt < 1.3 ? 1 - ease(rt / 1.3) : 0, rs = pr * (0.4 + 1.8 * ease(rt / 1.3));
          if (ra > 0.01) { c.save(); c.beginPath(); c.ellipse(tx, ty, rs, rs * 0.42, 0, 0, Math.PI * 2); c.lineWidth = u * 0.003; c.strokeStyle = rgba(P, 0.5 * ra); c.stroke(); c.restore(); }
        }
        const ksh = tau < fall ? Math.pow(tau / fall, 2) : 1;
        c.save(); c.beginPath(); c.ellipse(tx, ty, pr * 0.7 * ksh, pr * 0.26 * ksh, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(10,16,32,.22)'; c.fill(); c.restore();
        c.save(); c.globalAlpha *= ease(tau / 0.12);
        c.translate(tx, ty + yo); c.scale(1 / Math.sqrt(sq), sq); c.translate(-tx, -ty);
        c.shadowColor = 'rgba(10,16,32,.3)'; c.shadowBlur = u * 0.012; c.shadowOffsetY = u * 0.004;
        n2Pin(c, tx, ty, pr, P);
        c.restore();
      }
      c.restore();
      // 이름 칸
      if (kh > 0) {
        const row = (d, fn) => { const e = ease((A.t - d) / 0.4); if (e <= 0) return; c.save(); c.globalAlpha *= e; c.translate(0, (1 - e) * u * 0.012); fn(); c.restore(); };
        c.save(); rr(c, 0, 0, wv, ch, rad); c.clip();
        if (place) row(1.45, () => text(c, place, p, yP, { size: u * 0.036, weight: 800, color: n2INK, base: 'middle', max: CW - p * 2 }));
        if (addr) row(1.55, () => text(c, addr, p, yA, { size: u * 0.026, weight: 500, color: '#6e6e73', base: 'middle', max: CW - p * 2 }));
        if (note) row(1.65, () => {
          const r = u * 0.012, cx = p + r, col = mix(P, n2INK, 0.2);
          c.save(); c.strokeStyle = col; c.lineWidth = Math.max(1.2, u * 0.0028); c.lineCap = 'round';
          c.beginPath(); c.arc(cx, yN, r, 0, Math.PI * 2); c.stroke();
          c.beginPath(); c.moveTo(cx, yN - r * 0.55); c.lineTo(cx, yN); c.lineTo(cx + r * 0.45, yN + r * 0.3); c.stroke();
          c.restore();
          text(c, note, cx + r + u * 0.014, yN + u * 0.001, { size: u * 0.027, weight: 700, color: col, base: 'middle', max: CW - p * 2 - r * 2 - u * 0.014 });
        });
        c.restore();
      }
    }
    c.restore();
  }
});
}

/* ==== fx_room.js ==== */
/* 배경 바꾸기 1: 장면 배경 · 모눈 방 · 단색 방 · 토끼굴 · 슬로 푸시 · 무드 컬러 (사람은 그대로 두고 뒤 공간을 바꿔요) */
{
/* ---------- 묶음 전용 도구 (rm…) ---------- */
// 같은 키로 다시 쓰는 캔버스 (크기가 바뀌면 새로)
const rmCv = (key, w, h) => {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  let c = CACHE.get(key);
  if (!c || c.width !== w || c.height !== h) { if (!c && CACHE.size > 48) CACHE.clear(); c = mk(w, h); CACHE.set(key, c); }
  return c;
};
const rmLum = h => { const a = hex(h); return (0.299 * a[0] + 0.587 * a[1] + 0.114 * a[2]) / 255; };
// 작은 판 가장자리를 지움 (화면 끝에 닿은 사람 둘레에 빛 줄이 생기지 않게)
function rmEdgeOut(x, w, h, d) {
  x.globalCompositeOperation = 'destination-out';
  const side = (x0, y0, x1, y1, rx, ry, rw, rh) => { const g = x.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(rx, ry, rw, rh); };
  side(0, h, 0, h - d, 0, h - d, w, d); side(0, 0, d, 0, 0, 0, d, h); side(w, 0, w - d, 0, w - d, 0, d, h);
  x.globalCompositeOperation = 'source-over';
}
// 사람 모양을 한 색으로 채운 작은 판 (div: 더 줄이기 · soft: 살짝 흐림)
function rmSilS(A, key, col, div = 1, soft = 0) {
  const m = A.mask, c = rmCv('rmSil|' + key, m.width / div, m.height / div), x = c.getContext('2d');
  x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, c.width, c.height);
  if (soft) x.filter = `blur(${soft}px)`;
  x.drawImage(m, 0, 0, c.width, c.height); x.filter = 'none';
  x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = 'source-over';
  return c;
}
// 사람 둘레 부드러운 그림자 (사람보다 먼저 그림). 아래 가운데를 기준으로 살짝 키우고 밀어 둠
function rmShadow(A, a, dx, dy, grow = 1.03) {
  if (!A.hasMask || a <= 0) return;
  const { ctx: c, W, H, f } = A, s = rmSilS(A, 'sh', '#0a0f1c', 3, 1);
  c.save(); c.globalAlpha *= a; c.imageSmoothingQuality = 'high';
  c.translate(f.x + dx, H + dy); c.scale(grow, grow); c.translate(-f.x, -H);
  c.drawImage(s, 0, 0, W, H); c.restore();
}
// 사람 안쪽 가장자리에만 색이 도는 작은 판 (테두리 빛)
function rmWrap(A, col) {
  const m = A.mask, w = m.width, h = m.height, c = rmCv('rmWrap', w, h), x = c.getContext('2d'), b = Math.max(1, w * 0.016);
  x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); x.fillStyle = col; x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = 'destination-out'; x.filter = `blur(${b.toFixed(1)}px)`; x.drawImage(m, 0, 0); x.filter = 'none';
  x.globalCompositeOperation = 'destination-in'; x.drawImage(m, 0, 0);
  rmEdgeOut(x, w, h, b * 4);
  return c;
}
// 사람을 지운 배경 (반 크기): 사람 자리는 둘레 색으로 메움. 토끼굴·슬로 푸시가 씀
function rmPlate(A) {
  const { W, H } = A, pw = W / 2, ph = H / 2, k = 44 / Math.max(W, H), tw = Math.max(4, Math.round(W * k)), th = Math.max(4, Math.round(H * k));
  const p = rmCv('rmPlate', pw, ph), t = rmCv('rmPlT', tw, th), t2 = rmCv('rmPlT2', tw, th), x = t.getContext('2d'), x2 = t2.getContext('2d');
  x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, tw, th); x.drawImage(A.frame, 0, 0, tw, th);
  x.globalCompositeOperation = 'destination-out'; x.filter = 'blur(1.6px)'; x.drawImage(A.mask, 0, 0, tw, th); x.drawImage(A.mask, 0, 0, tw, th); x.drawImage(A.mask, 0, 0, tw, th); x.filter = 'none';
  for (const r of [1, 2, 4, 7]) {
    x2.clearRect(0, 0, tw, th); x2.filter = `blur(${r}px)`; x2.drawImage(t, 0, 0); x2.filter = 'none';
    x.globalCompositeOperation = 'destination-over'; x.drawImage(t2, 0, 0); x.drawImage(t2, 0, 0);
  }
  x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#4f5562'; x.fillRect(0, 0, tw, th);
  x.globalCompositeOperation = 'source-over';
  const y = p.getContext('2d'), pW = p.width, pH = p.height;
  y.globalCompositeOperation = 'source-over'; y.clearRect(0, 0, pW, pH); y.drawImage(A.frame, 0, 0, pW, pH);
  const mw = A.mask.width, mh = A.mask.height, dl = rmCv('rmPlD', mw, mh), dx = dl.getContext('2d');   // 사람 자리를 조금 넓힌 마스크 (작은 판에서 흐림)
  dx.clearRect(0, 0, mw, mh); dx.filter = `blur(${Math.max(0.8, mw / 110).toFixed(1)}px)`; dx.drawImage(A.mask, 0, 0); dx.filter = 'none';
  y.globalCompositeOperation = 'destination-out'; y.drawImage(dl, 0, 0, pW, pH); y.drawImage(dl, 0, 0, pW, pH); y.drawImage(dl, 0, 0, pW, pH);
  y.globalCompositeOperation = 'destination-over'; y.imageSmoothingQuality = 'high'; y.drawImage(t, 0, 0, pW, pH);
  y.globalCompositeOperation = 'source-over';
  return p;
}
// 체크 표시
function rmCheck(c, x, y, r, col, k, lw) {
  if (k <= 0) return;
  const L = r * 2.2; c.save(); c.setLineDash([L * clamp(k), L]);
  c.beginPath(); c.moveTo(x - r * 0.48, y + r * 0.02); c.lineTo(x - r * 0.12, y + r * 0.38); c.lineTo(x + r * 0.5, y - r * 0.34);
  c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = col; c.stroke(); c.restore();
}

/* ---------- 1. 장면 배경 ---------- */
// 장면 그림 평균 색 (그림마다 한 번만 잼)
function rmAvg(img) {
  const key = 'rmAvg|' + img.src;
  let v = CACHE.get(key);
  if (v) return v;
  v = '#9aa3b2';
  try {
    const c = mk(24, 24), x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data, s = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; }
    v = '#' + s.map(n => Math.round(n / (d.length / 4)).toString(16).padStart(2, '0')).join('');
  } catch (e) {}
  CACHE.set(key, v);
  return v;
}
function rmScene(A, img, blur) {
  const { W, H, u } = A, b = Math.round(blur * u / 720 * 10) / 10, key = ['rmScn', img.src, W, H, b].join('|');
  let c = CACHE.get(key);
  if (c) return c;
  if (CACHE.size > 48) CACHE.clear();
  c = mk(W, H); const x = c.getContext('2d'), p = b * 3;
  if (b > 0) x.filter = `blur(${b}px)`;
  cover(x, img, -p, -p, W + p * 2, H + p * 2); x.filter = 'none';
  CACHE.set(key, c);
  return c;
}
// 그림이 오기 전: 차분한 회색 스튜디오
function rmStudio(W, H, u) {
  const key = ['rmStu', W, H].join('|');
  let c = CACHE.get(key);
  if (c) return c;
  c = mk(W, H); const x = c.getContext('2d');
  let g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#eceef2'); g.addColorStop(0.7, '#d9dce3'); g.addColorStop(1, '#c5cad4');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  g = x.createRadialGradient(W / 2, H * 0.4, u * 0.05, W / 2, H * 0.4, Math.max(W, H) * 0.6); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  CACHE.set(key, c);
  return c;
}
add({
  id: 'scene', cat: 'room', ko: '장면 배경', desc: '뒤 배경이 모션랩 장면 그림으로 바뀌고, 사람 둘레 빛과 그림자를 장면에 맞춰요', depth: true, thumbT: 2.4,
  fields: [
    { k: 'SCENE', ko: '장면', v: 'library', opts: SCENES },
    { k: 'BLUR', ko: '배경 흐림', v: 3, num: [0, 8, 0.5] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0 || !A.hasMask) return;
    const img = A.img(F.SCENE || 'library'), e = easeIO(A.t / 1.1);
    const bg = img ? rmScene(A, img, clamp(+F.BLUR || 0, 0, 8)) : rmStudio(W, H, u);
    const avg = img ? rmAvg(img) : '#d6d9e0', L = rmLum(avg);
    // 배경: 살짝 크게 깔고 얼굴과 반대로 아주 조금 움직여 깊이감
    const s = 1.045 + 0.07 * (1 - e);
    const dx = clamp((W / 2 - f.x) * 0.035, -W * 0.016, W * 0.016) + Math.sin(A.T * 0.11) * W * 0.004;
    const dy = clamp((H * 0.42 - f.y) * 0.02, -H * 0.012, H * 0.012);
    c.save(); c.globalAlpha = e; c.translate(W / 2 + dx, H / 2 + dy); c.scale(s, s); c.translate(-W / 2, -H / 2); c.drawImage(bg, 0, 0); c.restore();
    // 아래쪽 어둠 + 사람 발밑(아래) 그림자
    c.save(); c.globalAlpha = e;
    const g = c.createLinearGradient(0, H * 0.62, 0, H); g.addColorStop(0, 'rgba(8,12,22,0)'); g.addColorStop(1, `rgba(8,12,22,${(0.14 + 0.14 * L).toFixed(3)})`);
    c.fillStyle = g; c.fillRect(0, H * 0.62, W, H * 0.38);
    const rg = c.createRadialGradient(f.x, H, f.r * 0.5, f.x, H, f.r * 3.4); rg.addColorStop(0, `rgba(8,12,22,${(0.16 + 0.16 * L).toFixed(3)})`); rg.addColorStop(1, 'rgba(8,12,22,0)');
    c.fillStyle = rg; c.fillRect(0, H - f.r * 3.4, W, f.r * 3.4);
    c.restore();
    rmShadow(A, e * (0.2 + 0.2 * L), u * 0.01, u * 0.006, 1.035);
    // 사람: 밝기를 장면에 살짝 맞추고, 장면 색을 옅게 덮고, 가장자리에 장면 빛
    const br = lerp(1, 0.9 + 0.17 * L, e);
    A.drawPerson({ filter: `brightness(${br.toFixed(3)})` });
    c.save(); c.globalAlpha = 0.22 * e; c.globalCompositeOperation = 'soft-light'; c.drawImage(rmSilS(A, 'tint', avg), 0, 0, W, H); c.restore();
    c.save(); c.globalAlpha = (0.3 + 0.35 * L) * e; c.globalCompositeOperation = 'screen'; c.imageSmoothingQuality = 'high'; c.drawImage(rmWrap(A, mix(avg, '#ffffff', 0.3)), 0, 0, W, H); c.restore();
  }
});

/* ---------- 2. 모눈 방 ---------- */
function rmGridRoom(W, H, u, P) {
  const key = ['rmGrid', W, H, P].join('|');
  let c = CACHE.get(key);
  if (c) return c;
  if (CACHE.size > 48) CACHE.clear();
  c = mk(W, H); const x = c.getContext('2d');
  const hy = H * (W > H ? 0.8 : 0.85), g = u * 0.036, lw = Math.max(1, u * 0.0012), cx = W / 2;
  // 벽: 흰 모눈종이
  x.fillStyle = '#f8f9fb'; x.fillRect(0, 0, W, hy);
  const n = Math.ceil(cx / g) + 1;
  for (let i = -n; i <= n; i++) { x.fillStyle = rgba(P, i % 5 ? 0.075 : 0.15); x.fillRect(cx + i * g - lw / 2, 0, lw, hy); }
  for (let j = 0; hy - j * g > -g; j++) { x.fillStyle = rgba(P, j % 5 ? 0.075 : 0.15); x.fillRect(0, hy - j * g - lw / 2, W, lw); }
  // 바닥: 원근 모눈 (눈높이 쪽으로 모임)
  x.fillStyle = '#eceef3'; x.fillRect(0, hy, W, H - hy);
  const vy = H * 0.42, D = hy - vy, kk = (D + (H - hy)) / D;
  x.strokeStyle = rgba(P, 0.09); x.lineWidth = lw;
  for (let i = -n; i <= n; i++) { x.beginPath(); x.moveTo(cx + i * g, hy); x.lineTo(cx + i * g * kk, H); x.stroke(); }
  for (let j = 1; j <= 6; j++) { const yy = hy + (H - hy) * Math.pow(j / 6, 1.8); x.fillStyle = rgba(P, 0.08); x.fillRect(0, yy, W, lw); }
  // 벽과 바닥이 만나는 그늘
  let gr = x.createLinearGradient(0, hy, 0, hy + u * 0.05); gr.addColorStop(0, 'rgba(20,28,52,.12)'); gr.addColorStop(1, 'rgba(20,28,52,0)');
  x.fillStyle = gr; x.fillRect(0, hy, W, u * 0.05);
  x.fillStyle = 'rgba(20,28,52,.16)'; x.fillRect(0, hy - lw / 2, W, lw);
  // 빛: 가운데 밝게, 구석 살짝 어둡게
  gr = x.createRadialGradient(cx, H * 0.36, u * 0.08, cx, H * 0.36, Math.max(W, H) * 0.78);
  gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(22,32,62,.1)');
  x.fillStyle = gr; x.fillRect(0, 0, W, H);
  CACHE.set(key, c);
  return c;
}
// 벽 사진 자리: 얼굴 둘레 빈 벽에 (겹치면 뺌)
function rmSlots(W, H, u, f, pw, ph, top) {
  const wide = W > H * 1.1, r = f.r, m = u * 0.05, out = [];
  const rel = wide ? [[-2.3, -0.95], [2.35, -1.0], [-2.5, 0.85], [2.55, 0.8], [-3.9, -0.1], [3.95, -0.15]]
                   : [[-1.75, -2.75], [1.8, -2.55], [0.05, -3.6], [-2.25, -0.3], [2.3, -0.05]];
  rel.forEach(([dx, dy]) => {
    const s = { x: clamp(f.x + dx * r, m + pw / 2, W - m - pw / 2), y: clamp(f.y + dy * r, top + ph / 2, H * 0.8 - ph / 2) };
    if (out.every(o => Math.abs(o.x - s.x) > pw * 0.95 || Math.abs(o.y - s.y) > ph * 0.95)) out.push(s);
  });
  return out;
}
add({
  id: 'grid', cat: 'room', ko: '모눈 방', desc: '뒤가 흰 모눈종이 방이 되고 벽에 장면 사진이 붙어요. 앞쪽 알약이 하나씩 눌려요', depth: true, cue: true, thumbT: 3,
  fields: [
    { k: 'LABEL', ko: '벽 이름표', v: '우리 반 수업 장면' },
    { k: 'PILLS', ko: '알약 (2~3개)', v: ['자료 모으기', '함께 고르기', '수업에 쓰기'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A, m = u * 0.05;
    A.drawFrame();
    if (A.t <= 0) return;
    if (A.hasMask) {
      const e = easeIO(A.t / 1.0), R = e * Math.hypot(Math.max(f.x, W - f.x), Math.max(f.y, H - f.y)) * 1.04;
      c.save(); c.beginPath(); c.arc(f.x, f.y, Math.max(0.5, R), 0, Math.PI * 2); c.clip();
      c.drawImage(rmGridRoom(W, H, u, P), 0, 0);
      // 벽 이름표
      const lb = String(F.LABEL || '').trim(), le = ease((A.t - 0.5) / 0.6);
      if (lb && le > 0) {
        c.save(); c.globalAlpha *= le;
        c.fillStyle = P; c.fillRect(m, m * 1.1, u * 0.032 * le, Math.max(2, u * 0.004));
        text(c, lb, m, m * 1.1 + u * 0.042, { size: u * 0.024, weight: 700, color: '#1d1d1f', max: W * 0.6 });
        c.restore();
      }
      // 테이프로 붙인 사진
      const pw = Math.min(u * 0.25, f.r * 1.5), ph = pw * 1.22, sl = rmSlots(W, H, u, f, pw, ph, m * 1.1 + u * 0.075), th = A.thumbs;
      sl.forEach((s, i) => {
        const x = A.t - 0.45 - i * 0.13;
        if (x <= 0) return;
        const k = clamp(spring(x * 1.15), 0, 1.1), al = ease(x / 0.25), sc = 1.1 - 0.1 * k, rot = (A.rnd(i + 3) - 0.5) * 0.13, lift = 1 - clamp(k);
        c.save(); c.globalAlpha *= al; c.translate(s.x, s.y); c.rotate(rot); c.scale(sc, sc);
        const b = Math.max(2, u * 0.007);
        c.save();
        c.shadowColor = 'rgba(20,30,60,.24)'; c.shadowBlur = u * (0.012 + 0.03 * lift); c.shadowOffsetY = u * (0.004 + 0.02 * lift);
        c.fillStyle = '#ffffff'; c.fillRect(-pw / 2 - b, -ph / 2 - b, pw + b * 2, ph + b * 2);
        c.restore();
        if (th.length) { c.save(); c.beginPath(); c.rect(-pw / 2, -ph / 2, pw, ph); c.clip(); cover(c, th[(i * 5 + 2) % th.length], -pw / 2, -ph / 2, pw, ph); c.restore(); }
        else { c.fillStyle = '#e4e4e9'; c.fillRect(-pw / 2, -ph / 2, pw, ph); }
        // 흰 테이프 (사진이 붙은 뒤)
        const te = ease((x - 0.28) / 0.25);
        if (te > 0) {
          c.save(); c.globalAlpha *= te; c.translate(0, -ph / 2 - b * 0.4); c.rotate((A.rnd(i + 11) - 0.5) * 0.3);
          const tw = pw * 0.42, tH = u * 0.026;
          c.shadowColor = 'rgba(20,30,60,.12)'; c.shadowBlur = u * 0.006; c.shadowOffsetY = u * 0.002;
          c.fillStyle = 'rgba(255,255,255,.82)'; c.fillRect(-tw / 2, -tH / 2, tw, tH);
          c.shadowColor = 'transparent'; c.strokeStyle = 'rgba(20,30,60,.08)'; c.lineWidth = Math.max(1, u * 0.001); c.strokeRect(-tw / 2, -tH / 2, tw, tH);
          c.restore();
        }
        c.restore();
      });
      c.restore();
      if (e < 1) { c.save(); c.beginPath(); c.arc(f.x, f.y, Math.max(0.5, R), 0, Math.PI * 2); c.lineWidth = u * 0.004; c.strokeStyle = rgba(P, 0.35 * (1 - e)); c.stroke(); c.restore(); }
      rmShadow(A, 0.16 * e, u * 0.014, u * 0.004, 1.025);
      A.drawPerson();
    }
    // 앞쪽 알약: 하나씩 눌림
    const items = A.list(F.PILLS).slice(0, 3), n = items.length;
    if (!n) return;
    const ph = u * 0.078, fs = u * 0.03, gap = u * 0.02, rg = u * 0.0145, pad = u * 0.031;
    font(c, fs, 600);
    const ws = items.map(s => c.measureText(s).width + pad * 2 + rg * 2 + u * 0.016), tot = ws.reduce((a, b) => a + b, 0) + gap * (n - 1);
    const sc = Math.min(1, (W - m * 2) / tot), cy = clamp(f.y + f.r * 2.25, f.y + f.r * 1.35 + ph * 0.6, H - m - ph / 2), cx0 = clamp(f.x, m + tot * sc / 2, W - m - tot * sc / 2);
    const ck = A.checks(n).map((v, i) => Math.max(v, 1.6 + i * 0.95));
    c.save(); c.translate(cx0, cy); c.scale(sc, sc);
    let px = -tot / 2;
    items.forEach((s, i) => {
      const w = ws[i], pcx = px + w / 2; px += w + gap;
      c.save();
      if (!enter(c, A, 0.6 + i * 0.1, pcx, 0)) { c.restore(); return; }
      const x = A.t - ck[i], on = ease(x / 0.18);
      const ps = x < 0 ? 1 : x < 0.1 ? 1 - 0.07 * ease(x / 0.1) : 0.93 + 0.07 * clamp(spring((x - 0.1) * 1.3), 0, 1.15);
      c.translate(pcx, 0); c.scale(ps, ps);
      if (x > 0 && x < 0.7) { const rk = ease(x / 0.7); rr(c, -w / 2 - u * 0.02 * rk, -ph / 2 - u * 0.02 * rk, w + u * 0.04 * rk, ph + u * 0.04 * rk, ph / 2 + u * 0.02 * rk); c.lineWidth = u * 0.003; c.strokeStyle = rgba(P, 0.4 * (1 - rk)); c.stroke(); }
      c.save();
      c.shadowColor = 'rgba(16,24,48,.2)'; c.shadowBlur = u * lerp(0.026, 0.008, on); c.shadowOffsetY = u * lerp(0.01, 0.002, on);
      rr(c, -w / 2, -ph / 2, w, ph, ph / 2); c.fillStyle = mix('#ffffff', P, on); c.fill();
      c.restore();
      if (on < 1) { rr(c, -w / 2 + 0.5, -ph / 2 + 0.5, w - 1, ph - 1, ph / 2); c.lineWidth = Math.max(1, u * 0.0016); c.strokeStyle = rgba(P, 0.22 * (1 - on)); c.stroke(); }
      const ix = -w / 2 + pad + rg;
      c.beginPath(); c.arc(ix, 0, rg, 0, Math.PI * 2);
      if (on > 0) { c.fillStyle = rgba('#ffffff', on); c.fill(); }
      c.lineWidth = u * 0.0026; c.strokeStyle = on > 0.5 ? '#ffffff' : rgba(P, 0.5); c.stroke();
      rmCheck(c, ix, 0, rg, P, (x - 0.05) / 0.3, u * 0.0034);
      text(c, s, ix + rg + u * 0.016, u * 0.0005, { size: fs, weight: 600, color: mix(P, '#ffffff', on), base: 'middle' });
      c.restore();
    });
    c.restore();
  }
});

/* ---------- 3. 단색 방 ---------- */
const RM_TONES = {
  sage: { wall: '#b2c0af', lite: '#c8d3c5', floor: '#9cab99', word: '#ffffff', wa: 0.95, sh: 0.2 },
  gray: { wall: '#dcdee4', lite: '#eef0f3', floor: '#c6c9d1', word: '#1f3460', wa: 1, sh: 0.15 },
  navy: { wall: '#1f3460', lite: '#2d4880', floor: '#152541', word: '#ffffff', wa: 0.94, sh: 0.32 }
};
function rmToneRoom(W, H, u, tk) {
  const T = RM_TONES[tk] || RM_TONES.sage, key = ['rmTone', tk, W, H].join('|');
  let c = CACHE.get(key);
  if (c) return c;
  if (CACHE.size > 48) CACHE.clear();
  c = mk(W, H); const x = c.getContext('2d'), hy = H * (W > H ? 0.8 : 0.85);
  x.fillStyle = T.wall; x.fillRect(0, 0, W, hy);
  let g = x.createRadialGradient(W / 2, H * 0.38, u * 0.05, W / 2, H * 0.38, Math.max(W, H) * 0.62);
  g.addColorStop(0, rgba(T.lite, 1)); g.addColorStop(1, rgba(T.lite, 0));
  x.fillStyle = g; x.fillRect(0, 0, W, hy);
  g = x.createLinearGradient(0, hy, 0, H); g.addColorStop(0, T.floor); g.addColorStop(1, mix(T.floor, '#000000', 0.12));
  x.fillStyle = g; x.fillRect(0, hy, W, H - hy);
  g = x.createLinearGradient(0, hy, 0, hy + u * 0.06); g.addColorStop(0, 'rgba(0,0,0,.14)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, hy, W, u * 0.06);
  CACHE.set(key, c);
  return c;
}
add({
  id: 'tone', cat: 'room', ko: '단색 방', desc: '뒤가 단색 방이 되고 큰 낱말이 깔려요. 어깨 옆 카드의 단추가 "함께하는 중"으로 바뀌어요', depth: true, cue: true, thumbT: 3.4,
  fields: [
    { k: 'TONE', ko: '방 색', v: 'sage', opts: [['sage', '세이지'], ['gray', '쿨그레이'], ['navy', '남색']] },
    { k: 'WORD', ko: '큰 낱말', v: '함께' },
    { k: 'NAME', ko: '카드 이름', v: '쿼카쌤' },
    { k: 'ROLE', ko: '카드 작은 글', v: 'AI 수업 나눔 · 6학년' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A, m = u * 0.05, T = RM_TONES[F.TONE] || RM_TONES.sage, wide = W > H * 1.1;
    A.drawFrame();
    if (A.t <= 0) return;
    let side = 1;   // 넓은 화면: 낱말과 카드가 어느 쪽에
    if (wide) side = (f.x - f.r * 1.2) >= (W - f.x - f.r * 1.2) ? -1 : 1;
    if (A.hasMask) {
      // 방: 위에서 아래로 내려오며 덮음
      const e = easeIO(A.t / 1.0), yb = e * H * 1.04;
      c.save(); c.beginPath(); c.rect(0, 0, W, yb); c.clip();
      c.drawImage(rmToneRoom(W, H, u, F.TONE), 0, 0);
      // 큰 낱말 (사람 뒤)
      const word = String(F.WORD || '').trim();
      if (word) {
        let size, bx;
        if (!wide) {
          const headTop = f.y - f.r * 1.45;
          size = fitSize(c, word, W * 0.88, u * 0.44, 800);
          size = Math.max(u * 0.12, Math.min(size, (headTop - m) / 0.74));
          bx = W / 2;
        } else {
          const x0 = side < 0 ? m * 1.4 : f.x + f.r * 0.85, x1 = side < 0 ? f.x - f.r * 0.85 : W - m * 1.4;
          size = fitSize(c, word, x1 - x0, H * 0.42, 800); bx = (x0 + x1) / 2;
        }
        const by = wide ? clamp(f.y + size * 0.32, size * 0.84 + m, H - m * 1.6) : Math.max(m + size * 0.82, f.y - f.r * 1.45 + size * 0.1);
        font(c, size, 800);
        const ch = Array.from(word), tr = -size * 0.035, cw = ch.map(s => c.measureText(s).width), tot = cw.reduce((a, b) => a + b, 0) + tr * (ch.length - 1);
        c.save(); c.beginPath(); c.rect(0, by - size * 0.98, W, size * 1.12); c.clip();
        c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = rgba(T.word, T.wa);
        let x = bx - tot / 2;
        ch.forEach((s, i) => { const k = ease((A.t - 0.45 - i * 0.08) / 0.85); if (k > 0) c.fillText(s, x, by + (1 - k) * size * 1.02); x += cw[i] + tr; });
        c.restore();
      }
      c.restore();
      rmShadow(A, T.sh * e, u * 0.022 * (wide ? -side : 1), u * 0.006, 1.03);
      A.drawPerson();
    }
    // 어깨 옆 프로필 카드
    const ch = u * 0.13, pad = ch * 0.2, d = ch * 0.6, fsN = u * 0.033, fsR = u * 0.021, fsB = u * 0.023;
    font(c, fsB, 700);
    const b0 = c.measureText('함께하기').width + u * 0.05, b1 = c.measureText('함께하는 중').width + u * 0.05 + u * 0.026, bh = ch * 0.46;
    font(c, fsN, 700); const nw = c.measureText(F.NAME || '').width; font(c, fsR, 500); const rw = c.measureText(F.ROLE || '').width;
    const cw = Math.min(W - m * 2, Math.max(u * 0.5, pad * 3 + d + Math.max(nw, rw) + u * 0.03 + b1));
    let x, y;
    if (wide) { x = side < 0 ? f.x + f.r * 1.45 : f.x - f.r * 1.45 - cw; y = f.y + f.r * 0.95; }
    else { x = f.x + f.r * 0.55 - cw / 2; y = f.y + f.r * 1.55; }
    x = clamp(x, m, W - m - cw); y = clamp(y, m, H - m - ch);
    for (let i = 0; i < 60 && y < H - m - ch && Math.hypot(clamp(f.x, x, x + cw) - f.x, clamp(f.y, y, y + ch) - f.y) < f.r * 1.32; i++) y += u * 0.01;
    const tc = Math.max(1.9, A.checks(1)[0] + 0.5), on = ease((A.t - tc) / 0.3);
    c.save();
    if (enter(c, A, 0.85, x + cw / 2, y + ch / 2)) {
      c.save(); c.shadowColor = 'rgba(16,24,48,.2)'; c.shadowBlur = u * 0.04; c.shadowOffsetY = u * 0.012;
      rr(c, x, y, cw, ch, u * 0.03); c.fillStyle = '#ffffff'; c.fill(); c.restore();
      // 얼굴 사진 (시작 때 모습)
      const ax = x + pad + d / 2, ay = y + ch / 2, sn = A.snap('rmToneAv', 0.05);
      c.save(); c.beginPath(); c.arc(ax, ay, d / 2, 0, Math.PI * 2); c.fillStyle = mix(P, '#ffffff', 0.8); c.fill(); c.clip();
      if (sn) { const R = sn.face.r * 1.3; c.drawImage(sn.frame, sn.face.x - R, sn.face.y - R * 0.95, R * 2, R * 2, ax - d / 2, ay - d / 2, d, d); }
      c.restore();
      c.beginPath(); c.arc(ax, ay, d / 2, 0, Math.PI * 2); c.lineWidth = Math.max(1, u * 0.002); c.strokeStyle = 'rgba(0,0,0,.08)'; c.stroke();
      // 단추
      const bw = lerp(b0, b1, on), bx = x + cw - pad - bw, by = ay - bh / 2;
      const pr = A.t > tc - 0.08 && A.t < tc + 0.12 ? 0.95 : 1;
      c.save(); c.translate(bx + bw / 2, ay); c.scale(pr, pr); c.translate(-(bx + bw / 2), -ay);
      rr(c, bx, by, bw, bh, bh / 2); c.fillStyle = mix(P, '#ececf0', on); c.fill();
      c.save(); rr(c, bx, by, bw, bh, bh / 2); c.clip();
      if (on < 1) { c.save(); c.globalAlpha *= 1 - on; text(c, '함께하기', bx + bw / 2, ay + u * 0.0005, { size: fsB, weight: 700, color: '#ffffff', align: 'center', base: 'middle' }); c.restore(); }
      if (on > 0) {
        c.save(); c.globalAlpha *= on;
        const ckx = bx + u * 0.034;
        rmCheck(c, ckx, ay, u * 0.011, P, (A.t - tc - 0.1) / 0.35, u * 0.003);
        text(c, '함께하는 중', ckx + u * 0.019, ay + u * 0.0005, { size: fsB, weight: 700, color: '#1d1d1f', base: 'middle' });
        c.restore();
      }
      c.restore(); c.restore();
      // 이름 · 작은 글
      const tx = ax + d / 2 + pad * 0.85, tmax = Math.max(u * 0.05, bx - tx - u * 0.015);
      text(c, F.NAME, tx, ay - u * 0.005, { size: fsN, weight: 700, color: '#1d1d1f', max: tmax });
      text(c, F.ROLE, tx, ay + u * 0.029, { size: fsR, weight: 500, color: '#8e8e93', max: tmax });
      // 커서가 와서 누르고 물러남
      const k1 = easeIO((A.t - (tc - 0.85)) / 0.77), fade = ease((A.t - (tc - 0.85)) / 0.3) * (1 - ease((A.t - tc - 0.55) / 0.5));
      if (fade > 0) {
        const tx0 = bx + bw * 0.55, ty0 = ay + bh * 0.1, away = ease((A.t - tc - 0.3) / 0.8);
        const cxp = lerp(tx0 + u * 0.15, tx0, k1) + away * u * 0.05, cyp = lerp(ty0 + u * 0.12, ty0, k1) + away * u * 0.06;
        c.save(); c.globalAlpha *= fade; cursor(c, cxp, cyp, u * 0.036, A.t > tc - 0.08 && A.t < tc + 0.12); c.restore();
      }
    }
    c.restore();
  }
});

/* ---------- 4. 토끼굴 ---------- */
add({
  id: 'tunnel', cat: 'room', ko: '토끼굴', desc: '사람 뒤 배경이 액자 속 액자처럼 겹겹이 작아지고, 천천히 그 안으로 빨려 들어가요', depth: true, thumbT: 4,
  fields: [
    { k: 'N', ko: '겹 수', v: 7, num: [5, 9, 1] },
    { k: 'SPEED', ko: '빨려 드는 빠르기', v: 1, num: [0.3, 2.5, 0.1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0 || !A.hasMask) return;
    const N = Math.round(clamp(+F.N || 7, 4, 10)), sp = clamp(+F.SPEED || 1, 0.2, 3), e = easeIO(A.t / 1.8);
    const ph = (Math.max(0, A.t - 0.4) * 0.085 * sp) % 1;   // 한 겹 들어가는 데 약 12초
    let vx, vy;   // 굴 안쪽 끝(소실점): 세로 화면은 머리 위, 넓은 화면은 빈 쪽
    if (W > H * 1.1) { const right = f.x <= W / 2; vx = right ? lerp(f.x + f.r * 1.4, W, 0.42) : lerp(0, f.x - f.r * 1.4, 0.58); vy = clamp(f.y - f.r * 0.4, H * 0.3, H * 0.5); }
    else { vx = lerp(W / 2, f.x, 0.5); vy = clamp(f.y - f.r * 2.6, H * 0.13, H * 0.4); }
    const plate = rmPlate(A);
    c.save(); c.fillStyle = `rgba(9,13,26,${(0.2 * e).toFixed(3)})`; c.fillRect(0, 0, W, H); c.restore();
    for (let i = 1; i <= N; i++) {
      const s = lerp(1, Math.pow(0.8, i - ph), e);
      let al = clamp((1 - s) / 0.16);
      if (i === N) al *= ph;
      if (al <= 0.004) continue;
      const w = W * s, h = H * s, x = vx * (1 - s), y = vy * (1 - s), dep = Math.log(1 / s) / Math.log(1.25);
      c.save(); c.globalAlpha = al;
      for (let k = 3; k >= 1; k--) { c.strokeStyle = `rgba(0,0,0,${0.07})`; c.lineWidth = u * 0.01 * k * Math.sqrt(s); c.strokeRect(x, y + u * 0.004 * s, w, h); }
      c.drawImage(plate, x, y, w, h);
      c.fillStyle = `rgba(9,13,26,${(0.78 * (1 - Math.pow(0.8, dep))).toFixed(3)})`; c.fillRect(x, y, w, h);
      c.strokeStyle = `rgba(255,255,255,${(0.9 * (0.45 + 0.55 * Math.pow(0.8, dep))).toFixed(3)})`; c.lineWidth = Math.max(1, u * 0.0042 * Math.sqrt(s)); c.strokeRect(x, y, w, h);
      c.restore();
    }
    rmShadow(A, 0.32 * e, 0, u * 0.008, 1.03);
    A.drawPerson();
  }
});

/* ---------- 5. 슬로 푸시 ---------- */
add({
  id: 'push', cat: 'room', ko: '슬로 푸시', desc: '화면이 아주 천천히 얼굴 쪽으로 다가가고 배경만 점점 흐려져요. 위아래 얇은 시네마 띠', depth: true, thumbT: 6.5,
  fields: [
    { k: 'ZOOM', ko: '다가가는 정도', v: 1.14, num: [1.04, 1.3, 0.01] },
    { k: 'SEC', ko: '다가가는 시간(초)', v: 7, num: [4, 20, 0.5] },
    { k: 'CAPTION', ko: '아래 띠 글', v: '오늘 꼭 기억할 한 가지' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const Z = clamp(+F.ZOOM || 1.14, 1, 1.4), D = clamp(+F.SEC || 7, 2, 30);
    const p = A.t >= D ? 1 : (1 - Math.cos(Math.PI * A.t / D)) / 2, s = 1 + (Z - 1) * p;
    c.save(); c.translate(f.x, f.y); c.scale(s, s); c.translate(-f.x, -f.y);
    A.drawFrame();
    if (A.hasMask) {
      const b = clamp(A.t / (D * 0.85)), pl = rmPlate(A);
      const q = rmCv('rmPushQ', W / 5, H / 5), qx = q.getContext('2d');
      qx.clearRect(0, 0, q.width, q.height); qx.filter = `blur(${Math.max(0.6, q.width / 260).toFixed(2)}px)`; qx.drawImage(pl, 0, 0, q.width, q.height); qx.filter = 'none';
      const z = rmCv('rmPushZ', W / 14, H / 14), zx = z.getContext('2d');
      zx.clearRect(0, 0, z.width, z.height); zx.filter = 'blur(1px)'; zx.drawImage(q, 0, 0, z.width, z.height); zx.filter = 'none';
      c.imageSmoothingQuality = 'high';
      c.globalAlpha = clamp(b * 1.7); c.drawImage(q, 0, 0, W, H);
      if (b > 0.5) { c.globalAlpha = (b - 0.5) / 0.5 * 0.75; c.drawImage(z, 0, 0, W, H); }
      c.globalAlpha = 1;
      A.drawPerson();
    }
    c.restore();
    // 시네마 띠
    const bh = u * 0.058 * easeIO(A.t / 1.4);
    c.fillStyle = '#060709'; c.fillRect(0, 0, W, bh); c.fillRect(0, H - bh, W, bh);
    const cap = String(F.CAPTION || '').trim(), ce = ease((A.t - 1.6) / 0.9);
    if (cap && ce > 0) {
      c.save(); c.globalAlpha = ce * 0.82;
      if ('letterSpacing' in c) c.letterSpacing = (u * 0.004).toFixed(1) + 'px';
      text(c, cap, W / 2, H - bh / 2 + u * 0.0005, { size: u * 0.021, weight: 500, color: '#ffffff', align: 'center', base: 'middle', max: W * 0.8 });
      c.restore();
    }
  }
});

/* ---------- 6. 무드 컬러 ---------- */
const RM_LOOKS = {
  night: { bg: 'saturate(.35) brightness(.78) contrast(1.06)', tint: '#1f3460', ta: 0.42, tm: 'color', me: 'saturate(1.04) sepia(.1) brightness(1.03)', vig: [6, 10, 24], va: 0.62, gr: 0.075 },
  noir: { bg: 'grayscale(1) contrast(1.16) brightness(.8)', tint: null, me: 'grayscale(.8) sepia(.14) contrast(1.08) brightness(1.06)', vig: [0, 0, 0], va: 0.68, gr: 0.11 },
  warm: { bg: 'saturate(.8) sepia(.1) brightness(1.04) contrast(.94)', tint: '#6e1a2f', ta: 0.12, tm: 'soft-light', me: 'saturate(1.06) sepia(.08) brightness(1.04)', vig: [40, 20, 28], va: 0.3, gr: 0.06, sun: 0.22 }
};
function rmGrain() {
  let g = CACHE.get('rmGrain');
  if (g) return g;
  const S = 180; g = mk(S, S); const x = g.getContext('2d'), im = x.createImageData(S, S), d = im.data;
  for (let i = 0; i < S * S; i++) { const v = 128 + ((rnd(i * 0.731 + 0.5) + rnd(i * 1.618 + 7.3)) - 1) * 110, j = i * 4; d[j] = d[j + 1] = d[j + 2] = v; d[j + 3] = 255; }
  x.putImageData(im, 0, 0);
  CACHE.set('rmGrain', g);
  return g;
}
add({
  id: 'moody', cat: 'room', ko: '무드 컬러', desc: '배경은 채도를 낮춰 영화처럼 물들이고 가장자리를 어둡게, 사람은 제 색을 살려요', depth: true, thumbT: 2.5,
  fields: [
    { k: 'LOOK', ko: '분위기', v: 'night', opts: [['night', '차가운 밤'], ['noir', '흑백 영화'], ['warm', '따뜻한 오후']] },
    { k: 'AMOUNT', ko: '세기', v: 1, num: [0.3, 1, 0.05] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const L = RM_LOOKS[F.LOOK] || RM_LOOKS.night, k = ease(A.t / 1.3) * clamp(+F.AMOUNT || 1, 0, 1);
    // 배경 색 바꾸기
    c.save(); c.globalAlpha = k; A.drawFrame({ filter: L.bg });
    if (L.tint) { c.globalCompositeOperation = L.tm; c.globalAlpha = k * L.ta; c.fillStyle = L.tint; c.fillRect(0, 0, W, H); }
    if (L.sun) {   // 오후 햇살: 위 한쪽에서 들어오는 흰 빛
      const sx = f.x < W / 2 ? W * 0.95 : W * 0.05, sg = c.createRadialGradient(sx, 0, u * 0.05, sx, 0, Math.max(W, H) * 0.85);
      sg.addColorStop(0, `rgba(255,255,255,${L.sun})`); sg.addColorStop(1, 'rgba(255,255,255,0)');
      c.globalCompositeOperation = 'screen'; c.globalAlpha = k; c.fillStyle = sg; c.fillRect(0, 0, W, H);
    }
    c.restore();
    // 가장자리 어둡게 (사람 뒤)
    const vx = f.x, vy = f.y + f.r * 0.5, R = Math.hypot(Math.max(vx, W - vx), Math.max(vy, H - vy)), vc = L.vig.join(',');
    const vg = c.createRadialGradient(vx, vy, u * 0.3, vx, vy, R);
    vg.addColorStop(0, `rgba(${vc},0)`); vg.addColorStop(0.55, `rgba(${vc},${(L.va * 0.3).toFixed(3)})`); vg.addColorStop(1, `rgba(${vc},${L.va})`);
    c.save(); c.globalAlpha = k; c.fillStyle = vg; c.fillRect(0, 0, W, H); c.restore();
    // 사람: 제 색을 살짝 따뜻하게
    if (A.hasMask) A.drawPerson({ filter: L.me, alpha: k });
    // 아주 옅은 필름 그레인 (같은 무늬를 천천히 옮김)
    const gs = Math.max(0.6, u / 720), pat = c.createPattern(rmGrain(), 'repeat');
    if (pat) {
      if (pat.setTransform) pat.setTransform(new DOMMatrix([gs, 0, 0, gs, (A.T * 7) % 180 * gs, (A.T * 4.3) % 180 * gs]));
      c.save(); c.globalCompositeOperation = 'overlay'; c.globalAlpha = L.gr * k; c.fillStyle = pat; c.fillRect(0, 0, W, H); c.restore();
    }
    c.save(); c.globalAlpha = k * 0.35; c.fillStyle = vg; c.fillRect(0, 0, W, H); c.restore();
  }
});
}

/* ==== fx_room2.js ==== */
/* 배경 바꾸기 2: 컬러 팝 · 점으로 짓기 · 망점 배경 · 청사진 · 보케 빛 (배경의 질감을 바꾸고 사람은 제 모습 그대로) */
{
// 원본 크기 빈 판 (판 크기·이름마다 CACHE에 하나만 만들어 계속 씀)
const rm2Pad = (A, name) => {
  const k = `rm2:${name}:${A.W}x${A.H}`;
  let s = CACHE.get(k);
  if (!s) { s = mk(A.W, A.H); CACHE.set(k, s); }
  return s;
};
// 사람 분리 전 대비: 얼굴·몸 둘레를 부드럽게 둥근 창으로
const rm2Soft = (x, f, W, H, op) => {
  const cy = f.y + f.r * 0.9, g = x.createRadialGradient(f.x, cy, f.r * 1.35, f.x, cy, f.r * 3.2);
  g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalCompositeOperation = op; x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'source-over';
};
// 사람 분리 전: 바꾼 배경 위로 얼굴·몸 둘레만 원본이 비치게
const rm2Window = A => {
  const s = rm2Pad(A, 'win'), x = s.getContext('2d');
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, A.W, A.H); x.drawImage(A.frame, 0, 0);
  rm2Soft(x, A.f, A.W, A.H, 'destination-in');
  A.ctx.drawImage(s, 0, 0);
};
// 사람 그림자: 작은 마스크 판을 흐려 색을 입힌 뒤 한 번만 크게 (원본 크기 shadowBlur보다 훨씬 가벼움)
const rm2Drop = (A, col, a, dy) => {
  if (!A.hasMask || a <= 0) return;
  const m = A.mask, w = m.width, h = m.height, key = `rm2:drop:${w}x${h}`;
  let s = CACHE.get(key);
  if (!s) { s = mk(w, h); CACHE.set(key, s); }
  const x = s.getContext('2d');
  x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h);
  x.filter = `blur(${Math.max(0.8, A.u * 0.026 * w / A.W).toFixed(2)}px)`; x.drawImage(m, 0, 0); x.filter = 'none';
  x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over';
  const c = A.ctx; c.save(); c.globalAlpha *= a; c.drawImage(s, 0, A.u * dy, A.W, A.H); c.restore();
};
// 사람 둘레 테두리: 마스크(두 배 판)를 8방향으로 밀어 부풀린 뒤 색을 입혀 한 번만 크게. 사람을 그 위에 그리면 테두리만 남음
const rm2Rim = (A, col, e) => {
  if (!A.hasMask || e <= 0) return;
  const m = A.mask, w = m.width * 2, h = m.height * 2, key = `rm2:rim:${w}x${h}`;
  let s = CACHE.get(key);
  if (!s) { s = mk(w, h); CACHE.set(key, s); }
  const x = s.getContext('2d'), d = e * w / A.W;
  x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h);
  for (let i = 0; i < 8; i++) x.drawImage(m, Math.cos(i * Math.PI / 4) * d, Math.sin(i * Math.PI / 4) * d, w, h);
  x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over';
  A.ctx.drawImage(s, 0, 0, A.W, A.H);
};
// 원본이 dt초 넘게 바뀌었는지 (다른 판·되감기도 바뀐 것으로)
const rm2Stale = (o, A, dt) => o.own !== A.frame || A.T < o.T || A.T - o.T >= dt;
// 한글이 있으면 프리텐다드, 영문·숫자만이면 모노
const rm2Fam = s => (/[ᄀ-ᇿ㄰-㆏가-힯]/.test(String(s)) ? SANS : MONO);
const rm2Line = (c, x0, y0, x1, y1) => { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
const rm2Arrow = (c, x, y, ang, s) => {   // 끝이 (x, y), ang 쪽을 가리키는 가는 화살촉
  c.save(); c.translate(x, y); c.rotate(ang);
  c.beginPath(); c.moveTo(0, 0); c.lineTo(-s, -s * 0.28); c.lineTo(-s, s * 0.28); c.closePath(); c.fill();
  c.restore();
};

/* 1. 컬러 팝 */
add({
  id: 'colorpop', ko: '컬러 팝', cat: 'room', depth: true,
  desc: '흑백이 화면 가장자리부터 번져 들어오고, 사람만 제 색으로 또렷하게 남아요',
  thumbT: 3.2,
  fields: [
    { k: 'TONE', ko: '배경 색', v: 'gray', opts: [['gray', '흑백'], ['point', '포인트 색 옅게'], ['navy', '남색 옅게']] },
    { k: 'SPREAD', ko: '번지는 시간(초)', v: 1.4, num: [0.4, 3, 0.1] },
    { k: 'POP', ko: '사람 색 진하기', v: 1.15, num: [1, 1.5, 0.05] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const dur = clamp(+F.SPREAD || 1.4, 0.4, 3), k = easeIO(A.t / dur), GRAY = 'grayscale(1) contrast(1.08)';
    const tint = F.TONE === 'point' ? P : F.TONE === 'navy' ? '#1f3460' : '';
    const pk = ease((A.t - dur * 0.45) / (dur * 0.7)), pop = clamp(+F.POP || 1.15, 1, 1.5);
    const person = () => {
      rm2Drop(A, '#000000', 0.22 * pk, 0.012);
      A.drawPerson({ filter: `saturate(${(1 + (pop - 1) * pk).toFixed(3)})` });
    };
    if (k >= 1 && A.hasMask) {   // 다 번진 뒤: 판 없이 바로 (가벼움)
      A.drawFrame({ filter: GRAY });
      if (tint) { c.save(); c.globalCompositeOperation = 'color'; c.globalAlpha = 0.3; c.fillStyle = tint; c.fillRect(0, 0, W, H); c.restore(); }
      person();
      return;
    }
    A.drawFrame();
    const s = rm2Pad(A, 'pop'), x = s.getContext('2d');
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, W, H);
    x.filter = GRAY; x.drawImage(A.frame, 0, 0); x.filter = 'none';
    if (tint) { x.globalCompositeOperation = 'color'; x.globalAlpha = 0.3; x.fillStyle = tint; x.fillRect(0, 0, W, H); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; }
    if (k < 1) {   // 흑백 띠가 가장자리에서 얼굴 쪽으로 좁혀 옴
      const cx = f.x, cy = f.y + f.r * 0.6, far = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)), fe = u * 0.45;
      const R = far * (1 - k) - fe * k, r1 = R + fe;
      if (r1 > 0.5) {
        const g = x.createRadialGradient(cx, cy, Math.max(0, R), cx, cy, r1);
        g.addColorStop(0, `rgba(0,0,0,${R < 0 ? clamp(-R / fe).toFixed(3) : 0})`); g.addColorStop(1, '#000');
        x.globalCompositeOperation = 'destination-in'; x.fillStyle = g; x.fillRect(0, 0, W, H);
        x.globalCompositeOperation = 'source-over';
      }
    }
    if (!A.hasMask) rm2Soft(x, f, W, H, 'destination-out');
    c.drawImage(s, 0, 0);
    person();
  }
});

/* 2. 점으로 짓기 */
const RM2_DOT = { s: 0.034, m: 0.044, l: 0.06 };
add({
  id: 'dots', ko: '점으로 짓기', cat: 'room', depth: true,
  desc: '화면이 둥근 점으로 흩어졌다가 점이 커지며 이어져요. 사람이 먼저 또렷해지고 배경이 뒤따라요',
  thumbT: 1.35,
  fields: [
    { k: 'SIZE', ko: '점 크기', v: 'm', opts: [['s', '작게'], ['m', '보통'], ['l', '크게']] },
    { k: 'BG', ko: '점 바탕', v: 'ink', opts: [['ink', '먹색'], ['paper', '흰 종이']] },
    { k: 'END', ko: '끝 모습', v: 'clear', opts: [['clear', '또렷한 원본으로'], ['keep', '배경은 점으로 남기기']] },
    { k: 'HOLD', ko: '점으로 머무는 초', v: 0.4, num: [0, 4, 0.1] },
    { k: 'SPEED', ko: '빠르기', v: 1, num: [0.5, 2, 0.1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const sp = clamp(+F.SPEED || 1, 0.5, 2), tau = A.t * sp, G0 = 0.35 + clamp(+F.HOLD || 0, 0, 4) * sp, keep = F.END === 'keep';
    const fa = keep ? 0 : ease((tau - G0 - 1.05) / 0.6);
    if (fa >= 1) { A.drawPerson(); return; }
    // 점 자리(벌집 격자)와 색 표본 판: 크기마다 한 번 만들고, 색은 0.1초마다 흐린 원본에서 다시 땀
    const cell = Math.max(5, u * (RM2_DOT[F.SIZE] || RM2_DOT.m)), rowH = cell * 0.866, key = `rm2:dots:${W}x${H}:${cell.toFixed(2)}`;
    let o = CACHE.get(key);
    if (!o) {
      const nx = Math.ceil(W / cell) + 1, ny = Math.ceil(H / rowH) + 1, pts = [];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const px = (i + (j % 2 ? 0 : 0.5)) * cell, py = (j + 0.5) * rowH;
        if (px > W + cell * 0.6 || py > H + rowH) continue;
        const bx = Math.min(nx - 1, Math.max(0, Math.floor(px / W * nx))), by = Math.min(ny - 1, Math.max(0, Math.floor(py / H * ny)));
        pts.push(px, py, (by * nx + bx) * 4);
      }
      o = { pts, nx, ny, sb: mk(nx, ny), d: null, own: null, T: -1 };
      CACHE.set(key, o);
    }
    if (!o.d || rm2Stale(o, A, 0.1)) {
      o.own = A.frame; o.T = A.T;
      const sx = o.sb.getContext('2d', { willReadFrequently: true });   // A.blur가 이미 작은 판이라 바로 읽어도 가벼움
      sx.imageSmoothingQuality = 'high'; sx.filter = 'brightness(1.08) saturate(1.12)'; sx.drawImage(A.blur, 0, 0, o.nx, o.ny); sx.filter = 'none';
      o.d = sx.getImageData(0, 0, o.nx, o.ny).data;
    }
    c.fillStyle = F.BG === 'paper' ? '#f5f6f8' : '#0e1321'; c.fillRect(0, 0, W, H);
    const ba = ease((tau - G0 - 0.25) / 0.9) * (keep ? 0.3 : 0.9);
    if (ba > 0) { c.save(); c.globalAlpha = ba; c.imageSmoothingQuality = 'high'; c.drawImage(A.blur, 0, 0, W, H); c.restore(); }
    const fy = f.y + f.r * 0.8, dmax = Math.hypot(Math.max(f.x, W - f.x), Math.max(fy, H - fy)) || 1, m0 = 0.35 + 0.65 * ease(tau / 0.4);
    const d = o.d, pts = o.pts, top = keep ? 0.1 : 0.28;
    for (let i = 0; i < pts.length; i += 3) {
      const px = pts[i], py = pts[i + 1], k = pts[i + 2];
      const dn = Math.min(1, Math.hypot(px - f.x, py - fy) / dmax), g = ease((tau - G0 - 0.55 * dn) / 0.85);   // 얼굴에서 먼 점일수록 늦게 커짐
      c.fillStyle = `rgb(${d[k]},${d[k + 1]},${d[k + 2]})`;
      c.beginPath(); c.arc(px, py, cell * (0.34 + top * g) * m0, 0, 6.2832); c.fill();
    }
    const oa = 1 - ease(tau / 0.4);   // 처음: 원본이 점으로 흩어짐
    if (oa > 0) A.drawFrame({ alpha: oa });
    if (fa > 0) A.drawFrame({ alpha: fa });
    const pa = ease((tau - G0 - 0.45) / 0.55);
    if (pa > 0) A.drawPerson({ alpha: pa });
  }
});

/* 3. 망점 배경 */
const RM2_INK = { navy: '#1f3460', ink: '#1d1d1f' };
// 원본 밝기를 45° 망점으로 (작은 판에서 밝기를 읽고, 0.2초마다만 다시 그림)
const rm2Half = (A, ink, dk) => {
  const { W, H, u } = A, cell = Math.max(4, u * 0.019 * dk), key = `rm2:ht:${W}x${H}`, sig = ink + '|' + cell.toFixed(2);
  let o = CACHE.get(key);
  if (!o) { o = { cv: mk(W, H), mid: mk(8, 8), sb: mk(8, 8), own: null, T: -1, sig: '' }; CACHE.set(key, o); }
  if (o.sig === sig && !rm2Stale(o, A, 0.2)) return o.cv;
  o.own = A.frame; o.T = A.T; o.sig = sig;
  const bw = Math.max(8, Math.round(W / cell * 1.4)), bh = Math.max(8, Math.round(H / cell * 1.4));
  [o.mid, o.sb].forEach(b => { if (b.width !== bw || b.height !== bh) { b.width = bw; b.height = bh; } });
  // 큰 원본은 GPU 판(mid)에서 먼저 줄이고, 읽는 판(sb)으로는 작은 것만 옮김 (원본 크기 되읽기 없음)
  const mx = o.mid.getContext('2d'); mx.imageSmoothingQuality = 'high'; mx.drawImage(A.frame, 0, 0, bw, bh);
  const sx = o.sb.getContext('2d', { willReadFrequently: true }); sx.drawImage(o.mid, 0, 0);
  const d = sx.getImageData(0, 0, bw, bh).data, n = bw * bh, L = new Float32Array(n), smp = [];
  for (let i = 0; i < n; i++) { const j = i << 2; L[i] = (d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114) / 255; if (i % 5 === 0) smp.push(L[i]); }
  smp.sort((a, b) => a - b);
  const lo = smp[Math.floor(smp.length * 0.04)] || 0, hi = smp[Math.floor(smp.length * 0.97)] || 1, span = Math.max(0.15, hi - lo);
  const x = o.cv.getContext('2d');
  x.fillStyle = '#f8f9fb'; x.fillRect(0, 0, W, H);
  x.beginPath();
  const q = Math.SQRT1_2 * cell, cx = W / 2, cy = H / 2, N = Math.ceil(Math.hypot(W, H) / 2 / cell) + 1;
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
    const px = cx + (i - j) * q, py = cy + (i + j) * q;
    if (px < -cell || py < -cell || px > W + cell || py > H + cell) continue;
    const bx = Math.min(bw - 1, Math.max(0, (px / W * bw) | 0)), by = Math.min(bh - 1, Math.max(0, (py / H * bh) | 0));
    // 종이가 넉넉히 보이게: 중간 밝기는 성긴 점, 가장 어두운 곳도 칸의 70% 남짓만 덮음
    const dark = clamp((1 - (L[by * bw + bx] - lo) / span - 0.16) / 0.84), r = cell * 0.46 * Math.pow(dark, 0.9);
    if (r < cell * 0.07) continue;
    x.moveTo(px + r, py); x.arc(px, py, r, 0, Math.PI * 2);
  }
  x.fillStyle = ink; x.fill();
  return o.cv;
};
add({
  id: 'halftone', ko: '망점 배경', cat: 'room', depth: true,
  desc: '배경이 위에서부터 남색 망점으로 찍힌 흰 종이가 되고, 사람은 제 색에 얇은 흰 테두리를 둘러요',
  thumbT: 3.2,
  fields: [
    { k: 'INK', ko: '잉크 색', v: 'navy', opts: [['navy', '남색'], ['point', '포인트 색'], ['ink', '먹색']] },
    { k: 'DOT', ko: '망점 크기', v: 1, num: [0.6, 1.8, 0.1] },
    { k: 'EDGE', ko: '흰 테두리 두께', v: 1, num: [0, 2.5, 0.1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, F, P } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const ink = F.INK === 'point' ? P : RM2_INK[F.INK] || RM2_INK.navy, k = easeIO(A.t / 1.1), y = H * k;
    const pg = rm2Half(A, ink, clamp(+F.DOT || 1, 0.6, 1.8));
    if (k < 1) A.drawFrame();
    c.save(); c.beginPath(); c.rect(0, 0, W, y); c.clip();
    c.drawImage(pg, 0, 0);
    if (!A.hasMask) rm2Window(A);
    c.restore();
    if (k < 1) {   // 찍혀 내려가는 가장자리: 가는 잉크 선 + 옅은 그늘
      const g = c.createLinearGradient(0, y, 0, y + u * 0.05);
      g.addColorStop(0, 'rgba(10,16,32,.16)'); g.addColorStop(1, 'rgba(10,16,32,0)');
      c.fillStyle = g; c.fillRect(0, y, W, u * 0.05);
      c.fillStyle = ink; c.fillRect(0, y - Math.max(1, u * 0.002), W, Math.max(1, u * 0.002));
    }
    if (A.hasMask) {   // 찍힌 자리까지만: 옅은 남색 그림자 + 얇은 흰 테두리
      const e = u * 0.0036 * clamp(+F.EDGE >= 0 ? +F.EDGE : 1, 0, 2.5);
      c.save(); c.beginPath(); c.rect(0, 0, W, y + e * 2); c.clip();
      rm2Drop(A, '#101a34', 0.24, 0.008);
      rm2Rim(A, '#ffffff', e);
      c.restore();
    }
    A.drawPerson();
  }
});

/* 4. 청사진 */
// 원본의 윤곽(가까운 두 장의 차이)과 밝기를 반 크기 판에 (1/12초마다)
const rm2Edges = A => {
  const w = Math.max(8, Math.round(A.W / 2)), h = Math.max(8, Math.round(A.H / 2)), key = `rm2:edge:${A.W}x${A.H}`;
  let o = CACHE.get(key);
  if (!o) { o = { edge: mk(w, h), lum: mk(w, h), own: null, T: -1 }; CACHE.set(key, o); }
  if (!rm2Stale(o, A, 1 / 12)) return o;
  o.own = A.frame; o.T = A.T;
  const l = o.lum.getContext('2d');
  l.globalCompositeOperation = 'source-over'; l.filter = 'grayscale(1) contrast(1.35) blur(0.9px)'; l.drawImage(A.frame, 0, 0, w, h); l.filter = 'none';
  const x = o.edge.getContext('2d');
  x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); x.drawImage(o.lum, 0, 0);
  x.globalCompositeOperation = 'difference'; x.drawImage(o.lum, 1.4, 1.4);
  x.globalCompositeOperation = 'lighter'; x.drawImage(o.edge, 0, 0); x.drawImage(o.edge, 0, 0);
  x.globalCompositeOperation = 'source-over';
  return o;
};
// 도면 표제란
function rm2Block(c, A, x, y, w, h, F) {
  const u = A.u, p = u * 0.02, lw = Math.max(1, u * 0.0016), dim = 'rgba(255,255,255,.55)';
  c.fillStyle = 'rgba(10,20,46,.5)'; c.fillRect(x, y, w, h);
  c.lineWidth = lw; c.strokeStyle = 'rgba(255,255,255,.62)'; c.strokeRect(x + lw / 2, y + lw / 2, w - lw, h - lw);
  const ry = y + h * 0.74;
  c.strokeStyle = 'rgba(255,255,255,.32)';
  rm2Line(c, x, ry, x + w, ry); rm2Line(c, x + w * 0.5, ry, x + w * 0.5, y + h);
  const no = String(F.NO || '').trim();
  text(c, no ? 'DWG. ' + no : 'DWG.', x + p, y + p + u * 0.012, { size: u * 0.015, weight: 500, fam: rm2Fam(no), color: dim, max: w * 0.45 });
  text(c, 'SHEET 1 / 1', x + w - p, y + p + u * 0.012, { size: u * 0.015, weight: 500, fam: MONO, color: dim, align: 'right' });
  text(c, F.NOTE, x + p, y + h * 0.43, { size: u * 0.038, weight: 700, color: '#ffffff', max: w - p * 2 });
  text(c, F.SUB, x + p, y + h * 0.62, { size: u * 0.0175, weight: 500, color: 'rgba(255,255,255,.72)', max: w - p * 2 });
  text(c, 'SCALE 1:10', x + p, y + h * 0.87 + u * 0.002, { size: u * 0.015, weight: 500, fam: MONO, color: dim, base: 'middle', max: w * 0.5 - p * 2 });
  text(c, '치수는 예시', x + w * 0.5 + p, y + h * 0.87 + u * 0.002, { size: u * 0.016, weight: 500, color: dim, base: 'middle', max: w * 0.5 - p * 2 });
}
add({
  id: 'blueprint', ko: '청사진', cat: 'room', depth: true,
  desc: '배경이 모눈 청사진으로 그려지고, 사람 둘레에 치수선과 도면 표제란이 붙어요',
  thumbT: 3.2,
  fields: [
    { k: 'NOTE', ko: '도면 이름', v: '수업 설계도' },
    { k: 'SUB', ko: '설명 한 줄', v: '6학년 사회 · 우리 마을 지도 그리기' },
    { k: 'DIM_H', ko: '세로 치수', v: '240' },
    { k: 'DIM_W', ko: '가로 치수', v: '180' },
    { k: 'NO', ko: '도면 번호', v: 'A-01' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const a1 = ease(A.t / 0.7), lw = Math.max(1, u * 0.0016), m = u * 0.05;
    if (a1 < 1) A.drawFrame();
    // 바탕: 남색 + 원본 밝기·윤곽을 옅게
    const ed = rm2Edges(A);
    c.save(); c.globalAlpha = a1;
    const g = c.createRadialGradient(W * 0.5, H * 0.42, u * 0.05, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.6);
    g.addColorStop(0, '#24407a'); g.addColorStop(1, '#152648');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'screen';
    c.globalAlpha = a1 * 0.13; c.drawImage(ed.lum, 0, 0, W, H);
    c.globalAlpha = a1 * 0.46; c.drawImage(ed.edge, 0, 0, W, H);
    c.restore();
    // 모눈: 세로줄은 위에서, 가로줄은 왼쪽에서 그어짐 (네 칸마다 굵은 줄)
    const gs = u * 0.045, nxl = Math.ceil(W / 2 / gs) + 1, nyl = Math.ceil(H / 2 / gs) + 1;
    c.save(); c.lineWidth = lw;
    for (const major of [false, true]) {
      c.beginPath();
      for (let i = -nxl; i <= nxl; i++) {
        if ((((i % 4) + 4) % 4 === 0) !== major) continue;
        const x = W / 2 + i * gs, e = ease((A.t - 0.1 - 0.35 * (i + nxl) / (2 * nxl)) / 0.7);
        if (x < 0 || x > W || e <= 0) continue;
        c.moveTo(x, 0); c.lineTo(x, H * e);
      }
      for (let j = -nyl; j <= nyl; j++) {
        if ((((j % 4) + 4) % 4 === 0) !== major) continue;
        const y = H / 2 + j * gs, e = ease((A.t - 0.15 - 0.35 * (j + nyl) / (2 * nyl)) / 0.7);
        if (y < 0 || y > H || e <= 0) continue;
        c.moveTo(0, y); c.lineTo(W * e, y);
      }
      c.strokeStyle = major ? 'rgba(255,255,255,.17)' : 'rgba(255,255,255,.075)'; c.stroke();
    }
    c.restore();
    // 치수선 자리 (얼굴 원 밖). 얼굴이 가운데 근처에서 흔들려도 좌우가 뒤바뀌지 않게 여유를 둠
    const sk = `rm2:bpst:${W}x${H}`, st = CACHE.get(sk) || { side: 1, pos: null };
    CACHE.set(sk, st);
    if (f.x < W * 0.44) st.side = 1; else if (f.x > W * 0.56) st.side = -1;
    const side = st.side, top = f.y - f.r * 1.25, chin = f.y + f.r * 1.05;
    const vx = clamp(f.x + side * f.r * 2.05, m + u * 0.03, W - m - u * 0.03), fs = u * 0.021;
    const hy = top - f.r * 0.45, hx0 = f.x - f.r, hx1 = f.x + f.r, hasH = hy - fs * 1.2 > m * 0.6;
    // 표제란: 얼굴·치수선과 겹치지 않는 구석. 넓은 것부터 좁은 것까지 대 보고, 끝내 없으면 아래 구석(사람 뒤)
    const bh = u * 0.17;
    const hit = (x, y, bw) => {
      const dx = Math.max(x - f.x, 0, f.x - x - bw), dy = Math.max(y - f.y, 0, f.y - y - bh);
      if (Math.hypot(dx, dy) < f.r * 1.5) return true;
      if (x < vx + u * 0.04 && x + bw > vx - u * 0.04 && y < chin && y + bh > top) return true;
      return hasH && x < hx1 + u * 0.03 && x + bw > hx0 - u * 0.03 && y < f.y - f.r * 0.9 && y + bh > hy - fs * 1.4;
    };
    const cands = [];
    [[-side, 0], [-side, 1], [side, 0], [side, 1]].forEach(([s, b]) => [0.46, 0.36, 0.28].forEach(k => {
      const bw = Math.min(u * k, W - m * 2);
      cands.push([s < 0 ? m : W - m - bw, b ? H - m - bh : m, bw]);
    }));
    const same = p => cands.some(q => q[0] === p[0] && q[1] === p[1] && q[2] === p[2]);
    const pos = st.pos && same(st.pos) && !hit(...st.pos) ? st.pos : (st.pos = cands.find(p => !hit(...p)) || cands[3]);
    c.save();
    if (enter(c, A, 0.85, pos[0] + pos[2] / 2, pos[1] + bh / 2)) rm2Block(c, A, pos[0], pos[1], pos[2], bh, F);
    c.restore();
    if (A.hasMask) { rm2Drop(A, '#040a1a', 0.34 * a1, 0.01); A.drawPerson(); } else rm2Window(A);
    // 치수선 (사람 앞, 가는 흰 선)
    const ink = 'rgba(255,255,255,.9)', ah = u * 0.017;
    c.save(); c.lineWidth = lw; c.strokeStyle = ink; c.fillStyle = ink; c.lineCap = 'round';
    // 세로: 보조선 → 가운데에서 위아래로 뻗는 치수선 → 화살촉 → 숫자
    const e1 = ease((A.t - 0.45) / 0.45), ex0 = f.x + side * f.r * 1.3, ex1 = vx + side * u * 0.016;
    if (e1 > 0) {
      c.globalAlpha = 0.7;
      rm2Line(c, ex0, top, lerp(ex0, ex1, e1), top); rm2Line(c, ex0, chin, lerp(ex0, ex1, e1), chin);
      c.globalAlpha = 1;
    }
    const lab = String(F.DIM_H || '').trim(), lf = rm2Fam(lab), my = (top + chin) / 2;
    font(c, fs, 500, lf);
    const gap = lab ? Math.min((chin - top) * 0.3, c.measureText(lab).width / 2 + u * 0.012) : 0, e2 = ease((A.t - 0.7) / 0.6);
    if (e2 > 0) {
      rm2Line(c, vx, my - gap, vx, lerp(my - gap, top, e2)); rm2Line(c, vx, my + gap, vx, lerp(my + gap, chin, e2));
      const ea = ease((A.t - 1.2) / 0.25);
      if (ea > 0) { c.globalAlpha = ea; rm2Arrow(c, vx, top, -Math.PI / 2, ah); rm2Arrow(c, vx, chin, Math.PI / 2, ah); c.globalAlpha = 1; }
    }
    const e3 = ease((A.t - 1.0) / 0.4);
    if (lab && e3 > 0) {
      c.save(); c.globalAlpha = e3; c.translate(vx, my); c.rotate(-Math.PI / 2);
      text(c, roll(lab, e3), 0, 0, { size: fs, weight: 500, fam: lf, color: '#ffffff', align: 'center', base: 'middle', max: gap * 2 });
      c.restore();
    }
    // 가로: 머리 위
    if (hasH) {
      const hl = String(F.DIM_W || '').trim(), hf = rm2Fam(hl), e4 = ease((A.t - 0.6) / 0.45), sy = f.y - f.r * 0.95;
      if (e4 > 0) {
        c.globalAlpha = 0.7;
        rm2Line(c, hx0, sy, hx0, lerp(sy, hy - u * 0.016, e4)); rm2Line(c, hx1, sy, hx1, lerp(sy, hy - u * 0.016, e4));
        c.globalAlpha = 1;
      }
      font(c, fs, 500, hf);
      const hg = hl ? Math.min(f.r * 0.6, c.measureText(hl).width / 2 + u * 0.014) : 0, e5 = ease((A.t - 0.85) / 0.6);
      if (e5 > 0) {
        rm2Line(c, f.x - hg, hy, lerp(f.x - hg, hx0, e5), hy); rm2Line(c, f.x + hg, hy, lerp(f.x + hg, hx1, e5), hy);
        const ea = ease((A.t - 1.35) / 0.25);
        if (ea > 0) { c.globalAlpha = ea; rm2Arrow(c, hx0, hy, Math.PI, ah); rm2Arrow(c, hx1, hy, 0, ah); c.globalAlpha = 1; }
      }
      const e6 = ease((A.t - 1.1) / 0.4);
      if (hl && e6 > 0) { c.globalAlpha = e6; text(c, roll(hl, e6), f.x, hy, { size: fs, weight: 500, fam: hf, color: '#ffffff', align: 'center', base: 'middle', max: hg * 2 }); }
    }
    c.restore();
  }
});

/* 5. 보케 빛 */
// 빛망울 한 장 (색·결마다 한 번). 또렷한 것: 속이 고르게 밝고 테두리가 살짝 진함 / 흐린 것: 가운데가 밝은 부드러운 빛
const rm2Orb = (col, soft) => {
  const key = 'rm2:orb:' + col + (soft ? ':s' : '');
  let s = CACHE.get(key);
  if (s) return s;
  s = mk(128, 128);
  const x = s.getContext('2d'), [r, g, b] = hex(col), cc = a => `rgba(${r},${g},${b},${a})`;
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 60);
  if (soft) { gr.addColorStop(0, cc(0.62)); gr.addColorStop(0.55, cc(0.4)); gr.addColorStop(1, cc(0)); }
  else { gr.addColorStop(0, cc(0.66)); gr.addColorStop(0.8, cc(0.7)); gr.addColorStop(0.93, cc(0.88)); gr.addColorStop(1, cc(0)); }
  x.filter = soft ? 'blur(3px)' : 'blur(1.4px)'; x.fillStyle = gr; x.beginPath(); x.arc(64, 64, 60, 0, Math.PI * 2); x.fill(); x.filter = 'none';
  CACHE.set(key, s);
  return s;
};
// 아주 흐린 배경 (흐린 원본을 한 번 더 작게 흐림)
const rm2Haze = A => {
  const w = Math.max(8, Math.round(A.W / 24)), h = Math.max(8, Math.round(A.H / 24)), key = `rm2:haze:${A.W}x${A.H}`;
  let s = CACHE.get(key);
  if (!s) { s = mk(w, h); CACHE.set(key, s); }
  const x = s.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.filter = 'blur(1.4px)'; x.drawImage(A.blur, -2, -2, w + 4, h + 4); x.filter = 'none';
  return s;
};
add({
  id: 'bokeh', ko: '보케 빛', cat: 'room', depth: true,
  desc: '배경이 크게 흐려지고 둥근 빛망울이 천천히 떠다녀요. 사람은 또렷하게 남아요',
  thumbT: 3.2,
  fields: [
    { k: 'N', ko: '빛망울 수', v: 24, num: [8, 48, 1] },
    { k: 'TONE', ko: '빛 색', v: 'cool', opts: [['cool', '흰빛·하늘빛'], ['white', '흰빛만'], ['point', '포인트 색 섞기']] },
    { k: 'DIM', ko: '배경 어둡기', v: 0.34, num: [0, 0.6, 0.02] },
    { k: 'SPEED', ko: '떠다니는 빠르기', v: 1, num: [0, 2, 0.1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const ab = ease(A.t / 0.9);
    if (ab < 1) A.drawFrame();
    const sp = clamp(+F.SPEED >= 0 ? +F.SPEED : 1, 0, 2), N = Math.round(clamp(+F.N || 24, 8, 48));
    c.save(); c.globalAlpha = ab; c.imageSmoothingQuality = 'high'; c.drawImage(rm2Haze(A), 0, 0, W, H);
    c.fillStyle = `rgba(8,12,24,${clamp(+F.DIM >= 0 ? +F.DIM : 0.34, 0, 0.6)})`; c.fillRect(0, 0, W, H);
    c.restore();
    const sky = '#d4e2ff', cols = F.TONE === 'white' ? ['#ffffff', '#ffffff'] : F.TONE === 'point' ? [mix(P, '#ffffff', 0.5), '#ffffff'] : [sky, '#ffffff'];
    const orb = (i, front) => {
      const q = i * 7.31 + (front ? 300 : 0), R1 = A.rnd(q + 1), R2 = A.rnd(q + 2), R3 = A.rnd(q + 3), R4 = A.rnd(q + 4), R5 = A.rnd(q + 5);
      const r = front ? u * (0.13 + 0.07 * R3) : u * (0.02 + 0.085 * R3 * R3);
      const span = H + r * 4, vy = u * (0.006 + 0.01 * R4) * sp;
      let y = (R2 * span - A.t * vy) % span; if (y < 0) y += span; y -= r * 2;
      const x = (front ? (R1 < 0.5 ? 0.06 + R1 * 0.2 : 0.74 + (R1 - 0.5) * 0.4) : (i * 0.618034 + R1 * 0.25) % 1) * W + Math.sin(A.t * (0.12 + 0.1 * R5) * sp + R5 * 6.283) * u * 0.035;
      // 작은 망울은 또렷하고 밝게, 큰 망울은 흐리고 옅게 (초점 밖 깊이감)
      const soft = front || R3 > 0.62;
      let a = (front ? 0.16 : soft ? 0.3 : 0.3 + 0.38 * (1 - R3)) * (0.82 + 0.18 * Math.sin(A.t * 0.45 + R1 * 6.283)) * ease((A.t - 0.2 - 0.9 * R2) / 0.8);
      if (front || !A.hasMask) { const dd = Math.hypot(x - f.x, y - f.y) - r; if (dd < f.r * 1.35) a *= clamp((dd - f.r * 0.9) / (f.r * 0.45)); }
      if (a <= 0.003) return;
      const s = 0.75 + 0.25 * ease((A.t - 0.2 - 0.9 * R2) / 0.8);
      c.globalAlpha = a; c.drawImage(rm2Orb(cols[R5 < 0.45 ? 0 : 1], soft), x - r * s, y - r * s, r * 2 * s, r * 2 * s);
    };
    c.save(); c.globalCompositeOperation = 'screen';
    for (let i = 0; i < N; i++) orb(i, false);
    c.restore();
    if (A.hasMask) A.drawPerson(); else rm2Window(A);
    c.save(); c.globalCompositeOperation = 'screen';
    for (let i = 0; i < 3; i++) orb(i, true);
    c.restore();
  }
});
}

/* ==== fx_speech.js ==== */
/* 말 따라 5종: 말 따라 자막 · 키워드 알약 · 어깨 옆 숫자 · 손그림 낙서 · 말소리 막대 (말 시작과 목소리 크기에 맞춰 움직여요) */
{
// 말 시작마다 넘어가는 시각 [0, 첫 말, 둘째 말 …]. A.checks를 써서 '고르게' 설정도 따름. n을 안 주면 지금보다 하나 더 뒤까지
const spSteps = (A, n) => [0].concat(A.checks(n == null ? Math.ceil(Math.max(0, A.t) / 0.6) + 3 : Math.max(0, n - 1)));
const spAt = (steps, t) => { let i = -1; while (i + 1 < steps.length && steps[i + 1] <= t) i++; return i; };
const spShadow = (c, u, a = 0.5, b = 0.016) => { c.shadowColor = `rgba(6,10,22,${a})`; c.shadowBlur = u * b; c.shadowOffsetY = u * 0.003; };
const spNoShadow = c => { c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0; };

/* ---------- 1. 말 따라 자막 ---------- */
// 낱말을 줄에 나눠 담기 (너비 maxW)
function spCapLayout(c, s, size, maxW) {
  font(c, size, 800);
  const sp = c.measureText(' ').width, rows = [];
  let row = null, j = 0;
  for (const w of String(s).split(/\s+/).filter(Boolean)) {
    const ww = c.measureText(w).width;
    if (!row || (row.items.length && row.w + sp + ww > maxW)) { row = { items: [], w: 0 }; rows.push(row); }
    const x = row.items.length ? row.w + sp : 0;
    row.items.push({ s: w, x, w: ww, j: j++ });
    row.w = x + ww;
  }
  return { rows, n: j, size, w: rows.reduce((a, r) => Math.max(a, r.w), 0) };
}
add({
  id: 'captions', ko: '말 따라 자막', cat: 'speech', cue: true, thumbT: 2.3,
  desc: '턱 아래 자막 줄이 말할 때마다 바뀌고, 낱말이 하나씩 포인트 색으로 칠해져요',
  fields: [
    { k: 'LINES', ko: '자막 줄 (말할 때마다 다음 줄)', v: ['오늘은 질문 하나로 수업을 열어요', '정답보다 이유가 더 궁금해요', '먼저 짝과 생각을 나눠 볼까요?', '모둠의 생각을 한 문장으로 모아요', '마지막엔 배운 것을 돌아봐요'], list: true },
    { k: 'SIZE', ko: '글자 크기', v: 1, num: [0.7, 1.4, 0.05] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A, wide = W > H;
    A.drawFrame();
    if (A.t <= 0) return;
    const lines = A.list(F.LINES);
    if (!lines.length) return;
    const steps = spSteps(A), i = Math.max(0, spAt(steps, A.t)), s0 = steps[i], s1 = steps[i + 1] || s0 + 2.6;
    const m = u * 0.05, mB = wide ? u * 0.07 : H * 0.085, under = f.y + f.r * 1.38;
    const size0 = u * (wide ? 0.052 : 0.062) * clamp(+F.SIZE || 1, 0.6, 1.6), maxW0 = wide ? W * 0.6 : W * 0.86;
    const room = H - mB - under;
    const lay = s => {
      let sz = size0, mw = maxW0, L = null;
      for (let k = 0; k < 7; k++) {
        L = spCapLayout(c, s, sz, mw);
        const allowed = clamp(Math.floor(room / (sz * 1.36)), 1, 2);
        if ((L.rows.length <= allowed && L.w <= W - m * 2) || sz < u * 0.03) break;
        sz *= 0.9; mw = W - m * 2;
      }
      L.lh = L.size * 1.36;
      L.top = clamp(Math.max(under, H * (wide ? 0.7 : 0.62)), m, H - mB - L.rows.length * L.lh);
      L.cx = clamp(f.x, m + L.w / 2, W - m - L.w / 2);
      return L;
    };
    // 한 줄 그리기. p: 몇 번째 낱말까지 말했는지(소수). dy: 위아래 밀림
    const drawLine = (L, dy, alpha, p) => {
      if (alpha <= 0.01) return;
      const sz = L.size, n = L.n, items = [];
      L.rows.forEach((row, r) => row.items.forEach(it => items.push({ s: it.s, x: L.cx - row.w / 2 + it.x, w: it.w, yc: L.top + dy + L.lh * (r + 0.5), r })));
      if (!n) return;
      c.save(); c.globalAlpha *= alpha;
      // 지금 말하는 낱말 뒤 포인트 상자 (낱말에서 낱말로 미끄러짐)
      if (p >= 0) {
        const a = Math.min(Math.floor(p), n - 1), it = items[a], padX = sz * 0.17;
        let bx = it.x, bw = it.w, sc = 1;
        if (p < n && a > 0) {
          const g = ease((p - a) / 0.32), pv = items[a - 1];
          if (pv.r === it.r) { bx = lerp(pv.x, it.x, g); bw = lerp(pv.w, it.w, g); } else sc = 0.86 + 0.14 * g;
        }
        const ba = p < n ? (a === 0 ? ease(p / 0.3) : 1) : 1 - ease((p - n) / 1.4);
        if (ba > 0.01) {
          c.save(); c.globalAlpha *= ba;
          const bh = sz * 1.22, cxx = bx + bw / 2;
          c.translate(cxx, it.yc); c.scale(sc, sc); c.translate(-cxx, -it.yc);
          c.shadowColor = rgba(P, 0.35); c.shadowBlur = u * 0.02; c.shadowOffsetY = u * 0.004;
          rr(c, bx - padX, it.yc - bh / 2, bw + padX * 2, bh, sz * 0.24); c.fillStyle = P; c.fill();
          c.restore();
        }
      }
      font(c, sz, 800); c.textAlign = 'left'; c.textBaseline = 'middle';
      const act = p >= n ? n : Math.floor(p);
      items.forEach((it, j) => {
        const lit = p >= n || j <= act;
        c.save();
        c.globalAlpha *= lit ? 1 : 0.58;
        if (j !== act || p >= n) spShadow(c, u, 0.55, 0.018);
        c.fillStyle = '#ffffff'; c.fillText(it.s, it.x, it.yc + sz * 0.02);
        c.restore();
      });
      c.restore();
    };
    const cur = lay(lines[i % lines.length]);
    const per = clamp((Math.max(0.6, s1 - s0) * 0.8) / Math.max(1, cur.n), 0.14, 0.55);
    const p = (A.t - s0 - 0.12) / per;
    const ein = ease((A.t - s0 - 0.05) / 0.36), lt = A.t - s0;
    const prev = i > 0 && lt < 0.45 ? lay(lines[(i - 1) % lines.length]) : null;
    // 글자 뒤 옅은 그늘 (밝은 옷·배경에서도 읽히게). 줄이 바뀌면 크기만 부드럽게 따라감
    const box = L => [L.cx, L.top + L.rows.length * L.lh / 2, L.w + L.size * 2.2, L.rows.length * L.lh + L.size * 1.4];
    let sb = box(cur);
    if (prev) { const pb = box(prev), k = ease(lt / 0.45); sb = sb.map((v, j) => lerp(pb[j], v, k)); }
    c.save(); c.globalAlpha *= i === 0 ? ease(A.t / 0.5) : 1;
    c.translate(sb[0], sb[1]); c.scale(sb[2] / 2, sb[3] / 2);
    const gr = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, 'rgba(6,10,22,.42)'); gr.addColorStop(0.55, 'rgba(6,10,22,.3)'); gr.addColorStop(1, 'rgba(6,10,22,0)');
    c.fillStyle = gr; c.fillRect(-1, -1, 2, 2);
    c.restore();
    if (prev) {   // 앞 줄은 위로 빠르게 빠지며 사라지고, 새 줄은 조금 뒤에 아래에서 올라옴
      const eo = ease(lt / 0.2);
      drawLine(prev, -prev.lh * 0.7 * eo, 1 - eo, 1e9);
    }
    drawLine(cur, (1 - ein) * cur.lh * 0.6, ein, p);
  }
});

/* ---------- 2. 키워드 알약 ---------- */
add({
  id: 'kpills', ko: '키워드 알약', cat: 'speech', cue: true, thumbT: 8.4,
  desc: '말을 시작할 때마다 머리 옆에 키워드 알약이 톡 튀어나와 좌우로 차곡차곡 쌓여요',
  fields: [
    { k: 'WORDS', ko: '키워드 (6개까지)', v: ['질문 만들기', '이유 말하기', '짝 토의', '모둠 정리', '발표', '돌아보기'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const words = A.list(F.WORDS).slice(0, 6), n = words.length;
    if (!n) return;
    const times = [0.15].concat(A.checks(n - 1));
    const wide = W > H, m = u * 0.04, ph = u * (wide ? 0.074 : 0.068), gap = u * 0.016, rowH = ph + gap, fs0 = ph * 0.41;
    const xR = f.x + f.r * 1.34 + u * 0.01, xL = f.x - f.r * 1.34 - u * 0.01;
    const roomR = W - m - xR, roomL = xL - m, minRoom = u * 0.16;
    // 한쪽이 너무 좁으면 넓은 쪽에만 쌓음
    const only = roomR < minRoom && roomL >= roomR ? -1 : roomL < minRoom && roomR > roomL ? 1 : 0;
    const rows = only ? n : Math.ceil(n / 2);
    const y0 = clamp(f.y - f.r * 0.82, m + ph / 2, Math.max(m + ph / 2, H - m - ph / 2 - (rows - 1) * rowH));
    let newest = -1;
    times.forEach((tt, i) => { if (A.t >= tt) newest = i; });
    words.forEach((w, i) => {
      const x = A.t - times[i];
      if (x <= 0) return;
      const s = only || (i % 2 ? -1 : 1), row = only ? i : i >> 1;
      const xin = s > 0 ? xR : xL, room = Math.max(u * 0.1, s > 0 ? roomR : roomL);
      const pl = ph * 0.62, pr = ph * 0.42;
      let fs = fs0; font(c, fs, 600);
      let tw = c.measureText(w).width;
      if (pl + tw + pr > room) { fs = fitSize(c, w, room - pl - pr, fs0, 600); tw = c.measureText(w).width; }
      const pw = pl + tw + pr, px = s > 0 ? xin : xin - pw;
      const yc = y0 + row * rowH + Math.sin(A.T * 1.1 + i * 1.7) * u * 0.0025;
      const k = spring(x * 1.15), a = ease(x / 0.2), sc = 0.58 + 0.42 * k, dx = -s * (1 - ease(x / 0.45)) * u * 0.03;
      c.save(); c.globalAlpha *= a;
      c.translate(xin + dx, yc); c.scale(sc, sc); c.translate(-xin, -yc);
      glass(A, px, yc - ph / 2, pw, ph, ph / 2);
      const dx0 = px + ph * 0.34;
      dot(c, dx0, yc, ph * 0.095, i === newest ? P : rgba(P, 0.5));
      if (i === newest && x < 0.9) {   // 막 나온 알약: 점에서 고리가 한 번 퍼짐
        const e = ease(x / 0.9);
        c.beginPath(); c.arc(dx0, yc, ph * (0.1 + 0.22 * e), 0, Math.PI * 2);
        c.lineWidth = Math.max(1, u * 0.0022); c.strokeStyle = rgba(P, 0.5 * (1 - e)); c.stroke();
      }
      text(c, w, px + pl, yc + ph * 0.015, { size: fs, weight: 600, color: i === newest ? '#111114' : '#2c2c31', base: 'middle' });
      c.restore();
    });
  }
});

/* ---------- 3. 어깨 옆 숫자 ---------- */
const spIsD = ch => ch >= '0' && ch <= '9';
// 굴러 오르는 숫자 a→b. x: 바뀌기 시작한 뒤 초. 오른쪽 끝 xr에 맞춰 그리고 너비를 돌려줌 (draw가 거짓이면 재기만)
function spOdo(c, a, b, x, xr, yb, size, draw) {
  font(c, size, 700);
  const L = Math.max(a.length, b.length), sa = a.padStart(L, ' '), sb = b.padStart(L, ' '), dw = c.measureText('0').width;
  const cw = ch => ch === ' ' ? 0 : spIsD(ch) ? dw : c.measureText(ch).width;
  const base = c.globalAlpha, rowH = size * 0.92;
  let tot = 0;
  if (draw) { c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = '#ffffff'; }
  for (let j = 0; j < L; j++) {   // j: 오른쪽 자리부터
    const ca = sa[L - 1 - j], cb = sb[L - 1 - j], k = easeIO((x - j * 0.08) / 0.85);
    const w = lerp(cw(ca), cw(cb), k), mid = xr - tot - w / 2;
    tot += w;
    if (!draw) continue;
    const moving = k > 0 && k < 1 && ca !== cb;
    c.save();
    if (moving) { c.beginPath(); c.rect(mid - w / 2 - size * 0.12, yb - size * 0.84, w + size * 0.24, size * 0.98); c.clip(); }
    const put = (ch, dy, al) => { if (ch === ' ' || al <= 0.01) return; c.globalAlpha = base * al; c.fillText(ch, mid, yb + dy); };
    if (!moving) put(k >= 1 ? cb : ca, 0, 1);
    else if (spIsD(cb) && spIsD(ca)) {
      const d = (+cb - +ca + 10) % 10, v = +ca + d * k, lo = Math.floor(v), fr = v - lo;
      put(String(lo % 10), -fr * rowH, Math.pow(1 - fr, 1.6));
      if (fr > 0.001) put(String((lo + 1) % 10), (1 - fr) * rowH, Math.pow(fr, 0.7));
    } else { put(ca, -k * rowH * 0.6, 1 - k); put(cb, (1 - k) * rowH * 0.6, k); }
    c.restore();
  }
  return tot;
}
add({
  id: 'counter', ko: '어깨 옆 숫자', cat: 'speech', cue: true, thumbT: 5.9,
  desc: '어깨 옆 큰 숫자가 말을 시작할 때마다 한 단계씩 굴러 올라요',
  fields: [
    { k: 'STEPS', ko: '숫자 (말할 때마다 다음 숫자)', v: ['3', '12', '27', '48'], list: true },
    { k: 'UNIT', ko: '단위', v: '개' },
    { k: 'LABEL', ko: '이름', v: '모둠이 모은 질문 · 예시' },
    { k: 'SIDE', ko: '자리', v: 'right', opts: [['right', '오른쪽 어깨'], ['left', '왼쪽 어깨']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const vals = A.list(F.STEPS).slice(0, 8), n = vals.length;
    if (!n) return;
    const times = [0.15].concat(A.checks(n - 1)), idx = Math.max(0, spAt(times, A.t)), x = A.t - times[idx];
    const from = idx > 0 ? vals[idx - 1] : '0', to = vals[idx];
    const m = u * 0.05, gapF = f.r * 1.38 + u * 0.03, big = u * (W > H ? 0.19 : 0.17), foot = u * 0.09;
    let s = F.SIDE === 'left' ? -1 : 1;
    const roomOf = (d, g) => d > 0 ? W - m - (f.x + g) : f.x - g - m;
    if (roomOf(s, gapF) < u * 0.2 && roomOf(-s, gapF) > roomOf(s, gapF)) s = -s;
    const unit = String(F.UNIT || '');
    const widest = sz => { let mx = 0; vals.forEach(v => { mx = Math.max(mx, spOdo(c, v, v, 9, 0, 0, sz, false)); }); font(c, sz * 0.3, 700); return mx + (unit ? sz * 0.06 + c.measureText(unit).width : 0); };
    // 자리: 얼굴 옆(어깨 높이)에 넉넉히 들어가면 거기, 좁으면(세로 화면) 얼굴 원 아래 어깨 위로
    const need = widest(big);
    let size = big, gapX = gapF, below = false;
    if (need > roomOf(s, gapF)) {
      const szA = big * roomOf(s, gapF) / need;
      if (szA >= u * 0.125) size = szA;
      else { below = true; gapX = f.r * 0.7; const rm = Math.max(u * 0.15, roomOf(s, gapX)); if (need > rm) size = Math.max(u * 0.07, big * rm / need); }
    }
    const room = Math.max(u * 0.15, roomOf(s, gapX)), anchor = f.x + s * gapX, blockW = widest(size);
    const yb = clamp(below ? f.y + f.r * 1.36 + size * 0.74 : f.y + f.r * 1.45, m + size * 0.8, H - m - foot - size * 0.2);
    c.save();
    if (!enter(c, A, 0, anchor + s * blockW / 2, yb - size * 0.3)) { c.restore(); return; }
    // 숫자 뒤 옅은 그늘 (밝은 옷·배경에서도 읽히게)
    c.save();
    c.translate(anchor + s * blockW / 2, yb - size * 0.1); c.scale(blockW * 0.78 + u * 0.06, size * 0.85 + u * 0.05);
    const gr = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, 'rgba(6,10,22,.28)'); gr.addColorStop(0.6, 'rgba(6,10,22,.16)'); gr.addColorStop(1, 'rgba(6,10,22,0)');
    c.fillStyle = gr; c.fillRect(-1, -1, 2, 2);
    c.restore();
    spShadow(c, u, 0.4, 0.024);
    // 숫자 (오른쪽 어깨면 왼쪽 맞춤, 왼쪽 어깨면 오른쪽 맞춤)
    font(c, size * 0.3, 700);
    const uw = unit ? c.measureText(unit).width + size * 0.06 : 0, nw = spOdo(c, from, to, x, 0, 0, size, false);
    const xr = s > 0 ? anchor + nw : anchor - uw;
    spOdo(c, from, to, x, xr, yb, size, true);
    if (unit) text(c, unit, xr + size * 0.06, yb, { size: size * 0.3, weight: 700, color: 'rgba(255,255,255,.92)' });
    // 단계 눈금 (지금까지 몇 단계)
    const ry = yb + size * 0.17, rw = Math.max(blockW, u * 0.16), rh = Math.max(2, u * 0.0042), g = u * 0.006, sw = (rw - g * (n - 1)) / n, rx = s > 0 ? anchor : anchor - rw;
    spNoShadow(c);
    for (let j = 0; j < n; j++) {
      const sx = rx + j * (sw + g);
      rr(c, sx, ry, sw, rh, rh / 2); c.fillStyle = 'rgba(255,255,255,.3)'; c.fill();
      const fill = j < idx ? 1 : j === idx ? ease(x / 0.7) : 0;
      if (fill > 0) { rr(c, sx, ry, Math.max(rh, sw * fill), rh, rh / 2); c.fillStyle = j === idx ? mix(P, '#ffffff', 0.15) : 'rgba(255,255,255,.92)'; c.fill(); }
    }
    // 이름
    if (F.LABEL) {
      spShadow(c, u, 0.5, 0.014);
      text(c, F.LABEL, s > 0 ? rx : rx + rw, ry + rh + u * 0.038, { size: u * 0.027, weight: 600, color: 'rgba(255,255,255,.94)', align: s > 0 ? 'left' : 'right', max: Math.max(rw, room) });
    }
    c.restore();
  }
});

/* ---------- 4. 손그림 낙서 ---------- */
// 점 목록을 길이 비율 k까지 그림. pick(i)가 있으면 그 마디(i-1→i)만
function spLine(c, pts, k, pick) {
  if (k <= 0 || pts.length < 2) return;
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const end = L[L.length - 1] * clamp(k);
  let open = false;
  c.beginPath();
  for (let i = 1; i < pts.length && L[i - 1] < end; i++) {
    if (pick && !pick(i)) { open = false; continue; }
    let x = pts[i][0], y = pts[i][1];
    if (L[i] > end) { const q = (end - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1]); x = lerp(pts[i - 1][0], x, q); y = lerp(pts[i - 1][1], y, q); }
    if (!open) { c.moveTo(pts[i - 1][0], pts[i - 1][1]); open = true; }
    c.lineTo(x, y);
  }
  c.stroke();
}
const spBez = (p0, p1, p2, p3, n, wob) => {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = 1 - t;
    let x = a * a * a * p0[0] + 3 * a * a * t * p1[0] + 3 * a * t * t * p2[0] + t * t * t * p3[0];
    let y = a * a * a * p0[1] + 3 * a * a * t * p1[1] + 3 * a * t * t * p2[1] + t * t * t * p3[1];
    if (wob) { x += Math.sin(t * 9 + wob[1]) * wob[0]; y += Math.cos(t * 7 + wob[1]) * wob[0]; }
    out.push([x, y]);
  }
  return out;
};
add({
  id: 'scribble', ko: '손그림 낙서', cat: 'speech', cue: true, depth: true, thumbT: 5.4,
  desc: '말할 때마다 흰 마커 낙서가 하나씩 그려져요. 머리를 두른 동그라미는 뒤쪽이 사람 뒤로 지나가요',
  fields: [
    { k: 'NOTE', ko: '손글씨 메모', v: '오늘의 핵심!' },
    { k: 'SIDE', ko: '메모 자리', v: 'right', opts: [['right', '오른쪽'], ['left', '왼쪽']] },
    { k: 'COLOR', ko: '마커 색', v: 'white', opts: [['white', '흰색'], ['point', '포인트 색']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const ck = [0.1].concat(A.checks(3)), r = f.r, m = u * 0.05, R = A.rnd;
    const col = F.COLOR === 'point' ? P : '#ffffff', lw = Math.max(2, u * 0.0078);
    const pen = () => {
      c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = col;
      c.shadowColor = 'rgba(8,12,24,.3)'; c.shadowBlur = u * 0.008; c.shadowOffsetY = u * 0.002;
    };
    const hand = (x, d) => easeIO(x / d);   // 손 빠르기: 천천히 시작해 빨라졌다 멈춤
    // ① 머리를 두른 동그라미 (위쪽 반은 사람 뒤, 아래쪽 반은 앞)
    const ring = [], back = [], N = 120, ccx = f.x, ccy = f.y + r * 0.04, rx = r * 1.52, ry = r * 1.3, tilt = -0.07;
    const a0 = -2.25, sweep = Math.PI * 2 * 1.1, ph1 = R(11) * 6, ph2 = R(12) * 6;
    for (let i = 0; i <= N; i++) {
      const q = i / N, th = a0 + q * sweep;
      const g = 1 + 0.028 * Math.sin(2 * th + ph1) + 0.016 * Math.sin(3 * th + ph2) + (q - 0.5) * 0.075;
      const ex = rx * g * Math.cos(th), ey = ry * g * Math.sin(th);
      ring.push([ccx + ex * Math.cos(tilt) - ey * Math.sin(tilt), ccy + ex * Math.sin(tilt) + ey * Math.cos(tilt)]);
      back.push(Math.sin(th - (0.5 / N) * sweep) < 0);
    }
    const kRing = hand(A.t - ck[0], 1.0);
    c.save(); pen();
    spLine(c, ring, kRing, i => back[i]);
    c.restore();
    A.drawPerson();
    c.save(); pen();
    spLine(c, ring, kRing, i => !back[i]);
    // ② 손글씨 메모 + 어깨 쪽 화살표
    const s = F.SIDE === 'left' ? -1 : 1, note = String(F.NOTE || '').trim(), ns = u * 0.072;
    font(c, ns, 400, HAND);
    const nw = note ? c.measureText(note).width : u * 0.12;
    let nx = f.x + s * (r * 1.78 + nw / 2), ny = f.y - r * 0.55, above = false;
    const lo = m + nw / 2, hi = W - m - nw / 2;
    if (nx < lo || nx > hi) { nx = clamp(f.x + s * (r * 1.05 + nw * 0.25), lo, Math.max(lo, hi)); ny = f.y - r * 1.85; above = true; }
    ny = clamp(ny, m + ns * 0.8, H - m - ns);
    const x1 = A.t - ck[1];
    if (x1 > 0 && note) {   // 왼쪽부터 써 내려감
      const e = clamp(x1 / 0.5);
      c.save(); c.beginPath(); c.rect(nx - nw / 2 - u * 0.02, ny - ns, (nw + u * 0.04) * e, ns * 1.6); c.clip();
      c.font = `400 ${ns.toFixed(1)}px ${HAND}`; c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      c.fillText(note, nx, ny);
      c.restore();
    }
    if (x1 > 0.25) {
      const p0 = above ? [nx - s * nw * 0.1, ny + ns * 0.32] : [nx - s * nw * 0.32, ny + ns * 0.36];
      const p3 = [clamp(f.x + s * r * 1.68, m, W - m), clamp(f.y + r * 1.55, m, H - m)];
      const cxs = v => clamp(v, m, W - m);
      const p1 = [cxs(p0[0] + s * r * 0.7), p0[1] + r * 0.55], p2 = [cxs(p3[0] + s * r * 0.75), p3[1] - r * 0.85];
      const shaft = spBez(p0, p1, p2, p3, 40, [u * 0.0018, R(21) * 6]);
      const ka = hand(x1 - 0.25, 0.55);
      spLine(c, shaft, ka);
      const kh = clamp((x1 - 0.82) / 0.2);
      if (kh > 0) {
        const q = shaft[shaft.length - 4], ang = Math.atan2(p3[1] - q[1], p3[0] - q[0]), hl = u * 0.034;
        [0.52, -0.48].forEach((d, j) => {
          const kk = clamp(kh * 2 - j);
          if (kk <= 0) return;
          c.beginPath(); c.moveTo(p3[0], p3[1]);
          c.lineTo(p3[0] - Math.cos(ang + d) * hl * kk, p3[1] - Math.sin(ang + d) * hl * kk); c.stroke();
        });
      }
    }
    // ③ 반짝 선 세 개 (메모 반대쪽 머리 위 모서리)
    const x2 = A.t - ck[2];
    if (x2 > 0) {
      const thc = -Math.PI / 2 - s * 0.8;
      [-0.42, 0, 0.42].forEach((d, j) => {
        const kk = hand(x2 - j * 0.11, 0.22);
        if (kk <= 0) return;
        const th = thc + d + (R(31 + j) - 0.5) * 0.08, r1 = r * (1.62 + (R(34 + j) - 0.5) * 0.06), r2 = r1 + r * (j === 1 ? 0.44 : 0.32);
        const bend = (R(37 + j) - 0.5) * r * 0.05, mx = (r1 + r2) / 2;
        const pts = [
          [f.x + Math.cos(th) * r1, f.y + Math.sin(th) * r1],
          [f.x + Math.cos(th) * mx - Math.sin(th) * bend, f.y + Math.sin(th) * mx + Math.cos(th) * bend],
          [f.x + Math.cos(th) * r2, f.y + Math.sin(th) * r2]
        ];
        spLine(c, pts, kk);
      });
    }
    // ④ 메모 밑줄 (한 번 긋고 짧게 되돌아옴)
    const x3 = A.t - ck[3];
    if (x3 > 0 && note) {
      const L = nx - nw / 2 - u * 0.012, Rr = nx + nw / 2 + u * 0.012, by = ny + ns * 0.2, pts = [];
      for (let i = 0; i <= 24; i++) { const q = i / 24; pts.push([lerp(L, Rr, q), by - q * u * 0.006 + Math.sin(q * 5 + R(41) * 6) * u * 0.0022]); }
      for (let i = 1; i <= 14; i++) { const q = i / 14; pts.push([lerp(Rr, L + (Rr - L) * 0.3, q) - u * 0.004, by + u * 0.011 - (1 - q) * u * 0.006 + Math.sin(q * 4 + R(42) * 6) * u * 0.002]); }
      spLine(c, pts, hand(x3, 0.5));
    }
    c.restore();
  }
});

/* ---------- 5. 말소리 막대 ---------- */
add({
  id: 'bars', ko: '말소리 막대', cat: 'speech', depth: true, thumbT: 3.2,
  desc: '머리 뒤 반원에 가는 막대 48개가 목소리 크기에 맞춰 은은하게 오르내려요',
  fields: [
    { k: 'MODE', ko: '자리', v: 'halo', opts: [['halo', '머리 뒤 반원'], ['low', '어깨 뒤 낮은 호']] },
    { k: 'GAIN', ko: '막대 높이', v: 1, num: [0.4, 2, 0.1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const N = 48, r = f.r, m = u * 0.03, gain = clamp(+F.GAIN || 1, 0.3, 2.5), low = F.MODE === 'low';
    const cx = f.x, cy = low ? f.y + r * 3.3 : f.y + r * 0.12, R0 = low ? r * 2.55 : r * 1.5;
    const a0 = low ? Math.PI + 0.32 : Math.PI - 0.1, a1 = low ? Math.PI * 2 - 0.32 : Math.PI * 2 + 0.1;
    let maxL = (r * (low ? 0.7 : 0.5) + u * 0.03) * gain;
    if (!low) maxL = Math.max(r * 0.15, Math.min(maxL, cy - m - R0));
    const minL = r * 0.035, lwid = Math.max(1.5, u * 0.0046), c0 = (N - 1) / 2, base = A.hasMask ? 1 : 0.6;
    c.save(); c.lineCap = 'round';
    for (let i = 0; i < N; i++) {
      const d = Math.abs(i - c0) / c0, e = ease((A.t - d * 0.45) / 0.5);
      if (e <= 0) continue;
      const th = lerp(a0, a1, i / (N - 1)), dl = d * 0.42;   // 가운데서 바깥으로 소리가 번지듯 조금씩 늦게
      const amp = (A.ampAt(A.t - dl) + A.ampAt(A.t - dl - 0.05) + A.ampAt(A.t - dl - 0.1)) / 3;
      const v = 0.72 + 0.28 * Math.sin(A.T * 1.6 + i * 1.31);
      const len = (minL + (maxL - minL) * clamp(amp * v * (1 - 0.3 * d))) * e;
      const cs = Math.cos(th), sn = Math.sin(th), bx = cx + cs * R0, by = cy + sn * R0;
      c.globalAlpha = base * e * (0.5 + 0.35 * (1 - d));
      c.lineWidth = lwid; c.strokeStyle = '#ffffff';
      c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + cs * len, by + sn * len); c.stroke();
      c.globalAlpha = base * e * 0.9;
      dot(c, bx, by, lwid * 0.75, P);
    }
    c.restore();
    A.drawPerson();
  }
});
}

/* ==== fx_type.js ==== */
/* 사람 뒤 글자 1: 큰 낱말 뒤로 · 숫자 솟기 · LED 전광판 · 크게 쓰고 긋기 · 크레용 쓰기 · 빨간 콜라주 */
{
const tyTop = f => f.y - f.r * 1.4;   // 머리 꼭대기 어림 (머리카락·모자 몫까지)
const tyKeep = (key, make) => { let v = CACHE.get(key); if (!v) { if (CACHE.size > 40) CACHE.clear(); v = make(); CACHE.set(key, v); } return v; };
const tyBox = (c, s) => { const m = c.measureText(s); return { w: m.width, a: m.actualBoundingBoxAscent || 0, d: m.actualBoundingBoxDescent || 0 }; };
const tyHangul = s => /[ㄱ-힝]/.test(String(s || ''));
// 한글 글꼴은 글자 묶음별로 늦게 받아짐 → 그 글자가 아직이면 받게 하고, CACHE 열쇠에 넣어 받은 뒤 다시 재게
const tyFontOk = (fam, s) => {
  try {
    if (!document.fonts) return 1;
    const spec = `400 16px ${fam}`, txt = String(s || 'ㄱ');
    if (document.fonts.check(spec, txt)) return 1;
    document.fonts.load(spec, txt).catch(() => 0); return 0;
  } catch (e) { return 1; }
};
// 낱말을 머리 위 벽에: 화면 너비와 머리 위 자리에 맞춘 크기와 바닥선 (vis = 머리 위로 드러나는 몫)
function tyAbove(c, A, s, maxSize, weight, fam, vis, m) {
  const { W, f, u } = A, top = tyTop(f);
  let size = fitSize(c, s, W - m * 2, maxSize, weight, fam), b = tyBox(c, s);
  const room = Math.max(u * 0.05, top - m), need = (b.a + b.d) * vis;
  if (need > room) { size = Math.max(u * 0.1, size * room / need); font(c, size, weight, fam); b = tyBox(c, s); }
  return { size, y: Math.max(m + b.a, top - (b.a + b.d) * vis + b.a), b };
}
// 작은 알갱이 판 (크레용 결·종이 결)
const tyGrain = () => tyKeep('ty|grain', () => {
  const g = mk(128, 128), x = g.getContext('2d');
  for (let i = 0; i < 1500; i++) { x.globalAlpha = 0.3 + rnd(i * 3 + 2) * 0.7; dot(x, rnd(i * 3) * 128, rnd(i * 3 + 7) * 128, 0.35 + rnd(i * 3 + 1) * 1.05, '#000'); }
  return g;
});

/* ---------- 1. 큰 낱말 뒤로 ---------- */
// dir 1: 위에서 떨어져 벽에 박힘 · dir -1: 아래로 빠짐. x = 그 낱말의 지난 초
function tyDrop(c, A, word, fam, wt, col, dir, x) {
  if (dir > 0 && x <= 0) return;
  const { W, H, u } = A, m = u * 0.045;
  const L = tyAbove(c, A, word, u * 0.36, wt, fam, A.hasMask ? 0.72 : 1, m);
  const chars = Array.from(word), ws = chars.map(ch => c.measureText(ch).width), n = chars.length;
  const track = W > H * 1.1 && n > 1 ? clamp((A.f.r * 4 - ws.reduce((a, b) => a + b, 0)) / (n - 1), 0, L.size * 0.55) : 0;
  const tot = ws.reduce((a, b) => a + b, 0) + track * (n - 1);
  let cx = W / 2 - tot / 2;
  c.save(); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = col;
  chars.forEach((ch, j) => {
    const d = x - j * 0.045, w = ws[j];
    let dy = 0, al = 1, near = 1, sq = 0;
    if (dir > 0) {
      if (d <= 0) { cx += w + track; return; }
      const T1 = 0.34;
      if (d < T1) { const p = d / T1; dy = -(L.y + L.size * 0.3) * (1 - p * p); near = 0; }
      else { const q = d - T1; dy = -L.size * 0.07 * Math.abs(Math.sin(q * Math.PI / 0.2)) * Math.exp(-q * 7); near = 1 - Math.exp(-q * 9); sq = Math.exp(-q * 16); }
    } else {
      const q = Math.max(0, d); dy = H * 2.2 * q * q; al = 1 - ease(q / 0.42); near = 1 - ease(q / 0.15);
      if (al <= 0) { cx += w + track; return; }
    }
    c.save(); c.globalAlpha *= al;
    // 벽에서 떨어져 있을 땐 그림자가 멀고 흐림 → 박히면 가깝고 또렷
    c.shadowColor = `rgba(0,0,0,${(0.16 + 0.24 * near).toFixed(3)})`; c.shadowBlur = u * (0.05 - 0.032 * near);
    c.shadowOffsetX = u * (0.018 - 0.011 * near); c.shadowOffsetY = u * (0.05 - 0.036 * near);
    c.translate(cx + w / 2, L.y + dy); c.scale(1 + 0.035 * sq, 1 - 0.07 * sq); c.fillText(ch, -w / 2, 0);
    c.restore();
    cx += w + track;
  });
  c.restore();
}
add({
  id: 'backdrop', ko: '큰 낱말 뒤로', cat: 'type', depth: true, cue: true, thumbT: 2.6,
  desc: '굵은 낱말이 위에서 떨어져 사람 뒤 벽에 박혀요. 말을 시작하면 다음 낱말로 바뀌어요',
  fields: [
    { k: 'WORDS', ko: '낱말 (말할 때마다 다음)', v: ['질문', '생각', '대화', '성장'], list: true },
    { k: 'HOLD', ko: '한 낱말 최소 초', v: 1.4, num: [0.8, 6, 0.1] },
    { k: 'COLOR', ko: '글자 색', v: 'white', opts: [['white', '흰색'], ['point', '포인트']] },
    { k: 'FONT', ko: '글꼴', v: 'display', opts: [['display', '검은 고딕'], ['sans', '프리텐다드 굵게']] }
  ],
  draw(A) {
    const { ctx: c, W, H, F, P } = A;
    A.drawFrame();
    const words = A.list(F.WORDS), n = words.length;
    if (A.t <= 0 || !n) return;
    const k = ease(A.t / 0.6);
    c.fillStyle = `rgba(8,10,16,${(0.3 * k).toFixed(3)})`; c.fillRect(0, 0, W, H);
    const hold = clamp(+F.HOLD || 1.4, 0.8, 6), turns = [0];
    if (n > 1) {
      if (A.cues.length) { for (const q of A.cues) { if (q > A.t) break; if (q >= Math.max(1.1, turns[turns.length - 1] + hold)) turns.push(q); } }
      else { const g = Math.max(2.6, hold); for (let q = g; q <= A.t; q += g) turns.push(q); }   // 말 신호가 없으면 천천히 저절로
    }
    const i = turns.length - 1, lt = A.t - turns[i];
    const sans = F.FONT === 'sans', fam = sans ? SANS : DISPLAY, wt = sans ? 900 : 400;
    tyFontOk(sans ? '"Pretendard Variable"' : '"Black Han Sans"', words.join(''));
    const col = F.COLOR === 'point' ? mix(P, '#ffffff', 0.18) : '#f6f7f9';
    if (i > 0 && lt < 0.7) tyDrop(c, A, words[(i - 1) % n], fam, wt, col, -1, lt);
    tyDrop(c, A, words[i % n], fam, wt, col, 1, lt - (i ? 0.14 : 0.05));
    A.drawPerson();
  }
});

/* ---------- 2. 숫자 솟기 ---------- */
const tyParse = s => {
  const m = /^(.*?)(\d[\d,]*(?:\.\d+)?)(.*)$/.exec(String(s == null ? '' : s).trim());
  return m ? { pre: m[1].trim(), num: m[2], post: m[3].trim() } : { pre: '', num: '', post: String(s || '').trim() };
};
function tyNumber(c, A) {
  const { W, u, f, F, P } = A, m = u * 0.06, p = tyParse(F.NUM), lab = String(F.LABEL || '').trim();
  if (!p.num && !p.post) return;
  tyFontOk('"Instrument Serif"', '0123456789,.%'); tyFontOk('"Pretendard Variable"', lab + p.pre + p.post);
  const R = 100, sub = s => tyHangul(s) ? [SANS, 600, 0.3] : [LATIN_SERIF, 400, 0.48];
  font(c, R, 400, LATIN_SERIF);
  const digs = Array.from(p.num), adv = Math.max(...'0123456789'.split('').map(d => c.measureText(d).width));
  const dW = digs.map(ch => /\d/.test(ch) ? adv : c.measureText(ch).width), nb = tyBox(c, '0123456789'), asc = nb.a, dsc = Math.max(0, nb.d, /[,.]/.test(p.num) ? tyBox(c, ',').d : 0);
  const [pf, pw, ps] = sub(p.pre), [qf, qw, qs] = sub(p.post);
  font(c, R * ps, pw, pf); const preW = p.pre ? c.measureText(p.pre).width + R * 0.07 : 0;
  font(c, R * qs, qw, qf); const postW = p.post ? c.measureText(p.post).width + R * 0.07 : 0;
  const wPer = (dW.reduce((a, b) => a + b, 0) + preW + postW) / R, hPer = (asc + dsc) / R;
  const labH = u * 0.1, top = tyTop(f), vis = A.hasMask ? 0.84 : 1;
  // 머리 위에 넉넉하면 머리 뒤에서, 아니면(가로 화면) 머리 옆 벽에서 솟음
  const sTop = Math.min(u * 0.42, (W - m * 2) / wPer, (top - m - labH) / (hPer * vis));
  const right = W - f.x >= f.x, zx0 = right ? f.x + f.r * 1.2 : m, zx1 = right ? W - m : f.x - f.r * 1.2;
  const sSide = Math.min(u * 0.36, (zx1 - zx0) / wPer, (f.y + f.r * 0.3 - m - labH) / hPer);
  const side = sTop < u * 0.17 && sSide > sTop;
  const S = Math.max(u * 0.08, side ? sSide : sTop), sc = S / R, tw = wPer * S;
  let bx, by;
  if (side) { bx = right ? zx0 : zx1 - tw; by = f.y + f.r * 0.3 - dsc * sc; }
  else { bx = clamp(f.x - tw / 2, m, W - m - tw); by = top - hPer * S * vis + asc * sc; }
  const numTop0 = by - asc * sc; if (numTop0 - labH < m) by += m + labH - numTop0;
  const numTop = by - asc * sc;
  // 숫자: 아래 선 밑에서 솟아오르며 자리마다 굴러 오름
  const rise = ease((A.t - 0.28) / 0.8), dy = (1 - rise) * (asc + dsc) * sc * 1.08;
  c.save(); c.beginPath(); c.rect(0, 0, W, by + dsc * sc + u * 0.004); c.clip();
  const g = c.createLinearGradient(0, numTop + dy, 0, by + dy); g.addColorStop(0, '#ffffff'); g.addColorStop(1, 'rgba(236,239,245,.86)');
  c.fillStyle = g; c.textBaseline = 'alphabetic'; c.globalAlpha = 0.4 + 0.6 * rise;
  let x = bx;
  if (p.pre) { font(c, S * ps, pw, pf); c.textAlign = 'left'; c.fillText(p.pre, x, by + dy); x += preW * sc; }
  font(c, S, 400, LATIN_SERIF);
  let di = 0;
  digs.forEach((ch, j) => {
    const w = dW[j] * sc;
    if (/\d/.test(ch)) {
      const steps = +ch + Math.min(2, di) * 10, e = ease((A.t - 0.36 - di * 0.06) / (1.05 + 0.1 * di)), v = steps * e, lo = Math.floor(v), fr = v - lo;
      const step = (asc + dsc) * sc * 1.3, cx = x + w / 2;
      c.save(); c.beginPath(); c.rect(x - S * 0.02, by + dy - asc * sc * 1.12, w + S * 0.04, (asc + dsc) * sc * 1.24); c.clip();
      c.textAlign = 'center';
      c.fillText(String(lo % 10), cx, by + dy - fr * step);
      if (fr > 0.001) c.fillText(String((lo + 1) % 10), cx, by + dy - fr * step + step);
      c.restore();
      di++;
    } else { c.textAlign = 'left'; c.fillText(ch, x, by + dy); }
    x += w;
  });
  if (p.post) { font(c, S * qs, qw, qf); c.textAlign = 'left'; c.fillText(p.post, x + R * 0.07 * sc, by + dy); }
  c.restore();
  // 숫자 위: 작은 강조선 + 이름표
  const al = side ? (right ? 'left' : 'right') : 'center', ax = side ? (right ? bx : bx + tw) : bx + tw / 2;
  const ly = numTop - u * 0.036, ea = easeIO((A.t - 0.95) / 0.45);
  if (ea > 0) {
    const lw = u * 0.055 * ea, lx = al === 'left' ? ax : al === 'right' ? ax - lw : ax - lw / 2;
    c.fillStyle = mix(P, '#ffffff', 0.3); c.fillRect(lx, ly - u * 0.058, lw, Math.max(2, u * 0.006));
  }
  if (lab) {
    c.save(); c.globalAlpha = ease((A.t - 1.05) / 0.5);
    text(c, lab, ax, ly, { size: u * 0.036, weight: 600, color: 'rgba(255,255,255,.86)', align: al, max: side ? zx1 - zx0 : W - m * 2 });
    c.restore();
  }
}
add({
  id: 'numpop', ko: '숫자 솟기', cat: 'type', depth: true, thumbT: 3.2,
  desc: '화면이 살짝 물러나 둥근 틀이 되고, 큰 숫자가 머리 뒤에서 굴러 오르며 솟아요',
  fields: [
    { k: 'NUM', ko: '숫자', v: '1,240' },
    { k: 'LABEL', ko: '이름표', v: '이번 학기 질문 수 · 예시' }
  ],
  draw(A) {
    const { ctx: c, W, H, u } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const k = easeIO(A.t / 0.75), s = 1 - 0.12 * k, cw = W * s, ch = H * s, x0 = (W - cw) / 2, y0 = (H - ch) / 2, rad = u * 0.06 * k;
    c.fillStyle = '#0a0b0f'; c.fillRect(0, 0, W, H);
    c.save();
    rr(c, x0, y0, cw, ch, rad); c.clip();
    c.translate(W / 2, H / 2); c.scale(s, s); c.translate(-W / 2, -H / 2);
    A.drawFrame();
    c.fillStyle = `rgba(4,5,9,${(0.4 * k).toFixed(3)})`; c.fillRect(0, 0, W, H);
    tyNumber(c, A);
    A.drawPerson();
    c.restore();
    rr(c, x0 + 0.5, y0 + 0.5, cw - 1, ch - 1, rad); c.lineWidth = Math.max(1, u * 0.0015); c.strokeStyle = `rgba(255,255,255,${(0.1 * k).toFixed(3)})`; c.stroke();
  }
});

/* ---------- 3. LED 전광판 ---------- */
const TY_ROWS = 16;
// 글을 작은 판(높이 16칸)에 그려 켜질 점만 골라 둠
function tyLedText(s) {
  return tyKeep('ty|led|' + s + '|' + tyFontOk('"Pretendard Variable"', s), () => {
    const R = TY_ROWS, fs = 16, chars = Array.from(s), t = mk(8, R).getContext('2d');   // 획이 점 한 줄이 되게 보통 굵기
    font(t, fs, 400, SANS);
    const ref = tyBox(t, '한글가'), base = Math.round((R - (ref.a + ref.d)) / 2 + ref.a);
    const adv = chars.map(ch => ch === ' ' ? 5 : Math.ceil(t.measureText(ch).width) + 1);
    const tot = Math.max(1, adv.reduce((a, b) => a + b, 0)), cv = mk(tot, R), x = cv.getContext('2d');
    font(x, fs, 400, SANS); x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
    const ends = []; let px = 0;
    chars.forEach((ch, i) => { x.fillText(ch, px, base); px += adv[i]; ends.push(px); });
    const d = x.getImageData(0, 0, tot, R).data, on = new Uint8Array(tot * R);
    for (let i = 0; i < tot * R; i++) on[i] = d[i * 4 + 3] > 120 ? 1 : 0;
    return { s, tot, ends, on, chars, ok: tyFontOk('"Pretendard Variable"', s) };
  });
}
function tyLedLit(T, p) {   // 켜진 점 + 옅은 빛 번짐
  return tyKeep(`ty|ledlit|${T.s}|${T.ok}|${T.tot}|${p.toFixed(2)}`, () => {
    const R = TY_ROWS, pad = p * 2, w = T.tot * p + pad * 2, h = R * p + pad * 2, a = mk(w, h), x = a.getContext('2d');
    x.beginPath();
    for (let cx = 0; cx < T.tot; cx++) for (let r = 0; r < R; r++) if (T.on[r * T.tot + cx]) { const X = pad + (cx + 0.5) * p, Y = pad + (r + 0.5) * p; x.moveTo(X + p * 0.4, Y); x.arc(X, Y, p * 0.4, 0, Math.PI * 2); }
    x.fillStyle = '#f3f6ff'; x.fill();
    const b = mk(w, h), y = b.getContext('2d');
    y.filter = `blur(${(p * 1.3).toFixed(1)}px)`; y.globalAlpha = 0.7; y.drawImage(a, 0, 0); y.filter = 'none'; y.globalAlpha = 1; y.drawImage(a, 0, 0);
    return b;
  });
}
function tyLedGrid(cols, p) {   // 꺼진 점
  return tyKeep(`ty|ledgrid|${cols}|${p.toFixed(2)}`, () => {
    const R = TY_ROWS, g = mk(cols * p, R * p), x = g.getContext('2d');
    x.beginPath();
    for (let cx = 0; cx < cols; cx++) for (let r = 0; r < R; r++) { const X = (cx + 0.5) * p, Y = (r + 0.5) * p; x.moveTo(X + p * 0.33, Y); x.arc(X, Y, p * 0.33, 0, Math.PI * 2); }
    x.fillStyle = 'rgba(255,255,255,.07)'; x.fill();
    return g;
  });
}
add({
  id: 'led', ko: 'LED 전광판', cat: 'type', depth: true, thumbT: 3.2,
  desc: '불이 꺼지듯 어두워지고, 사람 뒤 점 전광판에 글자가 하나씩 켜져요. 글이 길면 천천히 흘러요',
  fields: [
    { k: 'TEXT', ko: '전광판 글', v: '오늘도 질문으로 시작해요' },
    { k: 'SPEED', ko: '흐르는 빠르기', v: 1, num: [0.3, 2.5, 0.1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const k = easeIO(A.t / 0.45);
    c.fillStyle = `rgba(3,4,7,${((A.hasMask ? 0.84 : 0.5) * k).toFixed(3)})`; c.fillRect(0, 0, W, H);
    const s = String(F.TEXT || '').replace(/\s+/g, ' ').trim();
    if (s) {
      const R = TY_ROWS, p = Math.max(2, Math.round(u * 0.0088 * 4) / 4), m = u * 0.04, padI = p * 1.4;
      const bh = R * p + padI * 2, under = f.y - f.r * (A.hasMask ? 1.5 : 1.6), right = W - f.x >= f.x;
      // 머리 위에 판이 들어가면 위 벽에 넓게, 아니면(가로 화면) 머리 옆 벽에
      const side = under - m < bh, bx = side ? (right ? f.x + f.r * 1.25 : m) : m, bw = side ? (right ? W - m - bx : f.x - f.r * 1.25 - m) : W - m * 2;
      const by = side ? clamp(f.y - f.r * 0.4 - bh / 2, m, H - m - bh) : Math.max(m, under - bh), cols = Math.max(8, Math.floor((bw - padI * 2) / p));
      const gx = bx + (bw - cols * p) / 2, gy = by + padI;
      const T = tyLedText(s), sp = tyLedLit(T, p), pad = p * 2;
      const fits = T.tot <= cols - 2, start = fits ? Math.floor((cols - T.tot) / 2) : 2;
      const on = []; let tt = 0.75; T.chars.forEach(ch => { on.push(tt); tt += ch === ' ' ? 0.04 : 0.085; });
      let last = T.chars.length - 1;
      if (!fits) { const j = T.ends.findIndex(e => start + e > cols); if (j >= 0) last = j; }
      const tS = on[last] + 1.1, lit = clamp((A.t - 0.75) / Math.max(0.3, on[last] - 0.75 + 0.1));
      // 판
      const ep = ease((A.t - 0.3) / 0.4);
      c.save(); c.globalAlpha *= ep;
      for (let i = 3; i >= 1; i--) { const g = u * 0.018 * i; rr(c, bx - g, by - g, bw + g * 2, bh + g * 2, u * 0.014 + g); c.fillStyle = `rgba(215,225,255,${(0.022 * lit).toFixed(4)})`; c.fill(); }   // 옅은 빛 번짐
      rr(c, bx, by, bw, bh, u * 0.014); c.fillStyle = 'rgba(11,12,16,.94)'; c.fill();
      c.lineWidth = Math.max(1, u * 0.0015); c.strokeStyle = 'rgba(255,255,255,.08)'; c.stroke();
      c.drawImage(tyLedGrid(cols, p), gx, gy);
      c.restore();
      // 켜진 글자
      c.save(); c.beginPath(); c.rect(gx, gy - p * 0.6, cols * p, R * p + p * 1.2); c.clip();
      const X0 = gx + start * p - pad, Y = gy - pad;
      if (!fits && A.t >= tS) {
        const loop = T.tot + Math.max(16, Math.round(cols * 0.3)), off = Math.floor((A.t - tS) * 9 * clamp(+F.SPEED || 1, 0.3, 2.5)) % loop;
        c.drawImage(sp, X0 - off * p, Y); c.drawImage(sp, X0 + (loop - off) * p, Y);
      } else {
        let full = -1; for (let i = 0; i < on.length; i++) { if (A.t >= on[i] + 0.07) full = i; else break; }
        if (full >= 0) { c.save(); c.beginPath(); c.rect(X0, Y, pad + T.ends[full] * p, sp.height); c.clip(); c.drawImage(sp, X0, Y); c.restore(); }
        const nx = full + 1;
        if (nx < on.length && A.t > on[nx]) {
          const s0 = nx ? T.ends[nx - 1] : 0;
          c.save(); c.globalAlpha *= clamp((A.t - on[nx]) / 0.07);
          c.beginPath(); c.rect(X0 + pad + s0 * p, Y, (T.ends[nx] - s0) * p, sp.height); c.clip(); c.drawImage(sp, X0, Y); c.restore();
        }
      }
      c.restore();
    }
    A.drawPerson({ alpha: 1 - 0.1 * k });   // 어두워진 판 위에 살짝 비쳐 사람도 조금 어둑하게
  }
});

/* ---------- 4. 크게 쓰고 긋기 ---------- */
add({
  id: 'strike', ko: '크게 쓰고 긋기', cat: 'type', depth: true, thumbT: 3.2,
  desc: '아주 큰 명조 낱말에 빨간 줄이 그어지고, 새 낱말이 그 자리를 이어받아요',
  fields: [
    { k: 'WORD', ko: '지울 낱말', v: '정답' },
    { k: 'NEW', ko: '새 낱말', v: '질문' }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const k = ease(A.t / 0.6);
    c.fillStyle = `rgba(17,27,54,${(0.86 * k).toFixed(3)})`; c.fillRect(0, 0, W, H);
    const w1 = String(F.WORD || '').trim(), w2 = String(F.NEW || '').trim();
    if (w1) {
      tyFontOk('"Noto Serif KR"', w1 + w2);
      const m = u * 0.045, top = tyTop(f), vis = A.hasMask ? 0.76 : 1, R = 100, gap = u * 0.035;
      font(c, R, 900, SERIF); const b1 = tyBox(c, w1), b2 = tyBox(c, w2 || w1);
      const h1 = (b1.a + b1.d) / R, h2 = (b2.a + b2.d) / R;
      // 쌓기: 지울 낱말이 머리 위에 크게 → 위로 비켜나고 새 낱말이 그 자리에
      let s1 = Math.min(u * 0.34, (W - m * 2) / b1.w * R), s2 = w2 ? Math.min(u * 0.28, (W - m * 2) / b2.w * R) : 0;
      const g0 = w2 ? gap : 0, need = s1 * h1 + s2 * h2 * vis, room = top - m - g0;
      if (need > room) { const q = Math.max(0.05, room / need); s1 *= q; s2 *= q; }
      // 나란히 (가로 화면): 지울 낱말은 머리 왼쪽, 새 낱말은 오른쪽
      const zl = f.x - f.r * 1.15 - m, zr = W - m - f.x - f.r * 1.15, zh = f.y + f.r * 0.5 - m;
      const sp = Math.min(u * 0.32, zl / b1.w * R, zh / h1, w2 ? Math.min(zr / b2.w * R, zh / h2) : 9e9);
      const pair = sp > u * 0.1 && sp > Math.min(s1, w2 ? s2 : s1) * 1.15;
      let S1, S2, x1, y1, x2, y2, al1, al2;
      if (pair) {
        S1 = S2 = sp; const sc = sp / R, yc = Math.max(m + Math.max(b1.a, b2.a) * sc, f.y - f.r * 0.45 + (Math.max(b1.a, b2.a) - Math.max(b1.d, b2.d)) / 2 * sc);
        x1 = f.x - f.r * 1.15; y1 = yc; al1 = 'right'; x2 = f.x + f.r * 1.15; y2 = yc; al2 = 'left';
      } else {
        S1 = s1; S2 = s2; const sc1 = s1 / R, sc2 = s2 / R, newTop = top - h2 * s2 * vis;
        const yB = Math.max(m + b1.a * sc1, top - h1 * s1 * vis + b1.a * sc1), yA = newTop - g0 - b1.d * sc1;
        y1 = w2 ? lerp(yB, Math.min(yB, yA), easeIO((A.t - 1.45) / 0.65)) : yB;
        x1 = W / 2; al1 = 'center'; x2 = W / 2; y2 = newTop + b2.a * sc2; al2 = 'center';
      }
      // 지울 낱말
      const e1 = ease(A.t / 0.55), dim = 1 - 0.6 * ease((A.t - 1.2) / 0.4), z1 = 1 + 0.06 * (1 - e1);
      font(c, S1, 900, SERIF); const ww1 = c.measureText(w1).width, sc1 = S1 / R;
      const L = al1 === 'center' ? x1 - ww1 / 2 : al1 === 'right' ? x1 - ww1 : x1, mid = y1 - (b1.a - b1.d) / 2 * sc1;
      c.save(); c.translate(L + ww1 / 2, mid); c.scale(z1, z1); c.translate(-(L + ww1 / 2), -mid);
      c.globalAlpha = e1 * dim; c.fillStyle = '#f4f6fb'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText(w1, L, y1);
      c.restore();
      // 빨간 줄: 왼→오
      const es = easeIO((A.t - 0.7) / 0.42);
      if (es > 0) {
        const x0 = L - S1 * 0.07, len = ww1 + S1 * 0.14, th = Math.max(3, S1 * 0.075);
        c.save(); c.translate(x0, mid + S1 * 0.02); c.rotate(-0.035); c.fillStyle = '#ee3b3b'; c.fillRect(0, -th / 2, len * es, th); c.restore();
      }
      // 새 낱말
      const e2 = ease((A.t - (pair ? 1.35 : 1.75)) / 0.55);
      if (w2 && e2 > 0) {
        font(c, S2, 900, SERIF); const ww2 = c.measureText(w2).width, sc2 = S2 / R, L2 = al2 === 'center' ? x2 - ww2 / 2 : x2, mid2 = y2 - (b2.a - b2.d) / 2 * sc2, z2 = 1 + 0.05 * (1 - e2);
        c.save(); c.globalAlpha = e2; c.translate(L2 + ww2 / 2, mid2); c.scale(z2, z2); c.translate(-(L2 + ww2 / 2), -mid2 + (1 - e2) * S2 * 0.05);
        c.fillStyle = '#ffffff'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText(w2, L2, y2);
        c.restore();
      }
    }
    A.drawPerson();
  }
});

/* ---------- 5. 크레용 쓰기 ---------- */
// 낱말 너비를 한 번 재 두고, 줄 나눔(1~3줄) 가운데 가장 크게 들어가는 것을 고름 → 얼굴이 조금 움직여도 크기가 튀지 않음
function tyMeasureWords(c, s) {
  return tyKeep('ty|cw|' + s + '|' + tyFontOk('"Nanum Pen Script"', s), () => {
    font(c, 100, 400, HAND);
    const ws = s.split(/\s+/).filter(Boolean), b = tyBox(c, s.replace(/\s+/g, ''));
    return { ws, w: ws.map(x => c.measureText(x).width), sp: c.measureText(' ').width, a: b.a, d: b.d };
  });
}
function tyBreaks(M, zw, zh, maxS, maxLines) {
  const n = M.ws.length, lh = 1.0, gh = (M.a + M.d) / 100, ul = 0.3;
  const lineW = (i, j) => { let s = 0; for (let q = i; q < j; q++) s += M.w[q] + (q > i ? M.sp : 0); return s / 100; };
  let best = null;
  const tryCuts = cuts => {
    const segs = [], b = [0, ...cuts, n];
    for (let i = 0; i < b.length - 1; i++) segs.push([b[i], b[i + 1]]);
    const mw = Math.max(...segs.map(([i, j]) => lineW(i, j))), hh = gh + lh * (segs.length - 1) + ul;
    const S = Math.min(maxS, zw / mw, zh / hh);
    if (!best || S > best.S * (segs.length > best.lines.length ? 1.22 : 1.02)) best = { S, lines: segs.map(([i, j]) => M.ws.slice(i, j).join(' ')), mw, hh };
  };
  tryCuts([]);
  if (maxLines >= 2) for (let a = 1; a < n; a++) tryCuts([a]);
  if (maxLines >= 3 && n <= 9) for (let a = 1; a < n; a++) for (let b = a + 1; b < n; b++) tryCuts([a, b]);
  return best;
}
function tyCrayonText(s, S, col) {   // 결이 있는 손글씨 한 줄 (CACHE)
  return tyKeep(`ty|cray|${s}|${S.toFixed(1)}|${col}|${tyFontOk('"Nanum Pen Script"', s)}`, () => {
    const t = mk(8, 8).getContext('2d'); font(t, S, 400, HAND); const b = tyBox(t, s), pad = S * 0.12;
    const cv = mk(b.w + pad * 2, b.a + b.d + pad * 2), x = cv.getContext('2d'), X = pad, Y = pad + b.a;
    font(x, S, 400, HAND); x.textBaseline = 'alphabetic'; x.fillStyle = col; x.strokeStyle = col; x.lineJoin = 'round'; x.lineCap = 'round';
    x.globalAlpha = 0.5; x.lineWidth = S * 0.02; x.strokeText(s, X + S * 0.009, Y - S * 0.007);
    x.globalAlpha = 1; x.lineWidth = S * 0.026; x.strokeText(s, X, Y); x.fillText(s, X, Y);
    x.globalCompositeOperation = 'destination-out'; x.globalAlpha = 0.6; x.fillStyle = x.createPattern(tyGrain(), 'repeat'); x.fillRect(0, 0, cv.width, cv.height);
    return { cv, pad, a: b.a, w: b.w };
  });
}
function tyCrayonLine(len, S, col) {   // 크레용 밑줄
  return tyKeep(`ty|crayu|${Math.round(len)}|${S.toFixed(1)}|${col}`, () => {
    const th = S * 0.075, pad = th * 1.4, h = S * 0.14 + pad * 2, cv = mk(len + pad * 2, h), x = cv.getContext('2d'), y = h / 2;
    x.strokeStyle = col; x.lineCap = 'round';
    const path = (o, a) => { x.beginPath(); x.moveTo(pad, y + S * 0.025 + o); x.bezierCurveTo(pad + len * 0.3, y - S * 0.02 + o, pad + len * 0.62, y + S * 0.03 + o, pad + len, y - S * 0.035 + o * a); };
    x.lineWidth = th; path(0, 1); x.stroke();
    x.globalAlpha = 0.45; x.lineWidth = th * 0.6; path(th * 0.35, -1); x.stroke();
    x.globalCompositeOperation = 'destination-out'; x.globalAlpha = 0.6; x.fillStyle = x.createPattern(tyGrain(), 'repeat'); x.fillRect(0, 0, cv.width, cv.height);
    return { cv, pad };
  });
}
add({
  id: 'crayon', ko: '크레용 쓰기', cat: 'type', depth: true, thumbT: 3.2,
  desc: '뒤 벽이 부드럽게 흐려지고, 손글씨가 왼쪽부터 써지듯 나타난 뒤 크레용 밑줄이 그어져요',
  fields: [
    { k: 'WORD', ko: '손글씨', v: '참 잘했어요' },
    { k: 'COLOR', ko: '크레용 색', v: 'crimson', opts: [['crimson', '크림슨'], ['point', '포인트']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const k = ease(A.t / 0.7);
    // 뒤 벽: 흐리고 밝게 (사람은 또렷하게 다시 그림)
    const bw0 = A.blur.width, bh0 = A.blur.height, fb = tyKeep(`ty|crbg|${bw0}|${bh0}`, () => mk(bw0, bh0)), fx = fb.getContext('2d');
    fx.globalCompositeOperation = 'source-over'; fx.globalAlpha = 1; fx.drawImage(A.blur, 0, 0);
    fx.globalCompositeOperation = 'saturation'; fx.globalAlpha = 0.7; fx.fillStyle = '#808080'; fx.fillRect(0, 0, bw0, bh0);   // 바랜 듯 색을 뺌
    fx.globalCompositeOperation = 'source-over'; fx.globalAlpha = 0.52; fx.fillStyle = '#f6f7fa'; fx.fillRect(0, 0, bw0, bh0);
    c.save(); c.globalAlpha = k; c.drawImage(fb, 0, 0, W, H); c.restore();
    const s = String(F.WORD || '').replace(/\s+/g, ' ').trim();
    if (s) {
      const col = F.COLOR === 'point' ? P : '#c8102e', m = u * 0.05, top = tyTop(f), M = tyMeasureWords(c, s);
      const right = W - f.x >= f.x, zx0 = right ? f.x + f.r * 1.2 : m, zx1 = right ? W - m : f.x - f.r * 1.2;
      const tb = tyBreaks(M, W - m * 2, top - m + (A.hasMask ? u * 0.02 : 0), u * 0.3, 2);
      const sb = tyBreaks(M, zx1 - zx0, f.y + f.r * 0.6 - m, u * 0.26, 3);
      const side = sb && (!tb || sb.S > tb.S * 1.25);
      const B = side ? sb : tb, S = Math.max(u * 0.06, Math.round(B.S / (u * 0.005)) * u * 0.005), gh = (M.a + M.d) / 100 * S;
      const bw = B.mw * S, bh = B.hh * S;
      const bx = side ? (right ? zx0 : zx1 - bw) : W / 2 - bw / 2;
      const byTop = side ? clamp(f.y - f.r * 0.5 - bh / 2, m, H - m - bh) : Math.max(m, top + (A.hasMask ? u * 0.02 : 0) - bh);
      const lines = B.lines.map((ln, i) => tyCrayonText(ln, S, col));
      const tot = lines.reduce((a, L) => a + L.w, 0), nch = s.replace(/\s/g, '').length;
      const dur = clamp(nch * 0.16, 0.7, 2.4), pr = clamp((A.t - 0.35) / dur) * tot;
      c.save(); c.translate(bx + bw / 2, byTop + bh / 2); c.rotate(-0.04); c.translate(-(bx + bw / 2), -(byTop + bh / 2));
      let acc = 0, lastX = bx, lastW = 0, lastY = byTop;
      lines.forEach((L, i) => {
        const lx = bx + (B.lines.length > 1 ? 0 : (bw - L.w) / 2), base = byTop + (M.a / 100) * S + i * S * 1.0, rw = clamp(pr - acc, 0, L.w);
        acc += L.w; lastX = lx; lastW = L.w; lastY = base;
        if (rw <= 0) return;
        const done = rw >= L.w - 0.5, ex = lx + rw, y0 = base - L.a - L.pad, y1 = y0 + L.cv.height;
        c.save(); c.beginPath(); c.moveTo(lx - L.pad, y0);
        if (done) c.lineTo(lx + L.w + L.pad * 2, y0), c.lineTo(lx + L.w + L.pad * 2, y1);
        else for (let j = 0; j <= 8; j++) c.lineTo(ex + (rnd(j + i * 17 + 3) - 0.5) * S * 0.09 + (j / 8 - 0.5) * S * 0.06, y0 + (y1 - y0) * j / 8);
        c.lineTo(lx - L.pad, y1); c.closePath(); c.clip();
        c.drawImage(L.cv, lx - L.pad, base - L.a - L.pad);
        c.restore();
      });
      // 다 쓰면 밑줄
      const eu = easeIO((A.t - 0.35 - dur - 0.15) / 0.45);
      if (eu > 0) {
        const len = lastW + S * 0.16, U = tyCrayonLine(len, S, col), ux = lastX - S * 0.08 - U.pad, uy = lastY + gh * 0.12 + S * 0.06 - U.cv.height / 2;
        c.save(); c.beginPath(); c.rect(ux, uy, U.pad + len * eu + U.pad * (eu > 0.98 ? 1 : 0.3), U.cv.height); c.clip(); c.drawImage(U.cv, ux, uy); c.restore();
      }
      c.restore();
    }
    A.drawPerson();
  }
});

/* ---------- 6. 빨간 콜라주 ---------- */
function tyRedWord(c, A, word, k) {
  const { W, H, u, f } = A, m = u * 0.04, R = 100, chars = Array.from(word), n = chars.length;
  font(c, R, 900, SANS);
  const ws = chars.map(ch => c.measureText(ch).width), kern = -0.045 * R, b = tyBox(c, word);
  const widthOf = (i, j) => { let s = 0; for (let q = i; q < j; q++) s += ws[q] + (q > i ? kern : 0); return s; };
  const gh = (b.a + b.d) / R, e = ease((A.t - 0.1) / 0.4), z = 1 + 0.1 * (1 - e);
  const put = (i, j, S, x, y, rot, align) => {   // 글자 i..j-1 을 (x, 바닥선 y)에
    const sc = S / R, w = widthOf(i, j) * sc, L = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, cy = y - (b.a - b.d) / 2 * sc;
    c.save(); c.globalAlpha *= e; c.translate(L + w / 2, cy); c.rotate(rot); c.scale(z, z); c.translate(-(L + w / 2), -cy);
    font(c, S, 900, SANS); c.fillStyle = '#c8102e'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    let px = L; for (let q = i; q < j; q++) { c.fillText(chars[q], px, y); px += (ws[q] + kern) * sc; }
    c.restore();
  };
  if (W > H * 1.1 && n > 1) {
    // 가로 화면: 낱말을 둘로 갈라 머리 양옆에
    let h = Math.ceil(n / 2), h2 = h;
    const sps = chars.map((ch, i) => ch === ' ' ? i : -1).filter(i => i > 0);
    if (sps.length) { h = sps.reduce((a, b) => Math.abs(b - n / 2) < Math.abs(a - n / 2) ? b : a); h2 = h + 1; }   // 띄어쓰기가 있으면 거기서 가름
    const zl = f.x - f.r * 1.2 - m, zr = W - m - f.x - f.r * 1.2;
    const S = Math.min(u * 0.46, zl / widthOf(0, h) * R, zr / widthOf(h2, n) * R, (f.y + f.r * 0.6 - m) / gh);
    const y = Math.max(m + b.a * S / R, f.y - f.r * 0.35 + (b.a - b.d) / 2 * S / R);
    put(0, h, S, f.x - f.r * 1.2, y, -0.03, 'right'); put(h2, n, S, f.x + f.r * 1.2, y, 0.02, 'left');
  } else {
    const top = tyTop(f), vis = A.hasMask ? 0.55 : 1;
    let S = Math.min(u * 0.44, (W - m * 2) / widthOf(0, n) * R);
    if (gh * S * vis > top - m) S = Math.max(u * 0.12, (top - m) / (gh * vis));
    put(0, n, S, W / 2, Math.max(m + b.a * S / R, top - gh * S * vis + b.a * S / R), -0.03, 'center');
  }
}
add({
  id: 'redcol', ko: '빨간 콜라주', cat: 'type', depth: true, cue: true, thumbT: 5,
  desc: '사람은 흑백 오림, 뒤에는 큰 빨간 낱말. 말을 시작할 때마다 짧은 줄이 하나씩 쿵 붙어요',
  fields: [
    { k: 'WORD', ko: '빨간 낱말', v: '배움' },
    { k: 'LINES', ko: '세 줄 (말할 때마다 하나)', v: ['정답보다 질문', '속도보다 방향', '혼자보다 함께'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F } = A;
    if (A.t <= 0) { A.drawFrame(); return; }
    const k = ease(A.t / 0.5);
    if (A.hasMask) {
      A.drawFrame();
      const paper = tyKeep(`ty|paper|${W}|${H}`, () => {   // 옅은 쿨그레이 종이 (한 번만 그림)
        const pc = mk(W, H), x = pc.getContext('2d'), g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#f3f4f6'); g.addColorStop(1, '#e1e2e7');
        x.fillStyle = g; x.fillRect(0, 0, W, H); x.globalAlpha = 0.06; x.fillStyle = x.createPattern(tyGrain(), 'repeat'); x.fillRect(0, 0, W, H);
        return pc;
      });
      c.save(); c.globalAlpha = k; c.drawImage(paper, 0, 0); c.restore();
    } else A.drawFrame({ filter: `grayscale(${k.toFixed(3)})` });
    const word = String(F.WORD || '').trim();
    tyFontOk('"Pretendard Variable"', word + A.list(F.LINES).join(''));
    if (word) { c.save(); if (!A.hasMask) c.globalAlpha = 0.5; tyRedWord(c, A, word, k); c.restore(); }
    if (A.hasMask) {
      // 오려 붙인 사람: 얇은 흰 테두리 + 종이 그림자
      const ew = Math.round(W / 2), eh = Math.round(H / 2), sw = Math.max(8, Math.round(W / 8)), sh = Math.max(8, Math.round(H / 8));
      const B = tyKeep(`ty|rccut|${W}|${H}`, () => ({ e: mk(ew, eh), s: mk(sw, sh) })), ex = B.e.getContext('2d'), sx = B.s.getContext('2d'), d = u * 0.0055 / 2;
      ex.globalCompositeOperation = 'source-over'; ex.clearRect(0, 0, ew, eh);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ex.drawImage(A.mask, Math.cos(a) * d, Math.sin(a) * d, ew, eh); }
      ex.globalCompositeOperation = 'source-in'; ex.fillStyle = '#ffffff'; ex.fillRect(0, 0, ew, eh);
      sx.globalCompositeOperation = 'source-over'; sx.clearRect(0, 0, sw, sh); sx.filter = `blur(${Math.max(1, u * 0.028 / 8).toFixed(1)}px)`; sx.drawImage(A.mask, 0, 0, sw, sh); sx.filter = 'none';
      sx.globalCompositeOperation = 'source-in'; sx.fillStyle = '#12121a'; sx.fillRect(0, 0, sw, sh);
      c.save(); c.globalAlpha = 0.3 * k; c.drawImage(B.s, u * 0.006, u * 0.012, W, H); c.globalAlpha = k; c.drawImage(B.e, 0, 0, W, H); c.restore();   // 종이 그림자 · 흰 오림 테두리
      A.drawPerson({ filter: `grayscale(${k.toFixed(3)}) contrast(${(1 + 0.12 * k).toFixed(3)})` });
    }
    // 앞: 짧은 세 줄이 말 시작마다 하나씩
    const L = A.list(F.LINES).slice(0, 3), n = L.length;
    if (!n) return;
    const ck = A.checks(n), fs = u * 0.058, bh = fs * 1.68, padX = fs * 0.55, step = bh * 1.26, m = u * 0.045;
    const wide = W > H * 1.1, right = W - f.x >= f.x;
    let zx0 = m, zx1 = W - m, y0 = f.y + f.r * 1.7 + bh / 2;
    if (wide) { zx0 = right ? f.x + f.r * 1.3 : m; zx1 = right ? W - m : f.x - f.r * 1.3; y0 = f.y + f.r * 0.6 + bh / 2; }
    y0 = Math.max(f.y + f.r * (wide ? 0.6 : 1.38) + bh / 2, Math.min(y0, H - m - bh / 2 - (n - 1) * step));
    const rot = [-0.035, 0.026, -0.018], zw = zx1 - zx0;
    font(c, fs, 800);
    L.forEach((s, i) => {
      const e = A.t - ck[i];
      if (e <= 0) return;
      const w = Math.min(c.measureText(s).width + padX * 2, zw), off = (i % 2 ? 1 : 0) * Math.max(0, zw - w) * 0.85 + (i === 2 ? Math.min(u * 0.05, Math.max(0, zw - w) * 0.3) : 0);
      const cx = zx0 + off + w / 2, cy = y0 + i * step, dark = i % 2 === 0;
      const lift = 1 - ease(e / 0.18), z = 1 + 0.3 * (1 - ease(e / 0.15));
      c.save(); c.globalAlpha = clamp(e / 0.07); c.translate(cx, cy); c.rotate(rot[i]); c.scale(z, z);
      c.shadowColor = `rgba(0,0,0,${(0.2 + 0.12 * lift).toFixed(3)})`; c.shadowBlur = u * (0.012 + 0.03 * lift); c.shadowOffsetY = u * (0.006 + 0.02 * lift);
      c.fillStyle = dark ? '#111114' : '#ffffff'; c.fillRect(-w / 2, -bh / 2, w, bh);
      c.shadowColor = 'transparent';
      if (dark) { const e2 = Math.max(1, u * 0.0035); c.lineWidth = e2; c.strokeStyle = '#ffffff'; c.strokeRect(-w / 2 + e2 / 2, -bh / 2 + e2 / 2, w - e2, bh - e2); }   // 오린 종이 가장자리
      text(c, s, 0, fs * 0.04, { size: fs, weight: 800, color: dark ? '#ffffff' : '#111114', align: 'center', base: 'middle', max: w - padX * 2 });
      c.restore();
      font(c, fs, 800);
    });
  }
});
}

/* ==== fx_type2.js ==== */
/* 사람 뒤 글자 2: 잡지 표지 · 윤곽선 · 뒤 빛 · 글자 벽 · 큰 따옴표 (사람을 글자·선·빛으로 감싸요) */
{
// 목소리 크기를 0.4초쯤 고르게 (숨쉬듯 움직이게)
const t2Amp = A => { let s = 0; for (let i = 0; i < 8; i++) s += A.ampAt(A.t - i * 0.05); return s / 8; };
// 작은 사람 마스크를 한 색으로 칠하고 흐리게 한 판 (빛무리용). 프레임마다 한 번만 다시 그림
const t2Glow = (A, col, bl) => {
  const m = A.mask, key = `t2g|${m.width}x${m.height}|${col}|${bl}`;
  let g = CACHE.get(key);
  if (!g) { g = mk(m.width, m.height); CACHE.set(key, g); }
  if (g._t !== A.T || g._m !== m) {
    const x = g.getContext('2d');
    x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, g.width, g.height);
    x.filter = bl > 0 ? `blur(${bl}px)` : 'none'; x.drawImage(m, 0, 0); x.filter = 'none';
    x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, g.width, g.height);
    x.globalCompositeOperation = 'source-over';
    g._t = A.T; g._m = m;
  }
  return g;
};
// 글자 벽 한 줄: 낱말 · 점 · 낱말 … 을 한 번 그려 두고 밀어서 씀
const t2Strip = (c, word, size, style, col, W, ready) => {
  const key = ['t2s', word, size, style, col, W, ready ? 1 : 0].join('|');   // 글꼴이 늦게 오면 다시 그리게
  let s = CACHE.get(key);
  if (s) return s;
  font(c, size, 900);
  const ww = c.measureText(word).width, gap = size * 0.34, uw = Math.round(ww + gap * 2), n = Math.ceil(W / uw) + 1, h = Math.ceil(size * 1.3);
  s = mk(n * uw, h); s.uw = uw;
  const x = s.getContext('2d');
  font(x, size, 900); x.textAlign = 'left'; x.textBaseline = 'middle';
  for (let i = 0; i < n; i++) {
    const px = i * uw;
    if (style === 'line') { x.lineWidth = Math.max(1, size * 0.018); x.lineJoin = 'round'; x.strokeStyle = col; x.strokeText(word, px, h * 0.52); }
    else { x.fillStyle = col; x.fillText(word, px, h * 0.52); }
    dot(x, px + ww + gap, h * 0.5, size * 0.045, col);
  }
  CACHE.set(key, s);
  return s;
};
const t2Latin = s => /^[\x20-\x7e]+$/.test(s);

add({
  id: 'cover', cat: 'type', ko: '잡지 표지', desc: '큰 제호는 머리 뒤에, 표지 기사와 바코드는 앞에 놓여 잡지 표지가 돼요', depth: true, thumbT: 2.6,
  fields: [
    { k: 'MAST', ko: '제호', v: 'QUOKA' },
    { k: 'TAG', ko: '제호 위 한 줄', v: '선생님이 함께 만드는 수업 잡지' },
    { k: 'LINES', ko: '표지 기사 (| 뒤는 작은 줄)', v: ['질문이 자라는 교실|6학년 프로젝트 수업 한 학기 기록', 'AI와 함께 쓰는 성찰 일기|쿼카연구회 실천 사례', '모둠 토론, 3분이면 충분해요', '겨울방학 연수 미리 보기'], list: true },
    { k: 'ISSUE', ko: '호수', v: '2026 겨울호 · 예시' },
    { k: 'COLOR', ko: '제호 색', v: 'white', opts: [['white', '흰색'], ['point', '포인트'], ['ink', '먹색']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A, wide = W > H, m = u * 0.055;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const k = ease(A.t / 0.8), sh = 'rgba(0,0,0,.32)';
    // 위쪽만 살짝 어둡게 (사람 뒤). 먹색 제호면 반대로 살짝 밝게
    const wash = F.COLOR === 'ink' ? '255,255,255' : '8,10,18';
    let g = c.createLinearGradient(0, 0, 0, H * 0.55);
    g.addColorStop(0, `rgba(${wash},${0.36 * k})`); g.addColorStop(1, `rgba(${wash},0)`);
    c.fillStyle = g; c.fillRect(0, 0, W, H * 0.55);
    // 제호 (사람 뒤)
    const mast = String(F.MAST || '').trim(), latin = t2Latin(mast), fam = latin ? LATIN_SERIF : SERIF, wt = latin ? 400 : 900;
    const mcol = F.COLOR === 'point' ? P : F.COLOR === 'ink' ? '#16181d' : '#ffffff';
    const tagH = F.TAG ? u * 0.052 : 0;
    let mastBot = m + tagH;
    if (mast) {
      let size = fitSize(c, mast, W - m * 2, u * (wide ? 0.62 : 0.5), wt, fam);
      let mt = c.measureText(mast), cap = mt.actualBoundingBoxAscent || size * 0.7;
      const capMax = wide ? H * 0.26 : H * 0.16;
      if (cap > capMax) { size *= capMax / cap; font(c, size, wt, fam); mt = c.measureText(mast); cap = mt.actualBoundingBoxAscent || size * 0.7; }
      const desc = mt.actualBoundingBoxDescent || 0, minTop = m + tagH;
      const top = clamp(f.y - f.r * 1.7 - cap * 0.68, minTop, Math.max(minTop, H * (wide ? 0.08 : 0.28)));
      const base = top + cap;
      mastBot = base + desc;
      if (F.TAG) {
        const e = ease((A.t - 0.45) / 0.6);
        c.save(); c.globalAlpha = e; c.letterSpacing = (u * 0.004).toFixed(1) + 'px';
        c.shadowColor = sh; c.shadowBlur = u * 0.012;
        text(c, F.TAG, W / 2, top - u * 0.026, { size: u * 0.024, weight: 600, color: F.COLOR === 'ink' ? '#16181d' : 'rgba(255,255,255,.92)', align: 'center', max: W - m * 2 });
        c.letterSpacing = '0px'; c.restore();
      }
      const chars = Array.from(mast), ws = chars.map(ch => c.measureText(ch).width), tot = ws.reduce((a, b) => a + b, 0);
      let x = W / 2 - tot / 2;
      c.save();
      c.beginPath(); c.rect(0, top - cap * 0.4, W, cap * 1.4 + desc + u * 0.01); c.clip();   // 낱자가 밑줄 아래에서 솟아오름
      c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = mcol;
      c.shadowColor = F.COLOR === 'ink' ? 'rgba(255,255,255,.25)' : sh; c.shadowBlur = u * 0.024; c.shadowOffsetY = u * 0.004;
      chars.forEach((ch, i) => {
        const e = easeIO((A.t - 0.12 - i * 0.06) / 0.75);
        if (e > 0) c.fillText(ch, x, base + (1 - e) * (cap + desc + u * 0.01));
        x += ws[i];
      });
      c.restore();
    }
    // 표지 기사가 옆 단에 들어가면 그쪽 바탕을 살짝 어둡게 (사람 뒤)
    const sideL = f.x - f.r * 1.45 - m, sideR = W - m - (f.x + f.r * 1.45), side = Math.max(sideL, sideR) >= u * 0.34, right = side && sideR > sideL * 1.2;
    if (side && A.list(F.LINES).length) {
      const R = u * 0.85, cy = (mastBot + H) / 2, sy = Math.max(0.4, (H - mastBot) / 2 / R * 1.1);
      c.save(); c.translate(right ? W : 0, cy); c.scale(1, sy);
      g = c.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, `rgba(8,10,18,${0.32 * k})`); g.addColorStop(0.6, `rgba(8,10,18,${0.16 * k})`); g.addColorStop(1, 'rgba(8,10,18,0)');
      c.fillStyle = g; c.fillRect(-R, -R, R * 2, R * 2); c.restore();
    }
    A.drawPerson();
    // 아래쪽 어둡게 (사람 앞: 표지 기사가 옷 위에서도 읽히게, 얼굴 아래부터)
    const gy = Math.max(H * 0.45, f.y + f.r * 1.2);
    if (gy < H) {
      g = c.createLinearGradient(0, gy, 0, H);
      g.addColorStop(0, 'rgba(8,10,18,0)'); g.addColorStop(1, `rgba(8,10,18,${0.5 * k})`);
      c.fillStyle = g; c.fillRect(0, gy, W, H - gy);
    }
    // 아래 줄: 호수 · 날짜 · 바코드
    const bh = u * 0.082, bTop = H - m - bh;
    {
      const e = ease((A.t - 0.85) / 0.6);
      if (e > 0) {
        c.save(); c.globalAlpha = e;
        c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(m, bTop - u * 0.022, (W - m * 2) * ease((A.t - 0.85) / 0.9), Math.max(1, u * 0.0016));
        c.shadowColor = sh; c.shadowBlur = u * 0.012;
        text(c, F.ISSUE, m, bTop + bh * 0.42, { size: u * 0.029, weight: 700, color: '#ffffff', max: W * 0.5 });
        text(c, today(), m, bTop + bh * 0.9, { size: u * 0.021, weight: 500, color: 'rgba(255,255,255,.8)', max: W * 0.5 });
        c.restore();
        const bw = u * 0.17, bx = W - m - bw;
        c.save(); c.globalAlpha = e;
        c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = u * 0.016;
        rr(c, bx, bTop, bw, bh, u * 0.006); c.fillStyle = '#ffffff'; c.fill();
        c.restore();
        c.save(); c.globalAlpha = e;
        const p = u * 0.011, barH = bh - p * 2 - u * 0.016, unit = Math.max(1, u * 0.0017);
        let xx = bx + p, j = 0;
        const reveal = ease((A.t - 1) / 0.7);
        c.fillStyle = '#16181d';
        while (xx < bx + bw - p - unit * 3) {
          const wB = unit * (1 + Math.floor(rnd(j * 2 + 7) * 3)), wG = unit * (1 + Math.floor(rnd(j * 2 + 8) * 2.4));
          if ((xx - bx) / bw <= reveal) c.fillRect(xx, bTop + p, Math.min(wB, bx + bw - p - xx), barH);
          xx += wB + wG; j++;
        }
        text(c, '9 772026 120017', bx + bw / 2, bTop + bh - p * 0.75, { size: u * 0.0125, weight: 500, color: '#16181d', align: 'center', fam: MONO, max: bw - p * 2 });
        c.restore();
      }
    }
    // 표지 기사 (사람 앞, 옆 단)
    const lines = A.list(F.LINES).slice(0, 4).map(s => s.split('|').map(x => x.trim()));
    if (!lines.length) return;
    let cw, cx0, cy0;
    if (side) {
      cw = Math.min(Math.max(sideL, sideR), u * 0.52); cx0 = right ? W - m : m; cy0 = mastBot + u * 0.06;
    } else {
      cw = Math.min(W * 0.56, u * 0.52); cx0 = m; cy0 = Math.max(mastBot + u * 0.07, f.y + f.r * 1.5);
    }
    // 크기: 첫 줄은 크게. 자리가 모자라면 함께 줄이고, 그래도 모자라면 뒤 줄부터 뺌 (아래 줄과 겹치지 않게)
    const items = lines.map((l, i) => ({ t: l[0], s: l[1] || '', ts: u * (i ? 0.036 : 0.054), ss: u * (i ? 0.022 : 0.025) }));
    const hOf = it => it.ts * 1.05 + (it.s ? it.ss * 1.55 : 0);
    const gap = u * 0.034, room = bTop - u * 0.05 - cy0;
    const needOf = n => items.slice(0, n).reduce((a, it) => a + hOf(it), 0) + gap * (n - 1) + u * 0.022;
    while (items.length > 1 && room / needOf(items.length) < 0.74) items.pop();
    if (room < u * 0.06) return;
    const sc = clamp(room / needOf(items.length), 0.5, 1);
    let y = cy0;
    const al = right ? 'right' : 'left';
    items.forEach((it, i) => {
      const e = ease((A.t - 0.55 - i * 0.13) / 0.55);
      const ts = it.ts * sc, ss = it.ss * sc;
      if (e > 0) {
        c.save(); c.globalAlpha = e; c.translate((1 - e) * u * 0.03 * (right ? 1 : -1), 0);
        if (i === 0) { c.fillStyle = mix(P, '#ffffff', 0.25); c.fillRect(right ? cx0 - u * 0.05 : cx0, y, u * 0.05, Math.max(2, u * 0.005)); }
        c.shadowColor = sh; c.shadowBlur = u * 0.014; c.shadowOffsetY = u * 0.002;
        const ty = y + (i === 0 ? u * 0.022 * sc : 0) + ts * 0.92;
        text(c, it.t, cx0, ty, { size: ts, weight: i === 0 ? 800 : 700, color: '#ffffff', align: al, max: cw });
        if (it.s) text(c, it.s, cx0, ty + ss * 1.55, { size: ss, weight: 500, color: 'rgba(255,255,255,.84)', align: al, max: cw });
        c.restore();
      }
      y += (hOf(it) + gap + (i === 0 ? u * 0.022 : 0)) * sc;
    });
  }
});

add({
  id: 'outline', cat: 'type', ko: '윤곽선', desc: '사람 둘레에 깔끔한 선이 한 바퀴 그려지고, 목소리에 맞춰 두께가 숨쉬듯 바뀌어요', depth: true, thumbT: 2.4,
  fields: [
    { k: 'COLOR', ko: '선 색', v: 'white', opts: [['white', '흰색'], ['point', '포인트']] },
    { k: 'BOLD', ko: '두께', v: 1, num: [0.5, 2, 0.1] },
    { k: 'OUTER', ko: '바깥 옅은 선', v: 'on', opts: [['on', '켜기'], ['off', '끄기']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0 || !A.hasMask) { A.drawPerson(); return; }
    const k = ease(A.t / 0.6), sw = easeIO((A.t - 0.05) / 1.3), am = t2Amp(A), col = F.COLOR === 'point' ? P : '#ffffff';
    const bold = clamp(+F.BOLD || 1, 0.5, 2), lw = u * 0.0058 * bold * (0.78 + 0.5 * am) * (0.4 + 0.6 * k);
    c.fillStyle = `rgba(10,12,20,${0.16 * k})`; c.fillRect(0, 0, W, H);
    c.save();
    if (sw < 1) {   // 정수리에서 시작해 한 바퀴 그려짐
      const cx = f.x, cy = f.y + f.r * 0.9, R = Math.hypot(W, H);
      c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * sw); c.closePath(); c.clip();
    }
    const S = A.sil(col), D = 10;
    if (F.OUTER !== 'off') {   // 바깥 옅은 선: 반 크기 판에서 고리(넓힌 모양 − 덜 넓힌 모양)를 만들어 얹음
      const ow = Math.round(W / 2), oh = Math.round(H / 2), kh = `t2h|${ow}x${oh}`, ko = `t2o|${ow}x${oh}`;
      let h = CACHE.get(kh), o = CACHE.get(ko);
      if (!h) { h = mk(ow, oh); CACHE.set(kh, h); }
      if (!o) { o = mk(ow, oh); CACHE.set(ko, o); }
      const y = h.getContext('2d');   // 반 크기 실루엣 (한 번만 줄여 두고 여러 번 찍음)
      y.globalCompositeOperation = 'source-over'; y.clearRect(0, 0, ow, oh); y.drawImage(A.mask, 0, 0, ow, oh);
      y.globalCompositeOperation = 'source-in'; y.fillStyle = col; y.fillRect(0, 0, ow, oh); y.globalCompositeOperation = 'source-over';
      const x = o.getContext('2d'), r1 = (lw + u * (0.012 + 0.008 * am)) / 2, r2 = r1 + u * 0.0026 * Math.sqrt(bold) / 2 + 0.6;
      x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, ow, oh);
      for (let i = 0; i < D; i++) { const a = i / D * Math.PI * 2; x.drawImage(h, Math.cos(a) * r2, Math.sin(a) * r2); }
      x.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < D; i++) { const a = i / D * Math.PI * 2; x.drawImage(h, Math.cos(a) * r1, Math.sin(a) * r1); }
      x.globalCompositeOperation = 'source-over';
      c.save(); c.globalAlpha = 0.5 * k; c.drawImage(o, 0, 0, W, H); c.restore();
    }
    for (let i = 0; i < D; i++) { const a = (i + 0.5) / D * Math.PI * 2; c.drawImage(S, Math.cos(a) * lw, Math.sin(a) * lw); }
    c.restore();
    A.drawPerson();
  }
});

add({
  id: 'aura', cat: 'type', ko: '뒤 빛', desc: '사람 뒤에서 부드러운 빛무리가 번지고, 목소리에 맞춰 은은하게 커졌다 작아져요', depth: true,
  fields: [
    { k: 'COLOR', ko: '빛 색', v: 'white', opts: [['white', '흰빛'], ['point', '포인트 옅은 빛']] },
    { k: 'DIM', ko: '배경 어둡게', v: 0.5, num: [0, 0.8, 0.02] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const k = ease(A.t / 1.3), am = t2Amp(A), br = 0.5 + 0.5 * Math.sin(A.t * 0.8);   // 말이 없어도 아주 느리게 숨쉼
    const glow = F.COLOR === 'point' ? mix('#f2f4f8', mix(P, '#8e8e93', 0.25), 0.24) : '#f2f4f8';   // 포인트는 아주 옅게만 (분홍·보라빛이 되지 않게)
    const lv = (0.72 + 0.28 * am + 0.06 * br) * k, dim = clamp(F.DIM == null || F.DIM === '' ? 0.5 : +F.DIM, 0, 0.8);
    c.fillStyle = `rgba(6,8,14,${dim * k})`; c.fillRect(0, 0, W, H);
    c.save(); c.globalCompositeOperation = 'screen';
    // 머리 뒤 둥근 빛 (세로로 조금 긴 타원)
    const cx = f.x, cy = f.y + f.r * 0.2, R = f.r * (2.3 + 0.45 * am + 0.15 * br) * (0.7 + 0.3 * k);
    c.save(); c.translate(cx, cy); c.scale(1, 1.18);
    const g = c.createRadialGradient(0, 0, f.r * 0.3, 0, 0, R);
    g.addColorStop(0, rgba(glow, 0.3 * lv)); g.addColorStop(0.45, rgba(glow, 0.12 * lv)); g.addColorStop(1, rgba(glow, 0));
    c.fillStyle = g; c.fillRect(-R, -R, R * 2, R * 2);
    c.restore();
    if (A.hasMask) {   // 흐린 실루엣 두 겹(넓게·좁게): 머리·어깨 쪽은 진하게, 아래로 갈수록 옅게
      const m = A.mask, kx = m.width / W, ky = m.height / H, sx = f.x, sy = f.y + f.r * 0.9;
      [[13, 1.07 + 0.04 * am + 0.012 * br, 0.95], [4, 1.018 + 0.012 * am, 0.38]].forEach(([bl, s, a], j) => {
        const G = t2Glow(A, glow, bl), key = `t2a|${m.width}x${m.height}|${j}`;
        let Z = CACHE.get(key);
        if (!Z) { Z = mk(m.width, m.height); CACHE.set(key, Z); }
        const z = Z.getContext('2d');
        z.globalCompositeOperation = 'source-over'; z.clearRect(0, 0, Z.width, Z.height); z.drawImage(G, 0, 0);
        z.globalCompositeOperation = 'destination-in';
        const rg = z.createRadialGradient(f.x * kx, (f.y + f.r * 0.3) * ky, f.r * kx * 0.6, f.x * kx, (f.y + f.r * 0.3) * ky, f.r * kx * 4);
        rg.addColorStop(0, '#000'); rg.addColorStop(0.5, 'rgba(0,0,0,.75)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
        z.fillStyle = rg; z.fillRect(0, 0, Z.width, Z.height); z.globalCompositeOperation = 'source-over';
        c.save(); c.globalAlpha = a * lv; c.translate(sx, sy); c.scale(s, s); c.translate(-sx, -sy); c.drawImage(Z, 0, 0, W, H); c.restore();
      });
    }
    c.restore();
    A.drawPerson({ filter: `brightness(${(1 + 0.04 * k).toFixed(3)})` });
  }
});

add({
  id: 'textwall', cat: 'type', ko: '글자 벽', desc: '같은 낱말이 줄마다 반대로 천천히 흐르는 큰 글자 벽이 사람 뒤를 채워요', depth: true,
  fields: [
    { k: 'WORD', ko: '낱말', v: '함께 배우는 교실' },
    { k: 'TONE', ko: '벽 색', v: 'dark', opts: [['dark', '어두운 벽'], ['light', '밝은 벽']] },
    { k: 'SPEED', ko: '흐르는 빠르기', v: 1, num: [0.2, 3, 0.1] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A, wide = W > H;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const word = String(F.WORD || '').trim() || '쿼카', dark = F.TONE !== 'light', k = ease(A.t / 0.6);
    let size = u * (wide ? 0.19 : 0.15);
    font(c, size, 900); const w0 = c.measureText(word).width;
    if (w0 > W * 1.4) size *= W * 1.4 / w0;
    size = Math.max(8, Math.round(size));
    const rh = size * 1.04, n = Math.ceil(H / rh) + 1, y0 = (H - n * rh) / 2;
    const fillC = dark ? 'rgba(255,255,255,.12)' : 'rgba(22,24,29,.08)', lineC = dark ? 'rgba(255,255,255,.3)' : 'rgba(22,24,29,.26)', accC = dark ? mix(P, '#ffffff', 0.12) : P;
    // 머리 바로 위 줄을 포인트 색으로 (시작할 때 얼굴로 한 번만 정해서, 고개를 움직여도 강조 줄이 바뀌지 않게)
    const s0 = A.snap('t2wall', 0.02), ff = s0 ? s0.face : f;
    const lo = Math.ceil((-rh * 0.12 - y0) / rh), hi = Math.floor((H + rh * 0.12 - y0) / rh) - 1;
    const hl = clamp(Math.round((ff.y - ff.r * 1.75 - rh * 0.45 - y0) / rh - 0.5), Math.max(0, lo), Math.max(0, Math.min(n - 1, hi)));
    const vis = A.hasMask ? 1 : 0.4;   // 사람 분리 전에는 옅게
    c.save(); c.globalAlpha = k * vis;
    c.fillStyle = dark ? '#0d111c' : '#eceef2'; c.fillRect(0, 0, W, H);
    c.globalAlpha = k * vis * (dark ? 0.32 : 0.4); c.drawImage(A.blur, 0, 0, W, H);   // 원본이 흐리게 비침
    c.restore();
    const spd = u * 0.04 * clamp(+F.SPEED || 1, 0.2, 3);
    let ready = false;
    try { ready = document.fonts.check('900 40px "Pretendard Variable"', word); } catch (e) {}
    for (let i = 0; i < n; i++) {
      const acc = i === hl, style = acc ? 'fill' : (i - hl) % 2 ? 'line' : 'fill';
      const S = t2Strip(c, word, size, style, acc ? accC : style === 'line' ? lineC : fillC, W, ready);
      const dir = i % 2 ? 1 : -1, e = ease((A.t - 0.1 - Math.abs(i - hl) * 0.07) / 1);
      if (e <= 0) continue;
      let pos = dir * A.t * spd + rnd(i + 3) * S.uw;
      pos = ((pos % S.uw) + S.uw) % S.uw - S.uw;
      c.save(); c.globalAlpha = e * vis;
      c.drawImage(S, pos - dir * (1 - e) * W * 0.22, y0 + i * rh + (rh - S.height) / 2);
      c.restore();
    }
    A.drawPerson({ shadow: dark ? 'rgba(0,0,0,.42)' : 'rgba(16,24,48,.2)' });
  }
});

add({
  id: 'bigquote', cat: 'type', ko: '큰 따옴표', desc: '사람 뒤에 아주 큰 따옴표가 놓이고, 가슴 높이에 인용 한 줄과 이름표가 들어와요', depth: true,
  fields: [
    { k: 'QUOTE', ko: '인용 한 줄', v: '좋은 질문 하나가 수업 전체를 바꿔요' },
    { k: 'WHO', ko: '말한 사람', v: '쿼카쌤 · 6학년 담임' },
    { k: 'COLOR', ko: '따옴표 색', v: 'point', opts: [['point', '포인트'], ['white', '흰색']] }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A, wide = W > H, m = u * 0.05;
    A.drawFrame();
    if (A.t <= 0) { A.drawPerson(); return; }
    const k = ease(A.t / 0.7);
    c.fillStyle = `rgba(8,10,18,${0.18 * k})`; c.fillRect(0, 0, W, H);
    // 큰 따옴표 (사람 뒤, 머리 왼쪽 위)
    const Q = '“';
    font(c, 100, 900, SERIF);
    const mq = c.measureText(Q), qL = mq.actualBoundingBoxLeft || 0, qA = mq.actualBoundingBoxAscent || 70;
    const gw0 = (qL + (mq.actualBoundingBoxRight || 60)) || 60, gh0 = (qA + (mq.actualBoundingBoxDescent || -30)) || 40;
    const gh = clamp(f.r * 1.9, u * 0.2, u * 0.4), fs = 100 * gh / gh0, gw = gw0 * fs / 100;
    const bx = clamp(f.x - f.r * 0.3 - gw, m * 0.6, W - gw - m), by = clamp(f.y - f.r * 0.75 - gh, m, H - gh - m);
    const sp = spring((A.t - 0.05) * 0.9), a = ease((A.t - 0.05) / 0.5);
    if (a > 0) {
      const fl = Math.sin(A.T * 0.6) * u * 0.004, cx = bx + gw / 2, cy = by + gh / 2, s = 1.12 - 0.12 * sp;
      c.save(); c.globalAlpha = a * 0.96;
      c.translate(cx, cy + fl); c.rotate((1 - sp) * -0.08); c.scale(s, s); c.translate(-cx, -cy);
      const qc = F.COLOR === 'white' ? '#ffffff' : P;
      let ready = false;
      try { ready = document.fonts.check('900 40px "Noto Serif KR"', Q); } catch (e) {}
      if (ready) {   // 큰 글자를 매 프레임 그리지 않게, 한 번 그려 둔 판을 줄여서 씀 (글꼴이 다 온 뒤에만 담아 둠)
        const GH = Math.round(u * 0.42), key = `t2q|${GH}|${qc}`, FS = 100 * GH / gh0, pd = Math.ceil(GH * 0.06);
        let q = CACHE.get(key);
        if (!q) {
          q = mk(gw0 * FS / 100 + pd * 2, GH + pd * 2); const x = q.getContext('2d');
          font(x, FS, 900, SERIF); x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillStyle = qc;
          x.fillText(Q, pd + qL * FS / 100, pd + qA * FS / 100); q.pd = pd; q.GH = GH;
          CACHE.set(key, q);
        }
        const sc = gh / q.GH;
        c.drawImage(q, bx - q.pd * sc, by - q.pd * sc, q.width * sc, q.height * sc);
      } else {
        font(c, fs, 900, SERIF); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = qc;
        c.fillText(Q, bx + qL * fs / 100, by + qA * fs / 100);
      }
      c.restore();
    }
    A.drawPerson({ shadow: 'rgba(0,0,0,.22)' });
    // 인용 띠 (앞, 가슴 높이)
    const quote = String(F.QUOTE || '').trim();
    if (!quote) return;
    const sw = wide ? Math.min(W * 0.62, u * 1.05) : W - m * 2, pad = u * 0.034, barW = Math.max(2, u * 0.006);
    const maxW = sw - pad * 2 - barW - u * 0.024;
    let size = u * 0.05, lines = [quote];
    font(c, size, 700, SERIF);
    if (c.measureText(quote).width > maxW) {
      const ws = quote.split(' ');
      if (ws.length > 1) {   // 가운데에 가까운 띄어쓰기에서 두 줄로
        let best = 1, bd = 1e9;
        for (let i = 1; i < ws.length; i++) { const d = Math.abs(c.measureText(ws.slice(0, i).join(' ')).width - c.measureText(ws.slice(i).join(' ')).width); if (d < bd) { bd = d; best = i; } }
        lines = [ws.slice(0, best).join(' '), ws.slice(best).join(' ')];
      }
      const lw = Math.max(...lines.map(l => c.measureText(l).width));
      if (lw > maxW) size *= maxW / lw;
    }
    const lh = size * 1.42, shh = pad * 2 + size * 1.02 + (lines.length - 1) * lh;
    const sx = wide ? clamp(f.x - sw / 2, m, W - sw - m) : m;
    const sy = clamp(Math.min(f.y + f.r * 1.55, H - shh - u * 0.075), f.y + f.r * 1.34, H - shh - m * 0.4);
    const e1 = easeIO((A.t - 0.4) / 0.75);
    if (e1 > 0) {
      c.save();
      c.beginPath(); c.rect(sx - u * 0.06, sy - u * 0.06, (sw + u * 0.12) * e1, shh + u * 0.14); c.clip();   // 왼쪽에서 펼쳐짐
      glass(A, sx, sy, sw, shh, u * 0.022);
      rr(c, sx + pad * 0.8, sy + pad * 0.85, barW, shh - pad * 1.7, barW / 2); c.fillStyle = P; c.fill();
      font(c, size, 700, SERIF); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = '#16181d';
      const tx = sx + pad * 0.8 + barW + u * 0.024, sp1 = c.measureText(' ').width;
      let wi = 0;
      lines.forEach((ln, li) => {
        let xx = tx;
        const yy = sy + pad + size * 0.86 + li * lh;
        ln.split(' ').forEach(wd => {
          const ea = ease((A.t - 0.75 - wi * 0.06) / 0.45);
          if (ea > 0) { c.save(); c.globalAlpha *= ea; c.fillText(wd, xx, yy + (1 - ea) * size * 0.25); c.restore(); }
          xx += c.measureText(wd).width + sp1; wi++;
        });
      });
      c.restore();
    }
    // 이름표 (띠 아래 오른쪽에 걸침)
    if (F.WHO) {
      font(c, u * 0.024, 600);
      const pw = Math.min(sw * 0.8, c.measureText(F.WHO).width + u * 0.075), ph = u * 0.052, px = sx + sw - pad - pw, py = sy + shh - ph * 0.45;
      c.save();
      if (enter(c, A, 1.05, px + pw / 2, py + ph / 2, 0.02)) {
        c.save(); c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = u * 0.016; c.shadowOffsetY = u * 0.004;
        rr(c, px, py, pw, ph, ph / 2); c.fillStyle = mix(P, '#16181d', 0.18); c.fill(); c.restore();
        dot(c, px + u * 0.026, py + ph / 2, u * 0.0065, 'rgba(255,255,255,.85)');
        text(c, F.WHO, px + u * 0.044, py + ph / 2 + u * 0.001, { size: u * 0.024, weight: 600, color: '#ffffff', base: 'middle', max: pw - u * 0.064 });
      }
      c.restore();
    }
  }
});
}

/* ==== fx_ui.js ==== */
/* 유리·UI 1: 리퀴드 글래스 그래프 · 어깨 너머 줌 · 체크 알약 · 메시지 알림 · 댓글 달기 · 함께하기 단추 (얼굴 옆에 뜨는 유리 UI와 화살표 커서) */
{
const uiM = A => A.u * 0.045;
// 얼굴 원(r*1.3)을 피해 w×h 상자를 둘 자리. prefs 차례로 'R'·'L'(얼굴 옆) · 'U'(머리 위) · 'D'(턱 아래)
// o.dy: 옆자리 세로 중심(얼굴 반지름 배수) · o.ax: 위·아래 자리 가로 맞춤(-1 왼쪽 끝 … 0 얼굴 가운데 … 1 오른쪽 끝)
// 자리를 고를 때는 얼굴 자리를 계단(q)으로 끊어 봄 → 얼굴이 조금 흔들려도 자리가 왔다 갔다 하지 않음 (반 계단만큼 여유를 둠)
const uiQ = A => { const q = A.u * 0.08; return { qx: Math.round(A.f.x / q) * q, qy: Math.round(A.f.y / q) * q, sl: q / 2 }; };
function uiSlot(A, w, h, prefs, o = {}) {
  const { W, H, f } = A, m = uiM(A), fr = f.r * 1.3 + A.u * 0.02, { qx, qy, sl } = uiQ(A);
  for (const p of prefs) {
    if (p === 'R' || p === 'L') {
      const xq = p === 'R' ? qx + fr : qx - fr - w;
      if (xq < m + sl || xq + w > W - m - sl) continue;
      return { x: clamp(p === 'R' ? f.x + fr : f.x - fr - w, m, W - m - w), y: clamp(f.y + (o.dy || 0) * f.r - h / 2, m, H - m - h), s: p };
    }
    const yq = p === 'U' ? qy - fr - h : qy + fr;
    if (yq < m + sl || yq + h > H - m - sl) continue;
    const ax = o.ax || 0, cx = ax < 0 ? lerp(f.x, m + w / 2, -ax) : lerp(f.x, W - m - w / 2, ax);
    return { x: clamp(cx - w / 2, m, W - m - w), y: clamp(p === 'U' ? f.y - fr - h : f.y + fr, m, H - m - h), s: p };
  }
  // 어디에도 다 안 들어가면 구석: 얼굴에서 먼 쪽 아래 → 위 → 가까운 쪽 아래 → 위 가운데 얼굴 원에 안 닿는 첫 자리
  const far = qx > W / 2 ? m : W - m - w, near = qx > W / 2 ? W - m - w : m;
  for (const [x, y] of [[far, H - m - h], [far, m], [near, H - m - h], [near, m]]) {
    const dx = Math.max(x - qx, 0, qx - (x + w)), dy = Math.max(y - qy, 0, qy - (y + h));
    if (Math.hypot(dx, dy) >= fr + sl * 1.5) return { x, y, s: 'X' };
  }
  return { x: far, y: H - m - h, s: 'X' };
}
// 넘치면 말줄임 (글꼴을 먼저 정해 두고 부를 것)
function uiClip(c, s, maxW) {
  s = String(s || '');
  if (c.measureText(s).width <= maxW) return s;
  const ch = Array.from(s);
  while (ch.length > 1 && c.measureText(ch.join('') + '…').width > maxW) ch.pop();
  return ch.join('') + '…';
}
// a→b 살짝 휘는 길 (k 0~1, easeIO)
function uiPath(a, b, k, bend = 0.16) {
  const e = easeIO(k), mx = (a.x + b.x) / 2 + (b.y - a.y) * bend, my = (a.y + b.y) / 2 - (b.x - a.x) * bend, q = 1 - e;
  return { x: q * q * a.x + 2 * q * e * mx + e * e * b.x, y: q * q * a.y + 2 * q * e * my + e * e * b.y };
}
// 열쇠 시각들 [[초, {x,y}], …] 사이를 옮겨 감
function uiKeys(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) { const [t0, a] = keys[i - 1], [t1, b] = keys[i]; return uiPath(a, b, (t - t0) / Math.max(1e-3, t1 - t0)); }
  return keys[keys.length - 1][1];
}
// 누른 자리에 한 번 퍼지는 가는 고리
function uiRipple(c, x, y, dt, u, col) {
  if (dt < 0 || dt > 0.6) return;
  const k = ease(dt / 0.6);
  c.save(); c.globalAlpha *= (1 - k) * 0.6;
  c.beginPath(); c.arc(x, y, u * (0.012 + 0.04 * k), 0, Math.PI * 2); c.lineWidth = Math.max(1, u * 0.003); c.strokeStyle = col; c.stroke();
  c.restore();
}
// 체크 표시 (e: 그려진 정도 0~1)
function uiTick(c, x, y, r, e, col, lw) {
  if (e <= 0) return;
  const L = r * 2.1;
  c.save(); c.setLineDash([L * clamp(e), L]);
  c.beginPath(); c.moveTo(x - r * 0.45, y + r * 0.02); c.lineTo(x - r * 0.1, y + r * 0.36); c.lineTo(x + r * 0.48, y - r * 0.34);
  c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = col; c.stroke();
  c.restore();
}
function uiHeart(c, x, y, s) {   // s ≈ 폭
  const h = s * 0.9;
  c.beginPath();
  c.moveTo(x, y + h * 0.42);
  c.bezierCurveTo(x - s * 0.08, y + h * 0.34, x - s * 0.5, y + h * 0.08, x - s * 0.5, y - h * 0.16);
  c.bezierCurveTo(x - s * 0.5, y - h * 0.38, x - s * 0.33, y - h * 0.5, x - s * 0.24, y - h * 0.5);
  c.bezierCurveTo(x - s * 0.1, y - h * 0.5, x - s * 0.02, y - h * 0.4, x, y - h * 0.26);
  c.bezierCurveTo(x + s * 0.02, y - h * 0.4, x + s * 0.1, y - h * 0.5, x + s * 0.24, y - h * 0.5);
  c.bezierCurveTo(x + s * 0.33, y - h * 0.5, x + s * 0.5, y - h * 0.38, x + s * 0.5, y - h * 0.16);
  c.bezierCurveTo(x + s * 0.5, y + h * 0.08, x + s * 0.08, y + h * 0.34, x, y + h * 0.42);
  c.closePath();
}
// 동그란 사람 아바타 (머리 + 어깨)
function uiAvatar(c, x, y, d, col) {
  dot(c, x, y, d / 2, col);
  c.save(); c.beginPath(); c.arc(x, y, d / 2, 0, Math.PI * 2); c.clip();
  dot(c, x, y - d * 0.09, d * 0.17, 'rgba(255,255,255,.9)');
  c.beginPath(); c.ellipse(x, y + d * 0.4, d * 0.3, d * 0.22, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,.9)'; c.fill();
  c.restore();
}

/* ---------- 1. 리퀴드 글래스 그래프 ---------- */
// 맑은 유리: 흐린 배경을 옅게만 덮고, 위쪽 렌즈 빛과 왼위·오른아래가 밝은 두 겹 테
function lgGlass(A, x, y, w, h, r) {
  const c = A.ctx, u = A.u;
  c.save(); c.shadowColor = 'rgba(16,24,48,.22)'; c.shadowBlur = u * 0.05; c.shadowOffsetY = u * 0.016;
  rr(c, x, y, w, h, r); c.fillStyle = 'rgba(255,255,255,.3)'; c.fill(); c.restore();
  c.save(); rr(c, x, y, w, h, r); c.clip();
  c.drawImage(A.blur, 0, 0, A.W, A.H);
  c.fillStyle = 'rgba(248,249,252,.6)'; c.fillRect(x, y, w, h);
  let g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(0.3, 'rgba(255,255,255,.08)'); g.addColorStop(0.82, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.3)');
  c.fillStyle = g; c.fillRect(x, y, w, h);
  g = c.createRadialGradient(x + w * 0.22, y, 0, x + w * 0.22, y, w * 0.55);
  g.addColorStop(0, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(x, y, w, h);
  c.restore();
  c.save();
  rr(c, x + 0.5, y + 0.5, w - 1, h - 1, r); c.lineWidth = Math.max(1, u * 0.0014); c.strokeStyle = 'rgba(255,255,255,.75)'; c.stroke();
  const ins = u * 0.005;
  rr(c, x + ins, y + ins, w - ins * 2, h - ins * 2, r - ins);
  g = c.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.28, 'rgba(255,255,255,.1)'); g.addColorStop(0.72, 'rgba(255,255,255,.05)'); g.addColorStop(1, 'rgba(255,255,255,.7)');
  c.lineWidth = u * 0.0042; c.strokeStyle = g; c.stroke();
  c.restore();
}
// 부드럽게 오르는 꺾은선 (Catmull-Rom으로 미리 점을 촘촘히)
const LG_PTS = (() => {
  const v = [0.1, 0.17, 0.13, 0.26, 0.22, 0.37, 0.33, 0.49, 0.58, 0.53, 0.71, 0.86], n = v.length, out = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = v[Math.max(0, i - 1)], p1 = v[i], p2 = v[i + 1], p3 = v[Math.min(n - 1, i + 2)];
    for (let s = 0; s < 8; s++) {
      const t = s / 8, t2 = t * t, t3 = t2 * t;
      out.push([(i + t) / (n - 1), 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)]);
    }
  }
  out.push([1, v[n - 1]]);
  return out;
})();
add({
  id: 'lgraph', cat: 'ui', ko: '리퀴드 글래스 그래프', desc: '어깨 옆 맑은 유리 카드에 꺾은선이 왼쪽부터 차오르고, 끝점 숫자가 굴러 올라요',
  fields: [
    { k: 'TITLE', ko: '제목', v: '이번 학기 함께 읽은 책' },
    { k: 'NUM', ko: '끝 숫자', v: '128' },
    { k: 'UNIT', ko: '단위', v: '권' },
    { k: 'NOTE', ko: '아래 작은 글', v: '3월 → 7월 · 예시' }
  ],
  draw(A) {
    const { ctx: c, u, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const w = u * 0.5, h = u * 0.33, sl = uiSlot(A, w, h, ['R', 'L', 'U', 'D'], { dy: 0.85, ax: -0.55 });
    const x = sl.x, y = sl.y + Math.sin(A.T * 1.1) * u * 0.003, p = u * 0.032;
    c.save();
    if (!enter(c, A, 0, x + w / 2, y + h / 2)) { c.restore(); return; }
    lgGlass(A, x, y, w, h, u * 0.046);
    const hy = y + p + u * 0.012;
    dot(c, x + p + u * 0.006, hy, u * 0.0065, P);
    text(c, F.TITLE, x + p + u * 0.022, hy, { size: u * 0.022, weight: 600, color: '#1d1d1f', base: 'middle', max: w - p * 2 - u * 0.03 });
    // 그래프 자리
    const gx0 = x + p, gx1 = x + w - p, gy0 = y + p + u * 0.11, gy1 = y + h - p - u * 0.04, gw = gx1 - gx0, gh = gy1 - gy0;
    c.fillStyle = 'rgba(29,29,31,.07)';
    for (let i = 0; i < 4; i++) c.fillRect(gx0, gy1 - gh * i / 3, gw, Math.max(1, u * 0.0014));
    text(c, F.NOTE, gx0, y + h - p * 0.8, { size: u * 0.017, weight: 500, color: '#8e8e93', max: gw });
    const k = easeIO((A.t - 0.3) / 1.6);
    if (k > 0) {
      const N = LG_PTS.length - 1, fi = k * N, i0 = Math.min(N - 1, Math.floor(fi)), fr = fi - i0;
      const X = q => gx0 + q[0] * gw, Y = q => gy1 - q[1] * gh;
      const tip = { x: lerp(X(LG_PTS[i0]), X(LG_PTS[i0 + 1]), fr), y: lerp(Y(LG_PTS[i0]), Y(LG_PTS[i0 + 1]), fr) };
      const trace = () => { c.moveTo(X(LG_PTS[0]), Y(LG_PTS[0])); for (let i = 1; i <= i0; i++) c.lineTo(X(LG_PTS[i]), Y(LG_PTS[i])); c.lineTo(tip.x, tip.y); };
      c.beginPath(); trace(); c.lineTo(tip.x, gy1); c.lineTo(gx0, gy1); c.closePath();
      const g = c.createLinearGradient(0, gy0, 0, gy1); g.addColorStop(0, rgba(P, 0.24)); g.addColorStop(1, rgba(P, 0));
      c.fillStyle = g; c.fill();
      c.beginPath(); trace(); c.lineWidth = u * 0.0065; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = P; c.stroke();
      // 끝점: 아래로 가는 점선 · 천천히 퍼지는 고리 · 흰 점
      c.save(); c.setLineDash([u * 0.006, u * 0.007]); c.beginPath(); c.moveTo(tip.x, tip.y + u * 0.014); c.lineTo(tip.x, gy1);
      c.lineWidth = Math.max(1, u * 0.002); c.strokeStyle = rgba(P, 0.35); c.stroke(); c.restore();
      if (A.t > 1.9) {
        const ph = ((A.t - 1.9) * 0.42) % 1;
        c.beginPath(); c.arc(tip.x, tip.y, u * (0.012 + 0.024 * ph), 0, Math.PI * 2); c.fillStyle = rgba(P, 0.22 * (1 - ph)); c.fill();
      }
      dot(c, tip.x, tip.y, u * 0.0105, P); dot(c, tip.x, tip.y, u * 0.0058, '#ffffff');
      // 끝점 숫자 (점을 따라 오르며 굴러 오름)
      const ns = u * 0.05, us = u * 0.022;
      font(c, us, 600); const uw = F.UNIT ? c.measureText(F.UNIT).width + u * 0.006 : 0;
      const num = roll(F.NUM, k); font(c, ns, 800); const nw = c.measureText(num).width;
      const R = Math.max(tip.x - u * 0.018, gx0 + nw + uw), by = Math.max(gy0 - u * 0.012, tip.y - u * 0.028);
      text(c, num, R - uw, by, { size: ns, weight: 800, color: '#111114', align: 'right' });
      if (F.UNIT) text(c, F.UNIT, R, by, { size: us, weight: 600, color: '#55555b', align: 'right' });
    }
    c.restore();
  }
});

/* ---------- 2. 어깨 너머 줌 ---------- */
function otsCard(A, x, y, w, h, title, num, kind, t0) {
  const c = A.ctx, u = A.u, P = A.P, p = u * 0.026;
  glass(A, x, y, w, h, u * 0.03, true);
  text(c, title, x + p, y + p + u * 0.014, { size: u * 0.019, weight: 600, color: 'rgba(255,255,255,.68)', max: w - p * 2 - u * 0.05 });
  text(c, '예시', x + w - p, y + p + u * 0.014, { size: u * 0.015, weight: 600, color: 'rgba(255,255,255,.38)', align: 'right' });
  text(c, roll(num, ease((A.t - t0 - 0.25) / 1.1)), x + p - u * 0.002, y + p + u * 0.072, { size: u * 0.05, weight: 800, color: '#ffffff', max: w - p * 2 });
  const bx = x + p, bw = w - p * 2, by = y + p + u * 0.098, bh = y + h - p - by, hi = mix(P, '#ffffff', 0.32);
  if (kind === 0) {   // 세로 막대 (요일)
    const hs = [0.38, 0.52, 0.45, 0.66, 0.6, 0.82, 1], n = hs.length, gap = u * 0.009, cw = (bw - gap * (n - 1)) / n;
    hs.forEach((v, i) => {
      const e = ease((A.t - t0 - 0.35 - i * 0.06) / 0.6), hh = Math.max(1, bh * v * e);
      rr(c, bx + i * (cw + gap), by + bh - hh, cw, hh, Math.min(cw / 2, u * 0.006));
      c.fillStyle = i === n - 1 ? hi : 'rgba(255,255,255,.2)'; c.fill();
    });
  } else {            // 가로 막대 셋
    const vs = [0.9, 0.62, 0.38], rh = bh / 3;
    vs.forEach((v, i) => {
      const e = ease((A.t - t0 - 0.35 - i * 0.1) / 0.7), th = Math.max(2, rh * 0.36), yy = by + i * rh + (rh - th) / 2;
      rr(c, bx, yy, bw, th, th / 2); c.fillStyle = 'rgba(255,255,255,.1)'; c.fill();
      rr(c, bx, yy, Math.max(th, bw * v * e), th, th / 2); c.fillStyle = i === 0 ? hi : 'rgba(255,255,255,.32)'; c.fill();
    });
  }
}
add({
  id: 'ots', cat: 'ui', ko: '어깨 너머 줌', desc: '화면이 위 모서리의 유리 카드로 천천히 다가가고, 다음 말에 반대쪽 카드로 옮겨 가요', depth: true, cue: true, thumbT: 4.5,
  fields: [
    { k: 'CARD1', ko: '첫 카드 (이름|숫자)', v: '이번 주 발표 참여|92%' },
    { k: 'CARD2', ko: '둘째 카드 (이름|숫자)', v: '학생들이 한 질문|47개' }
  ],
  draw(A) {
    const { ctx: c, W, u, f, F } = A;
    if (A.t <= 0) { A.drawFrame(); A.drawPerson(); return; }
    const w = u * 0.4, h = u * 0.27, m = u * 0.055, y0 = m;
    const leftFirst = f.x >= W * 0.4, xa = leftFirst ? m : W - m - w, xb = leftFirst ? W - m - w : m;
    const a = { x: xa + w / 2, y: y0 + h / 2 }, b = { x: xb + w / 2, y: y0 + h / 2 };
    const sw = A.cues.find(v => v >= 2.2 && v <= 6.5), T2 = sw != null ? sw : 4;
    const kp = easeIO((A.t - T2) / 1.3);
    const ax = lerp(a.x, b.x, kp), ay = a.y;
    const s = 1 + 0.2 * easeIO(A.t / 2.8) - 0.08 * Math.sin(Math.PI * kp) + 0.006 * Math.sin(A.t * 0.4) * clamp(A.t - 4);
    const part = v => { const q = String(v || '').split('|'); return [q[0] || '', q[1] || '']; };
    const [t1, n1] = part(F.CARD1), [t2, n2] = part(F.CARD2);
    c.save();
    c.translate(ax, ay); c.scale(s, s); c.translate(-ax, -ay);
    A.drawFrame();
    c.save(); c.globalAlpha *= 1 - 0.35 * kp;
    if (enter(c, A, 0.1, a.x, a.y)) otsCard(A, xa, y0, w, h, t1, n1, 0, 0.1);
    c.restore();
    c.save();
    if (enter(c, A, T2 + 0.35, b.x, b.y)) otsCard(A, xb, y0, w, h, t2, n2, 1, T2 + 0.35);
    c.restore();
    A.drawPerson();
    c.restore();
  }
});

/* ---------- 3. 체크 알약 ---------- */
add({
  id: 'pills', cat: 'ui', ko: '체크 알약', desc: '얼굴 옆 코발트 알약 단추를 커서가 말 시작마다 하나씩 눌러 체크해요', cue: true, thumbT: 4.4,
  fields: [
    { k: 'ITEMS', ko: '알약 글자 (3~5개)', v: ['학습 목표 확인', '모둠 활동', '발표와 질문', '배운 점 정리'], list: true }
  ],
  draw(A) {
    const { ctx: c, u, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const items = A.list(F.ITEMS).slice(0, 5), n = items.length;
    if (!n) return;
    const fs = u * 0.027, ph = u * 0.068, gap = u * 0.02, padL = u * 0.064, padR = u * 0.034;
    font(c, fs, 600);
    const ws = items.map(s => Math.min(u * 0.5, c.measureText(s).width + padL + padR));
    const w = Math.max(...ws), hh = n * ph + (n - 1) * gap;
    const sl = uiSlot(A, w, hh, ['L', 'R', 'D', 'U'], { dy: 0.35, ax: 0.5 }), toR = sl.s === 'L';   // 얼굴 쪽으로 붙임
    const ck = A.checks(n), dark = mix(P, '#0b1530', 0.4);
    const q = items.map((s, i) => { const pw = ws[i], x = toR ? sl.x + w - pw : sl.x, y = sl.y + i * (ph + gap); return { s, x, y, w: pw, cx: x + Math.min(pw * 0.66, pw - u * 0.05), cy: y + ph * 0.56 }; });
    q.forEach((o, i) => {
      c.save();
      if (!enter(c, A, 0.07 * i, o.x + o.w / 2, o.y + ph / 2)) { c.restore(); return; }
      const pr = A.t - (ck[i] - 0.07), sq = pr > 0 && pr < 0.32 ? 1 - 0.07 * Math.sin(Math.PI * pr / 0.32) : 1;
      c.translate(o.x + o.w / 2, o.y + ph / 2); c.scale(sq, sq); c.translate(-(o.x + o.w / 2), -(o.y + ph / 2));
      glass(A, o.x, o.y, o.w, ph, ph / 2, false, rgba(P, 0.12));
      const ty = o.y + ph / 2, tx = o.x + padL - u * 0.01, ccx = o.x + u * 0.034, r = u * 0.0135, tmax = o.w - padL - padR + u * 0.012;
      c.beginPath(); c.arc(ccx, ty, r, 0, Math.PI * 2); c.lineWidth = Math.max(1, u * 0.0026); c.strokeStyle = rgba(P, 0.5); c.stroke();
      text(c, o.s, tx, ty, { size: fs, weight: 600, color: dark, base: 'middle', max: tmax });
      const e = ease((A.t - ck[i]) / 0.5);
      if (e > 0) {   // 누른 자리에서 코발트가 번져 나감 (글자도 그 안에서만 흰색)
        c.save(); rr(c, o.x, o.y, o.w, ph, ph / 2); c.clip();
        c.beginPath(); c.arc(o.cx, o.cy, e * Math.hypot(o.w, ph), 0, Math.PI * 2); c.clip();
        c.fillStyle = P; c.fillRect(o.x, o.y, o.w, ph);
        const g = c.createLinearGradient(0, o.y, 0, o.y + ph); g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(0.55, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.fillRect(o.x, o.y, o.w, ph);
        dot(c, ccx, ty, r * 1.04, '#ffffff');
        uiTick(c, ccx, ty, r, ease((A.t - ck[i] - 0.12) / 0.3), P, u * 0.0036);
        text(c, o.s, tx, ty, { size: fs, weight: 600, color: '#ffffff', base: 'middle', max: tmax });
        c.restore();
      }
      uiRipple(c, o.cx, o.cy, A.t - ck[i], u, 'rgba(255,255,255,.95)');
      c.restore();
    });
    // 화살표 커서: 다음 알약으로 옮겨 가 누름
    const rest = o => ({ x: o.cx + u * 0.03, y: o.cy + u * 0.036 }), st = { x: q[0].cx + (toR ? -1 : 1) * u * 0.1, y: q[0].cy + u * 0.13 };
    const keys = [[0.35, st]];
    q.forEach((o, i) => {
      const arr = ck[i] - 0.07, last = keys[keys.length - 1][0];
      keys.push([Math.max(last + 0.01, arr - 0.5), keys[keys.length - 1][1]], [arr, { x: o.cx, y: o.cy }], [ck[i] + 0.12, { x: o.cx, y: o.cy }], [ck[i] + 0.42, rest(o)]);
    });
    const end = ck[n - 1], lr = rest(q[n - 1]);
    keys.push([end + 2, { x: lr.x + u * 0.05, y: lr.y + u * 0.06 }]);
    const ca = ease((A.t - 0.35) / 0.3) * (1 - ease((A.t - end - 1.3) / 0.6));
    if (ca > 0) {
      const cp = uiKeys(keys, A.t), pressed = ck.some(v => A.t > v - 0.07 && A.t < v + 0.1);
      c.save(); c.globalAlpha *= ca; cursor(c, cp.x, cp.y, u * 0.05, pressed); c.restore();
    }
  }
});

/* ---------- 4. 메시지 알림 ---------- */
add({
  id: 'msgs', cat: 'ui', ko: '메시지 알림', desc: '말 시작마다 얼굴 옆에 대화 알림이 좌우 번갈아 톡 튀어나오고, 위로 밀려 올라가요', cue: true, thumbT: 5,
  fields: [
    { k: 'FROM', ko: '보낸 사람', v: ['옆 반 선생님', '3모둠 대표', '쿼카연구회', '학년 협의회'], list: true },
    { k: 'MSGS', ko: '한 줄 글', v: ['오늘 수업 자료 잘 받았어요!', '발표 순서 다 정했어요', '다음 모임은 금요일 네 시예요', '활동지 한 장 더 부탁드려요'], list: true }
  ],
  draw(A) {
    const { ctx: c, W, H, u, f, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const msgs = A.list(F.MSGS), from = A.list(F.FROM), n = msgs.length;
    if (!n) return;
    const m = uiM(A), fr = f.r * 1.3 + u * 0.02, h = u * 0.1, gap = u * 0.018, step = h + gap;
    const ts = [0.3].concat(A.checks(Math.max(0, n - 1)));   // 첫 알림은 바로, 다음부터 말 시작마다
    const { qx, qy, sl } = uiQ(A), roomL = qx - fr - m - sl, roomR = W - m - (qx + fr) - sl;
    let w = u * 0.44, side = false, base, colX = 0, cw = 0, cap;
    if (Math.min(roomL, roomR) >= u * 0.36) {   // 얼굴 양옆
      side = true; w = Math.min(w, roomL, roomR);
      base = clamp(f.y + f.r * 0.45 - h / 2, m, H - m - h); cap = Math.floor((base - m) / step) + 1;
    } else {                                      // 머리 위(또는 턱 아래) 한 줄기, 좌우로 번갈아 붙임
      cw = Math.min(W - m * 2, u * 0.8); w = Math.min(u * 0.6, cw * 0.82); colX = clamp(f.x - cw / 2, m, W - m - cw);
      const capU = Math.floor((qy - fr - h - sl - m) / step) + 1, capD = Math.floor((H - m - h - (qy + fr + sl)) / step) + 1;
      if (capU >= 3 || capU >= capD) { base = f.y - fr - h; cap = capU; } else { base = H - m - h; cap = capD; }
    }
    const vis = clamp(cap, 1, 4), cols = [P, '#1f3460', '#2f5d50', '#6e1a2f'];
    for (let j = 0; j < n; j++) {
      if (A.t < ts[j]) break;
      let slot = 0, newer = 0;
      for (let i = j + 1; i < n; i++) if (A.t >= ts[i]) { slot += clamp(spring((A.t - ts[i]) * 1.25), 0, 1.06); newer++; }
      const fade = clamp(vis - slot);
      if (fade <= 0) continue;
      const age = A.t - ts[j], right = j % 2 === 0;
      const x = side ? (right ? f.x + fr : f.x - fr - w) : (right ? colX + cw - w : colX), y = base - slot * step;
      const ox = side ? (right ? x : x + w) : (right ? x + w : x), oy = y + h, sc = 0.7 + 0.3 * clamp(spring(age * 1.15), 0, 1.08);
      c.save(); c.globalAlpha *= ease(age / 0.22) * fade;
      c.translate(ox, oy); c.scale(sc, sc); c.translate(-ox, -oy);
      glass(A, x, y, w, h, u * 0.034);
      const p = u * 0.022, av = h * 0.46, avx = x + p + av / 2, avy = y + h / 2, name = from.length ? from[j % from.length] : '';
      uiAvatar(c, avx, avy, av, cols[j % cols.length]);
      const tx = avx + av / 2 + u * 0.018, tw = x + w - p - tx;
      text(c, newer ? newer + '분 전' : '지금', x + w - p, y + h * 0.4, { size: u * 0.017, weight: 500, color: '#8e8e93', align: 'right' });
      text(c, name, tx, y + h * 0.4, { size: u * 0.021, weight: 700, color: '#1d1d1f', max: tw - u * 0.085 });
      font(c, u * 0.022, 500);
      text(c, uiClip(c, msgs[j], tw), tx, y + h * 0.74, { size: u * 0.022, weight: 500, color: '#3a3a40' });
      c.restore();
    }
  }
});

/* ---------- 5. 댓글 달기 ---------- */
add({
  id: 'comment', cat: 'ui', ko: '댓글 달기', desc: '턱 아래 유리 댓글 상자에 글이 한 자씩 써지고, 커서가 게시를 누르면 댓글이 올라가 하트가 채워져요', thumbT: 5,
  fields: [
    { k: 'TEXT', ko: '댓글', v: '오늘 배운 질문법, 내일 꼭 써 볼게요!' },
    { k: 'NAME', ko: '쓴 사람', v: '6학년 1반 학생' }
  ],
  draw(A) {
    const { ctx: c, u, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const w = u * 0.56, h1 = u * 0.08, h2 = u * 0.11, gap = u * 0.022, hh = h1 + gap + h2;
    const sl = uiSlot(A, w, hh, ['D', 'R', 'L', 'U'], { dy: 1.35, ax: 0 });
    const x = sl.x, yC = sl.y, yI = sl.y + h2 + gap;
    const chars = Array.from(String(F.TEXT || '')), t0 = 0.5, tEnd = t0 + chars.length / 15, tp = tEnd + 0.75, th = tp + 0.75;
    const bw = u * 0.1, bh = h1 * 0.62, bx = x + w - h1 * 0.19 - bw, by = yI + (h1 - bh) / 2, bcx = bx + bw / 2, bcy = by + bh / 2;
    // 올라간 댓글 (게시 뒤)
    const pa = A.t - tp - 0.05;
    if (pa > 0) {
      const e = ease(pa / 0.55), yy = lerp(yI - h2 * 0.15, yC, e), p = u * 0.024;
      c.save(); c.globalAlpha *= ease(pa / 0.25);
      glass(A, x, yy, w, h2, u * 0.03, true);
      const d = u * 0.052, ax = x + p + d / 2, ay = yy + h2 / 2;
      uiAvatar(c, ax, ay, d, P);
      const tx = ax + d / 2 + u * 0.018, tw = x + w - p - u * 0.06 - tx;
      text(c, F.NAME, tx, yy + h2 * 0.4, { size: u * 0.019, weight: 700, color: 'rgba(255,255,255,.92)', max: tw - u * 0.06 });
      font(c, u * 0.019, 700); const nw = Math.min(c.measureText(F.NAME || '').width, tw - u * 0.06);
      text(c, '방금', tx + nw + u * 0.014, yy + h2 * 0.4, { size: u * 0.016, weight: 500, color: 'rgba(255,255,255,.45)' });
      font(c, u * 0.022, 500);
      text(c, uiClip(c, chars.join(''), tw), tx, yy + h2 * 0.73, { size: u * 0.022, weight: 500, color: 'rgba(255,255,255,.86)' });
      // 하트
      const hx = x + w - p - u * 0.016, hy = yy + h2 * 0.42, hs = u * 0.03, he = A.t - th;
      const pop = he > 0 && he < 0.45 ? 1 + 0.22 * Math.sin(Math.PI * he / 0.45) : 1;
      c.save(); c.translate(hx, hy); c.scale(pop, pop); c.translate(-hx, -hy);
      uiHeart(c, hx, hy, hs);
      if (he > 0) { c.save(); c.globalAlpha *= ease(he / 0.2); c.fillStyle = '#ee3b3b'; c.fill(); c.restore(); }
      else { c.lineWidth = Math.max(1, u * 0.0028); c.strokeStyle = 'rgba(255,255,255,.62)'; c.lineJoin = 'round'; c.stroke(); }
      c.restore();
      text(c, he > 0 ? '1' : '0', hx, yy + h2 * 0.8, { size: u * 0.015, weight: 600, color: he > 0 ? 'rgba(255,255,255,.8)' : 'rgba(255,255,255,.4)', align: 'center' });
      c.restore();
    }
    // 입력 상자
    c.save();
    if (enter(c, A, 0, x + w / 2, yI + h1 / 2)) {
      glass(A, x, yI, w, h1, h1 / 2, true);
      const d = h1 * 0.56, ax = x + h1 / 2, ay = yI + h1 / 2;
      uiAvatar(c, ax, ay, d, P);
      const ix = ax + d / 2 + u * 0.016, iw = bx - u * 0.016 - ix;
      const typed = A.t >= tp ? '' : chars.slice(0, Math.floor(clamp((A.t - t0) * 15, 0, chars.length))).join('');
      font(c, u * 0.023, 500);
      const tw = c.measureText(typed).width, over = tw > iw;
      c.save(); c.beginPath(); c.rect(ix, yI, iw, h1); c.clip();
      if (typed) text(c, typed, over ? ix + iw : ix, ay, { size: u * 0.023, weight: 500, color: '#ffffff', base: 'middle', align: over ? 'right' : 'left' });
      else text(c, '댓글 달기…', ix + u * 0.006, ay, { size: u * 0.023, weight: 500, color: 'rgba(255,255,255,.4)', base: 'middle' });
      const typing = A.t > t0 && A.t < tEnd + 0.1, cx2 = typed ? Math.min(ix + tw, ix + iw) + u * 0.003 : ix;
      c.globalAlpha *= typing ? 1 : 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(A.T * 3.4));
      c.fillStyle = mix(P, '#ffffff', 0.5); c.fillRect(cx2, ay - u * 0.015, Math.max(1, u * 0.0028), u * 0.03);
      c.restore();
      // 게시 단추 (글이 있을 때만 또렷)
      const pr = A.t - (tp - 0.07), sq = pr > 0 && pr < 0.3 ? 1 - 0.08 * Math.sin(Math.PI * pr / 0.3) : 1, on = typed ? 1 : 0.38;
      c.save(); c.translate(bcx, bcy); c.scale(sq, sq); c.translate(-bcx, -bcy);
      rr(c, bx, by, bw, bh, bh / 2); c.fillStyle = rgba(P, on); c.fill();
      text(c, '게시', bcx, bcy + u * 0.001, { size: u * 0.021, weight: 700, color: `rgba(255,255,255,${0.45 + 0.55 * on})`, align: 'center', base: 'middle' });
      c.restore();
      uiRipple(c, bcx, bcy, A.t - tp, u, 'rgba(255,255,255,.9)');
    }
    c.restore();
    // 커서
    const t1 = tEnd - 0.55, ca = ease((A.t - t1) / 0.3) * (1 - ease((A.t - tp - 1.0) / 0.6));
    if (ca > 0) {
      const btn = { x: bcx + bw * 0.12, y: bcy + bh * 0.1 };
      const cp = uiKeys([[t1, { x: btn.x + u * 0.09, y: btn.y + u * 0.11 }], [tp - 0.07, btn], [tp + 0.12, btn], [tp + 0.5, { x: btn.x + u * 0.03, y: btn.y + u * 0.04 }], [tp + 1.7, { x: btn.x + u * 0.07, y: btn.y + u * 0.09 }]], A.t);
      c.save(); c.globalAlpha *= ca; cursor(c, cp.x, cp.y, u * 0.05, A.t > tp - 0.07 && A.t < tp + 0.1); c.restore();
    }
  }
});

/* ---------- 6. 함께하기 단추 ---------- */
const flNext = s => {   // 마지막 숫자 묶음에 1 더하기 (쉼표 자리 그대로)
  const mt = /^(.*?)(\d[\d,]*)(\D*)$/.exec(String(s || ''));
  if (!mt) return null;
  const v = (parseInt(mt[2].replace(/,/g, ''), 10) || 0) + 1, raw = String(v);
  return { pre: mt[1], a: mt[2], b: mt[2].includes(',') ? raw.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : raw, post: mt[3] };
};
add({
  id: 'follow', cat: 'ui', ko: '함께하기 단추', desc: '어깨 옆 작은 프로필 카드의 함께하기 단추를 커서가 누르면 함께하는 중으로 바뀌고 숫자가 하나 올라요', cue: true,
  fields: [
    { k: 'NAME', ko: '이름', v: '쿼카쌤의 수업 연구실' },
    { k: 'BIO', ko: '한 줄 소개', v: '질문이 자라는 교실을 함께 만들어요' },
    { k: 'COUNT', ko: '숫자 줄 (예시)', v: '함께하는 선생님 1,283명' },
    { k: 'BTN', ko: '단추', v: '함께하기' },
    { k: 'DONE', ko: '누른 뒤', v: '함께하는 중' }
  ],
  draw(A) {
    const { ctx: c, u, F, P } = A;
    A.drawFrame();
    if (A.t <= 0) return;
    const w = u * 0.5, h = u * 0.255, p = u * 0.028;
    const sl = uiSlot(A, w, h, ['L', 'R', 'D', 'U'], { dy: 1.2, ax: -0.7 });
    const x = sl.x, y = sl.y + Math.sin(A.T * 1.05 + 1) * u * 0.0025;
    const cu = A.cues.find(v => v >= 1.3 && v < 3.6), tp = cu != null ? cu : 2.2, e = ease((A.t - tp - 0.05) / 0.45);
    const d = u * 0.08, px = x + p + d / 2, py = y + p + d / 2;
    const bh = u * 0.058, bx = x + p, bw = w - p * 2, by = y + h - p - bh, bcx = bx + bw / 2, bcy = by + bh / 2;
    const hit = { x: bx + bw * 0.68, y: bcy + bh * 0.08 };   // 커서가 누르는 자리
    c.save();
    if (enter(c, A, 0, x + w / 2, y + h / 2)) {
      glass(A, x, y, w, h, u * 0.034, false, 'rgba(255,255,255,.5)');
      // 동그라미 사진 (영상 장면) · 없으면 사람 아바타
      c.save(); c.shadowColor = 'rgba(16,24,48,.22)'; c.shadowBlur = u * 0.012; c.shadowOffsetY = u * 0.003; dot(c, px, py, d / 2 + u * 0.004, '#ffffff'); c.restore();
      c.save(); c.beginPath(); c.arc(px, py, d / 2, 0, Math.PI * 2); c.clip();
      if (A.thumbs.length) cover(c, A.thumbs[0], px - d / 2, py - d / 2, d, d); else uiAvatar(c, px, py, d, '#1f3460');
      c.restore();
      const tx = x + p + d + u * 0.022, tmax = x + w - p - tx;
      text(c, F.NAME, tx, py - u * 0.006, { size: u * 0.025, weight: 700, color: '#1d1d1f', max: tmax });
      // 숫자 줄: 바뀌는 자리만 위로 굴러 올라감
      const cn = flNext(F.COUNT), cy = py + u * 0.028, cs = u * 0.018;
      if (cn) {
        font(c, cs, 500);
        const k = ease((A.t - tp - 0.1) / 0.45);
        let i = 0; while (cn.a.length === cn.b.length && i < cn.a.length && cn.a[i] === cn.b[i]) i++;
        const head = cn.pre + cn.a.slice(0, i), hw = c.measureText(head).width;
        text(c, head, tx, cy, { size: cs, weight: 500, color: '#6e6e73' });
        const ta = cn.a.slice(i), tb = cn.b.slice(i), lh = cs * 1.2;
        c.save(); c.beginPath(); c.rect(tx + hw - 1, cy - lh * 0.95, u * 0.2, lh * 1.25); c.clip();
        if (k < 1) text(c, ta, tx + hw, cy - k * lh, { size: cs, weight: 500, color: '#6e6e73' });
        if (k > 0) text(c, tb, tx + hw, cy + (1 - k) * lh, { size: cs, weight: 700, color: P });
        c.restore();
        font(c, cs, 500); const tw2 = c.measureText(k > 0.5 ? tb : ta).width;
        text(c, cn.post + ' · 예시', tx + hw + tw2, cy, { size: cs, weight: 500, color: '#6e6e73' });
      }
      font(c, u * 0.021, 500);
      text(c, uiClip(c, F.BIO, w - p * 2), x + p, by - u * 0.022, { size: u * 0.021, weight: 500, color: '#3a3a40' });
      // 단추 (카드 폭 그대로): 코발트 → 옅은 회색, 글자는 엇갈려 바뀜
      const pr = A.t - (tp - 0.07), sq = pr > 0 && pr < 0.3 ? 1 - 0.035 * Math.sin(Math.PI * pr / 0.3) : 1;
      c.save(); c.translate(bcx, bcy); c.scale(sq, sq); c.translate(-bcx, -bcy);
      rr(c, bx, by, bw, bh, bh / 2); c.fillStyle = mix(P, '#eceef3', e); c.fill();
      if (e > 0) { rr(c, bx + 0.5, by + 0.5, bw - 1, bh - 1, bh / 2); c.lineWidth = Math.max(1, u * 0.0014); c.strokeStyle = `rgba(29,29,31,${0.1 * e})`; c.stroke(); }
      c.save(); c.beginPath(); c.rect(bx, by, bw, bh); c.clip();
      if (e < 1) { c.save(); c.globalAlpha *= 1 - e; text(c, F.BTN, bcx, bcy - e * bh * 0.4 + u * 0.001, { size: u * 0.022, weight: 700, color: '#ffffff', align: 'center', base: 'middle', max: bw * 0.8 }); c.restore(); }
      if (e > 0) {
        c.save(); c.globalAlpha *= e;
        font(c, u * 0.022, 700); const dw = Math.min(bw * 0.7, c.measureText(F.DONE || '').width), gx = bcx - (dw + u * 0.028) / 2, yy = bcy + (1 - e) * bh * 0.4;
        uiTick(c, gx + u * 0.009, yy, u * 0.011, ease((A.t - tp - 0.25) / 0.3), P, u * 0.0034);
        text(c, F.DONE, gx + u * 0.028, yy + u * 0.001, { size: u * 0.022, weight: 700, color: '#1d1d1f', base: 'middle', max: bw * 0.7 });
        c.restore();
      }
      c.restore();
      c.restore();
      uiRipple(c, hit.x, hit.y, A.t - tp, u, 'rgba(255,255,255,.9)');
    }
    c.restore();
    // 커서
    const ca = ease((A.t - 0.6) / 0.3) * (1 - ease((A.t - tp - 1.1) / 0.6));
    if (ca > 0) {
      const cp = uiKeys([[0.6, { x: hit.x + u * 0.12, y: hit.y + u * 0.12 }], [tp - 0.07, hit], [tp + 0.12, hit], [tp + 0.5, { x: hit.x + u * 0.035, y: hit.y + u * 0.045 }], [tp + 1.8, { x: hit.x + u * 0.08, y: hit.y + u * 0.1 }]], A.t);
      c.save(); c.globalAlpha *= ca; cursor(c, cp.x, cp.y, u * 0.05, A.t > tp - 0.07 && A.t < tp + 0.1); c.restore();
    }
  }
});
}

/* ==== fx_ui2.js ==== */
/* 유리·UI 2: 수업 영수증 · 3·2·1 플립 · 티어 리스트 · 선택 상자 · 실시간 투표 · 하루 다이얼 (종이·판·표·도구·투표·시계, 서로 다른 결로) */
{
const u2Last = {}, u2C = new Map();

// 판(w×h)을 얼굴 원(f.r*1.3) 밖 어디에 둘지: order(right·left·above·below) 가운데 가장 크게 들어가는 곳 (앞 순서를 조금 더 좋아함)
// o.y: 옆에 둘 때 판 가운데 높이(기본 얼굴 높이) 또는 'top' · o.x: 위·아래에 둘 때 0~1(왼~오른쪽), 'side'면 얼굴 반대쪽, 없으면 얼굴 가운데
// o.hug: 옆에 둘 때 'in'이면 얼굴 쪽에 붙임(기본은 화면 끝)
function u2Spot(A, id, w, h, order, o = {}) {
  const { W, H, u, f } = A, m = u * 0.045, g = u * 0.022, fr = f.r * 1.3;
  const box = {
    right: [f.x + fr + g, m, W - m, H - m], left: [m, m, f.x - fr - g, H - m],
    above: [m, m, W - m, f.y - fr - g], below: [m, f.y + fr + g, W - m, H - m]
  };
  const key = id + W + 'x' + H + ':' + Math.round(f.r / u * 20), last = u2Last[key];
  let best = null;
  order.forEach((k, i) => {
    const b = box[k], rw = b[2] - b[0], rh = b[3] - b[1];
    if (rw < u * 0.1 || rh < u * 0.1) return;
    const s = Math.min(o.max || 1, rw / w, rh / h), sc = s * (1 - i * 0.05) * (k === last ? 1.25 : 1);   // 한번 정한 자리는 웬만하면 지킴 (얼굴이 흔들려도 판이 좌우로 뛰지 않게)
    if (!best || sc > best.sc) best = { k, s, sc, b };
  });
  if (!best) best = { k: 'right', s: Math.min(1, (W - m * 2) / w, (H - m * 2) / h), b: [m, m, W - m, H - m] };
  u2Last[key] = best.k;
  const { k, s, b } = best, ww = w * s, hh = h * s;
  let x, y;
  if (k === 'above' || k === 'below') {
    const ax = o.x === 'side' ? (f.x < W * 0.56 ? 1 : 0) : o.x;   // 얼굴이 가운데쯤이면 늘 오른쪽 (좌우로 뛰지 않게)
    x = ax == null ? clamp(f.x - ww / 2, b[0], b[2] - ww) : b[0] + (b[2] - b[0] - ww) * ax;
    y = k === 'above' ? (o.y === 'top' ? b[1] : b[3] - hh) : b[1];
  } else {
    x = k === 'left' ? (o.hug === 'in' ? b[2] - ww : b[0]) : (o.hug === 'in' ? b[0] : b[2] - ww);
    const cy = o.y === 'top' ? -1e9 : o.y != null ? o.y : f.y;
    y = clamp(cy - hh / 2, b[1], b[3] - hh);
  }
  return { x, y, s, k, w: ww, h: hh };
}
// 숫자는 같은 폭 칸에 넣어 오른쪽 맞춤 (영수증·퍼센트 숫자가 바뀌어도 줄이 흔들리지 않게)
function u2Tab(c, s, x, y, size, weight, color) {
  font(c, size, weight); c.fillStyle = color; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  const dw = c.measureText('0').width, ch = Array.from(String(s == null ? '' : s));
  const ws = ch.map(k => (/\d/.test(k) ? dw : c.measureText(k).width));
  let px = x - ws.reduce((a, v) => a + v, 0);
  ch.forEach((k, i) => { c.fillText(k, px + (ws[i] - c.measureText(k).width) / 2, y); px += ws[i]; });
}
// 낱말 단위로 줄 나누기 (넘치는 것은 마지막 줄에 모음)
function u2Wrap(c, s, maxW, size, weight, lines = 2) {
  font(c, size, weight);
  const out = []; let cur = '';
  String(s || '').split(/\s+/).filter(Boolean).forEach(wd => { const nx = cur ? cur + ' ' + wd : wd; if (!cur || c.measureText(nx).width <= maxW) cur = nx; else { out.push(cur); cur = wd; } });
  if (cur) out.push(cur);
  if (out.length > lines) { const rest = out.slice(lines - 1).join(' '); out.length = lines - 1; out.push(rest); }
  return out;
}
// 박자: 첫 시각부터 gap초마다. 그 언저리에 말 시작이 있으면 거기에 맞춤
function u2Beat(A, n, first, gap) {
  const out = [first], cs = A.cues; let j = 0;
  for (let i = 1; i < n; i++) {
    const prev = out[i - 1];
    while (j < cs.length && cs[j] < prev + gap * 0.72) j++;
    out.push(j < cs.length && cs[j] <= prev + gap * 1.3 ? cs[j++] : prev + gap);
  }
  return out;
}

/* ---------- 1. 수업 영수증 ---------- */
add({
  id: 'receipt', cat: 'ui', ko: '수업 영수증', desc: '오른쪽 위 틈에서 흰 영수증이 한 줄씩 인쇄되며 내려와요',
  fields: [
    { k: 'TITLE', ko: '제목', v: '오늘 수업 영수증' },
    { k: 'ITEMS', ko: '항목', v: ['질문 열기', '모둠 토의', '발표와 피드백', '성찰 쓰기'], list: true },
    { k: 'MINS', ko: '항목별 시간', v: ['5분', '15분', '12분', '8분'], list: true },
    { k: 'TOTAL', ko: '합계', v: '40분' }
  ],
  draw(A) {
    const { ctx: c, u, F, P, t } = A;
    A.drawFrame();
    if (t <= 0) return;
    const items = A.list(F.ITEMS).slice(0, 7), mins = Array.isArray(F.MINS) ? F.MINS : String(F.MINS || '').split('\n'), n = items.length;
    // 종이 안 줄 자리 (종이 위끝에서, u 기준)
    const PW = 0.3, IT = 0.142, ST = 0.034, R2 = (n ? IT + (n - 1) * ST : 0.11) + 0.026, TB = R2 + 0.052, BT = TB + 0.03, CB = BT + 0.056, H0 = CB + 0.032;
    const Z = 1.18, sp = u2Spot(A, 'receipt', u * (PW + 0.028) * Z, u * (H0 + 0.012) * Z, ['right', 'above', 'left'], { y: 'top', x: 1 });
    const q = u * sp.s * Z, sw = (PW + 0.028) * q, sh = 0.016 * q, sx = sp.x, sy = sp.y;
    const px = sx + 0.014 * q, pw = PW * q, py = sy + sh / 2, ph = H0 * q;
    // 종이 나오는 정도: 한 줄씩 툭툭 밀려 나옴
    const pr = clamp((t - 0.35) / 1.5), NS = 9, fd = pr >= 1 ? 1 : Math.min(1, (Math.floor(pr * NS) + ease((pr * NS % 1) * 1.7)) / NS);
    const L = ph * fd, tooth = Math.min(0.011 * q, L), yb = py + L - tooth;
    c.save();
    if (!enter(c, A, 0, sx + sw / 2, sy, 0.02)) { c.restore(); return; }
    if (L > 0.5) {
      c.save();
      const sway = 0.0045 * Math.sin(A.T * 0.8) * ease((t - 1.9) / 1.2);   // 다 나온 뒤 아주 살짝 흔들림
      c.translate(px + pw / 2, py); c.rotate(sway); c.translate(-(px + pw / 2), -py);
      const nT = Math.max(8, Math.round(pw / (0.017 * q))), tw = pw / nT;
      const path = () => {
        c.beginPath(); c.moveTo(px, py); c.lineTo(px + pw, py); c.lineTo(px + pw, yb);
        for (let i = 0; i < nT; i++) { const x0 = px + pw - i * tw; c.lineTo(x0 - tw / 2, yb + tooth); c.lineTo(x0 - tw, yb); }
        c.closePath();
      };
      c.save(); c.shadowColor = 'rgba(16,24,48,.24)'; c.shadowBlur = 0.03 * q; c.shadowOffsetY = 0.012 * q; path(); c.fillStyle = '#ffffff'; c.fill(); c.restore();
      c.save(); path(); c.clip();
      let g = c.createLinearGradient(0, py, 0, py + ph); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#f4f5f7'); c.fillStyle = g; c.fillRect(px, py, pw, ph);
      const lx = px + 0.024 * q, rx = px + pw - 0.024 * q, mw = rx - lx, ga = c.globalAlpha;
      const row = (yy, fn) => { const Y = py + yy * q, a = clamp((py + L - Y) / (0.03 * q)); if (a <= 0) return; c.globalAlpha = ga * a; fn(Y); c.globalAlpha = ga; };
      const dash = Y => { c.save(); c.setLineDash([0.006 * q, 0.0045 * q]); c.lineWidth = Math.max(1, 0.0016 * q); c.strokeStyle = '#c7c7cc'; c.beginPath(); c.moveTo(lx, Y); c.lineTo(rx, Y); c.stroke(); c.restore(); };
      row(0.058, Y => text(c, F.TITLE, px + pw / 2, Y, { size: 0.024 * q, weight: 800, color: '#1d1d1f', align: 'center', max: mw }));
      row(0.084, Y => text(c, today() + ' · 예시', px + pw / 2, Y, { size: 0.0135 * q, weight: 500, color: '#8e8e93', align: 'center', max: mw }));
      row(0.106, dash);
      items.forEach((s, i) => row(IT + i * ST, Y => {
        text(c, s, lx, Y, { size: 0.0178 * q, weight: 500, color: '#1d1d1f', max: mw - 0.07 * q });
        if (mins[i]) u2Tab(c, String(mins[i]).trim(), rx, Y, 0.0178 * q, 600, '#1d1d1f');
      }));
      row(R2, dash);
      const tTot = 0.35 + 1.5 * (TB / H0);
      row(TB, Y => {
        text(c, '합계', lx, Y, { size: 0.0195 * q, weight: 700, color: '#1d1d1f' });
        u2Tab(c, roll(F.TOTAL, ease((t - tTot) / 0.8)), rx, Y, 0.038 * q, 800, P);
      });
      row(BT + 0.034, () => {   // 바코드 (가운데 맞춤)
        const bu = Math.max(1, 0.0026 * q), bars = []; let tot = 0;
        for (let i = 0; i < 90; i++) { const bw = bu * (1 + Math.floor(A.rnd(i + 3) * 3)), gp = bu * (1 + Math.floor(A.rnd(i + 71) * 2.2)); if (tot + bw > mw) break; bars.push([tot, bw]); tot += bw + gp; }
        const ox = lx + (mw - tot) / 2; c.fillStyle = '#1d1d1f';
        bars.forEach(([bx, bw]) => c.fillRect(ox + bx, py + BT * q, bw, 0.034 * q));
      });
      row(CB, Y => text(c, 'QUOKA · NO.0412', px + pw / 2, Y, { size: 0.0118 * q, weight: 400, fam: MONO, color: '#8e8e93', align: 'center', max: mw }));
      // 틈 바로 아래 그늘 · 나오는 동안 아래끝 말림 그늘
      g = c.createLinearGradient(0, py, 0, py + 0.024 * q); g.addColorStop(0, 'rgba(0,0,0,.18)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(px, py, pw, 0.024 * q);
      if (fd < 1) { g = c.createLinearGradient(0, yb - 0.03 * q, 0, yb + tooth); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.06)'); c.fillStyle = g; c.fillRect(px, yb - 0.03 * q, pw, 0.03 * q + tooth); }
      c.restore();
      c.restore();
    }
    // 인쇄 틈
    c.save(); c.shadowColor = 'rgba(0,0,0,.32)'; c.shadowBlur = 0.02 * q; c.shadowOffsetY = 0.006 * q;
    rr(c, sx, sy, sw, sh, sh / 2); const g2 = c.createLinearGradient(0, sy, 0, sy + sh); g2.addColorStop(0, '#3a3a3f'); g2.addColorStop(1, '#111114'); c.fillStyle = g2; c.fill(); c.restore();
    c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(sx + sh / 2, sy + Math.max(1, sh * 0.14), sw - sh, Math.max(1, q * 0.0012));
    c.restore();
  }
});

/* ---------- 2. 3·2·1 플립 ---------- */
// 플립 카드 한 장 (위아래 반쪽 결이 다르고 가운데 접힘선). 크기·글자·색마다 한 번만 그림
function u2Card(ch, w, h, bg, sz) {
  const key = ['f', ch, Math.round(w), Math.round(h), bg, Math.round(sz || 0)].join('|');
  let im = u2C.get(key);
  if (im) return im;
  if (u2C.size > 60) u2C.clear();
  im = mk(w, h);
  const x = im.getContext('2d'), cw = im.width, ch2 = im.height, r = Math.min(cw, ch2) * 0.1;
  x.save(); rr(x, 0, 0, cw, ch2, r); x.clip();
  const g = x.createLinearGradient(0, 0, 0, ch2);
  g.addColorStop(0, mix(bg, '#ffffff', 0.1)); g.addColorStop(0.5, bg); g.addColorStop(0.5, mix(bg, '#000000', 0.14)); g.addColorStop(1, mix(bg, '#ffffff', 0.03));
  x.fillStyle = g; x.fillRect(0, 0, cw, ch2);
  if (ch) {
    font(x, sz || ch2 * 0.6, 700); const mt = x.measureText(ch);
    x.fillStyle = '#f5f5f7'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.fillText(ch, cw / 2, ch2 / 2 + ((mt.actualBoundingBoxAscent || ch2 * 0.42) - (mt.actualBoundingBoxDescent || 0)) / 2);
  }
  const lw = Math.max(2, ch2 * 0.012);
  x.fillStyle = 'rgba(0,0,0,.62)'; x.fillRect(0, ch2 / 2 - lw / 2, cw, lw);
  x.fillStyle = 'rgba(255,255,255,.07)'; x.fillRect(0, ch2 / 2 + lw / 2, cw, Math.max(1, lw * 0.4));
  [0, cw].forEach(ex => { x.beginPath(); x.arc(ex, ch2 / 2, lw * 1.6, 0, Math.PI * 2); x.fillStyle = 'rgba(0,0,0,.55)'; x.fill(); });   // 옆 경첩 홈
  x.restore();
  x.save(); rr(x, 0.5, 0.5, cw - 1, ch2 - 1, r); x.lineWidth = 1; x.strokeStyle = 'rgba(255,255,255,.08)'; x.stroke(); x.restore();
  u2C.set(key, im);
  return im;
}
// a → b 넘김 (k 0~1): 위 덮개가 앞으로 접혀 내려오고, 새 아래 덮개가 내려앉음
function u2Flip(c, a, b, x, y, w, h, k) {
  if (!a || k >= 1) { c.drawImage(b, x, y, w, h); return; }
  const iw = b.width, ih = b.height, hh = h / 2;
  c.drawImage(b, 0, 0, iw, ih / 2, x, y, w, hh);
  c.drawImage(a, 0, ih / 2, iw, ih / 2, x, y + hh, w, hh);
  const cs = Math.cos(Math.PI * clamp(k));
  if (cs > 0) {   // 덮개가 내려오는 동안 아래 반쪽에 그늘
    c.save(); rr(c, x, y, w, h, Math.min(w, h) * 0.1); c.clip(); c.fillStyle = `rgba(0,0,0,${(0.3 * (1 - cs)).toFixed(3)})`; c.fillRect(x, y + hh, w, hh); c.restore();
  }
  c.save(); c.translate(x + w / 2, y + hh); c.scale(1 + 0.05 * (1 - Math.abs(cs)), Math.max(0.002, Math.abs(cs)));
  c.filter = `brightness(${(0.55 + 0.45 * Math.abs(cs)).toFixed(3)})`;
  if (cs > 0) c.drawImage(a, 0, 0, iw, ih / 2, -w / 2, -hh, w, hh);
  else c.drawImage(b, 0, ih / 2, iw, ih / 2, -w / 2, 0, w, hh);
  c.restore();
}
// 끝 글을 두 칸에 나눔 ('시작!' → '시' '작!')
function u2Toks(s) {
  const out = [];
  Array.from(String(s || '').trim()).forEach(ch => { if (/[!?.,~…]/.test(ch) && out.length) out[out.length - 1] += ch; else if (ch.trim()) out.push(ch); });
  if (out.length <= 1) return [out[0] || '', ''];
  const h = Math.ceil(out.length / 2);
  return [out.slice(0, h).join(''), out.slice(h).join('')];
}
add({
  id: 'flip', cat: 'ui', ko: '3·2·1 플립', desc: '머리 위 플립 시계가 3·2·1로 넘어가다 "시작!"으로 바뀌어요', cue: true, thumbT: 4.4,
  fields: [
    { k: 'FROM', ko: '시작 숫자', v: 3, num: [1, 10, 1] },
    { k: 'END', ko: '마지막 글', v: '시작!' },
    { k: 'LABEL', ko: '위 이름표', v: '수업 시작까지' }
  ],
  draw(A) {
    const { ctx: c, u, f, F, P, t } = A;
    A.drawFrame();
    if (t <= 0) return;
    const from = Math.round(clamp(+F.FROM || 3, 1, 99)), DARK = '#1c1c1f', seq = [];
    for (let v = from; v >= 1; v--) seq.push({ ch: String(v).padStart(2, '0').split(''), bg: DARK });
    seq.push({ ch: u2Toks(F.END || '시작!'), bg: P });
    const ts = u2Beat(A, seq.length, 0.3, 1);   // 말 시작이 그 언저리면 맞추고, 아니면 1초마다
    let i = -1;
    ts.forEach((v, j) => { if (t >= v) i = j; });
    const sp = u2Spot(A, 'flip', u * 0.292, u * 0.258, ['above', 'right', 'left'], { y: f.y - f.r * 0.35 });
    const q = u * sp.s, cw = 0.14 * q, chh = 0.19 * q, gx = 0.012 * q, x0 = sp.x, ly = sp.y, cy0 = sp.y + 0.068 * q;
    seq.forEach(e => { e.sz = Math.min(...e.ch.filter(Boolean).map(s => fitSize(c, s, cw * 0.8, chh * 0.66, 700)), chh * 0.66); });   // 두 칸 글자 크기를 같게
    c.save();
    if (!enter(c, A, 0, x0 + sp.w / 2, sp.y + sp.h / 2)) { c.restore(); return; }
    if (F.LABEL) {
      const fin = i >= seq.length - 1, ls = 0.02 * q;
      font(c, ls, 600);
      const lw = Math.min(sp.w, c.measureText(F.LABEL).width + 0.06 * q), lh = 0.048 * q, lx = x0 + sp.w / 2 - lw / 2;
      glass(A, lx, ly, lw, lh, lh / 2, true);
      dot(c, lx + 0.021 * q, ly + lh / 2, 0.0055 * q, fin ? mix(P, '#ffffff', 0.3) : 'rgba(255,255,255,.45)');
      text(c, F.LABEL, lx + lw / 2 + 0.009 * q, ly + lh / 2, { size: ls, weight: 600, color: 'rgba(255,255,255,.88)', align: 'center', base: 'middle', max: lw - 0.05 * q });
    }
    for (let ci = 0; ci < 2; ci++) {
      const x = x0 + ci * (cw + gx), cur = i >= 0 ? seq[i] : null, prev = i >= 1 ? seq[i - 1] : null;
      let b = cur ? u2Card(cur.ch[ci], cw, chh, cur.bg, cur.sz) : u2Card('', cw, chh, DARK), a = null, k = 1;
      if (cur) {
        a = prev ? u2Card(prev.ch[ci], cw, chh, prev.bg, prev.sz) : u2Card('', cw, chh, DARK);
        k = a === b ? 1 : (t - ts[i] - ci * 0.05) / 0.46;   // 오른쪽 칸이 아주 조금 늦게 넘어감
        if (k <= 0) { b = a; a = null; k = 1; }
      }
      c.save(); c.shadowColor = 'rgba(0,0,0,.38)'; c.shadowBlur = 0.03 * q; c.shadowOffsetY = 0.012 * q;
      rr(c, x + 1, cy0 + 1, cw - 2, chh - 2, Math.min(cw, chh) * 0.1); c.fillStyle = '#111114'; c.fill(); c.restore();
      u2Flip(c, a, b, x, cy0, cw, chh, k);
    }
    c.restore();
  }
});

/* ---------- 3. 티어 리스트 ---------- */
const U2TIER = [['S', '#c8102e'], ['A', '#1f3460'], ['B', '#1d48c8'], ['C', '#8e8e93']];
add({
  id: 'tier', cat: 'ui', ko: '티어 리스트', desc: '얼굴 옆 S·A·B·C 표에 활동 카드가 하나씩 떨어지고, 마지막 카드는 S로 올라가요', cue: true, thumbT: 5,
  fields: [
    { k: 'TITLE', ko: '표 제목', v: '이번 주 수업 활동 · 예시' },
    { k: 'ITEMS', ko: '항목 (/ 뒤에 S·A·B·C)', v: ['짝 토의/A', '활동지/B', '퀴즈 게임/A', '영상 보기/C', '받아쓰기/B'], list: true },
    { k: 'BEST', ko: '마지막에 S로 올라갈 항목', v: '모둠 프로젝트' }
  ],
  draw(A) {
    const { ctx: c, u, f, F, t } = A;
    A.drawFrame();
    if (t <= 0) return;
    const DEF = 'ABACBA', best = String(F.BEST || '').trim();
    const its = A.list(F.ITEMS).slice(0, 8).map((s, i) => {
      const m = /^(.*?)\s*[\/·|:]\s*([SABCsabc])\s*$/.exec(s);
      return { s: (m ? m[1] : s).trim(), tier: 'SABC'.indexOf((m ? m[2] : DEF[i % DEF.length]).toUpperCase()) };
    });
    const n = its.length, PW = 0.56, PH = 0.02 * 2 + 0.052 + 4 * 0.074 + 3 * 0.008;
    const sp = u2Spot(A, 'tier', u * PW, u * PH, ['right', 'left', 'above', 'below'], { y: f.y });
    const q = u * sp.s, x = sp.x, y = sp.y, w = sp.w, h = sp.h, p = 0.02 * q, rh = 0.074 * q, rg = 0.008 * q, lw = 0.072 * q;
    const laneX = x + p + lw + 0.008 * q, laneW = x + w - p - laneX, rowY = i => y + p + 0.052 * q + i * (rh + rg);
    // 때: 카드는 차례로 떨어지고, 마지막 카드는 다음 말 시작에 S로 올라감
    const tD = its.map((_, i) => 0.55 + i * 0.32), tB = 0.55 + n * 0.32 + 0.2;
    const cue = A.cues.find(v => v >= tB + 0.9 && v <= tB + 2.2), tR = cue != null ? cue : tB + 1.4;
    // 카드 자리
    const cs = 0.021 * q, chH = rh * 0.64, cpad = 0.018 * q, cg = 0.008 * q;
    font(c, cs, 600);
    const slots = [[], [], [], []];
    its.forEach((it, i) => slots[Math.max(0, it.tier)].push({ s: it.s, i }));
    if (best) slots[2].push({ s: best, i: n });
    const pos = {};
    slots.forEach((Ls, ti) => {
      const ws = Ls.map(o => c.measureText(o.s).width + cpad * 2), tot = ws.reduce((a, v) => a + v, 0) + cg * Math.max(0, Ls.length - 1), room = laneW - 0.02 * q, k = tot > room ? room / tot : 1;
      let xx = laneX + 0.01 * q;
      Ls.forEach((o, j) => { pos[o.i] = { x: xx, y: rowY(ti) + rh / 2, w: ws[j] * k }; xx += (ws[j] + cg) * k; });
    });
    c.save();
    if (!enter(c, A, 0, x + w / 2, y + h / 2)) { c.restore(); return; }
    glass(A, x, y, w, h, 0.03 * q);
    text(c, F.TITLE, x + p + 0.004 * q, y + p + 0.032 * q, { size: 0.023 * q, weight: 700, color: '#1d1d1f', max: w - p * 2 });
    const land = best ? ease((t - tR - 0.6) / 0.45) : 0;
    U2TIER.forEach(([Lt, col], ti) => {
      const ry = rowY(ti), e = ease((t - 0.12 - ti * 0.07) / 0.4);
      if (e <= 0) return;
      const ga = c.globalAlpha; c.globalAlpha = ga * e;
      rr(c, x + p, ry, lw, rh, 0.013 * q); c.fillStyle = col; c.fill();
      text(c, Lt, x + p + lw / 2, ry + rh / 2 + 0.017 * q, { size: 0.05 * q, weight: 400, fam: LATIN_SERIF, color: '#ffffff', align: 'center' });
      rr(c, laneX, ry, laneW, rh, 0.013 * q); c.fillStyle = 'rgba(0,0,0,.045)'; c.fill();
      if (ti === 0 && land > 0) { rr(c, laneX, ry, laneW, rh, 0.013 * q); c.fillStyle = `rgba(200,16,46,${(0.07 * land).toFixed(3)})`; c.fill(); }
      c.globalAlpha = ga;
    });
    const chip = (s, cx, cy, ww, al, rot, sc, dk) => {
      if (al <= 0) return;
      c.save(); c.globalAlpha *= al; c.translate(cx + ww / 2, cy); c.rotate(rot); c.scale(sc, sc);
      c.shadowColor = `rgba(16,24,48,${(0.16 + 0.12 * (sc - 1) / 0.07).toFixed(3)})`; c.shadowBlur = 0.014 * q * (1 + (sc - 1) * 8); c.shadowOffsetY = 0.005 * q * (1 + (sc - 1) * 8);
      rr(c, -ww / 2, -chH / 2, ww, chH, 0.012 * q); c.fillStyle = mix('#ffffff', '#1d1d1f', dk); c.fill();
      c.shadowColor = 'transparent';
      text(c, s, 0, 0.0008 * q, { size: cs, weight: 600, color: dk > 0.5 ? '#ffffff' : '#1d1d1f', align: 'center', base: 'middle', max: ww - cpad * 1.2 });
      c.restore();
    };
    its.forEach((it, i) => {
      const d = t - tD[i];
      if (d <= 0) return;
      const o = pos[i], fall = (1 - spring(d * 1.3)) * 0.1 * q;
      chip(it.s, o.x, o.y - fall, o.w, ease(d / 0.18), (A.rnd(i + 5) - 0.5) * 0.18 * (1 - ease(d / 0.55)), 1, 0);
    });
    if (best && t > tB) {
      const d = t - tB, o = pos[n], k = easeIO((t - tR) / 0.75), kx = easeIO((t - tR - 0.08) / 0.7);
      const fall = (1 - spring(d * 1.3)) * 0.1 * q, sw = Math.min(o.w, laneW - 0.02 * q);
      let sx = laneX + 0.01 * q;   // S 줄에 이미 카드가 있으면 그 뒤로
      slots[0].forEach(z => { if (z.i < n) sx = pos[z.i].x + pos[z.i].w + cg; });
      sx = Math.min(sx, laneX + laneW - sw - 0.01 * q);
      chip(best, lerp(o.x, sx, kx), lerp(o.y - fall, rowY(0) + rh / 2, k), lerp(o.w, sw, k), ease(d / 0.18), (A.rnd(n + 5) - 0.5) * 0.18 * (1 - ease(d / 0.55)), 1 + 0.07 * Math.sin(Math.PI * k), land);
    }
    c.restore();
  }
});

/* ---------- 4. 선택 상자 ---------- */
add({
  id: 'select', cat: 'ui', ko: '선택 상자', desc: '얼굴 옆 큰 숫자를 파란 선택 상자가 잡고, 커서가 모서리를 끌어 숫자를 키워요', thumbT: 3.2,
  fields: [
    { k: 'NUM', ko: '큰 숫자', v: '87%' },
    { k: 'NOTE', ko: '숫자 설명', v: '과제 제출률 · 예시' }
  ],
  draw(A) {
    const { ctx: c, W, u, f, F, P, t } = A;
    A.drawFrame();
    if (t <= 0) return;
    const num = String(F.NUM || ''), note = String(F.NOTE || '');
    if (!num && !note) return;
    // 다 키웠을 때 크기 (u 기준)
    const S1 = 0.19, NS = S1 * 0.15;
    font(c, u * S1, 800);
    const mt = c.measureText(num), asc = num ? (mt.actualBoundingBoxAscent || u * S1 * 0.72) / u : 0, nw = mt.width / u;
    font(c, u * NS, 600);
    const tw = c.measureText(note).width / u, pad = S1 * 0.13, gapN = note ? NS * 1.75 : 0;
    const bw = Math.max(nw, tw) + pad * 2, bh = asc + gapN + pad * 2;
    const sp = u2Spot(A, 'select', u * (bw + 0.03), u * (bh + 0.085), ['right', 'left', 'above', 'below'], { y: f.y - f.r * 0.15, hug: 'in' });
    const q = u * sp.s, fw = bw * q, fh = bh * q, fx = sp.x + 0.015 * q, fy = sp.y + 0.015 * q;
    // 얼굴 쪽 모서리를 고정하고, 반대 모서리를 끌어 키움
    const side = sp.k === 'left' || sp.k === 'right';
    const ax = side ? (f.x > fx + fw / 2 ? 1 : 0) : (f.x > W * 0.62 ? 1 : 0), ay = side ? (f.y > fy + fh / 2 ? 1 : 0) : (sp.k === 'above' ? 1 : 0);
    const tIn = 0.95, tAt = 1.42, tP = 1.5, tE = 2.5, tUp = 2.55;
    const k = lerp(0.62, 1, easeIO((t - tP) / (tE - tP))), w = fw * k, h = fh * k;
    const ancX = ax ? fx + fw : fx, ancY = ay ? fy + fh : fy, bx = ax ? ancX - w : ancX, by = ay ? ancY - h : ancY;
    const hx = ax ? bx : bx + w, hy = ay ? by : by + h, pressed = t >= tAt + 0.04 && t < tUp;
    // 숫자 (흰 글자에 옅은 그림자)
    const ea = ease((t - 0.05) / 0.45);
    if (ea > 0) {
      const kk = q * k, ox = bx + pad * kk, oy = by + pad * kk + asc * kk + (1 - ea) * 0.02 * q;
      c.save(); c.globalAlpha *= ea;
      c.shadowColor = 'rgba(0,0,0,.32)'; c.shadowBlur = 0.03 * kk; c.shadowOffsetY = 0.006 * kk;
      if (num) text(c, num, ox, oy, { size: S1 * kk, weight: 800, color: '#ffffff' });
      if (note) text(c, note, ox + 0.003 * kk, oy + NS * 1.6 * kk, { size: NS * kk, weight: 600, color: 'rgba(255,255,255,.92)' });
      c.restore();
    }
    // 선택 상자 + 손잡이 8개
    const eb = ease((t - 0.55) / 0.4);
    if (eb > 0) {
      c.save(); c.globalAlpha *= Math.min(1, eb * 1.6);
      const per = 2 * (w + h); c.setLineDash([per * eb, per]); c.lineWidth = Math.max(1.5, 0.003 * q); c.strokeStyle = P;
      c.beginPath(); c.rect(bx, by, w, h); c.stroke(); c.setLineDash([]);
      const hs = 0.0135 * q;
      [[bx, by], [bx + w / 2, by], [bx + w, by], [bx + w, by + h / 2], [bx + w, by + h], [bx + w / 2, by + h], [bx, by + h], [bx, by + h / 2]].forEach(([x, y], i) => {
        const e = clamp(spring((t - 0.72 - i * 0.035) * 1.4), 0, 1.2);
        if (e <= 0) return;
        const drag = Math.abs(x - hx) < 0.5 && Math.abs(y - hy) < 0.5, s = hs * e * (drag && pressed ? 1.2 : 1);
        c.fillStyle = drag && pressed ? P : '#ffffff'; c.fillRect(x - s / 2, y - s / 2, s, s);
        c.lineWidth = Math.max(1, 0.0022 * q); c.strokeStyle = drag && pressed ? '#ffffff' : P; c.strokeRect(x - s / 2, y - s / 2, s, s);
      });
      c.restore();
    }
    // 크기 알약
    const ep = ease((t - 0.85) / 0.35);
    if (ep > 0) {
      const lab = Math.round(w) + ' × ' + Math.round(h), ps = 0.0165 * q;
      font(c, ps, 500, MONO);
      const pw = c.measureText(lab).width + 0.028 * q, ph = 0.034 * q, pxx = bx + w / 2 - pw / 2, pyy = by + h + 0.018 * q;
      c.save(); c.globalAlpha *= ep;
      rr(c, pxx, pyy, pw, ph, ph / 2); c.fillStyle = P; c.fill();
      text(c, lab, bx + w / 2, pyy + ph / 2 + 0.0006 * q, { size: ps, weight: 500, fam: MONO, color: '#ffffff', align: 'center', base: 'middle' });
      c.restore();
    }
    // 커서: 바깥에서 와서 손잡이를 잡고 끌었다 놓고 물러남
    if (t > tIn) {
      const dx = ax ? -1 : 1, dy = ay ? -1 : 1;
      let cx = hx, cy = hy, al = ease((t - tIn) / 0.2);
      if (t < tAt) { const e = easeIO((t - tIn) / (tAt - tIn)); cx = hx + dx * 0.13 * q * (1 - e); cy = hy + (dy * 0.06 * q + 0.04 * q) * (1 - e); }
      else if (t > tUp + 0.15) { const e = easeIO((t - tUp - 0.15) / 0.7); cx = hx + dx * 0.05 * q * e; cy = hy + 0.06 * q * e; al *= 1 - ease((t - tUp - 0.5) / 0.6); }
      if (al > 0) { c.save(); c.globalAlpha *= al; cursor(c, cx, cy, 0.036 * q, pressed); c.restore(); }
    }
  }
});

/* ---------- 5. 실시간 투표 ---------- */
add({
  id: 'poll', cat: 'ui', ko: '실시간 투표', desc: '어깨 옆 투표 카드의 막대가 말할 때마다 차오르고, 마지막에 1등이 드러나요', cue: true, thumbT: 6,
  fields: [
    { k: 'Q', ko: '질문', v: '오늘 활동, 어떤 방식이 가장 좋았나요?' },
    { k: 'OPTS', ko: '선택지', v: ['모둠 토의', '혼자 정리하기', '짝 인터뷰'], list: true },
    { k: 'PCTS', ko: '퍼센트 (예시)', v: ['54', '18', '28'], list: true }
  ],
  draw(A) {
    const { ctx: c, u, f, F, P, t } = A;
    A.drawFrame();
    if (t <= 0) return;
    const opts = A.list(F.OPTS).slice(0, 4), raw = Array.isArray(F.PCTS) ? F.PCTS : String(F.PCTS || '').split('\n'), n = opts.length;
    if (!n) return;
    const fin = opts.map((_, i) => clamp(parseFloat(raw[i]) || 0, 0, 100)), win = fin.indexOf(Math.max(...fin));
    // 자리 (카드 위끝에서, u 기준)
    const CW = 0.52, p = 0.032, qL = u2Wrap(c, F.Q, (CW - p * 2) * u, 0.031 * u, 700);
    const QB = p + 0.026 + 0.042, O0 = QB + (Math.max(1, qL.length) - 1) * 0.042 + 0.062, OS = 0.08, FB = O0 + (n - 1) * OS + 0.028 + 0.046, CH = FB + p * 0.8;
    const sp = u2Spot(A, 'poll', u * CW, u * CH, ['right', 'left', 'below', 'above'], { y: f.y + f.r * 1.15, x: 'side' });
    const q = u * sp.s, x = sp.x, y = sp.y, w = sp.w, h = sp.h, pp = p * q;
    // 말 시작 세 번에 나눠 차오름 (선택지마다 오르는 몫이 달라 순위가 엎치락뒤치락)
    const ck = A.checks(3);
    const val = i => {
      const ws = [0, 1, 2].map(j => 0.35 + A.rnd(i * 7 + j * 3 + 1)), sum = ws[0] + ws[1] + ws[2];
      return fin[i] * ws.reduce((a, v, j) => a + v / sum * ease((t - ck[j]) / 0.85), 0);
    };
    const done = ease((t - ck[2] - 0.75) / 0.5);
    c.save();
    if (!enter(c, A, 0, x + w / 2, y + h / 2)) { c.restore(); return; }
    glass(A, x, y, w, h, 0.032 * q, true);
    const hy = y + pp + 0.012 * q, live = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(A.T * 2.4));
    dot(c, x + pp + 0.007 * q, hy, 0.0068 * q, done > 0.5 ? 'rgba(255,255,255,.55)' : `rgba(238,59,59,${live.toFixed(3)})`);
    text(c, done > 0.5 ? '투표 마감' : '실시간 투표', x + pp + 0.024 * q, hy, { size: 0.018 * q, weight: 600, color: 'rgba(255,255,255,.62)', base: 'middle' });
    text(c, '예시', x + w - pp, hy, { size: 0.017 * q, weight: 500, color: 'rgba(255,255,255,.38)', align: 'right', base: 'middle' });
    qL.forEach((ln, i) => text(c, ln, x + pp, y + (QB + i * 0.042) * q, { size: 0.031 * q, weight: 700, color: '#ffffff', max: w - pp * 2 }));
    const hiW = mix(P, '#ffffff', 0.22);
    opts.forEach((s, i) => {
      const e = ease((t - 0.25 - i * 0.08) / 0.4);
      if (e <= 0) return;
      const by0 = y + (O0 + i * OS) * q, v = val(i), isW = i === win, ga = c.globalAlpha, lmax = w - pp * 2 - 0.17 * q;
      c.globalAlpha = ga * e;
      text(c, s, x + pp, by0, { size: 0.024 * q, weight: isW && done > 0.5 ? 700 : 500, color: `rgba(255,255,255,${(isW ? 0.88 + 0.12 * done : 0.88 - 0.3 * done).toFixed(3)})`, max: lmax });
      if (isW && done > 0) {   // 1위 표
        font(c, 0.024 * q, done > 0.5 ? 700 : 500);
        const tx = x + pp + Math.min(c.measureText(s).width, lmax) + 0.014 * q, th = 0.029 * q, tw2 = 0.05 * q;
        c.save(); c.globalAlpha *= done; rr(c, tx, by0 - th * 0.82, tw2, th, th / 2); c.fillStyle = hiW; c.fill();
        text(c, '1위', tx + tw2 / 2, by0 - th * 0.82 + th / 2 + 0.0005 * q, { size: 0.0165 * q, weight: 700, color: '#ffffff', align: 'center', base: 'middle' });
        c.restore();
      }
      u2Tab(c, Math.round(v) + '%', x + w - pp, by0, 0.024 * q, 700, isW ? mix('#ffffff', mix(P, '#ffffff', 0.45), done) : `rgba(255,255,255,${(0.9 - 0.38 * done).toFixed(3)})`);
      const bY = by0 + 0.016 * q, bH = 0.012 * q, bW = w - pp * 2;
      rr(c, x + pp, bY, bW, bH, bH / 2); c.fillStyle = 'rgba(255,255,255,.1)'; c.fill();
      if (v > 0.2) {
        rr(c, x + pp, bY, Math.max(bH, bW * v / 100), bH, bH / 2);
        c.fillStyle = isW ? mix('#e4e4e9', hiW, done) : `rgba(228,228,233,${(0.78 - 0.5 * done).toFixed(3)})`; c.fill();
      }
      c.globalAlpha = ga;
    });
    c.fillStyle = 'rgba(255,255,255,.09)'; c.fillRect(x + pp, y + (FB - 0.032) * q, w - pp * 2, Math.max(1, 0.0014 * q));
    text(c, done > 0.5 ? '집계를 마쳤어요' : '응답을 모으는 중', x + pp, y + FB * q, { size: 0.0175 * q, weight: 500, color: 'rgba(255,255,255,.45)', max: w - pp * 2 });
    c.restore();
  }
});

/* ---------- 6. 하루 다이얼 ---------- */
add({
  id: 'dial', cat: 'ui', ko: '하루 다이얼', desc: '머리 둘레에 하루 시간표 다이얼이 그려지고, 바늘 빛이 천천히 돌아 지금 교시를 밝혀요', depth: true, thumbT: 4,
  fields: [
    { k: 'ITEMS', ko: '교시별 과목', v: ['국어', '수학', '사회', '과학', '체육', '미술'], list: true },
    { k: 'NOW', ko: '지금 교시', v: 3, num: [1, 8, 1] }
  ],
  draw(A) {
    const { ctx: c, W, u, f, F, P, t } = A;
    A.drawFrame();
    const items = A.list(F.ITEMS).slice(0, 8), n = items.length;
    if (t <= 0 || !n) { A.drawPerson(); return; }
    const now = clamp(Math.round(+F.NOW || 1), 1, n) - 1, m = u * 0.03, cx = f.x, cy = f.y - f.r * 0.12;
    let bt = u * 0.085, R = Math.min(f.r * 2.05, Math.min(cx, W - cx) - m - bt / 2, cy - m - bt / 2);
    R = Math.max(R, f.r * 1.55); bt = Math.min(bt, R * 0.3);
    const a0 = Math.PI * 160 / 180, a1 = Math.PI * 380 / 180, span = (a1 - a0) / n, TAU = Math.PI * 2;
    const ro = R + bt / 2, ri = R - bt / 2;
    const rv = easeIO((t - 0.05) / 1.15);   // 고리가 그려지는 정도
    c.save();
    c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, ro + u * 0.03, a0 - 0.02, a0 - 0.02 + TAU * rv); c.closePath(); c.clip();
    // 어두운 유리 고리
    c.save();
    c.beginPath(); c.arc(cx, cy, ro, 0, TAU); c.arc(cx, cy, ri, TAU, 0, true); c.clip();
    c.drawImage(A.blur, 0, 0, A.W, A.H);
    c.fillStyle = 'rgba(13,17,30,.66)'; c.fillRect(cx - ro, cy - ro, ro * 2, ro * 2);
    c.restore();
    c.lineWidth = Math.max(1, u * 0.0016); c.strokeStyle = 'rgba(255,255,255,.16)';
    c.beginPath(); c.arc(cx, cy, ro - 0.5, 0, TAU); c.stroke();
    c.beginPath(); c.arc(cx, cy, ri + 0.5, 0, TAU); c.stroke();
    // 지금 교시 칸 (바늘이 닿으면 밝아짐)
    const tA = 2.9, lit = ease((t - tA + 0.25) / 0.55);
    if (lit > 0) {
      c.beginPath(); c.arc(cx, cy, ro - u * 0.003, a0 + span * now + 0.004, a0 + span * (now + 1) - 0.004); c.arc(cx, cy, ri + u * 0.003, a0 + span * (now + 1) - 0.004, a0 + span * now + 0.004, true); c.closePath();
      c.fillStyle = rgba(mix(P, '#ffffff', 0.08), (0.88 * lit).toFixed(3)); c.fill();
    }
    // 눈금: 칸 경계는 고리를 가로지르고, 잔 눈금은 바깥 테두리에
    c.beginPath();
    for (let i = 0; i <= n; i++) { const a = a0 + span * i; c.moveTo(cx + Math.cos(a) * (ri + u * 0.004), cy + Math.sin(a) * (ri + u * 0.004)); c.lineTo(cx + Math.cos(a) * (ro - u * 0.004), cy + Math.sin(a) * (ro - u * 0.004)); }
    c.lineWidth = Math.max(1, u * 0.002); c.strokeStyle = 'rgba(255,255,255,.3)'; c.stroke();
    c.beginPath();
    for (let i = 0; i < n * 5; i++) { if (i % 5 === 0) continue; const a = a0 + span * i / 5; c.moveTo(cx + Math.cos(a) * (ro - u * 0.006), cy + Math.sin(a) * (ro - u * 0.006)); c.lineTo(cx + Math.cos(a) * (ro - u * 0.0135), cy + Math.sin(a) * (ro - u * 0.0135)); }
    c.lineWidth = Math.max(1, u * 0.0013); c.strokeStyle = 'rgba(255,255,255,.22)'; c.stroke();
    // 교시 이름
    const fs = Math.min(u * 0.0245, bt * 0.29);
    items.forEach((s, i) => {
      const a = a0 + span * (i + 0.5), lx = cx + Math.cos(a) * R, ly = cy + Math.sin(a) * R, e = ease((t - 0.45 - i * 0.07) / 0.45);
      if (e <= 0) return;
      const on = i === now ? lit : 0, ga = c.globalAlpha; c.globalAlpha = ga * e;
      text(c, (i + 1) + '교시', lx, ly - fs * 0.42, { size: fs * 0.62, weight: 600, color: `rgba(255,255,255,${(0.48 + 0.4 * on).toFixed(3)})`, align: 'center', max: R * span * 0.8 });
      text(c, s, lx, ly + fs * 0.8, { size: fs, weight: on > 0.5 ? 700 : 600, color: `rgba(255,255,255,${(0.86 + 0.14 * on).toFixed(3)})`, align: 'center', max: R * span * 0.82 });
      c.globalAlpha = ga;
    });
    // 바늘 빛: 아침 쪽에서 천천히 돌아 지금 교시에 닿고, 그 뒤로는 아주 느리게 나아감
    const ne = ease((t - 0.7) / 0.4);
    if (ne > 0) {
      const th = a0 + 0.02 + (span * (now + 0.32) - 0.02) * easeIO((t - 0.9) / (tA - 0.9)) + span * 0.36 * clamp((t - tA) / 240);
      const tail = Math.min(0.62, th - a0), NT = 14;
      c.lineCap = 'butt';
      for (let i = 0; i < NT; i++) {
        const s0 = th - tail * (i + 1) / NT, s1 = th - tail * i / NT;
        c.beginPath(); c.arc(cx, cy, R, s0, s1 + 0.002); c.lineWidth = bt * 0.9; c.strokeStyle = `rgba(255,255,255,${(0.16 * ne * Math.pow(1 - i / NT, 1.6)).toFixed(3)})`; c.stroke();
      }
      c.save(); c.shadowColor = 'rgba(255,255,255,.75)'; c.shadowBlur = u * 0.018; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx + Math.cos(th) * (ri - u * 0.012), cy + Math.sin(th) * (ri - u * 0.012)); c.lineTo(cx + Math.cos(th) * (ro + u * 0.012), cy + Math.sin(th) * (ro + u * 0.012));
      c.lineWidth = Math.max(1.5, u * 0.0045); c.strokeStyle = `rgba(255,255,255,${(0.95 * ne).toFixed(3)})`; c.stroke();
      c.restore();
    }
    c.restore();
    A.drawPerson();
  }
});
}


/* ---------- 판 (화면 하나에 필요한 캔버스 묶음) ---------- */
function Stage(W, H) {
  W = Math.round(W / 2) * 2; H = Math.round(H / 2) * 2;
  this.W = W; this.H = H;
  this.out = mk(W, H); this.ctx = this.out.getContext('2d');
  this.frame = mk(W, H); this.person = mk(W, H);
  this.blur = mk(Math.max(8, W / 10), Math.max(8, H / 10));
  const sk = 320 / Math.max(W, H);
  this.small = mk(W * sk, H * sk);
  this.mask = mk(this.small.width, this.small.height); this.maskB = mk(this.small.width, this.small.height);
  this.face = { x: W / 2, y: H * 0.38, r: Math.min(W, H) * 0.13 };
  this.hasMask = false; this.mprev = null; this.maskImg = null; this.headM = null;
  this.hist = []; this.snaps = {}; this.sil = {}; this.fid = 0;
}
function useMask(st, a, w, h) {
  if (st.mask.width !== w || st.mask.height !== h) { st.mask.width = w; st.mask.height = h; st.maskImg = null; }
  if (st.maskB.width !== w || st.maskB.height !== h) { st.maskB.width = w; st.maskB.height = h; }
  if (!st.mprev || st.mprev.length !== a.length) st.mprev = new Float32Array(a);
  else for (let i = 0; i < a.length; i++) st.mprev[i] = st.mprev[i] * 0.4 + a[i] * 0.6;
  const mc = st.mask.getContext('2d');
  if (!st.maskImg) st.maskImg = mc.createImageData(w, h);
  const d = st.maskImg.data, m = st.mprev;
  for (let i = 0; i < m.length; i++) {
    let v = (m[i] - 0.3) / 0.4; v = v < 0 ? 0 : v > 1 ? 1 : v; v = v * v * (3 - 2 * v);
    const j = i << 2; d[j] = d[j + 1] = d[j + 2] = 255; d[j + 3] = v * 255;
  }
  // 머리 자리 어림 (얼굴을 못 찾을 때 씀): 사람 맨 윗줄부터 키의 16% 띠의 가운데
  let top = -1, sumX = 0, cnt = 0, minX = w, maxX = 0;
  for (let y = 0; y < h && top < 0; y++) { let n = 0; for (let x = 0; x < w; x++) if (m[y * w + x] > 0.5) n++; if (n > w * 0.03) top = y; }
  if (top >= 0) {
    const band = Math.round(h * 0.16);
    for (let y = top; y < Math.min(h, top + band); y++) for (let x = 0; x < w; x++) if (m[y * w + x] > 0.5) { sumX += x; cnt++; if (x < minX) minX = x; if (x > maxX) maxX = x; }
    if (cnt) { const r = (maxX - minX) * 0.5 * st.W / w; st.headM = { x: sumX / cnt * st.W / w, y: top * st.H / h + r * 1.15, r }; }
  } else st.headM = null;
  mc.putImageData(st.maskImg, 0, 0);
  const bc = st.maskB.getContext('2d'); bc.clearRect(0, 0, w, h); bc.filter = 'blur(1px)'; bc.drawImage(st.mask, 0, 0); bc.filter = 'none';
  st.hasMask = true;
}
// 원본(frame)과 마스크(maskB)가 준비된 뒤: 흐린 배경 · 사람 판 · 지난 모습
function finishGrab(st, abs, wantHist) {
  const W = st.W, H = st.H;
  const bc = st.blur.getContext('2d'); bc.filter = 'blur(2px)'; bc.drawImage(st.frame, 0, 0, st.blur.width, st.blur.height); bc.filter = 'none';
  const pc = st.person.getContext('2d');
  pc.globalCompositeOperation = 'source-over'; pc.clearRect(0, 0, W, H);
  if (st.hasMask) {
    pc.drawImage(st.frame, 0, 0);
    pc.globalCompositeOperation = 'destination-in'; pc.imageSmoothingQuality = 'high';
    pc.drawImage(st.maskB, 0, 0, W, H);
    pc.globalCompositeOperation = 'source-over';
  }
  st.sil = {}; st.fid++;
  if (wantHist && st.hasMask) {
    const last = st.hist[st.hist.length - 1];
    if (last && abs < last.t) st.hist = [];   // 되감음
    if (!last || abs - last.t >= 1 / 15 - 1e-4) {
      const c = st.hist.length >= 30 ? st.hist.shift().c : mk(W / 2, H / 2);
      const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); x.drawImage(st.person, 0, 0, c.width, c.height);
      st.hist.push({ t: abs, c, face: Object.assign({}, st.face) });
    }
  } else if (!wantHist && st.hist.length) st.hist = [];
}
const listOf = v => (Array.isArray(v) ? v : String(v || '').split('\n')).map(s => String(s || '').trim()).filter(Boolean);
function checksFrom(cues, n, even) {
  const out = [], cs = even ? [] : cues.filter(x => x > 0.7);
  let last = 0.4, j = 0;
  for (let i = 0; i < n; i++) {
    while (j < cs.length && cs[j] < last + 0.6) j++;
    const tt = j < cs.length && cs[j] < last + 2.6 ? cs[j++] : last + 1.6;   // 말이 오래 끊기지 않으면 1.6초 뒤에
    out.push(tt); last = tt;
  }
  return out;
}
const imgs = new Map();
function sceneImg(name, o) {
  const k = name + '-' + o;
  if (imgs.has(k)) { const i = imgs.get(k); return i.complete && i.naturalWidth ? i : null; }
  const i = new Image(); i.onload = () => { requestDraw(); thumbsDirty(); }; i.src = new URL(`scenes/${k}.webp`, ROOT).href; imgs.set(k, i);
  return null;
}
// src: {start, dur, thumbs, cues(절대 초), wave, ampAt(절대 초→0~1), P, F, even}
function compose(st, eff, abs, src, opt = {}) {
  const W = st.W, H = st.H, ctx = st.ctx, u = Math.min(W, H), start = src.start || 0, layer = !!opt.layer;
  const rel = (src.cues || []).map(x => x - start).filter(x => x > 0);
  const A = {
    ctx, W, H, u, T: abs, t: abs - start, dur: src.dur || 10, f: st.face, F: src.F, P: src.P,
    blur: st.blur, frame: st.frame, person: st.person, mask: st.maskB, hasMask: st.hasMask,
    thumbs: src.thumbs || [], wave: src.wave || null, amp: src.ampAt ? clamp(src.ampAt(abs)) : 0, ampAt: t => (src.ampAt ? clamp(src.ampAt(t + start)) : 0),
    cues: rel, cueN: t => rel.filter(x => x <= t).length,
    list: listOf, checks: n => checksFrom(rel, n, src.even), rnd, scenes: SCENES,
    drawFrame: (o = {}) => { if (layer) return; ctx.save(); if (o.filter) ctx.filter = o.filter; if (o.alpha != null) ctx.globalAlpha *= o.alpha; ctx.drawImage(st.frame, 0, 0); ctx.restore(); },   // 겹치기면 아래 효과를 지우지 않음
    drawPerson: (o = {}) => {
      if (!st.hasMask) return;
      ctx.save();
      if (o.filter) ctx.filter = o.filter;
      if (o.alpha != null) ctx.globalAlpha *= o.alpha;
      if (o.shadow) { ctx.shadowColor = o.shadow; ctx.shadowBlur = u * 0.04; ctx.shadowOffsetY = u * 0.01; }
      ctx.drawImage(st.person, 0, 0); ctx.restore();
    },
    // 사람 모양 그대로 한 가지 색으로 채운 판 (윤곽선·그림자·실루엣용)
    sil: col => {
      if (st.sil[col]) return st.sil[col];
      const c = mk(W, H), x = c.getContext('2d');
      if (st.hasMask) { x.drawImage(st.maskB, 0, 0, W, H); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, W, H); }
      return (st.sil[col] = c);
    },
    // dt초 전의 사람 판(반 크기). needs: ['hist']인 효과만. 없으면 null
    past: dt => {
      const h = st.hist; if (!h.length) return null;
      const want = abs - dt; let best = null;
      for (const e of h) if (!best || Math.abs(e.t - want) < Math.abs(best.t - want)) best = e;
      return best && Math.abs(best.t - want) < 0.35 ? best.c : null;
    },
    // t가 at을 처음 넘은 순간의 원본·사람을 붙잡아 둠 (되감으면 다시)
    snap: (name, at) => {
      const s = st.snaps;
      if (abs - start < at) { delete s[name]; return null; }
      if (!s[name]) { const fr = mk(W, H), pe = mk(W, H); fr.getContext('2d').drawImage(st.frame, 0, 0); pe.getContext('2d').drawImage(st.person, 0, 0); s[name] = { frame: fr, person: pe, face: Object.assign({}, st.face) }; }
      return s[name];
    },
    img: (name, o) => sceneImg(name, o || (W > H ? 'h' : 'v'))
  };
  ctx.save(); ctx.globalAlpha = 1; ctx.filter = 'none';
  try { eff.draw(A); } catch (e) { console.warn(eff.id, e); ctx.restore(); ctx.save(); if (!layer) A.drawFrame(); }
  ctx.restore();
  return A;
}

/* ---------- 견본: 교실에서 말하는 쿼카쌤 ---------- */
const sample = (() => {
  const thumbs = [], thumbNames = ['classroom', 'library', 'science', 'artroom', 'music', 'gym', 'garden', 'studydesk', 'museum', 'hallway', 'bookcafe', 'futurelab'];
  const bgImg = {}; let thumbsO = '';
  const load = (name, o) => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = new URL(`scenes/${name}-${o}.webp`, ROOT).href; });
  async function ready(wide) {
    const o = wide ? 'h' : 'v';
    if (!bgImg[o]) bgImg[o] = await load('classroom', o);
    if (thumbsO !== o) {
      thumbsO = o; thumbs.length = 0;
      const got = await Promise.all(thumbNames.map(s => load(s, o)));
      got.forEach(i => { if (i) { const c = mk(wide ? 256 : 144, wide ? 144 : 256); cover(c.getContext('2d'), i, 0, 0, c.width, c.height); thumbs.push(c); } });
    }
  }
  // 말: 1.5초마다 1.1초 말하고 0.4초 쉼
  const talking = t => (t % 1.5) < 1.1;
  const amp = t => talking(t) ? 0.35 + 0.55 * Math.abs(Math.sin(t * 17) * Math.sin(t * 5.3)) : 0.03;
  const cues = () => { const a = []; for (let t = 0; t < 60; t += 1.5) a.push(t + 0.02); return a; };
  const bgCache = {};
  function shape(W, H, t) {
    const u = Math.min(W, H), wide = W > H;
    const r = u * (wide ? 0.165 : 0.14), cx = W / 2 + Math.sin(t * 0.7) * u * 0.008;
    const nod = talking(t) ? Math.sin(t * 6.2) * 0.5 + 0.5 : 0;
    const hy = H * (wide ? 0.44 : 0.41) + Math.sin(t * 1.6) * u * 0.004 + nod * u * 0.004;
    const tilt = Math.sin(t * 0.9) * 0.035;
    return { cx, hy, r, tilt, u, W, H, wide };
  }
  function bodyPath(c, s) {
    const { cx, hy, r, H, wide } = s, sy = hy + r * 1.05, bw = r * (wide ? 2.2 : 2.05);
    c.beginPath();
    c.moveTo(cx - bw * 1.12, H + 4);
    c.bezierCurveTo(cx - bw * 1.1, sy + r * 1.1, cx - bw * 0.92, sy + r * 0.25, cx - bw * 0.5, sy + r * 0.05);
    c.quadraticCurveTo(cx, sy - r * 0.2, cx + bw * 0.5, sy + r * 0.05);
    c.bezierCurveTo(cx + bw * 0.92, sy + r * 0.25, cx + bw * 1.1, sy + r * 1.1, cx + bw * 1.12, H + 4);
    c.closePath();
  }
  function headPath(c, s) {   // 볼이 통통한 쿼카 머리 (귀 포함은 따로)
    const { cx, hy, r } = s;
    c.beginPath();
    c.moveTo(cx, hy - r * 0.92);
    c.bezierCurveTo(cx + r * 0.62, hy - r * 0.95, cx + r * 1.02, hy - r * 0.45, cx + r * 1.0, hy + r * 0.12);
    c.bezierCurveTo(cx + r * 0.98, hy + r * 0.62, cx + r * 0.55, hy + r * 0.92, cx, hy + r * 0.92);
    c.bezierCurveTo(cx - r * 0.55, hy + r * 0.92, cx - r * 0.98, hy + r * 0.62, cx - r * 1.0, hy + r * 0.12);
    c.bezierCurveTo(cx - r * 1.02, hy - r * 0.45, cx - r * 0.62, hy - r * 0.95, cx, hy - r * 0.92);
    c.closePath();
  }
  function ears(c, s, inner) {
    const { cx, hy, r } = s;
    [-1, 1].forEach(d => { c.beginPath(); c.ellipse(cx + d * r * 0.64, hy - r * 0.8, r * (inner ? 0.14 : 0.24), r * (inner ? 0.17 : 0.28), d * 0.45, 0, Math.PI * 2); c.fill(); });   // 쿼카 귀: 작고 살짝 세움
  }
  function drawQuokka(c, s, t) {
    const { cx, hy, r } = s;
    // 몸: 남색 카디건 + 흰 깃
    bodyPath(c, s);
    let g = c.createLinearGradient(0, hy, 0, s.H); g.addColorStop(0, '#2b4374'); g.addColorStop(1, '#192a4d'); c.fillStyle = g; c.fill();
    c.save(); bodyPath(c, s); c.clip();
    c.fillStyle = '#f4f6fa';
    c.beginPath(); c.moveTo(cx - r * 0.55, hy + r * 0.85); c.lineTo(cx, hy + r * 1.9); c.lineTo(cx + r * 0.55, hy + r * 0.85); c.closePath(); c.fill();
    c.fillStyle = '#ffffff';
    [-1, 1].forEach(d => { c.beginPath(); c.moveTo(cx, hy + r * 1.05); c.lineTo(cx + d * r * 0.62, hy + r * 0.92); c.lineTo(cx + d * r * 0.42, hy + r * 1.42); c.closePath(); c.fill(); });
    c.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < 3; i++) dot(c, cx + r * 0.2, hy + r * (2.15 + i * 0.42), r * 0.045, 'rgba(255,255,255,.7)');
    c.restore();
    // 머리 (살짝 기울임)
    c.save(); c.translate(cx, hy + r * 0.6); c.rotate(s.tilt); c.translate(-cx, -(hy + r * 0.6));
    c.fillStyle = '#8f6a4f'; ears(c, s, false);
    c.fillStyle = '#c8a68a'; ears(c, s, true);
    headPath(c, s);
    g = c.createRadialGradient(cx - r * 0.3, hy - r * 0.45, r * 0.1, cx, hy, r * 1.15); g.addColorStop(0, '#b08867'); g.addColorStop(1, '#86624a'); c.fillStyle = g; c.fill();
    // 주둥이 쪽 밝은 털
    c.beginPath(); c.ellipse(cx, hy + r * 0.42, r * 0.52, r * 0.4, 0, 0, Math.PI * 2); c.fillStyle = '#d9c2aa'; c.fill();
    // 볼 (아주 옅게)
    [-1, 1].forEach(d => { c.beginPath(); c.ellipse(cx + d * r * 0.58, hy + r * 0.3, r * 0.15, r * 0.1, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(196,120,96,.28)'; c.fill(); });
    // 눈 (깜빡)
    const bl = (t % 3.7) < 0.12 ? 0.12 : 1;
    [-1, 1].forEach(d => {
      const ex = cx + d * r * 0.36, ey = hy - r * 0.02;
      c.beginPath(); c.ellipse(ex, ey, r * 0.105, r * 0.125 * bl, 0, 0, Math.PI * 2); c.fillStyle = '#17130f'; c.fill();
      if (bl > 0.5) { dot(c, ex + r * 0.035, ey - r * 0.045, r * 0.035, '#ffffff'); dot(c, ex - r * 0.03, ey + r * 0.04, r * 0.015, 'rgba(255,255,255,.7)'); }
    });
    // 코
    c.beginPath(); c.moveTo(cx - r * 0.11, hy + r * 0.24); c.quadraticCurveTo(cx, hy + r * 0.19, cx + r * 0.11, hy + r * 0.24); c.quadraticCurveTo(cx + r * 0.08, hy + r * 0.36, cx, hy + r * 0.37); c.quadraticCurveTo(cx - r * 0.08, hy + r * 0.36, cx - r * 0.11, hy + r * 0.24); c.closePath(); c.fillStyle = '#2a1f19'; c.fill();
    // 입 (말할 때 열림)
    const open = amp(t) * r * 0.16;
    c.strokeStyle = '#2a1f19'; c.lineWidth = r * 0.035; c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx, hy + r * 0.37); c.lineTo(cx, hy + r * 0.45); c.stroke();
    if (open > r * 0.02) { c.beginPath(); c.ellipse(cx, hy + r * 0.5 + open * 0.3, r * 0.1, open * 0.6 + r * 0.02, 0, 0, Math.PI * 2); c.fillStyle = '#3a2620'; c.fill(); }
    c.beginPath(); c.moveTo(cx - r * 0.2, hy + r * 0.43); c.quadraticCurveTo(cx - r * 0.1, hy + r * 0.53, cx, hy + r * 0.45); c.quadraticCurveTo(cx + r * 0.1, hy + r * 0.53, cx + r * 0.2, hy + r * 0.43); c.stroke();
    // 머리핀 (크림슨 리본)
    const px = cx + r * 0.5, py = hy - r * 0.68;
    c.fillStyle = '#a3162e';
    c.beginPath(); c.moveTo(px, py); c.lineTo(px - r * 0.17, py - r * 0.1); c.lineTo(px - r * 0.15, py + r * 0.1); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(px, py); c.lineTo(px + r * 0.17, py - r * 0.1); c.lineTo(px + r * 0.15, py + r * 0.1); c.closePath(); c.fill();
    dot(c, px, py, r * 0.045, '#7d1022');
    c.restore();
  }
  function maskOf(c, s) {
    c.fillStyle = '#fff';
    bodyPath(c, s); c.fill();
    c.save(); c.translate(s.cx, s.hy + s.r * 0.6); c.rotate(s.tilt); c.translate(-s.cx, -(s.hy + s.r * 0.6));
    headPath(c, s); c.fill(); ears(c, s, false); c.restore();
  }
  function draw(st, t) {
    const W = st.W, H = st.H, wide = W > H, o = wide ? 'h' : 'v', fc = st.frame.getContext('2d');
    const key = W + 'x' + H + o + (bgImg[o] ? 1 : 0);
    if (!bgCache[key]) {
      const bg = mk(W, H), b = bg.getContext('2d');
      b.fillStyle = '#c9d0dc'; b.fillRect(0, 0, W, H);
      if (bgImg[o]) { b.filter = 'blur(2px) saturate(.9)'; cover(b, bgImg[o], -6, -6, W + 12, H + 12); b.filter = 'none'; }
      bgCache[key] = bg;
    }
    fc.drawImage(bgCache[key], 0, 0);
    const s = shape(W, H, t);
    drawQuokka(fc, s, t);
    const mc = st.maskB.getContext('2d'), sw = st.small.width, sh = st.small.height;
    if (st.maskB.width !== sw || st.maskB.height !== sh) { st.maskB.width = sw; st.maskB.height = sh; }
    mc.clearRect(0, 0, sw, sh); mc.save(); mc.scale(sw / W, sh / H); maskOf(mc, s); mc.restore();
    st.hasMask = true;
    st.face = { x: s.cx, y: s.hy + s.r * 0.05, r: s.r * 0.95 };
  }
  function wave() { const a = new Float32Array(400); for (let i = 0; i < 400; i++) a[i] = amp(i / 400 * 12) * 0.9 + 0.05; return a; }
  return { ready, draw, thumbs, amp, cues, wave, dur: 12 };
})();

/* ---------- 상태 ---------- */
const S = {
  mode: 'sample', dur: 12, eff: 'glass', P: '#1d48c8', start: 0.5, timing: 'speech', mirror: true, cat: 'all',
  st: null, v: null, url: '', stream: null, camT0: 0, sampleT: 3.2, sampleT0: 0, playing: false,
  cues: [], wave: null, env: null, envMax: 1, thumbs: [], faceMiss: 99, faceSeen: false, liveAmp: 0,
  vision: null, visionP: null, tsS: 0, tsF: 0, fn: 0, F: {}, rec: null, busy: false,
  an: null, anBuf: null, quiet: 0, noise: 0.01, lastThumb: 0
};
function defaults(e) { const F = {}; e.fields.forEach(d => { F[d.k] = Array.isArray(d.v) ? d.v.slice() : d.v; }); return F; }
FX.forEach(e => { S.F[e.id] = defaults(e); });
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  if (saved.F) Object.keys(saved.F).forEach(id => { if (S.F[id]) Object.assign(S.F[id], saved.F[id]); });
  if (saved.P) S.P = saved.P;
  if (saved.eff && FX.some(e => e.id === saved.eff)) S.eff = saved.eff;
} catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ F: S.F, P: S.P, eff: S.eff })); } catch (e) {} };
const effOf = id => FX.find(e => e.id === id) || FX[0];

let ctx = null, root = null, drawQueued = false;
function setSize(w, h) {
  const k = Math.min(1, 1920 / Math.max(w, h));
  S.st = new Stage(w * k, h * k);
  S.faceSeen = false; S.faceMiss = 99;
  if (C.out) { C.out.width = S.st.W; C.out.height = S.st.H; }
  CACHE.clear(); fitStage();
}
const C = { out: null };

/* ---------- 사람 분리 도구 (처음 한 번만 불러옴) ---------- */
let visionP = null, visionV = null;
function loadVision() {   // 화면 없이: {seg, face, delegate} (실패하면 null)
  if (visionV) return Promise.resolve(visionV);
  if (visionP) return visionP;
  visionP = (async () => {
    const mod = await import(MP + '/vision_bundle.mjs');
    const files = await mod.FilesetResolver.forVisionTasks(MP + '/wasm');
    const make = async delegate => {
      const seg = await mod.ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: BASE + 'models/selfie_segmenter.tflite', delegate }, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false });
      const face = await mod.FaceDetector.createFromOptions(files, { baseOptions: { modelAssetPath: BASE + 'models/blaze_face_short_range.tflite', delegate }, runningMode: 'VIDEO', minDetectionConfidence: 0.45 });
      return { seg, face, delegate };
    };
    try { visionV = await make('GPU'); } catch (e) { visionV = await make('CPU'); }
    return visionV;
  })().catch(e => { visionP = null; console.warn(e); return null; });
  return visionP;
}
function ensureVision() {
  if (S.vision) return Promise.resolve(S.vision);
  if (S.visionP) return S.visionP;
  say('사람을 찾는 도구를 불러오는 중이에요… 처음 한 번은 10초쯤 걸려요.');
  S.visionP = loadVision().then(v => {
    if (!v) { S.visionP = null; say('사람을 찾는 도구를 못 불러왔어요. 인터넷 연결을 확인하고 다시 눌러 주세요. 효과는 사람 분리 없이 보여요.'); return null; }
    S.vision = v; say(''); render(true); return v;
  });
  return S.visionP;
}
const TS = { s: 0, f: 0 };
const nextTs = k => { const now = performance.now(); TS[k] = Math.max(now, TS[k] + 1); return TS[k]; };
// 영상(또는 카메라) 한 장을 판에 올림: 원본 → 사람 분리 → 얼굴 따라가기 → 사람 판. 뉴스룸·작업실이 같이 씀
function processVideo(st, v, abs, o = {}) {
  const W = st.W, H = st.H;
  if (!v || (v.readyState != null && v.readyState < 2)) return false;
  const fc = st.frame.getContext('2d');
  fc.save(); if (o.mirror) { fc.translate(W, 0); fc.scale(-1, 1); }
  fc.drawImage(v, 0, 0, W, H); fc.restore();
  const sc = st.small.getContext('2d'); sc.drawImage(st.frame, 0, 0, st.small.width, st.small.height);
  const vis = o.vision;
  if (vis) {
    try { vis.seg.segmentForVideo(st.small, nextTs('s'), r => { const m = r && r.confidenceMasks && r.confidenceMasks[0]; if (m) useMask(st, m.getAsFloat32Array(), m.width, m.height); }); }
    catch (e) { console.warn(e); }
    st.fn = (st.fn || 0) + 1;
    if (st.fn % 2 === 1) {
      try {
        const det = vis.face.detectForVideo(st.small, nextTs('f')).detections || [];
        let best = null; det.forEach(d => { if (d.boundingBox && (!best || d.boundingBox.width > best.boundingBox.width)) best = d; });
        if (best) {
          const b = best.boundingBox, sx = W / st.small.width, sy = H / st.small.height;
          const tgt = { x: (b.originX + b.width / 2) * sx, y: (b.originY + b.height * 0.48) * sy, r: b.width * sx * 0.62 };
          const k = st.faceSeen ? 0.35 : 1, f = st.face;
          st.face = { x: f.x + (tgt.x - f.x) * k, y: f.y + (tgt.y - f.y) * k, r: f.r + (tgt.r - f.r) * k };
          st.faceSeen = true; st.faceMiss = 0;
        } else st.faceMiss = (st.faceMiss || 0) + 1;
      } catch (e) { st.faceMiss = (st.faceMiss || 0) + 1; }
    }
    if ((st.faceMiss || 0) > 12 && st.headM) { const t2 = st.headM, k = 0.2, f = st.face; st.face = { x: f.x + (t2.x - f.x) * k, y: f.y + (t2.y - f.y) * k, r: f.r + (t2.r - f.r) * k }; }
  }
  finishGrab(st, abs, !!o.hist);
  return true;
}

/* ---------- 한 장 그리기 ---------- */
function T() {
  if (S.mode === 'file') return S.v ? S.v.currentTime : 0;
  if (S.mode === 'cam') return (performance.now() - S.camT0) / 1000;
  return S.sampleT;
}
function grab() {
  const st = S.st, W = st.W, H = st.H, abs = T(), eff = effOf(S.eff), wantHist = !!(eff.needs && eff.needs.includes('hist'));
  if (S.mode === 'sample') { sample.draw(st, abs); finishGrab(st, abs, wantHist); return true; }
  if (!processVideo(st, S.v, abs, { mirror: S.mode === 'cam' && S.mirror, vision: S.vision, hist: wantHist })) return false;
  if (S.mode === 'cam') liveCue();
  return true;
}
function ampAt(t) {
  if (S.mode === 'sample') return sample.amp(t);
  if (S.mode === 'cam') return S.liveAmp;
  if (!S.env) return 0;
  const i = Math.floor(t / 0.02);
  return i >= 0 && i < S.env.length ? S.env[i] : 0;
}
function srcMain() {
  const eff = effOf(S.eff);
  return {
    start: S.start, dur: S.mode === 'cam' ? 60 : S.dur, P: S.P, F: S.F[eff.id], even: S.timing === 'even',
    thumbs: S.mode === 'sample' ? sample.thumbs : S.thumbs, cues: S.cues,
    wave: S.mode === 'sample' ? (S.wave || (S.wave = sample.wave())) : S.wave, ampAt
  };
}
function render(fresh) {
  if (!ctx || !S.st) return;
  if (fresh) grab();
  compose(S.st, effOf(S.eff), T(), srcMain());
  ctx.drawImage(S.st.out, 0, 0);
  updBar();
}
function requestDraw() { if (drawQueued) return; drawQueued = true; requestAnimationFrame(() => { drawQueued = false; if (root && !root.hidden) render(S.mode === 'sample'); }); }

/* ---------- 영상 소리: 말 시작 지점 · 파형 · 크기 ---------- */
async function analyzeAudio(file) {
  S.cues = []; S.wave = null; S.env = null;
  const r = await audioInfo(await file.arrayBuffer());
  S.cues = r.cues; S.wave = r.wave; S.env = r.env;
}
// 소리 → {cues: 말 시작 초들, wave: 파형 400칸, env: 20ms 크기 0~1}
async function audioInfo(ab) {
  try {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const buf = await new OAC(1, 44100, 44100).decodeAudioData(ab);
    const data = buf.getChannelData(0), sr = buf.sampleRate, hop = Math.round(sr * 0.02), n = Math.floor(data.length / hop);
    const e = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = i * hop, J = j + hop; j < J; j++) s += data[j] * data[j]; e[i] = Math.sqrt(s / hop); }
    const sorted = Array.from(e).sort((a, b) => a - b), noise = sorted[Math.floor(n * 0.15)] || 0, loud = sorted[Math.floor(n * 0.92)] || 0.1;
    const thr = noise + (loud - noise) * 0.28, cues = [];
    let quiet = 99, on = false;
    for (let i = 0; i < n; i++) {
      const v = (e[Math.max(0, i - 1)] + e[i] + e[Math.min(n - 1, i + 1)]) / 3;
      if (v > thr) { if (!on && quiet >= 6) { const tt = i * 0.02; if (!cues.length || tt - cues[cues.length - 1] > 1.1) cues.push(tt); } on = true; quiet = 0; }
      else { quiet++; if (quiet >= 6) on = false; }
    }
    const env = new Float32Array(n), top = sorted[Math.floor(n * 0.97)] || 1;
    for (let i = 0; i < n; i++) env[i] = clamp((((e[Math.max(0, i - 1)] + e[i] * 2 + e[Math.min(n - 1, i + 1)]) / 4) - noise) / Math.max(1e-6, top - noise));
    const bins = 400, w = new Float32Array(bins), per = Math.max(1, Math.floor(n / bins));
    for (let b = 0; b < bins; b++) { let mx = 0; for (let j = b * per; j < Math.min(n, (b + 1) * per); j++) mx = Math.max(mx, e[j]); w[b] = mx; }
    const wt = Array.from(w).sort((a, b) => a - b)[Math.floor(bins * 0.97)] || 1;
    for (let b = 0; b < bins; b++) w[b] = clamp(w[b] / wt);
    return { cues, wave: w, env };
  } catch (e) { return { cues: [], wave: null, env: null }; }
}
async function makeThumbs(url, dur) {
  S.thumbs = [];
  S.thumbs = await thumbsOf(url, dur);
}
async function thumbsOf(url, dur, n = 12) {
  try {
    const pv = document.createElement('video'); pv.muted = true; pv.preload = 'auto'; pv.playsInline = true; pv.src = url;
    await once(pv, 'loadeddata');
    const wide = pv.videoWidth > pv.videoHeight, tw = wide ? 256 : 144, th = Math.round(tw * pv.videoHeight / pv.videoWidth), out = [];
    for (let k = 0; k < n; k++) {
      pv.currentTime = Math.min(Math.max(0, dur - 0.05), dur * (k + 0.5) / n);
      await once(pv, 'seeked');
      const c = mk(tw, th); c.getContext('2d').drawImage(pv, 0, 0, tw, th); out.push(c);
    }
    pv.removeAttribute('src'); pv.load();
    return out;
  } catch (e) { return []; }
}
// 카메라: 마이크로 말 시작·소리 크기를 바로바로 찾고, 1.5초마다 썸네일을 모음
function liveCue() {
  const an = S.an, now = (performance.now() - S.camT0) / 1000;
  if (an) {
    an.getFloatTimeDomainData(S.anBuf);
    let s = 0; for (let i = 0; i < S.anBuf.length; i++) s += S.anBuf[i] * S.anBuf[i];
    const rms = Math.sqrt(s / S.anBuf.length);
    S.noise = rms < S.noise ? S.noise * 0.9 + rms * 0.1 : S.noise * 0.999 + rms * 0.001;
    const thr = Math.max(0.015, S.noise * 3);
    S.liveAmp = clamp((rms - S.noise) / Math.max(0.02, thr * 3));
    if (rms > thr) { if (S.quiet > 0.3 && (!S.cues.length || now - S.cues[S.cues.length - 1] > 0.9)) S.cues.push(now); S.quiet = 0; }
    else S.quiet += 1 / 30;
  }
  if (!S.lastThumb || now - S.lastThumb > 1.5) {
    S.lastThumb = now;
    const st = S.st, wide = st.W > st.H, tw = wide ? 256 : 144, c = mk(tw, Math.round(tw * st.H / st.W));
    c.getContext('2d').drawImage(st.frame, 0, 0, c.width, c.height);
    S.thumbs.push(c); if (S.thumbs.length > 12) S.thumbs.shift();
  }
}

/* ---------- 썸네일 (견본 쿼카쌤에 효과마다 한 장) ---------- */
const TH = { st: null, q: [], timer: 0, done: new Set() };
function thumbsDirty() { TH.done.clear(); queueThumbs(); }
function queueThumbs() {
  if (!root || root.hidden) return;
  TH.q = FX.map(e => e.id).filter(id => !TH.done.has(id) && root.querySelector(`canvas[data-th="${id}"]`));
  if (!TH.timer) TH.timer = setTimeout(thumbStep, 30);
}
async function thumbStep() {
  TH.timer = 0;
  const id = TH.q.shift(); if (!id) return;
  if (!TH.st) { TH.st = new Stage(270, 480); await sample.ready(false); }
  const e = effOf(id), tt = e.thumbT != null ? e.thumbT : 3.2, abs = 0.5 + tt, st = TH.st;
  st.snaps = {}; st.hist = [];
  if (e.needs && e.needs.includes('hist')) for (let k = 18; k >= 1; k--) { sample.draw(st, abs - k / 15); finishGrab(st, abs - k / 15, true); }
  sample.draw(st, abs); finishGrab(st, abs, !!(e.needs && e.needs.includes('hist')));
  compose(st, e, abs, { start: 0.5, dur: 12, P: S.P, F: S.F[e.id], thumbs: sample.thumbs, cues: sample.cues().map(x => x + 0.5), wave: sample.wave(), ampAt: t => sample.amp(t) });
  const cv = root.querySelector(`canvas[data-th="${id}"]`);
  if (cv) { const x = cv.getContext('2d'); x.drawImage(st.out, 0, 0, cv.width, cv.height); }
  TH.done.add(id);
  if (TH.q.length) TH.timer = setTimeout(thumbStep, 16);
}

/* ---------- 화면 ---------- */
const CSS = `
.ov { position: fixed; inset: 0; z-index: 75; display: flex; flex-direction: column; background: var(--bg); color: var(--ink); }
.ov[hidden] { display: none; }
.ov-head { flex: none; display: flex; align-items: center; gap: 10px; height: 60px; padding: 0 14px; border-bottom: 1px solid var(--line); }
.ov-brand { display: flex; flex-direction: column; line-height: 1.15; padding: 0 6px; }
.ov-brand i { font-style: normal; font-size: 10.5px; font-weight: 600; letter-spacing: .1em; color: var(--wine); }
.ov-brand b { font-size: 15px; font-weight: 700; letter-spacing: -.02em; white-space: nowrap; }
.ov-sp { flex: 1; }
.ov-say { flex: none; padding: 8px 16px; font-size: 12.5px; background: var(--panel); border-bottom: 1px solid var(--line); word-break: keep-all; }
.ov-say:empty { display: none; }
.ov-body { flex: 1; min-height: 0; display: grid; grid-template-columns: 300px minmax(0, 1fr) 320px; }
.ov-fx { min-height: 0; display: flex; flex-direction: column; border-right: 1px solid var(--line); }
.ov-fxhead { flex: none; padding: 14px 14px 10px; }
.ov-cap { margin: 0 2px 10px; font-size: 13px; font-weight: 700; }
.ov-cap small { font-weight: 500; color: var(--muted); margin-left: 6px; }
.ov-cats { display: flex; flex-wrap: wrap; gap: 5px; }
.ov-cats button { height: 28px; padding: 0 10px; border: 0; border-radius: 999px; background: var(--track); color: var(--muted); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
.ov-cats button[aria-pressed="true"] { background: var(--ink); color: var(--bg); }
.ov-grid { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 12px 20px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; align-content: start; }
.ov-card { display: flex; flex-direction: column; gap: 5px; padding: 6px; border: 0; border-radius: 14px; background: none; color: var(--ink); text-align: left; cursor: pointer; font: inherit; }
.ov-card:hover { background: var(--panel); }
.ov-card[aria-pressed="true"] { background: var(--panel); box-shadow: inset 0 0 0 1.5px var(--ink); }
.ov-card canvas { width: 100%; aspect-ratio: 9 / 16; border-radius: 10px; background: #d9dde5; display: block; }
.ov-card b { font-size: 12.5px; font-weight: 700; letter-spacing: -.01em; line-height: 1.3; word-break: keep-all; }
.ov-card small { font-size: 10.5px; color: var(--muted); }
.ov-center { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 10px; padding: 16px; background: var(--panel); }
.ov-box { position: relative; flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; }
.ov-box canvas { display: block; border-radius: 14px; box-shadow: 0 18px 40px -24px rgba(0,0,0,.45); background: #000; }
.ov-drop { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; text-align: center; border: 2px dashed var(--line); border-radius: 16px; background: var(--panel); color: var(--muted); font-size: 14px; line-height: 1.6; cursor: pointer; word-break: keep-all; padding: 20px; }
.ov-drop b { display: block; color: var(--ink); font-size: 16px; margin-bottom: 4px; }
.ov-box.empty .ov-drop, .ov-box.drag .ov-drop { display: flex; }
.ov-box.drag .ov-drop { border-color: var(--ink); color: var(--ink); }
.ov-tag { position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); white-space: nowrap; padding: 4px 10px; border-radius: 999px; background: rgba(0,0,0,.55); color: #fff; font-size: 11.5px; font-weight: 600; pointer-events: none; }
.ov-now { flex: none; display: flex; align-items: baseline; gap: 10px; padding: 0 2px; }
.ov-now b { font-size: 15px; font-weight: 700; }
.ov-now small { font-size: 12.5px; color: var(--muted); word-break: keep-all; }
.ov-bar { flex: none; display: flex; align-items: center; gap: 12px; }
.ov-bar input[type=range] { flex: 1; height: 18px; -webkit-appearance: none; appearance: none; background: transparent; cursor: pointer; --p: 0%; }
.ov-bar input[type=range]::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(to right, var(--ink) var(--p), var(--line) var(--p)); }
.ov-bar input[type=range]::-moz-range-track { height: 4px; border-radius: 2px; background: linear-gradient(to right, var(--ink) var(--p), var(--line) var(--p)); }
.ov-bar input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; margin-top: -5px; border-radius: 50%; background: var(--surface); box-shadow: 0 0 0 1.5px var(--ink); }
.ov-bar input[type=range]::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: var(--surface); box-shadow: 0 0 0 1.5px var(--ink); }
.ov-bar span { font-size: 12.5px; color: var(--muted); font-variant-numeric: tabular-nums; min-width: 86px; text-align: right; }
.ov-side { min-height: 0; overflow-y: auto; padding: 14px 16px 24px; border-left: 1px solid var(--line); }
.ov-sec { padding: 4px 0 18px; }
.ov-sec + .ov-sec { border-top: 1px solid var(--line); padding-top: 16px; }
.ov-sec h3 { margin: 0 0 10px; font-size: 13px; font-weight: 700; }
.ov-row { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; font-size: 12.5px; color: var(--muted); flex-wrap: wrap; }
.ov-row > span:first-child { min-width: 64px; }
.ov-sw { width: 24px; height: 24px; border-radius: 50%; border: 0; cursor: pointer; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); }
.ov-sw[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--bg), 0 0 0 3.5px var(--ink); }
.ov-side input[type=color] { width: 30px; height: 26px; padding: 0; border: 0; background: none; cursor: pointer; }
.ov-side input[type=number] { width: 72px; height: 30px; padding: 0 8px; border: 0; border-radius: 8px; background: var(--track); color: var(--ink); font: inherit; font-size: 13px; }
.ov-side select { width: 100%; height: 34px; padding: 0 10px; border: 0; border-radius: 9px; background: var(--track); color: var(--ink); font: inherit; font-size: 13.5px; }
.ov-f { display: flex; flex-direction: column; gap: 5px; margin: 0 0 12px; }
.ov-f > label { font-size: 12px; color: var(--muted); }
.ov-f input[type=text] { width: 100%; height: 34px; padding: 0 10px; border: 0; border-radius: 9px; background: var(--track); color: var(--ink); font: inherit; font-size: 13.5px; box-sizing: border-box; }
.ov-f input[type=text]:focus { outline: 2px solid var(--ink); outline-offset: -2px; }
.ov-hint { margin: 0; font-size: 12px; line-height: 1.6; color: var(--muted); word-break: keep-all; }
.ov-cues { font-size: 12px; color: var(--muted); }
.ov .ov-rec { background: #c8102e; color: #fff; }
@media (max-width: 1180px) { .ov-body { grid-template-columns: 250px minmax(0, 1fr) 280px; } .ov-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
@media (max-width: 860px) {
  .ov-body { display: flex; flex-direction: column; overflow-y: auto; }
  .ov-fx { border-right: 0; border-bottom: 1px solid var(--line); }
  .ov-grid { display: flex; overflow-x: auto; }
  .ov-card { flex: 0 0 110px; }
  .ov-center { min-height: 62vh; }
  .ov-side { border-left: 0; }
  .ov-head { overflow-x: auto; }
}`;
function build() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  root = document.createElement('div'); root.className = 'ov'; root.id = 'ov'; root.hidden = true;
  root.innerHTML = `
  <header class="ov-head">
    <button class="btn" type="button" data-o="back">← 모션랩</button>
    <div class="ov-brand"><i>STUDIO 04 · OVERLAY</i><b>영상 오버레이</b></div>
    <div class="seg" role="group" aria-label="영상 고르기"><button type="button" data-src="sample">견본</button><button type="button" data-src="file">내 영상</button><button type="button" data-src="cam">카메라</button></div>
    <span class="ov-sp"></span>
    <a class="btn" href="https://newsroom.dumokquoka.com/" target="_blank" rel="noopener" style="text-decoration:none;color:inherit" title="태블릿에서 학생들이 직접 찍고 꾸미는 뉴스 만들기">학생용 뉴스룸 ↗</a>
    <button class="cta" type="button" data-o="export" id="ovExport">영상으로 저장</button>
  </header>
  <p class="ov-say" id="ovSay" aria-live="polite"></p>
  <div class="ov-body">
    <aside class="ov-fx"><div class="ov-fxhead"><p class="ov-cap">효과 <span id="ovN"></span>가지<small>사람만 오려 앞뒤로</small></p><div class="ov-cats" id="ovCats"></div></div><div class="ov-grid" id="ovFx"></div></aside>
    <main class="ov-center">
      <div class="ov-now"><b id="ovNowName"></b><small id="ovNowDesc"></small></div>
      <div class="ov-box" id="ovBox"><canvas id="ovCanvas" aria-label="효과를 얹은 영상"></canvas><span class="ov-tag" id="ovTag"></span>
        <div class="ov-drop" id="ovDrop" role="button" tabindex="0"><div><b>내 영상을 끌어다 놓거나 눌러서 고르세요</b>말하는 사람이 나오는 영상이면 어떤 비율이든 돼요. 영상은 이 브라우저 안에서만 처리해요.</div></div></div>
      <div class="ov-bar"><button class="btn" type="button" data-o="play" id="ovPlay">▶ 재생</button><input type="range" id="ovSeek" min="0" max="12" step="0.01" value="0" aria-label="재생 위치"><span id="ovTime">0:00 / 0:12</span></div>
    </main>
    <aside class="ov-side">
      <section class="ov-sec"><h3>색과 때</h3>
        <div class="ov-row"><span>포인트 색</span><span id="ovSw"></span><input type="color" id="ovPoint" aria-label="포인트 색 직접 고르기"></div>
        <div class="ov-row"><span>나오는 때</span><input type="number" id="ovStart" min="0" max="600" step="0.1"><small>초부터</small></div>
        <div class="ov-row" id="ovTimingRow"><span>말 따라</span><div class="seg" id="ovTiming"><button type="button" data-tm="speech">말 시작마다</button><button type="button" data-tm="even">고르게</button></div></div>
        <p class="ov-cues" id="ovCues"></p>
        <div class="ov-row" id="ovMirrorRow" hidden><span>카메라</span><label><input type="checkbox" id="ovMirror"> 거울처럼 좌우 바꾸기</label></div>
      </section>
      <section class="ov-sec"><h3 id="ovFHead">글자</h3><div id="ovFields"></div></section>
      <section class="ov-sec"><h3>알아 두기</h3>
        <p class="ov-hint">영상은 이 브라우저 안에서만 처리하고 어디에도 올리지 않아요. 사람 분리는 구글 MediaPipe 도구를 씁니다(처음 한 번 10초쯤 걸려요). '영상으로 저장'은 영상 길이만큼 재생하며 그대로 녹화하니, 저장하는 동안 이 창을 띄워 두세요. 컴퓨터의 크롬·엣지에서 가장 잘 돼요.</p>
      </section>
    </aside>
  </div>
  <input type="file" id="ovFile" accept="video/*" hidden>`;
  document.body.appendChild(root);
  C.out = $('ovCanvas'); ctx = C.out.getContext('2d');
  $('ovN').textContent = FX.length;
  $('ovCats').innerHTML = `<button type="button" data-cat="all">전체 ${FX.length}</button>` + CATS.map(([k, ko]) => { const n = FX.filter(e => e.cat === k).length; return n ? `<button type="button" data-cat="${k}">${ko} ${n}</button>` : ''; }).join('');
  buildGrid();
  const SW = ['#1d48c8', '#1f3460', '#c8102e', '#6e1a2f', '#2f5d50', '#1d1d1f'];
  $('ovSw').innerHTML = SW.map(c => `<button type="button" class="ov-sw" data-sw="${c}" style="background:${c}" aria-label="${c}"></button>`).join(' ');
  root.addEventListener('click', onClick);
  $('ovPoint').addEventListener('input', e => { S.P = e.target.value; save(); syncSide(); CACHE.clear(); render(false); clearTimeout(S.thT); S.thT = setTimeout(thumbsDirty, 400); });
  $('ovStart').addEventListener('change', e => { S.start = Math.max(0, +e.target.value || 0); render(false); });
  $('ovMirror').addEventListener('change', e => { S.mirror = e.target.checked; });
  $('ovSeek').addEventListener('input', e => seek(+e.target.value));
  $('ovFile').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (f) openFile(f); e.target.value = ''; });
  const box = $('ovBox');
  $('ovDrop').addEventListener('click', () => $('ovFile').click());
  $('ovDrop').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('ovFile').click(); } });
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('drag'); });
  box.addEventListener('dragleave', () => box.classList.remove('drag'));
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('drag'); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f && /^video\//.test(f.type)) openFile(f); else say('영상 파일(mp4·mov·webm)을 놓아 주세요.'); });
  document.addEventListener('keydown', e => { if (!root || root.hidden) return; if (e.key === 'Escape' && !S.busy) close(); if (e.key === ' ' && !/input|textarea|select/i.test(e.target.tagName) && !e.target.closest('button')) { e.preventDefault(); togglePlay(); } });
  if (window.ResizeObserver) new ResizeObserver(fitStage).observe(box); else window.addEventListener('resize', fitStage);
}
function buildGrid() {
  const order = c => { const i = CATS.findIndex(x => x[0] === c); return i < 0 ? 99 : i; };
  const list = FX.filter(e => S.cat === 'all' || e.cat === S.cat).map((e, i) => [e, i]).sort((a, b) => order(a[0].cat) - order(b[0].cat) || a[1] - b[1]).map(x => x[0]);   // 갈래 차례로
  $('ovFx').innerHTML = list.map(e => `<button type="button" class="ov-card" data-fx="${e.id}"><canvas data-th="${e.id}" width="216" height="384"></canvas><b>${e.ko}</b><small>${(CATS.find(c => c[0] === e.cat) || ['', ''])[1]}${e.cue ? ' · 말 따라' : ''}</small></button>`).join('');
  root.querySelectorAll('[data-cat]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat === S.cat)));
  TH.done.clear(); queueThumbs(); syncFx(false);
}
function say(t) { const el = $('ovSay'); if (el) el.textContent = t || ''; }
function fitStage() {
  const box = $('ovBox'); if (!box || !C.out || !S.st) return;
  const bw = box.clientWidth, bh = box.clientHeight; if (!bw || !bh) return;
  const s = Math.min(bw / S.st.W, bh / S.st.H);
  C.out.style.width = Math.floor(S.st.W * s) + 'px'; C.out.style.height = Math.floor(S.st.H * s) + 'px';
}
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
function syncFx(fields = true) {
  root.querySelectorAll('[data-fx]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fx === S.eff)));
  const eff = effOf(S.eff);
  $('ovNowName').textContent = eff.ko; $('ovNowDesc').textContent = eff.desc || '';
  if (!fields) return;
  $('ovFHead').textContent = eff.ko + ' 글자';
  const F = S.F[eff.id];
  $('ovFields').innerHTML = eff.fields.map(d => {
    if (d.list) {
      const arr = Array.isArray(F[d.k]) ? F[d.k] : [];
      const rows = arr.concat(['']).slice(0, 8);
      return `<div class="ov-f"><label>${d.ko}</label>${rows.map((v, i) => `<input type="text" data-k="${d.k}" data-i="${i}" value="${esc(v)}" placeholder="${i >= arr.length ? '+ 더 쓰기' : ''}">`).join('')}</div>`;
    }
    if (d.opts) return `<div class="ov-f"><label>${d.ko}</label><select data-k="${d.k}">${d.opts.map(o => `<option value="${esc(o[0])}"${String(o[0]) === String(F[d.k]) ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select></div>`;
    if (d.num) return `<div class="ov-f"><label>${d.ko}</label><input type="number" data-k="${d.k}" min="${d.num[0]}" max="${d.num[1]}" step="${d.num[2]}" value="${esc(F[d.k])}"></div>`;
    return `<div class="ov-f"><label>${d.ko}</label><input type="text" data-k="${d.k}" value="${esc(F[d.k])}"></div>`;
  }).join('') || '<p class="ov-hint">이 효과는 고칠 글자가 없어요.</p>';
  $('ovFields').querySelectorAll('input, select').forEach(inp => inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', onField));
  $('ovFields').querySelectorAll('input[data-i]').forEach(inp => inp.addEventListener('change', () => syncFx()));
  $('ovTimingRow').hidden = !eff.cue;
  syncSide();
}
function onField(e) {
  const inp = e.target, k = inp.dataset.k, F = S.F[S.eff];
  if (inp.dataset.i != null) {
    const arr = Array.isArray(F[k]) ? F[k].slice() : [];
    arr[+inp.dataset.i] = inp.value;
    while (arr.length && !String(arr[arr.length - 1] || '').trim()) arr.pop();
    F[k] = arr;
  } else F[k] = inp.type === 'number' ? +inp.value : inp.value;
  CACHE.clear(); save(); render(false);
  TH.done.delete(S.eff); clearTimeout(S.thT); S.thT = setTimeout(queueThumbs, 300);
}
function syncSide() {
  root.querySelectorAll('[data-sw]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sw.toLowerCase() === S.P.toLowerCase())));
  $('ovPoint').value = S.P;
  $('ovStart').value = S.start;
  root.querySelectorAll('[data-tm]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tm === S.timing)));
  root.querySelectorAll('[data-src]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.src === S.mode)));
  $('ovMirrorRow').hidden = S.mode !== 'cam'; $('ovMirror').checked = S.mirror;
  const ex = $('ovExport');
  ex.textContent = S.mode === 'cam' ? (S.rec ? '■ 녹화 끝내기' : '● 녹화 시작') : S.rec ? '저장 멈추기' : '영상으로 저장';
  ex.classList.toggle('ov-rec', !!S.rec);
  const eff = effOf(S.eff);
  $('ovCues').textContent = eff.cue ? (S.mode === 'sample' ? '견본은 1.5초마다 말을 시작해요.' : S.mode === 'cam' ? `말 시작 ${S.cues.length}번 들었어요.` : S.cues.length ? `영상에서 말 시작 ${S.cues.length}곳을 찾았어요.` : '영상에서 말소리를 못 찾아서 고르게 움직여요.') : '';
  $('ovTag').textContent = S.mode === 'sample' ? '견본 쿼카쌤 · 내 영상을 올리면 진짜 사람이 오려져요' : S.mode === 'cam' ? (S.rec ? '● 녹화 중' : '카메라') : '';
  $('ovTag').hidden = !$('ovTag').textContent;
  $('ovBox').classList.toggle('empty', S.mode === 'file' && !S.v);
  $('ovPlay').hidden = S.mode === 'cam'; $('ovSeek').hidden = S.mode === 'cam';
}
function updBar() {
  if (!root || root.hidden) return;
  const t = T();
  $('ovTime').textContent = S.mode === 'cam' ? fmt(t) : `${fmt(t)} / ${fmt(S.dur)}`;
  const sk = $('ovSeek'); if (document.activeElement !== sk) { if (+sk.max !== +S.dur) sk.setAttribute('max', String(S.dur)); sk.value = String(t); }
  sk.style.setProperty('--p', (S.dur ? clamp(+sk.value / S.dur) * 100 : 0).toFixed(2) + '%');
  $('ovPlay').textContent = isPlaying() ? '❚❚ 멈춤' : '▶ 재생';
  if (S.mode === 'cam' && effOf(S.eff).cue) { const el = $('ovCues'); const s = `말 시작 ${S.cues.length}번 들었어요.`; if (el.textContent !== s) el.textContent = s; }
}
function isPlaying() { return S.mode === 'file' ? !!(S.v && !S.v.paused && !S.v.ended) : S.mode === 'sample' ? S.playing : true; }
function onClick(e) {
  const b = e.target.closest('button'); if (!b || !root.contains(b)) return;
  if (b.dataset.fx) { S.eff = b.dataset.fx; save(); syncFx(); if (S.mode === 'cam') { S.camT0 = performance.now(); S.cues = []; } if (S.st) { S.st.snaps = {}; } render(S.mode === 'sample'); return; }
  if (b.dataset.cat) { S.cat = b.dataset.cat; buildGrid(); return; }
  if (b.dataset.sw) { S.P = b.dataset.sw; save(); syncSide(); CACHE.clear(); render(false); thumbsDirty(); return; }
  if (b.dataset.tm) { S.timing = b.dataset.tm; syncSide(); render(false); return; }
  if (b.dataset.src) { if (S.busy) return; if (b.dataset.src === 'file') { if (S.mode === 'file' && S.v) return; useFileMode(); } else if (b.dataset.src === 'cam') openCam(); else useSample(); return; }
  const o = b.dataset.o;
  if (o === 'back') { if (!S.busy) close(); }
  else if (o === 'play') togglePlay();
  else if (o === 'export') exportVideo();
}

/* ---------- 영상 고르기 ---------- */
function stopSources() {
  if (S.v) { try { S.v.pause(); } catch (e) {} }
  if (S.stream) { S.stream.getTracks().forEach(t => t.stop()); S.stream = null; }
  if (S.actx) { try { S.actx.close(); } catch (e) {} S.actx = null; S.an = null; }
  S.playing = false;
}
async function useSample() {
  stopSources();
  if (S.v) { S.v.removeAttribute('src'); S.v.srcObject = null; S.v = null; }
  if (S.url) { URL.revokeObjectURL(S.url); S.url = ''; }
  S.mode = 'sample'; S.dur = sample.dur; S.cues = sample.cues(); S.wave = null; S.env = null;
  setSize(720, 1280); syncSide();
  await sample.ready(false);
  render(true);
}
function useFileMode() {
  stopSources();
  S.mode = 'file'; syncSide();
  if (!S.v) { ctx.clearRect(0, 0, C.out.width, C.out.height); $('ovFile').click(); }
  ensureVision();
}
async function openFile(file) {
  stopSources();
  if (S.url) URL.revokeObjectURL(S.url);
  const url = URL.createObjectURL(file); S.url = url;
  const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.src = url;
  S.v = v; S.mode = 'file'; S.thumbs = []; S.cues = []; S.wave = null; S.env = null; syncSide();
  say('영상을 여는 중이에요…');
  try { await once(v, 'loadeddata'); } catch (e) {}
  if (!v.videoWidth) { say('이 영상은 열 수 없어요. mp4(H.264)로 바꿔서 다시 올려 주세요.'); return; }
  S.dur = v.duration || 0; setSize(v.videoWidth, v.videoHeight); syncSide();
  v.addEventListener('seeked', () => render(true));
  v.addEventListener('ended', () => updBar());
  v.addEventListener('pause', () => updBar());
  loopVideo(v);
  say(S.vision ? '' : '사람을 찾는 도구를 불러오는 중이에요… 처음 한 번은 10초쯤 걸려요.');
  ensureVision();
  render(true);
  analyzeAudio(file).then(() => { syncSide(); render(false); });
  makeThumbs(url, S.dur).then(() => render(false));
}
async function openCam() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { say('이 브라우저에서는 카메라를 쓸 수 없어요.'); return; }
  stopSources();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: true }); }
  catch (e) { try { stream = await navigator.mediaDevices.getUserMedia({ video: true }); } catch (e2) { say('카메라를 켜지 못했어요. 주소창 옆 자물쇠에서 카메라 허용을 확인해 주세요.'); return; } }
  if (S.url) { URL.revokeObjectURL(S.url); S.url = ''; }
  const v = document.createElement('video'); v.playsInline = true; v.muted = true; v.srcObject = stream;
  S.stream = stream; S.v = v; S.mode = 'cam'; S.thumbs = []; S.cues = []; S.wave = null; S.env = null; S.camT0 = performance.now(); S.lastThumb = 0;
  await v.play().catch(() => {});
  if (!v.videoWidth) await once(v, 'loadeddata');
  setSize(v.videoWidth || 1280, v.videoHeight || 720);
  if (stream.getAudioTracks().length) {
    try { const AC = window.AudioContext || window.webkitAudioContext; S.actx = new AC(); const src = S.actx.createMediaStreamSource(stream); S.an = S.actx.createAnalyser(); S.an.fftSize = 1024; S.anBuf = new Float32Array(S.an.fftSize); src.connect(S.an); } catch (e) { S.an = null; }
  }
  syncSide(); ensureVision(); loopVideo(v);
}
function loopVideo(v) {
  const tick = () => { if (S.v !== v || !root || root.hidden) return; render(true); next(); };
  const next = () => { if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(tick); else requestAnimationFrame(tick); };
  next();
}
function sampleLoop() {
  if (S.mode !== 'sample' || !S.playing || !root || root.hidden) return;
  S.sampleT = (performance.now() - S.sampleT0) / 1000;
  if (S.sampleT >= S.dur) { if (S.rec) { S.sampleT = S.dur; render(true); finishRec(); return; } S.sampleT0 = performance.now(); S.sampleT = 0; }
  render(true);
  requestAnimationFrame(sampleLoop);
}
function togglePlay() {
  if (S.mode === 'file' && S.v) { if (S.v.paused || S.v.ended) { if (S.v.ended) S.v.currentTime = 0; S.v.play().catch(() => {}); } else S.v.pause(); updBar(); }
  else if (S.mode === 'sample') { S.playing = !S.playing; if (S.playing) { S.sampleT0 = performance.now() - S.sampleT * 1000; sampleLoop(); } updBar(); }
}
function seek(t) {
  if (S.mode === 'file' && S.v) { S.v.currentTime = clamp(t, 0, S.dur); }
  else if (S.mode === 'sample') { S.sampleT = clamp(t, 0, S.dur); S.sampleT0 = performance.now() - S.sampleT * 1000; render(true); }
}

/* ---------- 영상으로 저장 (화면을 그대로 녹화) ---------- */
function pickMime() {
  const list = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return list.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
}
async function exportVideo() {
  if (S.rec) { finishRec(); return; }
  if (!window.MediaRecorder || !C.out.captureStream) { say('이 브라우저에서는 영상 저장이 안 돼요. 컴퓨터의 크롬이나 엣지에서 열어 주세요.'); return; }
  if (S.mode === 'file' && !S.v) { $('ovFile').click(); return; }
  if (S.mode !== 'sample' && !S.vision) { say('사람을 찾는 도구를 불러온 뒤에 저장할게요…'); await ensureVision(); }
  const tracks = C.out.captureStream(30).getVideoTracks();
  if (S.mode === 'file') {
    const v = S.v; v.pause(); v.currentTime = 0; await once(v, 'seeked');
    const cs = v.captureStream ? v.captureStream() : v.mozCaptureStream ? v.mozCaptureStream() : null;
    if (cs) cs.getAudioTracks().forEach(t => tracks.push(t));
  } else if (S.mode === 'cam' && S.stream) S.stream.getAudioTracks().forEach(t => tracks.push(t));
  const mime = pickMime();
  let rec;
  try { rec = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 10e6 } : { videoBitsPerSecond: 10e6 }); }
  catch (e) { say('영상 저장을 시작하지 못했어요: ' + e.message); return; }
  const chunks = [];
  rec.ondataavailable = ev => { if (ev.data && ev.data.size) chunks.push(ev.data); };
  rec.onstop = () => {
    const type = rec.mimeType || mime || 'video/webm', ext = /mp4/.test(type) ? 'mp4' : 'webm';
    const blob = new Blob(chunks, { type }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `영상오버레이_${effOf(S.eff).ko.replace(/\s+/g, '')}.${ext}`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    S.rec = null; S.busy = false; syncSide();
    say(`저장했어요 (${ext.toUpperCase()}, ${(blob.size / 1048576).toFixed(1)}MB). 내려받기 폴더를 확인해 주세요.`);
  };
  S.rec = rec; S.busy = S.mode !== 'cam'; rec.start(250); syncSide();
  if (S.mode === 'file') {
    const v = S.v, prog = () => { if (S.rec === rec) say(`저장 중이에요… ${fmt(v.currentTime)} / ${fmt(S.dur)} · 끝날 때까지 이 창을 띄워 두세요.`); };
    v.addEventListener('timeupdate', prog);
    v.addEventListener('ended', () => { v.removeEventListener('timeupdate', prog); if (S.rec === rec) finishRec(); }, { once: true });
    v.play().catch(() => finishRec());
  } else if (S.mode === 'sample') {
    say('견본을 12초 녹화하고 있어요…');
    S.sampleT = 0; S.sampleT0 = performance.now(); S.playing = true; sampleLoop();
  } else say('녹화 중이에요. 다 됐으면 ‘녹화 끝내기’를 누르세요.');
}
function finishRec() {
  const rec = S.rec; if (!rec) return;
  if (S.mode === 'file' && S.v) S.v.pause();
  if (S.mode === 'sample') S.playing = false;
  try { if (rec.state !== 'inactive') rec.stop(); } catch (e) {}
}

/* ---------- 글꼴 미리 부르기 ---------- */
// 한글 웹글꼴은 글자 묶음마다 따로 오므로, 효과 기본 문구에 쓰인 글자를 미리 불러 둔 뒤 썸네일을 다시 그림
let fontsP = null;
function preloadFonts() {
  if (fontsP || !document.fonts || !document.fonts.load) return fontsP;
  const words = new Set(['가나다라마바사아자차카타파하 0123456789 %·…|']);
  FX.forEach(e => { words.add(e.ko); e.fields.forEach(d => { const v = S.F[e.id][d.k]; (Array.isArray(v) ? v : [v]).forEach(x => { if (typeof x === 'string') words.add(x); }); }); });
  const txt = Array.from(new Set(Array.from(words).join(''))).join('');
  const fams = ['700 20px "Pretendard Variable"', '900 20px "Noto Serif KR"', '400 20px "Nanum Pen Script"', '400 20px "Black Han Sans"', '400 20px "Gaegu"', '400 20px "JetBrains Mono"', '400 20px "Instrument Serif"'];
  fontsP = Promise.all(fams.map(f => document.fonts.load(f, txt).catch(() => 0))).then(() => { CACHE.clear(); thumbsDirty(); requestDraw(); });
  return fontsP;
}

/* ---------- 열고 닫기 ---------- */
function open() {
  if (!root) build();
  preloadFonts();
  root.hidden = false; document.documentElement.style.overflow = 'hidden';
  syncFx();
  if (S.mode === 'sample' || !S.st) useSample();
  else if (S.mode === 'file' && S.v) { loopVideo(S.v); render(true); }
  else if (S.mode === 'cam') openCam();
  requestAnimationFrame(fitStage);
  queueThumbs();
}
function close() {
  if (S.rec) return;
  stopSources();
  if (S.mode === 'cam') { S.mode = 'sample'; S.v = null; }
  root.hidden = true; document.documentElement.style.overflow = '';
}
// 점검용: 효과 하나를 정지 화면(또는 견본)에 여러 시각으로 그려 이미지로 돌려줌
async function test(o) {
  await preloadFonts();
  const e = effOf(o.fx), W = o.W || 720, H = o.H || 1280, st = new Stage(W, H), out = [];
  if (o.frame === 'sample') await sample.ready(W > H);
  const F = Object.assign(defaults(e), o.fields || {});
  const src = o.frame === 'sample'
    ? { start: 0.5, dur: 12, P: o.P || '#1d48c8', F, thumbs: sample.thumbs, cues: sample.cues().map(x => x + 0.5), wave: sample.wave(), ampAt: t => sample.amp(t) }
    : { start: 0.5, dur: o.dur || 14, P: o.P || '#1d48c8', F, thumbs: o.thumbs || [], cues: o.cues || [], wave: o.wave ? Float32Array.from(o.wave) : null, ampAt: t => (o.amp != null ? o.amp : 0.4 + 0.4 * Math.abs(Math.sin(t * 3))) };
  const hist = !!(e.needs && e.needs.includes('hist'));
  const still = () => {
    const fc = st.frame.getContext('2d'); fc.drawImage(o.frame, 0, 0, W, H);
    const mc = st.maskB.getContext('2d'); mc.clearRect(0, 0, st.maskB.width, st.maskB.height); mc.drawImage(o.mask, 0, 0, st.maskB.width, st.maskB.height);
    st.hasMask = true; st.face = Object.assign({}, o.face);
  };
  let prev = -1;
  for (const t of (o.times || [0.3, 1, 3])) {
    const abs = 0.5 + t;
    if (abs < prev) { st.snaps = {}; st.hist = []; }
    const from = hist ? Math.max(prev, abs - 1.4) : abs;
    for (let tt = from; tt <= abs + 1e-6; tt += hist ? 1 / 15 : 1) {
      if (o.frame === 'sample') sample.draw(st, tt); else still();
      finishGrab(st, tt, hist);
      if (tt < abs - 1e-6) compose(st, e, tt, src);   // 붙잡기(snap)가 제 시각에 일어나게
    }
    compose(st, e, abs, src); prev = abs;
    out.push(st.out.toDataURL('image/jpeg', 0.85));
  }
  return out;
}
// 점검용: 견본으로 효과 하나를 n장 그리는 데 드는 평균 ms (사람 판 준비는 빼고 효과 몫만)
async function bench(id, W = 1080, H = 1920, n = 30) {
  const e = effOf(id), st = new Stage(W, H); await sample.ready(W > H);
  const src = { start: 0.5, dur: 12, P: '#1d48c8', F: S.F[e.id], thumbs: sample.thumbs, cues: sample.cues().map(x => x + 0.5), wave: sample.wave(), ampAt: t => sample.amp(t) };
  const hist = !!(e.needs && e.needs.includes('hist'));
  let tot = 0;
  for (let i = 0; i < n + 5; i++) {
    const abs = 3 + i / 30;
    sample.draw(st, abs); finishGrab(st, abs, hist);
    const t0 = performance.now(); compose(st, e, abs, src); st.ctx.getImageData(0, 0, 1, 1); const dt = performance.now() - t0;
    if (i >= 5) tot += dt;
  }
  return tot / n;
}
window.QuokaOverlay = { open, close, test, bench, _S: S, _fx: FX, _cats: CATS,
  // 뉴스룸 같은 다른 화면이 같은 엔진을 쓰게
  engine: { Stage, compose, finishGrab, processVideo, loadVision, audioInfo, thumbsOf, preloadFonts, sample, defaults, effOf, FX, CATS, SCENES, mk, cover, clamp, ease, spring, rr, text, fitSize, glass } };
})();
