# US Daily Economy Briefing

미국 경제 수치와 주요 뉴스 흐름을 매일 자동 수집해 한국어 데일리 브리핑으로 만드는 정적 리포트 프로젝트입니다.

현재 파이프라인은 FRED 지표, Yahoo 보조 시세, 공개 RSS/뉴스 검색 헤드라인, Gemini 기반 요약·맥락 보강·리라이트, 날짜별 Markdown 본문, 금융 리포트형 HTML 출력까지 연결합니다.

## 핵심 결과물

- `report.html`: 최신 금융 리포트형 HTML
- `reports/YYYY-MM-DD.html`: 날짜별 독립 HTML 리포트
- `posts/YYYY-MM-DD.md`: 날짜별 Markdown 브리핑 본문
- `archive/YYYY-MM-DD/latest/`: 해당 일자의 최신 생성본 원본 JSON·Markdown·HTML
- `archive/YYYY-MM-DD/runs/RUN_ID/`: 같은 날짜를 다시 생성했을 때 남기는 실행별 보존본
- `archive/YYYY-MM-DD/validations/`: 이후 실제값으로 재점검한 검증 이력
- `data/briefings.json`: 웹 대시보드가 읽는 브리핑 인덱스
- `data/outcome-validations.json`: 날짜별 사후 검증 요약 인덱스
- `data/market-snapshot.json`: FRED 기반 지표 스냅샷
- `data/news-digest.json`: 공개 뉴스/RSS 수집 결과
- `data/stock-watchlist.json`: 관심종목 매크로·기술 분석 데이터
- `settings.html`: 관심종목과 분석 메모를 관리하는 옵션 페이지

## 로컬 실행

```bash
# 저장소 루트에서 실행
npm run publish:full
npm run serve
# 관심종목을 파일에 직접 저장하고 재생성까지 하려면 별도 터미널에서 실행
npm run admin
```

브라우저 확인:

- `http://127.0.0.1:8080/`
- `http://127.0.0.1:8080/report.html`
- `http://127.0.0.1:8080/settings.html`
- `http://127.0.0.1:8081/settings.html` (`npm run admin` 실행 시 프로젝트 저장/분석 재생성 가능)
- `http://127.0.0.1:8080/reports/YYYY-MM-DD.html`

## 주요 명령

- `npm run fetch:news`: 공개 RSS/뉴스 검색 헤드라인을 수집해 `data/news-digest.json` 생성
- `npm run summarize:news`: 뉴스 헤드라인을 한국어 경제지 문체로 요약
- `npm run build:data`: FRED API에서 주요 지표를 수집해 `data/market-snapshot.json` 생성
- `npm run enrich:stale`: FRED 지연 시계열을 보충 시세로 보강
- `npm run enrich:context`: 섹터 ETF, 크로스에셋, 이벤트 캘린더 맥락 보강
- `npm run build:stocks:full`: 관심종목 가격 이력 수집 후 분석 데이터 생성
- `npm run fetch:macro`: 다기간 비교용 매크로 시계열 생성
- `npm run rewrite:llm`: 최신 브리핑을 LLM으로 재작성
- `npm run report:html`: 최신 브리핑을 금융 리포트형 HTML로 렌더링
- `npm run archive:report`: 최신 리포트의 원본 JSON·Markdown·HTML을 날짜별 아카이브로 보존
- `npm run verify:outcomes`: 아카이브된 리포트 판단을 이후 실제 지표 흐름과 대조
- `npm run publish:full`: 전체 자동 생성 파이프라인 실행
- `npm run check:copy`: 공개 산출물의 금칙/치환 대상 표현 점검
- `npm run fix:copy`: 공개 산출물에 문구 치환 규칙 일괄 적용
- `npm run admin`: 로컬 관리자 서버 실행. 옵션 페이지에서 `config/watchlist-stocks.json` 저장과 관심종목 분석 재생성 수행

## 날짜와 아카이브 기준

리포트의 `reportDate`는 한국시간(KST) 발행일입니다. 미국 주식 기준일은 별도로 `reportCalendar.usEquityReferenceDate`에 저장하며, HTML 마스트헤드와 Markdown 본문 상단에 함께 표시합니다. 예를 들어 6월 5일 한국 오전에 만든 리포트는 미국 6월 5일 정규장 마감 전이므로 미국 주식 기준일이 6월 4일로 표시될 수 있습니다.

`reportCalendar.usEquityStatus`는 `prior-session`(리포트 일자보다 앞선 거래일 종가), `same-date`, `unknown`, `intraday` 네 값입니다. `intraday`는 생성 시각이 미국 정규장 마감(미 동부 16:00, 조기 폐장일 13:00)에 10분을 더한 시각보다 앞이고 미국 주식 관측일이 그날인 경우로, 미국 주식·VIX가 종가가 아닌 장중 값입니다. 이때 `usEquityIntraday`가 `true`이고 본문·시세표에 "미국 장중 값"이 표시되며 "마감·종가" 표현을 쓰지 않습니다. 판정 근거는 `reportCalendar.usEquitySession`에 남습니다. 단위 시험은 `npm test`입니다.

`report.html`은 최신본이라 매번 덮어씁니다. `reports/YYYY-MM-DD.html`과 `posts/YYYY-MM-DD.md`는 날짜별 파일이지만 같은 날짜를 다시 생성하면 최신 내용으로 바뀝니다. 이전 실행본은 `archive/YYYY-MM-DD/runs/RUN_ID/`에 남고, 재렌더링용 최신 원본은 `archive/YYYY-MM-DD/latest/`에 저장됩니다. 사후 검증은 `archive/YYYY-MM-DD/validations/VALIDATION_RUN_ID.json`에 누적되고, 해당 일자의 최신 검증본은 `archive/YYYY-MM-DD/latest/outcome-validation.json`에 저장됩니다.

과거 날짜를 다시 HTML로 렌더링하려면 해당 날짜 아카이브가 있어야 합니다.

```bash
node --env-file-if-exists=.env scripts/render-report.mjs --date 2026-06-05
```

아카이브가 없는 날짜는 최신 `data/*.json`과 섞이지 않도록 렌더링을 중단합니다. 기존 결과를 볼 때는 `reports/YYYY-MM-DD.html`을 직접 열면 됩니다.

## 사후 검증

검증은 리포트의 정성 문장을 임의로 맞다/틀리다로 단정하지 않고, 당시 리포트가 남긴 주식·금리·변동성 판단축을 이후 1거래 세션과 5거래 세션 실제값과 비교합니다. `fetch:macro`로 갱신된 `data/macro-history.json`을 기준으로 삼습니다.

```bash
npm run fetch:macro
npm run verify:outcomes:all
node --env-file-if-exists=.env scripts/verify-outcomes.mjs --date 2026-06-10
```

검증 결과는 방향성 후속 확인용입니다. 실제 투자 성과 백테스트가 아니며, 당시 보고서의 리스크 프레이밍이 이후 데이터와 얼마나 정렬됐는지를 기록합니다.

검증 결과는 두 곳으로 되먹임됩니다.

- 리포트 HTML의 `§11 지난 판단 사후 검증` 섹션에 최근 10회 정렬/혼재/어긋남 요약과 날짜별 표가 표시됩니다.
- `rewrite:llm` 프롬프트에 최근 트랙레코드가 주입되어, 어긋남·혼재 비중이 높으면 방향 단정을 줄이고 무효화 조건을 명시하도록 어조를 조절합니다.

## 관심종목 옵션

`settings.html`에서 `config/watchlist-stocks.json`을 불러와 관심종목을 추가·복제·삭제하고 분석 메모를 수정할 수 있습니다. 일반 정적 서버에서는 브라우저 저장, JSON 복사, 파일 저장/내보내기를 사용할 수 있습니다. `npm run admin`으로 `http://127.0.0.1:8081/settings.html`을 열면 옵션 페이지에서 프로젝트 설정을 바로 저장하고 `npm run build:stocks:full` 재생성까지 실행할 수 있습니다.

## 데이터 소스

FRED 시리즈:

- `SP500`, `NASDAQCOM`, `DJIA`
- `DGS2`, `DGS10`, `DFF`, `10Y-2Y` 파생 스프레드
- `VIXCLS`
- `DEXKOUS`, `DTWEXBGS`, `DEXJPUS`
- `DCOILWTICO`, `DCOILBRENTEU`

보조 시세:

- Yahoo Finance chart API: 한국 지수, 관심종목, 매크로 다기간 비교
- Gemini Google Search grounding: 섹터 ETF, 크로스에셋, 주요 이벤트 일정

뉴스 소스:

- Federal Reserve press releases
- Federal Reserve speeches
- MarketWatch RSS
- Google News RSS search for US macro and markets

뉴스 수집은 기사 본문을 복제하지 않고 제목, 출처, 링크, 발행 시점, 요약 메타데이터 중심으로 저장합니다.

## GitHub Actions 자동화

워크플로 파일은 `.github/workflows/daily-report.yml`입니다.

동작 순서:

1. 예약 실행을 23:17~07:47 KST에 30분 간격, 09:17·11:17·13:17 KST에 예비로 걸어 둔다. GitHub가 예약을 몇 시간씩 늦게 돌리기 때문이다. `guard` 작업이 06:30 KST 이후이고 오늘 리포트가 없을 때만 생성으로 넘기고, 나머지 실행은 건너뛴다. 수동 실행(`workflow_dispatch`)도 오늘 리포트가 있으면 건너뛰며, 다시 만들려면 `gh workflow run daily-report.yml -f force=true`를 쓴다
2. `report-data` 브랜치에서 이전 생성물 상태를 복원
3. `npm run publish:full-rich`로 수집·생성·렌더링·아카이브·사후 검증 실행
4. `data`, `posts`, `reports`, `archive`, `report.html` 생성물을 `report-data` 브랜치에 커밋·푸시
5. `index.html`, `settings.html`, `app.js`, `settings.js`, `styles.css`, `report.html`, `config`, `data`, `posts`, `reports`, `archive`를 GitHub Pages artifact로 업로드
6. GitHub Pages로 배포
7. Secrets가 있으면 이메일과 텔레그램 알림 전송

생성물 브랜치:

`main`은 소스만 추적하고, 파이프라인 생성물(`data/`, `posts/`, `reports/`, `archive/`, `report.html`)은 `report-data` 브랜치에만 커밋됩니다. 로컬에서 `npm run publish:full`을 실행하면 생성물은 작업 폴더에 남지만 git에는 잡히지 않습니다. 로컬 생성물을 CI 상태로 되돌리려면 `git checkout report-data -- .` 대신 `git fetch origin report-data` 후 필요한 파일만 복사하십시오.

필수 repository secrets:

- `FRED_API_KEY`
- `GEMINI_API_KEY`

알림용 선택 secrets:

- `EMAIL_USERNAME`
- `EMAIL_APP_PASSWORD`
- `EMAIL_TO`
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID`

GitHub Pages는 저장소 Settings -> Pages에서 Source를 `GitHub Actions`로 설정해야 합니다.

배포 URL:

- `https://hankyugogo.github.io/fred_project/report.html`

## 알림

`scripts/notify-build-payload.mjs`가 최신 `data/briefings.json`에서 제목, 요약, 리포트 URL을 생성합니다.

- 이메일: Gmail SMTP로 요약 본문과 `report.html` 첨부 발송
- 텔레그램: 메시지와 `report.html` 파일 전송

Secrets가 비어 있으면 해당 알림 단계는 자동으로 건너뜁니다.

## 편집 기준

독자에게 노출되는 용어 기준은 `config/editorial-style.json`에 정리했습니다.
문체·용어 정리는 별도 작업으로 관리하며, 자동화 배선과 분리합니다.
