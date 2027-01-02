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

## 배포 순서에 따른 회귀 검사

320×568 화면에서 상세 분석 참여 없이 10분과 30분을 각각 골라 실제 브라우저가 작성한 요청을 로컬 Firestore로 전달했다. 날짜별 일반 집계 71개 키와 첫 방문 1개 키는 공통 규칙 변경 전후 모두 승인됐다. 변경 전에는 새 버튼의 노출 2개와 선택 1개만 별도 요청에서 거절됐다. 변경 후에는 각 시나리오의 키 75개가 모두 승인됐다. 운영 전송과 과거 자료 보정은 실행하지 않았다.

공통 전송기에서 바로얼라인은 상태 행을 도입한 뒤 처음 실행할 때 종전 작업의 확인 시각을 재사용하지 않는다. 실제 수신 점검은 새 예약 실행의 승인 키 수, HTTP 상태와 프로젝트의 같은 날짜 상태 행을 대조한다. 마감 날짜를 재전송할 때 같은 중복 방지 키를 쓰므로 재실행 횟수를 사용량으로 세지 않는다.

## 골퍼 메이커 v71.7과의 통합

배포 준비 중 공통 저장소가 `775f853`으로 바뀌었다. 이 버전의 골퍼 메이커 규칙과 전송 로직을 기준으로 바로얼라인 버튼 노출·선택 4개 키를 추가했다. 두 앱의 클라우드 저장 실패 속성 차이를 유지한다. 바로얼라인의 `workout_save_failed`와 골퍼 메이커의 `client_error_observed`는 각각 고유한 오류 분류를 사용한다.

운영 상태 행은 마감일별로 한 번, 당일에는 해당 날짜의 키 수가 바뀔 때 새로 남는다. 두 앱 모두 v2 전송 확인 기록을 사용한다. 당일 상태 행 시각과 최신 예약 작업 시각은 다를 수 있다. 같은 날 빈 집계가 승인된 뒤 변동이 없으면 재전송을 생략한다. 승인된 상태 행의 `MAX(keys_sent)`와 실제 작업 로그를 함께 본다.

공개 후 공통 작업의 `mode=qa`, `qa_app=baro`는 운영 Firestore 쓰기를 차단한 격리 브라우저에서 10분·30분 노출, 10분 선택과 운동 시작, 직접 중단을 검사한다. 서버에서 `traffic_class=qa`인 합계만 보내며 운영 참여자의 상세 이벤트와 구분한다. HTTP 수신 승인과 분석 프로젝트에서의 실제 조회를 각각 확인한다.
