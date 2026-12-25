import type { ProjectStatus } from "@prisma/client";

export type ProjectDeletionTarget = {
  status: ProjectStatus;
  _count: { applications: number; scouts: number; conversations: number };
};

export const PROJECT_DELETION_RELATION_COUNTS = {
  applications: true,
  scouts: true,
  conversations: true,
} as const;

export const DELETABLE_PROJECT_STATUSES: ProjectStatus[] = ["DRAFT", "CLOSED"];

export const PROJECT_DELETION_ERROR_MESSAGES = {
  not_deletable_status: "公開中の案件は削除できません。募集を終了してから削除してください。",
  has_relations: "応募・スカウト・メッセージがある案件は削除できません。",
  changed: "案件の状態が変わったため削除できませんでした。",
} as const;

export type ProjectDeletionError = keyof typeof PROJECT_DELETION_ERROR_MESSAGES;

// 削除できるのは下書きと募集終了の案件。公開中の案件はエンジニアが見ているので消さない。
// 応募・スカウト・メッセージがある案件を消すと応募が一緒に消え、スカウトとメッセージからは案件の紐づけが外れてしまうので、
// それらがある間は削除させない。
export function getProjectDeletionBlocker(project: ProjectDeletionTarget): ProjectDeletionError | null {
  if (!DELETABLE_PROJECT_STATUSES.includes(project.status)) return "not_deletable_status";
  const { applications, scouts, conversations } = project._count;
  if (applications > 0 || scouts > 0 || conversations > 0) return "has_relations";
  return null;
}

export function parseProjectDeletionError(value: unknown): ProjectDeletionError | null {
  return typeof value === "string" && Object.hasOwn(PROJECT_DELETION_ERROR_MESSAGES, value)
    ? (value as ProjectDeletionError)
    : null;
}
