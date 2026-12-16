import type { ChannelMessageSender } from '../ports/ChannelMessageSender';

export const getDiscordDeployUsecase = ({
  sender,
  channelId,
}: {
  sender: ChannelMessageSender;
  channelId: string;
}) => ({
  handleActionComplete: async ({
    workflowName,
    workflowId,
    workflowUrl,
    repository,
    tag,
    conclusion,
  }: {
    workflowName: string;
    workflowId: number;
    workflowUrl: string;
    repository: string;
    tag: string;
    conclusion?: string | null;
  }) => {
    if (!workflowName.toLowerCase().includes('deploy')) return;
    const outcome = conclusion === 'success' ? '✅ 성공' : `❌ ${conclusion ?? '결과 확인 필요'}`;
    await sender.sendMessage({
      channelId,
      text: `**${repository}** 배포 워크플로 ${outcome} · ${tag}\n${workflowUrl} (run ${workflowId})`,
    });
  },
  handleActionStart: async ({
    workflowName,
    workflowId,
    workflowUrl,
    repository,
    tag,
  }: {
    workflowName: string;
    workflowId: number;
    workflowUrl: string;
    repository: string;
    tag: string;
  }) => {
    if (!workflowName.toLowerCase().includes('deploy')) return;
    await sender.sendMessage({
      channelId,
      text: `🚀 **${repository}** 배포 워크플로 시작 · ${tag}\n${workflowUrl} (run ${workflowId})`,
    });
  },
});
