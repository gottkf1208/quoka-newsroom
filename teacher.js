/* 우리 반 뉴스룸 · 선생님 페이지
   ① 단원 매칭표(1~6학년 매체 성취기준 ↔ 교과서 단원 ↔ 시기 ↔ 뉴스룸 활용)
   ② 수업 계획(단원-차시 직접 넣기)  ③ 학급·갤러리  ④ 평가·평어(루브릭 → 성취수준 → 교과평어, CSV)
   ⑤ 수업 안내
   선생님 코드는 이 기기 세션에만 기억. 평가·평어는 서버의 선생님 경로(/api/t/*)로만 오가고 학생 화면에는 나오지 않음. */
(() => {
'use strict';
const NR = window.QuokaNewsroom, C = window.NR_CURRICULUM;
if (!NR || !C) return;
const { api, openSheet, closeSheet, toast, esc, fmt, dstr } = NR;
const $ = id => document.getElementById(id);
const T_HASH = '26600f260a76e38853f12db5f7f09b88653d402e3895a7781e4a1c178996103b';
const ssGet = k => { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } };
const ssSet = (k, v) => { try { v ? sessionStorage.setItem(k, v) : sessionStorage.removeItem(k); } catch (e) {} };
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
const S = { code: ssGet('nr-tcode'), tab: 'cur', band: '5-6', open: -1, classes: null, cls: '', videos: [], plans: null, prefill: null };
const TPLKO = Object.fromEntries((NR.TPL || []).map(t => [t.id, t.ko]));
const tapi = (path, opt = {}) => api(path, Object.assign({}, opt, { headers: Object.assign({ 'x-teacher-code': S.code }, opt.body && typeof opt.body === 'string' ? { 'content-type': 'application/json' } : {}, opt.headers || {}) }));
const post = (path, o, m = 'POST') => tapi(path, { method: m, body: JSON.stringify(o) });
let root = null;

function render(view) {
  root = view;
  if (!S.code) return lock();
  const tabs = [['cur', '단원 매칭표'], ['plan', '수업 계획'], ['class', '학급·갤러리'], ['eval', '평가·평어'], ['guide', '수업 안내']];
  root.innerHTML = `<div class="wrap wide tp">
    <div class="tp-top"><h1>선생님 페이지</h1>
      <div class="seg-tabs" role="tablist">${tabs.map(([k, ko]) => `<button role="tab" data-ttab="${k}" aria-selected="${S.tab === k}">${ko}</button>`).join('')}</div>
      <span class="sp"></span><button class="btn small" id="tOut">닫기</button></div>
    <div id="tPane" class="tp-pane"></div></div>`;
  root.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ttab) { S.tab = b.dataset.ttab; render(root); }
    else if (b.id === 'tOut') { S.code = ''; ssSet('nr-tcode', ''); NR.go('lib'); }
  };
  ({ cur: paneCur, plan: panePlan, class: paneClass, eval: paneEval, guide: paneGuide })[S.tab]();
}
function lock() {
  root.onclick = null;
  root.innerHTML = `<div class="wrap"><div class="lockbox"><div class="logo"><i></i></div><span class="eyebrow">선생님 페이지</span><h1 style="font-size:32px">선생님 코드를 넣어 주세요</h1>
    <p class="lead">단원 매칭표, 수업 계획, 학급 갤러리와 평가는 선생님만 볼 수 있어요.</p>
    <form id="lockF"><div class="field"><input type="password" id="tCode" autocomplete="off" aria-label="선생님 코드" placeholder="선생님 코드" style="text-align:center;font-size:20px"></div>
    <button class="btn primary" style="width:100%">들어가기</button><p class="say" id="lockSay"></p></form></div></div>`;
  $('tCode').focus();
  $('lockF').onsubmit = async e => {
    e.preventDefault();
    const c = $('tCode').value.trim();
    if ((await sha(c)) !== T_HASH) { $('lockSay').textContent = '코드가 맞지 않아요.'; return; }
    S.code = c; ssSet('nr-tcode', c); render(root);
  };
}
const pane = () => $('tPane');
const errBox = e => `<div class="empty-note"><b>서버에 닿지 못했어요</b>${esc(e.message || e)}<br>학급·갤러리·평가는 인터넷이 연결되어 있어야 해요. 단원 매칭표와 수업 안내는 그대로 볼 수 있어요.</div>`;
async function loadClasses(force) { if (!S.classes || force) { const j = await tapi('t/classes'); S.classes = j.classes || []; } if (!S.cls && S.classes[0]) S.cls = S.classes[0].code; return S.classes; }
const clsOf = code => (S.classes || []).find(c => c.code === code);
const bandOf = g => g <= 2 ? '1-2' : g <= 4 ? '3-4' : '5-6';

/* ---------- ① 단원 매칭표 ---------- */
const BANDS = [['1-2', '1~2학년'], ['3-4', '3~4학년'], ['5-6', '5~6학년'], ['all', '전체']];
const inBand = (u, b) => b === 'all' || bandOf(u.grade) === b;
const unitLabel = u => (u.kind === '매체 단원' ? '매체 단원: ' : u.kind === '독서 단원' ? '독서 단원: ' : '') + u.unit;
function paneCur() {
  const rows = C.units.map((u, i) => [u, i]).filter(([u]) => inBand(u, S.band));
  pane().innerHTML = `<div class="tp-bar"><div class="filt" style="margin:0">${BANDS.map(([k, ko]) => `<button class="chip" data-band="${k}" aria-pressed="${S.band === k}">${ko}</button>`).join('')}</div>
      <p class="lead">매체 성취기준이 들어간 단원과 시기, 교과서 차시, 뉴스룸으로 할 활동이에요. 줄을 누르면 차시 목록과 추천 흐름이 펼쳐져요. 파란 차시가 뉴스룸을 쓰기 좋은 차시예요.</p></div>
    <table class="cur"><thead><tr><th>학년·학기</th><th>단원</th><th>성취기준</th><th>시기</th><th>차시</th><th class="c-tpl">뉴스룸 꼭지</th><th></th></tr></thead><tbody>
    ${rows.map(([u, i]) => `<tr data-row="${i}" style="cursor:pointer">
      <td class="gt">${u.grade}-${u.term}</td>
      <td><span class="kind">${esc(u.kind)}${u.vol ? ' · ' + esc(u.vol) : ''}</span><span class="u">${esc(u.unit)}</span></td>
      <td><div class="std-row">${u.std.map(c => `<span class="code ${C.standards[c] ? '' : 'rel'}" title="${esc(C.standards[c] || '관련 성취기준')}">${c}</span>`).join('')}</div></td>
      <td class="when">${esc(u.when)}</td>
      <td class="gt">${u.total ? u.total + '차시' : '—'}${u.hitLabel ? `<div class="fit" style="font-family:inherit;font-weight:600;color:var(--cobalt)">${esc(u.hitLabel)}</div>` : ''}</td>
      <td class="c-tpl">${u.tpl.map(t => `<span class="tag" style="margin:0 4px 4px 0">${esc(TPLKO[t] || t)}</span>`).join('')}</td>
      <td class="acts"><button class="btn small ghost" data-more="${i}">${S.open === i ? '접기' : '펼치기'}</button><button class="btn small" data-plan="${i}">계획에 넣기</button></td></tr>
      ${S.open === i ? `<tr class="more"><td colspan="7"><div class="mgrid">
        <div><h4>뉴스룸에서</h4>${esc(u.fit)}<h4>평가 예시 (경기도교육청)</h4>${esc(u.task)}<h4>성취기준</h4>${u.std.map(c => `<div class="small"><b class="code">${c}</b>${esc(C.standards[c] || '쓰기 영역 관련 성취기준')}</div>`).join('')}</div>
        <div><h4>추천 흐름 (뉴스룸 재구성 예시)</h4><ol class="lessons" style="padding-left:18px;list-style:decimal">${u.flow.map(f => `<li>${esc(f)}</li>`).join('')}</ol></div>
        <div><h4>교과서 차시 ${u.vol ? '· ' + esc(u.vol) : ''}</h4>${u.lessons && u.lessons.length ? `<ul class="lessons">${u.lessons.map((l, k) => `<li class="${(u.hit || []).includes(k) ? 'hit' : ''}">${esc(l)}</li>`).join('')}</ul>` : '<p class="small muted">차시 정보가 없어요. 수업 계획에서 직접 넣어 주세요.</p>'}</div>
      </div></td></tr>` : ''}`).join('')}
    </tbody></table>
    <details style="margin-top:12px"><summary class="small muted" style="cursor:pointer">성취기준 원문 · 출처</summary>
      ${[['1~2학년', '2국06'], ['3~4학년', '4국06'], ['5~6학년', '6국06']].map(([ko, pre]) => `<h3 style="margin-top:12px">${ko}</h3>${Object.entries(C.standards).filter(([k]) => k.startsWith(pre)).map(([k, v]) => `<div class="std"><b>[${k}]</b>${esc(v)}</div>`).join('')}`).join('')}
      <p class="srcs">${esc(C.note || '')}<br>출처: ${C.sources.map(s => `<a href="${s.url}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join(' · ')} (${C.updated} 확인)</p></details>`;
  pane().onclick = e => {
    const b = e.target.closest('button');
    if (b && b.dataset.band) { S.band = b.dataset.band; S.open = -1; paneCur(); return; }
    if (b && b.dataset.plan != null) { const u = C.units[+b.dataset.plan]; S.prefill = { grade: u.grade, term: u.term, unit: unitLabel(u), lesson: u.hitLabel ? u.hitLabel.replace(/^뉴스룸\s*/, '') : '', tpl: u.tpl.map(t => TPLKO[t] || t).join(', ') }; S.tab = 'plan'; render(root); return; }
    const tr = e.target.closest('tr[data-row]'); if (tr || (b && b.dataset.more != null)) { const i = +(tr ? tr.dataset.row : b.dataset.more); S.open = S.open === i ? -1 : i; const y = pane().scrollTop; paneCur(); pane().scrollTop = y; }
  };
}

/* ---------- ② 수업 계획 ---------- */
async function panePlan() {
  const P = S.prefill || {}; S.prefill = null;
  pane().innerHTML = `<div class="card" style="padding:16px 18px"><h3>단원·차시 넣기</h3>
    <form class="plan-form" id="planF">
      <div class="field"><label>학급</label><select id="pCls"><option value="">(학급 없이)</option></select></div>
      <div class="field"><label>학년</label><select id="pG">${[1, 2, 3, 4, 5, 6].map(g => `<option ${P.grade === g ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
      <div class="field"><label>학기</label><select id="pT"><option ${P.term === 1 ? 'selected' : ''}>1</option><option ${P.term === 2 ? 'selected' : ''}>2</option></select></div>
      <div class="field span3"><label>단원</label><input type="text" id="pU" list="pUL" value="${esc(P.unit || '')}" maxlength="80" placeholder="예: 매체 단원: 매체자료를 만들어요"><datalist id="pUL">${C.units.map(u => `<option value="${esc((u.kind === '매체 단원' ? '매체 단원: ' : u.kind === '독서 단원' ? '독서 단원: ' : '') + u.unit)}">${u.grade}-${u.term}</option>`).join('')}</datalist></div>
      <div class="field"><label>차시</label><input type="text" id="pL" value="${esc(P.lesson || '')}" maxlength="40" placeholder="예: 7~9차시"></div>
      <div class="field"><label>날짜</label><input type="date" id="pD"></div>
      <div class="field span2"><label>쓸 꼭지</label><input type="text" id="pTpl" value="${esc(P.tpl || '')}" maxlength="80" placeholder="예: 오프닝, 팩트체크"></div>
      <div class="field span2"><label>메모</label><input type="text" id="pM" maxlength="400" placeholder="예: 모둠별 대본 완성, 촬영은 다음 시간"></div>
      <div class="field span6" style="align-items:flex-end"><button class="btn primary small">계획에 넣기</button></div>
    </form><p class="say" id="pSay" style="margin:4px 0 0"></p></div>
    <h3 style="margin:16px 0 8px">수업 계획</h3><div id="plist"><p class="lead">불러오는 중…</p></div>`;
  try {
    await loadClasses();
    $('pCls').innerHTML = '<option value="">(학급 없이)</option>' + S.classes.map(c => `<option value="${c.code}" ${c.code === S.cls ? 'selected' : ''}>${esc(c.name)} (${c.code})</option>`).join('');
    const j = await tapi('t/plans'); S.plans = j.plans || [];
    drawPlans();
  } catch (e) { $('plist').innerHTML = errBox(e); }
  $('planF').onsubmit = async e => {
    e.preventDefault();
    const o = { class_code: $('pCls').value, grade: +$('pG').value, term: +$('pT').value, unit: $('pU').value.trim(), lesson: $('pL').value.trim(), day: $('pD').value, tpl: $('pTpl').value.trim(), memo: $('pM').value.trim() };
    if (!o.unit) { $('pSay').textContent = '단원을 넣어 주세요.'; return; }
    try { await post('t/plans', o); toast('수업 계획에 넣었어요.'); const j = await tapi('t/plans'); S.plans = j.plans || []; drawPlans(); $('pL').value = ''; $('pM').value = ''; $('pSay').textContent = ''; }
    catch (err) { $('pSay').textContent = '넣지 못했어요: ' + err.message; }
  };
  pane().onclick = async e => {
    const b = e.target.closest('[data-pdel]'); if (!b) return;
    if (!window.confirm('이 계획을 지울까요?')) return;
    try { await tapi('t/plans/' + b.dataset.pdel, { method: 'DELETE' }); S.plans = S.plans.filter(p => p.id !== b.dataset.pdel); drawPlans(); } catch (err) { toast(err.message); }
  };
}
function drawPlans() {
  const L = (S.plans || []).slice().sort((a, b) => (a.day || '9').localeCompare(b.day || '9') || a.created - b.created);
  $('plist').innerHTML = L.length ? `<table class="cur"><thead><tr><th>날짜</th><th>학급</th><th>학년·학기</th><th>단원</th><th>차시</th><th>꼭지</th><th>메모</th><th></th></tr></thead><tbody>${L.map(p => `<tr>
    <td class="gt">${esc(p.day || '—')}</td><td>${esc((clsOf(p.class_code) || {}).name || '—')}</td><td class="gt">${p.grade}-${p.term}</td><td class="u">${esc(p.unit)}</td><td class="gt">${esc(p.lesson || '—')}</td><td>${esc(p.tpl || '')}</td><td class="small">${esc(p.memo || '')}</td>
    <td><button class="btn small ghost" data-pdel="${p.id}">지우기</button></td></tr>`).join('')}</tbody></table>`
    : '<div class="empty-note"><b>아직 넣은 계획이 없어요</b>단원 매칭표에서 ‘계획에 넣기’를 누르거나 위에서 직접 넣어 보세요.</div>';
}

/* ---------- ③ 학급·갤러리 ---------- */
async function paneClass() {
  pane().innerHTML = `<div class="split"><div>
      <form class="card" id="cF" style="padding:14px 16px;margin-bottom:10px"><h3>새 학급</h3>
        <div class="field" style="margin-bottom:8px"><input type="text" id="cN" maxlength="40" placeholder="학급 이름 (예: 6학년 1반)" aria-label="학급 이름"></div>
        <div class="row"><select id="cB" aria-label="학년군" style="flex:1;height:38px;border:0;border-radius:10px;background:var(--panel);padding:0 8px"><option value="5-6">5~6학년 기준</option><option value="3-4">3~4학년 기준</option><option value="1-2">1~2학년 기준</option></select><button class="btn primary small">코드 만들기</button></div>
        <p class="say" style="font-size:12px">학급 코드를 알려 주면 학생들이 완성한 뉴스를 이 학급에 올려요.</p></form>
      <div id="clist"><p class="lead">불러오는 중…</p></div></div>
      <div id="vlist"></div></div>`;
  $('cF').onsubmit = async e => {
    e.preventDefault();
    try { const j = await post('t/classes', { name: $('cN').value.trim() || '우리 반', band: $('cB').value }); S.cls = j.code; await loadClasses(true); toast(`학급 코드 ${j.code}를 만들었어요.`); drawClasses(); drawVideos(); $('cN').value = ''; }
    catch (err) { toast(err.message); }
  };
  try { await loadClasses(true); drawClasses(); await drawVideos(); } catch (e) { $('clist').innerHTML = errBox(e); }
  pane().onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cls) { S.cls = b.dataset.cls; drawClasses(); drawVideos(); }
    else if (b.dataset.cdel) {
      const c = clsOf(b.dataset.cdel); if (!c || !window.confirm(`'${c.name}' 학급을 지울까요? 이 학급에 올라온 영상과 평가가 모두 지워지고 되돌릴 수 없어요.`)) return;
      try { await tapi('t/classes/' + c.code, { method: 'DELETE' }); if (S.cls === c.code) S.cls = ''; await loadClasses(true); drawClasses(); drawVideos(); } catch (err) { toast(err.message); }
    } else if (b.dataset.ev) openEval(b.dataset.ev);
  };
}
function drawClasses() {
  const L = S.classes || [];
  $('clist').innerHTML = L.length ? `<div class="classes">${L.map(c => `<div class="cls" aria-current="${c.code === S.cls}">
    <span class="eyebrow">${esc(c.name)} · ${c.band.replace('-', '~')}학년 기준</span><span class="cc">${c.code}</span><span class="small muted">올라온 뉴스 ${c.n}편</span>
    <div class="row" style="margin-top:8px"><button class="btn small ${c.code === S.cls ? 'primary' : ''}" data-cls="${c.code}">갤러리 보기</button><button class="btn small ghost" data-cdel="${c.code}">지우기</button></div></div>`).join('')}</div>`
    : '<div class="empty-note"><b>아직 학급이 없어요</b>위에서 학급을 만들면 여섯 글자 학급 코드가 생겨요.</div>';
}
async function drawVideos() {
  const box = $('vlist'); if (!box) return;
  if (!S.cls) { box.innerHTML = ''; return; }
  box.innerHTML = '<p class="lead">불러오는 중…</p>';
  try {
    const j = await tapi('t/videos?class=' + encodeURIComponent(S.cls)); S.videos = j.videos || [];
    const c = clsOf(S.cls) || {};
    box.innerHTML = `<div class="lib-head" style="margin:0 0 10px"><h2 class="h-sec" style="margin:0">${esc(c.name || '')} 갤러리</h2><span class="muted small">${S.videos.length}편 · 평가 완료 ${S.videos.filter(v => v.eval).length}편</span></div>
      <div class="tiles three" style="grid-template-columns:repeat(auto-fill,minmax(200px,1fr))">${S.videos.length ? S.videos.map(v => `<button class="tile" data-ev="${v.id}"><span class="img" style="${v.thumb ? `background-image:url(${v.thumb})` : ''}">${v.thumb ? '' : '<span class="empty-img"><i></i></span>'}${v.dur ? `<span class="dur">${fmt(v.dur)}</span>` : ''}</span>
        <span class="tx"><span class="eyebrow">${esc(v.team || '모둠')}${v.hidden ? ' · 학생에게 숨김' : ''}</span><span class="headline">${esc(v.title)}</span><span class="meta">${v.eval ? '<span class="tag ok" style="margin:0">평가 완료</span>' : '<span class="tag" style="margin:0">평가 전</span>'} ${dstr(v.created)}</span></span></button>`).join('')
      : '<div class="empty-note"><b>아직 올라온 뉴스가 없어요</b>학생들이 학급 코드로 올리면 여기에 모여요.</div>'}</div>`;
  } catch (e) { box.innerHTML = errBox(e); }
}

/* ---------- ④ 평가·평어 ---------- */
const rubricOf = code => { const c = clsOf(code) || {}; let r = null; try { r = c.rubric ? JSON.parse(c.rubric) : null; } catch (e) {} return Array.isArray(r) && r.length ? r : C.rubrics[c.band || '5-6']; };
const LV = ['노력 요함', '보통', '잘함'];
function levelOf(rub, lv) {
  const xs = rub.map(c => lv[c.k] || 0).filter(Boolean); if (!xs.length) return '';
  const a = xs.reduce((s, x) => s + x, 0) / xs.length;
  return a >= 2.5 ? '잘함' : a >= 1.75 ? '보통' : '노력 요함';
}
// 평어: 활동 한 줄 → 역할 → 잘한 점(잘함) → 보통 → 기를 점(노력 요함) 한 가지
function makeComment(rub, lv, m, title) {
  const out = [`${title ? `‘${title}’ 제작에 참여하여 ` : ''}모둠과 함께 뉴스를 기획·촬영·편집함.`];
  if (m.role && C.roles[m.role]) out.push(C.roles[m.role]);
  const by = n => rub.filter(c => lv[c.k] === n);
  by(3).forEach(c => out.push(c.say[2]));
  by(2).slice(0, Math.max(0, 4 - out.length)).forEach(c => out.push(c.say[1]));
  const low = by(1)[0]; if (low) out.push(low.say[0]);
  return out.join(' ');
}
async function paneEval() {
  pane().innerHTML = '<p class="lead">불러오는 중…</p>';
  try { await loadClasses(); } catch (e) { pane().innerHTML = errBox(e); return; }
  if (!S.classes.length) { pane().innerHTML = '<div class="empty-note"><b>먼저 학급을 만들어 주세요</b>‘학급·갤러리’에서 학급을 만들고 학생들이 뉴스를 올리면 여기서 평가해요.</div>'; return; }
  pane().innerHTML = `<div class="tp-bar"><div class="field" style="margin:0"><select id="eCls" aria-label="학급" style="min-height:38px;padding:6px 12px">${S.classes.map(c => `<option value="${c.code}" ${c.code === S.cls ? 'selected' : ''}>${esc(c.name)} (${c.code})</option>`).join('')}</select></div>
    <p class="lead">‘평가하기’를 누르면 영상을 보며 기준을 고르고 평어를 만들어요.</p><button class="btn small" id="eCsv">CSV 내려받기</button></div><div id="etab"><p class="lead">불러오는 중…</p></div>`;
  $('eCls').onchange = e => { S.cls = e.target.value; drawEvalTable(); };
  $('eCsv').onclick = csv;
  pane().onclick = e => { const b = e.target.closest('[data-ev]'); if (b) openEval(b.dataset.ev); };
  drawEvalTable();
}
async function drawEvalTable() {
  const box = $('etab'); if (!box) return;
  try {
    const j = await tapi('t/videos?class=' + encodeURIComponent(S.cls)); S.videos = j.videos || [];
    const rub = rubricOf(S.cls);
    const rows = [];
    S.videos.forEach(v => { let ev = null; try { ev = v.eval ? JSON.parse(v.eval) : null; } catch (e) {} const mem = (ev && ev.members) || membersOf(v); (mem.length ? mem : [{ name: '(모둠)', role: '' }]).forEach((m, i) => rows.push({ v, ev, m, first: i === 0, n: Math.max(1, mem.length) })); });
    box.innerHTML = rows.length ? `<table class="cur"><thead><tr><th>모둠 · 뉴스</th><th>이름 · 역할</th>${rub.map(c => `<th>${esc(c.ko)}</th>`).join('')}<th>성취수준</th><th>교과평어</th></tr></thead><tbody>
      ${rows.map(r => `<tr>${r.first ? `<td rowspan="${r.n}"><span class="kind">${esc(r.v.team || '모둠')}</span><span class="u">${esc(r.v.title)}</span><div style="margin-top:8px"><button class="btn small ${r.ev ? '' : 'primary'}" data-ev="${r.v.id}">${r.ev ? '평가 고치기' : '평가하기'}</button></div></td>` : ''}
        <td><b>${esc(r.m.name || '')}</b><div class="small muted">${esc(r.m.role || '')}</div></td>
        ${rub.map(c => { const x = r.ev && r.ev.levels && r.ev.levels[c.k]; return `<td class="score">${x ? LV[x - 1] : '—'}</td>`; }).join('')}
        <td class="when">${r.ev ? levelOf(rub, r.ev.levels || {}) || '—' : '—'}</td><td class="small">${esc(r.m.comment || '')}</td></tr>`).join('')}
      </tbody></table>` : '<div class="empty-note"><b>아직 올라온 뉴스가 없어요</b>학생들이 학급 코드로 뉴스를 올리면 여기서 루브릭으로 평가하고 교과평어를 써요.</div>';
  } catch (e) { box.innerHTML = errBox(e); }
}
const membersOf = v => { try { const m = JSON.parse(v.members || '[]'); return Array.isArray(m) ? m : []; } catch (e) { return []; } };
async function openEval(id) {
  const v = (S.videos || []).find(x => x.id === id); if (!v) return;
  const rub = rubricOf(v.class_code);
  let ev = null; try { ev = v.eval ? JSON.parse(v.eval) : null; } catch (e) {}
  const lv = Object.assign({}, (ev && ev.levels) || {});
  let mem = ((ev && ev.members) || membersOf(v)).map(m => Object.assign({ name: '', role: '', comment: '' }, m));
  if (!mem.length) mem = [{ name: '', role: '', comment: '' }];
  const roleOpts = r => `<option value="">역할</option>${Object.keys(C.roles).map(k => `<option ${k === r ? 'selected' : ''}>${k}</option>`).join('')}`;
  const b = openSheet(`<div class="row" style="justify-content:space-between;margin-bottom:14px"><div><span class="eyebrow">${esc(v.team || '모둠')} · ${dstr(v.created)} · ${fmt(v.dur)}</span><h2 style="margin:2px 0 0">${esc(v.title)}</h2></div>
      <div class="row"><button class="btn small" id="evHide">${v.hidden ? '학생에게 보이기' : '학생에게 숨기기'}</button><button class="btn small ghost" id="evDel">지우기</button><button class="btn small" id="sheetX">닫기</button></div></div>
    <div class="ev"><div><video controls playsinline preload="metadata" src="api/v/${encodeURIComponent(v.id)}?c=${encodeURIComponent(v.class_code)}"></video>
      <h3 style="margin-top:18px">모둠원과 교과평어</h3><div id="mems"></div>
      <div class="row"><button class="btn small" id="memAdd">모둠원 더하기</button><button class="btn small" id="memGen">평어 모두 만들기</button></div></div>
      <div><h3>평가 기준 <span class="muted small">(${esc((clsOf(v.class_code) || {}).band || '5-6').replace('-', '~')}학년)</span></h3>
        ${rub.map(c => `<div class="crit"><div class="ct"><b>${esc(c.ko)}</b>${c.std ? `<span class="code">${c.std}</span>` : ''}</div>
          <div class="lvs">${[1, 2, 3].map(n => `<button data-k="${c.k}" data-lv="${n}" aria-pressed="${lv[c.k] === n}"><b>${LV[n - 1]}</b>${esc(c.lv[n - 1])}</button>`).join('')}</div></div>`).join('')}
        <p style="margin:14px 0 0">성취수준 <b id="evLv">${levelOf(rub, lv) || '—'}</b></p>
        <div class="field" style="margin-top:10px"><label>선생님 메모 (학생에게 안 보임)</label><input type="text" id="evNote" value="${esc((ev && ev.note) || '')}" maxlength="300"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn primary" id="evSave">평가 저장</button></div><p class="say" id="evSay"></p></div></div>`, 'full');
  const drawMems = () => {
    b.querySelector('#mems').innerHTML = mem.map((m, i) => `<div class="mem" data-i="${i}"><div class="row"><input type="text" data-f="name" value="${esc(m.name)}" placeholder="이름" maxlength="20"><select data-f="role" style="height:40px;border:0;border-radius:10px;padding:0 8px;background:#fff">${roleOpts(m.role)}</select>
      <button class="btn small" data-gen="${i}">평어 만들기</button><button class="btn small ghost" data-mdel="${i}" aria-label="모둠원 빼기">빼기</button></div>
      <textarea data-f="comment" placeholder="교과평어 (평어 만들기를 누르면 평가에 맞춰 채워져요. 고쳐 써도 돼요)">${esc(m.comment)}</textarea><div class="cnt">${(m.comment || '').length}자</div></div>`).join('');
  };
  drawMems();
  b.querySelector('#mems').addEventListener('input', e => {
    const box = e.target.closest('.mem'), f = e.target.dataset.f; if (!box || !f) return;
    const m = mem[+box.dataset.i]; m[f] = e.target.value;
    if (f === 'comment') box.querySelector('.cnt').textContent = `${m.comment.length}자`;
  });
  b.querySelector('#mems').addEventListener('change', e => { const box = e.target.closest('.mem'); if (box && e.target.dataset.f === 'role') mem[+box.dataset.i].role = e.target.value; });
  b.onclick = async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'sheetX') return closeSheet();
    if (t.dataset.k) { lv[t.dataset.k] = +t.dataset.lv; b.querySelectorAll(`[data-k="${t.dataset.k}"]`).forEach(x => x.setAttribute('aria-pressed', String(x === t))); b.querySelector('#evLv').textContent = levelOf(rub, lv) || '—'; return; }
    if (t.dataset.gen != null) { mem[+t.dataset.gen].comment = makeComment(rub, lv, mem[+t.dataset.gen], v.title); drawMems(); return; }
    if (t.dataset.mdel != null) { mem.splice(+t.dataset.mdel, 1); drawMems(); return; }
    if (t.id === 'memAdd') { mem.push({ name: '', role: '', comment: '' }); drawMems(); return; }
    if (t.id === 'memGen') { if (!Object.keys(lv).length) { b.querySelector('#evSay').textContent = '먼저 오른쪽에서 평가 기준을 골라 주세요.'; return; } mem.forEach(m => { m.comment = makeComment(rub, lv, m, v.title); }); drawMems(); return; }
    if (t.id === 'evSave') {
      try { await post(`t/videos/${v.id}/eval`, { levels: lv, members: mem, note: b.querySelector('#evNote').value.trim(), level: levelOf(rub, lv) }, 'PUT'); b.querySelector('#evSay').textContent = '저장했어요.'; toast('평가를 저장했어요.'); v.eval = JSON.stringify({ levels: lv, members: mem }); refreshAfter(); }
      catch (err) { b.querySelector('#evSay').textContent = '저장하지 못했어요: ' + err.message; }
      return;
    }
    if (t.id === 'evHide') { try { await post('t/videos/' + v.id, { hidden: !v.hidden }, 'PATCH'); v.hidden = v.hidden ? 0 : 1; t.textContent = v.hidden ? '학생에게 보이기' : '학생에게 숨기기'; refreshAfter(); } catch (err) { toast(err.message); } return; }
    if (t.id === 'evDel') { if (!window.confirm('이 영상을 지울까요? 평가도 함께 지워지고 되돌릴 수 없어요.')) return; try { await tapi('t/videos/' + v.id, { method: 'DELETE' }); closeSheet(); toast('지웠어요.'); refreshAfter(); } catch (err) { toast(err.message); } }
  };
}
function refreshAfter() { if (S.tab === 'eval') drawEvalTable(); else if (S.tab === 'class') { loadClasses(true).then(() => { drawClasses(); drawVideos(); }).catch(() => {}); } }
async function csv() {
  try {
    const j = await tapi('t/videos?class=' + encodeURIComponent(S.cls)); const vids = j.videos || [], rub = rubricOf(S.cls), c = clsOf(S.cls) || {};
    const q = x => `"${String(x == null ? '' : x).replace(/"/g, '""')}"`;
    const lines = [['학급', '모둠', '뉴스 제목', '이름', '역할', ...rub.map(r => r.ko), '성취수준', '교과평어', '선생님 메모'].map(q).join(',')];
    vids.forEach(v => { let ev = null; try { ev = v.eval ? JSON.parse(v.eval) : null; } catch (e) {} const mem = (ev && ev.members) || membersOf(v); (mem.length ? mem : [{}]).forEach(m => lines.push([c.name, v.team, v.title, m.name, m.role, ...rub.map(r => { const x = ev && ev.levels && ev.levels[r.k]; return x ? LV[x - 1] : ''; }), ev ? levelOf(rub, ev.levels || {}) : '', m.comment, ev ? ev.note : ''].map(q).join(','))); });
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${(c.name || '학급').replace(/\s+/g, '_')}_뉴스_평가.csv`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
  } catch (e) { toast('내려받지 못했어요: ' + e.message); }
}

/* ---------- ⑤ 수업 안내 ---------- */
function paneGuide() {
  pane().onclick = null;
  pane().innerHTML = `<div class="ev"><div class="card">
    <h2>이 앱으로 하는 수업</h2>
    <p>학생들이 태블릿으로 <b>대본 쓰기 → 촬영 → 효과 얹기 → 점검 → 한 편으로 잇기</b>까지 직접 하는 뉴스 만들기 도구예요. 찍은 영상은 학생 기기(브라우저) 안에만 저장되고, 학생이 ‘우리 반 갤러리에 올리기’를 누를 때만 학급 갤러리로 올라가요.</p>
    <h3 style="margin-top:18px">추천 흐름 (5~6학년 4차시)</h3>
    <ol><li><b>뉴스 살펴보기</b> — 실제 뉴스 한 편에서 출처·사실·의견을 찾고, 팩트체크 꼭지로 주장 하나를 따져 봐요.</li>
    <li><b>기획과 대본</b> — 모둠별로 꼭지(오프닝·소식·클로징)를 나누고 대본을 써요. 대본은 촬영 때 프롬프터로 떠요.</li>
    <li><b>촬영과 꾸미기</b> — 3·2·1 뒤에 녹화하고, 이름 자막·속보 띠 같은 효과를 겹쳐 얹어요.</li>
    <li><b>상영과 돌아보기</b> — 한 편으로 이어 갤러리에 올리고 함께 보며 점검표로 서로 평가해요. 선생님은 ‘평가·평어’에서 루브릭으로 평가해요.</li></ol>
    <h3 style="margin-top:18px">평가 · 교과평어</h3>
    <ul><li>학년군별 루브릭(1~2, 3~4, 5~6학년)이 매체 성취기준에 맞춰 들어 있어요. 학급을 만들 때 학년군을 고르면 그 기준으로 평가해요.</li>
    <li>기준마다 잘함·보통·노력 요함을 누르면 성취수준이 계산되고, ‘평어 만들기’를 누르면 역할과 평가에 맞춘 교과평어 초안이 채워져요. 꼭 학생의 실제 모습에 맞게 고쳐 써 주세요.</li>
    <li>평가와 평어는 선생님 페이지에서만 보이고, 학생 갤러리에는 나오지 않아요. ‘CSV 내려받기’로 학급 전체를 한 번에 받아 나이스 입력에 참고하세요.</li></ul></div>
    <div class="card"><h2>꼭 알려 주세요</h2>
    <ul><li>친구·선생님을 찍기 전에 허락받기 (점검표와 올리기 창에도 있어요)</li><li>학교 밖 공유는 선생님과 함께 결정하기</li><li>숫자·사실은 확인한 것만, 모르면 “확인되지 않았다”고 말하기</li></ul>
    <h3 style="margin-top:18px">개인정보</h3>
    <ul><li>갤러리에 올라간 영상은 학급 코드를 아는 사람만 볼 수 있어요. 학급 코드는 반 밖으로 알리지 말아 주세요.</li>
    <li>학생 얼굴이 담긴 영상이므로 학교 안내에 따라 보호자 동의를 받고, 학기가 끝나면 ‘학급·갤러리’에서 학급을 지워 영상을 정리해 주세요.</li></ul>
    <h3 style="margin-top:18px">설치와 저장</h3>
    <ul><li><b>앱으로 설치</b>: 크롬(갤럭시 탭·크롬북)은 ‘내 뉴스’의 ‘앱으로 설치’, 아이패드 사파리는 공유 단추 → ‘홈 화면에 추가’. 한 번 열어 두면 와이파이가 약해도 돌아가요.</li>
    <li><b>다른 태블릿으로 옮기기</b>: 내 뉴스에서 ‘파일로 내보내기’ → 받은 기기에서 ‘작업 파일 불러오기’. 찍은 영상까지 함께 옮겨져요.</li>
    <li>처음 꾸미기를 열 때 사람 분리 도구를 불러오느라 10초쯤 걸려요. 영상 만들기는 영상 길이만큼 걸리니 그동안 다른 앱으로 넘어가지 말아 주세요.</li></ul>
    <p class="srcs">우리 반 뉴스룸 · AI융합교육 교사연구회 쿼카(Q.U.O.K.A). 효과 엔진은 쿼카 모션랩 OVERLAY와 같아요. 사람 분리는 Google MediaPipe(Apache 2.0)를 써요.</p></div></div>`;
}

window.NRTeacher = { render, makeComment, levelOf };
})();
