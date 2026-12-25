"use client";

import { deleteProject } from "@/lib/actions/projects";
import { buttonClasses } from "@/components/ui/button";
import { buildProjectDeletionConfirmMessage } from "@/lib/project-deletion";

export function DeleteProjectButton({
  projectId,
  title,
  applicationCount,
}: {
  projectId: string;
  title: string;
  applicationCount: number;
}) {
  return (
    <form
      action={deleteProject}
      onSubmit={(event) => {
        if (!window.confirm(buildProjectDeletionConfirmMessage(title, applicationCount))) {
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
