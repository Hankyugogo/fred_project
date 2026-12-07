---
type: project
status: maintenance
area: personal-economy
project_id: fred-market-briefing
created: 2026-05-14
updated: 2026-12-07
original_path: /Users/parkhankyu/박한규/personal-work/economy/fred-market-briefing
current_path: /Users/parkhankyu/Knowledge-OS/01_Areas/personal-economy/projects/fred-market-briefing
remote: https://github.com/Hankyugogo/fred_project
tags:
  - project
  - economy
  - fred
  - market-briefing
  - static-report
up: "[[01_Areas/개인경제/00_AREA|개인경제]]"
title: "프레드 시장브리핑"
aliases:
  - "프레드 시장브리핑"
---

# FRED Market Briefing

## Identity

Area: personal-economy  
Category: market data pipeline / daily briefing / static report  
Status: maintenance (2026-11-10 변경, 06 계기판에 자료를 대는 역할)  
Original path: `/Users/parkhankyu/박한규/personal-work/economy/fred-market-briefing`  
Current path: `/Users/parkhankyu/Knowledge-OS/01_Areas/personal-economy/projects/fred-market-briefing`

## Goal

Automatically collect U.S. economic indicators and market/news context, then publish Korean daily economy briefings and static HTML reports.

## Context

This project belongs to the `personal-economy` Area. It was moved into Knowledge-OS on 2026-05-22 after creating backup commit `220817f` (`Backup before Knowledge-OS migration`).

## Current Source Of Truth

- Project guide: `README.md`
- Package scripts: `package.json`
- Main integrated report page: `index.html`
- Options page: `settings.html`
- Latest report output: `report.html`
- Daily Markdown posts: `posts/`
- Static HTML reports: `reports/`
- Configuration: `config/`
- Scripts: `scripts/`
- Data output: `data/`
- Automation notes: `automation/README.md`

## Operational Dependencies

- `.env` may contain `FRED_API_KEY` or other secrets. Do not read, print, or move it unless explicitly requested.
- The project has a remote Git repository: `https://github.com/Hankyugogo/fred_project`.
- Git status was dirty during the 2026-05-14 folder review, then preserved in backup commit `220817f` before physical migration on 2026-05-22.
- `README.md` and `automation/README.md` used to contain hard-coded `cd /Users/parkhankyu/박한규/personal-work/economy/fred-market-briefing` examples. They were converted to repository-root instructions on 2026-05-21.
- Local scheduler entries outside this repository still need review because they may assume the old path.
- `package.json`, `.github/workflows/daily-report.yml`, and the checked scripts are mostly repo-root relative, so the main code path appears portable if launched from the repository root.
- The former untracked `경제 리포트/` folder was identical to `/Users/parkhankyu/Downloads/경제 리포트` by `diff -qr` and was removed from this repository with owner approval on 2026-05-21.

## Current Commands

- `npm run publish:full`: full production-style pipeline
- `npm run publish:full-demo`: demo pipeline
- `npm run build:stocks`: build watchlist data
- `npm run build:stocks:full`: fetch watchlist prices and rebuild watchlist analysis
- `npm run report:html`: render latest report
- `npm run check:copy`: check public editorial copy gate
- `npm run fix:copy`: apply editorial copy replacements to public outputs
- `npm run serve`: local static server on port 8080
- `npm run admin`: local admin server on port 8081 for options save and watchlist rebuild

## Do Not

- Do not move this folder again before checking Git status, scheduler paths, and runtime dependencies.
- Do not edit `.env` without explicit approval.
- Do not treat generated `data/`, `report.html`, or `reports/` as source unless the task explicitly targets output files.
- Do not overwrite editorial configuration without checking `config/editorial-style.json`.
- Do not reintroduce the nested `경제 리포트/` duplicate into this repository.

## Current Automation Direction

- 2026-11-10: 로컬 launchd `com.parkhankyu.fred-dispatch`(06:10)를 껐다. 실행 요청은 06 `scripts/261006_daily-dashboard_r1.sh`가 07:50 첫 실행 때 뒤에서 부르고 최대 20분 기다린다. 근거는 [[01_Areas/개인경제/projects/06-2606-개인자산/docs/261110_시장파이프라인-통합안_r1|시장 파이프라인 통합안 r1]]. plist는 `~/Library/LaunchAgents/disabled/`에 있다.
- 2026-12-01: 11-23~12-01 중 7일 06 계기판 로그에 `fred-dispatch code 2`가 남았다. 07:50 첫 실행 때 `gh workflow run`이 `error connecting to api.github.com`으로 한 번 실패하면 바로 끝났기 때문이다(그날 리포트는 09시대 매시 실행이 다시 요청해 게시됐다). `automation/261106_fred-dispatch_r1.sh`가 대기 시간(06은 20분) 안에서 1분마다 실행 요청을 다시 하고, 늦게 요청이 들어가면 요청 뒤 최소 6분을 기다리도록 고쳤다. 종료 코드 2는 대기 시간 내내 요청이 실패했을 때만 나온다. 다음 확인: 12-02 07:50 실행에서 `logs/fred-dispatch.log`에 `dispatch ... (요청 N회 실패 뒤)` 또는 `dispatch`와 `ready`가 남는지 본다.

- 2026-12-07: 리포트 생성을 GitHub 예약 실행 중심으로 바꿨다(사용자 승인). 예약 트리거(06:07·09:07 KST)는 전부터 있었지만 GitHub가 늦게 돌렸다. 예약 실행 300건의 시작 시각을 보면 06:07 KST 예약이 7월에는 07시대, 9월 08시대, 10월 08~10시, 11월 09~13시에 시작했고 12-01~12-07에는 5~19시간 뒤에 시작했다. 늦게 시작한 실행이 자정을 넘겨 12-02(00:56 KST)·12-03(01:42 KST) 리포트를 미국 장중 값으로, 12-04 리포트를 마감 2분 전(05:58 KST)에 만든 일도 있었다.
  - 예약 시각: `17,47 14-22 * * *`(23:17~07:47 KST, 30분 간격 18회)와 `17 0,2,4 * * *`(09:17·11:17·13:17 KST 예비). 한 시각에 기대지 않고 여러 번 걸어, 어느 실행이든 06:30 KST 이후 처음 시작한 것이 리포트를 만든다.
  - `guard` 작업: 예약 실행은 06:30~22:00 KST이고 오늘(KST) 리포트가 report-data에 없을 때만 생성한다. 수동 실행도 오늘 리포트가 있으면 건너뛴다(전에는 수동 실행이 항상 다시 만들었다). 다시 만들 때는 `gh workflow run daily-report.yml -f force=true`. guard는 Pages 환경 없이 따로 돌아 건너뛰는 실행은 10초쯤 쓴다. concurrency 그룹 `daily-economy-report`가 겹친 실행을 줄 세우므로 뒤 실행은 앞 실행이 게시한 뒤 guard에서 걸러진다.
  - 06:30 KST(21:30 UTC) 근거: 미국 정규장 마감이 겨울 21:00 UTC, 여름 20:00 UTC다. 마감 뒤 실행한 12-05 리포트(23:01 UTC 생성)와 11-28 리포트(22:50 UTC 생성)는 직전 거래일 종가를 담았다. FRED의 SP500·VIXCLS는 하루 늦어 `fetch:market-supplements`가 네이버 금융 세계지수 값으로 바꿔 넣으므로 FRED 갱신을 기다릴 필요가 없다. DGS2·DGS10은 어느 시각에 돌려도 1~2거래일 늦다. 생성은 3~5분 걸려, 06:30~07:50 KST에 시작하는 예약 실행이 하나라도 제때 돌면 08시 전에 게시된다. 마감 30분 뒤 실행에서 종가가 들어오는지는 아직 본 적이 없어 12-08 리포트의 `usEquityReferenceDate`로 확인한다.
  - 주말·미국 휴장일도 지금처럼 매일 만든다.
  - `automation/261106_fred-dispatch_r1.sh`는 예비로 남겼다. 오늘 리포트가 있으면 요청 없이 0으로 끝나고, 없을 때만 요청한다. 종료 코드 0·1·2는 그대로다.
  - 60일 무활동 시 예약 중지: `main`은 2026-07-12부터 12-07까지 148일 동안 원격 커밋이 없었는데 예약 실행은 계속 돌았다. report-data로 올라가는 매일 게시 커밋이 저장소 활동으로 잡힌다고 본다. 리포트 생성이 60일 넘게 끊기면 예약이 꺼질 수 있고, 그때는 `gh workflow enable daily-report.yml -R Hankyugogo/fred_project`로 다시 켠다.
  - 12-07 시험: 커밋 `7d3fdf0`을 origin main에 올린 뒤 수동 실행 47766941964(15:50 KST)가 guard 2초 만에 "2026-12-07 리포트와 archive manifest가 이미 있어 건너뛴다"로 끝났고 build-report는 skipped, report-data는 `9282b9e` 그대로였다. 새 예약의 첫 실행은 12-07 23:17 KST(시간대 밖이라 건너뛰는 것이 정상)이고, 첫 생성 후보는 12-08 06:47 KST 예약이다.
  - 남은 위험: GitHub가 모든 예약 실행을 08시 뒤로 미루는 날은 예비 스크립트(06 아침 실행)에 기댄다. 12-08부터 한 주 동안 `gh run list -R Hankyugogo/fred_project --workflow daily-report.yml --event schedule --limit 30`으로 예약 실행 시작 시각과 생성 시각을 보고, 08시 전 게시가 안 되는 날이 잦으면 GitHub 밖에서 실행을 요청하는 방법(외부 예약 서비스가 workflow_dispatch API 호출)을 사용자와 정한다.
- 2026-12-07: 장중 생성 리포트를 구분하게 했다(사용자 승인, 06 전담 보고). 12-02·12-03·12-04 리포트는 미 동부 10:56·11:42·15:58에 만들어졌는데 manifest `usEquityStatus`가 `prior-session`이었다.
  - `scripts/lib/report-calendar.mjs`: 생성 시각을 미 동부 시각으로 바꿔(서머타임은 `America/New_York` 시간대가 처리) 그날 정규장 마감(16:00, 조기 폐장일 13:00)에 10분을 더한 시각보다 앞이고 미국 주식 관측일이 그날이면 `usEquityStatus`를 `intraday`로 적는다. 휴장일(신정·MLK·대통령의 날·성금요일·메모리얼·준틴스·독립기념일·노동절·추수감사절·성탄절, 대체 휴장 포함)과 조기 폐장(추수감사절 다음 날, 평일 12-24, 독립기념일 전날)은 규칙으로 계산한다. 국장일 같은 임시 휴장은 모른다.
  - 기존 값 `prior-session`·`same-date`·`unknown`과 필드 이름은 그대로다. 더한 필드는 `usEquityIntraday`(불리언)와 `usEquitySession`(`generatedAtEastern`, `sessionDate`, `sessionOpen`, `earlyClose`, `regularClose`, `intraday`)이다. `usEquityReferenceDate`는 장중일 때 진행 중인 거래일 날짜다.
  - 장중 발행본 표기: 본문 첫머리 줄이 `미국 주식 기준일 YYYY-MM-DD(미국 장중 값)`이 되고(06 정규식 `미국 주식 기준일 (\d{4}-\d{2}-\d{2})`은 그대로 맞는다) `note`가 장중 값임을 밝힌다. HTML은 머리띠·§01·§02·§03 시세표·§10·꼬리말에 "장중"을 붙이고 "종가·마감했다"를 바꾼다. 대체 본문과 데이터 브리핑도 "마감했다"를 쓰지 않는다. LLM 재작성에는 장중 규칙을 지시문에 넣고, 미국 주식·VIX 문장이나 제목에 "마감·종가"가 남으면 검증 실패로 처리해 대체 본문으로 넘어간다.
  - 시험: `npm test`(`tests/report-calendar.test.mjs`, 9건 통과). 실제 사례 3건, 06:30 KST 예약 창과 낮 예비 예약(prior-session), 장중 force 실행, 서머타임, 조기 폐장, 휴장일·주말을 시각을 넣어 확인했다. report-data의 12-02(장중)·12-05(마감 뒤) 원본 자료로 화면 문구도 대조했다. 실제 파이프라인은 돌리지 않았고 리포트를 다시 게시하지 않았다. LLM이 장중 지시를 따르는지는 실제 장중 실행이 있어야 확인된다.
  - 이미 게시된 12-02·12-03·12-04 리포트는 손대지 않았다. report-data에는 정정 주석을 남기는 구조가 없다(`archive/<날짜>/validations/`는 사후 검증용). 그 세 날짜의 표시는 06의 `records/261207_FRED-장중값-주석_r1.json`이 맡는다.
- Use `settings.html` for watchlist add/edit/delete instead of direct vibe-coding changes.
- Use `npm run admin` when settings must be saved back to `config/watchlist-stocks.json` and followed by watchlist regeneration.
- Keep `npm run check:copy` green by running public outputs through `scripts/editorial-copy.mjs` before publication.

## Next Actions

- 2026-11-06 GitHub 예약 실행(06:07·09:07 KST)이 밀려 최근 2주 실제 게시가 08:07~14:40(중앙값 09:36)이었다. 아침 계기판(08:30)이 어제 리포트를 쓰지 않도록 `automation/261106_fred-dispatch_r1.sh`를 더했다. 오늘(KST) `archive/<날짜>`가 report-data에 없으면 `gh workflow run daily-report.yml`로 직접 실행하고 올라올 때까지 기다린다. 이미 게시된 날은 워크플로의 report_guard가 건너뛴다. launchd `com.parkhankyu.fred-dispatch`가 06:10에 부르고(30분 대기), [[01_Areas/개인경제/projects/06-2606-개인자산/00_PROJECT|개인자산 투자관리]] 계기판 실행 스크립트도 취합 전에 부른다(10분 대기). 11/06 첫 직접 실행은 08:34 요청, 3분 50초 만에 게시됐다. 실행 기록은 `logs/`(git 제외)
- 2026-10-27 확인: 리포트는 GitHub Actions(`.github/workflows/daily-report.yml`, 하루 두 번)에서 계속 생성되어 `report-data` 브랜치, GitHub Pages, 메일, 텔레그램으로 나간다. 이 로컬 폴더의 `main`은 2026-07-12 커밋에 머물러 있어 로컬 `posts/`·`data/`는 최신이 아니다. 최신본은 `git show origin/report-data:posts/<날짜>.md`로 읽는다. 개인경제 취합 스크립트([[01_Areas/개인경제/projects/06-2606-개인자산/00_PROJECT|개인자산 투자관리]]의 `scripts/261027_insight-hub_r1.py`)가 매일 `report-data`를 받아 한 줄 요약과 임계치를 가져간다
- Update any local scheduler entry that assumes the old directory.
- Standardize the public concept as a Korean daily macro briefing and static report system.
- Decide whether the remaining `/Users/parkhankyu/Downloads/경제 리포트` reference copy should be archived or deleted.
- Preserve `.env` without printing its contents if the whole repository is moved.

<!-- control-tower:auto:start -->

## 문서 (자동) · 65개

- [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/README|README]]

> [!note]- automation/ · 3개
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/automation/README|README]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/automation/automation-status-2026-06-07|automation-status-2026-06-07]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/automation/automation-status-2026-06-15|automation-status-2026-06-15]]

> [!note]- posts/ · 61개
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-04-23|2026-04-23]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-04-24|2026-04-24]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-04-25|2026-04-25]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-04-26|2026-04-26]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-04-27|2026-04-27]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-04-28|2026-04-28]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-02|2026-05-02]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-03|2026-05-03]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-05|2026-05-05]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-06|2026-05-06]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-19|2026-05-19]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-20|2026-05-20]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-21|2026-05-21]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-22|2026-05-22]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-23|2026-05-23]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-24|2026-05-24]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-25|2026-05-25]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-27|2026-05-27]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-28|2026-05-28]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-30|2026-05-30]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-05-31|2026-05-31]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-01|2026-06-01]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-02|2026-06-02]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-03|2026-06-03]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-04|2026-06-04]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-05|2026-06-05]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-07|2026-06-07]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-08|2026-06-08]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-10|2026-06-10]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-11|2026-06-11]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-12|2026-06-12]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-13|2026-06-13]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-14|2026-06-14]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-15|2026-06-15]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-16|2026-06-16]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-17|2026-06-17]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-18|2026-06-18]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-19|2026-06-19]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-20|2026-06-20]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-21|2026-06-21]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-22|2026-06-22]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-23|2026-06-23]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-24|2026-06-24]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-25|2026-06-25]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-26|2026-06-26]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-27|2026-06-27]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-28|2026-06-28]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-29|2026-06-29]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-06-30|2026-06-30]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-01|2026-07-01]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-02|2026-07-02]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-03|2026-07-03]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-04|2026-07-04]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-05|2026-07-05]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-06|2026-07-06]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-07|2026-07-07]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-08|2026-07-08]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-09|2026-07-09]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-10|2026-07-10]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-11|2026-07-11]]
> - [[01_Areas/개인경제/projects/01-2605-프레드-시장브리핑/posts/2026-07-12|2026-07-12]]

<!-- control-tower:auto:end -->
