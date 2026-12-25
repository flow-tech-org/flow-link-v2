"use client";

import { deleteProject } from "@/lib/actions/projects";
import { buttonClasses } from "@/components/ui/button";

export function DeleteProjectButton({ projectId, title }: { projectId: string; title: string }) {
  return (
    <form
      action={deleteProject}
      onSubmit={(event) => {
        if (!window.confirm(`案件「${title}」を削除します。削除すると元に戻せません。よろしいですか？`)) {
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
