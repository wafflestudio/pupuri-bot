![GitHub commit activity (branch)](https://img.shields.io/github/commit-activity/m/wafflestudio/pupuri-bot/main)
![GitHub Issues or Pull Requests](https://img.shields.io/github/issues/wafflestudio/pupuri-bot)

# pupuri bot

## features

- slack watcher
- deploy watcher
- weekly dashboard
- Discord `/waffle` and 🧇 reaction giving

### slack watcher

- 와플스튜디오 슬랙에서 일어나는 채널 생성/삭제/이름변경/보관/보관취소 이벤트를 감지하여 `#slack-watcher` 채널로 알림을 보냅니다.

### deploy watcher

- release 를 생성하여 tag base 로 배포할 경우 `#deploy-watcher` 채널로 알림을 보냅니다.
- https://github.com/organizations/wafflestudio/settings/hooks/458839006 웹훅을 이용합니다.
- Discord 모드에서는 release 없이도 `deploy` GitHub Actions의 시작·완료 이벤트를 알립니다. 완료는 CI 워크플로 결과이며 Argo CD/Pod 상태와는 별개입니다.

### weekly dashboard

- OKE의 `pupuri-weekly-dashboard` CronJob이 매주 월요일 오전 11시 20분(KST)에 지난 주 통계를 Discord `#잡담방`으로 보냅니다.
- Discord 주간 통계는 GitHub 기여자를 GitHub 사용자명으로, 와플 순위를 지급 기록의 Discord ID로 표시합니다.
- GitHub 기여자 순위와 저장소 순위에서 Claude, Gemini, Codex 봇이 작성한 PR과 리뷰 댓글을 제외합니다.

### heywaffle

- 칭찬스티커로 와플을 줄 수 있습니다.
- Discord에서는 `/waffle @member [count]` 또는 다른 회원 메시지에 🧇 반응으로 지급합니다. 두 방법은 하루 5개 한도를 공유합니다. 같은 반응을 제거 후 다시 달아도 중복 지급되지 않습니다.
- Discord 운영은 `pupuri-prod` 전용 MongoDB의 빈 `waffle` 데이터베이스에서 시작합니다.

## setup

먼저 [`bun`](https://bun.sh/) 이 설치되어 있어야 합니다.

아래 환경변수들을 `.env.local` 에 세팅해주세요. 하드코딩된 채널의 경우 개인 DM으로 세팅하면 더 좋을 수 있습니다.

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

서버를 띄우려면 아래와 같이 수행해주세요.

```bash
bun dev:server
```

weekly dashboard 전송을 테스트하려면 아래와 같이 수행해주세요.

```bash
bun send:weekly-dashboard
```

## deploy

서버는 `main` 브랜치에 머지하면 자동으로 배포됩니다. `deploy` GitHub Actions가 이미지를 OCIR에 푸시한 뒤 `waffle-world-oci/argocd/pupuri-prod/kustomization.yaml`의 이미지 태그를 갱신하고, Argo CD가 새 이미지를 동기화합니다.

배포 워크플로에는 `OCI_AUTH_TOKEN`과 `DEPLOYER_APP_PRIVATE_KEY` 저장소 시크릿이 필요합니다. 이 키의 GitHub App은 `waffle-world-oci`에 `contents: write` 권한으로 설치되어 있어야 합니다. 서버와 주간 통계 CronJob은 같은 이미지 태그를 사용합니다.

서버와 주간 통계의 JSON 에러 로그는 운영 클러스터의 Alloy를 거쳐 Loki에서 조회합니다.

## Discord 전환 준비

Discord 애플리케이션 `1582792660815450335`를 서버 `1496684926437691392`에 설치합니다. 서버 실행 시 `DISCORD_ENABLED=true`, `SLACK_ENABLED=false`, `DISCORD_APPLICATION_ID`, `DISCORD_GUILD_ID`, `DISCORD_DEPLOY_CHANNEL_ID`를 설정합니다. 🧇는 일반 유니코드 이모지라 별도 ID가 필요하지 않습니다.

OCI 콘솔의 춘천 리전 `wafflestudio-vault`에 `pupuri-bot` 이름으로 JSON 시크릿을 등록합니다. [시크릿 생성](https://docs.oracle.com/en-us/iaas/Content/secret-management/Tasks/create-secret.htm)에서 해당 Vault의 암호화 키를 선택하고, Manual 및 Plain Text 입력으로 아래 JSON을 저장합니다. External Secrets가 `pupuri-prod`에 같은 이름의 Kubernetes Secret으로 동기화합니다.

```json
{
  "DISCORD_BOT_TOKEN": "<Discord 봇 토큰>",
  "GITHUB_WEBHOOK_SECRET": "<GitHub 조직 웹훅 서명 키>",
  "GHP_ACCESS_TOKEN": "<주간 통계용 GitHub 토큰>",
  "MONGODB_ROOT_PASSWORD": "<새 관리자 비밀번호>",
  "MONGODB_PASSWORD": "<새 앱 비밀번호>"
}
```

DB 비밀번호는 `openssl rand -hex 32`를 두 번 실행해 서로 다른 값을 사용합니다. 빈 PVC로 MongoDB가 처음 시작될 때 이미지가 `admin` 인증 DB에 관리자 `admin`을 생성하고, 초기화 스크립트가 `waffle`에 `readWrite` 권한을 가진 `pupuri` 사용자를 생성합니다. `waffle.logs` 컬렉션은 첫 와플 지급 때 인덱스와 함께 생성됩니다. 서버와 CronJob은 `mongodb://pupuri-mongodb:27017/waffle`에 앱 계정으로 접속합니다. 관리자 비밀번호는 MongoDB Pod에만 주입됩니다.

MongoDB 초기화는 빈 PVC에서 한 번 실행됩니다. 이후 비밀번호를 바꿀 때는 MongoDB에서 해당 사용자의 비밀번호를 변경하고 Vault 값도 갱신합니다. 앱 비밀번호 변경 후에는 새 Secret이 동기화된 다음 서버를 재시작합니다. 기존 Atlas URI와 Truffle 키, Actions의 주간 통계 시크릿과 변수는 전환 후 사용하지 않습니다.

1. Vault 시크릿을 준비합니다. [조직 GitHub 웹훅](https://github.com/organizations/wafflestudio/settings/hooks/458839006)의 Secret에도 같은 `GITHUB_WEBHOOK_SECRET` 값을 등록하고 `Workflow runs` 구독을 확인합니다.
2. Pupuri 코드 PR을 먼저 머지합니다. 배포 워크플로가 서버와 주간 통계를 모두 포함한 새 이미지 태그를 GitOps에 반영했는지 확인한 뒤, 인프라 PR을 머지합니다.
3. Argo CD에서 ExternalSecret, MongoDB StatefulSet과 PVC가 준비됐는지 확인합니다. Deployment는 `replicas: 0`, CronJob은 `suspend: true`로 시작합니다.
4. 수동 Job을 `team-infra` (`1499456657527279646`)로 실행해 주간 통계를 테스트합니다. Deployment를 1개로 올려 같은 채널에서 배포 알림을 확인하고 `/waffle` 명령과 🧇 반응을 시험합니다.
5. 검증 후 배포 알림 채널을 `deploy-watcher` (`1523572242473287820`)로 바꾸고 CronJob의 `suspend`를 해제해 `#잡담방` (`1530903101966647447`) 정기 발송을 시작합니다.

수동 Job의 채널을 지정하는 예입니다.

```bash
kubectl -n pupuri-prod create job "pupuri-weekly-test-$(date +%s)" \
  --from=cronjob/pupuri-weekly-dashboard --dry-run=client -o json |
  jq '(.spec.template.spec.containers[].env[] | select(.name == "DISCORD_WEEKLY_CHANNEL_ID").value) = "1499456657527279646"' |
  kubectl -n pupuri-prod create -f -
```
