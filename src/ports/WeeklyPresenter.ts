import type { Member } from '../entities/Member';

export type WeeklySummary = {
  topUsers: {
    discordUserId?: string;
    githubUsername: string;
    member?: Member;
    score: number;
    pullRequestCount: number;
    commentCount: number;
  }[];
  topRepositories: {
    name: string;
    webUrl: string;
    score: number;
    pullRequestCount: number;
    commentCount: number;
  }[];
  topWaffles: { userId: string; member?: Member; gives: number; takes: number }[];
};

export type WeeklyPresenter = { send: (summary: WeeklySummary) => Promise<void> };
