"use client";

import { deleteProjectDraft } from "@/lib/actions/projects";
import { buttonClasses } from "@/components/ui/button";

export function DeleteProjectDraftButton({ projectId, title }: { projectId: string; title: string }) {
  return (
    <form
      action={deleteProjectDraft}
      onSubmit={(event) => {
        if (!window.confirm(`下書き「${title}」を削除します。削除すると元に戻せません。よろしいですか？`)) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="projectId" value={projectId} />
      <button type="submit" className={buttonClasses("danger", "sm")}>
        削除
      </button>
    </form>
  );
}
