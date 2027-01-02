import assert from "node:assert/strict";
import test from "node:test";
import { additionalIssue, extraIssues, saveIssues, communicationWarning, disciplineRoster } from "../src/lib/discipline-attendance";

test("missing communication includes present and absent members", () => {
  const roster = disciplineRoster([
    { userId: 1, status: "present", communicated: false },
    { userId: 2, status: "absent", communicated: false },
    { userId: 3, status: "absent", communicated: true },
    { userId: 4, status: "late", communicated: true },
  ]);
  assert.deepEqual([...roster], [[1, false], [2, false], [4, true]]);
});

test("communication warning replaces Good and preserves notes across saves", () => {
  assert.deepEqual(communicationWarning("Good"), { behaviour: "bad", description: "Did not communicate", points: 0 });
  const warning = communicationWarning("Other issue");
  assert.match(warning.description, /Other issue/);
  assert.deepEqual(communicationWarning(warning.description), warning);
});

test("additional issue can be edited or cleared without removing the warning", () => {
  const saved = communicationWarning("Disruptive behaviour");
  assert.equal(saved.description, "Did not communicate \u2014 Disruptive behaviour");
  assert.equal(additionalIssue(saved.description), "Disruptive behaviour");
  assert.equal(additionalIssue(communicationWarning("").description), "");
  assert.equal(communicationWarning("").description, "Did not communicate");
});

test("added issues reopen separately without duplicating the automatic comment", () => {
  const saved = communicationWarning(saveIssues(["First", " ", "Second"])).description;
  assert.deepEqual(extraIssues(saved), ["First", "Second"]);
  assert.equal(saveIssues(extraIssues(saved)), saved);
  assert.equal(saveIssues([]), "Did not communicate");
});
