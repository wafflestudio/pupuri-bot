import { expect, mock, test } from 'bun:test';
import { formatDiscordWeeklySummary } from '../infrastructures/implementDiscordWeeklyPresenter';
import type { WeeklySummary } from '../ports/WeeklyPresenter';
import { getWeeklyWaffleStudioDashboardUsecase } from './WeeklyWaffleStudioDashboardUsecase';

test('Discord weekly report mentions mapped contributors and keeps unmatched GitHub names', async () => {
  const listLogs = mock(async (_: { from: Date; to: Date; platform: 'slack' | 'discord' }) => ({
    logs: [
      {
        count: 2,
        date: new Date(),
        from: '123',
        href: null,
        platform: 'discord' as const,
        to: '456',
      },
    ],
  }));
  const getAllMembers = mock(async () => {
    throw new Error('WADOT is unavailable');
  });
  const getDiscordIdsByGitHubUsername = mock(
    async () => new Map([['mapped-contributor', '123456789012345678']]),
  );
  const send = mock(async (_: WeeklySummary) => {});
  const usecase = getWeeklyWaffleStudioDashboardUsecase({
    discordMemberRepository: { getDiscordIdsByGitHubUsername },
    githubApiRepository: {
      listOrganizationRepositories: async () => [
        { name: 'pupuri-bot', webUrl: 'https://github.com/wafflestudio/pupuri-bot' },
      ],
      listRepositoryComments: async () => [],
      listRepositoryPullRequests: async () => [
        {
          assignee: null,
          author: { login: 'Mapped-Contributor', type: 'User' },
          mergedAt: new Date(),
        },
        {
          assignee: null,
          author: { login: 'github-contributor', type: 'User' },
          mergedAt: new Date(),
        },
      ],
    },
    memberRepository: { getAllMembers },
    platform: 'discord',
    presenter: { send },
    waffleRepository: { listLogs },
  });
  await usecase.sendWeeklyDashboard('wafflestudio');
  expect(getAllMembers).not.toHaveBeenCalled();
  expect(getDiscordIdsByGitHubUsername).toHaveBeenCalledTimes(1);
  expect(listLogs.mock.calls[0]?.[0]).toMatchObject({ platform: 'discord' });
  const summary = send.mock.calls[0]?.[0];
  expect(summary?.topWaffles).toEqual([
    { gives: 2, member: undefined, takes: 0, userId: '123' },
    { gives: 0, member: undefined, takes: 2, userId: '456' },
  ]);
  if (!summary) throw new Error('Missing weekly summary');
  const message = formatDiscordWeeklySummary(summary);
  expect(message).toContain('<@123456789012345678>');
  expect(message).not.toContain('@Mapped-Contributor');
  expect(message).toContain('@github-contributor');
  expect(message).toContain('<@123> · **2 given, 0 received**');
  expect(message).toContain('<@456> · **0 given, 2 received**');
});

test('excludes assistant-authored PRs and review comments before computing both rankings', async () => {
  const now = new Date();
  const human = { login: 'claude', type: 'User' };
  const humanAssignee = { login: 'human-assignee', type: 'User' };
  const claude = { login: 'claude[bot]', type: 'Bot' };
  const gemini = { login: 'gemini-code-assist[bot]', type: 'Bot' };
  const geminiRobot = { login: 'gemini-cli-robot', type: 'User' };
  const codex = { login: 'chatgpt-codex-connector[bot]', type: 'Bot' };
  const otherBot = { login: 'dependabot[bot]', type: 'Bot' };
  const send = mock(async (_: WeeklySummary) => {});
  const usecase = getWeeklyWaffleStudioDashboardUsecase({
    githubApiRepository: {
      listOrganizationRepositories: async () => [
        { name: 'pupuri-bot', webUrl: 'https://github.com/wafflestudio/pupuri-bot' },
      ],
      listRepositoryComments: async () =>
        [human, claude, gemini, codex, otherBot].map((author) => ({ author, createdAt: now })),
      listRepositoryPullRequests: async () => [
        { assignee: codex, author: human, mergedAt: now },
        ...[claude, gemini, geminiRobot, codex].map((author) => ({
          assignee: humanAssignee,
          author,
          mergedAt: now,
        })),
      ],
    },
    memberRepository: { getAllMembers: async () => ({ members: [] }) },
    platform: 'discord',
    presenter: { send },
    waffleRepository: { listLogs: async () => ({ logs: [] }) },
  });

  await usecase.sendWeeklyDashboard('wafflestudio');

  const summary = send.mock.calls[0]?.[0];
  expect(summary?.topUsers).toMatchObject([
    { commentCount: 1, githubUsername: 'claude', pullRequestCount: 1 },
    { commentCount: 1, githubUsername: 'dependabot[bot]', pullRequestCount: 0 },
  ]);
  expect(summary?.topRepositories).toMatchObject([
    { commentCount: 2, name: 'pupuri-bot', pullRequestCount: 1 },
  ]);
});
