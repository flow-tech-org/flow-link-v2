import type { ProjectStatus } from "@prisma/client";

// 削除できるのは下書きと募集終了の案件。公開中の案件はエンジニアが見ているので消さない。
// 削除すると応募も一緒に消え、スカウトとメッセージは残るが案件との紐づけが外れる。
export const DELETABLE_PROJECT_STATUSES: ProjectStatus[] = ["DRAFT", "CLOSED"];

export const PROJECT_DELETION_ERROR_MESSAGES = {
  not_deletable_status: "公開中の案件は削除できません。募集を終了してから削除してください。",
  changed: "案件の状態が変わったため削除できませんでした。",
} as const;

export type ProjectDeletionError = keyof typeof PROJECT_DELETION_ERROR_MESSAGES;

export function canDeleteProject(status: ProjectStatus) {
  return DELETABLE_PROJECT_STATUSES.includes(status);
}

export function buildProjectDeletionConfirmMessage(title: string, applicationCount: number) {
  const consequence =
    applicationCount > 0
      ? `この案件への応募 ${applicationCount} 件も一緒に削除され、スカウトとメッセージからは案件の紐づけが外れます。`
      : "スカウトやメッセージがある場合、案件の紐づけが外れます。";
  return `案件「${title}」を削除します。${consequence}削除すると元に戻せません。よろしいですか？`;
}

export function parseProjectDeletionError(value: unknown): ProjectDeletionError | null {
  return typeof value === "string" && Object.hasOwn(PROJECT_DELETION_ERROR_MESSAGES, value)
    ? (value as ProjectDeletionError)
    : null;
}
