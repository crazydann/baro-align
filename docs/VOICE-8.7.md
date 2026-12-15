# 바로 코치 한국어 음성 · v8.7

[약 19초 미리 듣기](baro-coach-preview.mp3)에는 인사, 준비 카운트, 글루트 브릿지, 자세 교정, 동작 박자와 마무리 안내를 담았다. 실제 운동에서는 각 안내가 필요한 시점에 맞춰 나온다.

## 듣고 바꾸기

홈 오른쪽 위의 설정 버튼을 누르거나 기록 탭에서 설정을 연다. **목소리 → 바로 코치 · AI 음성 → 들어 보기**를 누르면 운동을 시작하지 않고도 인사와 준비 카운트를 들을 수 있다. 음성 안내와 비프음을 모두 꺼 둔 경우에도 미리 듣기는 작동한다.

기존에 직접 선택한 기기 목소리는 유지된다. 자동 설정에서는 바로 코치가 먼저 나온다. 이전 방식은 **자동 · 기기 기본 목소리**를 선택하면 된다. 음성 안내의 켜짐 여부, 비프음, 운동 기록과 카메라 설정은 바뀌지 않는다.

## 재생과 오프라인 사용

- 미리 합성한 한국어 MP3 730개가 733개 문구에 대응한다. 같은 뜻의 안내는 같은 소리를 공유한다. 운동 이름과 짧은 지시를 자연스러운 문장으로 다듬었고, 카운트에는 동작명과 숫자 사이에 말소리가 묻히지 않게 각각 생성한 구간을 사용했다.
- 서비스 워커가 앱과 함께 약 9.6MB의 음성을 저장한다. 설치가 끝나면 인터넷을 끊고 다시 열어도 재생된다. 브라우저에서 음성을 생성하는 서버로 사용자 정보나 운동 기록을 전송하지 않는다.
- `vendor/voice/ko.bin`은 독립된 MP3를 이어 붙인 파일이다. `ko.json`은 각 문구의 시작 바이트, 바이트 수, 예상 재생 시간(ms)을 담는다. `player.js`가 한 안내에 필요한 부분만 Web Audio로 풀고 예약한다.
- 문구를 모두 찾지 못하거나 파일을 읽거나 재생할 수 없을 때는 브라우저의 한국어 음성 합성으로 해당 안내 전체를 넘긴다. 기기 음성의 지원 범위와 오프라인 사용 가능 여부는 운영체제에 따라 다르다.
- 앱의 기존 안내 우선순위와 박자 규칙을 그대로 사용한다. 일시정지, 음성 끄기, 화면 숨김, 나가기 때 예약한 음성도 취소한다. 디코딩 중에 취소한 안내는 뒤늦게 시작하지 않는다.

## 대본과 제작

[Supertonic 3](https://github.com/supertone-inc/supertonic)의 기본 여성 음색(speaker 0)을 한국어로 합성했다. [모델 라이선스는 OpenRAIL-M](https://huggingface.co/supertone-oss-archive/supertonic-3/blob/main/LICENSE)이며, 배포되는 앱에는 완성된 소리와 재생에 필요한 파일만 들어간다. 별도의 녹음, 음성 복제, 음성 합성 API 키는 쓰지 않았다.

대본은 [tools/voice/lines.json](../tools/voice/lines.json)에 있다. 키는 앱이 음성 대기열에 보내는 한국어이며 값은 구간 배열과 목표 시간 상한(초, 0이면 제한 없음)이다. 구간은 합성 그룹과 실제로 읽을 문장을 담는다. `pause`는 초 단위 무음이다. 짧은 이름과 숫자는 `pace`, `diction`, `score`, `polish` 그룹으로 발음을 또렷하게 하고 긴 문장은 `guide`와 `moves`로 읽는다.

제작 도구는 앱을 실행하거나 테스트할 때 필요하지 않다. 음성을 바꿀 때는 Python 3.12, FFmpeg 7.1(libmp3lame)과 아래 환경을 사용한다. 모델과 중간 WAV는 저장소 밖에 둔다. 같은 문구의 WAV는 재사용하므로 모델이나 합성 설정을 바꿀 때는 새 WAV 폴더를 지정한다.

```bash
python3 -m venv /tmp/baro-tts
/tmp/baro-tts/bin/python -m pip install sherpa-onnx==1.13.8 numpy==2.3.5 scipy==1.17.0
model=sherpa-onnx-supertonic-3-tts-int8-2026-05-11
curl -fL "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/$model.tar.bz2" -o "/tmp/$model.tar.bz2"
echo "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427  /tmp/$model.tar.bz2" | sha256sum -c -
tar -xjf "/tmp/$model.tar.bz2" -C /tmp
/tmp/baro-tts/bin/python tools/voice/build.py "/tmp/$model" /tmp/baro-wav
node tests/voice.test.js
node tests/platform.test.js --fix
SMOKE_CHROME=/usr/bin/chromium node tests/e2e/smoke.js
```

생성 결과는 모노 24kHz, 56kbps MP3다. 배포 전에는 숫자와 받침이 잘 들리는지, 카운트가 다음 박자와 겹치지 않는지 직접 들어 본다. 자동 검사는 누락된 구간과 재생 오류를 찾을 수 있지만 한국어 억양이나 운동 중 듣기 편한 정도까지 판단하지는 못한다.
