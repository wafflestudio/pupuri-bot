import type { Member } from '../entities/Member';
import { getScore } from '../entities/Score';
import type { Log } from '../entities/Waffle';
import type { WeeklyPresenter } from '../ports/WeeklyPresenter';

export const getWeeklyWaffleStudioDashboardUsecase = ({
  githubApiRepository,
  memberRepository,
  waffleRepository,
  presenter,
  platform = 'slack',
}: {
  memberRepository: { getAllMembers: () => Promise<{ members: Member[] }> };
  githubApiRepository: {
    listOrganizationRepositories: (args: {
      organization: string;
      options?: { perPage?: number; sort?: 'pushed' };
    }) => Promise<{ name: string; webUrl: string }[]>;
    listRepositoryPullRequests: (args: {
      organization: string;
      repository: string;
      options?: {
        perPage?: number;
        sort?: 'created' | 'updated' | 'popularity' | 'long-running';
        state?: 'closed';
        direction?: 'desc';
      };
    }) => Promise<{ assigneeGithubUsername: string | null; mergedAt: Date | null }[]>;
    listRepositoryComments: (args: {
      organization: string;
      repository: string;
      options?: { perPage?: number; sort?: 'created_at'; direction?: 'desc' };
    }) => Promise<{ userGithubUsername: string; createdAt: Date }[]>;
  };
  waffleRepository: {
    listLogs: (_: {
      from: Date;
      to: Date;
      platform: 'slack' | 'discord';
    }) => Promise<{ logs: Log[] }>;
  };
  presenter: WeeklyPresenter;
  platform?: 'slack' | 'discord';
}) => ({
  sendWeeklyDashboard: async (organization: string): Promise<void> => {
    const now = new Date();
    const aWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const [{ members }, repos, { logs }] = await Promise.all([
      platform === 'slack' ? memberRepository.getAllMembers() : { members: [] },
      githubApiRepository.listOrganizationRepositories({
        options: { perPage: 30, sort: 'pushed' },
        organization,
      }),
      waffleRepository.listLogs({ from: aWeekAgo, platform, to: now }),
    ]);

    const details = await Promise.all(
      repos.map(async (repo) => {
        const [pullRequests, comments] = await Promise.all([
          githubApiRepository.listRepositoryPullRequests({
            options: { direction: 'desc', perPage: 100, sort: 'updated', state: 'closed' },
            organization,
            repository: repo.name,
          }),
          githubApiRepository.listRepositoryComments({
            options: { direction: 'desc', perPage: 100, sort: 'created_at' },
            organization,
            repository: repo.name,
          }),
        ]);
        return {
          comments: comments.filter((comment) => comment.createdAt > aWeekAgo),
          pullRequests: pullRequests.filter((pr) => pr.mergedAt !== null && pr.mergedAt > aWeekAgo),
          repo,
        };
      }),
    );

    const byUser = new Map<string, { pullRequestCount: number; commentCount: number }>();
    for (const detail of details) {
      for (const pr of detail.pullRequests) {
        if (!pr.assigneeGithubUsername) continue;
        const current = byUser.get(pr.assigneeGithubUsername) ?? {
          commentCount: 0,
          pullRequestCount: 0,
        };
        current.pullRequestCount++;
        byUser.set(pr.assigneeGithubUsername, current);
      }
      for (const comment of detail.comments) {
        const current = byUser.get(comment.userGithubUsername) ?? {
          commentCount: 0,
          pullRequestCount: 0,
        };
        current.commentCount++;
        byUser.set(comment.userGithubUsername, current);
      }
    }
    const topUsers = [...byUser.entries()]
      .map(([githubUsername, counts]) => ({
        githubUsername,
        member: members.find((member) => member.githubUsername === githubUsername),
        ...counts,
        score: getScore(counts),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    const topRepositories = details
      .map(({ repo, pullRequests, comments }) => ({
        commentCount: comments.length,
        name: repo.name,
        pullRequestCount: pullRequests.length,
        score: getScore({ commentCount: comments.length, pullRequestCount: pullRequests.length }),
        webUrl: repo.webUrl,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    const byWaffleUser = new Map<string, { gives: number; takes: number }>();
    for (const log of logs) {
      const giver = byWaffleUser.get(log.from) ?? { gives: 0, takes: 0 };
      giver.gives += log.count;
      byWaffleUser.set(log.from, giver);
      const receiver = byWaffleUser.get(log.to) ?? { gives: 0, takes: 0 };
      receiver.takes += log.count;
      byWaffleUser.set(log.to, receiver);
    }
    const topWaffles = [...byWaffleUser.entries()]
      .map(([userId, counts]) => ({
        member:
          platform === 'slack'
            ? members.find((member) => member.slackUserId === userId)
            : undefined,
        userId,
        ...counts,
      }))
      .sort((a, b) => b.gives + b.takes - (a.gives + a.takes))
      .slice(0, 3);

    await presenter.send({ topRepositories, topUsers, topWaffles });
  },
});
