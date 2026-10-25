# 돈굴리는아빠 LAB FREE v1.2.2 — VS Code 작업 환경

작업 폴더는 기존 MoneyDad_LAB_FREE_v1.2.1_VSCode_Workspace 경로를 그대로 사용합니다. 제품 버전은 FREE v1.2.2입니다.

1. VS Code에서 전체 프로젝트 폴더를 엽니다.
2. 실제 앱은 실행하기.bat 또는 python server.py --open-browser로 실행합니다. 운영자 비밀번호를 설정하면 브라우저가 열립니다.
3. Live Preview·파일 직접 열기는 계산기만 지원합니다. 고객 요청 게시판은 Python 서버가 필요합니다.
4. 수정 후 브라우저에서 Ctrl+F5로 확인합니다. 주소가 달라지면 브라우저 저장 입력이 달라 보일 수 있습니다.

수정 위치: static/index.html(화면), style.css(디자인), calculator-core.js(공통 계산·검증·단위), app.js(계산기·엑셀), allocation-model.js와 allocation.js(A/B), feedback.js와 server.py(게시판), about/privacy/contact.html(안내).

검증은 README의 명령을 사용합니다. 실제 브라우저 검증은 설치된 Playwright·Chrome을 활용하는 tests/browser_stability.py입니다. 로고·광고 자리·외부 데이터 미사용 정책을 유지하고 운영 배포 전 RELEASE_CHECKLIST.md를 확인합니다. 요청 글의 data/feedback.sqlite3는 공개 static 폴더에 넣지 않습니다.
