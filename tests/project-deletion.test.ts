import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getProjectDeletionBlocker, parseProjectDeletionError } from "../src/lib/project-deletion";

const noRelations = { applications: 0, scouts: 0, conversations: 0 };

describe("project deletion", () => {
  it("allows deleting a draft or closed project with no applications, scouts, or messages", () => {
    assert.equal(getProjectDeletionBlocker({ status: "DRAFT", _count: noRelations }), null);
    assert.equal(getProjectDeletionBlocker({ status: "CLOSED", _count: noRelations }), null);
  });

  it("refuses a published project", () => {
    assert.equal(getProjectDeletionBlocker({ status: "OPEN", _count: noRelations }), "not_deletable_status");
  });

  it("refuses a project that still has applications, scouts, or messages", () => {
    for (const status of ["DRAFT", "CLOSED"] as const) {
      for (const key of ["applications", "scouts", "conversations"] as const) {
        assert.equal(
          getProjectDeletionBlocker({ status, _count: { ...noRelations, [key]: 1 } }),
          "has_relations",
        );
      }
    }
  });

  it("accepts only known error codes from the URL", () => {
    assert.equal(parseProjectDeletionError("changed"), "changed");
    assert.equal(parseProjectDeletionError("<script>"), null);
    assert.equal(parseProjectDeletionError("toString"), null);
    assert.equal(parseProjectDeletionError(undefined), null);
  });
});
