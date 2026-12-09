/* 우리 반 뉴스룸 서버 (Cloudflare Pages Functions)
   - DB  (D1): 학급, 영상 정보, 평가, 수업 계획
   - VIDS (KV): 영상 조각 (4MB씩). KV는 조각을 그대로 흘려 보내 CPU를 거의 안 씀
   선생님 기능(/api/t/*)은 머리글 x-teacher-code가 맞을 때만. 학생은 학급 코드로 올리고 갤러리를 봄.
   평가·평어는 선생님 경로에서만 나가고, 학생 갤러리 응답에는 절대 넣지 않음. */
const CH = 4 * 1024 * 1024;               // 영상 조각 크기
const MAX = 160 * 1024 * 1024;            // 영상 하나 최대
const T_HASH = '26600f260a76e38853f12db5f7f09b88653d402e3895a7781e4a1c178996103b'; // 교사 코드(sha256)
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const bad = (m, st = 400) => J({ ok: false, error: m }, st);
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const rid = (n, set = 'abcdefghijkmnopqrstuvwxyz23456789') => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map(x => set[x % set.length]).join(''); };
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }

let inited = false;
async function init(db) {
  if (inited) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS classes (code TEXT PRIMARY KEY, name TEXT, band TEXT, rubric TEXT, created INTEGER)'),
    db.prepare('CREATE TABLE IF NOT EXISTS videos (id TEXT PRIMARY KEY, class_code TEXT, title TEXT, team TEXT, members TEXT, dur REAL, size INTEGER, mime TEXT, chunks INTEGER, got INTEGER DEFAULT 0, thumb TEXT, status TEXT, hidden INTEGER DEFAULT 0, created INTEGER)'),
    db.prepare('CREATE INDEX IF NOT EXISTS videos_class ON videos (class_code, created)'),
    db.prepare('CREATE TABLE IF NOT EXISTS evals (video_id TEXT PRIMARY KEY, data TEXT, updated INTEGER)'),
    db.prepare('CREATE TABLE IF NOT EXISTS plans (id TEXT PRIMARY KEY, class_code TEXT, grade INTEGER, term INTEGER, unit TEXT, lesson TEXT, day TEXT, tpl TEXT, memo TEXT, created INTEGER)')
  ]);
  inited = true;
}
const isTeacher = async req => { const c = req.headers.get('x-teacher-code'); return !!c && (await sha(c.trim())) === T_HASH; };
const body = async req => { try { return await req.json(); } catch (e) { return {}; } };
async function dropVideo(env, v) {
  for (let n = 0; n < (v.chunks || 0); n++) { try { await env.VIDS.delete(`v/${v.id}/${n}`); } catch (e) {} }
  await env.DB.batch([env.DB.prepare('DELETE FROM videos WHERE id = ?').bind(v.id), env.DB.prepare('DELETE FROM evals WHERE video_id = ?').bind(v.id)]);
}

export async function onRequest(ctx) {
  const { request: req, env } = ctx;
  const url = new URL(req.url), p = (ctx.params.path || []).map(decodeURIComponent), M = req.method;
  if (!env.DB || !env.VIDS) return bad('서버 저장소가 아직 연결되지 않았어요', 503);
  await init(env.DB);
  const DB = env.DB;
  try {
    if (p[0] === 'health') return J({ ok: true });

    /* ---------- 선생님 ---------- */
    if (p[0] === 't') {
      if (p[1] === 'login' && M === 'POST') { const b = await body(req); return J({ ok: (await sha(str(b.code, 64))) === T_HASH }); }
      if (!(await isTeacher(req))) return bad('선생님 코드가 맞지 않아요', 401);
      if (p[1] === 'classes') {
        if (M === 'GET' && !p[2]) {
          const r = await DB.prepare(`SELECT c.code, c.name, c.band, c.rubric, c.created, (SELECT COUNT(*) FROM videos v WHERE v.class_code = c.code AND v.status = 'ready') AS n FROM classes c ORDER BY c.created DESC`).all();
          return J({ ok: true, classes: r.results });
        }
        if (M === 'POST' && !p[2]) {
          const b = await body(req), name = str(b.name, 40) || '우리 반', band = ['1-2', '3-4', '5-6'].includes(b.band) ? b.band : '5-6';
          let code = ''; for (let i = 0; i < 8; i++) { code = rid(6, ABC); const hit = await DB.prepare('SELECT 1 FROM classes WHERE code = ?').bind(code).first(); if (!hit) break; }
          await DB.prepare('INSERT INTO classes (code, name, band, rubric, created) VALUES (?, ?, ?, ?, ?)').bind(code, name, band, '', Date.now()).run();
          return J({ ok: true, code });
        }
        if (M === 'PATCH' && p[2]) {
          const b = await body(req), sets = [], vals = [];
          if (b.name != null) { sets.push('name = ?'); vals.push(str(b.name, 40)); }
          if (b.band != null && ['1-2', '3-4', '5-6'].includes(b.band)) { sets.push('band = ?'); vals.push(b.band); }
          if (b.rubric != null) { sets.push('rubric = ?'); vals.push(str(JSON.stringify(b.rubric), 20000)); }
          if (sets.length) await DB.prepare(`UPDATE classes SET ${sets.join(', ')} WHERE code = ?`).bind(...vals, p[2]).run();
          return J({ ok: true });
        }
        if (M === 'DELETE' && p[2]) {
          const vs = await DB.prepare('SELECT id, chunks FROM videos WHERE class_code = ?').bind(p[2]).all();
          for (const v of vs.results) await dropVideo(env, v);
          await DB.batch([DB.prepare('DELETE FROM classes WHERE code = ?').bind(p[2]), DB.prepare('DELETE FROM plans WHERE class_code = ?').bind(p[2])]);
          return J({ ok: true });
        }
      }
      if (p[1] === 'videos') {
        if (M === 'GET' && !p[2]) {
          const c = str(url.searchParams.get('class'), 12);
          const r = await DB.prepare(`SELECT v.id, v.class_code, v.title, v.team, v.members, v.dur, v.size, v.thumb, v.status, v.hidden, v.created, e.data AS eval, e.updated AS eval_updated FROM videos v LEFT JOIN evals e ON e.video_id = v.id WHERE v.class_code = ? AND v.status = 'ready' ORDER BY v.created DESC`).bind(c).all();
          return J({ ok: true, videos: r.results });
        }
        if (p[2] && p[3] === 'eval' && M === 'PUT') {
          const b = await body(req);
          await DB.prepare('INSERT INTO evals (video_id, data, updated) VALUES (?, ?, ?) ON CONFLICT(video_id) DO UPDATE SET data = excluded.data, updated = excluded.updated').bind(p[2], str(JSON.stringify(b), 60000), Date.now()).run();
          return J({ ok: true });
        }
        if (p[2] && M === 'PATCH') {
          const b = await body(req);
          if (b.hidden != null) await DB.prepare('UPDATE videos SET hidden = ? WHERE id = ?').bind(b.hidden ? 1 : 0, p[2]).run();
          if (b.members != null) await DB.prepare('UPDATE videos SET members = ? WHERE id = ?').bind(str(JSON.stringify(b.members), 4000), p[2]).run();
          return J({ ok: true });
        }
        if (p[2] && M === 'DELETE') {
          const v = await DB.prepare('SELECT id, chunks FROM videos WHERE id = ?').bind(p[2]).first();
          if (v) await dropVideo(env, v);
          return J({ ok: true });
        }
      }
      if (p[1] === 'plans') {
        if (M === 'GET') {
          const c = url.searchParams.get('class');
          const r = c ? await DB.prepare('SELECT * FROM plans WHERE class_code = ? ORDER BY day, created').bind(c).all() : await DB.prepare('SELECT * FROM plans ORDER BY day, created').all();
          return J({ ok: true, plans: r.results });
        }
        if (M === 'POST') {
          const b = await body(req), id = rid(10);
          await DB.prepare('INSERT INTO plans (id, class_code, grade, term, unit, lesson, day, tpl, memo, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .bind(id, str(b.class_code, 12), +b.grade || 0, +b.term || 0, str(b.unit, 80), str(b.lesson, 40), str(b.day, 20), str(b.tpl, 80), str(b.memo, 400), Date.now()).run();
          return J({ ok: true, id });
        }
        if (M === 'DELETE' && p[2]) { await DB.prepare('DELETE FROM plans WHERE id = ?').bind(p[2]).run(); return J({ ok: true }); }
      }
      return bad('없는 길이에요', 404);
    }

    /* ---------- 학생: 학급 확인 · 갤러리 · 올리기 · 보기 ---------- */
    if (p[0] === 'class' && p[1] && M === 'GET') {
      const c = await DB.prepare('SELECT code, name, band FROM classes WHERE code = ?').bind(str(p[1], 12).toUpperCase()).first();
      return c ? J({ ok: true, class: c }) : bad('학급 코드를 찾지 못했어요', 404);
    }
    if (p[0] === 'gallery' && p[1] && M === 'GET') {
      const code = str(p[1], 12).toUpperCase();
      const c = await DB.prepare('SELECT code, name FROM classes WHERE code = ?').bind(code).first();
      if (!c) return bad('학급 코드를 찾지 못했어요', 404);
      // 평가·평어는 넣지 않음
      const r = await DB.prepare(`SELECT id, title, team, dur, thumb, created FROM videos WHERE class_code = ? AND status = 'ready' AND hidden = 0 ORDER BY created DESC`).bind(code).all();
      return J({ ok: true, class: c, videos: r.results });
    }
    if (p[0] === 'up') {
      if (p[1] === 'start' && M === 'POST') {
        const b = await body(req), code = str(b.code, 12).toUpperCase();
        const c = await DB.prepare('SELECT code FROM classes WHERE code = ?').bind(code).first();
        if (!c) return bad('학급 코드를 찾지 못했어요', 404);
        const size = +b.size || 0; if (size <= 0 || size > MAX) return bad(`영상이 너무 커요 (최대 ${MAX / 1048576}MB)`, 413);
        const mime = /^video\/(mp4|webm|quicktime)/.test(String(b.mime)) ? String(b.mime).slice(0, 60) : 'video/mp4';
        const id = rid(16), chunks = Math.ceil(size / CH);
        const thumb = String(b.thumb || '').startsWith('data:image/') ? String(b.thumb).slice(0, 200000) : '';
        await DB.prepare('INSERT INTO videos (id, class_code, title, team, members, dur, size, mime, chunks, got, thumb, status, hidden, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?)')
          .bind(id, code, str(b.title, 60) || '우리 반 뉴스', str(b.team, 40), str(JSON.stringify(Array.isArray(b.members) ? b.members.slice(0, 12) : []), 4000), +b.dur || 0, size, mime, chunks, thumb, 'uploading', Date.now()).run();
        return J({ ok: true, id, chunk: CH, chunks });
      }
      if (p[1] && p[2] != null && M === 'PUT') {
        const v = await DB.prepare('SELECT id, size, chunks, status FROM videos WHERE id = ?').bind(p[1]).first();
        if (!v || v.status !== 'uploading') return bad('올리는 중인 영상이 아니에요', 404);
        const n = +p[2]; if (!(n >= 0 && n < v.chunks)) return bad('조각 번호가 맞지 않아요');
        const buf = await req.arrayBuffer(), want = n < v.chunks - 1 ? CH : v.size - CH * (v.chunks - 1);
        if (buf.byteLength !== want) return bad('조각 크기가 맞지 않아요');
        await env.VIDS.put(`v/${v.id}/${n}`, buf);
        return J({ ok: true });
      }
      if (p[1] && p[2] === 'done' && M === 'POST') {
        const v = await DB.prepare('SELECT id, chunks FROM videos WHERE id = ?').bind(p[1]).first();
        if (!v) return bad('영상을 찾지 못했어요', 404);
        await DB.prepare(`UPDATE videos SET status = 'ready', got = chunks WHERE id = ?`).bind(v.id).run();
        return J({ ok: true });
      }
    }
    if (p[0] === 'v' && p[1] && (M === 'GET' || M === 'HEAD')) {
      const v = await DB.prepare('SELECT id, class_code, size, mime, chunks, status FROM videos WHERE id = ?').bind(p[1]).first();
      const code = str(url.searchParams.get('c'), 12).toUpperCase();
      if (!v || v.status !== 'ready' || code !== v.class_code) return new Response('없음', { status: 404 });
      const head = { 'content-type': v.mime, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600' };
      const rg = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
      if (!rg) {
        if (M === 'HEAD') return new Response(null, { headers: { ...head, 'content-length': String(v.size) } });
        let n = 0;
        const stream = new ReadableStream({ async pull(ctl) { if (n >= v.chunks) return ctl.close(); const b = await env.VIDS.get(`v/${v.id}/${n++}`, 'arrayBuffer'); if (!b) return ctl.error(new Error('조각 없음')); ctl.enqueue(new Uint8Array(b)); } });
        return new Response(stream, { headers: { ...head, 'content-length': String(v.size) } });
      }
      let s = rg[1] === '' ? Math.max(0, v.size - (+rg[2] || 0)) : +rg[1];
      let e = rg[1] !== '' && rg[2] !== '' ? +rg[2] : v.size - 1;
      if (s >= v.size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${v.size}` } });
      const i = Math.floor(s / CH); e = Math.min(e, v.size - 1, (i + 1) * CH - 1);   // 한 번에 한 조각까지만
      const b = await env.VIDS.get(`v/${v.id}/${i}`, 'arrayBuffer');
      if (!b) return new Response('조각 없음', { status: 500 });
      const part = b.slice(s - i * CH, e - i * CH + 1);
      return new Response(M === 'HEAD' ? null : part, { status: 206, headers: { ...head, 'content-range': `bytes ${s}-${e}/${v.size}`, 'content-length': String(part.byteLength) } });
    }
    return bad('없는 길이에요', 404);
  } catch (err) {
    return bad('서버에서 문제가 생겼어요: ' + (err && err.message || err), 500);
  }
}
