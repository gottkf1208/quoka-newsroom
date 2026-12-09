# 뉴스룸 그림 만들기: 엔진의 견본 쿼카쌤으로 꼭지 틀마다 실제 화면을 그려 assets/tpl/*.jpg, assets/hero.jpg, assets/og.jpg
# 쓰는 법: 뉴스룸 폴더에서 python3 -m http.server 5198 --bind 127.0.0.1 을 띄운 뒤 python3 tools/render-assets.py
import asyncio, sys, os, base64
import urllib.request
class net:  # 글꼴·MediaPipe를 받아 오기
    @staticmethod
    def fetch(u):
        with urllib.request.urlopen(u) as r: return r.status, r.headers.get('content-type', ''), r.read()
from playwright.async_api import async_playwright
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
JS = r"""async ([id, W, H, t, title]) => {
  const E = QuokaOverlay.engine, N = QuokaNewsroom;
  await E.preloadFonts();
  const pj = { id: 'tmp', title, crew: '', P: '#1d48c8', segs: [], checks: {} };
  N.setProject(pj);
  const seg = N.newSeg(id);
  if (id === 'free') { seg.base = 'chalk'; seg.layers = ['nametag']; }
  if (id === 'closing') { N.fieldsFor(seg, 'anchor').SCENE = 'hangang'; N.fieldsFor(seg, 'lower3').ROLE = '다음 주에 또 만나요'; }
  const st = new E.Stage(W, H); await E.sample.ready(W > H);
  const src = { start: 0.5, dur: 12, P: '#1d48c8', thumbs: E.sample.thumbs, cues: E.sample.cues().map(x => x + 0.5), wave: E.sample.wave(), ampAt: x => E.sample.amp(x) };
  const draw = () => { st.snaps = {}; st.hist = []; E.sample.draw(st, t); E.finishGrab(st, t, false); N.paint(st, seg, t, src); };
  draw(); await new Promise(r => setTimeout(r, 1800)); draw(); await new Promise(r => setTimeout(r, 400)); draw();
  return st.out.toDataURL('image/jpeg', 0.86);
}"""
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800}, service_workers='block')
        async def route(rq):
            st, ct, body = await asyncio.get_event_loop().run_in_executor(None, net.fetch, rq.request.url)
            await rq.fulfill(status=st, headers={'content-type': ct, 'access-control-allow-origin': '*'}, body=body)
        for host in ['https://fonts.googleapis.com/**', 'https://fonts.gstatic.com/**', 'https://cdn.jsdelivr.net/**']:
            await ctx.route(host, route)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto('http://127.0.0.1:5198/', timeout=120000); await pg.wait_for_timeout(1500)
        jobs = [(t, 960, 540, 4.4, f'{A}/tpl/{t}.jpg') for t in ['opening', 'breaking', 'report', 'interview', 'weather', 'sports', 'factcheck', 'adcheck', 'closing', 'free']]
        jobs += [('opening', 1440, 1080, 4.6, f'{A}/hero.jpg'), ('breaking', 1200, 630, 4.6, f'{A}/og.jpg')]
        for (t, W, H, tt, out) in jobs:
            d = await pg.evaluate(JS, [t, W, H, tt, '6학년 1반 쿼카 뉴스'])
            open(out, 'wb').write(base64.b64decode(d.split(',', 1)[1])); print(out, os.path.getsize(out))
        print('ERRS', errs)
        await b.close()
asyncio.run(main())
