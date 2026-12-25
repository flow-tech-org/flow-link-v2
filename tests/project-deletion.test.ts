import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildProjectDeletionConfirmMessage,
  canDeleteProject,
  parseProjectDeletionError,
} from "../src/lib/project-deletion";

describe("project deletion", () => {
  it("allows deleting drafts and closed projects but not published ones", () => {
    assert.equal(canDeleteProject("DRAFT"), true);
    assert.equal(canDeleteProject("CLOSED"), true);
    assert.equal(canDeleteProject("OPEN"), false);
  });

  it("warns how many applications will be deleted", () => {
    assert.match(buildProjectDeletionConfirmMessage("案件A", 3), /応募 3 件も一緒に削除/);
    assert.doesNotMatch(buildProjectDeletionConfirmMessage("案件A", 0), /応募 0 件/);
  });

  it("accepts only known error codes from the URL", () => {
    assert.equal(parseProjectDeletionError("changed"), "changed");
    assert.equal(parseProjectDeletionError("<script>"), null);
    assert.equal(parseProjectDeletionError("toString"), null);
    assert.equal(parseProjectDeletionError(undefined), null);
  });
});
