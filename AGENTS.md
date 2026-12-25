# 바로얼라인 개발과 검증

- 변경 전에 `docs/CI.md`를 읽고 해당 기능과 관련된 테스트를 유지한다. 앱의 기존 설치·캐시·배포 규칙을 지킨다. `tests/e2e` 의존성은 저장소가 명시한 pnpm과 잠금 파일을 사용한다.
- 앱 파일을 수정하면 기존 버전과 서비스 워커 지문을 확인한다. 운동 기록·인증·카메라·음성 정보는 기기와 승인한 저장 범위에서만 처리한다.
- 모든 변경에서 `tests/*.test.js`의 각 파일을 Node로 실행하고 `node tests/e2e/smoke.js`로 모바일 동선을 확인한다. 계정·WebKit·배포 검증을 건너뛰지 않는다. 공개 후 같은 커밋의 Pages와 `published` 결과를 확인한다.
- 공통 규칙은 `crazydann/golfer_maker`의 `product-standards/`에서 관리한다. 복사본과 원본이 달라지면 차이를 검토하고 동기화 PR로 갱신한다.

## 기능 변경과 Amplitude

게임·운동 기능을 추가하기 전에 [Wave 개선 검증](docs/wave.md)을 기준으로 분석 품질을 먼저 검토한다. 출시마다 `node product-standards/wave-source.mjs`로 현재 버전의 분석 자료를 만들 수 있어야 한다. 제안 근거, 수집 공백, 성공과 부작용 지표를 검토 기록에 남기고 배포 후 같은 기준으로 대조한다.

가장 먼저 시범 참여에 동의한 게스트와 회원의 행동을 모두 분석할 수 있는지 확인한다. Wave에서 첫 화면, 실제로 보인 버튼과 콘텐츠, 조작, 결과, 백그라운드 전환과 복귀, 이탈을 구분하도록 전송 본문과 검증 사례를 함께 관리한다. 최초 게스트는 가입·동의 창 없이 기본 기능을 이용한다. 일별 집계와 명시적 참여 후의 상세 분석을 분리한다. 기본 이용 시 식별자·계정·기기 정보·이벤트 원문·리플레이를 전송하지 않는다. 집계 항목이 바뀌면 두 저장소를 나란히 두고 골퍼 메이커에서 node tools/pilot-metrics.mjs --write로 허용 목록을 갱신하고 규칙까지 검증한다. 허용된 세션의 Replay 표본율은 100%로 유지하고 실제 수신과 재생은 별도로 확인한다.

코드나 화면을 변경하기 전에 `product-standards/POLICY.md`와 `docs/tracking-plan.md`를 읽는다. 사용자가 태깅을 다시 요청할 필요가 없다. 버그 수정, 실험, 광고, 디자인 변경에도 적용한다.

- 노출, 조작, 실제 성공, 실패, 취소를 구분한다. 기존 정의를 먼저 재사용하고 신규 기능에 필요한 계측과 테스트를 같은 변경에 포함한다. 계획만 등록하고 실제 수집으로 보고하지 않는다.
- 이벤트와 속성은 `analytics/events.json`과 `analytics/properties.json`, 화면 동작은 `analytics/components.json`에서 관리한다. 변경 영향, 개인정보, Replay, Web Experiment, G&S와 대시보드 호환성을 기록한다.
- 앱 코드가 바뀌면 `analytics/reviews/`에 해당 변경의 검토 기록을 남긴다. `product-standards/review-template.md`를 사용한다. 실험 또는 차트 개선안을 제시하고, 근거가 있으면 Wave 과제로 연결한다.
- PR을 만들기 전에 `node product-standards/check.mjs --base origin/main`과 `node --test product-standards/*.test.mjs`를 실행한다. 기준 브랜치가 다르면 실제 기준 커밋을 사용한다. 차단된 기능, 미연결 도구, 실제로 확인한 배포와 수신 결과를 구분해 보고한다.
