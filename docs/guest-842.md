# 2027년 1월 2일 비회원 집계 점검

프로젝트 934187의 전송은 골퍼 메이커 저장소에서 처리한다. 한국 시간 기준 12월 26일부터 1월 2일 오전까지 GitHub 예약 실행 알림을 일별 7회, 당일 30회 검토했다.

|대상일|당일 집계|마감 집계|
|---|---|---|
|12월 27일|배포 후 10시 52분, 16시 51분, [23시 52분](https://github.com/crazydann/golfer_maker/actions/runs/52125795966)에 전체 묶음 HTTP 200 및 수신 건수 일치|[28일](https://github.com/crazydann/golfer_maker/actions/runs/52169121574)과 [29일](https://github.com/crazydann/golfer_maker/actions/runs/52418657777) 모두 승인|
|12월 28일~1월 1일|[28일 첫 예약](https://github.com/crazydann/golfer_maker/actions/runs/52158122660)부터 각각 4·3·4·3·4회, 모두 `empty · no upload`|[28일](https://github.com/crazydann/golfer_maker/actions/runs/52418657777), [29일](https://github.com/crazydann/golfer_maker/actions/runs/52625539888), [30일](https://github.com/crazydann/golfer_maker/actions/runs/52850833467), [31일](https://github.com/crazydann/golfer_maker/actions/runs/53044715882), [1일](https://github.com/crazydann/golfer_maker/actions/runs/53208454275) 마감 모두 빈 원본으로 업로드 생략|

`git diff 39f0370 395ca70`에서 카운터 작성기 `vendor/amplitude/totals.js`, 게스트 판정, 집계 초기화와 증가 경로는 그대로다. 상세 분석 안내를 홈에서 없애고 자동 제안을 새 회원 가입에 한정했다. 두 버전의 첫 방문 → 30초 체험 → 돌아가기 → pagehide를 동일한 320px Chromium에서 재생했다. 운영 요청을 차단하고 프로젝트 이름만 demo-golfer-maker로 치환한 실제 commit 본문을 공유 규칙의 로컬 Firestore에 보냈다. 두 버전 모두 재방문 분리 요청 1개 키와 일반 요청 52개 키가 HTTP 200이었다. 첫 실행, 체험 시작과 페이지 열기도 확인했다.

SDK의 익명 이벤트만으로 비회원 집계 자격, 사용량, 거절·GPC, 네트워크 차단 또는 실제 기기에서의 쓰기 거절 여부를 확정할 수 없다. 예약 실행도 정확히 5분 간격으로 보장되지 않는다.

- 두 집계 이벤트에서 service=baro-align, traffic_class=production, metric_key=guest_heartbeat로 상태만 본다. metric_count=1이며 keys_sent는 상태 행을 제외한 전송 키 수다. 0은 빈 집계가 정상 전달됐다는 뜻이다. 상태 행이 없으면 실행 시점, 보류 여부, 읽기와 HTTP 응답을 확인한다. 0으로 대체하지 않는다.
- 행동 차트에서 상태 행과 traffic_class=qa를 뺀다. 오늘은 날짜·키별 MAX, 마감일은 SUM을 사용한다. 기본 집계와 상세 참여 표본은 더하지 않는다.
