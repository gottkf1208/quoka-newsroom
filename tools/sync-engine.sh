#!/usr/bin/env bash
# 쿼카 모션랩 OVERLAY 엔진(효과 100가지)을 뉴스룸에 다시 가져오기
#   tools/sync-engine.sh /path/to/quoka-motion-lab
# 엔진·모델·장면 그림을 복사한 뒤 sw.js의 V(판 번호)를 올려야 학생 기기에 새 엔진이 들어감.
set -euo pipefail
M="${1:?quoka-motion-lab 폴더 경로}"; A="$(cd "$(dirname "$0")/.." && pwd)"
cp "$M/overlay/ov.js" "$A/engine/ov.js"
cp "$M"/overlay/models/*.tflite "$A/engine/models/"
node -e "
const s=require('fs').readFileSync('$M/overlay/src/core.js','utf8');
const L=eval(s.match(/const SCENES = (\[[\s\S]*?\]\]);/)[1]);
console.log(L.map(x=>x[0]+'-v.webp\n'+x[0]+'-h.webp').join('\n'))" | while read -r f; do [ -n "$f" ] && cp "$M/scenes/$f" "$A/scenes/"; done
echo "엔진을 가져왔어요. sw.js 의 V 를 올려 주세요."
