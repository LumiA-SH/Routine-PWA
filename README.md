# Routine PWA 0.2 · iPhone

## Safari로 시작하기

GitHub Pages가 배포되면 Safari에서 https://lumia-sh.github.io/Routine-PWA/ 를 엽니다. 공유 메뉴에서 홈 화면에 추가를 누르고 홈 화면 아이콘으로 실행하세요. 이미 Safari 탭에서 데이터를 저장했다면 먼저 ZIP을 내려받으세요. 설치한 앱의 저장 공간과 다를 수 있습니다.

## ChatGPT 웹으로 대화하기

1. 캐릭터를 만들거나 Drive에서 PC 자료를 불러오고 메시지를 작성하세요.
2. 보내기를 누르면 기기에 메시지가 저장됩니다. 보낼 내용 확인에서 캐릭터 정보, 비밀 설정, 기억과 최근 대화 등 전달할 자료를 검토하세요. 요청 복사를 누릅니다.
3. ChatGPT 웹 열기를 눌러 기존 계정으로 로그인하고 요청을 붙여넣어 전송하세요. 사진은 따로 첨부하세요. 캐릭터나 세계관이 바뀌면 새 채팅을 권장합니다.
4. ChatGPT에서 답변 전체를 복사하고 홈 화면의 Routine으로 돌아옵니다. 답변 붙여넣기 후 답변 저장을 누르세요. 클립보드 권한이 없으면 입력칸을 길게 눌러 붙여넣으세요. 앱이 다시 열리면 마지막 메시지 아래 답변 이어서 입력을 누르세요.
5. 답변에 포함된 루틴 제안은 직접 확인해야 완료됩니다. 기억 탭의 AI 갱신과 폴더 통합, 포인트 부탁도 요청 복사와 결과 붙여넣기를 사용합니다. 수락한 부탁은 답변을 적용할 때만 차감합니다.

앱에서 직접 OpenAI API를 호출하지 않습니다. API 키나 휴대폰 서버가 필요 없습니다. 자동 응답과 백그라운드 AI 작업은 지원하지 않습니다. ChatGPT의 계정별 사용 한도가 적용됩니다.

## PC 0.64와 Drive 동기화

Google Cloud에서 Drive API를 켜고 같은 웹 OAuth 클라이언트의 승인된 JavaScript 원본에 https://lumia-sh.github.io 와 http://127.0.0.1:4174 를 등록하세요. 필요한 경우 테스트 사용자에 본인 계정을 추가하세요. 모바일과 PC 설정에 같은 공개 클라이언트 ID를 넣고 같은 Google 계정으로 연결하세요. 비밀 키는 필요 없습니다. 로그인 팝업을 허용하세요.

기기 전환 전과 후에 동기화하세요. 양쪽에서 수정하면 자동 병합하지 않습니다. 각각 ZIP을 먼저 보관한 후 유지할 사본을 선택하세요. 앱 삭제나 사이트 데이터 정리 전에도 백업하세요. 대화 ZIP은 암호화되지 않습니다. 저장소에 업로드하지 마세요.

## 빌드 및 게시

Node 22.21에서 npm ci, npm test, npm run build 순서로 실행합니다. 브라우저 테스트는 Playwright Chromium 또는 BROWSER_PATH로 지정한 Edge에서 node tests/browser.mjs로 실행합니다. ROUTINE_WEBKIT=1은 Playwright WebKit을 사용합니다.
GitHub Settings → Pages → Source에서 GitHub Actions를 선택하세요. .github/workflows/pages.yml은 master 푸시와 수동 실행을 지원합니다. 배포 대상은 dist만입니다. 기존 저장소의 termux 폴더는 이전 Android용으로 남아 있고 웹 빌드에 포함되지 않습니다.
