# 바로얼라인 v8.8 공통 계정

[골퍼 메이커 회원 설계](https://github.com/crazydann/golfer_maker/blob/main/FIREBASE.md)와 [Portfolio 설계](https://github.com/crazydann/golfer_maker/blob/main/PORTFOLIO.md)를 따른다. Firebase 프로젝트는 `golfer-maker-mvp` 하나, 웹 앱은 서비스별로 하나씩 사용한다. 같은 계정으로 로그인하면 Firebase UID가 같다. 각 앱의 로그인 상태, 서비스 가입, 운동 기록 저장과 통계 동의는 독립적이다. 이메일이 같다는 이유로 서로 다른 UID를 병합하지 않는다.

## 사용 방법

1. **설정 → 바로 계정**에서 Google로 로그인하거나 이메일로 가입한다. 골퍼 메이커 회원은 기존 로그인 방법을 쓴다. 이메일 가입자는 받은 메일의 링크를 열고 앱에서 **이메일 인증 확인**을 누른다. 메일 재발송과 비밀번호 찾기를 지원한다. 비밀번호를 바꾸면 같은 공통 계정에 적용된다.
2. **바로 회원으로 가입**을 누르면 UID 경로에 가입 시각과 문서 버전만 저장한다. 비회원은 로그인 없이 기존 기능을 이용할 수 있다.
3. **운동 기록 비교하기**로 기기와 계정의 건수를 확인한다. **저장**하려면 전송할 항목을 검토하고 동의에 체크한 뒤 직접 버튼을 누른다. 계정에만 있는 기록은 **가져오기**를 선택하고 다시 확인해야 기기에 추가된다. 비교나 가져오기는 서버 기록을 바꾸지 않는다. 새 운동은 자동 전송되지 않는다.
4. 계정에 올린 운동을 삭제하려면 **운동 기록 비교하기 → 계정 기록 삭제**에서 확인한다. 기기의 사본, 바로 가입 문서, 공통 Auth 계정과 골퍼 메이커 데이터는 유지된다. 기기에서 운동 기록을 지워도 서버의 기록은 유지된다.
5. 로그아웃하면 이 기기의 비회원 원본으로 돌아간다. 비회원과 회원의 기기 사본은 이후 독립적으로 바뀐다. 이미 연결한 계정은 재로그인 시 해당 기기의 회원 사본을 연다. 운동 중에는 계정이 바뀌어도 사용 중인 기록을 교체하지 않는다.

### iPhone 홈 화면에서 Google 로그인

v8.8 (36)부터 **Google로 계속하기**를 누르면 Google 인증에 필요한 파일을 준비한다. 준비가 끝나면 **Google 계정 선택 창 열기**를 직접 누른다. 인증 준비 시간 때문에 iOS가 처음 누른 동작을 더 이상 새 창 열기에 사용할 수 없는 상황을 피하기 위해서다.

- 준비에 10초 이상 걸리면 로그인 화면으로 돌아온다. 연결 상태를 확인하고 다시 시도한다.
- Google 창을 닫거나 창이 나타나지 않은 경우 4초 뒤에 **Google 창 다시 열기**를 사용할 수 있다. 계정을 선택했다면 완료를 기다린다.
- **로그인 취소**를 누르거나 계정 화면을 닫으면 대기 중인 요청의 결과를 무시한다. 확인이 끝나기 전에는 인증 결과를 메모리에만 두고, 유효한 요청만 바로 로그인에 반영한다.
- 계속 열리지 않으면 Safari에서 [바로](https://crazydann.github.io/baro-align/)를 열어 확인한다. Safari와 홈 화면 앱의 로그인 상태와 저장 공간은 다를 수 있다. 기존 기록이 있는 홈 화면 앱은 기기 백업을 내보내기 전에 삭제하지 않는다.

## 기록과 개인정보

| 구분 | 위치와 범위 |
|---|---|
| 비회원 | 기존 `baro.v1`과 기기 파일 백업을 유지한다. 회원 로그인이나 가입 단계에서 운동 기록을 복사하지 않는다. |
| 회원 기기 사본 | 최초 저장 또는 가져오기 때 `baro.v1.account.<uid>`에 별도로 보관한다. 기기 설정과 기존 보상은 유지하고 가져온 운동에 중복 보상을 지급하지 않는다. |
| 가입 | `services/baro-align/members/{uid}`에 `version`과 서버 시각 `joinedAt`만 생성한다. |
| 운동 | `services/baro-align/workouts/{uid}`에 문서 버전, 변경 순번, 서버 시각, 건수, 검증한 운동 배열의 JSON 문자열을 저장한다. 운동 날짜·시각, 동작, 시간·횟수, 난이도와 체감, 신체 부위별 운동량, 인식 여부·점수와 자세 오류 코드·횟수가 포함된다. |
| 기기에만 유지 | 카메라 영상은 기기에서 처리하고 저장하거나 전송하지 않는다. 프로필·설정, 주간 체크, 예시, 진행 중인 운동, 투어 정보, 기기 백업은 계정에 보내지 않는다. |

같은 운동은 한 번만 합친다. 내용이 다른 같은 운동, 비교 후 바뀐 기록, 손상된 데이터, 한도 초과(20,000회 또는 UTF-8 800,000바이트)는 원본을 덮지 않고 중단한다. 중요한 기록은 설정의 **기록 관리**에서 별도 파일로 내보낸다. 회원 기록은 자동으로 예약 전송되지 않으므로 오프라인이라면 운동 후 연결됐을 때 직접 저장한다.

로그아웃 후에도 브라우저 저장소에 회원의 기기 사본이 남는다. 공용 기기에서는 민감한 기록 연결을 피한다. 두 GitHub Pages 사이트는 같은 출처이므로 저장 키와 SDK 이름, 서비스 워커 범위를 구별해도 브라우저 자체의 보안 경계는 공유한다. 운영 경계를 분리해야 한다면 각 앱에 별도 호스트를 사용한다.

## 운영 연결

v8.8 (35)부터 `golfer-maker-mvp`의 바로 전용 웹 앱 `1:653777966785:web:2a48cabbdcf7a8b455a640`을 사용한다. Auth와 Firestore Lite에 필요한 공개 설정만 사용하며 Firebase Storage와 메시징 기능은 초기화하지 않는다. 배포 후 검사는 앱에서 로그인 화면을 열고 Firebase가 반환하는 프로젝트와 승인 도메인을 확인한다. 로그인 제공업체 설정과 Firestore 통합 규칙 게시 여부는 운영 콘솔에서 별도로 확인한다.

1. [프로젝트 설정](https://console.firebase.google.com/project/golfer-maker-mvp/settings/general)에서 프로젝트 번호 `653777966785`를 확인하고 기존 바로 웹 앱의 ID와 공개 설정을 확인한다. 새로 등록할 필요는 없다. Firebase Hosting은 필요 없다. 골퍼 메이커나 다른 프로젝트의 앱 ID를 재사용하지 않는다.
2. [로그인 제공업체](https://console.firebase.google.com/project/golfer-maker-mvp/authentication/providers)에서 Google과 이메일/비밀번호를 확인한다. 골퍼 메이커의 익명 로그인을 유지한다. [승인 도메인](https://console.firebase.google.com/project/golfer-maker-mvp/authentication/settings)에 `crazydann.github.io`가 있어야 한다. API 키의 웹사이트 및 API 제한도 확인한다.
3. [Firestore 규칙](https://console.firebase.google.com/project/golfer-maker-mvp/firestore/rules)에서 기존 규칙 전체를 백업한다. 두 서비스가 공유하는 원본은 [golfer_maker/firestore.rules](https://github.com/crazydann/golfer_maker/blob/main/firestore.rules) 한 곳이다. [운영자 안내](https://crazydann.github.io/golfer_maker/setup.html#rules)에서 통합본을 복사할 수 있다. `golfRooms`와 두 서비스 경로가 모두 있어야 한다. 운영에만 있는 변경이 있다면 먼저 공통 원본에 병합하고 두 저장소의 에뮬레이터 검사를 통과한 통합본 전체를 게시한다. 개별 앱용 규칙으로 교체하면 다른 앱의 접근이 끊길 수 있다.
4. [공개 설정](../vendor/account/config.js)의 `firebase.appId`와 `firebase.apiKey`에 바로 웹 앱의 값을 넣는다. 관리자 키, OAuth 비밀 키, 인증 토큰은 절대 넣지 않는다. `node tests/platform.test.js --fix`로 캐시 지문을 갱신한 뒤 [통합 검사](CI.md)와 배포를 진행한다.
5. Firebase SDK는 `tools/firebase-sdk`에서 `npm ci`와 `npm run build`로 재생성할 수 있다. 앱은 로컬에 묶은 Auth와 Firestore Lite를 쓰며 선택적 분석 전송과 세션 리플레이는 Firebase SDK와 분리한다.

### Cloud Shell을 이용하는 경우

공개 설정을 다시 확인하려면 [Google Cloud Shell](https://shell.cloud.google.com/?project=golfer-maker-mvp)에서 이 저장소의 [등록 도구](../tools/firebase-web-app.mjs)를 실행할 수 있다. 프로젝트 권한이 있는 본인 계정으로 실행한다. 기존에 같은 용도의 웹 앱을 다른 이름으로 등록했다면 콘솔에서 해당 앱을 먼저 확인한다.

```sh
node tools/firebase-web-app.mjs
# 등록된 바로 전용 앱이 없을 때만 실행
node tools/firebase-web-app.mjs --create
```

도구는 현재 로그인한 계정으로 웹 앱 목록을 확인한다. 생성 옵션이 있어도 이름이 `baro-align` 또는 `바로얼라인`인 앱이 이미 있으면 기존 앱을 사용한다. 결과로 나온 공개용 `appId`와 `apiKey`만 위 4단계에 사용한다. 이 도구는 로그인 제공업체나 보안 규칙, 호스팅, GitHub를 변경하지 않는다.

## Amplitude

바로얼라인은 미국 리전 `mk-demo-baro-align`에서 해당 앱의 테스트 참여를 확인한 이후에만 이용 행동을 수집한다. 회원과 비회원이 각각 행동 분석, 리플레이, 실험·가이드·설문, 가상 광고·팝업 반응, 서비스 간 행동 분석에 동의하고 나이와 미국 이전을 확인한다. 비회원은 이 브라우저에서 최대 24시간 참여한다. **설정 → 바로 계정 → 시범 서비스 참여 설정**에서 철회할 수 있다. 상세 운동 기록과 영상은 분석 서비스로 보내지 않는다. 검증과 수집 조건은 [분석 계약](tracking-plan.md)에 정리한다.

- v8.22부터 회원은 새 안내에 다시 동의하고 서버에서 참여가 확인되면 Google 또는 이메일 로그인으로 인증한 이메일을 Amplitude HTTP V2의 `user_id`로 보낸다. 비회원에게는 `user_id`가 없다. 계정과 운동 기록의 소유자는 계속 Firebase UID로 구분한다.
- `service_opened`는 해당 화면에서 동의가 확인된 때 한 번, `workout_completed`는 동의한 사람이 운동을 끝까지 마치고 기기에 저장한 경우에만 보낸다. 속성은 `service=baro-align`, `schema_version=1`, `display_mode=browser|standalone`이다. 이벤트마다 UUID와 밀리초 시각을 넣는다.
- 각 앱에서 같은 이메일로 참여하면 기간이 달라도 기록이 연결될 수 있다. Portfolio에서 두 앱의 회원 활동을 비교할 때는 각 이벤트에 `identity_scope=member_linked` 조건을 적용한다. Portfolio에 별도 이벤트를 전송하지 않는다.

## 공개 후 확인

자동 검사는 운영 계정에 접근하지 않는다. 실제 연결 후에는 다음 사항을 추가 확인한다.

- Android Chrome과 iOS Safari에서 비회원 운동 후 홈 화면에 추가하고 다시 연다. 기기별로 오프라인 실행과 운동, 다시 연결한 뒤 직접 저장을 확인한다. 브라우저와 설치 앱의 저장 공간이 분리될 수 있다.
- 일반 브라우저와 설치 앱에서 Google 팝업과 이메일 수신, 인증·재설정을 확인한다. 같은 로그인 방법으로 두 앱의 UID가 일치하고 한 앱만 로그아웃되는지 확인한다.
- 테스트용 두 번째 기기에서 동의 전 서버 운동 문서가 생성되지 않는지, 비교·저장·가져오기·삭제가 기대대로 동작하는지 확인한다. 다른 회원으로 전환해 앞 회원의 기록이 열리지 않는지 확인한다.
- 골퍼 메이커의 선수 복원, 친구 대결과 게스트 경기를 함께 점검한다. 카메라 점검과 운동 중에는 영상·프레임 요청이 없고 통계 동의 전에는 Amplitude 요청이 없어야 한다.
