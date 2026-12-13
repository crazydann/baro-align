// 바로 자세 그림: 바로 투어의 골퍼(golf-art.js)와 같은 인물이 운동 자세를 보여 준다. app.js가 사용한다.
// 그림 파일 없이 캔버스로 그린다. 몸에 뼈대를 세우고, 뼈 길이는 그대로 둔 채 각도만 바꿔 움직인다(팔다리가 늘어나지 않는다).
//   옆모습: 오른쪽을 바라보는 2차원 뼈대(가까운 팔다리·먼 팔다리).  앞모습·뒷모습: 어깨 둘·고관절 둘인 3차원 뼈대를 화면에 눕힌다.
// 자세 좌표는 data.js의 틀과 같다: 200×130, 바닥 y = 120, 서면 키가 100쯤.
// 선·색·셀 채색은 골퍼 그림과 같다: 짙은 갈색 선, 기본색 + 그늘 한 톤 + 작은 하이라이트, 빛은 오른쪽 위에서.
// 파일의 차례: 색과 몸 → 자세 표 쓰는 법 → 자세 표(누운·네발·무릎/선·앞뒤/옆누운 네 구역) → 자세 풀기 → 그리기 도구 → 머리 → 몸 → 장면·소품 → 표시 → 밖에서 쓰는 것
window.PoseArt = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const dbg = e => { if (window.__pdebug) console.error(e); }; // 시험할 때만 오류를 보여 줌
  const RAD = Math.PI / 180, TAU = 6.2832, FLOOR = 120, CX = 100;
  // 옛 iOS 사파리(16 미만)에는 roundRect가 없음 (golf-art.js를 먼저 불렀다면 이미 채워져 있다)
  if (window.CanvasRenderingContext2D && !window.CanvasRenderingContext2D.prototype.roundRect) {
    window.CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      r = Math.max(0, Math.min(+(Array.isArray(r) ? r[2] : r) || 0, Math.abs(w) / 2, Math.abs(h) / 2));
      this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
    };
  }
  const K = 0.6; // 골퍼 그림의 1cm = 자세 틀의 0.6 (골퍼 키 170cm → 틀에서 102)
  /* ================================================================
     색과 몸 (golf-art.js의 LOOK·BODY와 같은 값. 그 파일은 고치지 않으므로 여기에 옮겨 적는다)
     색: [기본, 그늘, 하이라이트]
     ================================================================ */
  const INK = '#4a2d22', INK2 = '#2c1a15', LIME = '#cdf24a';
  const LOOK = {
    m: { skin: ['#ffe1c6', '#efb08f', '#fff3e2'], hair: ['#51352a', '#33211b', '#80573f'], top: ['#cdf24a', '#9cc62c', '#f1ffae'], trim: ['#ffffff', '#d6dbee'], bot: ['#3d4d80', '#29355f', '#6072ac'], hat: ['#37477f', '#242f5b', '#6072b4'], iris: ['#4b2f1f', '#94623a'], white: ['#ffffff', '#d3d9ee'], sole: ['#3b4058'], belt: ['#2b2233', '#1c1622'] },
    f: { skin: ['#ffe6d1', '#f3b698', '#fff6ec'], hair: ['#93552f', '#693923', '#d99c62'], top: ['#ffffff', '#d3d9ee', '#ffffff'], trim: ['#cdf24a', '#9cc62c'], bot: ['#3d4d80', '#29355f', '#6072ac'], hat: ['#ffffff', '#d3d9ee', '#ffffff'], iris: ['#5a3422', '#b0703e'], white: ['#ffffff', '#d3d9ee'], sole: ['#3b4058'], belt: ['#cdf24a', '#9cc62c'] }
  };
  // 뼈 길이(틀 단위, 남자). 골퍼의 비례를 옮긴 것: 허벅지·정강이 42cm, 고관절→목 밑 45cm, 위팔 29cm·아래팔 25cm, 목 밑→머리 중심 17cm
  // 척추는 골반(pel) → 허리(lum) → 등(tho) → 목(nk) → 머리(hd) 다섯 마디라서 등이 휘고 골반이 기우는 것이 보인다
  const BONE = { pel: 6.6, lum: 8.4, tho: 12, nk: 4.6, hd: 5.4, ua: 17.5, fa: 15, th: 25.2, sh: 25.2 };
  // 몸 굵기(반지름, 틀 단위). 팔 [어깨, 팔꿈치, 팔뚝, 손목] · 소매 [어깨, 끝, 길이 비율] · 다리 [골반, 무릎, 종아리, 발목]
  // tor = 옆에서 본 몸통 단면 [배 쪽, 등 쪽] 다섯 곳: 허리띠, 허리, 갈비 아래, 가슴, 어깨 높이 / pv = 골반 [앞, 엉덩이, 아래]
  // fw = 앞·뒤에서 본 몸: sh·hp = 어깨·고관절이 가운데에서 떨어진 거리, drop = 목 밑에서 어깨까지 내려온 만큼,
  //      tor = 몸통 반폭 [허리띠, 허리, 갈비 아래, 가슴], leg = 앞에서 본 다리 굵기(옆에서 볼 때보다 조금 가늘다)
  // 여자는 키가 4.5% 작고(s) 어깨·허리가 가늘다. 치마 대신 몸에 붙는 반바지(sht = [골반 쪽, 밑단, 길이 비율])
  const BODY = {
    m: { s: 1, arm: [2.9, 2.25, 2.45, 1.8], slv: [4, 3.55, 0.5], leg: [6, 4.1, 4.3, 3.1], neck: 2.5, hand: 2.45, tor: [[6, 5.6], [5.9, 5.1], [6.8, 5.9], [7.5, 6.8], [5.7, 6]], pv: [6, 7, 6.2], sh: [3.4, 0.6], fw: { sh: 9.9, hp: 6.2, drop: 2.2, tor: [9, 8.2, 8.9, 10], leg: [5.4, 3.9, 4.1, 3] } },
    f: { s: 0.955, arm: [2.45, 1.85, 2, 1.45], slv: [3.2, 2.9, 0.34], leg: [5.1, 3.1, 3.3, 2], sht: [5.6, 4.9, 0.42], neck: 2.05, hand: 2.1, tor: [[5.3, 5.2], [4.6, 4.4], [5.5, 5], [6.8, 5.6], [4.9, 5.2]], pv: [5.3, 6.6, 5.8], sh: [3.25, 0.5], fw: { sh: 7.7, hp: 5.9, drop: 2, tor: [6.2, 5.3, 6.3, 7.4], leg: [4.7, 2.9, 3.1, 1.95] } }
  };
  const HEAD_R = 8.4; // 머리(모자 포함)를 바닥에 뉘었을 때 중심의 높이
  const STANCE = 28;  // 넓게 디딘 두 발 사이의 거리(옆모습에서 무릎을 넘길 때: roll)
  const PD = 85;      // 앞·뒷모습의 원근: 카메라 쪽으로 PD만큼 다가오면 두 배로 보인다(팔다리 굵기·손·발에만 쓴다)
  const RIG = {};
  for (const g of ['m', 'f']) {
    const B = BODY[g], s = B.s, L = {}; for (const k in BONE) L[k] = BONE[k] * s;
    // h = 그 관절이 바닥에 닿아 있을 때의 높이. 자세를 적을 때 y 자리에 이름으로 쓴다(성별마다 굵기가 달라서)
    //     옆으로 누운 앞모습: thigh = 아래쪽 고관절, side = 아래쪽 어깨
    RIG[g] = { g, f: g === 'f', s, L, B, K: LOOK[g], h: { ank: 3.4 * s, toe: 5.5 * s, knee: B.leg[1], shin: Math.max(B.leg[3], 2.2 * s), wrist: B.arm[3] + 0.25, elbow: B.arm[1] + 0.15, back: B.tor[4][1] + 0.1, hip: B.pv[1] + 0.1, thigh: B.fw.leg[0] + 0.2, side: B.slv[0] + 0.2, fknee: B.fw.leg[1], head: HEAD_R } };
  }

  /* ================================================================
     자세 표 쓰는 법  (운동 하나 = 표의 한 칸. 그 칸 안에 자세·중간 키·겹침 순서·소품·표시·단계·흔한 실수를 모두 적는다)

     ■ 좌표와 각도
       틀은 data.js와 같다: 200×130, 바닥 y = 120, 남자가 서면 키 100쯤. 여자 몸은 자동으로 0.955배(바닥 가운데 x = 100 기준).
       각도는 모두 '화면에서 그 뼈가 가리키는 방향'(도): 0 = 오른쪽, 90 = 위, 180 = 왼쪽, 270(-90) = 아래. 절대 방향이라
       바닥에 놓인 마디는 몸통이 움직여도 그대로 있다. A에서 B로 숫자를 그대로 잇기 때문에 170 → 190처럼 이어지게 적는다(-170이면 반대로 돈다).
       y 자리에 이름을 쓰면 '그 관절이 바닥에 닿는 높이': 'ank' 'toe' 'knee' 'shin' 'wrist' 'elbow' 'back' 'hip' 'head'
       (앞·뒷모습: 'thigh' = 옆으로 누운 아래쪽 고관절, 'side' = 아래쪽 어깨, 'fknee' = 무릎). 성별마다 굵기가 달라 숫자 대신 이름으로 적는다.
       'knee+3'처럼 더하면 그만큼 위(쿠션 두께).

     ■ 한 칸의 모양
       id: {
         view: 'side'(기본) | 'front' | 'back',   pitch: 0.2      // 앞·뒷모습에서 카메라가 내려다보는 정도(카메라 쪽 1만큼 = 화면 아래로 pitch)
         A: { … }, B: { … },                      // 시작 자세, 끝 자세. B에는 A와 달라지는 것만
         keys: [[t, { … }], …],                   // 중간 자세(곧게 가지 않는 동작). 그 시각의 A·B 사이 값에 덮어쓴다
         order: 'aF lF T lN H aN',                // 겹치는 순서(먼저 적은 것이 뒤). T 몸통, H 머리, a 팔, l 다리. 앞·뒷모습은 비우면 깊이 순
         alt: 1,                                  // 좌우를 번갈아 하는 동작: 홀수 번(k)에 반대쪽
         props: [['cushion', { at: 'k' }], …],    // 소품 (아래 '소품')
         marks: { arrow: …, glow: { … }, level: 1 },   // 표시 (아래 '표시'). 비우면 알아서
         steps: [[t, 설명 줄 번호, 부위], …],      // 단계별 보기: 멈출 곳과 번호 점을 찍을 부위(아래 '부위 적는 법')
         bad: [{ key, text, fix, pose: { … }, from: 1, red: 부위, x: 부위 }, …],   // 흔한 실수(2개까지). pose = 끝 자세(from: 0이면 시작 자세)에 덮어쓸 것
         normal: { … }, hard: { … }               // data.js에서 그 난이도가 '변형 동작'일 때만. 위와 같은 키를 적으면 기본 칸에 덮어쓴다(A·B는 합쳐진다)
       }

     ■ 옆모습 자세 (view 없음)  오른쪽을 바라보는 옆모습이 기준
       sp: [골반, 허리, 등, 목, 머리]  고관절→허리띠, 허리띠→갈비 아래, 갈비 아래→목 밑, 목 밑→뒤통수 밑, 뒤통수 밑→머리 중심
       sh: [앞, 위]                    어깨 관절을 가슴에서 내민 만큼(등을 말면 앞으로, 가슴을 열면 뒤로)
       hip: [x, y]                     고관절 자리. 또는
       pin: [관절, x, y]               그 관절을 그 자리에 고정(몸 전체를 옮겨 맞춘다). 관절: hip w r c s e wr k an
       aN·aF: 가까운·먼 팔            [위팔, 아래팔, 손] 각도, 또는 { to: [x, y](손목), bend, hand } → 두 마디 IK
                                       reach: 1 = 곧게 편 팔로 바닥을 짚는다(어깨뼈가 움직여 길이를 맞춘다), flat: 1 = 손바닥을 바닥에
                                       각도로 적으면서 다른 것도 정하려면 { a: [각도…], hand, z }. z: [첫 마디, 둘째 마디] = 카메라 쪽을 향해
                                       짧아 보이는 비율(옆에서 본 '팔꿈치를 벌려 머리 뒤에 둔 손'). 동작 내내 같은 값
       lN·lF: 가까운·먼 다리          [허벅지, 정강이, 발, 발가락] 각도, 또는 { to: [x, y](발목), bend, foot, toe } → 두 마디 IK
       손·발 각도를 비우면 아래팔·정강이를 따른다(발은 정강이와 직각). 적으려면 A에도 적는다(B에만 적으면 튄다).
       aF·lF를 비우면 가까운 쪽을 따라 한다(IK 다리는 조금 앞에).

     ■ 앞모습·뒷모습 자세 (view: 'front' | 'back')  몸을 3차원으로 풀어 화면에 눕힌다. 뼈 길이는 3차원에서 그대로이고,
       카메라 쪽을 향한 마디는 그만큼 짧아 보인다. 팔다리 이름은 '서 있을 때 화면에서 보이는 쪽': aR·lR = 화면 오른쪽, aL·lL = 화면 왼쪽.
       옆으로 누우면(sp를 모두 180쯤: 머리가 왼쪽) R이 위쪽 팔다리, L이 바닥 쪽 팔다리다.
       sp: [골반, 허리, 등, 목, 머리]  90 = 곧게 선 것. 옆으로 기울이면 91, 85처럼. 어깨선·골반선은 그 마디와 직각이라 함께 기운다
       hip: [x, y] = 두 고관절의 가운데.  pin: [관절, x, y]  관절: hip h1 h2(오른쪽·왼쪽 고관절) w r c s s2 e wr k an …
       tw·ptw: 어깨·골반을 척추 둘레로 돌린 각도(+면 화면 오른쪽이 카메라 쪽으로). lean: 몸통을 카메라 쪽으로 숙인 각도
       yaw: 몸 전체를 세로축 둘레로 돌려 비스듬히 본다(+면 화면 오른쪽을 바라본다). 카메라 쪽으로 미는 동작이 옆으로 펼쳐져 보인다. 좌표는 돌리기 전의 것으로 적는다
       face: [돌림 -1~1, 숙임 0~1]     앞모습 머리의 고개
       aR·aL·lR·lL: [첫 마디, 둘째 마디, 손·발] 화면 각도. 깊이를 주려면 { a: [...], d: [첫 마디, 둘째 마디] }: d = 카메라 쪽으로 기운 각도
                    (+ 카메라 쪽, - 반대쪽. 90이면 점으로 보인다). 또는 { to: [x, y, z], pole } → 3차원 두 마디 IK:
                    z = 카메라 쪽 거리, pole = 무릎·팔꿈치가 가는 쪽(0 = 위(곧게 선 다리는 카메라 쪽), 90 = 화면 오른쪽, -90 = 왼쪽, 180 = 아래·뒤)
                    B에는 { pole: -93 }처럼 달라지는 것만 적어도 된다. 발 각도를 비우면 발끝이 카메라 쪽(뒷모습은 뒤꿈치)인 신발, 숫자면 옆에서 본 신발
       aL·lL을 비우면 aR·lR의 거울상(가운데 x = mx, 기본 100).

     ■ 부위 적는 법 (steps·bad·marks에서)
       'k' 같은 관절 이름 / 'hip+k' = 두 관절의 가운데 / ['k', dx, dy] = 거기서 틀 단위로 옮긴 곳(번호 점을 몸 옆에 둘 때)
       관절 이름: hip w r c nb hd(척추) · s e wr / s2 e2 wr2(가까운·먼 팔) · k an / k2 an2(다리) · h1 h2(앞·뒷모습의 고관절)

     ■ 표시 (live에서만. marks를 비우면: 가장 많이 움직이는 관절의 길에 화살표, data.js의 mus대로 빛, 목적이 골반인 운동에 수평선)
       arrow: 'k' | ['hip', 'c'] | { j: 'wr', off: 8, side: -1, ahead: 0 }   그 관절이 지나는 길을 옆으로 off만큼 띄워 그린다(2개까지, side: -1 = 반대편).
                                                                     ahead = 움직이는 방향으로 앞세운 만큼(음수면 뒤에서 미는 자리). 몸에 가리지 않는 빈 곳에 놓는다
                                                                     span: [0.5, 1] = 그 시각 사이에 지나는 길만 그린다(여러 단계로 움직이는 동작)
              { j: 'hip', turn: 80, from: 200, r: 10 }               제자리에서 도는 움직임: 그 관절을 중심으로 from도에서 turn도만큼 도는 화살표
              0                                                      화살표 없음. (카메라 쪽으로 미는 동작은 화살표 대신 yaw로 몸을 비스듬히 돌려 옆으로 펼쳐 보인다)
       glow: { hipflex: 'N' | 'F' | 'R' | 'L' | 'B' | 부위 | 0 }     그 부위의 빛을 어느 쪽 팔다리에 둘지(N·R = 가까운·오른쪽, F·L = 먼·왼쪽, B = 양쪽), 또는 어디에(부위), 0이면 끔
       level: 1 | 0                                                  골반 수평선을 켜고 끔

     ■ 소품 (모두 매트 위에 더 그린다)
       ['wall', { x, side: 1 | -1 }]            x에 벽. side = 벽이 있는 쪽(1 오른쪽)
       ['cushion', { at: 'k', w: 18, h: 3 }]    시작 자세에서 그 관절 밑에 쿠션. 그 관절의 y는 'knee+3'처럼 두께만큼 올려 적는다
       ['band', { from: [x, y], to: 'wr', hold: ['aN', 'aF'] }]   고정한 곳(고리)에서 그 관절까지 밴드. hold = 밴드 위에 다시 그릴 손
       ['stick', { a: 'wr', b: 'wr2' | [x, y], ext: [앞, 뒤], club: 1, hold: [...] }]   막대(club: 1이면 골프채: 그립과 헤드)
     ================================================================ */

  /* ----------------------------------------------------------------
     운동 하나를 넣는 순서
       1) data.js에서 그 운동의 cues·view·mus와 난이도 변형(이름이 바뀌는 normal·hard가 있는지)을 읽는다.
       2) 아래 네 구역 가운데 제 구역에 칸을 하나 만든다(다른 구역과 구역 밖의 엔진은 건드리지 않는다).
       3) A(시작)·B(끝)를 적는다. 바닥에 닿은 끝은 pin이나 IK(to)로 고정하고, 공중에서 도는 팔다리는 각도로 적는다.
       4) tests/pose-lab.html?ids=<id>&g=m,f&t=0,0.25,0.5,0.75,1&marks=0 으로 보며 고친다(파일을 고치기 전에 custom=<JSON>으로 먼저 볼 수도 있다).
       5) steps 3개(설명 줄마다 멈출 t와 번호 점 자리) · bad 1~2개(coach.js에 같은 실수의 이름이 있으면 그 이름) · 필요하면 marks·props를 적는다.
       6) ?mode=teach&ids=<id>&g=m,f&w=300 과 ?mode=bad, ?kind=thumb&w=86 으로 보고, node tests/pose.test.js 를 돌린다.
     ---------------------------------------------------------------- */

  /* ##################################################################
     ##  SUPINE — 누운 동작 (등을 대고 눕는다: ppt · breath9090 · bridge · reverseCrunch · deadbug · hipIR)
     ##  이 구역 안에서만 고친다. 다른 구역과 구역 밖의 엔진은 건드리지 않는다.
     ################################################################## */
  // 모두 머리가 왼쪽·발이 오른쪽, 얼굴은 천장. 바닥에 닿는 곳은 이름으로 적는다: 엉덩이 'hip', 등 위쪽 'back', 발목 'ank'
  //   골반 기울기 = sp의 첫 값: 180쯤이 바닥과 나란함, 작아지면(166) 허리가 뜨고(전방경사), 커지면(192) 허리가 바닥에 붙는다(후방경사)
  //   허리를 보여 줘야 하는 동작(ppt · breath9090)은 팔이 허리를 가리지 않게 손을 배·갈비뼈에 얹는다(팔꿈치가 옆으로 벌어져 짧아 보이는 팔: z)
  //   옆모습의 IK 팔다리에 쓰는 roll(이 구역에서 엔진에 더한 것): lN: { to: [x, y], roll: 0 } → B에 { roll: 62 }.
  //     발(손)과 뿌리는 제자리에 두고 무릎(팔꿈치)만 카메라 쪽이나 반대쪽으로 그 각도만큼 넘긴다. 화면에서는 무릎이 낮아지고 다리가 짧아 보인다(3차원 길이는 그대로)
  //     두 다리가 모두 IK이고 반대쪽 발을 화면에서 띄워 적었으면(넓게 디딘 발: 먼 발을 옆으로 12·위로 2.4), 넘어가는 무릎이 그 발 쪽으로 기운다(+ = 안쪽, - = 바깥쪽)
  const SUPINE = {
    // 골반 후방경사 드릴: 무릎을 세우고 누워, 허리 밑이 떠 있는 것(A)에서 골반을 말아 허리를 바닥에 붙인다(B). 엉덩이는 바닥에 그대로
    // 허리 밑 공간과 허리띠가 보이도록 손은 갈비뼈 아래(배)에 얹는다: 팔꿈치는 옆으로 벌어져 바닥에 닿으므로 옆에서 보면 팔이 짧다(z)
    ppt: {
      A: { pin: ['hip', 102, 'hip'], sp: [166, 179, 193.2, 150, 175], aN: { a: [-26.8, 92, 20], z: [0.62, 0.62] }, lN: { to: [136, 'ank'], foot: 0 } },
      B: { sp: [192, 180, 178.2, 150, 175], aN: { a: [-21.6, 80, 14] } },
      marks: { arrow: { j: 'w', turn: 70, from: 55, r: 13 }, level: 1 },
      steps: [[0, 0, ['w+r', 2, 11]], [1, 1, ['w', 1, -14]], [1, 2, ['hip', 5, 10]]],
      bad: [{ key: 'hipLift', text: '엉덩이가 떴어요', fix: '엉덩이는 바닥에 두고 골반만 말아요', pose: { pin: ['hip', 101, 'hip+6'], sp: [200, 196, 191.6, 150, 175], aN: { a: [-24, 96, 20] } }, red: 'hip', x: ['hip', 2, -14] }],
      // 골반 말고 한 발 떼기: 허리를 바닥에 붙인 채(시작부터 골반을 만 자세) 가까운 발을 떼어 무릎·고관절 90도까지. 번갈아 하므로 홀수 번에는 먼 발
      hard: { alt: 1, A: { sp: [192, 180, 178.2, 150, 175], aN: { a: [-21.6, 80, 14], z: [0.62, 0.62] }, lN: [41.06, 306.52, 0], lF: { to: [139.4, 'ank'], foot: 0 } }, B: { lN: [90, 360, 85] },
        marks: { glow: { glute: 0 }, level: 0 },
        steps: [[0, 0, ['w', 1, -14]], [1, 1, ['k', 8, -7]], [0.3, 2, ['an', 9, -5]]],
        bad: [{ key: 'arch', text: '허리가 떴어요', fix: '발을 조금만 떼고 허리를 바닥에 눌러요', pose: { sp: [164, 178, 194.5, 150, 175], aN: { a: [-27, 94, 20] } }, red: 'w', x: ['w', 1, -14] }] }
    },
    // 90/90 벽 호흡: 발바닥을 벽에 대고 무릎·고관절 90도. 마신 자세(A: 갈비뼈가 들리고 허리가 뜸)에서 길게 내쉬며 갈비뼈를 내리고 골반을 만다(B). 손은 갈비뼈에
    breath9090: {
      A: { pin: ['hip', 101, 'hip'], sp: [172, 176, 192, 150, 175], aN: { a: [-26.8, 96, 20], z: [0.62, 0.62] }, lN: { to: [126.2, 87.7], foot: 90 }, lF: { to: [126.2, 85.9], foot: 90 } },
      B: { sp: [192, 180, 178.2, 150, 175], aN: { a: [-21.6, 86, 14] }, lN: { to: [126.2, 88.9] }, lF: { to: [126.2, 87.1] } },
      props: [['wall', { x: 129.6, side: 1 }]],
      marks: { arrow: [{ j: 'an', off: 6 }, { j: 'r', off: 0, ahead: -9 }], level: 1 },
      steps: [[0, 0, ['k', -9, -6]], [1, 1, ['an', -6, 11]], [1, 2, ['r', -2, -14]]],
      bad: [{ key: 'arch', text: '갈비뼈가 들렸어요', fix: '숨을 끝까지 내쉬며 갈비뼈를 내려요', pose: { sp: [162, 174, 199, 150, 175], aN: { a: [-30, 100, 20] } }, red: 'r', x: ['r', 0, -15] }]
    },
    // 글루트 브릿지: 어깨는 바닥에 둔 채 엉덩이를 들어 어깨-골반-무릎이 한 줄. 발은 제자리(IK), 머리와 팔은 바닥에 그대로
    // 뒤꿈치로 민다는 것이 보이게, 올라가면서 발끝이 살짝 들린다(발목은 제자리에서 7도)
    bridge: {
      A: { pin: ['c', 76, 'back'], sp: [188.5, 182.5, 179.5, 150, 175], aN: [-13.6, -1.3, 0], lN: { to: [128, 'ank'], foot: 0 } },
      B: { sp: [209, 206, 199, 150, 175], aN: [-17.4, -1.3, 0], lN: { foot: 7 } },
      marks: { arrow: { j: 'w', off: 0, ahead: 10 } },
      steps: [[0, 0, ['an', 9, -7]], [0.5, 1, ['hip', -2, 10]], [1, 2, ['w', -4, -11]]],
      bad: [
        { key: 'arch', text: '허리가 꺾였어요', fix: '갈비뼈를 내리고 엉덩이 힘으로만 들어요', pose: { sp: [230, 233, 212, 150, 175] }, red: 'w', x: ['w', -5, -12] },
        { key: 'hipUp', text: '엉덩이가 덜 올라왔어요', fix: '엉덩이를 조여 무릎까지 한 줄로 들어요', pose: { sp: [199, 194, 189, 150, 175], aN: [-15.4, -1.3, 0] }, red: 'hip', x: ['hip', -2, -13] }
      ],
      // 한 발 브릿지: 먼 쪽 다리를 펴서 두 허벅지를 나란히 둔 채 든다. 번갈아 하므로 홀수 번에는 가까운 다리를 편다
      hard: { alt: 1, A: { lF: [50.8, 50.8] }, B: { lF: [26.5, 26.5] },
        steps: [[0, 0, ['k2', 6, -8]], [0.5, 1, ['an', 9, -7]], [1, 2, ['w', -4, -11]]],
        bad: [
          { key: 'arch', text: '허리가 꺾였어요', fix: '갈비뼈를 내리고 엉덩이 힘으로만 들어요', pose: { sp: [230, 233, 212, 150, 175], lF: [7.3, 7.3] }, red: 'w', x: ['w', -5, -12] },
          { key: 'hipUp', text: '엉덩이가 덜 올라왔어요', fix: '엉덩이를 조여 무릎까지 한 줄로 들어요', pose: { sp: [199, 194, 189, 150, 175], aN: [-15.4, -1.3, 0], lF: [38.5, 38.5] }, red: 'hip', x: ['hip', -2, -13] }
        ] }
    },
    // 슬로우 리버스 크런치: 무릎·고관절 90도로 든 자세(A)에서 골반을 말아 엉덩이를 살짝 뗀다(B). 다리는 골반과 한 덩어리로 돈다(무릎 각도 그대로). 팔은 바닥을 누른다
    reverseCrunch: {
      A: { pin: ['c', 76, 'back'], sp: [188.5, 182.5, 179.5, 150, 175], aN: [-13.6, -1.3, 0], lN: [90, 0, 85], lF: [93, 3, 88] },
      B: { sp: [208, 195, 183, 150, 175], aN: [-14.4, -1.3, 0], lN: [112, 22, 107], lF: [115, 25, 110] },
      marks: { arrow: [{ j: 'an' }, { j: 'hip', off: 9 }] },
      steps: [[0, 0, ['k', 8, -6]], [1, 1, ['hip', 7, 9]], [0.4, 2, ['an', 9, 3]]],
      bad: [
        { key: 'arch', from: 0, text: '내릴 때 허리가 떠요', fix: '허리를 바닥에 붙이고 발은 덜 내려요', pose: { sp: [168, 177, 193, 150, 175], lN: [50, -35, 55], lF: [53, -32, 58] }, red: 'w', x: ['w', 0, -13] },
        { key: 'swing', text: '반동으로 다리를 던져요', fix: '천천히, 아랫배 힘으로만 말아 올려요', pose: { sp: [236, 214, 192, 150, 175], aN: [-17, -1.3, 0], lN: [152, 62, 150], lF: [155, 65, 153] }, red: 'k', x: ['k', 2, -12] }
      ]
    },
    // 데드버그: 팔은 천장으로, 무릎·고관절 90도(A). 허리를 바닥에 붙인 채 먼 팔을 머리 위로, 가까운 다리를 바닥 바로 위까지 뻗는다(B). 홀수 번에는 반대쪽
    deadbug: {
      alt: 1, order: 'aF lF T lN aN H',
      A: { pin: ['c', 76, 'back'], sp: [190, 181.5, 179.3, 150, 175], aN: [88, 88, 88], aF: [93, 93, 93], lN: [90, 0, 85], lF: [93, 3, 88] },
      B: { aF: [172, 174, 176], lN: [2, 1, 80] },
      marks: { arrow: [{ j: 'an' }, { j: 'wr2' }] },
      steps: [[0, 0, ['w', -2, 12]], [1, 1, ['k', 0, -11]], [1, 2, ['w+r', 0, -14]]],
      bad: [{ key: 'arch', text: '허리가 떴어요', fix: '덜 뻗고 허리를 바닥에 눌러요', pose: { sp: [166, 177, 194.5, 150, 175], lN: [-2, -3, 80] }, red: 'w', x: ['w', 0, -14] }]
    },
    // 누워서 고관절 내회전(와이퍼): 무릎을 세우고 발을 넓게 디딘 채, 가까운 무릎을 안쪽(카메라 반대쪽)으로 넘긴다. 발과 골반은 제자리
    // 옆에서 보면 무릎이 낮아지고 다리가 짧아 보인다(roll = 무릎이 넘어간 각도). 홀수 번에는 먼 무릎이 카메라 쪽으로 넘어와 가까운 다리 밑으로 보인다
    hipIR: {
      alt: 1,
      A: { pin: ['hip', 102, 'hip'], sp: [188.5, 182.5, 178.4, 150, 175], aN: [-13.6, -1.3, 0], lN: { to: [130, 'ank'], foot: 0, roll: 0 }, lF: { to: [142, 'ank+2.4'], foot: 0, roll: 0 } },
      B: { lN: { roll: 62 } },
      marks: { arrow: { j: 'k', off: 7 }, glow: { glute: ['hip', 0, -1.5], hipflex: 0 } },
      steps: [[0, 0, ['an', 10, -6]], [1, 1, ['k', 5, -10]], [1, 2, ['hip', -4, -13]]],
      bad: [{ key: 'rotate', text: '골반이 따라 돌아가요', fix: '골반은 바닥에 붙이고 무릎만 넘겨요', pose: { pin: ['hip', 102, 'hip+3.5'], sp: [196, 190, 185.8, 150, 175], lN: { roll: 80 } }, red: 'hip', x: ['hip', -2, -13] }]
    }
  };
  /* ## SUPINE 끝 ##################################################### */

  /* ##################################################################
     ##  QUADPRONE — 네발·엎드린 동작 (catCow · birdDog · bear · plank · proneY · rockback · tRot · child)
     ##  이 구역 안에서만 고친다.
     ################################################################## */
  const QUADPRONE = {
    // 캣카우: A = 등을 둥글게 말고 골반 말기(고개 숙임), B = 가슴을 앞으로 열기(등 전체가 고르게, 고개는 앞). 무릎과 손은 제자리
    catCow: {
      A: { pin: ['k', 97.8, 'knee'], sp: [62, 32, -11, -24, -36], aN: { to: [119.5, 'wrist'], hand: 0, flat: 1, reach: 1 }, lN: [270, 181.5, 180] },
      B: { sp: [-4, 6, 28, 42, 60] },
      marks: { arrow: { j: 'r', off: 0, ahead: -10 } },
      steps: [[0, 0, ['r', -3, -11]], [1, 1, ['c', 8, 9]], [1, 2, ['r', -2, -11]]],
      bad: [{ key: 'arch', text: '허리만 꺾였어요', fix: '가슴까지 등 전체를 고르게 움직여요', pose: { sp: [-24, -8, 10, 44, 66] }, red: 'w', x: ['w', 0, -11] }]
    },
    // 플랭크(골반 말기): A = 허리가 살짝 꺾인 보통 플랭크, B = 엉덩이를 조여 골반을 만 플랭크. 발끝은 제자리, 팔꿈치는 어깨 아래
    plank: {
      A: { pin: ['an', 58, 'toe'], sp: [1, 10, 21, 13, 21], sh: [-0.4, 0], aN: { to: [146.6, 'wrist'], hand: 0, flat: 1 }, aF: { to: [149, 'wrist'], hand: 0, flat: 1 }, lN: [191.2, 191.2, 300, 58] },
      B: { sp: [21, 14, 8, 10, 18], sh: [0.6, 0] },
      marks: { arrow: { j: 'hip', turn: 85, from: 150, r: 10.5 } },
      steps: [[0, 0, ['e', -9, -4]], [1, 1, ['hip', -2, -11]], [1, 2, ['r', 3, 10]]],
      bad: [
        { key: 'sag', text: '엉덩이가 처졌어요', fix: '엉덩이를 조이고 골반을 말아요', pose: { sp: [-6, 10, 34, 22, 30], lN: [188.5, 188.5, 300, 58] }, red: 'w', x: ['w', 0, -11] },
        { key: 'pike', text: '엉덩이가 너무 높아요', fix: '머리부터 발끝까지 한 줄로 내려요', pose: { sp: [-2, -5, -8, 8, 16], lN: [200, 200, 304, 58] }, red: 'hip', x: ['hip', 0, -12] }
      ],
      // 팔꿈치 멀리: 팔꿈치를 어깨보다 한 뼘 앞에. 어깨가 낮아지고 몸이 바닥과 더 나란해진다(지렛대가 길어짐)
      hard: { A: { sp: [-3, 6, 17, 22, 32], aN: { to: [158, 'wrist'], hand: 0, flat: 1 }, aF: { to: [160.4, 'wrist'], hand: 0, flat: 1 }, lN: [188, 188, 297, 58] }, B: { sp: [17, 10, 4, 19, 29] },
        bad: [
          { key: 'sag', text: '엉덩이가 처졌어요', fix: '엉덩이를 조이고 골반을 말아요', pose: { sp: [-10, 6, 35, 26, 34], lN: [186.4, 186.4, 297, 58] }, red: 'w', x: ['w', 0, -11] },
          { key: 'pike', text: '엉덩이가 너무 높아요', fix: '머리부터 발끝까지 한 줄로 내려요', pose: { sp: [-8, -13, -17, 12, 22], lN: [196, 196, 302, 58] }, red: 'hip', x: ['hip', 0, -12] }
        ] }
    }
  };
  /* ## QUADPRONE 끝 ################################################## */

  /* ##################################################################
     ##  KNEELSTAND — 무릎 꿇거나 선 동작, 옆모습 (hipFlexor · wgs · splitSquat · hinge · sldl · wallSit · wrist)
     ##  이 구역 안에서만 고친다.
     ################################################################## */
  const KNEELSTAND = {
    // 하프닐링 고관절 굴곡근 스트레치: 가까운 다리로 무릎을 꿇고(쿠션) 먼 다리는 앞에 90도. 골반을 말며 앞으로 밀고(0.5), 꿇은 쪽 팔을 위로(1)
    hipFlexor: {
      A: { pin: ['k', 80, 'knee+3'], sp: [88, 91, 89, 80, 90], aN: [266, 278], aF: [292, 318], lN: [270, 188, 180], lF: { to: [106, 'ank'], foot: 0 } },
      B: { sp: [99, 94, 90, 82, 92], aN: [456, 448], lN: [261, 188, 180] },
      keys: [[0.5, { sp: [99, 94, 89, 80, 90], aN: [266, 278], lN: [261, 188, 180] }]],
      props: [['cushion', { at: 'k' }]],
      marks: { arrow: [{ j: 'wr', span: [0.62, 1], off: 5 }, { j: 'hip', turn: 66, from: 150, r: 11.5 }], glow: { hipflex: 'N', quad: 'N', glute: 0 } },
      steps: [[0, 0, ['k', -10, -8]], [0.5, 1, ['hip', -12, -2]], [1, 2, ['e', 9, 0]]],
      bad: [
        { key: 'arch', text: '허리가 꺾였어요', fix: '엉덩이를 조여 골반을 말고 갈비뼈를 내려요', pose: { sp: [70, 96, 104, 92, 98], lN: [258, 188, 180] }, red: 'w', x: ['w', -11, -2] },
        { key: 'upright', text: '상체가 앞으로 숙여졌어요', fix: '가슴을 들어 상체를 세워요', pose: { sp: [74, 64, 58, 56, 66], aN: [300, 320] }, red: 'r', x: ['r', -10, -4] }
      ]
    },
    // 힙힌지: 엉덩이를 뒤로 밀며 등을 곧게 편 채 숙인다. 무릎은 살짝만, 정강이는 거의 수직. 발은 제자리(IK)
    hinge: {
      A: { hip: [97.6, 66.4], sp: [88, 91, 89, 80, 90], aN: [271, 281], lN: { to: [97, 'ank'], foot: 0 } },
      B: { hip: [89, 68], sp: [38, 34, 32, 30, 38], aN: [268, 274] },
      marks: { arrow: [{ j: 'hip', off: 1, ahead: 11 }, { j: 'c', off: 9 }] },
      steps: [[0.5, 0, ['hip', -12, 0]], [1, 1, ['r', -3, -11]], [0.25, 2, ['hip', -12, 2]]],
      bad: [
        { key: 'round', text: '등이 굽었어요', fix: '가슴을 펴고 등을 곧게 한 채 숙여요', pose: { hip: [92, 67], sp: [58, 32, 2, -18, -10] }, red: 'r', x: ['r', -4, -11] },
        { key: 'squat', text: '무릎이 너무 굽혀졌어요', fix: '무릎 말고 엉덩이를 뒤로 빼요', pose: { hip: [90, 82], sp: [66, 62, 60, 62, 72], aN: [275, 290] }, red: 'k', x: ['k', 11, -2] }
      ],
      // 손 머리 뒤: 팔꿈치를 옆으로 벌리므로 옆에서 보면 위팔이 짧게 보인다(z). 팔은 몸통과 함께 돈다
      hard: { A: { aN: { a: [100, 137, 115], z: [0.34, 0.55] } }, B: { aN: { a: [45, 82, 60] } },
        bad: [
          { key: 'round', text: '등이 굽었어요', fix: '팔꿈치를 벌리고 가슴을 편 채 숙여요', pose: { hip: [92, 67], sp: [58, 32, 2, -18, -10], aN: { a: [20, 57, 35] } }, red: 'r', x: ['r', -4, -11] },
          { key: 'squat', text: '무릎이 너무 굽혀졌어요', fix: '무릎 말고 엉덩이를 뒤로 빼요', pose: { hip: [90, 82], sp: [66, 62, 60, 62, 72], aN: { a: [78, 115, 93] } }, red: 'k', x: ['k', 11, -2] }
        ] }
    }
  };
  /* ## KNEELSTAND 끝 ################################################# */

  /* ##################################################################
     ##  FRONTSIDE — 앞·뒷모습, 옆으로 누운 동작, 앉은 동작 (pallof · singleLeg · sideAbd · hip9090 · sidePlank · clamshell · openBook · address)
     ##  이 구역 안에서만 고친다.
     ################################################################## */
  const FRONTSIDE = {
    // 팔로프 프레스: 카메라를 보고 서서, 옆(화면 왼쪽 벽의 고리)에 건 밴드를 가슴 앞에서 잡고 앞(카메라 쪽)으로 민다. 몸통은 그대로
    pallof: {
      view: 'front', pitch: 0.12, mx: 104,
      A: { hip: [104, 66.5], yaw: 30, face: [0.3, 0], aR: { to: [109.2, 47.5, 9], pole: 125 }, lR: { to: [113, 'ank', 0] } },
      B: { aR: { to: [109.2, 45.5, 30.5], pole: 140 } },
      props: [['wall', { x: 60, side: -1 }], ['band', { from: [60, 46.5], to: 'wr2', hold: ['aL', 'aR'] }]],
      marks: { arrow: { j: 'wr', off: 8.5 }, glow: { oblique: 'B', abs: 0 } },
      steps: [[0, 0, ['wr2', -14, -9]], [1, 1, ['r', 15, 0]], [1, 2, ['wr', 13, 4]]],
      bad: [
        { key: 'rotate', text: '몸통이 밴드 쪽으로 돌아가요', fix: '배에 힘을 주고 가슴이 정면을 보게 버텨요', pose: { tw: -48, sp: [90, 91, 93, 90, 90], aR: { to: [99, 46, 26], pole: 140 }, aL: { to: [90, 46, 21], pole: -140 }, face: [-0.4, 0] }, red: 'r+c', x: ['s', 9, -6] },
        { key: 'level', text: '어깨가 기울었어요', fix: '양 어깨를 수평으로 맞춰요', pose: { sp: [90, 85, 73, 83, 88] }, red: 's2', x: ['s2', -9, -7] }
      ],
      // 발 모으고: 지지 기반을 좁힌다. 무릎은 살짝 굽힌다
      hard: { A: { hip: [104, 66.9], lR: { to: [107.5, 'ank', 0] } } }
    },
    // 한발 밸런스: 카메라에 등을 보이고 선다. 화면 오른쪽 발을 들고 왼발로 선다(골반이 선 발 위로 조금 옮겨 간다). 골반선과 어깨선은 수평
    singleLeg: {
      view: 'back',
      A: { hip: [100, 66.3], aR: [283, 276], lR: [270, 270], lL: { to: [93.6, 'ank', 0] } },
      B: { hip: [97, 66.6], aR: [296, 284], lR: { a: [279, 266], d: [-50, 40] } },
      marks: { arrow: { j: 'an', off: 7 }, glow: { glute: 'L', abs: 0 }, level: 1 },
      steps: [[1, 0, ['an2', -11, -3]], [1, 1, ['h1', 13, 1]], [1, 2, ['s', 10, -5]]],
      bad: [
        { key: 'drop', text: '든 쪽 골반이 떨어졌어요', fix: '선 다리 엉덩이에 힘을 주고 골반을 수평으로 올려요', pose: { hip: [95, 67], sp: [72, 88, 99, 94, 90] }, red: 'h1', x: ['h1', 12, -3] },
        { key: 'lean', text: '상체가 옆으로 기울었어요', fix: '정수리를 위로 뽑아 어깨를 수평으로 맞춰요', pose: { sp: [92, 101, 106, 100, 96] }, red: 'c', x: ['s2', -9, -6] }
      ],
      // 발 뻗기: 한 발로 선 채 든 발을 앞(0.33) → 옆(0.66) → 뒤(1)로 천천히 뻗는다
      hard: { A: { hip: [97, 66.6], aR: [296, 284], lR: { a: [279, 266], d: [-50, 40] } }, B: { lR: { a: [268, 264], d: [38, 52] } },
        keys: [[0.33, { lR: { a: [274, 273], d: [-50, -44] } }], [0.66, { lR: { a: [303, 301], d: [0, 4] } }]],
        marks: { arrow: { j: 'an', span: [0.33, 1], off: 5 }, glow: { glute: 'L', abs: 0 }, level: 1 },
        steps: [[0, 0, ['an2', -11, -3]], [0.66, 1, ['an', 10, 2]], [0.66, 2, ['h1', 13, -2]]] }
    },
    // 옆으로 누워 다리 들기: 카메라를 보고 옆으로 눕는다(머리가 왼쪽). 아래 팔은 머리 밑에 길게, 위 손은 골반에. 아래 무릎은 살짝 굽히고 위 다리를 편 채 든다
    sideAbd: {
      view: 'front', pitch: 0.25,
      A: { pin: ['h2', 108, 'thigh'], sp: [180, 177.5, 173, 172, 170], aL: [182, 178, 180], aR: { a: [-4, -22], d: [-28, 30] }, lL: { a: [-1, 1], d: [34, -30] }, lR: [-8, -8] },
      B: { lR: { a: [27, 27], d: [-9, -9] } },
      order: 'aF lF T H lN aN',
      marks: { arrow: { j: 'an', off: 7 }, glow: { glute: 'R' } },
      steps: [[0, 0, ['k2', 0, 11]], [1, 1, ['an', 10, -3]], [1, 2, ['h1', 0, -11]]],
      bad: [
        { key: 'rollBack', text: '골반이 뒤로 넘어가요', fix: '배꼽이 정면을 보게 두고 다리는 살짝 뒤쪽으로 들어요', pose: { ptw: -42, tw: -20, lR: { a: [19, 17], d: [36, 30] } }, red: 'h1', x: ['h1', 0, -12] },
        { key: 'legHigh', text: '다리를 너무 높이 들었어요', fix: '허리가 꺾이지 않는 높이까지만 들어요', pose: { sp: [168, 180, 178, 174, 170], lR: { a: [56, 56], d: [-4, -4] } }, red: 'w', x: ['w', 0, -13] }
      ]
    },
    // 90/90 고관절 전환: 카메라를 보고 앉아 두 무릎을 한쪽으로 눕힌 것이 A, 반대쪽이 B(한 바퀴에 두 번 센다). 발은 제자리에서 돌고 무릎이 와이퍼처럼 넘어간다
    hip9090: {
      view: 'front', pitch: 0.42,
      A: { hip: [100, 'hip'], sp: [90, 90, 90, 90, 90], lean: -6, aR: { to: [117, 'wrist', -13], pole: 150, flat: 1, hand: 0 }, lR: { to: [119, 'ank', 33], pole: 93 }, lL: { to: [81, 'ank', 33], pole: 93 } },
      B: { lR: { pole: -93 }, lL: { pole: -93 } },
      marks: { arrow: [{ j: 'k', off: 5 }], glow: { glute: 'B', hipflex: 0 } },
      steps: [[0, 0, ['k', 9, -9]], [0.5, 1, ['c', 14, 4]], [1, 2, ['wr', 10, -6]]],
      bad: [{ key: 'upright', text: '상체가 넘어가요', fix: '정수리를 위로 뽑아 상체를 세워요', pose: { sp: [76, 70, 66, 74, 80], lean: -16 }, red: 'r', x: ['c', 12, -4] }],
      // 손 떼고: 두 손을 가슴 앞에 모으고 넘긴다
      hard: { A: { lean: 0, aR: { to: [102, 93, 9], pole: 118 } } , B: {},
        steps: [[0, 0, ['wr', 12, -3]], [0.5, 1, ['c', 14, 2]], [1, 2, ['k2', -9, -9]]] }
    }
  };
  /* ## FRONTSIDE 끝 ################################################## */

  const POSES = Object.assign({}, SUPINE, QUADPRONE, KNEELSTAND, FRONTSIDE);

  /* ================================================================
     자세 풀기: 표 → 숫자 줄(v) → 관절 자리
     v = [자리 x·y, 척추 5, 어깨 2, 팔다리 4개 × 4칸, 팔다리 4개 × 깊이 2칸, 어깨 돌림·골반 돌림·숙임, 고개 돌림·숙임, 몸 돌림(yaw)]
     팔다리 4칸: 각도로 적었으면 [첫 마디, 둘째 마디, 손·발, 발가락], IK면 [목표 x, y, 손·발, 발가락]
     깊이 2칸(앞·뒷모습만): 각도로 적었으면 [첫 마디, 둘째 마디가 카메라 쪽으로 기운 각도], IK면 [목표 z, pole]
     ================================================================ */
  const NV = 39, LIMB = { aN: 9, aF: 13, lN: 17, lF: 21 }, DEP = { aN: 25, aF: 27, lN: 29, lF: 31 }, FAR = { aN: 'aF', lN: 'lF' }, SCAL = { tw: 33, ptw: 34, lean: 35, yaw: 38 };
  const ALIAS = { aR: 'aN', aL: 'aF', lR: 'lN', lL: 'lF' }; // 앞·뒷모습의 오른쪽·왼쪽은 옆모습의 가까운·먼 쪽과 같은 칸을 쓴다
  const PTS = ['hip', 'w', 'r', 'c', 'nb', 'hd', 's', 's2', 'h1', 'h2', 'e', 'wr', 'e2', 'wr2', 'k', 'an', 'k2', 'an2'];
  const alias = s => { if (!s) return {}; let o = s; for (const k in ALIAS) if (s[k] != null) { if (o === s) o = Object.assign({}, s); o[ALIAS[k]] = s[k]; } return o; };
  const hOf = (R, y) => { const m = /^([a-z]+)([+-][\d.]+)?$/.exec(y); return FLOOR - ((m && R.h[m[1]]) || 0) - (m && m[2] ? +m[2] : 0); };
  const posOf = (R, p) => [CX + (p[0] - CX) * R.s, typeof p[1] === 'string' ? hOf(R, p[1]) : FLOOR + (p[1] - FLOOR) * R.s];
  // 앞·뒷모습에서 한쪽만 적은 팔다리의 거울상
  const mirror = (o, mx) => (Array.isArray(o) ? o.map((a, i) => (i < 3 && a != null ? 180 - a : a))
    : Object.assign({}, o, { a: o.a && mirror(o.a), to: o.to && [2 * mx - o.to[0], o.to[1], o.to[2]], pole: o.pole == null ? o.pole : -o.pole, hand: o.hand == null ? o.hand : 180 - o.hand, foot: o.foot == null ? o.foot : 180 - o.foot }));
  // 자세 한 장(src)을 v에 덮어쓴다. st = 그 동작에서 바뀌지 않는 것(고정 관절, IK 여부, 굽는 쪽, 손 모양)
  function put(R, st, v, src, first) {
    src = alias(src);
    if (src.hip) { const p = posOf(R, src.hip); v[0] = p[0]; v[1] = p[1]; if (first) st.pin = null; }
    if (src.pin) { const p = posOf(R, [src.pin[1], src.pin[2]]); v[0] = p[0]; v[1] = p[1]; if (first) st.pin = src.pin[0]; }
    if (src.sp) for (let i = 0; i < 5; i++) if (src.sp[i] != null) v[2 + i] = src.sp[i];
    if (src.sh) { v[7] = src.sh[0] * R.s; v[8] = src.sh[1] * R.s; }
    for (const k in SCAL) if (src[k] != null) v[SCAL[k]] = src[k];
    if (src.face) { v[36] = src.face[0] || 0; v[37] = src.face[1] || 0; }
    const limb = (name, o, dx) => {
      const b = LIMB[name], e = DEP[name], arr = Array.isArray(o) ? o : o.a, arm = name[0] === 'a';
      if (first) {
        st.ik[name] = !arr && !!o.to; st.bend[name] = o.bend || (arm ? 1 : -1); st.flat[name] = o.flat; st.reach[name] = !arr && !!o.reach; st.z[name] = o.z || null;
        if (st.ik[name] && st.front) v[e + 1] = arm === st.back ? 0 : 180; // pole 기본값: 앞모습의 무릎은 카메라 쪽·팔꿈치는 뒤로, 뒷모습은 반대
      }
      if (arr) for (let i = 0; i < 4; i++) if (arr[i] != null) v[b + i] = arr[i];
      if (o.d) { v[e] = o.d[0]; v[e + 1] = o.d[1]; }
      if (o.to) { const p = posOf(R, o.to); v[b] = p[0] + dx * R.s; v[b + 1] = p[1]; if (st.front) v[e] = (o.to[2] || 0) * R.s; }
      if (o.pole != null && st.front) v[e + 1] = o.pole;
      if (o.roll != null && !st.front) v[e + 1] = o.roll; // 옆모습의 IK 팔다리: 무릎·팔꿈치가 카메라 쪽(또는 반대쪽)으로 넘어간 각도
      const end = arm ? o.hand : o.foot; if (end != null) v[b + 2] = end; if (o.toe != null) v[b + 3] = o.toe;
    };
    for (const n in FAR) {
      const f = FAR[n];
      if (first) st.auto[f] = !src[f];
      if (src[n]) { limb(n, src[n], 0); if (st.auto[f]) limb(f, st.front ? mirror(src[n], st.mx) : src[n], st.front ? 0 : n === 'lN' ? 3.4 : 2); }
      if (src[f]) limb(f, src[f], 0);
    }
    return v;
  }
  // 동작 하나를 그 성별의 몸에 맞춰 풀어 둔다: 키(시각 t, 숫자 줄 v) 목록과 바뀌지 않는 것들
  // over = 흔한 실수 자세: 끝 자세(from이 0이면 시작 자세)에 덮어쓴 한 장으로 멈춰 있는 동작을 만든다
  function compile(P, g, over, from) {
    const R = RIG[g], fr = P.view === 'front' || P.view === 'back';
    const st = { pin: null, ik: {}, bend: {}, flat: {}, reach: {}, z: {}, auto: {}, front: fr, back: P.view === 'back', pitch: fr ? (P.pitch == null ? 0.2 : +P.pitch) : 0, mx: P.mx == null ? CX : P.mx }, v0 = new Array(NV).fill(0);
    v0[0] = CX; v0[1] = FLOOR - 53.8 * R.s; (fr ? [90, 90, 90, 90, 90] : [88, 91, 89, 80, 90]).forEach((a, i) => { v0[2 + i] = a; });
    for (const n in LIMB) { v0[LIMB[n]] = 270; v0[LIMB[n] + 1] = 270; v0[LIMB[n] + 2] = NaN; }
    const A = put(R, st, v0, P.A || {}, true), B = put(R, st, A.slice(), P.B || {}, false);
    let keys = [{ t: 0, v: A }];
    for (const [t, src] of (P.keys || []).slice().sort((a, b) => a[0] - b[0])) if (t > 0 && t < 1) keys.push({ t, v: put(R, st, A.map((a, i) => lerp(a, B[i], t)), src, false) });
    keys.push({ t: 1, v: B });
    if (over) { const v = put(R, st, (from === 0 ? A : B).slice(), over, false); keys = [{ t: 0, v }, { t: 1, v }]; }
    const order = P.order ? P.order.split(' ').map(k => ALIAS[k] || k) : fr ? null : 'aF lF T lN H aN'.split(' ');
    return { R, st, keys, order, alt: !!P.alt, P };
  }
  // 키 사이를 잇는다. 키가 둘이면 곧게, 셋 이상이면 키를 지날 때 빠르기가 끊기지 않는 3차 곡선(방향이 바뀌는 키에서는 멈췄다 간다)
  function vecAt(keys, t, out) {
    const n = keys.length;
    if (n === 2 || t <= 0 || t >= 1) { const a = keys[0].v, b = keys[n - 1].v; for (let i = 0; i < NV; i++) out[i] = t <= 0 ? a[i] : t >= 1 ? b[i] : a[i] + (b[i] - a[i]) * t; return out; }
    let j = 0; while (j < n - 2 && t > keys[j + 1].t) j++;
    const K0 = keys[j - 1], K1 = keys[j], K2 = keys[j + 1], K3 = keys[j + 2], d1 = K2.t - K1.t || 1, d0 = K0 ? K1.t - K0.t || 1 : 0, d2 = K3 ? K3.t - K2.t || 1 : 0;
    const u = (t - K1.t) / d1, u2 = u * u, u3 = u2 * u, h1 = 2 * u3 - 3 * u2 + 1, h2 = u3 - 2 * u2 + u, h3 = 3 * u2 - 2 * u3, h4 = u3 - u2;
    for (let i = 0; i < NV; i++) {
      const b = K1.v[i], c = K2.v[i], w = c - b; let m1 = w, m2 = w;
      if (K0) { const a = K0.v[i]; m1 = (b - a) * w <= 0 ? 0 : ((b - a) / d0 * d1 + w / d1 * d0) / (d0 + d1) * d1; }
      if (K3) { const d = K3.v[i]; m2 = (d - c) * w <= 0 ? 0 : (w / d1 * d2 + (d - c) / d2 * d1) / (d1 + d2) * d1; }
      out[i] = h1 * b + h2 * m1 + h3 * c + h4 * m2;
    }
    return out;
  }
  const dir = a => [Math.cos(a * RAD), -Math.sin(a * RAD)];
  const ant = d => [-d[1], d[0]]; // 몸의 앞쪽(배·얼굴 쪽): 뼈 방향에서 화면 시계 방향으로 90도. 서 있으면 오른쪽, 누우면 위, 엎드리면 아래
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
  const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const ang = (a, b) => Math.atan2(a[1] - b[1], b[0] - a[0]) / RAD; // a에서 b를 보는 방향(도)
  // 두 마디 IK: a에서 목표 b까지 길이 l1·l2인 두 뼈를 놓는다. s = 가운데 관절이 꺾이는 쪽. 닿지 않으면 뻗을 수 있는 데까지만(뼈는 늘어나지 않는다)
  function ik(a, b, l1, l2, s) {
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1e-6, dd = clamp(d, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3), ux = dx / d, uy = dy / d;
    const x = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)) * s;
    return [[a[0] + ux * x - uy * y, a[1] + uy * x + ux * y], [a[0] + ux * dd, a[1] + uy * dd]];
  }
  // 3차원 두 마디 IK(앞·뒷모습): a에서 b까지 길이 l1·l2인 두 뼈. 가운데 관절은 a–b를 축으로 한 원 위 어디든 갈 수 있으므로
  // pole로 고른다: 0 = 위쪽(팔다리가 수직이면 카메라 쪽), 90 = 화면 오른쪽, -90 = 왼쪽. pole을 움직이면 발은 제자리에 둔 채 무릎만 넘어간다
  function ik3(a, b, l1, l2, pole) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]; const d = Math.hypot(ux, uy, uz) || 1e-6, dd = clamp(d, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3); ux /= d; uy /= d; uz /= d;
    const x = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd), r = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const w = clamp((Math.abs(uy) - 0.8) / 0.18, 0, 1), rx = 0, ry = -(1 - w), rz = w, dot = ry * uy + rz * uz; // 기준 방향: 위. 수직에 가까우면 카메라 쪽으로 바꿔 탄다
    let e1x = rx - dot * ux, e1y = ry - dot * uy, e1z = rz - dot * uz; const el = Math.hypot(e1x, e1y, e1z) || 1; e1x /= el; e1y /= el; e1z /= el;
    const e2x = uy * e1z - uz * e1y, e2y = uz * e1x - ux * e1z, e2z = ux * e1y - uy * e1x, cp = Math.cos(pole) * r, sp = Math.sin(pole) * r;
    return [[a[0] + ux * x + e1x * cp + e2x * sp, a[1] + uy * x + e1y * cp + e2y * sp, a[2] + uz * x + e1z * cp + e2z * sp], [a[0] + ux * dd, a[1] + uy * dd, a[2] + uz * dd]];
  }
  // 숫자 줄 → 관절 자리. swap = 가까운 쪽과 먼 쪽의 팔다리를 바꿔 그림(옆모습에서 번갈아 하는 동작의 홀수 번)
  // 돌려주는 것: hip w r c nb hd(척추), s e wr · s2 e2 wr2(팔), h1 h2(고관절), k an · k2 an2(다리), 손·발 각도, 몸통 마디의 방향
  // 앞·뒷모습은 3차원으로 푼 뒤 화면에 눕힌다: J[k] = [x, y + z × pitch, z], J.q[k] = [x, y, z](눕히기 전). 옆모습은 J.q = J
  function solve(M, v, swap) {
    const R = M.R, L = R.L, st = M.st, J = {}, fr = st.front, Z = {};
    const ln = fr ? v[35] * RAD : 0, cl = Math.cos(ln), sl = Math.sin(ln);
    const d0 = dir(v[2]), d1 = dir(v[3]), d2 = dir(v[4]), n0 = ant(d0), n2 = ant(d2);
    J.hip = st.pin ? [0, 0] : [v[0], v[1]];
    J.w = add(J.hip, d0, L.pel * cl); J.r = add(J.w, d1, L.lum * cl); J.c = add(J.r, d2, L.tho * cl);
    J.nb = add(J.c, dir(v[5]), L.nk); J.hd = add(J.nb, dir(v[6]), L.hd);
    if (fr) { // 어깨 둘·고관절 둘: 척추와 직각인 선 위에. 돌리면(tw·ptw) 화면에서는 좁아지고 한쪽이 카메라 쪽으로 나온다
      const F = R.B.fw, a = v[33] * RAD, b = v[34] * RAD, sc = add(J.c, d2, -F.drop), zc = (L.pel + L.lum + L.tho) * sl, sw = F.sh, hw = F.hp;
      J.s = add(sc, n2, sw * Math.cos(a)); J.s2 = add(sc, n2, -sw * Math.cos(a)); J.h1 = add(J.hip, n0, hw * Math.cos(b)); J.h2 = add(J.hip, n0, -hw * Math.cos(b));
      Z.hip = 0; Z.w = L.pel * sl; Z.r = Z.w + L.lum * sl; Z.c = Z.nb = Z.hd = zc; Z.s = zc + sw * Math.sin(a); Z.s2 = zc - sw * Math.sin(a); Z.h1 = hw * Math.sin(b); Z.h2 = -Z.h1;
    } else { J.s = add(add(J.c, d2, -R.B.sh[0] + v[8]), n2, R.B.sh[1] + v[7]); J.s2 = J.s; J.h1 = J.h2 = J.hip; }
    const src = n => (swap ? (n[1] === 'N' ? n[0] + 'F' : n[0] + 'N') : n); // 바꿔 그릴 때는 반대쪽 칸을 읽는다
    const limbs = [['aN', 's', 'e', 'wr', L.ua, L.fa], ['aF', 's2', 'e2', 'wr2', L.ua, L.fa], ['lN', 'h1', 'k', 'an', L.th, L.sh], ['lF', 'h2', 'k2', 'an2', L.th, L.sh]];
    for (const q of limbs) { const z = st.z[src(q[0])]; if (z) { q[4] *= z[0]; q[5] *= z[1]; } } // 카메라 쪽으로 향한 마디는 그만큼 짧아 보인다(동작 내내 같은 비율)
    for (const [n, a, m, e, l1, l2] of limbs) if (!st.ik[src(n)]) {
      const b = LIMB[src(n)], q = DEP[src(n)], g1 = fr ? v[q] * RAD : 0, g2 = fr ? v[q + 1] * RAD : 0;
      J[m] = add(J[a], dir(v[b]), l1 * Math.cos(g1)); J[e] = add(J[m], dir(v[b + 1]), l2 * Math.cos(g2));
      if (fr) { Z[m] = Z[a] + l1 * Math.sin(g1); Z[e] = Z[m] + l2 * Math.sin(g2); }
    }
    if (st.pin && J[st.pin]) { const q = J[st.pin], dx = v[0] - q[0], dy = v[1] - q[1]; for (const k in J) J[k] = [J[k][0] + dx, J[k][1] + dy]; } // 고정한 관절이 제자리에 오도록 몸 전체를 옮긴다
    for (const [n, a, m, e, l1, l2] of limbs) if (st.ik[src(n)]) {
      const b = LIMB[src(n)], to = [v[b], v[b + 1]];
      if (fr) { const q = DEP[src(n)], r3 = ik3([J[a][0], J[a][1], Z[a]], [to[0], to[1], v[q]], l1, l2, v[q + 1] * RAD); J[m] = [r3[0][0], r3[0][1]]; Z[m] = r3[0][2]; J[e] = [r3[1][0], r3[1][1]]; Z[e] = r3[1][2]; continue; }
      if (st.reach[src(n)]) { // 바닥을 짚은 곧은 팔: 어깨뼈를 내밀거나 당겨서(가슴의 앞뒤 방향으로) 팔 길이가 딱 맞게 한다. 캣카우에서 등이 오르내려도 손은 제자리, 팔은 곧게
        const S = J[a], ex = S[0] - to[0], ey = S[1] - to[1], La = l1 + l2 - 0.02, p = n2[0] * ex + n2[1] * ey, q = p * p - (ex * ex + ey * ey - La * La), w = q > 0 ? Math.sqrt(q) : 0;
        J[a] = add(S, n2, clamp(Math.abs(-p + w) < Math.abs(-p - w) ? -p + w : -p - w, -3 * R.s, 3.5 * R.s));
      }
      const r = ik(J[a], to, l1, l2, st.bend[src(n)]); J[m] = r[0]; J[e] = r[1];
      const rl = v[DEP[src(n)] + 1] * RAD; // roll: 끝(발·손)과 뿌리는 제자리에 두고 가운데 관절만 그 둘을 잇는 축 둘레로 넘긴다 → 화면에서는 축 쪽으로 낮아지고 마디가 짧아 보인다(셋째 값 = 깊이, 3차원 길이는 그대로)
      if (rl) {
        const f = ik(J[a], to, l1, l2, 0)[0], cr = Math.cos(rl), z = Math.hypot(r[0][0] - f[0], r[0][1] - f[1]) * Math.sin(rl), p = [lerp(f[0], r[0][0], cr), lerp(f[1], r[0][1], cr), z];
        // 두 발을 넓게 디딘 것을 살짝 비스듬히 본 그림(반대쪽 발을 화면에서 옆·위로 띄워 적은 것)이면, 넘어가는 무릎도 깊이만큼 반대쪽 발 쪽으로 옮겨 그린다. 진짜 자리는 J.q에 남긴다
        const o = src(n[0] + (n[1] === 'N' ? 'F' : 'N')), k = n[0] === 'l' && st.ik[o] ? z / STANCE : 0;
        (J._q || (J._q = {}))[m] = p; J[m] = [p[0] + (v[LIMB[o]] - to[0]) * k, p[1] + (v[LIMB[o] + 1] - to[1]) * k, z];
      }
    }
    // 머리가 바닥 밑으로 내려가면(누운 자세, 머리 크기는 남녀가 같다) 바닥 위에 얹는다: 목 두 마디를 다시 놓는다
    if (J.hd[1] > FLOOR - HEAD_R) { const r = ik(J.c, [J.hd[0], FLOOR - HEAD_R], L.nk, L.hd, (J.nb[0] - J.c[0]) * (J.hd[1] - J.c[1]) - (J.nb[1] - J.c[1]) * (J.hd[0] - J.c[0]) > 0 ? -1 : 1); J.nb = r[0]; J.hd = r[1]; }
    if (fr) { // 화면에 눕힌다: 몸을 세로축 둘레로 yaw만큼 돌린 뒤(비스듬한 앞모습), 카메라 쪽 거리 z만큼 화면 아래로 내린다
      const p = st.pitch, yw = v[38] * RAD, cy = Math.cos(yw), sy = Math.sin(yw), x0 = J.hip[0], q = {};
      for (const k of PTS) { const z = Z[k] || 0, dx = J[k][0] - x0, zz = z * cy - dx * sy; q[k] = [J[k][0], J[k][1], z]; J[k] = [x0 + dx * cy + z * sy, J[k][1] + zz * p, zz]; }
      J.q = q;
    } else J.q = J._q ? Object.assign({}, J, J._q) : J;
    // 손·발 방향: 비웠으면 아래팔을 따르고, 발은 정강이와 직각(앞·뒷모습의 발은 비우면 발끝이 카메라 쪽: NaN으로 둔다)
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 3;
    const end = (n, s, m, e, foot) => { const a = v[LIMB[src(n)] + 2]; if (a === a) return a; if (!fr) return ang(J[m], J[e]) + (foot ? 90 : 0); return foot ? NaN : far(J[m], J[e]) ? ang(J[m], J[e]) : ang(J[s], J[e]); };
    J.hN = end('aN', 's', 'e', 'wr'); J.hF = end('aF', 's2', 'e2', 'wr2'); J.fN = end('lN', 'h1', 'k', 'an', 1); J.fF = end('lF', 'h2', 'k2', 'an2', 1);
    J.tN = v[LIMB[src('lN')] + 3] || 0; J.tF = v[LIMB[src('lF')] + 3] || 0;
    J.flatN = st.flat[src('aN')]; J.flatF = st.flat[src('aF')];
    J.d0 = d0; J.d1 = d1; J.d2 = d2; J.fr = fr; J.back = st.back; J.tw = [Math.cos((v[33] + v[38]) * RAD), Math.cos((v[34] + v[38]) * RAD)]; J.face = [v[36], v[37]];
    return J;
  }
  // 그 운동(그 난이도)의 자세 표. 변형 동작(이름이 달라지는 하드 등)은 그 난이도 칸에 적은 것을 기본 칸에 덮어쓴다
  const lvOf = l => (l === 'normal' || l === 'hard' ? l : 'easy');
  function tableOf(id, lv) {
    const P = typeof id === 'string' && Object.prototype.hasOwnProperty.call(POSES, id) ? POSES[id] : null; if (!P) return null;
    const key = lvOf(lv), SC = window.SC, x = SC && SC.exAt && SC.EX && SC.EX[id] ? SC.exAt(id, key) : null;
    if (!x || !x.variant) return { P, key: 'easy' };
    const V = P[key]; if (!V) return null;
    return { P: Object.assign({}, P, V, { A: Object.assign({}, P.A, V.A), B: Object.assign({}, P.B, V.B) }), key };
  }
  let moves = {}, fits = {};
  // bad = 흔한 실수 번호(없으면 보통 동작). 그 번호의 실수가 없으면 null
  function moveOf(id, lv, g, bad) {
    const T = tableOf(id, lv); if (!T) return null;
    const b = bad == null ? -1 : bad, k = id + '|' + T.key + '|' + g + (b < 0 ? '' : '|x' + b); if (moves[k]) return moves[k];
    const X = b < 0 ? null : (T.P.bad || [])[b]; if (b >= 0 && (!X || !X.pose)) return null;
    return (moves[k] = Object.assign(compile(T.P, g, X && X.pose, X && X.from), { key: k, id, bad: X || null, base: X ? moveOf(id, lv, g) : null }));
  }
  // 부위 적는 법('k' · 'hip+k' · ['k', dx, dy])을 그 자세의 점으로
  function at(J, a) {
    if (!a) return null;
    if (Array.isArray(a)) { const p = at(J, a[0]); return p && [p[0] + (+a[1] || 0), p[1] + (+a[2] || 0)]; }
    if (typeof a !== 'string') return null;
    let x = 0, y = 0, n = 0; for (const k of a.split('+')) { const p = PTS.includes(k) ? J[k] : null; if (!p) return null; x += p[0]; y += p[1]; n++; }
    return n ? [x / n, y / n] : null;
  }
  // 그 동작이 차지하는 자리(틀 좌표): 처음부터 끝까지 몸이 지나는 범위(+ 소품, 화살표). 그림을 이 범위에 맞춰 키운다(누운 동작이 작아 보이지 않게)
  // d0·d1 = 앞·뒷모습에서 바닥이 화면 위아래로 펼쳐지는 만큼(카메라에서 먼 쪽·가까운 쪽)
  const tmpV = new Array(NV);
  function fitOf(M) {
    if (fits[M.key]) return fits[M.key];
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, d0 = 0, d1 = 0; const p = M.st.pitch;
    const inc = (q, r) => { x0 = Math.min(x0, q[0] - r); x1 = Math.max(x1, q[0] + r); y0 = Math.min(y0, q[1] - r); };
    for (let i = 0; i <= 8; i++) {
      const J = solve(M, vecAt(M.keys, i / 8, tmpV), false);
      for (const k of PTS) if (k !== 'hd' && k !== 'nb') { inc(J[k], k[0] === 'a' ? 7 : 6); if (p && FLOOR - J.q[k][1] < 9) { const z = J[k][2] * p; d0 = Math.min(d0, z); d1 = Math.max(d1, z); } }
      x0 = Math.min(x0, J.hd[0] - (M.st.front ? 11 : 14)); x1 = Math.max(x1, J.hd[0] + (M.st.front ? 11 : 14)); y0 = Math.min(y0, J.hd[1] - 13); // 머리는 챙까지 넉넉히
      if (M.R.f) for (const q of (M.st.back ? ponyBack(J) : M.st.front ? ponyFront(J) : ponyNodes(J))) inc(q, 3);
    }
    for (const [kind, o] of M.P.props || []) { if (kind === 'wall') inc([o.x + (o.side || 1) * 5, FLOOR - 20], 5); if (o.from) inc(o.from, 4); if (Array.isArray(o.b)) inc(o.b, 3); }
    if (!M.bad) for (const a of arrowsOf(M, false)) for (const q of a.pts) inc(q, 3.5);
    const F = { x0, x1, y0, d0, d1 };
    if (M.base) { const B = fitOf(M.base); F.x0 = Math.min(x0, B.x0); F.x1 = Math.max(x1, B.x1); F.y0 = Math.min(y0, B.y0); F.d0 = Math.min(d0, B.d0); F.d1 = Math.max(d1, B.d1); } // 실수 자세는 보통 동작과 같은 크기로 보이게
    return (fits[M.key] = F);
  }

  /* ================================================================
     그리기 도구 (golf-art.js와 같은 방식: 먹색으로 조금 크게 칠하고 그 위에 색을 덮어 바깥 선만 남긴다)
     ================================================================ */
  let LT = [0.62, -0.78]; // 빛이 오는 쪽. 좌우를 뒤집어 그릴 때는 x를 뒤집어 둔다(화면에서는 언제나 오른쪽 위)
  const nrm = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; return [-dy / L, dx / L]; };
  function seg(c, a, b, ra, rb, capA = 1, capB = 1) {
    const n = nrm(a, b);
    c.moveTo(a[0] - n[0] * ra, a[1] - n[1] * ra); c.lineTo(b[0] - n[0] * rb, b[1] - n[1] * rb); c.lineTo(b[0] + n[0] * rb, b[1] + n[1] * rb); c.lineTo(a[0] + n[0] * ra, a[1] + n[1] * ra); c.closePath();
    if (capA) { c.moveTo(a[0] + ra, a[1]); c.arc(a[0], a[1], ra, 0, TAU); }
    if (capB) { c.moveTo(b[0] + rb, b[1]); c.arc(b[0], b[1], rb, 0, TAU); }
  }
  // 마디 여러 개를 한 덩어리로. caps: 1 = 시작이 둥글게, 2 = 끝이 둥글게, 4 = 시작을 선 없이 열어 둔다(같은 색 몸에 이어질 때). only: 1 = 선만, 2 = 색만(다른 덩어리와 한데 두를 때)
  function tube(c, pts, rs, col, lw, caps = 3, only = 0) {
    const n = pts.length - 1;
    for (let pass = lw && only !== 2 ? 0 : 1; pass < (only === 1 ? 1 : 2); pass++) {
      const g = pass ? 0 : lw; c.fillStyle = pass ? col : INK; c.beginPath();
      for (let i = 0; i < n; i++) {
        let a = pts[i], b = pts[i + 1]; const ca = i > 0 || caps & 1, cb = i < n - 1 || caps & 2;
        if (g && (!ca || !cb)) { const m = nrm(a, b), d = [m[1], -m[0]]; if (!ca && !(caps & 4)) a = add(a, d, -g); if (!cb) b = add(b, d, g); }
        seg(c, a, b, rs[i] + g, rs[i + 1] + g, ca, cb);
      }
      c.fill();
    }
  }
  // 셀 채색한 마디: 그늘색으로 통째로 칠하고, 빛 쪽으로 조금 밀고 조금 가늘게 한 덩어리를 기본색으로 덮는다
  // → 빛 반대쪽 가장자리를 따라 그늘이 남고, 무릎·팔꿈치가 깊이 꺾여도 끊기거나 튀어나오지 않는다. hi = 빛 쪽 가장자리 안쪽의 밝은 줄
  const SH = 0.3;
  function celTube(c, pts, rs, col, dark, lw, caps = 3, only = 0, hi, root) {
    tube(c, pts, rs, dark || col, lw, caps, only);
    if (only === 1 || !dark) return;
    const n = pts.length - 1, q = [], r2 = [];
    for (let i = 0; i <= n; i++) {
      let sx = LT[0], sy = LT[1];
      if ((i === 0 && !(caps & 1)) || (i === n && !(caps & 2))) { const a = pts[i ? i - 1 : 0], b = pts[i ? i : 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, d = (sx * dx + sy * dy) / l; sx -= dx / l * d; sy -= dy / l * d; } // 반듯하게 잘린 끝에서는 옆으로만 민다
      const k = i || !root ? SH : 0; // root = 같은 색 몸(골반)에 이어지는 뿌리: 거기서는 그늘 없이 한 덩어리로
      q.push([pts[i][0] + sx * rs[i] * k, pts[i][1] + sy * rs[i] * k]); r2.push(rs[i] * (1 - k));
    }
    tube(c, q, r2, col, 0, caps);
    if (hi) { c.fillStyle = hi; c.beginPath(); for (let i = 0; i < n; i++) { const t0 = i ? 0 : 0.28, t1 = i === n - 1 ? 0.7 : 1, ra = lerp(rs[i], rs[i + 1], t0), rb = lerp(rs[i], rs[i + 1], t1); seg(c, add(mid(pts[i], pts[i + 1], t0), LT, ra * 0.66), add(mid(pts[i], pts[i + 1], t1), LT, rb * 0.66), ra * 0.11, rb * 0.11); } c.fill(); }
  }
  // 점들을 지나는 부드러운 곡선(캣멀-롬)의 i0~i1 구간을 지금 경로에 잇는다. 같은 점 목록을 쓰면 바깥 선과 그늘의 가장자리가 똑같이 겹친다
  function curve(c, p, i0, i1, move) {
    const n = p.length, st = i1 > i0 ? 1 : -1;
    if (move) c.moveTo(p[i0][0], p[i0][1]);
    for (let i = i0; i !== i1; i += st) {
      const a = p[clamp(i - st, 0, n - 1)], b = p[i], d = p[i + st], e = p[clamp(i + 2 * st, 0, n - 1)];
      c.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]);
    }
  }
  // 원의 그늘(잘라 내기 없이): 같은 크기의 원을 빛 쪽으로 d만큼 밀었을 때 가려지지 않는 초승달
  function crescent(c, cx, cy, r, L, d, col) {
    const p = Math.atan2(L[1], L[0]), a = Math.acos(clamp(d / (2 * r), 0, 1));
    c.fillStyle = col; c.beginPath(); c.arc(cx, cy, r, p + a, p - a + TAU); c.arc(cx + L[0] * d, cy + L[1] * d, r, p + Math.PI + a, p + Math.PI - a, true); c.fill();
  }
  // 둥근 덩어리의 그늘: path가 그린 모양 안에서, 빛 쪽으로 민 원의 바깥만 어둡게 → 빛 반대쪽에 초승달이 남는다
  function moon(c, path, cx, cy, r, L, d, col) {
    c.save(); c.beginPath(); path(); c.clip(); c.fillStyle = col; c.beginPath(); c.rect(cx - 4 * r, cy - 4 * r, 8 * r, 8 * r);
    c.moveTo(cx + L[0] * d + r, cy + L[1] * d); c.arc(cx + L[0] * d, cy + L[1] * d, r, 0, TAU); c.fill('evenodd'); c.restore();
  }

  /* ================================================================
     옆모습 머리: 골퍼의 앞모습 머리와 같은 사람(같은 눈·눈썹·입·볼, 같은 머리 모양, 남 = 남색 캡, 여 = 흰 바이저와 포니테일)
     머리 좌표: 중심이 원점, 단위는 골퍼와 같은 cm. +x가 얼굴 앞, +y가 턱 쪽. 몸이 누우면 머리도 함께 돈다
     ================================================================ */
  function facePath(c) {
    c.moveTo(-3.4, -11.2);
    c.bezierCurveTo(4, -15.4, 11.7, -11.2, 11.9, -4.2); // 이마
    c.quadraticCurveTo(12, -0.6, 11.4, 1.7); // 콧등으로
    c.quadraticCurveTo(12.3, 3.5, 13.5, 4.9); // 코끝(작고 둥글게)
    c.quadraticCurveTo(13.7, 6.5, 11.7, 6.8); // 코 밑
    c.quadraticCurveTo(11.1, 8.5, 11.5, 10); // 입 언저리
    c.bezierCurveTo(11.4, 12.5, 9.7, 13.9, 7.2, 13.8); // 턱
    c.bezierCurveTo(2.4, 13.5, -2.6, 10.7, -4.2, 6.2); // 턱선 → 귀 밑
    c.bezierCurveTo(-5.4, 1.5, -5.6, -6.6, -3.4, -11.2); // 귀 뒤 머리선
    c.closePath();
  }
  // 포니테일: 묶은 곳에서 머리 곡면을 따라 아래로 넘어간 뒤 늘어진다(중력). 누워 있으면 바닥에 얹혀 머리 위쪽으로 흘러내린다. 틀 좌표
  // 돌려주는 것 = 묶은 곳과 마디 세 개. 머리가 어느 쪽으로 돌아도 끊기지 않고 이어지게, 방향을 조건으로 가르지 않고 섞어서 정한다
  const PONY_R = [1.4, 2.7, 2.35, 0.45];
  function ponyNodes(J) {
    const ux = J.hd[0] - J.nb[0], uy = J.hd[1] - J.nb[1], a = Math.atan2(ux, -uy), ca = Math.cos(a), sa = Math.sin(a);
    const out = [-0.79 * ca + 0.61 * sa, -0.79 * sa - 0.61 * ca], nape = [-0.61 * ca - 0.79 * sa, -0.61 * sa + 0.79 * ca]; // 묶은 곳에서 머리 바깥 쪽, 곡면을 따라 목덜미 쪽
    const tn = [-out[1] * out[0] + nape[0] * 0.2, 1 - out[1] * out[1] + nape[1] * 0.2], sd = Math.abs(out[0]); // tn = 중력을 머리 곡면에 눕힌 방향 + 목덜미 쪽으로 살짝
    const L = [4.3, 6.6, 7.5], W = [[0.25 + 0.6 * sd, 0.45, 0.05 + 0.3 * (1 - sd)], [0.12, 0.6, 1], [0, 0.03, 1]];
    const q = [[J.hd[0] + (-12.2 * ca + 9.4 * sa) * K, J.hd[1] + (-12.2 * sa - 9.4 * ca) * K]], side = Math.abs(sa) > 0.3 ? Math.sign(sa) : Math.sign(out[0]) || -1;
    for (let i = 0; i < 3; i++) {
      const p = q[i]; let dx = out[0] * W[i][0] + tn[0] * W[i][1], dy = out[1] * W[i][0] + tn[1] * W[i][1] + W[i][2]; const l = Math.hypot(dx, dy) || 1; dx = dx / l * L[i]; dy = dy / l * L[i];
      // 머리를 뚫고 지나가지 않게: 머리 안에 들어온 마디는 머리 둘레로 밀어낸다(뒤통수 쪽으로 조금 치우쳐서). 고개를 숙여도 머리 뒤로 흘러내린 채 보인다
      const hx = J.hd[0] - 0.7 * ca + 1.2 * sa, hy = J.hd[1] - 0.7 * sa - 1.2 * ca, rr = 7.9 + PONY_R[i + 1] * 0.7; let vx = p[0] + dx - hx, vy = p[1] + dy - hy;
      if (vx * vx + vy * vy < rr * rr) { vx -= ca * 2.2; vy -= sa * 2.2; const vl = Math.hypot(vx, vy) || 1; dx = hx + vx / vl * rr - p[0]; dy = hy + vy / vl * rr - p[1]; }
      const yMax = FLOOR - PONY_R[i + 1] - 0.3;
      if (p[1] + dy > yMax) { dy = Math.max(-L[i], yMax - p[1]); dx = side * Math.sqrt(Math.max(0, L[i] * L[i] - dy * dy)); } // 바닥에 닿으면 바닥을 따라 정수리 쪽으로 눕는다
      q.push([p[0] + dx, p[1] + dy]);
    }
    return q;
  }
  function ponytail(c, J, Kc, lw, lod, q0) {
    const q = q0 || ponyNodes(J), R = PONY_R;
    const ctl = [q[0], q[0], q[1], q[2], q[3], q[3]], pts = [], rs = [], cr = (a, b, d, e, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (-a + 3 * b - 3 * d + e) * t3); };
    for (let i = 0; i <= 6; i++) { const u = i / 2, j = Math.min(2, u | 0), w = u - j, e = w * w * (3 - 2 * w); pts.push([cr(ctl[j][0], ctl[j + 1][0], ctl[j + 2][0], ctl[j + 3][0], w), cr(ctl[j][1], ctl[j + 1][1], ctl[j + 2][1], ctl[j + 3][1], w)]); rs.push(lerp(R[j], R[j + 1], e)); }
    tube(c, pts, rs, Kc.hair[0], lw);
    if (lod > 1) { c.fillStyle = Kc.hair[1]; c.beginPath(); for (let i = 2; i < 6; i++) seg(c, add(pts[i], LT, -0.75), add(pts[i + 1], LT, -0.6), rs[i] * 0.5, rs[i + 1] * 0.5); c.fill(); } // 빛 반대쪽 그늘
    tube(c, [q[0], pts[1]], [1.6, 1.75], Kc.trim[0], lw); // 머리끈
  }
  function headSide(c, J, R, lw, lod) {
    const f = R.f, Kc = R.K, [sk, skD] = Kc.skin, [hr, hrD, hrL] = Kc.hair, [ht, htD, htL] = Kc.hat;
    const ux = J.hd[0] - J.nb[0], uy = J.hd[1] - J.nb[1], a = Math.atan2(ux, -uy), ca = Math.cos(a), sa = Math.sin(a);
    const L = [LT[0] * ca + LT[1] * sa, -LT[0] * sa + LT[1] * ca]; // 머리 좌표에서 본 빛의 방향
    if (f) ponytail(c, J, Kc, lw, lod);
    c.save(); c.translate(J.hd[0], J.hd[1]); c.rotate(a); c.scale(K, K);
    const w = lw / K, ce = f ? -5.6 : -5.2; // ce = 모자 아랫단
    c.strokeStyle = INK; c.lineWidth = w; c.lineJoin = c.lineCap = 'round';
    // 뒤통수(머리카락)
    const skull = () => { c.moveTo(11.5, -2); c.ellipse(-1.2, -2, 12.7, 12.7, 0, 0, TAU); };
    c.fillStyle = hr; c.beginPath(); skull(); c.fill(); if (lod > 1) crescent(c, -1.2, -2, 12.7, L, 3.6, hrD); c.beginPath(); skull(); c.stroke();
    if (!f && lod > 1) { c.beginPath(); for (let i = 0; i < 3; i++) { const q = 2.2 + i * 0.3, x = -1.2 + Math.cos(q) * 12.3, y = -2 + Math.sin(q) * 12.3; c.moveTo(x + 1.6, y - 1.8); c.lineTo(x - 2.2, y + 3.2); c.lineTo(x + 2.6, y + 1.4); } c.fillStyle = hr; c.fill(); c.stroke(); } // 뒷머리 끝이 삐죽
    // 얼굴
    c.fillStyle = sk; c.beginPath(); facePath(c); c.fill();
    if (lod > 1) {
      moon(c, () => facePath(c), 3.5, 1, 12.2, L, 2.6, skD); // 빛 반대쪽 뺨·턱의 그늘
      c.fillStyle = skD; c.beginPath(); c.ellipse(5.2, ce + 1.2, 6.8, 2.6, 0, 0, 3.1416); c.fill(); // 모자 그늘이 이마에
    }
    c.lineWidth = w; c.beginPath(); facePath(c); c.stroke();
    // 귀
    c.fillStyle = sk; c.lineWidth = w * 0.9; c.beginPath(); c.ellipse(-4.3, 2.7, 2.3, 3.4, 0, 0, TAU); c.fill(); c.stroke();
    if (lod > 1) { c.strokeStyle = 'rgba(160,92,70,.7)'; c.lineWidth = 0.7; c.beginPath(); c.arc(-4.1, 2.9, 1.3, 2.2, 5.2); c.stroke(); c.strokeStyle = INK; }
    // 눈(하나만 보인다) · 눈썹 · 볼 · 입: 골퍼와 같은 모양을 옆에서 본 폭으로
    const EX = (f ? 3.05 : 2.75) * 0.64, EY = f ? 3.4 : 2.7, ex = 6.3, ey = f ? 2.6 : 2.3;
    if (lod < 2) { c.fillStyle = INK2; c.beginPath(); c.ellipse(ex, ey, 1.3, 2.3, 0, 0, TAU); c.fill(); }
    else {
      const lid = ey - EY, ix = ex + 0.55, iy = ey + 0.3;
      c.fillStyle = '#fffdf8'; c.beginPath(); c.ellipse(ex, ey, EX, EY, 0, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(150,84,60,.55)'; c.lineWidth = 0.55; c.beginPath(); c.ellipse(ex, ey, EX, EY, 0, 0.5, 2.64); c.stroke();
      c.fillStyle = Kc.iris[0]; c.beginPath(); c.ellipse(ix, iy, (f ? 2.3 : 1.85) * 0.66, Math.min(f ? 2.95 : 2.5, EY - 0.2), 0, 0, TAU); c.fill();
      c.fillStyle = Kc.iris[1]; c.beginPath(); c.ellipse(ix, iy + 1.25, (f ? 1.65 : 1.3) * 0.66, 1.2, 0, 0, TAU); c.fill();
      c.fillStyle = sk; c.beginPath(); c.moveTo(ex - EX - 0.9, lid - 1.3); c.lineTo(ex + EX + 0.9, lid - 1.3); c.lineTo(ex + EX + 0.9, lid + 1); c.quadraticCurveTo(ex, lid - 1.1, ex - EX - 0.9, lid + 1); c.fill(); // 눈꺼풀
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(ix + 0.6, iy - 1.3, 0.75, 0, TAU); c.fill();
      c.strokeStyle = INK2; c.lineWidth = f ? 1.45 : 1.25; c.beginPath(); c.moveTo(ex - EX - 0.6, lid + 1); c.quadraticCurveTo(ex, lid - 1.1, ex + EX + 0.6, lid + 1); // 속눈썹 선
      if (f) { c.moveTo(ex - EX - 0.5, lid + 0.9); c.lineTo(ex - EX - 1.7, lid - 0.1); }
      c.stroke();
      const by = lid - 1.7; c.strokeStyle = hrD; c.lineWidth = f ? 0.95 : 1.6; c.beginPath(); c.moveTo(ex + EX * 1.1, by + (f ? 0.2 : 0)); c.quadraticCurveTo(ex, by - (f ? 1.25 : 0.5), ex - EX * 1.2, by + (f ? 0.5 : 0.1)); c.stroke(); // 눈썹
      c.fillStyle = `rgba(255,120,120,${f ? 0.3 : 0.17})`; c.beginPath(); c.ellipse(ex - 1.5, ey + EY + 1.5, 2.5, 1.4, 0, 0, TAU); c.fill(); // 볼
      c.strokeStyle = '#a2493a'; c.lineWidth = 0.95; c.beginPath(); c.moveTo(8, 9.5); c.quadraticCurveTo(9.5, 10.5, 11, 9.3); c.stroke(); // 입: 살짝 웃음
    }
    c.strokeStyle = INK;
    // 옆머리(귀 앞으로 내려온 가닥)
    const lock = (x, wd, len) => { c.beginPath(); c.moveTo(x - wd * 0.5 - 0.8, ce - 0.5); c.lineTo(x + wd, ce - 0.5); c.quadraticCurveTo(x + wd * 1.1, ce + len * 0.55, x, ce + len); c.quadraticCurveTo(x - wd * 0.9, ce + len * 0.5, x - wd * 0.5 - 0.8, ce - 0.5); c.fillStyle = hr; c.fill(); c.lineWidth = w * 0.9; c.stroke(); };
    const brim = (x0, col) => { // 챙: 옆에서 보면 앞으로 뻗은 얇은 쐐기. 아랫단에 라임 줄
      c.fillStyle = col; c.beginPath(); c.moveTo(x0, ce - 1.3); c.bezierCurveTo(16.5, ce - 1.2, 21.6, ce + 0.3, 23.6, ce + 2.5); c.quadraticCurveTo(24.3, ce + 3.9, 22.6, ce + 3.7); c.quadraticCurveTo(16, ce + 2.3, x0 - 0.6, ce + 2.1); c.closePath(); c.fill(); c.lineWidth = w; c.stroke();
      if (lod > 1) { c.strokeStyle = LIME; c.lineWidth = 0.95; c.beginPath(); c.moveTo(x0 + 1.5, ce + 1.5); c.quadraticCurveTo(16.5, ce + 1.6, 22.4, ce + 2.9); c.stroke(); c.strokeStyle = INK; }
    };
    if (f) {
      // 정수리(돔) + 윤기, 옆머리, 앞머리, 바이저(머리를 두른 띠 + 챙)
      const dome = () => { c.moveTo(-13.9, ce + 1.4); c.bezierCurveTo(-15.4, -21, 13.6, -21, 12.3, ce + 1); c.closePath(); };
      c.fillStyle = hr; c.beginPath(); dome(); c.fill();
      if (lod > 1) { moon(c, dome, -1, -7.5, 14, L, 4.2, hrD); c.fillStyle = hrL; c.beginPath(); c.moveTo(-3 + L[0] * 6, -13.4); c.quadraticCurveTo(3 + L[0] * 6, -15.2, 7.6 + L[0] * 3, -10.4); c.quadraticCurveTo(2.6 + L[0] * 6, -12.8, -3 + L[0] * 6, -13.4); c.fill(); }
      c.lineWidth = w; c.beginPath(); dome(); c.stroke();
      lock(-1.2, 3.1, 15.5);
      if (lod > 1) { c.fillStyle = hr; c.beginPath(); c.moveTo(2.4, ce - 1); for (const [x, y] of [[3.6, 4.2], [5.4, 1], [7.2, 4.4], [8.8, 1], [10.6, 4.2], [12.2, 0.6], [12.4, -1]]) c.lineTo(x, ce + y); c.fill(); c.lineWidth = w * 0.8; c.stroke(); } // 앞머리
      const band = () => { c.moveTo(-13.9, ce + 0.1); c.quadraticCurveTo(0, ce - 3.4, 12.6, ce - 4.4); c.lineTo(12.8, ce + 1.3); c.quadraticCurveTo(0, ce + 1.9, -13.9, ce + 2); c.closePath(); };
      c.fillStyle = ht; c.beginPath(); band(); c.fill();
      c.lineWidth = w; c.beginPath(); band(); c.stroke();
      brim(11.2, htD);
    } else {
      lock(-1.8, 2.6, 8.6);
      // 캡: 크라운 + 수평계 로고 + 챙
      const crown = () => { c.moveTo(-14.2, ce + 2.3); c.bezierCurveTo(-16.2, -21.8, 13.6, -21.8, 12.5, ce + 0.3); c.quadraticCurveTo(-1, ce + 2.6, -14.2, ce + 2.3); c.closePath(); };
      c.fillStyle = ht; c.beginPath(); crown(); c.fill();
      if (lod > 1) {
        moon(c, crown, -1, -7.5, 14.2, L, 4.2, htD);
        c.fillStyle = htL; c.beginPath(); c.ellipse(-1 + L[0] * 9.4, -8 + L[1] * 7.4, 3.2, 1.3, 0.5, 0, TAU); c.fill();
        c.fillStyle = LIME; c.beginPath(); c.roundRect(4.4, ce - 7, 5.4, 2.7, 1.35); c.fill(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(7.7, ce - 5.65, 0.8, 0, TAU); c.fill();
      }
      c.lineWidth = w; c.beginPath(); crown(); c.stroke();
      brim(10.4, htD);
    }
    c.restore();
  }
  /* ================================================================
     앞모습·뒷모습 머리: 골퍼의 머리(golf-art.js drawHead)를 그대로 옮긴 것. 좌표는 골퍼와 같은 cm, 중심이 원점
     face = [돌림, 숙임]: 고개를 화면 오른쪽(+)·왼쪽(-)으로 돌리고, 아래를 본다. 몸이 누우면 머리도 함께 돈다
     ================================================================ */
  const qAt = (a, k, b, t) => mid(mid(a, k, t), mid(k, b, t), t); // 2차 곡선 위의 점
  const headRot = J => Math.atan2(J.hd[0] - J.nb[0], -(J.hd[1] - J.nb[1]));
  const faceMx = J => { const t0 = (J.face && J.face[0]) || 0; return (t0 < 0 ? -1 : 1) * (Math.abs(t0) < 0.05 && LT[0] < 0 ? -1 : 1); }; // 좌우를 뒤집어 그릴 때도 얼굴의 그늘은 화면 왼쪽에
  // 포니테일 마디를 중력대로 늘어뜨린다: 묶은 곳 A에서 out 쪽으로 조금 나갔다가 아래로. 바닥에 닿으면 바닥을 따라 sd 쪽으로 눕는다
  function ponyHang(A, ox, oy, sd, W) {
    const q = [A], L = [4.3, 6.6, 7.5];
    for (let i = 0; i < 3; i++) {
      const p = q[i]; let dx = ox * W[i][0], dy = oy * W[i][0] + W[i][1]; const l = Math.hypot(dx, dy) || 1; dx = dx / l * L[i]; dy = dy / l * L[i];
      const yMax = FLOOR - PONY_R[i + 1] - 0.3; if (p[1] + dy > yMax) { dy = Math.max(-L[i], yMax - p[1]); dx = sd * Math.sqrt(Math.max(0, L[i] * L[i] - dy * dy)); }
      q.push([p[0] + dx, p[1] + dy]);
    }
    return q;
  }
  function ponyFront(J) { // 앞모습: 머리 뒤 왼쪽 위에서 나와 어깨 쪽으로 흘러내린다(골퍼와 같은 자리)
    const a = headRot(J), ca = Math.cos(a), sa = Math.sin(a), mx = faceMx(J), t = clamp(Math.abs((J.face && J.face[0]) || 0), 0, 1);
    const loc = (x, y) => [J.hd[0] + (x * mx * ca - y * sa) * K, J.hd[1] + (x * mx * sa + y * ca) * K], A = loc(-5.2 - t * 6.6, -11.4), o = loc(-13 - t * 6.6, -12.2), l = Math.hypot(o[0] - A[0], o[1] - A[1]) || 1;
    return ponyHang(A, (o[0] - A[0]) / l, (o[1] - A[1]) / l, sa > 0.3 ? 1 : -1, [[1, 0.1], [0.5, 0.9], [0.08, 1]]);
  }
  function ponyBack(J) { // 뒷모습: 뒤통수 한가운데에서 곧게 늘어진다
    const a = headRot(J), ca = Math.cos(a), sa = Math.sin(a), A = [J.hd[0] + 8.6 * sa * K, J.hd[1] - 8.6 * ca * K];
    return ponyHang(A, -0.12, 0.2, sa > 0 ? 1 : -1, [[0.3, 1], [0.1, 1], [0.05, 1]]);
  }
  function headFront(c, J, R, lw, lod) {
    const f = R.f, Kc = R.K, [sk, skD] = Kc.skin, [hr, hrD, hrL] = Kc.hair, [ht, htD, htL] = Kc.hat;
    const a = headRot(J), ca = Math.cos(a), sa = Math.sin(a), mx = faceMx(J), t = clamp(Math.abs(J.face[0] || 0), 0, 1), dn = clamp(J.face[1] || 0, 0, 1);
    const L = [(LT[0] * ca + LT[1] * sa) * mx, -LT[0] * sa + LT[1] * ca]; // 머리 좌표에서 본 빛의 방향
    if (f) ponytail(c, J, Kc, lw, lod, ponyFront(J));
    c.save(); c.translate(J.hd[0], J.hd[1]); c.rotate(a); c.scale(K * mx, K);
    const w = lw / K; c.strokeStyle = INK; c.lineJoin = c.lineCap = 'round';
    const xl = lerp(-12.2, -6, t), xr = 12.2 - t * 1.3, cx = t * 4.2; // 얼굴의 왼쪽 끝(귀 자리)·오른쪽 끝·턱 끝
    c.fillStyle = hr; c.beginPath(); c.ellipse(-t * 0.8, -2, 12.8, 12.7, 0, 0, TAU); c.fill(); c.lineWidth = w; c.stroke();
    const face = () => { c.beginPath(); c.moveTo(xl, -4); c.bezierCurveTo(xl - 0.3, 6.6, lerp(xl, cx, 0.42) - 1.8, 13.1, cx, 13.4); c.bezierCurveTo(lerp(xr, cx, 0.42) + 1.8, 13.1, xr + 0.3, 6.6, xr, -4); c.bezierCurveTo(xr, -17.6, xl, -17.6, xl, -4); };
    c.fillStyle = sk; face(); c.fill();
    if (lod > 1) { c.fillStyle = skD; c.beginPath(); c.moveTo(xl, -4); c.bezierCurveTo(xl - 0.3, 6.6, lerp(xl, cx, 0.42) - 1.8, 13.1, cx, 13.4); c.bezierCurveTo(lerp(xl, cx, 0.5) - 0.6, 11.4, xl + 2.6, 6.4, xl + 1.9, -4); c.fill(); } // 왼쪽 뺨의 그늘
    c.lineWidth = w; face(); c.stroke();
    c.fillStyle = sk; c.lineWidth = w * 0.9; c.beginPath(); c.ellipse(xl - 0.9 - t * 1.2, 2.7, 2.2, 3.3, 0, 0, TAU); c.fill(); c.stroke(); // 귀
    if (t < 0.3) { c.beginPath(); c.ellipse(xr + 0.9, 2.7, 2.2 * (1 - t * 2), 3.3, 0, 0, TAU); c.fill(); c.stroke(); }
    const EX = f ? 3.05 : 2.75, EY = f ? 3.4 : 2.7, ey = (f ? 2.6 : 2.3) + dn * 2.2, xe = [-5 + t * 5.4, 5 + t * 3.5], wf = [1 - t * 0.12, 1 - t * 0.5], ce = (f ? -5.6 : -5.2) + dn * 1.25; // ce = 모자 아랫단
    if (lod < 2) { c.fillStyle = INK2; for (let i = 0; i < 2; i++) { c.beginPath(); c.ellipse(xe[i], ey, 1.5 * wf[i], 2.2, 0, 0, TAU); c.fill(); } } // 작게 보일 땐 점 두 개
    else {
      const lx = t * 0.7, ly = dn * 0.8, open = 1 - 0.32 * dn, lid = lerp(ey + EY * 0.5, ey - EY, open);
      for (let i = 0; i < 2; i++) {
        const x = xe[i], ex = EX * wf[i], side = i ? 1 : -1, ix = x + lx * wf[i], iy = ey + 0.3 + ly;
        c.fillStyle = '#fffdf8'; c.beginPath(); c.ellipse(x, ey, ex, EY, 0, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(150,84,60,.55)'; c.lineWidth = 0.55; c.beginPath(); c.ellipse(x, ey, ex, EY, 0, 0.5, 2.64); c.stroke();
        c.fillStyle = Kc.iris[0]; c.beginPath(); c.ellipse(ix, iy, (f ? 2.3 : 1.85) * wf[i], Math.min(f ? 2.95 : 2.5, EY - 0.2), 0, 0, TAU); c.fill();
        c.fillStyle = Kc.iris[1]; c.beginPath(); c.ellipse(ix, iy + 1.25, (f ? 1.65 : 1.3) * wf[i], 1.2, 0, 0, TAU); c.fill();
        c.fillStyle = sk; c.beginPath(); c.moveTo(x - ex - 0.9, ey - EY - 1.3); c.lineTo(x + ex + 0.9, ey - EY - 1.3); c.lineTo(x + ex + 0.9, lid + 1); c.quadraticCurveTo(x, lid - 1.1, x - ex - 0.9, lid + 1); c.fill(); // 눈꺼풀
        c.fillStyle = '#ffffff'; c.beginPath(); c.arc(ix + 0.85 * wf[i], Math.max(iy - 1.3, lid + 1.1), 0.8, 0, TAU); c.fill();
        c.strokeStyle = INK2; c.lineWidth = f ? 1.45 : 1.25; c.beginPath(); c.moveTo(x - ex - 0.6, lid + 1); c.quadraticCurveTo(x, lid - 1.1, x + ex + 0.6, lid + 1); // 속눈썹 선
        if (f) { c.moveTo(x + side * (ex + 0.5), lid + 0.9); c.lineTo(x + side * (ex + 1.7), lid - 0.1); }
        c.stroke();
      }
      const by = ey - EY - 1.7 + dn * 0.5; c.strokeStyle = hrD; c.lineWidth = f ? 0.95 : 1.6; // 눈썹: 반듯하고 차분하게. 여자는 가늘고 둥글게
      for (let i = 0; i < 2; i++) { const x = xe[i], ex = EX * wf[i], side = i ? 1 : -1, oy = f ? 0.4 : 0; c.beginPath(); c.moveTo(x - side * ex * 0.95, by); c.quadraticCurveTo(x, by - (f ? 1.25 : 0.5) + oy * 0.5, x + side * ex * 1.05, by + oy); c.stroke(); }
      c.fillStyle = `rgba(255,120,120,${f ? 0.3 : 0.17})`; c.beginPath(); c.ellipse(xe[0] - 1.6 * wf[0], ey + EY + 1.5, 2.6 * wf[0], 1.4, 0, 0, TAU); c.ellipse(xe[1] + 1.4 * wf[1], ey + EY + 1.5, 2.6 * wf[1], 1.4, 0, 0, TAU); c.fill(); // 볼
      const nx = 0.4 + t * 4.6, ny = 6.9 + dn * 1.8; c.strokeStyle = 'rgba(160,92,70,.8)'; c.lineWidth = 0.8; c.beginPath(); // 코
      if (t < 0.4) { c.moveTo(nx, ny - 0.8); c.lineTo(nx + 0.6, ny + 0.5); } else { c.moveTo(nx - 0.8, ny - 1.8); c.lineTo(nx + 1.1, ny + 0.3); c.lineTo(nx - 0.2, ny + 0.7); } c.stroke();
      const mxx = t * 4.5, my = 9.5 + dn * 1.5, mw = 2 * (1 - t * 0.2), cv = 0.9 * (1 - dn * 0.55); // 입: 살짝 웃음
      c.strokeStyle = '#a2493a'; c.lineWidth = 0.95; c.beginPath(); c.moveTo(mxx - mw, my - cv * 0.4); c.quadraticCurveTo(mxx, my + cv, mxx + mw, my - cv * 0.4); c.stroke();
      c.fillStyle = skD; c.beginPath(); c.ellipse(t * 4, ce + 1.2, 11 - t * 2, 2.6 + dn * 1.6, 0, 0, 3.1416); c.fill(); // 모자 그늘이 이마에
    }
    c.strokeStyle = INK;
    const lock = (x, wd, len, s) => { c.beginPath(); c.moveTo(x - wd * 0.5 * s - 0.8 * s, ce - 0.5); c.lineTo(x + wd * s, ce - 0.5); c.quadraticCurveTo(x + wd * 1.1 * s, ce + len * 0.55, x, ce + len); c.quadraticCurveTo(x - wd * 0.9 * s, ce + len * 0.5, x - wd * 0.5 * s - 0.8 * s, ce - 0.5); c.fillStyle = hr; c.fill(); c.lineWidth = w * 0.9; c.stroke(); };
    const brimY = ce + 0.9 + dn * 0.5, brx = 12.6 - t * 3.4, bry = 2 + dn * 1.3 + t * 0.3, bx = t * 9.6;
    if (f) {
      // 정수리(돔) + 윤기, 옆머리 두 가닥, 앞머리, 바이저(이마를 두른 띠)
      const dome = () => { c.moveTo(-13.1 - t * 0.6, ce + 1); c.bezierCurveTo(-14.4, -20.6 + dn * 0.8, 14.2, -20.6 + dn * 0.8, 13.1, ce + 1); c.closePath(); };
      c.fillStyle = hr; c.beginPath(); dome(); c.fill();
      if (lod > 1) { moon(c, dome, 0, -7.5, 14, L, 4.2, hrD); c.fillStyle = hrL; c.beginPath(); c.moveTo(-2, -13.6 + dn); c.quadraticCurveTo(5, -15 + dn, 9.6, -10.2 + dn); c.quadraticCurveTo(4.6, -12.7 + dn, -2, -13.6 + dn); c.fill(); }
      c.lineWidth = w; c.beginPath(); dome(); c.stroke();
      lock(xl - 0.3, 3.1, 15.5, 1); if (t < 0.6) lock(xr + 0.3, 3.1 * (1 - t * 1.5), 15.5, -1);
      if (lod > 1) { c.fillStyle = hr; c.beginPath(); c.moveTo(-11.4, ce - 1); for (const [x, y] of [[-10.6, 4.4], [-7.6, 1], [-5, 4], [-2, 0.8], [1.4, 3.6], [3.6, 0.6], [7.8, 3.8], [9.4, 1], [11.2, 4.2], [11.8, -1]]) c.lineTo(x + t * 2, ce + y); c.fill(); c.lineWidth = w * 0.8; c.stroke(); }
      const b0 = [-13.2 - t * 0.6, ce - 0.4], bk = [t * 3, ce - 7 + dn * 2.4], b1 = [13.2, ce - 0.4], b2 = [13.2, ce + 1.2], bk2 = [t * 3, ce + 0.2 + dn * 1.6], b3 = [b0[0], ce + 1.2];
      const band = () => { c.beginPath(); c.moveTo(b0[0], b0[1]); c.quadraticCurveTo(bk[0], bk[1], b1[0], b1[1]); c.lineTo(b2[0], b2[1]); c.quadraticCurveTo(bk2[0], bk2[1], b3[0], b3[1]); c.closePath(); };
      c.fillStyle = ht; band(); c.fill();
      if (lod > 1) { const e = qAt(b0, bk, b1, 0.28), k1 = mid(b0, bk, 0.28), g = qAt(b2, bk2, b3, 0.72), k2 = mid(bk2, b3, 0.72); c.fillStyle = htD; c.beginPath(); c.moveTo(b0[0], b0[1]); c.quadraticCurveTo(k1[0], k1[1], e[0], e[1]); c.lineTo(g[0], g[1]); c.quadraticCurveTo(k2[0], k2[1], b3[0], b3[1]); c.fill(); }
      c.lineWidth = w; band(); c.stroke();
    } else {
      lock(xl + 0.6, 2.6, 8.6, 1); if (t < 0.6) lock(xr - 0.6, 2.6 * (1 - t * 1.5), 8.6, -1); // 구레나룻 쪽 옆머리
      // 캡: 크라운 + 수평계 로고
      const top = -21.4 + dn * 1.2, crown = () => { c.moveTo(-13.2 - t * 0.6, ce + 0.6); c.bezierCurveTo(-14.6, top, 14.6, top, 13.2, ce + 0.6); c.quadraticCurveTo(t * 3, ce + 1.8 + dn, -13.2 - t * 0.6, ce + 0.6); };
      c.fillStyle = ht; c.beginPath(); crown(); c.fill();
      if (lod > 1) {
        moon(c, crown, 0, -7.5, 14.2, L, 4.2, htD);
        c.fillStyle = htL; c.beginPath(); c.ellipse(6.4, -13.4 + dn, 3.2, 1.3, 0.5, 0, TAU); c.fill();
        const lx = t * 5.6, ly = ce - 5.6 + dn * 0.5, k = 1 - t * 0.35; c.fillStyle = LIME; c.beginPath(); c.roundRect(lx - 3.5 * k, ly - 1.35, 7 * k, 2.7, 1.35); c.fill(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(lx + 0.8 * k, ly, 0.8, 0, TAU); c.fill();
      }
      c.lineWidth = w; c.beginPath(); crown(); c.stroke();
    }
    // 챙: 고개를 숙이면 윗면이 보인다. 앞단에 라임 줄
    c.fillStyle = dn > 0.5 ? ht : htD; c.beginPath(); c.ellipse(bx, brimY, brx, bry, 0, 0, TAU); c.fill(); c.lineWidth = w; c.stroke();
    if (lod > 1) { c.strokeStyle = LIME; c.lineWidth = 0.95; c.beginPath(); c.ellipse(bx, brimY, brx - 0.9, Math.max(0.6, bry - 0.9), 0, 0.25, 2.89); c.stroke(); c.strokeStyle = INK; }
    c.restore();
  }
  // 뒷모습 머리: 뒤통수의 머리카락, 양쪽 귀, 남 = 캡의 뒷면(조절 구멍과 끈), 여 = 바이저의 띠와 가운데에서 늘어진 포니테일
  function headBack(c, J, R, lw, lod) {
    const f = R.f, Kc = R.K, [sk] = Kc.skin, [hr, hrD, hrL] = Kc.hair, [ht, htD, htL] = Kc.hat;
    const a = headRot(J), ca = Math.cos(a), sa = Math.sin(a), L = [LT[0] * ca + LT[1] * sa, -LT[0] * sa + LT[1] * ca];
    c.save(); c.translate(J.hd[0], J.hd[1]); c.rotate(a); c.scale(K, K);
    const w = lw / K, ce = f ? -5.6 : -5.2; c.strokeStyle = INK; c.lineJoin = c.lineCap = 'round';
    c.fillStyle = sk; c.lineWidth = w * 0.9; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 12.7, 2.7, 2.2, 3.3, 0, 0, TAU); c.fill(); c.stroke(); } // 귀
    const skull = () => { c.moveTo(12.8, -2); c.ellipse(0, -2, 12.8, 12.7, 0, 0, TAU); };
    c.fillStyle = hr; c.beginPath(); skull(); c.fill(); if (lod > 1) crescent(c, 0, -2, 12.8, L, 3.6, hrD); c.lineWidth = w; c.beginPath(); skull(); c.stroke();
    if (!f) { c.fillStyle = hr; c.beginPath(); for (let i = -2; i <= 2; i++) { const x = i * 3.4, y = 9.9 - Math.abs(i) * 1.3; c.moveTo(x - 2.1, y - 1.2); c.lineTo(x - 0.3, y + 3.6); c.lineTo(x + 2.1, y - 1.2); } c.fill(); c.lineWidth = w * 0.9; c.stroke(); } // 목덜미의 삐죽한 머리끝
    if (f) {
      const dome = () => { c.moveTo(-13.1, ce + 1); c.bezierCurveTo(-14.4, -20.6, 14.4, -20.6, 13.1, ce + 1); c.closePath(); };
      c.fillStyle = hr; c.beginPath(); dome(); c.fill();
      if (lod > 1) { moon(c, dome, 0, -7.5, 14, L, 4.2, hrD); c.fillStyle = hrL; c.beginPath(); c.moveTo(-1, -14.2); c.quadraticCurveTo(6, -15.4, 10, -10.4); c.quadraticCurveTo(5, -12.9, -1, -14.2); c.fill(); }
      c.lineWidth = w; c.beginPath(); dome(); c.stroke();
      if (lod > 1) { c.lineWidth = w * 0.6; c.globalAlpha = 0.4; c.beginPath(); for (const x of [-7, -3.4, 3.4, 7]) { c.moveTo(x, ce - 0.2); c.quadraticCurveTo(x * 0.7, -11, x * 0.18, -13.4); } c.stroke(); c.globalAlpha = 1; } // 묶은 곳으로 모이는 머리결
      const band = () => { c.beginPath(); c.moveTo(-13.3, ce - 0.6); c.quadraticCurveTo(0, ce + 1.8, 13.3, ce - 0.6); c.lineTo(13.3, ce + 1.5); c.quadraticCurveTo(0, ce + 4, -13.3, ce + 1.5); c.closePath(); };
      c.fillStyle = ht; band(); c.fill(); if (lod > 1) { c.fillStyle = htD; c.beginPath(); c.moveTo(-13.3, ce - 0.6); c.quadraticCurveTo(-9, ce + 0.3, -6, ce + 0.7); c.lineTo(-6, ce + 3); c.quadraticCurveTo(-9, ce + 2.5, -13.3, ce + 1.5); c.fill(); }
      c.lineWidth = w; band(); c.stroke();
    } else {
      // 캡 뒷면: 크라운이 뒤통수를 덮고, 아랫단 가운데에 조절 구멍과 끈
      const crown = () => { c.moveTo(-13.2, ce + 0.6); c.bezierCurveTo(-14.6, -21.4, 14.6, -21.4, 13.2, ce + 0.6); c.quadraticCurveTo(0, ce + 6.2, -13.2, ce + 0.6); };
      c.fillStyle = ht; c.beginPath(); crown(); c.fill();
      if (lod > 1) { moon(c, crown, 0, -7.5, 14.2, L, 4.2, htD); c.fillStyle = htL; c.beginPath(); c.ellipse(6.4, -13.4, 3.2, 1.3, 0.5, 0, TAU); c.fill(); }
      c.lineWidth = w; c.beginPath(); crown(); c.stroke();
      c.fillStyle = hr; c.beginPath(); c.moveTo(-3.7, ce + 3.5); c.bezierCurveTo(-3.7, ce - 1.6, 3.7, ce - 1.6, 3.7, ce + 3.5); c.closePath(); c.fill(); c.lineWidth = w * 0.85; c.stroke(); // 조절 구멍으로 머리카락이 보인다
      c.fillStyle = htL; c.beginPath(); c.roundRect(-4.6, ce + 2.1, 9.2, 1.9, 0.9); c.fill(); c.stroke(); // 끈
      if (lod > 1) { c.fillStyle = LIME; c.beginPath(); c.roundRect(-1.1, ce + 2.3, 2.2, 1.5, 0.6); c.fill(); c.lineWidth = w * 0.6; c.globalAlpha = 0.4; c.beginPath(); for (const s of [-1, 1]) { c.moveTo(s * 0.2, -19.6); c.quadraticCurveTo(s * 7.6, -15, s * 8, ce + 2.6); } c.stroke(); c.globalAlpha = 1; c.fillStyle = htD; c.beginPath(); c.ellipse(0, -19.8, 1.5, 0.9, 0, 0, TAU); c.fill(); } // 라임 표식, 크라운 솔기, 꼭지 단추
    }
    c.restore();
    if (f) ponytail(c, J, Kc, lw, lod, ponyBack(J));
  }

  /* ================================================================
     몸 그리기 (틀 좌표에서). 팔·다리·손·신발은 옆모습과 앞·뒷모습이 같은 도구(kit)를 쓴다
     ================================================================ */
  function kit(c, R, lw, lod) {
    const f = R.f, Kc = R.K, Bd = R.B, [sk, skD, skL] = Kc.skin, [tp, tpD, tpL] = Kc.top, [bt, btD, btL] = Kc.bot, [tr, trD] = Kc.trim, Ar = Bd.arm, Sv = Bd.slv, shade = lod > 0;
    // 손: 바닥을 짚으면 손바닥이 바닥에 닿은 납작한 모양, 아니면 골퍼와 같은 둥근 손등 + 엄지. k = 원근 배율
    const hand = (P, a, flat, far, k = 1) => {
      const r = Bd.hand, col = far ? skD : sk;
      if (flat == null) flat = FLOOR - P[1] < R.h.wrist + 1 && Math.abs(Math.sin(a * RAD)) < 0.35;
      c.save(); c.translate(P[0], P[1]); c.rotate(-a * RAD); if (k !== 1) c.scale(k, k);
      c.beginPath();
      if (flat) { const q = Ar[3]; c.moveTo(-0.6, -q * 0.75); c.quadraticCurveTo(2.6, -q * 0.95, 4.6, -q * 0.3); c.quadraticCurveTo(6.6, q * 0.2, 7.3, q * 0.55); c.quadraticCurveTo(7.9, q + 0.15, 6.9, q + 0.15); c.lineTo(-0.4, q + 0.15); c.closePath(); }
      else { c.ellipse(r * 1.05, 0, r * 1.12, r * 0.9, 0, 0, TAU); c.moveTo(r * 1.56, -r * 1.01); c.ellipse(r * 1.03, -r * 0.82, r * 0.56, r * 0.4, -0.35, 0, TAU); }
      c.strokeStyle = INK; c.lineWidth = lw * 2 / k; c.stroke(); c.fillStyle = col; c.fill();
      if (lod > 1 && !far) {
        if (flat) { c.lineWidth = lw * 0.5; c.globalAlpha = 0.5; c.beginPath(); c.moveTo(4.4, 0.2); c.lineTo(6.6, 0.9); c.stroke(); c.globalAlpha = 1; }
        else { c.fillStyle = skD; c.beginPath(); c.ellipse(r * 0.95, r * 0.42, r * 0.86, r * 0.42, 0, 0, TAU); c.fill(); c.lineWidth = lw * 0.5; c.globalAlpha = 0.5; c.beginPath(); c.moveTo(r * 1.55, -r * 0.3); c.lineTo(r * 2.03, -r * 0.2); c.moveTo(r * 1.61, r * 0.1); c.lineTo(r * 2.09, r * 0.14); c.stroke(); c.globalAlpha = 1; }
      }
      c.restore();
    };
    // 팔: 살 → 반소매 → 소매 끝 띠 → 손. 먼 팔은 한 톤 어둡게. ks = 원근 배율 [어깨, 팔꿈치, 손목](앞·뒷모습)
    const arm = (S, E, Wr, ha, flat, far, ks) => {
      const fa = mid(E, Wr, 0.38), rs = ks ? [Ar[0] * ks[0], Ar[1] * ks[1], Ar[2] * lerp(ks[1], ks[2], 0.38), Ar[3] * ks[2]] : Ar, sr = ks ? [Sv[0] * ks[0], Sv[1] * lerp(ks[0], ks[1], Sv[2])] : Sv;
      if (far) tube(c, [S, E, fa, Wr], rs, skD, lw); else celTube(c, [S, E, fa, Wr], rs, sk, shade && skD, lw, 3, 0, lod > 1 && skL);
      hand(Wr, ha, flat, far, ks ? ks[2] : 1);
      const se = mid(S, E, Sv[2]), n = nrm(S, E), d = [n[1], -n[0]], s0 = add(se, d, -1.2);
      if (far) tube(c, [S, se], sr, tpD, lw, 1); else celTube(c, [S, se], sr, tp, shade && tpD, lw, 1, 0, lod > 1 && tpL);
      c.fillStyle = far ? trD : tr; c.beginPath(); seg(c, s0, se, sr[1], sr[1], 0, 0); c.fill();
    };
    // 운동화(옆에서 본 것): 흰 바탕에 라임 줄(골퍼의 신발 그대로, 발목이 원점). 발끝·뒤꿈치 방향이 있고, toe만큼 발가락 쪽이 젖혀진다(플랭크의 발끝 세우기)
    const shoe = (A, a, toe, far, k = 1) => {
      const col = far ? Kc.white[1] : Kc.white[0], w = lw / K / k;
      c.save(); c.translate(A[0], A[1]); c.rotate(-a * RAD); c.scale(K * k, K * k); c.lineWidth = w * 2;
      const body = () => { c.beginPath(); c.moveTo(-4.2, 5.5); c.lineTo(-4.2, 0.6); c.bezierCurveTo(-4.2, -3, -0.2, -3.6, 2.4, -2.6); if (toe > 4) { c.bezierCurveTo(4.4, -1.9, 6.4, -1.7, 7.5, -0.6); c.quadraticCurveTo(8.5, 2.4, 7.4, 5.5); } else { c.bezierCurveTo(5.8, -1.4, 11, -0.8, 12.8, 2.4); c.quadraticCurveTo(13.6, 5.2, 11.4, 5.5); } c.closePath(); };
      const tip = () => { c.beginPath(); c.moveTo(-0.8, 0); c.lineTo(-1.2, -3.8); c.bezierCurveTo(1.6, -4.7, 5.9, -3.9, 6.1, -1.5); c.quadraticCurveTo(6.2, 0, 4.6, 0); c.closePath(); }; // 발가락 쪽(발볼을 축으로 돈다)
      body(); c.stroke();
      if (toe > 4) { c.save(); c.translate(7.4, 5.5); c.rotate(-toe * RAD); tip(); c.stroke(); c.fillStyle = col; c.fill(); c.fillStyle = Kc.sole[0]; c.beginPath(); c.moveTo(-0.8, 0.1); c.lineTo(-0.9, -1.8); c.lineTo(6, -1.8); c.quadraticCurveTo(6.2, 0.1, 4.6, 0.1); c.fill(); c.restore(); }
      body(); c.fillStyle = col; c.fill();
      if (lod > 1 && !far) { c.fillStyle = Kc.white[1]; c.beginPath(); c.moveTo(-4.2, -0.2); c.quadraticCurveTo(0.9, 3.6, 8.9, 4); c.lineTo(-4.2, 4); c.fill(); }
      c.fillStyle = Kc.sole[0]; c.beginPath(); c.moveTo(-4.2 - w * 0.4, 3.8); if (toe > 4) { c.lineTo(8, 3.8); c.lineTo(7.4, 5.7); } else { c.lineTo(13, 3.8); c.quadraticCurveTo(13.8, 5.5, 11.4, 5.7); } c.lineTo(-4.2 - w * 0.4, 5.7); c.fill();
      if (lod > 1) { c.strokeStyle = far ? '#a9c83a' : LIME; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-1.2, 1.8); c.quadraticCurveTo(3.8, 3.1, toe > 4 ? 6.6 : 8.6, toe > 4 ? 1.2 : 0.4); c.stroke(); c.strokeStyle = INK; }
      c.restore();
    };
    // 앞·뒷모습의 운동화: 발끝(back이면 뒤꿈치)이 카메라 쪽. 발바닥은 정강이가 가리키는 쪽에 있고, 곧게 선 다리는 바닥과 나란하다
    const camShoe = (A, Kn, back, far, k = 1) => {
      const col = far ? Kc.white[1] : Kc.white[0], w = lw / K / k, hw = back ? 4.5 : 5.6, yb = back ? 5.9 : 6.3;
      let a = 90; if (Math.hypot(A[0] - Kn[0], A[1] - Kn[1]) > 4) { const dv = ((Math.atan2(A[1] - Kn[1], A[0] - Kn[0]) / RAD - 90 + 540) % 360) - 180, u = clamp((38 - Math.abs(dv)) / 20, 0, 1); a = 90 + dv * (1 - u * u * (3 - 2 * u)); }
      c.save(); c.translate(A[0], A[1]); c.rotate((a - 90) * RAD); c.scale(K * k, K * k); c.lineWidth = w * 2;
      const body = () => { c.beginPath(); c.moveTo(-hw, yb); if (back) { c.bezierCurveTo(-hw - 0.7, 1.5, -4.2, -3.4, -2.5, -4.5); c.quadraticCurveTo(0, -5.3, 2.5, -4.5); c.bezierCurveTo(4.2, -3.4, hw + 0.7, 1.5, hw, yb); } else { c.bezierCurveTo(-hw - 1, 3.2, -5, -1.8, -3, -3.7); c.quadraticCurveTo(0, -4.9, 3, -3.7); c.bezierCurveTo(5, -1.8, hw + 1, 3.2, hw, yb); } c.closePath(); };
      body(); c.stroke(); c.fillStyle = col; c.fill();
      if (lod > 1 && !far) { c.fillStyle = Kc.white[1]; c.beginPath(); c.moveTo(-hw, yb); c.bezierCurveTo(-hw - 1, 3.2, -5, -1.8, -3, -3.7); c.quadraticCurveTo(-3.4, 2, -2.4, yb); c.fill(); }
      c.fillStyle = Kc.sole[0]; c.beginPath(); c.moveTo(-hw - 0.5, yb - 2.1); c.quadraticCurveTo(0, yb - (back ? 1.9 : 0.9), hw + 0.5, yb - 2.1); c.lineTo(hw - 0.2, yb + 0.2); c.lineTo(-hw + 0.2, yb + 0.2); c.fill();
      if (lod > 1) {
        c.strokeStyle = far ? '#a9c83a' : LIME; c.lineWidth = 1.3; c.beginPath();
        if (back) { c.moveTo(0, -4.4); c.lineTo(0, -0.6); } else { c.moveTo(-3.3, -0.2); c.quadraticCurveTo(0, 2.3, 3.3, -0.2); }
        c.stroke(); c.strokeStyle = INK;
      }
      c.restore();
    };
    const fold = (H, Kn, A, r, col) => { // 무릎을 굽히면 오금 쪽에 접힌 선 하나
      const a = nrm(Kn, H), b = nrm(Kn, A), ix = -a[1] + -b[1], iy = a[0] + b[0], l = Math.hypot(ix, iy);
      if (l > 1.2 || l < 1e-3) return; // 거의 편 다리에는 그리지 않는다
      const k = (1 - l / 1.2) * 0.9; c.strokeStyle = col; c.lineWidth = lw * 0.6; c.globalAlpha = 0.6; c.beginPath(); c.moveTo(Kn[0] + ix / l * r * 0.2, Kn[1] + iy / l * r * 0.2); c.lineTo(Kn[0] + ix / l * r * (0.2 + k), Kn[1] + iy / l * r * (0.2 + k)); c.stroke(); c.globalAlpha = 1; c.strokeStyle = INK;
    };
    // 다리: 남자는 긴 바지, 여자는 맨다리 + 발목 양말 + 몸에 붙는 반바지(밑단 라임 줄)
    // o.fill = 골반과 한 덩어리로 두를 때 골반을 다시 칠하는 함수(옆모습의 가까운 다리), o.open = 뿌리에 선을 긋지 않는다(앞·뒷모습: 골반 색과 이어진다)
    // o.cam = 1 발끝이 카메라 쪽인 신발 · 2 뒤꿈치가 카메라 쪽, o.ks = 원근 배율 [고관절, 무릎, 발목], o.sht = 앞에서 본 반바지 굵기
    const leg = (H, Kn, A, fa, toe, far, Lg, o) => {
      const ks = o.ks, rs = ks ? [Lg[0] * ks[0], Lg[1] * ks[1], Lg[2] * lerp(ks[1], ks[2], 0.4), Lg[3] * ks[2]] : Lg, cap = o.open ? 4 : 1, kA = ks ? ks[2] : 1;
      const foot = () => (o.cam ? camShoe(A, Kn, o.cam === 2, far, kA) : shoe(A, fa, toe, far, kA));
      if (!f) {
        foot(); // 바짓단이 신발 목을 덮는다
        const hem = mid(Kn, A, 0.93), cf = mid(Kn, hem, 0.4), pts = [H, Kn, cf, hem];
        if (far) { tube(c, pts, rs, btD, lw, cap); return; }
        if (o.fill) { tube(c, pts, rs, bt, lw, 1, 1); o.fill(); celTube(c, pts, rs, bt, shade && btD, 0, 1, 2, lod > 1 && btL, 1); }
        else celTube(c, pts, rs, bt, shade && btD, lw, cap, 0, lod > 1 && btL, 1);
        if (lod > 1) fold(H, Kn, A, rs[1], INK);
      } else {
        const cf = mid(Kn, A, 0.36), pts = [H, Kn, cf, A], St = o.sht || Bd.sht, he = mid(H, Kn, St[2]), n = nrm(H, Kn), d = [n[1], -n[0]], h0 = add(he, d, -1.1), sr = ks ? [St[0] * ks[0], St[1] * lerp(ks[0], ks[1], St[2])] : St;
        if (far) tube(c, pts, rs, skD, lw, cap | 2); else { celTube(c, pts, rs, sk, shade && skD, lw, cap | 2, 0, lod > 1 && skL, o.open); if (lod > 1) fold(H, Kn, A, rs[1], '#a05c46'); }
        tube(c, [mid(Kn, A, 0.8), A], [(Lg[3] + 0.6) * kA, (Lg[3] + 0.45) * kA], far ? Kc.white[1] : Kc.white[0], lw, 2); // 발목 양말
        foot(); // 신발이 양말 끝을 덮는다
        if (far) tube(c, [H, he], sr, btD, lw, cap);
        else if (o.fill) { tube(c, [H, he], sr, bt, lw, 1, 1); o.fill(); celTube(c, [H, he], sr, bt, shade && btD, 0, 1, 2, 0, 1); }
        else celTube(c, [H, he], sr, bt, shade && btD, lw, cap, 0, 0, 1);
        c.fillStyle = far ? trD : tr; c.beginPath(); seg(c, h0, he, sr[1], sr[1], 0, 0); c.fill(); // 밑단 라임 줄
      }
    };
    return { hand, arm, shoe, camShoe, leg };
  }
  // 옆모습. 겹치는 순서는 동작마다 정한다
  function drawSide(c, J, M, lw, lod) {
    const R = M.R, f = R.f, Kc = R.K, Bd = R.B, [tp, tpD, tpL] = Kc.top, [bt, btD] = Kc.bot, [tr] = Kc.trim, [, skD] = Kc.skin, Kt = kit(c, R, lw, lod);
    const T = Bd.tor, d0 = J.d0, d1 = J.d1, d2 = J.d2, n0 = ant(d0), n1 = ant(d1), n2 = ant(d2);
    const shade = lod > 0; // 아주 작게 보일 때는 그늘 없이 면만
    c.lineJoin = c.lineCap = 'round'; c.strokeStyle = INK;
    // 골반(바지·반바지의 윗부분): 허리띠 아랫단에서 엉덩이를 돌아 앞까지. 허리띠와 함께 기울어서 골반 기울기가 보인다
    const pv = (x, y) => [J.hip[0] + n0[0] * x + d0[0] * y, J.hip[1] + n0[1] * x + d0[1] * y], wb = R.L.pel - 1, [pf, pb, pd] = Bd.pv;
    const PV = [pv(T[0][0], wb), pv(pf, 1.2), pv(pf * 0.62, -3.6), pv(-0.6, -pd), pv(-pb * 0.82, -3.4), pv(-pb, 0.8), pv(-T[0][1], wb)];
    const pelvis = () => { c.beginPath(); curve(c, PV, 0, 6, 1); c.closePath(); };
    const pc = pv(-0.5, 0), PVL = PV.map(p => [pc[0] + (p[0] - pc[0]) * 0.76 + LT[0] * 1.35, pc[1] + (p[1] - pc[1]) * 0.76 + LT[1] * 1.35]); // 빛 쪽으로 밀어 조금 줄인 골반
    const pelvisFill = () => {
      c.fillStyle = shade ? btD : bt; pelvis(); c.fill();
      if (shade) { c.fillStyle = bt; c.beginPath(); curve(c, PVL, 0, 6, 1); c.closePath(); c.fill(); }
    };
    // 몸통: 목 → 폴로셔츠(척추를 따라 휜다) → 깃 → 골반 → 허리띠(남: 벨트와 버클, 여: 라임 밴드)
    const torso = () => {
      const up = dir(ang(J.nb, J.hd)), nk = Bd.neck;
      tube(c, [add(J.c, d2, -0.6), J.nb, add(J.nb, up, 2.4)], [nk + 0.3, nk, nk], skD, lw);
      const n12 = [n1[0] + n2[0], n1[1] + n2[1]], l12 = Math.hypot(n12[0], n12[1]) || 1; n12[0] /= l12; n12[1] /= l12;
      const C5 = [add(J.w, d0, 0.5), mid(J.w, J.r), J.r, mid(J.r, J.c, 0.52), add(J.c, d2, -2)], N5 = [n0, n1, n12, n2, n2], F = [], Bk = [];
      for (let i = 0; i < 5; i++) { F.push(add(C5[i], N5[i], T[i][0])); Bk.push(add(C5[i], N5[i], -T[i][1])); }
      F.push(add(add(J.c, n2, 2.7), d2, 0.9)); Bk.push(add(add(J.c, n2, -3), d2, 1.3)); // 목 밑: 앞(쇄골)과 뒤(목덜미)
      const top = add(J.c, d2, 2.3), shirt = () => { c.beginPath(); curve(c, F, 0, 5, 1); c.quadraticCurveTo(top[0], top[1], Bk[5][0], Bk[5][1]); curve(c, Bk, 5, 0); c.closePath(); };
      shirt(); c.lineWidth = lw * 2; c.stroke(); c.fillStyle = tp; c.fill();
      if (lod > 0) { // 빛 반대쪽(서 있으면 등, 엎드리면 배)을 따라 그늘, 빛 쪽 가장자리에 밝은 띠
        const back = n12[0] * LT[0] + n12[1] * LT[1] >= 0, S = back ? Bk : F, O = back ? F : Bk, band = (A, B2, k, col) => { c.fillStyle = col; c.beginPath(); curve(c, A, 0, 5, 1); for (let i = 5; i >= 0; i--) { const q = mid(A[i], B2[i], k); c.lineTo(q[0], q[1]); } c.fill(); };
        band(S, O, 0.36, tpD); if (lod > 1) band(O, S, 0.1, tpL);
      }
      // 깃: 목을 두르고 앞에서 뾰족하게 내려온다
      const cl = (x, y) => [J.c[0] + n2[0] * x + d2[0] * y, J.c[1] + n2[1] * x + d2[1] * y];
      c.fillStyle = tr; c.lineWidth = lw * 0.85; c.beginPath(); for (const [x, y] of [[-3.1, 2.5], [2.5, 2.2], [4.7, -2.5], [1.1, 0.1], [-3.3, 0.8]]) { const q = cl(x, y); c.lineTo(q[0], q[1]); } c.closePath(); c.fill(); c.stroke();
      // 골반 선 → 허리띠 → 골반 색 (가까운 다리가 골반과 한 덩어리가 되도록 다리 쪽에서 한 번 더 덮는다)
      pelvis(); c.lineWidth = lw * 2; c.stroke();
      const bq = (x, y) => [J.w[0] + n0[0] * x + d0[0] * y, J.w[1] + n0[1] * x + d0[1] * y], bf = T[0][0] + 0.2, bb = T[0][1] + 0.2;
      c.beginPath(); for (const [x, y] of [[bf, 1], [bf, -1], [-bb, -1], [-bb, 1]]) { const q = bq(x, y); c.lineTo(q[0], q[1]); } c.closePath();
      c.lineWidth = lw * 2; c.stroke(); c.fillStyle = Kc.belt[0]; c.fill();
      if (lod > 1) {
        const back = n0[0] * LT[0] + n0[1] * LT[1] >= 0, a = back ? -bb : bf, b = back ? -bb * 0.35 : bf * 0.35; c.fillStyle = Kc.belt[1]; c.beginPath(); for (const [x, y] of [[a, 1], [a, -1], [b, -1], [b, 1]]) { const q = bq(x, y); c.lineTo(q[0], q[1]); } c.fill();
        if (!f) { c.fillStyle = '#e4e8f2'; c.beginPath(); for (const [x, y] of [[bf + 0.3, 1.1], [bf + 0.3, -1.1], [bf - 1.7, -1.1], [bf - 1.7, 1.1]]) { const q = bq(x, y); c.lineTo(q[0], q[1]); } c.closePath(); c.fill(); c.lineWidth = lw * 0.7; c.stroke(); } // 버클
      }
      pelvisFill();
    };
    const parts = {
      aF: () => Kt.arm(J.s2, J.e2, J.wr2, J.hF, J.flatF, 1), lF: () => Kt.leg(J.hip, J.k2, J.an2, J.fF, J.tF, 1, Bd.leg, {}), T: torso,
      lN: () => Kt.leg(J.hip, J.k, J.an, J.fN, J.tN, 0, Bd.leg, { fill: pelvisFill }), H: () => headSide(c, J, R, lw, lod), aN: () => Kt.arm(J.s, J.e, J.wr, J.hN, J.flatN, 0)
    };
    for (const k of M.order) if (parts[k]) parts[k]();
    return { aN: () => Kt.hand(J.wr, J.hN, J.flatN, 0), aF: () => Kt.hand(J.wr2, J.hF, J.flatF, 1) }; // 소품(밴드·막대)을 쥔 손을 다시 그릴 때
  }
  // 앞모습·뒷모습: 어깨 둘·고관절 둘. 몸통은 척추를 따라 좌우로 휘고, 팔다리는 카메라에 가까울수록 조금 굵게, 겹치는 순서는 깊이 순
  function drawFront(c, J, M, lw, lod) {
    const R = M.R, f = R.f, Kc = R.K, Bd = R.B, F = Bd.fw, [tp, tpD, tpL] = Kc.top, [bt, btD] = Kc.bot, [tr, trD] = Kc.trim, [, skD] = Kc.skin, Kt = kit(c, R, lw, lod), back = J.back, shade = lod > 0;
    const d0 = J.d0, d1 = J.d1, d2 = J.d2, n0 = ant(d0), n1 = ant(d1), n2 = ant(d2), pk = p => 1 + clamp(p[2] || 0, -40, 50) / PD;
    const wt = Math.max(0.5, Math.abs(J.tw[0])), wp = Math.max(0.55, Math.abs(J.tw[1])); // 돌린 만큼 어깨·골반이 좁아 보인다
    c.lineJoin = c.lineCap = 'round'; c.strokeStyle = INK;
    // 골반: 허리띠 아래에서 두 고관절을 감싼다. 옆 선은 허벅지 뿌리의 바깥 가장자리와 딱 이어지게 고관절 자리에서 잰다(몸을 돌려도 어긋나지 않게)
    const wb = R.L.pel - 1, pv = (x, y) => [J.hip[0] + n0[0] * x + d0[0] * y, J.hip[1] + n0[1] * x + d0[1] * y], sx = p => (p[0] - J.hip[0]) * n0[0] + (p[1] - J.hip[1]) * n0[1];
    const lr = (f ? F.leg[0] + 0.45 : F.leg[0]), xr = sx(J.h1) + lr * pk(J.h1), xl = sx(J.h2) - lr * pk(J.h2), xm = (xr + xl) / 2;
    const PV = [pv(F.tor[0] * wp, wb), pv(xr, 0.6), pv(lerp(xm, xr, 0.86), -3.4), pv(xm, -4.6), pv(lerp(xm, xl, 0.86), -3.4), pv(xl, 0.6), pv(-F.tor[0] * wp, wb)];
    const pelvis = () => { c.beginPath(); curve(c, PV, 0, 6, 1); c.closePath(); };
    const pc = pv(0, 0.6), PVL = PV.map(p => [pc[0] + (p[0] - pc[0]) * 0.8 + LT[0] * 1.5, pc[1] + (p[1] - pc[1]) * 0.8 + LT[1] * 1.1]);
    const pelvisFill = () => { c.fillStyle = shade ? btD : bt; pelvis(); c.fill(); if (shade) { c.fillStyle = bt; c.beginPath(); curve(c, PVL, 0, 6, 1); c.closePath(); c.fill(); } };
    const torso = () => {
      const up = dir(ang(J.nb, J.hd)), nk = Bd.neck;
      tube(c, [add(J.c, d2, -0.6), J.nb, add(J.nb, up, 2.4)], [nk + 0.3, nk, nk], skD, lw);
      const n12 = [n1[0] + n2[0], n1[1] + n2[1]], l12 = Math.hypot(n12[0], n12[1]) || 1; n12[0] /= l12; n12[1] /= l12;
      const C4 = [add(J.w, d0, 0.5), mid(J.w, J.r), J.r, mid(J.r, J.c, 0.55)], N4 = [n0, n1, n12, n2], Wd = [F.tor[0] * wp, F.tor[1] * lerp(wp, wt, 0.4), F.tor[2] * lerp(wp, wt, 0.7), F.tor[3] * wt], Rt = [], Lt = [];
      for (let i = 0; i < 4; i++) { Rt.push(add(C4[i], N4[i], Wd[i])); Lt.push(add(C4[i], N4[i], -Wd[i])); }
      const cap = Bd.slv[0] * 0.66; Rt.push(add(add(J.s, n2, 1.1 * wt), d2, cap)); Lt.push(add(add(J.s2, n2, -1.1 * wt), d2, cap)); // 어깨 위
      const top = add(J.c, d2, 3.3), shirt = () => { c.beginPath(); curve(c, Rt, 0, 4, 1); c.quadraticCurveTo(top[0], top[1], Lt[4][0], Lt[4][1]); curve(c, Lt, 4, 0); c.closePath(); };
      shirt(); c.lineWidth = lw * 2; c.stroke(); c.fillStyle = tp; c.fill();
      if (shade) { // 빛 반대쪽 옆구리를 따라 그늘, 빛 쪽 가장자리에 밝은 띠
        const lit = n12[0] * LT[0] + n12[1] * LT[1] >= 0, S = lit ? Lt : Rt, O = lit ? Rt : Lt, band = (A, B2, k, col) => { c.fillStyle = col; c.beginPath(); curve(c, A, 0, 4, 1); for (let i = 4; i >= 0; i--) { const q = mid(A[i], B2[i], k); c.lineTo(q[0], q[1]); } c.fill(); };
        band(S, O, 0.3, tpD); if (lod > 1) band(O, S, 0.07, tpL);
      }
      const cl = (x, y) => [J.c[0] + n2[0] * x * wt + d2[0] * y, J.c[1] + n2[1] * x * wt + d2[1] * y], poly = pts => { c.beginPath(); for (const [x, y] of pts) { const q = cl(x, y); c.lineTo(q[0], q[1]); } c.closePath(); };
      c.lineWidth = lw * 0.85;
      if (back) { c.fillStyle = tr; c.beginPath(); let q = cl(-nk - 2, -0.9); c.moveTo(q[0], q[1]); let k = cl(0, 3.4); q = cl(nk + 2, -0.9); c.quadraticCurveTo(k[0], k[1], q[0], q[1]); q = cl(nk + 1.5, -2.5); c.lineTo(q[0], q[1]); k = cl(0, 0.4); q = cl(-nk - 1.5, -2.5); c.quadraticCurveTo(k[0], k[1], q[0], q[1]); c.closePath(); c.fill(); c.stroke(); } // 깃의 뒷면
      else { // 깃 두 장과 단추줄
        for (const s of [-1, 1]) { c.fillStyle = s * LT[0] < 0 ? trD : tr; poly([[s * (nk + 0.2), 2.1], [s * (nk + 3.5), -1.2], [s * 0.3, -4.9]]); c.fill(); c.stroke(); }
        if (lod > 1) { const a = cl(0, -4.8), b = cl(0, -10); c.lineWidth = lw * 0.6; c.globalAlpha = 0.55; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.globalAlpha = 1; }
      }
      // 골반 선 → 허리띠(남: 벨트와 버클, 여: 라임 밴드) → 골반 색
      pelvis(); c.lineWidth = lw * 2; c.stroke();
      const bh = F.tor[0] * wp + 0.25, bq = (x, y) => [J.w[0] + n0[0] * x + d0[0] * y, J.w[1] + n0[1] * x + d0[1] * y], quad = (x0, x1, h) => { c.beginPath(); for (const [x, y] of [[x1, h], [x1, -h], [x0, -h], [x0, h]]) { const q = bq(x, y); c.lineTo(q[0], q[1]); } c.closePath(); };
      quad(-bh, bh, 1); c.lineWidth = lw * 2; c.stroke(); c.fillStyle = Kc.belt[0]; c.fill();
      if (lod > 1) {
        const s = n0[0] * LT[0] + n0[1] * LT[1] >= 0 ? -1 : 1; c.fillStyle = Kc.belt[1]; quad(s * bh, s * bh * 0.4, 1); c.fill();
        if (!f) { if (back) { c.fillStyle = Kc.belt[1]; quad(-0.8, 0.8, 1.25); c.fill(); } else { c.fillStyle = '#e4e8f2'; quad(-1.5, 1.5, 1.15); c.fill(); c.lineWidth = lw * 0.7; c.stroke(); } } // 버클(뒤에서는 벨트 고리)
      }
      pelvisFill();
    };
    const sht = f ? [F.leg[0] + 0.45, lerp(F.leg[0], F.leg[1], Bd.sht[2]) + 0.5, Bd.sht[2]] : null, cam = a => (a === a ? 0 : back ? 2 : 1);
    const legP = (H, Kn, A, fa, toe) => () => { const z = (Kn[2] + A[2]) / 2 - H[2]; Kt.leg(H, Kn, A, fa, toe, z < -14, F.leg, { open: 1, cam: cam(fa), ks: [pk(H), pk(Kn), pk(A)], sht }); };
    const armP = (S, E, Wr, ha, flat) => () => Kt.arm(S, E, Wr, ha, !!flat, (E[2] + Wr[2]) / 2 - S[2] < -7, [pk(S), pk(E), pk(Wr)]);
    const parts = {
      aN: armP(J.s, J.e, J.wr, J.hN, J.flatN), aF: armP(J.s2, J.e2, J.wr2, J.hF, J.flatF), lN: legP(J.h1, J.k, J.an, J.fN, J.tN), lF: legP(J.h2, J.k2, J.an2, J.fF, J.tF),
      T: torso, H: () => (back ? headBack : headFront)(c, J, R, lw, lod)
    };
    let order = M.order;
    if (!order) { // 깊이 순: 제 뿌리(어깨·고관절)보다 뚜렷이 뒤로 간 팔다리는 몸통 뒤에, 나머지는 몸통 → 다리 → 머리 → 팔(가까운 것이 위)
      const key = (r, e, w, lim, base) => { const rel = (e[2] + w[2]) / 2 - r[2]; return rel < lim ? rel : base + (r[2] + e[2] + w[2]) * 0.004; };
      const Z = { T: 0, H: 4, aN: key(J.s, J.e, J.wr, -4, 6), aF: key(J.s2, J.e2, J.wr2, -4, 6), lN: key(J.h1, J.k, J.an, -3.5, 1), lF: key(J.h2, J.k2, J.an2, -3.5, 1) };
      order = ['lF', 'lN', 'T', 'H', 'aF', 'aN'].sort((a, b) => Z[a] - Z[b]);
    }
    for (const k of order) if (parts[k]) parts[k]();
    return { aN: () => Kt.hand(J.wr, J.hN, !!J.flatN, 0, pk(J.wr)), aF: () => Kt.hand(J.wr2, J.hF, !!J.flatF, 0, pk(J.wr2)) };
  }
  const drawFigure = (c, J, M, lw, lod) => (J.fr ? drawFront : drawSide)(c, J, M, lw, lod);
  // 몸이 바닥에 드리우는 부드러운 그림자: 바닥 가까이 있는 마디 밑에만 (앞·뒷모습은 눕히기 전의 높이로 재고, 눕힌 자리에 그린다)
  function contactShadow(c, J, col) {
    c.fillStyle = col; c.beginPath(); const Q = J.q;
    const one = (k, r, p, dx) => { const q = Q[k], y = p ? p[1] : q[1], h = FLOOR - y - r; if (h < 3.5) { const kk = 1 - Math.max(0, h) / 3.5, rx = (r + 3.5) * (0.4 + 0.6 * kk), x = (p ? p[0] : q[0]) + (dx || 0), fy = FLOOR + 0.9 + (J[k][1] - q[1]); c.moveTo(x + rx, fy); c.ellipse(x, fy, rx, 1.5 * kk + 0.2, 0, 0, TAU); } };
    for (const k of ['hip', 'w', 'r', 'c', 'e', 'wr', 'e2', 'wr2', 'k', 'k2']) one(k, 4);
    if (J.fr) { for (const k of ['h1', 'h2', 's', 's2']) one(k, 4); one('an', 3.4); one('an2', 3.4); }
    else for (const [k, a] of [['an', J.fN], ['an2', J.fF]]) { one(k, 4.4, add(J[k], dir(a), 3)); one(k, 3.4); }
    one('hd', 8.4);
    c.fill();
  }

  /* ================================================================
     장면: live = 차분한 손그림풍 방(벽·바닥·운동 매트). 한 번 그려 두고 붙이기만 한다
           thumb = 투명 배경에 매트 줄과 그림자만(밝은 카드·어두운 카드 어디에나 놓인다)
     V = 틀 좌표를 화면에 놓는 법: 화면 x = ox + 틀 x × s, y = oy + 틀 y × s. d0·d1 = 바닥이 위아래로 펼쳐진 만큼(앞·뒷모습)
     ================================================================ */
  const ROOM = {
    0: { wall: ['#f4eee1', '#ebe1cf'], sun: 'rgba(255,251,232,.7)', base: ['#fbf8f0', '#d8ccb5'], floor: ['#dfcba9', '#cfb68f'], line: 'rgba(124,92,52,.13)', mat: ['#c9c5ec', '#dedcf6', '#9c97cf'], shadow: 'rgba(58,44,80,.2)', side: ['#e7dcc8', '#d6c8ae', 'rgba(124,92,52,.3)'] },
    1: { wall: ['#272b39', '#20232f'], sun: 'rgba(132,142,206,.1)', base: ['#343a50', '#191b25'], floor: ['#2e2c36', '#25242c'], line: 'rgba(0,0,0,.22)', mat: ['#4f4e85', '#6665a2', '#38376a'], shadow: 'rgba(0,0,0,.34)', side: ['#323749', '#3f465c', 'rgba(0,0,0,.45)'] }
  };
  function paintRoom(c, W, H, V, dark) {
    const P = ROOM[dark ? 1 : 0], s = V.s, fy = V.oy + FLOOR * s, t0 = fy + (V.d0 - 2.6) * s, t1 = fy + (V.d1 + 3.4) * s, wy = t0 - 3.9 * s; // fy = 몸이 닿는 선, t0~t1 = 매트 윗면, wy = 벽과 바닥이 만나는 선
    let g = c.createLinearGradient(0, 0, 0, wy); g.addColorStop(0, P.wall[0]); g.addColorStop(1, P.wall[1]); c.fillStyle = g; c.fillRect(0, 0, W, wy + 1);
    // 오른쪽 위 창에서 비스듬히 들어온 빛
    g = c.createLinearGradient(W * 0.55, 0, W, wy); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.45, P.sun); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g;
    c.beginPath(); c.moveTo(W * 0.62, 0); c.lineTo(W * 0.86, 0); c.lineTo(W * 0.7, wy); c.lineTo(W * 0.4, wy); c.fill();
    c.beginPath(); c.moveTo(W * 0.91, 0); c.lineTo(W * 1.02, 0); c.lineTo(W * 0.9, wy); c.lineTo(W * 0.76, wy); c.fill();
    // 붓 자국: 벽에 옅은 얼룩 몇 개
    let a = 7; const rnd = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
    c.fillStyle = dark ? 'rgba(255,255,255,.018)' : 'rgba(255,255,255,.22)'; for (let i = 0; i < 7; i++) { c.beginPath(); c.ellipse(rnd() * W, rnd() * wy * 0.9, (30 + rnd() * 70) * s * 0.4, (8 + rnd() * 14) * s * 0.4, -0.2 + rnd() * 0.4, 0, TAU); c.fill(); }
    // 바닥 + 마루 줄
    g = c.createLinearGradient(0, wy, 0, H); g.addColorStop(0, P.floor[0]); g.addColorStop(1, P.floor[1]); c.fillStyle = g; c.fillRect(0, wy, W, H - wy);
    c.strokeStyle = P.line; c.lineWidth = Math.max(0.6, 0.3 * s); c.beginPath(); for (let y = wy + 3.2 * s, k = 0; y < H; y += (3.6 + k * 1.5) * s, k++) { c.moveTo(0, y); c.lineTo(W, y); } c.stroke();
    // 걸레받이
    c.fillStyle = P.base[1]; c.fillRect(0, wy - 0.2 * s, W, 0.9 * s); c.fillStyle = P.base[0]; c.fillRect(0, wy - 2.9 * s, W, 2.8 * s);
    // 매트: 윗면(살짝 내려다봄) + 앞쪽 두께
    const x0 = V.ox + V.m0 * s, x1 = V.ox + V.m1 * s, th = 1.5 * s, sk = (2.2 + (V.d1 - V.d0) * 0.18) * s, r = 1.2 * s;
    c.fillStyle = P.shadow; c.beginPath(); c.ellipse((x0 + x1) / 2, t1 + th + 0.5 * s, (x1 - x0) / 2 + 2 * s, 1.6 * s, 0, 0, TAU); c.fill();
    c.fillStyle = P.mat[2]; c.beginPath(); c.roundRect(x0 - sk, t1 - r, x1 - x0 + sk * 2, th + r, [0, 0, r, r]); c.fill();
    g = c.createLinearGradient(0, t0, 0, t1); g.addColorStop(0, P.mat[0]); g.addColorStop(1, P.mat[1]); c.fillStyle = g;
    c.beginPath(); c.moveTo(x0 + sk * 0.2, t0); c.lineTo(x1 - sk * 0.2, t0); c.lineTo(x1 + sk, t1); c.lineTo(x0 - sk, t1); c.closePath(); c.fill();
    c.strokeStyle = dark ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.6)'; c.lineWidth = Math.max(0.6, 0.35 * s); c.beginPath(); c.moveTo(x0 - sk * 0.9, t1 - 0.2 * s); c.lineTo(x1 + sk * 0.9, t1 - 0.2 * s); c.stroke();
  }
  let rooms = [], ghosts = [];
  function roomFor(W, H, dpr, V, dark) {
    const key = [W, H, dpr, dark ? 1 : 0, V.s.toFixed(3), V.ox.toFixed(1), V.oy.toFixed(1), V.m0.toFixed(1), V.m1.toFixed(1), V.d0.toFixed(1), V.d1.toFixed(1)].join('|');
    let r = rooms.find(x => x.key === key); if (r) return r.cv;
    if (typeof document === 'undefined' || !document.createElement) return null;
    const cv = document.createElement('canvas'); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const c = cv.getContext('2d', { alpha: false }); if (!c) return null; // 불투명하게 만들어 두면 붙일 때 섞는 계산이 없어 빠르다
    c.scale(dpr, dpr); paintRoom(c, W, H, V, dark);
    rooms.push({ key, cv }); if (rooms.length > 4) rooms.shift(); // 큰 그림 몇 장만 기억한다
    return cv;
  }
  // 그 동작을 화면(W×H)에 놓는 법: 동작이 지나는 범위가 다 들어오게 맞추고, 바닥은 아래쪽에 둔다
  const PAD = { live: [7, 6, 11], thumb: [3.5, 2.5, 4.5] }; // [옆, 위, 바닥 아래]
  function viewOf(M, W, H, kind) {
    const F = fitOf(M), [px, pt, pb0] = PAD[kind], pb = pb0 + F.d1, bw = F.x1 - F.x0 + px * 2, bh = FLOOR - F.y0 + pt + pb, s = Math.min(W / bw, H / bh);
    const slack = H - bh * s, cx = (F.x0 + F.x1) / 2, mw = Math.max(F.x1 - F.x0 + 10, kind === 'live' ? 112 : 0);
    return { s, ox: W / 2 - cx * s, oy: H - pb * s - slack * 0.3 - FLOOR * s, m0: cx - mw / 2, m1: cx + mw / 2, d0: F.d0, d1: F.d1 };
  }

  /* ================================================================
     소품: 벽·쿠션·밴드 고리는 몸보다 먼저, 밴드·막대는 몸 위에 그리고 그것을 쥔 손을 다시 덮는다
     ================================================================ */
  const PROP = { cush: ['#ffb9a0', '#ee8d77', '#ffdccf'], band: ['#35c9b6', '#1c8f83', '#9af0e3'], shaft: ['#eef1f7', '#a9b2cb'], grip: '#3a3546', ring: ['#dfe3ee', '#7d859c'] };
  function propsUnder(c, M, J0, lw, dark, thumb) {
    const R = M.R, P = ROOM[dark ? 1 : 0];
    for (const [kind, o] of M.P.props || []) {
      if (kind === 'wall') { // 옆에서 본 벽: x에서 바깥쪽으로 이어지는 면 + 걸레받이
        const x = posOf(R, [o.x, FLOOR])[0], x0 = o.side < 0 ? x - 400 : x;
        c.fillStyle = thumb ? (dark ? 'rgba(150,146,214,.28)' : 'rgba(126,118,170,.2)') : P.side[0]; c.fillRect(x0, -300, 400, FLOOR + 300.7);
        if (!thumb) { c.fillStyle = P.side[1]; c.fillRect(x0, FLOOR - 2.9, 400, 3.6); }
        c.fillStyle = thumb ? 'rgba(74,45,34,.35)' : P.side[2]; c.fillRect(o.side < 0 ? x - 0.55 : x, -300, 0.55, FLOOR + 300.7);
      } else if (kind === 'cushion') { // 무릎 밑의 납작한 쿠션
        const p = J0[o.at]; if (!p) continue; const w = o.w || 18, h = o.h || 3, x = p[0] - w / 2, y = FLOOR - h;
        c.strokeStyle = INK; c.lineWidth = lw * 2; c.beginPath(); c.roundRect(x, y - 0.4, w, h + 1, 1.5); c.stroke(); c.fillStyle = PROP.cush[1]; c.fill();
        c.fillStyle = PROP.cush[0]; c.beginPath(); c.roundRect(x, y - 0.4, w, h * 0.66, 1.4); c.fill();
        c.fillStyle = PROP.cush[2]; c.beginPath(); c.roundRect(x + 2, y + 0.1, w - 7, 0.7, 0.35); c.fill();
      } else if (kind === 'band' && o.from) { // 밴드를 건 고리
        const a = posOf(R, o.from); c.strokeStyle = INK; c.lineWidth = lw * 2; c.beginPath(); c.roundRect(a[0] - 1.2, a[1] - 2.8, 2.4, 5.6, 0.9); c.stroke(); c.fillStyle = PROP.ring[1]; c.fill();
        c.fillStyle = PROP.ring[0]; c.beginPath(); c.arc(a[0], a[1], 1.1, 0, TAU); c.fill();
      }
    }
  }
  function propsOver(c, M, J, lw, hands) {
    const R = M.R, line = (a, b, w, col, g) => { c.strokeStyle = col; c.lineWidth = w + g; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); };
    for (const [kind, o] of M.P.props || []) {
      if (kind === 'band') { // 팽팽한 밴드: 고리에서 손까지
        const a = o.from && posOf(R, o.from), b = at(J, o.to); if (!a || !b) continue;
        c.lineCap = 'round'; line(a, b, 1.5, INK, lw * 2); line(a, b, 1.5, PROP.band[0], 0); c.lineCap = 'butt'; line(mid(a, b, 0.04), mid(a, b, 0.9), 0.45, PROP.band[2], 0); c.lineCap = 'round';
      } else if (kind === 'stick') { // 막대·골프채: 두 점을 잇고 ext만큼 더 뻗는다
        let a = at(J, o.a), b = typeof o.b === 'string' ? at(J, o.b) : o.b && posOf(R, o.b); if (!a || !b) continue;
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, u = [dx / l, dy / l], e = o.ext || [0, 0], a0 = add(a, u, -e[0]), b0 = add(b, u, e[1]);
        c.lineCap = 'round'; line(a0, b0, 1, INK, lw * 2); line(a0, b0, 1, o.club ? PROP.shaft[0] : '#d9b98a', 0);
        if (o.club) {
          const g1 = add(a0, u, 11); line(a0, g1, 1.9, INK, lw * 2); line(a0, g1, 1.9, PROP.grip, 0); // 그립
          c.save(); c.translate(b0[0], b0[1]); c.rotate(Math.atan2(u[1], u[0]) - Math.PI / 2); c.strokeStyle = INK; c.lineWidth = lw * 2; c.beginPath(); c.moveTo(-0.9, -0.8); c.lineTo(0.9, -0.8); c.lineTo(1.9, 4.2); c.quadraticCurveTo(0, 5, -1.9, 4); c.closePath(); c.stroke(); c.fillStyle = PROP.shaft[0]; c.fill(); c.fillStyle = PROP.shaft[1]; c.beginPath(); c.moveTo(-0.9, -0.8); c.lineTo(-0.2, -0.8); c.lineTo(-0.7, 4.4); c.lineTo(-1.9, 4); c.fill(); c.restore(); // 헤드
        }
      } else continue;
      for (const h of o.hold || []) { const k = ALIAS[h] || h; if (hands && hands[k]) hands[k](); }
    }
  }

  /* ================================================================
     표시(live): 움직임 화살표 · 힘 주는 부위의 빛 · 골반 수평선 / 단계 번호 점 / 흔한 실수의 붉은 자리와 ✕ / 끝 자세 윤곽(ghost)
     ================================================================ */
  const MARK = {
    0: { arrow: '#3f68ff', edge: '#ffffff', glow: '255,140,26', lvl: LIME, ref: 'rgba(60,44,30,.55)', ghost: '#4a5ad0' },
    1: { arrow: '#a9b8ff', edge: '#10131c', glow: '255,160,60', lvl: LIME, ref: 'rgba(255,255,255,.6)', ghost: '#c9d2ff' }
  };
  // 화살표가 지나는 길(틀 좌표). 동작마다 한 번 구해 둔다. marks.arrow를 비우면 가장 많이 움직이는 관절 하나
  function arrowsOf(M, swap) {
    const key = swap ? '_ar1' : '_ar0'; if (M[key]) return M[key];
    const out = (M[key] = []), spec = (M.P.marks || {}).arrow; if (spec === 0 || spec === false || M.bad) return out;
    const N = 8, Js = []; for (let i = 0; i <= N; i++) Js.push(solve(M, vecAt(M.keys, i / N, new Array(NV)), swap));
    const len = k => { let s = 0; for (let i = 1; i <= N; i++) s += Math.hypot(Js[i][k][0] - Js[i - 1][k][0], Js[i][k][1] - Js[i - 1][k][1]); return s; };
    let list = spec == null ? null : Array.isArray(spec) ? spec : [spec];
    if (!list) { let best = null, bl = 7; for (const k of ['wr', 'wr2', 'an', 'an2', 'k', 'k2', 'e', 'e2', 'hip', 'c', 'hd']) { const l = len(k) * (k === 'hd' || k === 'c' ? 0.7 : 1); if (l > bl) { bl = l; best = k; } } list = best ? [best] : []; }
    const Jm = Js[N >> 1], ctr = mid(Jm.hip, Jm.c);
    for (const a0 of list.slice(0, 2)) {
      let a = typeof a0 === 'string' ? { j: a0 } : a0; if (!a || !PTS.includes(a.j)) continue;
      if (swap && spec != null && /^(e|wr|k|an)2?$/.test(a.j)) a = Object.assign({}, a, { j: a.j.slice(-1) === '2' ? a.j.slice(0, -1) : a.j + '2' }); // 번갈아 하는 옆모습 동작의 홀수 번: 적어 둔 화살표도 바뀐 쪽 팔다리를 따라간다(알아서 고른 화살표는 이미 바뀐 자세에서 고른 것)
      if (a.turn) { const p = Jm[a.j], r = a.r || 10, pts = []; for (let i = 0; i <= 8; i++) { const q = ((a.from || 0) + a.turn * i / 8) * RAD; pts.push([p[0] + Math.cos(q) * r, p[1] - Math.sin(q) * r]); } out.push({ pts }); continue; }
      let pts = Js.map(J => J[a.j]); if (a.span) { pts = []; for (let i = 0; i <= N; i++) pts.push(solve(M, vecAt(M.keys, lerp(a.span[0], a.span[1], i / N), new Array(NV)), swap)[a.j]); } // span = 길의 일부만(시각 t의 범위)
      const A0 = pts[0], B0 = pts[N], m = mid(A0, B0); let ux = B0[0] - A0[0], uy = B0[1] - A0[1]; const cl = Math.hypot(ux, uy); if (cl < 0.8) continue; ux /= cl; uy /= cl;
      if (!a.span && len(a.j) < 12) { const h = Math.max(4.8, cl / 2 + 1.5); pts = [add(m, [ux, uy], -h), m, add(m, [ux, uy], h)]; } // 조금만 움직이는 관절: 방향이 보이게 곧은 화살표로
      const off = a.off == null ? 6.5 : a.off, sg = ((m[0] - ctr[0]) * -uy + (m[1] - ctr[1]) * ux >= 0 ? 1 : -1) * (a.side || 1); // 몸의 바깥쪽으로 띄운다
      const ah = a.ahead || 0; // ahead = 길을 움직이는 방향으로 앞세운다(음수면 뒤에서 미는 자리). 몸에 가리지 않는 빈 곳에 두려고
      out.push({ pts: pts.map(p => [p[0] - uy * off * sg + ux * ah, p[1] + ux * off * sg + uy * ah]) });
    }
    return out;
  }
  function drawArrow(c, a, C, k) { // k = 굵기(틀 단위)
    const p = a.pts, n = p.length - 1, T = p[n]; let dx = T[0] - p[n - 1][0], dy = T[1] - p[n - 1][1]; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
    const hl = k * 2.9, hw = k * 1.9, B = [T[0] - dx * hl, T[1] - dy * hl], q = p.filter((v, i) => i < n && Math.hypot(v[0] - T[0], v[1] - T[1]) > hl); q.push([T[0] - dx * hl * 0.9, T[1] - dy * hl * 0.9]);
    const line = () => { c.beginPath(); if (q.length > 1) curve(c, q, 0, q.length - 1, 1); }, head = g => { c.beginPath(); c.moveTo(T[0] + dx * g * 1.7, T[1] + dy * g * 1.7); c.lineTo(B[0] - dy * (hw + g) - dx * g, B[1] + dx * (hw + g) - dy * g); c.lineTo(B[0] + dy * (hw + g) - dx * g, B[1] - dx * (hw + g) - dy * g); c.closePath(); };
    c.lineCap = c.lineJoin = 'round';
    c.strokeStyle = C.edge; c.lineWidth = k * 1.84; line(); c.stroke(); c.fillStyle = C.edge; head(k * 0.42); c.fill();
    c.strokeStyle = C.arrow; c.lineWidth = k; line(); c.stroke(); c.fillStyle = C.arrow; head(0); c.fill();
  }
  // 힘 주는 부위의 자리. 옆모습: s = '' 가까운 쪽 · '2' 먼 쪽. 앞·뒷모습: s = '' 화면 오른쪽 · '2' 왼쪽, 보이는 면에 있는 부위만(앞에서는 등·햄스트링이 안 보인다)
  const thigh = (H, Kn, t, k) => { const dx = Kn[0] - H[0], dy = Kn[1] - H[1], l = Math.hypot(dx, dy) || 1; return [H[0] + dx * t + dy / l * k, H[1] + dy * t - dx / l * k]; };
  const GLOW = {
    abs: J => (J.fr ? (J.back ? null : mid(J.w, J.r)) : add(mid(J.w, J.r), ant(J.d1), 2.8)),
    oblique: (J, s, R) => (J.fr ? add(mid(J.w, J.r), ant(J.d1), (s ? -1 : 1) * R.B.fw.tor[1] * 0.72) : mid(J.w, J.r)),
    tspine: J => (J.fr ? (J.back ? mid(J.r, J.c, 0.55) : null) : add(mid(J.r, J.c, 0.5), ant(J.d2), -3)),
    glute: (J, s) => (J.fr ? (J.back ? add(J[s ? 'h2' : 'h1'], J.d0, 0.5) : add(J[s ? 'h2' : 'h1'], ant(J.d0), (s ? -1 : 1) * 3)) : add(J.hip, ant(J.d0), -3.6)),
    shoulder: (J, s) => J['s' + s], forearm: (J, s) => mid(J['e' + s], J['wr' + s]),
    ham: (J, s) => (J.fr ? (J.back ? mid(J[s ? 'h2' : 'h1'], J['k' + s]) : null) : thigh(J.hip, J['k' + s], 0.5, -2.6)),
    quad: (J, s) => (J.fr ? (J.back ? null : mid(J[s ? 'h2' : 'h1'], J['k' + s])) : thigh(J.hip, J['k' + s], 0.5, 2.6)),
    hipflex: (J, s) => (J.fr ? (J.back ? null : mid(J[s ? 'h2' : 'h1'], J['k' + s], 0.12)) : thigh(J.hip, J['k' + s], 0.14, 3.2))
  };
  const PAIR = { oblique: 1, glute: 1, shoulder: 1, forearm: 1, ham: 1, quad: 1, hipflex: 1 };
  function glows(M, J) {
    const SC = window.SC, ex = SC && SC.EX && SC.EX[M.id], mus = ex && ex.mus, out = []; if (!mus) return out;
    const ov = (M.P.marks || {}).glow || {};
    for (const k of Object.keys(mus).sort((a, b) => mus[b] - mus[a])) {
      const o = ov[k]; if (o === 0 || o === false || !GLOW[k]) continue;
      const pts = Array.isArray(o) || (typeof o === 'string' && !/^[NFRLB]$/.test(o)) ? [at(J, o)]
        : (o === 'N' || o === 'R' ? [''] : o === 'F' || o === 'L' ? ['2'] : o === 'B' || (J.fr && PAIR[k]) ? ['', '2'] : ['']).map(s => GLOW[k](J, s, M.R));
      for (const p of pts) if (p && out.length < 5) out.push({ p, w: clamp(Math.round(mus[k]), 1, 3), k: pts.length > 1 ? 0.8 : 1 }); // 양쪽에 찍는 빛은 조금 작게(가운데에서 한 덩어리로 뭉치지 않게)
    }
    return out;
  }
  function drawGlow(c, g, C, t) { // 무게 3은 크고 진하게, 1은 작고 옅게. 끝 자세로 갈수록 조금 더 밝아진다
    const r = [0, 6.2, 8, 9.8][g.w] * (g.k || 1), a = [0, 0.4, 0.58, 0.74][g.w] * (0.7 + 0.3 * t), gr = c.createRadialGradient(g.p[0], g.p[1], 0, g.p[0], g.p[1], r);
    gr.addColorStop(0, `rgba(${C.glow},${a.toFixed(3)})`); gr.addColorStop(0.55, `rgba(${C.glow},${(a * 0.55).toFixed(3)})`); gr.addColorStop(1, `rgba(${C.glow},0)`);
    c.fillStyle = gr; c.beginPath(); c.arc(g.p[0], g.p[1], r, 0, TAU); c.fill();
  }
  // 골반 수평선(수평계): 골반과 함께 기우는 라임 줄 + 가운데 방울. 점선은 시작 자세의 기울기
  function drawLevel(c, J, J0, C) {
    const p = J.fr ? J.hip : J.w, h = J.fr ? 15.5 : 11.5, u = ant(J.d0), u0 = ant(J0.d0), ln = (v, k) => { c.beginPath(); c.moveTo(p[0] - v[0] * h * k, p[1] - v[1] * h * k); c.lineTo(p[0] + v[0] * h * k, p[1] + v[1] * h * k); c.stroke(); };
    c.lineCap = 'round'; c.setLineDash([1.3, 1.5]); c.strokeStyle = C.ref; c.lineWidth = 0.55; ln(u0, 1.12); c.setLineDash([]);
    c.strokeStyle = INK2; c.lineWidth = 2.2; ln(u, 1); c.strokeStyle = C.lvl; c.lineWidth = 1.3; ln(u, 1);
    c.fillStyle = '#ffffff'; c.strokeStyle = INK2; c.lineWidth = 0.45; c.beginPath(); c.arc(p[0], p[1], 1.75, 0, TAU); c.fill(); c.stroke();
  }
  // 흔한 실수: 틀린 곳을 붉게 물들이고 작은 ✕
  function drawBad(c, M, J) {
    const X = M.bad, p = at(J, X.red), q = at(J, X.x) || (p && [p[0], p[1] - 11]);
    if (p) { const g = c.createRadialGradient(p[0], p[1], 0, p[0], p[1], 10.5); g.addColorStop(0, 'rgba(240,48,58,.62)'); g.addColorStop(0.55, 'rgba(240,48,58,.34)'); g.addColorStop(1, 'rgba(240,48,58,0)'); c.fillStyle = g; c.beginPath(); c.arc(p[0], p[1], 10.5, 0, TAU); c.fill(); }
    if (q) { c.fillStyle = '#ffffff'; c.beginPath(); c.arc(q[0], q[1], 4, 0, TAU); c.fill(); c.fillStyle = '#ea2f3c'; c.beginPath(); c.arc(q[0], q[1], 3.35, 0, TAU); c.fill(); c.strokeStyle = '#ffffff'; c.lineWidth = 1.05; c.lineCap = 'round'; c.beginPath(); c.moveTo(q[0] - 1.5, q[1] - 1.5); c.lineTo(q[0] + 1.5, q[1] + 1.5); c.moveTo(q[0] + 1.5, q[1] - 1.5); c.lineTo(q[0] - 1.5, q[1] + 1.5); c.stroke(); }
  }
  // 끝 자세의 윤곽: 따로 그려 한 색으로 바꾼 뒤(속은 아주 옅게) 바깥 선만 남긴다. 동작마다 한 장을 기억해 두고 붙인다
  function ghostFor(M, W, H, dpr, V, flip, swap, dark, lw) {
    const key = [M.key, W, H, dpr, flip ? 1 : 0, swap ? 1 : 0, dark ? 1 : 0, V.s.toFixed(3)].join('|'), r = ghosts.find(x => x.key === key); if (r) return r.cv;
    if (typeof document === 'undefined' || !document.createElement) return null;
    const pw = Math.round(W * dpr), ph = Math.round(H * dpr), mk = () => { const cv = document.createElement('canvas'); cv.width = pw; cv.height = ph; return cv; };
    const a = mk(), g = a.getContext('2d'), b = mk(), h = b.getContext('2d'), o = mk(), q = o.getContext('2d'); if (!g || !h || !q) return null;
    const s = V.s; if (flip) g.setTransform(-dpr * s, 0, 0, dpr * s, dpr * (W - V.ox), dpr * V.oy); else g.setTransform(dpr * s, 0, 0, dpr * s, dpr * V.ox, dpr * V.oy);
    drawFigure(g, solve(M, vecAt(M.keys, 1, new Array(NV)), swap), M, lw, 0);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = MARK[dark ? 1 : 0].ghost; g.fillRect(0, 0, pw, ph);
    const d = Math.max(1, Math.round(1.15 * dpr)); for (let i = 0; i < 8; i++) q.drawImage(a, Math.round(Math.cos(i * 0.7854) * d), Math.round(Math.sin(i * 0.7854) * d));
    q.globalCompositeOperation = 'destination-out'; q.drawImage(a, 0, 0);
    h.globalAlpha = 0.13; h.drawImage(a, 0, 0); h.globalAlpha = 0.72; h.drawImage(o, 0, 0);
    ghosts.push({ key, cv: b }); if (ghosts.length > 3) ghosts.shift();
    return b;
  }
  // 단계 목록: [t, 설명 줄 번호, 부위]. 그 난이도의 설명 줄 수를 넘는 것은 뺀다(guide와 paint가 같은 목록을 본다)
  function stepsOf(P, id, lv) { const SC = window.SC, x = SC && SC.exAt && SC.EX && SC.EX[id] ? SC.exAt(id, lv) : null, n = x && x.cues ? x.cues.length : 3; return (P.steps || []).filter(s => Array.isArray(s) && s[1] >= 0 && s[1] < n).slice(0, 3); }

  /* ================================================================
     밖에서 쓰는 것
     ================================================================ */
  function has(id, lv) { try { return !!tableOf(id, lv); } catch (e) { dbg(e); return false; } }
  function aspect(id, lv, kind) {
    try {
      if (kind !== 'live') return 200 / 130;
      const M = moveOf(id, lv, 'm'); if (!M) return 200 / 130;
      const F = fitOf(M), [px, pt, pb] = PAD.live;
      return Math.round(clamp((F.x1 - F.x0 + px * 2) / (FLOOR - F.y0 + pt + pb + F.d1), 1.3, 2.3) * 100) / 100;
    } catch (e) { dbg(e); return 200 / 130; }
  }
  const tmpP = new Array(NV);
  function paint(canvas, spec, t = 1, k = 0) {
    let c = null;
    try {
      if (!canvas || typeof canvas.getContext !== 'function' || !spec || typeof spec !== 'object') return false;
      const g = spec.gender === 'f' ? 'f' : 'm', kind = spec.kind === 'live' ? 'live' : 'thumb';
      const bi = Number.isInteger(spec.bad) && spec.bad >= 0 ? spec.bad : -1, M = (bi >= 0 && moveOf(spec.id, spec.lv, g, bi)) || moveOf(spec.id, spec.lv, g); if (!M) return false;
      const W = canvas.clientWidth, H = canvas.clientHeight; if (!(W > 0) || !(H > 0)) return false;
      const dpr = clamp(window.devicePixelRatio || 1, 1, 3), pw = Math.round(W * dpr), ph = Math.round(H * dpr);
      if (canvas.width !== pw) canvas.width = pw; if (canvas.height !== ph) canvas.height = ph;
      c = canvas.getContext('2d'); if (!c) return false;
      t = M.bad ? 1 : typeof t === 'number' && t === t ? clamp(t, 0, 1) : 1;
      const V = viewOf(M, W, H, kind), s = V.s, dark = !!spec.dark, fr = M.st.front, odd = M.alt && Math.abs(Math.round(+k || 0)) % 2 === 1;
      const swap = odd && !fr, flip = (spec.side === 1 || spec.side === true) !== (odd && fr); // 번갈아 하는 동작의 홀수 번: 옆모습은 팔다리를 바꾸고, 앞·뒷모습은 좌우를 뒤집는다
      const J = solve(M, vecAt(M.keys, t, tmpP), swap), live = kind === 'live', C = MARK[dark ? 1 : 0];
      c.setTransform(1, 0, 0, 1, 0, 0);
      const room = live ? roomFor(W, H, dpr, V, dark) : null;
      if (room) c.drawImage(room, 0, 0); else { c.clearRect(0, 0, pw, ph); if (live) { c.setTransform(dpr, 0, 0, dpr, 0, 0); paintRoom(c, W, H, V, dark); } }
      // 틀 좌표로. 좌우를 뒤집을 때는 그림의 가운데를 축으로 뒤집고, 빛은 그대로 오른쪽 위에서 오게 한다
      const frame = () => { if (flip) c.setTransform(-dpr * s, 0, 0, dpr * s, dpr * (W - V.ox), dpr * V.oy); else c.setTransform(dpr * s, 0, 0, dpr * s, dpr * V.ox, dpr * V.oy); };
      frame(); LT = [flip ? -0.62 : 0.62, -0.78];
      const lod = s < 0.5 ? 0 : s < 1.25 ? 1 : 2, lw = clamp(1.25 / s, 0.69, 1.9); // 선은 화면에서 1.2~1.7px쯤
      if (!live) { c.fillStyle = dark ? 'rgba(150,146,214,.5)' : 'rgba(138,132,200,.45)'; c.beginPath(); c.roundRect(V.m0, FLOOR + 0.4 + V.d0, V.m1 - V.m0, 3 + V.d1 - V.d0, 1.5); c.fill(); }
      const J0 = M['_j0' + (swap ? 1 : 0)] || (M['_j0' + (swap ? 1 : 0)] = solve(M, vecAt(M.keys, 0, new Array(NV)), swap));
      if (M.P.props) propsUnder(c, M, J0, lw, dark, !live);
      if (spec.ghost && !M.bad) { const gh = ghostFor(M, W, H, dpr, V, flip, swap, dark, lw); if (gh) { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(gh, 0, 0); frame(); } }
      contactShadow(c, J, live ? ROOM[dark ? 1 : 0].shadow : 'rgba(30,26,60,.2)');
      const hands = drawFigure(c, J, M, lw, lod);
      if (M.P.props) propsOver(c, M, J, lw, hands);
      if (live && !M.bad && (spec.marks == null || spec.marks)) { // 표시: 빛 → 수평선 → 화살표
        const mk = M.P.marks || {}, ex = window.SC && window.SC.EX && window.SC.EX[M.id];
        for (const gl of glows(M, J)) drawGlow(c, gl, C, t);
        if (mk.level == null ? ex && ex.goal === 'pelvis' : mk.level) drawLevel(c, J, J0, C);
        c.globalAlpha = 1 - 0.62 * t * t; for (const a of arrowsOf(M, swap)) drawArrow(c, a, C, clamp(3.4 / s, 1.15, 2.2)); c.globalAlpha = 1; // 끝 자세에 다가갈수록 옅어진다(이미 간 길)
      }
      if (M.bad) drawBad(c, M, J);
      const st = Number.isInteger(spec.step) && !M.bad ? stepsOf(M.P, M.id, spec.lv)[spec.step] : null, sp = st && at(J, st[2]);
      if (sp) { // 번호 점: 글자가 뒤집히지 않게 화면 좌표에서 그린다. 몸에서 띄워 찍었으면 그 부위까지 짧은 줄
        const X = p => [flip ? W - V.ox - p[0] * s : V.ox + p[0] * s, V.oy + p[1] * s], a = X(sp), b0 = Array.isArray(st[2]) ? at(J, st[2][0]) : null, b = b0 && X(b0), r = clamp(4.2 * s, 9, 13);
        c.setTransform(dpr, 0, 0, dpr, 0, 0); c.lineCap = 'round';
        if (b && Math.hypot(a[0] - b[0], a[1] - b[1]) > r + 2) { for (const [w, col] of [[4, INK2], [2, LIME]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); } c.fillStyle = LIME; c.strokeStyle = INK2; c.lineWidth = 1; c.beginPath(); c.arc(b[0], b[1], 2.6, 0, TAU); c.fill(); c.stroke(); }
        c.fillStyle = LIME; c.strokeStyle = INK2; c.lineWidth = 1.5; c.beginPath(); c.arc(a[0], a[1], r, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = INK2; c.font = `800 ${Math.round(r * 1.3)}px system-ui, -apple-system, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(spec.step + 1), a[0], a[1] + r * 0.06);
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      return true;
    } catch (e) {
      dbg(e);
      try { if (c) { for (let i = 0; i < 6; i++) c.restore(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.setLineDash([]); } } catch (e2) { dbg(e2); } // 그리다 멈췄어도 다음 그림에 잘라 내기·변환이 남지 않게
      return false;
    }
  }
  // 익히기 화면용 자료: 단계별 보기에서 멈출 곳(steps)과 흔한 실수(bad). 자세 표에 적힌 것을 돌려주고, 없으면 빈 목록
  // paint의 spec.step·spec.bad에 주는 번호는 여기서 돌려준 목록의 번호와 같다
  function guide(id, lv) {
    try {
      const T = tableOf(id, lv), P = T ? T.P : {};
      return { steps: T ? stepsOf(P, id, lv).map(x => ({ t: clamp(+x[0] || 0, 0, 1), cue: x[1] })) : [], bad: (P.bad || []).filter(x => x && x.pose).slice(0, 2).map(x => ({ key: x.key, text: x.text, fix: x.fix })) };
    } catch (e) { dbg(e); return { steps: [], bad: [] }; }
  }
  function free() { moves = {}; fits = {}; rooms = []; ghosts = []; }
  const api = { v: 1, has, aspect, paint, guide, free };
  // 시험·실험실용(밖에서 쓰는 약속이 아니다): 자세 표와 풀이를 들여다본다
  Object.defineProperty(api, '_', { value: { POSES, RIG, BONE, moveOf, vecAt, solve, viewOf, fitOf, at, arrowsOf, glows, NV, FLOOR, PTS }, enumerable: false });
  return api;
})();
