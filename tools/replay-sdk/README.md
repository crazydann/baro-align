# 가림 처리한 Amplitude Session Replay

앱별 보호 선택자와 공통 전송 필터로 각 저장소의 `vendor/amplitude/replay.js`와 `LICENSES.txt`를 만든다. CDN에서 실행 파일을 받지 않는다. 일반 이벤트용 HTTP 클라이언트는 별도 파일이다.

```sh
cd tools/replay-sdk
npm ci --ignore-scripts
npm run build
node --test privacy.test.mjs
cd ../..
python3 product-standards/capture.py
python3 tools/replay-sdk/reliability.py
```

- 별도 동의 후에만 앱에서 모듈을 불러온다. 세션마다 독립된 SDK 인스턴스를 만들고 중지하면 전송을 취소한다. 직접 열린 앱에서만 실행해 다른 창에서의 캡처 설정을 막는다.
- 미국 리전과 표본 비율 1을 사용한다. 프로젝트의 녹화 중지, 표본 비율, 타기팅, 최소 길이와 추가 차단은 원격 설정을 따른다. 동의, 원격 설정 응답과 실제 캡처 시작이 확인되어야 연결 ID를 반환한다. `replay_started`는 SDK 연결을 확인한 시점이다.
- 같은 녹화에서 연결 ID와 전체 화면 요청의 첫 HTTP 2xx 응답이 모두 확인되면 `replay_snapshot_sent`를 세션당 한 번 기록한다. `duration_band`는 참여가 확인된 세션 시작부터 두 조건을 충족하기까지의 시간 구간이다. 전송 실패 후 재시도에 성공한 경우도 한 번만 센다. 실제 리플레이의 보관과 재생 여부는 프로젝트에서 따로 확인한다.
- 시작 시 원격 설정을 조회하는 동안 공개 스타일시트를 준비한다. 첫 화면은 준비되는 즉시 전송하며 이후 전송 간격은 SDK 기준 1~4초로 설정한다. 탭을 숨기거나 페이지를 나갈 때 남은 내용을 전송하지만 운영체제가 브라우저를 즉시 종료하면 일부 내용이 누락될 수 있다.
- 일시적인 전송 오류가 발생하면 같은 녹화 세션에서 한 번 더 시도한다. 전송 대기열은 메모리에만 두며 참여 철회, 로그인 전환이나 세션 종료 후에는 다시 보내지 않는다. `reliability.py`는 격리한 브라우저에서 첫 화면의 전송 오류와 재시도, 탭 숨김과 다른 창에서의 게스트 참여 종료를 재현한다.
- SDK 기본값은 `light`다. 프로젝트의 `medium`, `conservative`와 추가 가림·차단은 유지한다. 원격 가림 해제와 네트워크 본문 수집은 허용하지 않는다.
- 공개 안내와 버튼, 토글 상태, 숫자 슬라이더 값, 포인터·스크롤 흐름을 남긴다. 운동 화면에서는 나가기·음성·건너뛰기·일시정지·다음 버튼만 보인다. 계정과 인증, 카메라, 운동·체크 기록, 개인 프로필 영역을 따로 보호한다. 비밀번호·이메일·전화번호·결제·인증 코드와 토큰·운동 검색·출생 연도·일정 입력은 명시적으로 가린다.
- 전송 직전에 직접 입력한 글, 원본 주소, 임의 속성, 인라인 스타일과 미디어를 제외한다. 공개 스타일시트 선택자와 안전한 상태만 남기므로 이미지나 일부 레이아웃이 달라질 수 있다. 새로운 개인 정보를 화면에 표시할 때는 렌더링 전에 `data-private` 또는 `amp-private`으로 구역을 지정하고 스냅샷과 변경분 모두에서 빠지는지 검사한다.
- SDK 버전과 묶음 도구를 고정한다. 업데이트 시 인스턴스의 녹화 시작 신호, 원격 설정과 종료 동작, rrweb 프레임 종류, 저장 키, 요청 주소·헤더·본문을 재검토하고 두 앱에서 가짜 수신기로 검사한다.

## 히트맵

추천 영역은 공개된 자세히 버튼만 허용한다. 루틴 하단의 고정 시작 버튼은 내부 스크롤 거리를 더하지 않는다. 운동 조작부는 활성 단계에서만 허용하고 체감 평가 화면을 제외한다. 투어 홈과 실제 라운드를 나누며 탭인과 공이 없는 라운드도 라운드로 분류한다.

프로젝트에서 Session Replay 녹화를 켜고 원격 설정의 `sr_interaction_config.enabled`가 불리언 `true`인지 확인한다. 값이 없거나 문자열이면 히트맵을 보내지 않는다. 동의와 표본·타기팅·최소 길이 조건을 충족한 리플레이만 대상이다.

- [heatmaps.js](heatmaps.js)는 아래 고정 주소로 화면을 구분한다. 보고서에서만 쓰는 값으로, 접속 주소·쿼리·해시·문서 제목을 읽어 만들지 않는다. 다른 화면은 `about:blank`로 처리하고 히트맵에서 제외한다.
- [recorder.js](recorder.js)는 입력란과 보호 영역 밖에서 발생한 클릭 위치를 기록하고 화면을 가장 깊게 스크롤한 위치를 화면마다 따로 계산한다. 클릭한 요소의 선택자는 허용된 태그·공개 스타일시트의 ID와 클래스·자식 순서만 남긴다. 안전한 선택자가 없으면 좌표만 사용한다. 열린 시트의 본문과 운동·투어 화면은 각각 해당 영역을 기준으로 스크롤을 계산한다.
- 일반 시트, 카메라 점검, 계정 및 결과 화면은 제외한다. 운동 중 `workout_controls`는 일시정지·건너뛰기·다음·음성·나가기 버튼의 클릭만 허용한다. `routine`과 `exercise_demo`는 시트 안의 공개 화면을 구분하는 보고서 키다.

| 화면 | 히트맵에서 선택할 URL |
|---|---|
| 홈 (`home`) | `https://crazydann.github.io/baro-align/` |
| 운동 도감 (`exercises`) | `https://crazydann.github.io/baro-align/exercises` |
| 바로 투어 (`tour`) | `https://crazydann.github.io/baro-align/tour` |
| 옷장 (`closet`) | `https://crazydann.github.io/baro-align/closet` |
| 라운드 (`round`) | `https://crazydann.github.io/baro-align/round` |
| 루틴 (`routine`) | `https://crazydann.github.io/baro-align/routine` |
| 동작 시연 (`exercise_demo`) | `https://crazydann.github.io/baro-align/exercise_demo` |
| 운동 조작부 (`workout_controls`) | `https://crazydann.github.io/baro-align/workout_controls` |

[Amplitude에서 새 세션 확인하기](../../docs/tracking-plan.md#히트맵-확인)

SDK 1.55.6에서 화면 전환을 처리하려고 내부 메서드 `buildRRWebRecordOptions`와 `getSendDecision`을 사용한다. SDK를 갱신할 때는 클릭과 스크롤 전송 형식, 종료 시 전송, 원격 차단과 최소 길이 검사를 다시 확인한다. 시간 단위로 클릭을 합치면 같은 좌표의 서로 다른 화면이 섞이므로 개별 클릭의 시각을 유지한다.

### 초기 전송과 짧은 방문

녹화 자격이 있는 실행에서 현재 원격 정책을 먼저 조회한다. 조회별로 최대 6초 기다리며 일시적 통신 오류와 서버 5xx에 한 번 재시도한다. SDK의 첫 조회에는 이 실행에서 받은 최신 설정만 사용한다. 설정 누락이나 거부 시 녹화를 시작하지 않는다. 실제 녹화와 전송은 계속 SDK의 표본·최소 시간·대상·가림 설정을 따른다.

SDK의 종료 전송에는 기본적으로 클릭 묶음이 빠진다. 전송할 수 있는 클릭은 해당 화면을 떠나거나 750ms가 지나거나 10건이 모일 때 SDK의 상호작용 전송 경로로 한 번 보낸다. 최소 녹화 시간이 남은 클릭은 SDK 대기열을 사용한다. 전체 화면 수락은 [Wave 검증](../../docs/wave.md)의 `replay_snapshot_sent`로 구분한다.
