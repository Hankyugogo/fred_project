#!/bin/zsh
# 예비 경로. 오늘(KST) FRED 리포트가 report-data 브랜치에 이미 있으면 요청 없이 0으로 끝낸다.
# 없을 때만 GitHub 워크플로를 직접 실행(workflow_dispatch)하고 올라올 때까지 기다린다.
# 2026-12-07부터 리포트는 GitHub 예약 실행이 06:30 KST 이후 스스로 만든다(.github/workflows/daily-report.yml의 guard).
# 예약 실행이 몇 시간씩 밀리는 날이 있어 이 스크립트를 남긴다. 개인자산 계기판 실행 스크립트(06)가 아침 취합 전에 부른다.
# 워크플로 guard가 예약·수동 실행 모두 오늘 리포트가 있으면 건너뛰므로, 예약 실행과 겹쳐 요청해도 중복 게시되지 않는다.
# 실행 요청이 실패하면 대기 시간 안에서 1분마다 다시 요청한다(잠에서 막 깬 맥은 api.github.com 연결이 자주 실패한다).
# 늦게 요청이 들어가면 게시(약 4분)를 볼 수 있게 요청 뒤 최소 6분은 기다린다.
# 종료 코드: 0 오늘 리포트 있음, 1 요청은 했지만 대기 시간 안에 안 올라옴, 2 대기 시간 내내 실행 요청 실패
set -u
REPO="/Users/parkhankyu/박한규작업/01_Areas/개인경제/projects/01-2605-프레드-시장브리핑"
LOGS="$REPO/logs"
mkdir -p "$LOGS"
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
today="$(TZ=Asia/Seoul date +%F)"
sent="$LOGS/fred-dispatch-${today}.sent"
wait_min="${1:-20}"

has_today() {
  git -C "$REPO" fetch -q origin report-data 2>/dev/null
  git -C "$REPO" ls-tree --name-only origin/report-data archive/ 2>/dev/null | grep -qx "archive/$today"
}

log() { echo "$(date '+%F %T') $*" >> "$LOGS/fred-dispatch.log"; }

# 예약 실행이 이미 게시했으면 요청하지 않는다
has_today && exit 0

# 같은 날 30분 안에 이미 실행을 요청했으면 다시 요청하지 않고 기다리기만 한다
dispatched=0
if [[ -f "$sent" ]] && (( $(date +%s) - $(stat -f %m "$sent") <= 1800 )); then
  dispatched=1
fi

deadline=$(( $(date +%s) + wait_min * 60 ))
fails=0
last_err=""
while true; do
  if (( ! dispatched )); then
    if out="$(gh workflow run daily-report.yml -R Hankyugogo/fred_project 2>&1)"; then
      dispatched=1
      touch "$sent"
      [[ -n "$out" ]] && echo "$out" >> "$LOGS/fred-dispatch.log"
      log "dispatch $today$( (( fails )) && echo " (요청 ${fails}회 실패 뒤)")"
      (( deadline < $(date +%s) + 360 )) && deadline=$(( $(date +%s) + 360 ))
    else
      (( fails++ ))
      last_err="${out%%$'\n'*}"
    fi
  fi
  (( $(date +%s) + 60 > deadline )) && break
  sleep 60
  if has_today; then
    log "ready $today"
    find "$LOGS" -name 'fred-dispatch-*.sent' -mtime +14 -delete
    exit 0
  fi
done

if (( ! dispatched )); then
  log "dispatch 실패 $today (${fails}회, ${wait_min}분): $last_err"
  exit 2
fi
log "timeout $today (${wait_min}분)"
exit 1
