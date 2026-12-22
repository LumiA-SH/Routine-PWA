# Routine 모바일 0.1

## Android에서 PC 없이 사용
Termux에서 아래 명령을 실행합니다. ZIP은 휴대폰 다운로드 폴더에 두세요.

    pkg install nodejs-lts unzip
    termux-setup-storage
    mkdir -p ~/routine
    unzip ~/storage/downloads/Routine-Android-Termux.zip -d ~/routine
    cd ~/routine
    node termux/server.cjs

다음 실행부터 마지막 두 줄만 필요합니다. Termux가 연 주소를 같은 브라우저에서 사용하고 설정에서 ChatGPT에 로그인하세요. 개인용 연결 주소는 공유하지 마세요. 탭을 닫았다면 Termux에 출력된 주소로 다시 여세요. 서버 종료 시 다시 로그인해야 합니다. Android가 서버를 중단하면 재시작하세요. 실제 계정 로그인 및 Android 실기기 검증은 남아 있습니다.

## GitHub Pages
소스 ZIP 내용 전체를 .github 포함 저장소 루트 main에 올리고 Settings → Pages에서 GitHub Actions를 선택합니다. 필요하면 Actions에서 Routine Pages를 수동 실행합니다. 비밀 키, 백업, host.json은 올리지 마세요. 정적 사이트에서는 프롬프트와 답변을 직접 복사합니다. 자동 대화는 위 Termux 주소로 접속하세요.
개발은 Node 22.21 이상에서 npm ci, npm test, npm run build 순으로 진행합니다. 브라우저 테스트는 BROWSER_PATH를 지정하고 node tests/browser.mjs를 실행합니다.

## 데이터
IndexedDB에 저장하고 지원 브라우저에서 OPFS 내부 ZIP도 갱신합니다. 사이트 데이터 삭제 전 ZIP을 내려받으세요. Pages와 Termux 주소의 저장소는 별개입니다. PC판의 캐릭터 자료 ZIP도 직접 교환할 수 있습니다. 백업에는 개인 대화가 들어 있으므로 공개하지 마세요.
Google Cloud 프로젝트에서 Drive API를 켜고 웹용 OAuth 클라이언트의 허용 자바스크립트 원본에 https://사용자명.github.io 및 http://127.0.0.1:4173 을 등록하세요. 테스트 사용자에 본인 계정을 추가하고 앱 설정에 같은 클라이언트 ID를 입력합니다. 같은 계정으로 연결하여 기기 전환 전후에 동기화하세요. 토큰은 메모리에만 유지됩니다. 변경 시 새 ZIP이 쌓이므로 용량을 확인하고 이전 파일은 임의 삭제하지 마세요. 양쪽에서 수정한 경우 자동 병합하지 않습니다. 먼저 두 기기에서 각각 ZIP을 보관한 뒤 유지할 버전을 선택하세요. PC판에는 Drive 자동 연결이 없습니다.
