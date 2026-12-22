# ScoreSaber Toolkit

## Windows x64에서 처음 실행하기

처음에는 저장소를 복제하고 dist/ScoreSaberToolkit.html을 Chrome 또는 Edge에서 엽니다. 내장 DB와 공유 이력은 오프라인으로 사용할 수 있습니다. 별도 빌드는 필요 없습니다.

프로그램과 공유 이력을 갱신할 때는 Downloader를 종료하고 저장소에서 `git pull`을 실행한 뒤 Viewer를 새로고침합니다. 개인 DB, History, 설정과 로그는 Git에서 제외됩니다. 언어와 프리셋은 브라우저에 저장됩니다.

ScoreSaber의 최신 데이터를 받으려면 dist/ScoreSaberDownloader.exe를 실행합니다. Viewer의 DB 갱신 버튼을 사용하려면 dist/RegisterDownloader.cmd를 한 번 실행합니다. 폴더를 옮겼다면 다시 등록하세요.

## ScoreSaber Map Database Downloader

Windows x64에서 `dist/ScoreSaberDownloader.exe`를 실행하고 번호를 입력한 뒤 Enter를 누릅니다. .NET 런타임을 따로 설치할 필요가 없습니다.

- 1은 Default와 PPv3 순차 업데이트, 2와 3은 각각 단일 Realm 업데이트입니다.
- 4는 로컬 파일 정보, 5는 저장 폴더 열기, 0은 종료입니다.
- Ctrl+C로 다운로드를 취소하면 메뉴로 돌아갑니다. 이미 저장한 Realm은 유지합니다.
- 실행 파일 옆에 config.json을 자동 생성합니다. 설정 변경은 재실행 시 적용됩니다. 상대 경로는 실행 파일 위치 기준입니다.
- 기본값은 병렬 요청 4개, 페이지당 100개(최대 100), 요청당 30초, 재시도 3회입니다. enableLogging으로 Logs/downloader.log 기록을, writeIndented로 DB 들여쓰기를 설정합니다.

## Shared DB

Downloader 메뉴 6번은 PPv3 Current 또는 개인 History에서 고른 버전을 Database/Shared에 복사합니다. 자동 업로드는 없습니다. 공유하려면 아래 파일을 함께 커밋합니다.

- dist/Database/Shared/PPv3_*.json
- dist/PlaylistData/shared.js
- dist/PlaylistData/Shared_*.js

브라우저는 로컬 JSON 폴더를 직접 탐색하지 못하므로 공유본의 브라우저용 파일도 함께 배포합니다. JSON을 직접 추가한 경우에는 Downloader를 한 번 실행해 목록을 갱신하세요. 개인용 PlaylistData 파일은 제외됩니다.

Compare는 개인 이력과 공유본을 최신순으로 표시하고 중복된 버전은 한 번만 보여줍니다. Previous는 Current보다 이전인 가장 최근 버전을 선택합니다.

## JSON 스키마 v1

Database/Default.json과 Database/PPv3.json은 UTF-8입니다. maps 배열은 API 페이지 순서를 유지합니다. 날짜는 UTC로 저장하고 메뉴에서 현지 시각으로 표시합니다.
bsid를 key로, 숫자 난이도 1/3/5/7/9를 Easy/Normal/Hard/Expert/ExpertPlus로 변환합니다. gameMode의 Solo 접두사를 제거합니다.
각 난이도의 plays에는 리더보드 totalScores(기록 수)를 사용합니다. 실제 플레이 시도 횟수와 다를 수 있습니다. duration 등 응답에 없는 선택 필드는 null입니다.
별점과 상태는 각 리더보드의 realm에서 가져옵니다. 후속 프로그램은 difficulties[].status가 RANKED인지 확인하세요.

중복 ID, 개수 불일치, Realm 오류, 필수 필드 누락 또는 저장 검증 실패 시 해당 Realm의 기존 파일을 유지합니다. 비정상 종료로 남은 .tmp는 읽지 않습니다.

## 개발 및 검증

.NET 10 SDK와 PowerShell에서 실행합니다. 마지막 명령은 두 DB를 받은 후 Node.js로 실행합니다.

```powershell
dotnet publish -c Release -o dist
dotnet run --project Tests
.\dist\ScoreSaberDownloader.exe
node Tests/verify.mjs
```

Tests는 실제 API를 호출하지 않고 병렬 요청, 순서 복원, 네트워크 오류, 503, 429, 400, 취소, 중복, Realm 불일치, 필수 필드 누락을 검사합니다.
## ScoreSaber Toolkit

우측 상단 EN / KR 버튼으로 두 탭의 언어를 전환합니다. 처음에는 브라우저 언어가 한국어이면 한국어로, 그 외에는 영어로 열립니다. 선택한 언어는 브라우저 로컬 저장소에 저장됩니다. 번역은 HTML에 포함되며 오프라인에서 동작합니다. 언어 전환 테스트는 프로젝트 루트에서 `node Viewer/language-test.mjs`로 실행합니다.

`dist/ScoreSaberToolkit.html`을 Chrome 또는 Edge에서 직접 엽니다. Downloader는 실행 시와 DB 갱신 후 검증된 JSON을 실행 파일 옆 `PlaylistData`에 브라우저용으로 저장합니다. HTML과 EXE를 같은 폴더에 두세요. 생성기는 열 때, 화면으로 돌아올 때, 화면을 보는 동안 5초마다 버전을 확인합니다. 상단에 **자동**으로 표시됩니다.

동기화 파일이 없으면 빌드 당시의 **내장** DB로 시작합니다. **DB 불러오기**로 직접 선택한 Realm은 새로고침 전까지 **수동**으로 유지됩니다. JSON을 직접 교체한 경우 Downloader를 한 번 실행하세요. 자동 동기화 테스트는 빌드 후 `node Viewer/sync-test.mjs`로 실행합니다.

- 단일 모드에서는 .bplist 하나를 저장합니다. 구간 분할과 직접 지정 모드에서는 체크한 구간을 ZIP으로 저장합니다. 각 행의 ↓ 버튼은 개별 파일을 저장합니다.
- 기본 구간은 시작 이상, 종료 미만입니다. 마지막 상한 포함은 마지막 행에만 적용됩니다. 직접 지정한 범위가 겹치면 동일 난이도가 여러 파일에 들어갑니다.
- 별점은 난이도별로 검사하고 구간 안에서는 해시로 묶습니다. difficulties는 추천 난이도이며 실제 게임에서의 적용은 로더에 따라 달라집니다.
- 프리셋은 사용 중인 브라우저의 로컬 저장소에 기록합니다. HTML 경로를 바꾸면 기존 프리셋이 보이지 않을 수 있습니다.
- 소스에서 다시 빌드하려면 프로젝트 루트에서 `npm.cmd ci --prefix Viewer`, `node Viewer/build.mjs`를 실행합니다. 테스트는 Chrome에서 `node Viewer/test.mjs`로 실행합니다. 테스트의 곡과 별점은 최초 DB 기준입니다.


### Windows에서 DB 갱신 버튼 사용

처음 설치하거나 배포 폴더를 이동하면 dist/RegisterDownloader.cmd를 한 번 실행합니다. 현재 사용자에게 scoresaber-manager 전용 URL을 등록합니다. HTML에서 DB 갱신을 누르고 브라우저의 외부 앱 실행을 허용하면 두 Realm을 순차 갱신하고 종료합니다. 수동으로 불러온 DB도 성공 시 자동 데이터로 전환됩니다. 브라우저가 전용 링크를 차단하면 Chrome 또는 Edge에서 HTML을 열어 주세요.
### Compare

첫 탭에서 기준 A와 비교 B를 선택합니다. ⇄는 방향을 바꿉니다. Previous는 가장 최근 보관본입니다. Playlist Generator는 두 번째 탭입니다.

Downloader는 PPv3의 leaderboardId 구성, 별점 원본 값, 상태, 모드 또는 난이도가 달라지면 교체 전 파일을 Database/History에 UTC 갱신 시각으로 보관합니다. 플레이 수나 갱신 시각만 바뀌면 Current만 갱신합니다. 과거 파일은 자동 삭제되지 않습니다. 신규와 삭제는 두 버전의 RANKED 목록 차이이며 필터 적용 전 기준입니다.

상위 N개 CSV 저장은 모든 페이지에서 필터와 정렬을 적용하고 체크 해제한 행을 제외한 후 처음 N개 난이도를 저장합니다. 기본값은 100입니다.

두 버전에서 모두 RANKED인 동일 leaderboardId를 비교합니다. Δ는 B − A이고 기본 정렬은 절대 변화량 내림차순입니다. 순위는 각 버전의 전체 랭크 난이도를 별점 내림차순으로 정해 동점에 같은 순위를 부여합니다. 등록일과 플레이 수는 B 기준입니다. 누락 및 1970년 등록일은 비교 화면과 CSV에서 미상으로 취급합니다.

변화 분포의 막대 또는 별점 이동의 칸을 클릭하거나 산점도에서 드래그하면 해당 결과만 표시됩니다. 필터 옆 ×로 영역을 해제합니다. 필터 변경 시 결과 전체가 선택됩니다. 헤더 체크박스는 모든 페이지에 적용됩니다. CSV는 난이도마다 한 행입니다. .bplist는 첫 등장 순서대로 해시를 묶고 선택된 난이도만 기록합니다. 비교 테스트는 두 DB를 동기화한 후 프로젝트 루트에서 `node Viewer/compare-test.mjs`로 실행합니다.
