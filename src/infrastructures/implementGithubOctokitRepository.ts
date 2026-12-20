import { retry } from '@octokit/plugin-retry';
import { throttling } from '@octokit/plugin-throttling';
import { Octokit } from '@octokit/rest';
import type { getWeeklyWaffleStudioDashboardUsecase } from '../usecases/WeeklyWaffleStudioDashboardUsecase';

const GithubRestClient = Octokit.plugin(retry, throttling);

export const implementGithubOctokitRepository = ({
  githubAuthToken,
}: {
  githubAuthToken: string;
}): Parameters<typeof getWeeklyWaffleStudioDashboardUsecase>[0]['githubApiRepository'] => {
  const octokit = new GithubRestClient({
    auth: githubAuthToken,
    throttle: {
      onRateLimit: (_retryAfter, options) => options.request.retryCount === 0,
      onSecondaryRateLimit: (_retryAfter, options) => options.request.retryCount === 0,
    },
  });

  return {
    listOrganizationRepositories: ({ organization, options }) =>
      octokit.rest.repos
        .listForOrg({
          org: organization,
          per_page: options?.perPage,
          sort: options?.sort,
        })
        .then((res) => res.data.map((d) => ({ name: d.name, webUrl: d.html_url }))),

    listRepositoryComments: ({ organization, repository, options }) =>
      octokit.rest.pulls
        .listReviewCommentsForRepo({
          direction: options?.direction,
          owner: organization,
          per_page: options?.perPage,
          repo: repository,
          sort: options?.sort,
        })
        .then((res) =>
          res.data.map((d) => ({
            author: d.user,
            createdAt: new Date(d.created_at),
          })),
        ),

    listRepositoryPullRequests: ({ organization, repository, options }) =>
      octokit.rest.pulls
        .list({
          direction: options?.direction,
          owner: organization,
          per_page: options?.perPage,
          repo: repository,
          sort: options?.sort,
          state: options?.state,
        })
        .then((res) =>
          res.data.map((d) => ({
            assignee: d.assignee,
            author: d.user,
            mergedAt: d.merged_at !== null ? new Date(d.merged_at) : null,
          })),
        ),
  };
};
