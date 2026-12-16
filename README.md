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

- 매주 월요일 아침 11시 20분에 지난 주 통계를 지정된 active 채널로 보냅니다.

### heywaffle

- 칭찬스티커로 와플을 줄 수 있습니다.
- Discord에서는 `/waffle @member [count]` 또는 다른 회원 메시지에 🧇 반응으로 지급합니다. 두 방법은 하루 5개 한도를 공유합니다. 같은 반응을 제거 후 다시 달아도 중복 지급되지 않습니다.
- 기존 Slack 기록은 Discord 기록과 합치지 않습니다.
- https://cloud.mongodb.com/v2/67979f416121847ae5d10c2a#/overview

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
MONGODB_URI=mongodb+srv://...
TRUFFLE_API_KEY=...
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

배포 워크플로에는 `DEPLOYER_APP_PRIVATE_KEY` 저장소 시크릿이 필요합니다. 이 키의 GitHub App은 `waffle-world-oci`에 `contents: write` 권한으로 설치되어 있어야 합니다.

weekly dashboard 는 github actions 로 수행되기에, main에 머지만 되었다면 별도의 배포가 필요하진 않습니다.

## Discord 전환 준비

Discord 애플리케이션 `1582792660815450335`를 서버 `1496684926437691392`에 설치합니다. 서버 실행 시 `DISCORD_ENABLED=true`, `SLACK_ENABLED=false`, `DISCORD_APPLICATION_ID`, `DISCORD_GUILD_ID`, `DISCORD_DEPLOY_CHANNEL_ID`를 설정합니다. 🧇는 일반 유니코드 이모지라 별도 ID가 필요하지 않습니다.

`waffle-world-oci`의 `pupuri-prod`는 OCI Vault의 `pupuri-runtime` JSON을 ExternalSecret으로 읽습니다. JSON에는 다음 키가 필요합니다. 값은 코드나 채팅에 넣지 않습니다.

```json
{
  "DISCORD_BOT_TOKEN": "...",
  "GITHUB_WEBHOOK_SECRET": "...",
  "MONGODB_URI": "mongodb+srv://...",
  "TRUFFLE_API_KEY": "..."
}
```

`GITHUB_WEBHOOK_SECRET`는 [조직 GitHub 웹훅](https://github.com/organizations/wafflestudio/settings/hooks/458839006)의 Secret에도 같은 값으로 설정해야 합니다. Discord 모드에서는 서명 없는 배포 웹훅을 거절합니다. 현재 운영 Deployment는 `replicas: 0`이므로 시크릿 준비 및 검증 후 1로 올립니다. 첫 배포 알림 채널은 `team-infra` (`1499456657527279646`)로 설정하고, 검증 후 `deploy-watcher` (`1523572242473287820`)로 바꿉니다.

주간 통계는 GitHub Actions에서 실행됩니다. Pupuri 저장소 Actions secret `DISCORD_BOT_TOKEN`에 같은 봇 토큰을 추가한 뒤 수동 실행 `send-weekly-dashboard`의 `team-infra` 대상을 선택해 시험합니다. 정기 발송을 Discord로 전환할 때 Actions 변수 `PUPURI_WEEKLY_PROVIDER=discord`를 설정하면 매주 `#잡담방` (`1530903101966647447`)으로 발송됩니다. 변수가 없으면 기존 Slack 발송을 유지합니다.
