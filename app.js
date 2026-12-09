/* 우리 반 뉴스룸 (QUOKA NEWSROOM) — 태블릿에서 학생이 직접 찍고 꾸미는 뉴스 만들기 앱
   흐름: 내 뉴스 → 꼭지 고르기 → 대본 → 촬영(프롬프터) → 꾸미기(효과 겹치기) → 점검표 → 한 편으로 잇기 · 저장 · 공유
   영상과 작업은 이 기기 안(IndexedDB)에만 두고 어디에도 올리지 않는다. 옮길 때는 작업 파일(.qnews)로 내보내고 불러온다.
   효과 엔진은 engine/ov.js (쿼카 모션랩 OVERLAY와 같은 엔진, 효과 100가지)를 앱 안에 같이 넣어 씀. */
(() => {
'use strict';
const Q = window.QuokaOverlay, E = Q && Q.engine;
const $ = id => document.getElementById(id);
const view = $('view');
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const fmt = s => { s = Math.max(0, +s || 0); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
const once = (el, ev) => new Promise(r => el.addEventListener(ev, r, { once: true }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2, 9);
const today = () => { const d = new Date(); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; };
function toast(t, ms = 2600) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), ms); }
if (!E) { view.innerHTML = '<div class="wrap"><h1>불러오지 못했어요</h1><p class="lead">새로고침한 뒤 다시 열어 주세요.</p></div>'; return; }

/* ---------- 꼭지 틀 (뉴스 꼭지마다 바탕 효과 + 겹치는 효과 + 대본 길잡이 + 꼭 채울 칸) ---------- */
// f: [효과, 칸, 학생에게 보일 이름, 기본값('{title}' '{date}' 바꿔 넣음)]
const TPL = [
  { id: 'opening', ko: '오프닝', kick: 'OPENING', desc: '앵커가 오늘 뉴스를 소개해요', base: 'anchor', layers: ['lower3'],
    guide: ['인사하고 뉴스 이름을 말해요', '오늘 전할 소식을 두세 가지 짧게 알려요', '1분이 넘지 않게!'],
    script: '안녕하십니까. {title}입니다.\n오늘 전해 드릴 소식은 세 가지입니다.\n첫째, …\n둘째, …\n셋째, …\n먼저 첫 소식입니다.',
    f: [['anchor', 'SHOW', '책상 앞 글', '{title}'], ['anchor', 'CH', '방송 로고', '우리 반 뉴스'], ['lower3', 'NAME', '앵커 이름', '쿼카 앵커'], ['lower3', 'ROLE', '역할', '{title} 진행']] },
  { id: 'breaking', ko: '속보', kick: 'BREAKING', desc: '방금 들어온 소식을 빠르게 전해요', base: 'anchor', layers: ['breaking', 'lower3'],
    guide: ['무슨 일이 언제, 어디서 있었는지 먼저 말해요', '확인된 사실만! 짐작은 "아직 확인되지 않았습니다"라고', '아래 흐르는 띠에 짧은 소식을 적어요'],
    script: '속보입니다.\n오늘 ○교시, 우리 반에서 …\n자세한 소식은 확인되는 대로 전해 드리겠습니다.',
    f: [['anchor', 'SHOW', '책상 앞 글', '{title}'], ['anchor', 'CH', '방송 로고', '우리 반 뉴스'], ['breaking', 'HEAD', '속보 제목', '우리 반 화분에 첫 꽃이 피었습니다'], ['breaking', 'TICKER', '흐르는 소식 (줄마다 하나)', null], ['lower3', 'NAME', '앵커 이름', '쿼카 앵커'], ['lower3', 'ROLE', '역할', '속보 진행']] },
  { id: 'report', ko: '현장 리포트', kick: 'LIVE', desc: '기자가 현장에서 직접 전해요', base: null, layers: ['live', 'lower3'],
    guide: ['지금 있는 곳을 먼저 알려요', '보이는 것을 생생하게 설명해요', '마지막에 이름과 함께 마무리해요'],
    script: '저는 지금 ○○에 나와 있습니다.\n이곳에서는 …\n지금까지 ○○에서 쿼카 기자였습니다.',
    f: [['live', 'PLACE', '현장 장소', '학교 운동장'], ['live', 'NOTE', '아래 알림', '현장에 나가 있는 기자를 연결합니다'], ['lower3', 'NAME', '기자 이름', '쿼카 기자'], ['lower3', 'ROLE', '역할', '{title} 현장 기자']] },
  { id: 'interview', ko: '인터뷰', kick: 'INTERVIEW', desc: '친구나 선생님의 생각을 들어요', base: null, layers: ['interview'],
    guide: ['인터뷰 전에 꼭 허락을 받아요', '질문은 "왜", "어떻게"로 열어 줘요', '들은 말을 바꾸지 않고 그대로 전해요'],
    script: '질문: …에 대해 어떻게 생각하세요?\n(답을 듣고 고개를 끄덕여 주세요)',
    f: [['interview', 'Q', '질문', '우리 반에서 가장 좋은 시간은 언제인가요?'], ['interview', 'NAME', '인터뷰한 사람', '다람이'], ['interview', 'ROLE', '소개', '6학년 1반 학생'], ['interview', 'SUMS', '답 요약 (말할 때마다 다음 줄)', ['점심시간이 제일 좋아요', '친구들과 함께라서요']]] },
  { id: 'weather', ko: '날씨', kick: 'WEATHER', desc: '기상 캐스터가 내일 날씨를 알려요', base: 'weather', layers: ['lower3'],
    guide: ['지역마다 날씨와 기온을 알려요', '우산이나 옷차림 같은 도움말을 덧붙여요', '날씨 정보는 어디서 찾았는지 밝혀요'],
    script: '내일 날씨입니다.\n아침에는 쌀쌀하지만 낮에는 …\n외투를 꼭 챙기세요.',
    f: [['weather', 'TITLE', '제목', '내일 날씨'], ['weather', 'PLACES', '지역 (줄마다 하나)', null], ['weather', 'TEMPS', '기온 (지역 순서대로)', null], ['weather', 'SKIES', '날씨: 맑음·구름·비·눈', null], ['lower3', 'NAME', '기상 캐스터', '쿼카 캐스터'], ['lower3', 'ROLE', '역할', '{title} 날씨'], ['lower3', 'HIDE', '이름 자막이 접히는 때 (초)', 5]] },
  { id: 'sports', ko: '스포츠', kick: 'SPORTS', desc: '체육 시간·반 대항 경기 소식', base: null, layers: ['scoreboard', 'lower3'],
    guide: ['두 팀과 점수를 먼저 알려요', '가장 멋진 장면 하나를 골라 설명해요', '이긴 팀과 진 팀 모두 존중하는 말로'],
    script: '오늘 체육 시간 피구 경기 소식입니다.\n…',
    f: [['scoreboard', 'TEAM1', '첫째 팀', '1모둠'], ['scoreboard', 'SCORE1', '첫째 팀 점수', '3'], ['scoreboard', 'TEAM2', '둘째 팀', '2모둠'], ['scoreboard', 'SCORE2', '둘째 팀 점수', '2'], ['scoreboard', 'INFO', '경기 정보', '6학년 피구 · 강당 · 점수는 예시'], ['lower3', 'NAME', '기자 이름', '쿼카 기자'], ['lower3', 'ROLE', '역할', '{title} 스포츠']] },
  { id: 'factcheck', ko: '팩트체크', kick: 'FACT CHECK', desc: '소문이 사실인지 근거로 따져요', base: 'anchor', layers: ['factcheck'],
    guide: ['확인할 주장을 한 문장으로 적어요', '근거 자료를 찾고, 근거 줄에 출처와 확인한 날을 함께 적어요', '판정: 사실 · 대체로 사실 · 판단 유보 · 대체로 거짓 · 거짓'],
    script: '팩트체크입니다.\n"…"라는 말이 퍼지고 있는데요, 사실일까요?\n확인해 보니 …\n그래서 이 주장은 …입니다.',
    f: [['factcheck', 'CLAIM', '확인할 주장', '겨울방학이 일주일 늘어난다'], ['factcheck', 'VERDICT', '판정', null], ['factcheck', 'BASIS', '근거와 출처 한 줄', '학교 누리집 학사 일정 확인 ({date})'], ['anchor', 'SHOW', '책상 앞 글', '{title}'], ['anchor', 'CH', '방송 로고', '우리 반 뉴스']] },
  { id: 'adcheck', ko: '광고 살펴보기', kick: 'AD CHECK', desc: '광고와 정보를 구분하는 법을 알려요', base: null, layers: ['adlabel', 'lower3'],
    guide: ['광고인지 아닌지 알아보는 표시를 찾아요', '광고가 무엇을 바라는지 생각해요', '광고를 소개할 땐 꼭 "광고 표시"를 해요'],
    script: '이 영상은 정말 정보일까요, 광고일까요?\n…',
    f: [['adlabel', 'LABEL', '표시 글', '광고 포함'], ['adlabel', 'NOTE', '아래 한 줄', '이 장면은 광고를 살펴보려고 만든 예시예요'], ['lower3', 'NAME', '기자 이름', '쿼카 기자'], ['lower3', 'ROLE', '역할', '{title} 매체 탐구']] },
  { id: 'closing', ko: '클로징', kick: 'CLOSING', desc: '앵커가 뉴스를 마무리해요', base: 'anchor', layers: ['lower3'],
    guide: ['오늘 소식을 한 줄로 정리해요', '보는 사람에게 인사해요'],
    script: '지금까지 {title}이었습니다.\n다음 주에 더 알찬 소식으로 찾아뵙겠습니다.\n감사합니다.',
    f: [['anchor', 'SHOW', '책상 앞 글', '{title}'], ['anchor', 'CH', '방송 로고', '우리 반 뉴스'], ['lower3', 'NAME', '앵커 이름', '쿼카 앵커'], ['lower3', 'ROLE', '역할', '{title} 진행']] },
  { id: 'free', ko: '자유 꼭지', kick: 'FREE', desc: '효과 100가지 중에서 마음대로 골라요', base: null, layers: [],
    guide: ['무엇을 보여 줄지 한 문장으로 정해요', '꾸미기에서 효과를 골라 얹어요'], script: '', f: [] }
];
const CHECKS = [
  ['fact', '사실과 의견을 구분해서 말했나요?'],
  ['source', '다른 곳에서 가져온 자료는 출처를 밝혔나요?'],
  ['consent', '친구·선생님의 얼굴과 목소리를 담기 전에 허락을 받았나요?'],
  ['ad', '광고나 협찬이 있다면 표시했나요?'],
  ['ai', 'AI로 만든 그림·목소리가 있다면 표시했나요?'],
  ['viewer', '보는 사람(우리 반·가족)이 이해하기 쉽게 만들었나요?']
];
const COLORS = ['#1d48c8', '#1f3460', '#c8102e', '#6e1a2f', '#2f5d50', '#1d1d1f'];

/* ---------- 저장 (이 기기 안 IndexedDB) ---------- */
const DB = (() => {
  let p = null;
  const open = () => p || (p = new Promise((ok, no) => {
    const r = indexedDB.open('quoka-newsroom-app', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('projects'); r.result.createObjectStore('clips'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  }));
  const run = async (store, mode, fn) => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction(store, mode), req = fn(t.objectStore(store)); t.oncomplete = () => ok(req ? req.result : undefined); t.onerror = () => no(t.error); }); };
  return { get: (s, k) => run(s, 'readonly', o => o.get(k)), all: s => run(s, 'readonly', o => o.getAll()), put: (s, k, v) => run(s, 'readwrite', o => o.put(v, k)), del: (s, k) => run(s, 'readwrite', o => o.delete(k)) };
})();
// 뉴스 한 편 = 프로젝트 하나. 여러 편을 이 기기에 따로 둔다.
let PJ = null, LIST = [], saveT = 0, savingFailed = false;
const newProject = () => ({ v: 1, id: uid() + uid(), created: Date.now(), updated: Date.now(), title: '6학년 ○반 뉴스', crew: '', ori: '', P: '#1d48c8', titleCard: true, gapCard: true, endCard: true, checks: {}, segs: [] });
function save() {
  if (!PJ) return; PJ.updated = Date.now(); clearTimeout(saveT);
  const pj = PJ;
  saveT = setTimeout(() => { DB.put('projects', pj.id, JSON.parse(JSON.stringify(pj))).then(() => { savingFailed = false; }).catch(() => { if (!savingFailed) toast('이 기기에 저장하지 못했어요. 저장 공간을 확인해 주세요.'); savingFailed = true; }); }, 250);
}
async function loadList() {
  try { LIST = (await DB.all('projects')) || []; } catch (e) { LIST = []; }
  LIST = LIST.filter(p => p && p.id && Array.isArray(p.segs)).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  return LIST;
}
async function removeProject(pj) {
  for (const sg of pj.segs || []) if (sg.clip) { try { await DB.del('clips', sg.clip); } catch (e) {} clipCache.delete(sg.clip); }
  try { await DB.del('projects', pj.id); } catch (e) {}
}
// 오래 안 열어도 브라우저가 지우지 않게 부탁 (특히 태블릿)
let persistAsked = false;
function askPersist() { if (persistAsked) return; persistAsked = true; try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch (e) {} }
// 녹화·저장 동안 화면이 꺼지지 않게
const WAKE = { s: null, async on() { try { if (navigator.wakeLock && !this.s) { this.s = await navigator.wakeLock.request('screen'); this.s.addEventListener('release', () => { this.s = null; }); } } catch (e) {} }, off() { try { this.s && this.s.release(); } catch (e) {} this.s = null; } };
const clipCache = new Map();
async function clipOf(key) {
  if (!key) return null;
  if (clipCache.has(key)) return clipCache.get(key);
  let blob = null; try { blob = await DB.get('clips', key); } catch (e) {}
  if (!blob) return null;
  const c = { blob, url: URL.createObjectURL(blob), info: null, thumbs: null };
  clipCache.set(key, c); return c;
}

/* ---------- 효과 ---------- */
const fxOf = id => E.FX.find(e => e.id === id) || null;
const fill = s => String(s == null ? '' : s).replace(/\{title\}/g, PJ.title || '').replace(/\{date\}/g, today());
function fieldsFor(seg, id) {
  const e = fxOf(id); if (!e) return {};
  seg.F = seg.F || {};
  seg.F[id] = Object.assign(E.defaults(e), seg.F[id] || {});
  return seg.F[id];
}
function newSeg(tplId) {
  const T = TPL.find(t => t.id === tplId) || TPL[TPL.length - 1];
  const seg = { id: uid(), tpl: T.id, title: T.ko, script: fill(T.script), base: T.base && fxOf(T.base) ? T.base : null, layers: T.layers.filter(fxOf), F: {}, clip: null, dur: 0, thumb: '', start: 0.4 };
  T.f.forEach(([fx, k, , v]) => { const F = fieldsFor(seg, fx); if (v != null && k in F) F[k] = Array.isArray(v) ? v.map(fill) : typeof v === 'number' ? v : fill(v); });
  return seg;
}

/* ---------- 영상 길이 (녹화한 webm은 길이를 모르는 경우가 있음) ---------- */
async function readyVideo(v) {
  if (v.readyState < 2) await Promise.race([once(v, 'loadeddata'), sleep(8000)]);
  if (!isFinite(v.duration) || !v.duration) {
    v.currentTime = 1e7;
    await Promise.race([once(v, 'durationchange'), sleep(3000)]);
    v.currentTime = 0; await Promise.race([once(v, 'seeked'), sleep(2000)]);
  }
  return isFinite(v.duration) ? v.duration : 0;
}
function pickMime() {
  const list = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return window.MediaRecorder ? (list.find(m => MediaRecorder.isTypeSupported(m)) || '') : '';
}
async function clipInfo(c) {
  if (!c.info) c.info = await E.audioInfo(await c.blob.arrayBuffer());
  if (!c.thumbs) { const v = document.createElement('video'); v.src = c.url; v.muted = true; v.playsInline = true; const d = await readyVideo(v); c.thumbs = await E.thumbsOf(c.url, d || 1, 10); }
  return c;
}
function srcFor(seg, c, dur) {
  const env = c && c.info && c.info.env;
  return { start: seg.start || 0.4, dur: dur || seg.dur || 10, P: PJ.P, thumbs: (c && c.thumbs) || [], cues: (c && c.info && c.info.cues) || [], wave: c && c.info && c.info.wave,
    ampAt: t => { if (!env) return 0; const i = Math.floor(t / 0.02); return i >= 0 && i < env.length ? env[i] : 0; } };
}
// 판(st)에 한 장: 바탕 효과 → 겹치는 효과들
function paint(st, seg, t, src) {
  const base = seg.base && fxOf(seg.base);
  if (base) E.compose(st, base, t, Object.assign({}, src, { F: fieldsFor(seg, base.id) }));
  else st.ctx.drawImage(st.frame, 0, 0);
  (seg.layers || []).forEach(id => { const e = fxOf(id); if (e && id !== seg.base) E.compose(st, e, t, Object.assign({}, src, { F: fieldsFor(seg, id) }), { layer: true }); });
}
const needsHist = seg => [seg.base].concat(seg.layers || []).some(id => { const e = id && fxOf(id); return e && e.needs && e.needs.includes('hist'); });
let vision = null;
const visionReady = () => vision ? Promise.resolve(vision) : E.loadVision().then(v => (vision = v));

/* ---------- 화면: 꼭지 목록 ---------- */
let cur = { view: 'lib', seg: null, tab: 'script' };
function go(v, seg, tab) {
  stopAll(); cur = { view: v, seg: seg || null, tab: tab || 'script' };
  const back = $('goHome'); back.hidden = !['home', 'seg', 'export'].includes(v); back.textContent = v === 'home' ? '← 내 뉴스' : '← 꼭지 목록';
  document.querySelectorAll('[data-nav]').forEach(b => { const on = b.dataset.nav === v || (b.dataset.nav === 'lib' && ['home', 'seg', 'export'].includes(v)); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  render(); window.scrollTo(0, 0);
}
function render() {
  if (cur.view === 'lib') library(); else if (cur.view === 'home') home(); else if (cur.view === 'seg') segView(); else if (cur.view === 'export') exportView();
  else if (cur.view === 'gallery') galleryView(); else if (cur.view === 'teacher') { view.onclick = null; window.NRTeacher ? window.NRTeacher.render(view) : (view.innerHTML = '<div class="wrap"><p class="lead">선생님 페이지를 불러오지 못했어요.</p></div>'); }
}
const tplImg = id => `assets/tpl/${id}.jpg`;

/* ---------- 화면: 내 뉴스 (여러 편) ---------- */
const STEPS = [['01', '꼭지 고르기', '오프닝·속보·인터뷰·날씨… 뉴스 한 토막씩'], ['02', '대본', '길잡이 질문을 보며 쓰기'], ['03', '촬영', '3·2·1, 대본이 프롬프터로'], ['04', '꾸미기', '이름 자막·속보 띠 같은 효과 얹기'], ['05', '완성', '점검표 확인하고 한 편으로 잇기']];
const dstr = t => { const d = new Date(t || Date.now()); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const totalDur = pj => (pj.segs || []).reduce((a, s) => a + (s.clip ? s.dur || 0 : 0), 0);
async function library() {
  await loadList(); if (cur.view !== 'lib') return;
  let usage = '';
  try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); if (e && e.usage) usage = `앱과 영상이 이 기기에서 쓰는 공간 ${(e.usage / 1048576).toFixed(0)}MB`; } } catch (e) {}
  view.innerHTML = `<div class="wrap">
    <h2 class="h-sec">우리 반 뉴스룸</h2>
    <div class="tiles">
      <article class="tile hero"><span class="img" style="background-image:url(assets/hero.jpg)"></span>
        <div class="tx"><span class="eyebrow red">새 뉴스</span><span class="headline">찍고, 꾸미고,<br>한 편으로.</span>
          <p>대본을 쓰고, 프롬프터를 보며 찍고, 앵커 데스크·속보 자막 같은 뉴스 효과를 얹어 우리 반 뉴스를 완성해요. 영상은 이 기기 안에만 저장돼요.</p>
          <div class="row" style="margin-top:18px"><button class="btn primary" id="newPj">새 뉴스 만들기</button><button class="btn" id="openFile">작업 파일 불러오기</button><button class="btn ghost" id="install" hidden>앱으로 설치</button></div>
          <p class="say" id="installHint"></p></div></article>
    </div>
    <ol class="steps">${STEPS.map(([n, t, d]) => `<li><em>${n}</em><b>${t}</b><small>${d}</small></li>`).join('')}</ol>
    <div class="lib-head"><h2 class="h-sec">내 뉴스</h2><span class="muted small">${LIST.length}편${usage ? ' · ' + esc(usage) : ''}</span></div>
    <div class="tiles three">${LIST.length ? LIST.map(pj => { const th = (pj.segs || []).find(s => s.thumb), n = (pj.segs || []).length, shot = (pj.segs || []).filter(s => s.clip).length;
      return `<article class="tile"><button class="tile" style="box-shadow:none;border-radius:0" data-open="${pj.id}"><span class="img" style="${th ? `background-image:url(${th.thumb})` : ''}">${th ? '' : '<span class="empty-img"><i></i></span>'}${totalDur(pj) ? `<span class="dur">${fmt(totalDur(pj))}</span>` : ''}</span>
        <span class="tx"><span class="eyebrow">꼭지 ${n}개 · 찍은 꼭지 ${shot}개</span><span class="headline">${esc(pj.title || '이름 없는 뉴스')}</span><span class="meta">${dstr(pj.updated)} 고침</span></span></button>
        <div class="acts"><button class="btn small" data-out="${pj.id}">파일로 내보내기</button><button class="btn small ghost" data-rm="${pj.id}">지우기</button></div></article>`; }).join('')
      : '<div class="empty-note"><b>아직 만든 뉴스가 없어요</b>‘새 뉴스 만들기’를 눌러 첫 뉴스를 시작해 보세요. 모둠마다 한 편씩 만들면 좋아요.</div>'}</div>
  </div>`;
  installUI();
  view.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'newPj') { PJ = newProject(); LIST.unshift(PJ); save(); go('home'); }
    else if (b.id === 'openFile') pickProject();
    else if (b.id === 'install') doInstall();
    else if (b.dataset.open) { PJ = LIST.find(p => p.id === b.dataset.open); if (PJ) go('home'); }
    else if (b.dataset.out) { const pj = LIST.find(p => p.id === b.dataset.out); if (pj) exportProjectFile(pj, b); }
    else if (b.dataset.rm) { const pj = LIST.find(p => p.id === b.dataset.rm); if (pj && window.confirm(`'${pj.title}' 뉴스를 지울까요? 찍은 영상도 모두 지워지고 되돌릴 수 없어요.`)) { await removeProject(pj); library(); } }
  };
}
function home() {
  if (!PJ) return go('lib');
  const segs = PJ.segs;
  view.innerHTML = `<div class="wrap wide">
    <div class="hero">
      <div><span class="eyebrow">${today()}</span><h1>우리 반 뉴스를 만들어요</h1>
        <p class="lead">꼭지(뉴스 한 토막)를 하나씩 만들고, 마지막에 한 편으로 이어 붙여요. 영상은 이 기기 안에만 저장돼요.</p>
        <div class="field"><label for="pjTitle">뉴스 이름</label><input type="text" id="pjTitle" value="${esc(PJ.title)}" maxlength="30"></div>
        <div class="field"><label for="pjCrew">만든 사람들 (끝 화면에 나와요)</label><input type="text" id="pjCrew" value="${esc(PJ.crew)}" placeholder="예: 앵커 쿼카, 기자 다람이, 촬영 너구리" maxlength="120"></div>
      </div>
      <div class="card"><h2>꼭지 ${segs.length}개</h2>
        <div class="segs">${segs.length ? segs.map((s, i) => `<div class="seg">
          <span class="no">${String(i + 1).padStart(2, '0')}</span>
          <span class="th" style="${s.thumb ? `background-image:url(${s.thumb})` : ''}">${s.dur ? `<span>${fmt(s.dur)}</span>` : ''}</span>
          <div><b>${esc(s.title)}</b><small>${esc((TPL.find(t => t.id === s.tpl) || {}).ko || '')}${s.clip ? '<span class="tag ok">촬영 완료</span>' : '<span class="tag no">아직 안 찍음</span>'}</small></div>
          <div class="acts"><button class="btn small" data-up="${i}" aria-label="위로" ${i ? '' : 'disabled'}>↑</button><button class="btn small" data-down="${i}" aria-label="아래로" ${i < segs.length - 1 ? '' : 'disabled'}>↓</button><button class="btn small" data-del="${i}">지우기</button><button class="btn small primary" data-edit="${s.id}">만들기</button></div>
        </div>`).join('') : '<p class="lead" style="margin:0">아직 꼭지가 없어요. 아래에서 첫 꼭지를 골라 보세요. 보통 <b>오프닝 → 소식 두세 개 → 클로징</b> 순서예요.</p>'}</div>
        <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap"><button class="btn primary" id="toExport" ${segs.some(s => s.clip) ? '' : 'disabled'}>뉴스 완성하기 →</button></div>
      </div>
    </div>
    <h2 class="h-sec">꼭지 더하기</h2>
    <div class="tpls">${TPL.map(t => `<button class="tpl" data-tpl="${t.id}"><span class="img" style="background-image:url(${tplImg(t.id)})"></span><span class="tx"><i>${t.kick}</i><b>${t.ko}</b><small>${t.desc}</small></span></button>`).join('')}</div>
  </div>`;
  $('pjTitle').addEventListener('input', e => { PJ.title = e.target.value; save(); });
  $('pjCrew').addEventListener('input', e => { PJ.crew = e.target.value; save(); });
  view.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tpl) { const s = newSeg(b.dataset.tpl); PJ.segs.push(s); save(); go('seg', s.id, 'script'); }
    else if (b.dataset.edit) go('seg', b.dataset.edit, 'script');
    else if (b.dataset.up) { const i = +b.dataset.up; [PJ.segs[i - 1], PJ.segs[i]] = [PJ.segs[i], PJ.segs[i - 1]]; save(); home(); }
    else if (b.dataset.down) { const i = +b.dataset.down; [PJ.segs[i + 1], PJ.segs[i]] = [PJ.segs[i], PJ.segs[i + 1]]; save(); home(); }
    else if (b.dataset.del) { const i = +b.dataset.del; if (confirmDel(PJ.segs[i])) { const k = PJ.segs[i].clip; PJ.segs.splice(i, 1); if (k) DB.del('clips', k).catch(() => {}); save(); home(); } }
    else if (b.id === 'toExport') go('export');
  };
}
function confirmDel(s) { return window.confirm(`'${s.title}' 꼭지를 지울까요? 찍은 영상도 함께 지워져요.`); }

/* ---------- 화면: 꼭지 만들기 (대본 · 촬영 · 꾸미기) ---------- */
const segOf = id => PJ.segs.find(s => s.id === id);
function segView() {
  const seg = segOf(cur.seg); if (!seg) return go('home');
  const T = TPL.find(t => t.id === seg.tpl) || TPL[TPL.length - 1];
  const tabs = [['script', '01', '대본'], ['shoot', '02', '촬영'], ['deco', '03', '꾸미기']];
  view.innerHTML = `<div class="wrap wide">
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><div style="flex:1;min-width:220px"><p class="lead" style="margin:0">${esc(T.ko)} 꼭지</p>
      <input type="text" id="segTitle" value="${esc(seg.title)}" maxlength="24" aria-label="꼭지 이름" style="font-size:26px;font-weight:800;letter-spacing:-.02em;border:0;background:none;padding:2px 0;width:100%"></div>
      <div class="tabs" role="tablist">${tabs.map(([k, n, ko]) => `<button role="tab" data-tab="${k}" aria-selected="${cur.tab === k}"><em>${n}</em>${ko}</button>`).join('')}</div></div>
    <div id="pane"></div></div>`;
  $('segTitle').addEventListener('input', e => { seg.title = e.target.value; save(); });
  view.onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { stopAll(); cur.tab = b.dataset.tab; segView(); } };
  if (cur.tab === 'script') scriptPane(seg, T); else if (cur.tab === 'shoot') shootPane(seg, T); else decoPane(seg, T);
}
function scriptPane(seg, T) {
  const req = T.f.filter(([fx]) => fxOf(fx));
  $('pane').innerHTML = `<div class="ed">
    <div class="card"><div class="guide"><b>이렇게 써 봐요</b><ol>${T.guide.map(g => `<li>${esc(g)}</li>`).join('')}</ol></div>
      <div class="field"><label for="script">대본 (촬영할 때 프롬프터로 떠요)</label><textarea id="script" placeholder="말할 내용을 적어요">${esc(seg.script)}</textarea></div>
      <button class="btn primary" data-next="shoot">다 썼어요, 촬영하러 가기 →</button></div>
    <div class="card side"><h3>화면에 나올 글자</h3>${req.length ? req.map(([fx, k, ko]) => { const F = fieldsFor(seg, fx), v = F[k], d = (fxOf(fx).fields || []).find(x => x.k === k) || {};
        const box = d.opts ? `<select data-fx="${fx}" data-k="${k}">${d.opts.map(o => `<option value="${esc(o[0])}" ${String(o[0]) === String(v) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`
          : Array.isArray(v) ? `<textarea data-fx="${fx}" data-k="${k}" data-list="1" style="min-height:110px">${esc(v.join('\n'))}</textarea>` : `<input type="text" data-fx="${fx}" data-k="${k}" value="${esc(v)}">`;
        return `<div class="field"><label>${esc(ko)}</label>${box}</div>`; }).join('') : '<p class="lead">꾸미기에서 효과를 고르면 글자 칸이 생겨요.</p>'}
      <p class="say">글자는 꾸미기에서 더 고칠 수 있어요.</p></div></div>`;
  $('script').addEventListener('input', e => { seg.script = e.target.value; save(); });
  $('pane').querySelectorAll('[data-fx]').forEach(inp => inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', () => {
    const F = fieldsFor(seg, inp.dataset.fx); F[inp.dataset.k] = inp.dataset.list ? inp.value.split('\n').map(s => s.trim()).filter(Boolean) : inp.value; save();
  }));
  $('pane').querySelector('[data-next]').onclick = () => { cur.tab = 'shoot'; segView(); };
}

/* 촬영: 카메라 + 프롬프터 + 3·2·1 */
const CAM = { stream: null, rec: null, chunks: [], facing: 'user', scrollT: 0, t0: 0, timer: 0, blob: null };
function stopCam() {
  if (CAM.rec && CAM.rec.state !== 'inactive') { try { CAM.rec.onstop = null; CAM.rec.stop(); } catch (e) {} }
  CAM.rec = null; clearInterval(CAM.timer); cancelAnimationFrame(CAM.scrollT);
  if (CAM.stream) { CAM.stream.getTracks().forEach(t => t.stop()); CAM.stream = null; }
  if (!EX.rec) WAKE.off();
}
function shootPane(seg, T) {
  $('pane').innerHTML = `<div class="ed">
    <div><div class="cam" id="cam"><div class="empty" id="camEmpty">카메라를 켜면 여기에 보여요.<br>대본은 위쪽 프롬프터에 떠요.</div>
      <video id="camV" playsinline muted hidden></video><div class="prompter" id="prompter" hidden><div id="prompterText"></div></div></div>
      <div class="camtools">
        <button class="btn primary" id="camOn">카메라 켜기</button>
        <button class="recbtn" id="rec" aria-label="녹화" hidden><i></i></button>
        <button class="btn" id="flip" hidden>앞·뒤 바꾸기</button>
        <button class="btn" id="pickFile">영상 불러오기</button>
        <span class="sp"></span>
        <label style="display:flex;align-items:center;gap:8px;font-size:14px;color:var(--muted)">프롬프터 속도<input type="range" id="speed" min="10" max="90" value="${seg.speed || 34}"></label>
      </div>
      <p class="say" id="camSay"></p></div>
    <div class="card side"><h3>찍기 전에</h3><div class="checks">
      <label><input type="checkbox"> 화면 가운데에 얼굴이 오게, 밝은 쪽을 바라봐요</label>
      <label><input type="checkbox"> 함께 나오는 친구에게 허락을 받았어요</label>
      <label><input type="checkbox"> 주변이 조용해요 (숨 한 번 쉬고 시작!)</label></div>
      <h3>대본</h3><p class="lead" style="white-space:pre-wrap;font-size:14px">${esc(seg.script || '(대본 없이 찍어도 돼요)')}</p>
      ${seg.clip ? '<p class="say">이미 찍은 영상이 있어요. 다시 찍으면 새 영상으로 바뀌어요.</p>' : ''}</div></div>`;
  const v = $('camV'), say = t => { $('camSay').textContent = t || ''; };
  $('prompterText').textContent = seg.script || '';
  $('speed').addEventListener('input', e => { seg.speed = +e.target.value; save(); });
  $('pickFile').onclick = () => { const p = $('pick'); p.onchange = async () => { const f = p.files && p.files[0]; p.value = ''; if (f) { await useClip(seg, f); } }; p.click(); };
  $('camOn').onclick = async () => {
    say('카메라를 여는 중…');
    try { await startCam(v); } catch (e) { say('카메라를 켜지 못했어요. 주소창 옆에서 카메라·마이크 허용을 눌러 주세요.'); return; }
    $('camEmpty').hidden = true; v.hidden = false; $('prompter').hidden = !seg.script; $('camOn').hidden = true; $('rec').hidden = false; $('flip').hidden = false; say('빨간 단추를 누르면 3초 뒤에 녹화가 시작돼요.');
  };
  $('flip').onclick = async () => { CAM.facing = CAM.facing === 'user' ? 'environment' : 'user'; try { await startCam(v); } catch (e) { say('다른 카메라를 찾지 못했어요.'); } };
  $('rec').onclick = async () => {
    const b = $('rec');
    if (CAM.rec) { CAM.rec.stop(); return; }
    b.disabled = true;
    const cnt = document.createElement('div'); cnt.className = 'count'; $('cam').appendChild(cnt);
    for (const n of [3, 2, 1]) { cnt.textContent = n; await sleep(800); }
    cnt.remove(); b.disabled = false;
    const mime = pickMime();
    try { CAM.rec = new MediaRecorder(CAM.stream, mime ? { mimeType: mime, videoBitsPerSecond: 5e6 } : undefined); } catch (e) { say('이 기기에서는 녹화가 안 돼요. "영상 불러오기"로 카메라 앱에서 찍은 영상을 넣어 주세요.'); return; }
    CAM.chunks = []; CAM.rec.ondataavailable = ev => { if (ev.data && ev.data.size) CAM.chunks.push(ev.data); };
    CAM.rec.onstop = async () => {
      clearInterval(CAM.timer); cancelAnimationFrame(CAM.scrollT); b.classList.remove('on');
      const dot = $('cam').querySelector('.recdot'); if (dot) dot.remove();
      const blob = new Blob(CAM.chunks, { type: CAM.rec.mimeType || mime || 'video/webm' }); CAM.rec = null;
      await useClip(seg, blob);
    };
    CAM.rec.start(500); b.classList.add('on'); CAM.t0 = performance.now();
    const dot = document.createElement('div'); dot.className = 'recdot'; dot.innerHTML = '<i></i><span>0:00</span>'; $('cam').appendChild(dot);
    CAM.timer = setInterval(() => { dot.querySelector('span').textContent = fmt((performance.now() - CAM.t0) / 1000); }, 250);
    // 프롬프터가 천천히 올라감
    const pt = $('prompterText'); let y = 0, last = performance.now();
    const step = now => { const dt = (now - last) / 1000; last = now; y += dt * (seg.speed || 34); const max = Math.max(0, pt.scrollHeight - pt.parentElement.clientHeight + 20); pt.style.transform = `translateY(${-Math.min(y, max)}px)`; CAM.scrollT = requestAnimationFrame(step); };
    CAM.scrollT = requestAnimationFrame(step);
    say('녹화 중이에요. 다 말했으면 가운데 단추를 눌러요.');
  };
}
async function startCam(v) {
  WAKE.on();
  if (CAM.stream) CAM.stream.getTracks().forEach(t => t.stop());
  CAM.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: CAM.facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: { echoCancellation: true, noiseSuppression: true } });
  v.srcObject = CAM.stream; v.style.transform = CAM.facing === 'user' ? 'scaleX(-1)' : ''; await v.play().catch(() => {});
}
async function useClip(seg, blob) {
  stopCam();
  if (seg.clip) DB.del('clips', seg.clip).catch(() => {});
  askPersist();
  const key = `${PJ.id}/${seg.id}-${Date.now()}`;
  try { await DB.put('clips', key, blob); } catch (e) { toast('기기 저장 공간이 부족해서 영상을 저장하지 못했어요. 지금 열어 둔 동안은 쓸 수 있어요.'); }
  const c = { blob, url: URL.createObjectURL(blob), info: null, thumbs: null }; clipCache.set(key, c);
  seg.clip = key;
  const v = document.createElement('video'); v.src = c.url; v.muted = true; v.playsInline = true;
  seg.dur = await readyVideo(v);
  try { v.currentTime = Math.min(seg.dur * 0.3, 2); await Promise.race([once(v, 'seeked'), sleep(1500)]); const cv = document.createElement('canvas'); cv.width = 192; cv.height = Math.round(192 * v.videoHeight / v.videoWidth) || 108; cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height); seg.thumb = cv.toDataURL('image/jpeg', 0.7); seg.ratio = v.videoWidth / v.videoHeight; } catch (e) {}
  save(); toast('영상을 담았어요. 이제 효과를 얹어 봐요!');
  cur.tab = 'deco'; segView();
}

/* 꾸미기: 바탕 효과 + 겹치는 효과 + 글자 */
const ED = { v: null, st: null, seg: null, c: null, src: null, cv: null, alive: false };
function stopEd() { ED.alive = false; if (ED.v) { try { ED.v.pause(); } catch (e) {} ED.v.removeAttribute('src'); ED.v.load(); } ED.v = null; }
function stopAll() { stopCam(); stopEd(); }
async function decoPane(seg, T) {
  const c = await clipOf(seg.clip);
  if (!c) { $('pane').innerHTML = `<div class="card" style="margin-top:16px"><p class="lead">아직 찍은 영상이 없어요.</p><button class="btn primary" id="toShoot">촬영하러 가기</button></div>`; $('toShoot').onclick = () => { cur.tab = 'shoot'; segView(); }; return; }
  const layerFx = E.FX.filter(e => e.layer), groups = E.CATS.map(([k, ko]) => [ko, E.FX.filter(e => e.cat === k)]).filter(g => g[1].length);
  $('pane').innerHTML = `<div class="ed">
    <div><div class="stage" id="stage"><canvas id="edCv"></canvas></div>
      <div class="bar"><button class="btn primary small" id="play">▶ 재생</button><input type="range" id="seek" min="0" max="${seg.dur || 1}" step="0.01" value="0" aria-label="재생 위치"><span id="time">0:00 / ${fmt(seg.dur)}</span></div>
      <p class="say" id="edSay">사람을 찾는 도구를 불러오는 중이에요… (처음 한 번 10초쯤)</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px"><button class="btn" id="saveOne">이 꼭지만 영상으로 저장</button><button class="btn primary" id="backList">꼭지 목록으로 →</button></div></div>
    <div class="card side">
      <h3>바탕 효과</h3>
      <div class="field"><select id="base"><option value="">없음 (찍은 화면 그대로)</option>${groups.map(([ko, list]) => `<optgroup label="${esc(ko)}">${list.map(e => `<option value="${e.id}" ${seg.base === e.id ? 'selected' : ''}>${esc(e.ko)}</option>`).join('')}</optgroup>`).join('')}</select></div>
      <h3>겹쳐 얹기</h3><div class="fxpick">${layerFx.map(e => `<button class="chip" data-layer="${e.id}" aria-pressed="${(seg.layers || []).includes(e.id)}">${esc(e.ko)}</button>`).join('')}</div>
      <h3>색</h3><div class="sw">${COLORS.map(x => `<button data-col="${x}" style="background:${x}" aria-label="${x}" aria-pressed="${PJ.P === x}"></button>`).join('')}</div>
      <h3>글자 고치기</h3><div id="fxFields"></div>
      <h3>나오는 때</h3><div class="field"><input type="text" id="startAt" value="${seg.start || 0.4}" inputmode="decimal" aria-label="효과가 나오는 초"></div>
    </div></div>`;
  const cv = $('edCv'), dctx = cv.getContext('2d');
  stopEd(); ED.alive = true; ED.seg = seg; ED.c = c;
  const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.src = c.url; ED.v = v;
  const dur = await readyVideo(v); if (!ED.alive || ED.v !== v) return;
  if (dur && Math.abs(dur - (seg.dur || 0)) > 0.2) { seg.dur = dur; save(); }
  const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
  const st = new E.Stage(v.videoWidth * k, v.videoHeight * k); ED.st = st; cv.width = st.W; cv.height = st.H;
  const say = t => { const el = $('edSay'); if (el) el.textContent = t || ''; };
  const draw = fresh => {
    if (!ED.alive || ED.v !== v) return;
    const t = v.currentTime;
    if (fresh) E.processVideo(st, v, t, { vision, hist: needsHist(seg) });
    paint(st, seg, t, srcFor(seg, c, seg.dur));
    dctx.drawImage(st.out, 0, 0);
    const sk = $('seek'); if (sk && document.activeElement !== sk) sk.value = t;
    const tm = $('time'); if (tm) tm.textContent = `${fmt(t)} / ${fmt(seg.dur)}`;
    const pb = $('play'); if (pb) pb.textContent = v.paused || v.ended ? '▶ 재생' : '❚❚ 멈춤';
  };
  ED.draw = draw;
  const loop = () => { if (!ED.alive || ED.v !== v) return; draw(true); if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(loop); else requestAnimationFrame(loop); };
  v.addEventListener('seeked', () => draw(true));
  v.addEventListener('pause', () => draw(false));
  loop(); draw(true);
  clipInfo(c).then(() => draw(false));
  E.preloadFonts && E.preloadFonts();
  visionReady().then(vis => { if (!ED.alive) return; say(vis ? '' : '사람 분리 도구를 못 불러왔어요. 인터넷을 확인해 주세요. 효과는 그대로 얹을 수 있어요.'); draw(true); });
  const fields = () => {
    const ids = [seg.base].concat(seg.layers || []).filter(Boolean);
    $('fxFields').innerHTML = ids.length ? ids.map(id => { const e = fxOf(id); if (!e) return ''; const F = fieldsFor(seg, id);
      return `<details class="fx" ${ids.length < 3 ? 'open' : ''}><summary>${esc(e.ko)}</summary>${e.fields.map(d => {
        const val = F[d.k];
        if (d.list) return `<div class="field"><label>${esc(d.ko)} (줄마다)</label><textarea data-fx="${id}" data-k="${d.k}" data-list="1" style="min-height:96px;background:var(--surface)">${esc((val || []).join('\n'))}</textarea></div>`;
        if (d.opts) return `<div class="field"><label>${esc(d.ko)}</label><select data-fx="${id}" data-k="${d.k}" style="background:var(--surface)">${d.opts.map(o => `<option value="${esc(o[0])}" ${String(o[0]) === String(val) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></div>`;
        if (d.num) return `<div class="field"><label>${esc(d.ko)}</label><input type="text" inputmode="decimal" data-fx="${id}" data-k="${d.k}" data-num="1" value="${esc(val)}"></div>`;
        return `<div class="field"><label>${esc(d.ko)}</label><input type="text" data-fx="${id}" data-k="${d.k}" value="${esc(val)}"></div>`; }).join('')}</details>`; }).join('') : '<p class="lead">효과를 고르면 여기서 글자를 고쳐요.</p>';
    $('fxFields').querySelectorAll('[data-fx]').forEach(inp => inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', () => {
      const F = fieldsFor(seg, inp.dataset.fx);
      F[inp.dataset.k] = inp.dataset.list ? inp.value.split('\n').map(s => s.trim()).filter(Boolean) : inp.dataset.num ? (+inp.value || 0) : inp.value;
      save(); draw(false);
    }));
  };
  fields();
  $('base').onchange = e => { seg.base = e.target.value || null; save(); fields(); draw(true); };
  $('startAt').onchange = e => { seg.start = Math.max(0, +e.target.value || 0); save(); draw(false); };
  $('seek').oninput = e => { v.currentTime = +e.target.value; };
  $('pane').onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.layer) { const id = b.dataset.layer, L = seg.layers || (seg.layers = []); const i = L.indexOf(id); if (i >= 0) L.splice(i, 1); else L.push(id); b.setAttribute('aria-pressed', String(i < 0)); save(); fields(); draw(false); }
    else if (b.dataset.col) { PJ.P = b.dataset.col; $('pane').querySelectorAll('[data-col]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); save(); draw(false); }
    else if (b.id === 'play') { if (v.paused || v.ended) { if (v.ended) v.currentTime = 0; v.play().catch(() => {}); } else v.pause(); draw(false); }
    else if (b.id === 'saveOne') { EX.only = seg.id; go('export'); }
    else if (b.id === 'backList') go('home');
  };
}

/* ---------- 화면: 완성 (이어 붙여 녹화) ---------- */
const EX = { rec: null, only: null, url: '', blob: null };
function exportView() {
  const segs = PJ.segs.filter(s => s.clip && (!EX.only || s.id === EX.only));
  const done = CHECKS.filter(([k]) => PJ.checks[k]).length;
  view.innerHTML = `<div class="wrap wide">
    <h1>${EX.only ? '꼭지 하나 저장하기' : '뉴스 완성하기'}</h1>
    <p class="lead">${EX.only ? '이 꼭지만 효과를 얹어 영상으로 저장해요.' : `찍은 꼭지 ${segs.length}개를 차례로 이어 한 편으로 만들어요.`} 영상 길이만큼 재생하며 녹화하니, 끝날 때까지 이 화면을 켜 두세요.</p>
    <div class="ed">
      <div><div class="out" id="out"><canvas id="exCv"></canvas></div><div class="prog"><i id="exBar"></i></div><p class="say" id="exSay">${segs.length ? '' : '찍은 꼭지가 없어요. 꼭지 목록에서 먼저 촬영해 주세요.'}</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px"><button class="btn primary" id="exGo" ${segs.length ? '' : 'disabled'}>영상 만들기 시작</button><a class="btn" id="exDl" hidden>내려받기</a><button class="btn cobalt" id="exShare" hidden>공유하기</button><button class="btn primary" id="exUp" hidden>우리 반 갤러리에 올리기</button></div></div>
      <div class="card side">
        <h3>화면 방향</h3><div class="field"><select id="exOri"><option value="auto">찍은 영상에 맞추기</option><option value="land" ${PJ.ori === 'land' ? 'selected' : ''}>가로 (TV·누리집)</option><option value="port" ${PJ.ori === 'port' ? 'selected' : ''}>세로 (휴대폰·쇼츠)</option></select></div>
        ${EX.only ? '' : `<h3>넣을 화면</h3><div class="checks">
          <label><input type="checkbox" data-opt="titleCard" ${PJ.titleCard ? 'checked' : ''}> 첫 화면 (뉴스 이름·날짜)</label>
          <label><input type="checkbox" data-opt="gapCard" ${PJ.gapCard ? 'checked' : ''}> 꼭지 사이 "다음 소식"</label>
          <label><input type="checkbox" data-opt="endCard" ${PJ.endCard ? 'checked' : ''}> 끝 화면 (만든 사람들)</label></div>`}
        <h3>뉴스 점검표 <span class="tag ${done === CHECKS.length ? 'ok' : ''}">${done} / ${CHECKS.length}</span></h3>
        <div class="checks">${CHECKS.map(([k, t]) => `<label><input type="checkbox" data-chk="${k}" ${PJ.checks[k] ? 'checked' : ''}> ${t}</label>`).join('')}</div>
        <p class="say">점검표는 뉴스를 믿을 수 있게 만드는 약속이에요. 모두 확인하고 공유해요.</p>
      </div></div></div>`;
  view.onchange = e => { const t = e.target; if (t.dataset.opt) { PJ[t.dataset.opt] = t.checked; save(); } if (t.dataset.chk) { PJ.checks[t.dataset.chk] = t.checked; save(); const n = CHECKS.filter(([k]) => PJ.checks[k]).length; const tag = view.querySelector('h3 .tag'); if (tag) { tag.textContent = `${n} / ${CHECKS.length}`; tag.classList.toggle('ok', n === CHECKS.length); } } };
  const cv = $('exCv');
  const size = () => { const o = PJ.ori || 'auto', portrait = o === 'port' || (o === 'auto' && segs.filter(s => (s.ratio || 1.7) < 1).length > segs.length / 2);
    cv.width = portrait ? 720 : 1280; cv.height = portrait ? 1280 : 720; drawCard(cv.getContext('2d'), cv.width, cv.height, 'title', 1.6); };
  size();
  $('exOri').onchange = e => { PJ.ori = e.target.value === 'auto' ? '' : e.target.value; save(); if (!EX.rec) size(); };
  $('exGo').onclick = () => runExport(segs, cv);
}
function drawCard(c, W, H, kind, t, seg) {
  const u = Math.min(W, H), k = clamp(t / 0.6), e = 1 - Math.pow(1 - k, 3);
  const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#16264a'); g.addColorStop(1, '#0d162d'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,255,255,.04)'; for (let i = 0; i < 14; i++) c.fillRect(0, (i + 0.5) * H / 14, W, 1);
  c.fillStyle = PJ.P || '#1d48c8'; c.fillRect(W * 0.08, H * 0.5 + u * 0.12, W * 0.84 * e, Math.max(3, u * 0.006));
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  const T = (s, size, w, col, y) => { c.font = `${w} ${size}px "Pretendard Variable", Pretendard, sans-serif`; let sz = size; while (c.measureText(s).width > W * 0.84 && sz > 10) { sz -= 2; c.font = `${w} ${sz}px "Pretendard Variable", Pretendard, sans-serif`; } c.fillStyle = col; c.globalAlpha = e; c.fillText(s, W * 0.08, y); c.globalAlpha = 1; };
  if (kind === 'title') {
    c.fillStyle = '#ee3b3b'; c.globalAlpha = e; c.beginPath(); c.arc(W * 0.08 + u * 0.011, H * 0.5 - u * 0.2, u * 0.011, 0, 7); c.fill(); c.globalAlpha = 1;
    c.save(); c.translate(u * 0.034, 0); T('우리 반 뉴스룸', u * 0.03, 700, 'rgba(255,255,255,.7)', H * 0.5 - u * 0.19); c.restore();
    T(PJ.title || '우리 반 뉴스', u * 0.1, 900, '#ffffff', H * 0.5 + u * 0.06);
    T(today(), u * 0.034, 600, 'rgba(255,255,255,.7)', H * 0.5 + u * 0.2);
  } else if (kind === 'gap') {
    T('다음 소식', u * 0.034, 700, 'rgba(255,255,255,.7)', H * 0.5 - u * 0.09);
    T(seg ? seg.title : '', u * 0.085, 900, '#ffffff', H * 0.5 + u * 0.06);
  } else {
    T('만든 사람들', u * 0.034, 700, 'rgba(255,255,255,.7)', H * 0.5 - u * 0.16);
    const crew = String(PJ.crew || '우리 반 친구들').split(/[,，·]/).map(s => s.trim()).filter(Boolean);
    c.font = `800 ${u * 0.05}px "Pretendard Variable", Pretendard, sans-serif`;
    crew.slice(0, 8).forEach((s, i) => { c.globalAlpha = clamp((t - 0.2 - i * 0.12) / 0.4); c.fillStyle = '#fff'; c.fillText(s, W * 0.08 + (i % 2) * W * 0.42, H * 0.5 - u * 0.04 + Math.floor(i / 2) * u * 0.075); });
    c.globalAlpha = 1;
    T('이 뉴스는 우리 반 학생들이 직접 만들었어요', u * 0.03, 600, 'rgba(255,255,255,.7)', H * 0.5 + u * 0.27);
  }
}
async function runExport(segs, cv) {
  if (EX.rec) return;
  if (!window.MediaRecorder || !cv.captureStream) { toast('이 브라우저에서는 영상 저장이 안 돼요. 크롬·사파리 최신 판으로 열어 주세요.'); return; }
  const btn = $('exGo'), bar = $('exBar'), say = t => { const el = $('exSay'); if (el) el.textContent = t || ''; };
  btn.disabled = true; $('exDl').hidden = true; $('exShare').hidden = true; $('goHome').disabled = true;
  const AC = window.AudioContext || window.webkitAudioContext, ac = new AC(); await ac.resume().catch(() => {});
  const dest = ac.createMediaStreamDestination(), c = cv.getContext('2d'), W = cv.width, H = cv.height;
  const mime = pickMime();
  const stream = new MediaStream([...cv.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  let rec; try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 3.2e6 } : undefined); } catch (e) { say('녹화를 시작하지 못했어요: ' + e.message); btn.disabled = false; return; }
  const chunks = []; rec.ondataavailable = ev => { if (ev.data && ev.data.size) chunks.push(ev.data); };
  EX.rec = rec; rec.start(500); WAKE.on();
  await visionReady();
  const total = segs.reduce((a, s) => a + (s.dur || 0), 0) + (EX.only ? 0 : (PJ.titleCard ? 2.4 : 0) + (PJ.gapCard ? 1.3 * Math.max(0, segs.length - 1) : 0) + (PJ.endCard ? 3 : 0));
  let doneT = 0;
  const prog = extra => { bar.style.width = (clamp((doneT + extra) / Math.max(1, total)) * 100).toFixed(1) + '%'; };
  const card = (sec, kind, seg) => new Promise(res => { const t0 = performance.now(); const step = now => { const t = (now - t0) / 1000; drawCard(c, W, H, kind, t, seg); prog(t); if (t >= sec) { doneT += sec; res(); } else requestAnimationFrame(step); }; requestAnimationFrame(step); });
  try {
    if (!EX.only && PJ.titleCard) { say('첫 화면…'); await card(2.4, 'title'); }
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (!EX.only && PJ.gapCard && i > 0) await card(1.3, 'gap', seg);
      say(`${i + 1} / ${segs.length} 꼭지 '${seg.title}' 녹화 중… 화면을 켜 두세요.`);
      await playSeg(seg, c, W, H, ac, dest, prog);
      doneT += seg.dur || 0;
    }
    if (!EX.only && PJ.endCard) { say('끝 화면…'); await card(3, 'end'); }
  } catch (e) { console.warn(e); say('중간에 멈췄어요: ' + (e.message || e)); }
  await new Promise(res => { rec.onstop = res; rec.stop(); });
  EX.rec = null; ac.close().catch(() => {}); $('goHome').disabled = false; WAKE.off();
  const type = rec.mimeType || mime || 'video/webm', ext = /mp4/.test(type) ? 'mp4' : 'webm';
  const blob = new Blob(chunks, { type }), name = `${(PJ.title || '우리반뉴스').replace(/[\\/:*?"<>|\s]+/g, '_')}${EX.only ? '_' + (segs[0] ? segs[0].title : '') : ''}.${ext}`;
  if (EX.url) URL.revokeObjectURL(EX.url);
  EX.url = URL.createObjectURL(blob); EX.blob = blob;
  const dl = $('exDl'); if (dl) { dl.href = EX.url; dl.download = name; dl.hidden = false; }
  const file = new File([blob], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { const sh = $('exShare'); sh.hidden = false; sh.onclick = () => navigator.share({ files: [file], title: PJ.title }).catch(() => {}); }
  bar.style.width = '100%'; btn.disabled = false; btn.textContent = '다시 만들기';
  const left = CHECKS.length - CHECKS.filter(([k]) => PJ.checks[k]).length;
  say(`다 만들었어요! (${ext.toUpperCase()}, ${(blob.size / 1048576).toFixed(1)}MB) ` + (left ? `공유하기 전에 점검표 ${left}개를 확인해 주세요.` : '내려받거나 우리 반 갤러리에 올려 보세요.'));
  EX.dur = segs.reduce((a, s) => a + (s.dur || 0), 0); EX.thumb = (segs.find(s => s.thumb) || {}).thumb || '';
  const up = $('exUp'); if (up) { up.hidden = false; up.onclick = () => uploadSheet(); }
  const out = $('out'); if (out) { const pv = document.createElement('video'); pv.src = EX.url; pv.controls = true; pv.playsInline = true; pv.preload = 'metadata'; pv.addEventListener('loadedmetadata', () => { try { pv.currentTime = Math.min(1.5, (pv.duration || 3) / 2); } catch (e) {} }, { once: true }); out.innerHTML = ''; out.appendChild(pv); }
}
async function playSeg(seg, c, W, H, ac, dest, prog) {
  const clip = await clipOf(seg.clip); if (!clip) return;
  await clipInfo(clip);
  const v = document.createElement('video'); v.playsInline = true; v.muted = true; v.preload = 'auto'; v.src = clip.url;
  const dur = await readyVideo(v);
  const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)), st = new E.Stage(v.videoWidth * k, v.videoHeight * k);
  // 소리는 영상과 따로 풀어서 같은 때에 틀기 (태블릿 자동 재생 막힘을 피함)
  let buf = null; try { buf = await ac.decodeAudioData(await clip.blob.arrayBuffer()); } catch (e) {}
  v.currentTime = 0; await Promise.race([once(v, 'seeked'), sleep(800)]);
  const src = srcFor(seg, clip, dur);
  const s = Math.min(W / st.W, H / st.H), dw = st.W * s, dh = st.H * s, dx = (W - dw) / 2, dy = (H - dh) / 2;
  const fillIn = Math.abs(dw - W) > 2 || Math.abs(dh - H) > 2;
  const tiny = document.createElement('canvas'), tc = tiny.getContext('2d'); tiny.width = 48; tiny.height = Math.max(1, Math.round(48 * H / W));
  const frame = () => {
    const t = v.currentTime;
    E.processVideo(st, v, t, { vision, hist: needsHist(seg) });
    paint(st, seg, t, src);
    if (fillIn) {
      // 남는 자리: 같은 화면을 아주 작게 줄였다 키워 흐리게 깔고 살짝 어둡게
      const cs = Math.max(tiny.width / st.W, tiny.height / st.H);
      tc.drawImage(st.frame, (tiny.width - st.W * cs) / 2, (tiny.height - st.H * cs) / 2, st.W * cs, st.H * cs);
      c.imageSmoothingQuality = 'high'; c.drawImage(tiny, 0, 0, W, H);
      c.fillStyle = 'rgba(9,14,30,.55)'; c.fillRect(0, 0, W, H);
      c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(dx - 2, dy - 2, dw + 4, dh + 4);
    } else { c.fillStyle = '#0d162d'; c.fillRect(0, 0, W, H); }
    c.drawImage(st.out, dx, dy, dw, dh);
    prog(t);
  };
  await new Promise(res => {
    let ended = false, node = null;
    const fin = () => { if (ended) return; ended = true; try { node && node.stop(); } catch (e) {} res(); };
    v.addEventListener('ended', fin, { once: true });
    const loop = () => { if (ended) return; frame(); if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(loop); else requestAnimationFrame(loop); };
    v.play().then(() => {
      if (buf) { node = ac.createBufferSource(); node.buffer = buf; node.connect(dest); node.start(ac.currentTime, Math.max(0, v.currentTime)); }
      loop();
    }).catch(fin);
    setTimeout(fin, (dur + 3) * 1000);
  });
  frame();
}

/* ---------- 선생님께 ---------- */
$('sheet').addEventListener('click', e => { if (e.target === $('sheet')) closeSheet(); });
document.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => { if (!EX.rec) go(b.dataset.nav); }));
$('goHome').onclick = () => { const v = cur.view; EX.only = null; go(v === 'home' ? 'lib' : 'home'); };
$('brand').onclick = () => { if (!EX.rec) go('lib'); };

/* ---------- 우리 반 갤러리 (학생) · 올리기 ---------- */
// 서버: functions/api. 학급 코드는 선생님 페이지에서 만들고 학생에게 알려 줌
const API = 'api/';
const lsGet = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
async function api(path, opt = {}) {
  const r = await fetch(API + path, Object.assign({ cache: 'no-store' }, opt));
  let j = null; try { j = await r.json(); } catch (e) {}
  if (!r.ok || !j || j.ok === false) throw new Error((j && j.error) || (navigator.onLine ? `서버에 닿지 못했어요 (${r.status})` : '인터넷에 연결되어 있지 않아요'));
  return j;
}
const ROLE_WORDS = Object.keys((window.NR_CURRICULUM || {}).roles || {});
// "앵커 쿼카, 기자 다람이" → [{role:'앵커', name:'쿼카'}, …]
function parseCrew(s) {
  return String(s || '').split(/[,，·\n]/).map(x => x.trim()).filter(Boolean).slice(0, 12).map(x => {
    const w = x.split(/\s+/); const r = ROLE_WORDS.find(k => w[0] === k || w[0].startsWith(k));
    return r && w.length > 1 ? { role: r, name: w.slice(1).join(' ') } : { role: '', name: x };
  });
}
function openSheet(html, wide) { const sh = $('sheet'); sh.classList.toggle('wide', !!wide); $('sheetBody').innerHTML = html; sh.hidden = false; return $('sheetBody'); }
function closeSheet() { const sh = $('sheet'); const v = sh.querySelector('video'); if (v) { try { v.pause(); } catch (e) {} v.removeAttribute('src'); v.load(); } sh.hidden = true; $('sheetBody').innerHTML = ''; }
async function galleryView() {
  const code = lsGet('nr-class');
  view.onclick = null;
  view.innerHTML = `<div class="wrap">
    <div class="tp-head"><div><span class="eyebrow">우리 반 갤러리</span><h1 style="margin-bottom:4px">${code ? '함께 보는 우리 반 뉴스' : '학급 코드를 넣어 주세요'}</h1>
      <p class="lead" style="margin:0">선생님이 알려 준 학급 코드로 반 친구들이 올린 뉴스를 함께 봐요.</p></div>
      <form class="row" id="codeForm"><div class="field" style="margin:0"><label for="clsCode">학급 코드</label><input type="text" id="clsCode" value="${esc(code)}" maxlength="8" autocapitalize="characters" autocomplete="off" style="width:180px;font:700 20px 'JetBrains Mono',monospace;letter-spacing:.1em;text-transform:uppercase"></div><button class="btn primary" type="submit">보기</button></form></div>
    <div id="gal"><p class="lead">${code ? '불러오는 중…' : ''}</p></div></div>`;
  $('codeForm').onsubmit = e => { e.preventDefault(); const c = $('clsCode').value.trim().toUpperCase(); if (c) { lsSet('nr-class', c); galleryView(); } };
  if (!code) { $('gal').innerHTML = '<div class="empty-note"><b>학급 코드가 필요해요</b>선생님 페이지에서 만든 여섯 글자 코드를 넣으면 우리 반 뉴스가 여기에 모여요.</div>'; return; }
  try {
    const j = await api('gallery/' + encodeURIComponent(code)); if (cur.view !== 'gallery') return;
    const vids = j.videos || [];
    $('gal').innerHTML = `<div class="lib-head" style="margin-top:8px"><h2 class="h-sec">${esc(j.class.name)}</h2><span class="muted small">${vids.length}편</span></div>
      <div class="tiles three">${vids.length ? vids.map(v => `<button class="tile" data-play="${v.id}"><span class="img" style="${v.thumb ? `background-image:url(${v.thumb})` : ''}">${v.thumb ? '' : '<span class="empty-img"><i></i></span>'}${v.dur ? `<span class="dur">${fmt(v.dur)}</span>` : ''}</span>
        <span class="tx"><span class="eyebrow">${esc(v.team || '우리 반')}</span><span class="headline">${esc(v.title)}</span><span class="meta">${dstr(v.created)}</span></span></button>`).join('')
        : '<div class="empty-note"><b>아직 올라온 뉴스가 없어요</b>뉴스를 완성한 뒤 ‘우리 반 갤러리에 올리기’를 누르면 여기에 모여요.</div>'}</div>`;
    view.onclick = e => { const b = e.target.closest('[data-play]'); if (!b) return; const v = vids.find(x => x.id === b.dataset.play); if (v) playSheet(v, code); };
  } catch (e) { $('gal').innerHTML = `<div class="empty-note"><b>불러오지 못했어요</b>${esc(e.message)}</div>`; }
}
function playSheet(v, code) {
  const b = openSheet(`<div class="row" style="justify-content:space-between;margin-bottom:12px"><div><span class="eyebrow">${esc(v.team || '우리 반')}</span><h2 style="margin:2px 0 0">${esc(v.title)}</h2></div><button class="btn small" id="sheetX">닫기</button></div>
    <video controls playsinline preload="metadata" src="${API}v/${encodeURIComponent(v.id)}?c=${encodeURIComponent(code)}"></video>`, true);
  b.querySelector('#sheetX').onclick = closeSheet;
}
function uploadSheet() {
  if (!EX.blob) return;
  const code = lsGet('nr-class'), mb = (EX.blob.size / 1048576).toFixed(1);
  const b = openSheet(`<span class="eyebrow">우리 반 갤러리에 올리기</span><h2 style="margin:4px 0 14px">${esc(PJ.title)}</h2>
    <div class="field"><label for="upCode">학급 코드 (선생님께 받은 여섯 글자)</label><input type="text" id="upCode" value="${esc(code)}" maxlength="8" autocapitalize="characters" autocomplete="off" style="font:700 20px 'JetBrains Mono',monospace;letter-spacing:.1em;text-transform:uppercase"></div>
    <div class="field"><label for="upTeam">모둠 이름</label><input type="text" id="upTeam" value="${esc(PJ.team || '')}" maxlength="30" placeholder="예: 3모둠, 다람쥐 모둠"></div>
    <div class="field"><label for="upCrew">만든 사람 (역할 이름, 쉼표로)</label><input type="text" id="upCrew" value="${esc(PJ.crew || '')}" maxlength="160" placeholder="예: 앵커 쿼카, 기자 다람이, 촬영 너구리"></div>
    <div class="checks" style="margin-bottom:12px"><label><input type="checkbox" id="upOk"> 뉴스 점검표를 확인했고, 화면에 나온 친구들에게 허락을 받았어요.</label></div>
    <div class="prog"><i id="upBar"></i></div><p class="say" id="upSay">영상 ${mb}MB · 올린 영상은 우리 반과 선생님만 볼 수 있어요.</p>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="sheetX">닫기</button><button class="btn primary" id="upGo">올리기</button></div>`);
  b.querySelector('#sheetX').onclick = closeSheet;
  b.querySelector('#upGo').onclick = async () => {
    const say = t => { const el = $('upSay'); if (el) el.textContent = t; }, gb = $('upGo');
    const c = $('upCode').value.trim().toUpperCase(); if (!c) return say('학급 코드를 넣어 주세요.');
    if (!$('upOk').checked) return say('점검표와 허락을 확인했다면 네모 칸을 눌러 주세요.');
    PJ.team = $('upTeam').value.trim(); PJ.crew = $('upCrew').value.trim(); save(); lsSet('nr-class', c);
    gb.disabled = true; WAKE.on();
    try {
      say('학급을 확인하는 중…'); await api('class/' + encodeURIComponent(c));
      const blob = EX.blob, st = await api('up/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: c, title: PJ.title, team: PJ.team, members: parseCrew(PJ.crew), dur: EX.dur || 0, size: blob.size, mime: blob.type || 'video/mp4', thumb: EX.thumb || '' }) });
      for (let n = 0; n < st.chunks; n++) {
        const part = blob.slice(n * st.chunk, Math.min(blob.size, (n + 1) * st.chunk));
        let ok = false, err = null;
        for (let k = 0; k < 3 && !ok; k++) { try { await api(`up/${st.id}/${n}`, { method: 'PUT', body: part }); ok = true; } catch (e) { err = e; await sleep(1200 * (k + 1)); } }
        if (!ok) throw err;
        $('upBar').style.width = ((n + 1) / st.chunks * 100).toFixed(1) + '%'; say(`올리는 중… ${n + 1} / ${st.chunks}`);
      }
      await api(`up/${st.id}/done`, { method: 'POST' });
      say('올렸어요! 우리 반 갤러리에서 볼 수 있어요.'); toast('우리 반 갤러리에 올렸어요.');
      gb.textContent = '갤러리 보기'; gb.disabled = false; gb.onclick = () => { closeSheet(); go('gallery'); };
    } catch (e) { say('올리지 못했어요: ' + (e.message || e)); gb.disabled = false; }
    WAKE.off();
  };
}

/* ---------- 작업 파일 (.qnews): 뉴스 한 편 + 찍은 영상을 한 파일로 ---------- */
// [QNEWS1\n][머리 길이 4바이트][머리 JSON][영상1][영상2]…
const MAGIC = 'QNEWS1\n';
const safeName = t => String(t || '우리반뉴스').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
async function exportProjectFile(pj, btn) {
  if (btn) { btn.disabled = true; btn.textContent = '묶는 중…'; }
  try {
    const clips = [], blobs = [];
    for (const sg of pj.segs || []) if (sg.clip) { let b = null; try { b = await DB.get('clips', sg.clip); } catch (e) {} if (b) { clips.push({ key: sg.clip, type: b.type || 'video/webm', size: b.size }); blobs.push(b); } }
    const head = new TextEncoder().encode(JSON.stringify({ app: 'quoka-newsroom', v: 1, saved: Date.now(), project: pj, clips }));
    const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, head.length);
    const file = new File([MAGIC, len, head, ...blobs], `${safeName(pj.title)}.qnews`, { type: 'application/octet-stream' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPad|iPhone|Android/i.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: pj.title }).catch(() => {});
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    }
    toast(`작업 파일을 만들었어요 (${(file.size / 1048576).toFixed(1)}MB). 다른 기기에서 '작업 파일 불러오기'로 열어요.`, 3600);
  } catch (e) { toast('작업 파일을 만들지 못했어요: ' + (e.message || e)); }
  if (btn) { btn.disabled = false; btn.textContent = '파일로 내보내기'; }
}
function pickProject() {
  const p = $('pickProj'); p.value = '';
  p.onchange = async () => { const f = p.files && p.files[0]; p.value = ''; if (f) await importProjectFile(f); };
  p.click();
}
async function importProjectFile(f) {
  try {
    const buf = await f.arrayBuffer(), u8 = new Uint8Array(buf), mg = new TextEncoder().encode(MAGIC);
    if (u8.length < mg.length + 4 || mg.some((c, i) => u8[i] !== c)) throw new Error('우리 반 뉴스룸 작업 파일(.qnews)이 아니에요');
    const hl = new DataView(buf, mg.length, 4).getUint32(0), h0 = mg.length + 4;
    const head = JSON.parse(new TextDecoder().decode(u8.subarray(h0, h0 + hl)));
    const pj = head.project; if (!pj || !Array.isArray(pj.segs)) throw new Error('파일 안의 뉴스가 비어 있어요');
    // 같은 뉴스를 여러 번 불러와도 겹치지 않게 새 번호를 줌
    const nid = uid() + uid(), map = new Map(); let off = h0 + hl;
    for (const c of head.clips || []) {
      const blob = new Blob([u8.subarray(off, off + c.size)], { type: c.type }); off += c.size;
      const key = `${nid}/${String(c.key).split('/').pop()}`; map.set(c.key, key);
      await DB.put('clips', key, blob);
    }
    pj.id = nid; pj.updated = Date.now();
    if (LIST.some(p => p.title === pj.title)) pj.title = pj.title + ' (불러옴)';
    pj.segs.forEach(sg => { sg.clip = sg.clip && map.has(sg.clip) ? map.get(sg.clip) : null; if (!sg.clip) sg.dur = 0; });
    await DB.put('projects', pj.id, pj); askPersist();
    toast(`'${pj.title}' 뉴스를 불러왔어요.`); PJ = pj; go('home');
  } catch (e) { toast('불러오지 못했어요: ' + (e.message || e), 3600); }
}

/* ---------- 앱으로 설치 ---------- */
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; installUI(); });
window.addEventListener('appinstalled', () => { installEvt = null; installUI(); toast('앱으로 설치했어요. 홈 화면에서 열 수 있어요.'); });
const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
function installUI() {
  const b = $('install'), h = $('installHint'); if (!b) return;
  b.hidden = !installEvt || standalone();
  const ios = /iPad|iPhone/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (h) h.textContent = standalone() ? '' : ios ? '아이패드: 사파리 공유 단추 → ‘홈 화면에 추가’를 누르면 앱처럼 열려요.' : '';
}
async function doInstall() { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) {} installEvt = null; installUI(); }

go(({ '#teacher': 'teacher', '#gallery': 'gallery' })[location.hash] || 'lib'); E.preloadFonts && E.preloadFonts();
window.QuokaNewsroom = { get project() { return PJ; }, get list() { return LIST; }, TPL, CHECKS, newSeg, useClip, go, exportProjectFile, importProjectFile, api, openSheet, closeSheet, parseCrew, toast, esc, fmt, dstr, tplImg, fxOf, fieldsFor, paint, srcFor, setProject: p => { PJ = p; } };
})();
