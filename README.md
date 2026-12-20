![GitHub commit activity (branch)](https://img.shields.io/github/commit-activity/m/wafflestudio/pupuri-bot/main)
![GitHub Issues or Pull Requests](https://img.shields.io/github/issues/wafflestudio/pupuri-bot)

# pupuri bot

## 운영 구조

```mermaid
flowchart LR
    Gateway["Discord 명령·반응"] --> Bot
    Webhook["GitHub 조직 웹훅"] --> Bot
    Browser["브라우저"] -->|GET /dashboard| Bot

    subgraph OKE["OKE · pupuri-prod"]
        Bot["Pupuri 서버<br/>Deployment"]
        Weekly["주간 통계<br/>CronJob"]
        Mongo[("전용 MongoDB<br/>waffle.logs")]
        Bot -->|와플 기록 저장·조회| Mongo
        Weekly -->|와플 기록 조회| Mongo
        Mongo --- PVC["PVC"]
    end

    Weekly -->|PR·리뷰 댓글 조회| API["GitHub API"]
    Bot -->|배포 알림| DeployChannel["Discord · deploy-watcher"]
    Weekly -->|주간 통계| WeeklyChannel["Discord · 잡담방"]
```

서버를 띄워 두고 주간 통계만 CronJob으로 따로 돌려요. 둘 다 OKE 클러스터 안의 전용 MongoDB에 접속해요.

## 기능

### Slack 채널 알림

Slack 채널이 생기거나 이름·보관 상태가 바뀌면 `#slack-watcher`에 알려줘요.

### 배포 알림

GitHub 조직 웹훅으로 배포 이벤트를 받아 `#deploy-watcher`에 보내요. Slack에서는 태그 기반 배포의 릴리스를 알리고, Discord에서는 릴리스 없이도 `deploy` 워크플로의 시작과 완료를 알려줘요. Discord 완료 알림에 표시하는 값은 GitHub Actions 실행 결과예요. [조직 웹훅 설정](https://github.com/organizations/wafflestudio/settings/hooks/458839006)

### 주간 통계

`pupuri-weekly-dashboard` CronJob이 매주 월요일 오전 11시 20분(KST)에 지난주 통계를 Discord `#잡담방`에 보내요. 기여자는 GitHub 사용자명으로, 와플 순위는 지급 기록에 있는 Discord ID로 표시해요. Claude, Gemini, Codex 봇이 작성한 PR과 리뷰 댓글은 GitHub 기여자·저장소 순위에서 빼요.

### 와플 주기

와플은 동료에게 고마움을 전하는 칭찬 스티커예요. Discord에서는 `/waffle @member [count]`를 쓰거나 다른 회원의 메시지에 🧇 반응을 달면 와플을 줄 수 있어요. 하루에 줄 수 있는 와플은 두 방법을 합쳐 5개예요. 같은 반응을 지웠다가 다시 달아도 한 번만 지급해요. Discord 운영은 `pupuri-prod` 전용 MongoDB의 빈 `waffle` DB에서 시작해요.

## setup

[`bun`](https://bun.sh/)을 설치해 주세요.

로컬에서 Slack 모드로 실행할 때는 아래 환경변수를 `.env.local`에 넣어요. 테스트 알림을 혼자 보려면 채널 ID에 본인 DM을 넣어도 돼요.

```env
SLACK_BOT_TOKEN=SVs...
SLACK_AUTH_TOKEN=xoxb-...
GHP_ACCESS_TOKEN=github_pat_...
SLACK_WATCHER_CHANNEL_ID=C051TJXA7UZ
DEPLOY_WATCHER_CHANNEL_ID=C051TJXA7UZ
SLACK_WEEKLY_CHANNEL_ID=C051TJXA7UZ
GITHUB_ORGANIZATION=wafflestudio
MONGODB_URI=mongodb://localhost:27017/waffle
```

로컬 서버는 이렇게 띄워요.

```bash
bun dev:server
```

주간 통계 발송을 로컬에서 테스트할 때는 이 명령을 실행해요.

```bash
bun send:weekly-dashboard
```

## deploy

`main`에 머지하면 `deploy` GitHub Actions가 이미지를 빌드해 OCIR에 올려요. 워크플로가 `waffle-world-oci/argocd/pupuri-prod/kustomization.yaml`의 이미지 태그를 바꾸면 Argo CD가 그 태그를 서버와 주간 통계 CronJob에 적용해요.

배포에는 저장소 시크릿 `OCI_AUTH_TOKEN`과 `DEPLOYER_APP_PRIVATE_KEY`가 필요해요. 이 키를 쓰는 GitHub App은 `waffle-world-oci`에 설치돼 있어야 하고 `contents: write` 권한이 필요해요.

서버와 주간 통계가 남긴 JSON 에러 로그는 Alloy가 수집해요. 로그는 Loki에서 보면 돼요.

## Discord 전환 준비

Discord 애플리케이션 `1582792660815450335`를 서버 `1496684926437691392`에 설치해요. Pupuri를 실행할 때 `DISCORD_ENABLED=true`, `SLACK_ENABLED=false`, `DISCORD_APPLICATION_ID`, `DISCORD_GUILD_ID`, `DISCORD_DEPLOY_CHANNEL_ID`를 설정해 주세요. 🧇는 일반 유니코드 이모지라 그대로 쓰면 돼요.

OCI 콘솔에서 춘천 리전의 `wafflestudio-vault`를 열고 `pupuri-bot` 시크릿을 만들어요. Vault의 암호화 키를 고른 뒤 Manual / Plain Text 입력란에 아래 JSON을 넣으면 돼요. External Secrets가 `pupuri-prod`에 같은 이름의 Kubernetes Secret을 만들어 Vault 값과 동기화해요. [OCI 시크릿 생성 문서](https://docs.oracle.com/en-us/iaas/Content/secret-management/Tasks/create-secret.htm)

```json
{
  "DISCORD_BOT_TOKEN": "<Discord 봇 토큰>",
  "GITHUB_WEBHOOK_SECRET": "<GitHub 조직 웹훅 서명 키>",
  "GHP_ACCESS_TOKEN": "<주간 통계용 GitHub 토큰>",
  "MONGODB_ROOT_PASSWORD": "<새 관리자 비밀번호>",
  "MONGODB_PASSWORD": "<새 앱 비밀번호>"
}
```

DB 비밀번호는 `openssl rand -hex 32`를 두 번 실행해 서로 다른 값으로 만들어요. MongoDB가 빈 PVC로 처음 뜨면 이미지가 `admin` 인증 DB에 관리자 `admin`을 만들고 초기화 스크립트가 `waffle`에 `readWrite` 권한이 있는 앱 사용자 `pupuri`를 만들어요. 첫 와플 지급 때 `waffle.logs` 컬렉션과 인덱스가 생겨요.

서버와 CronJob은 앱 계정으로 `mongodb://pupuri-mongodb:27017/waffle`에 접속해요. 관리자 비밀번호는 MongoDB Pod에만 넣어요.

MongoDB 초기화는 빈 PVC에서 한 번만 돌아요. 나중에 비밀번호를 바꿀 때는 MongoDB 사용자 비밀번호와 Vault 값을 같이 바꿔 주세요. 앱 비밀번호를 바꿨다면 새 Secret이 동기화된 뒤 서버를 재시작해요. 전환이 끝나면 기존 Atlas URI, Truffle 키, GitHub Actions의 주간 통계 시크릿과 변수는 Pupuri 설정에서 빠져요.

1. Vault 시크릿을 준비해요. 조직 웹훅의 Secret에도 같은 `GITHUB_WEBHOOK_SECRET` 값을 넣고 `Workflow runs`가 켜져 있는지 확인해요. [조직 GitHub 웹훅 설정](https://github.com/organizations/wafflestudio/settings/hooks/458839006)
2. Pupuri 코드 PR을 먼저 머지해요. 서버와 주간 통계를 담은 이미지 태그가 GitOps에 반영되면 인프라 PR을 머지해요.
3. Argo CD에서 ExternalSecret, MongoDB StatefulSet, PVC가 준비됐는지 봐요. Deployment는 `replicas: 0`, CronJob은 `suspend: true`로 시작해요.
4. 수동 Job으로 `team-infra` (`1499456657527279646`)에 주간 통계를 보내 봐요. Deployment를 1개로 올리고 같은 채널에서 배포 알림을 확인한 뒤 `/waffle`과 🧇 반응도 시험해요.
5. 테스트가 끝나면 배포 알림을 `deploy-watcher` (`1523572242473287820`)로 바꿔요. CronJob의 `suspend`를 풀면 `#잡담방` (`1530903101966647447`) 정기 발송이 시작돼요.

수동 Job을 `team-infra`로 보내려면 아래 명령을 실행해요.

```bash
kubectl -n pupuri-prod create job "pupuri-weekly-test-$(date +%s)" \
  --from=cronjob/pupuri-weekly-dashboard --dry-run=client -o json |
  jq '(.spec.template.spec.containers[].env[] | select(.name == "DISCORD_WEEKLY_CHANNEL_ID").value) = "1499456657527279646"' |
  kubectl -n pupuri-prod create -f -
```
