// Google Cloud Shell에서 실행한다. gcloud로 로그인한 계정을 사용하고 공개 웹 설정만 출력한다.
// node tools/firebase-web-app.mjs             등록 여부만 확인
// node tools/firebase-web-app.mjs --create    아직 없을 때만 웹 앱 추가
import { execFileSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const project = 'golfer-maker-mvp';
const apps = 'projects/' + project + '/webApps';
const golfer = '1:653777966785:web:0c493b67d5697e1055a640';

export async function resolveWebApp(request, create, pause = wait) {
  const found = [];
  let next;
  do {
    const list = await request(apps + (next ? '?pageToken=' + encodeURIComponent(next) : ''));
    if (!list || !Array.isArray(list.apps)) throw Error('웹 앱 목록을 확인하지 못했습니다.');
    for (const item of list.apps) {
      if (/^(baroalign|바로얼라인)$/.test((item.displayName || '').toLowerCase().replace(/[\s_-]/g, ''))) found.push(item);
    }
    next = list.nextPageToken;
  } while (next);

  if (found.length > 1) throw Error('같은 이름의 웹 앱이 여러 개 있습니다. 콘솔에서 확인하세요.');
  let app = found[0];
  if (!app) {
    if (!create) throw Error('baro-align 앱을 찾지 못했습니다. 콘솔에서 기존 앱의 이름을 먼저 확인하세요.');
    let op = await request(apps, { displayName: 'baro-align' });
    for (let i = 0; i < 60 && !op.done; i++) {
      if (!/^operations\/[\w.%=~+-]+$/.test(op.name)) throw Error('생성 결과를 콘솔에서 확인하세요.');
      await pause(1500);
      op = await request(op.name);
    }
    if (!op.done || op.error || !op.response) throw Error('등록 여부를 콘솔에서 확인하세요.');
    app = op.response;
  }
  const { appId } = app;
  if (appId === golfer || !/^1:653777966785:web:[0-9a-f]{22}$/.test(appId)) throw Error('바로 전용 웹 앱 ID를 확인하세요.');
  const config = await request(apps + '/' + appId + '/config');
  if (config.appId !== appId || config.projectId !== project ||
      config.authDomain !== project + '.firebaseapp.com' || !/^AIza[\w-]{35}$/.test(config.apiKey))
    throw Error('공개 웹 설정의 프로젝트, 도메인, ID 및 API 키를 확인하세요.');
  return { appId, apiKey: config.apiKey };
}

async function main() {
  if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== '--create')) throw Error('사용법  node tools/firebase-web-app.mjs [--create]');
  let token;
  try {
    token = execFileSync('gcloud', ['auth', 'print-access-token'], {
      stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', timeout: 30000
    }).trim();
  } catch { throw Error('프로젝트 권한이 있는 Google Cloud Shell에서 실행하세요.'); }
  const config = await resolveWebApp(async (path, data) => {
    const response = await fetch('https://firebase.googleapis.com/v1beta1/' + path, {
      method: data ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    });
    if (!response.ok) throw Error('Firebase 요청 실패 (HTTP ' + response.status + ')');
    return response.json();
  }, process.argv[2] === '--create');
  console.log(JSON.stringify(config, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
