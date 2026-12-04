import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

test("lifecycle totals separate reinstallations and incomplete history", () => {
  const lines = [
    "team installed the App (1 repository)",
    "team installed the App (1 repository)",
    "team/shop#1 setup_failed, $0.01, 2 s",
    "team/shop#1 clean, $0.11, 5 s",
    "team/docs#2 findings (1 issue), $0.20, 8 s",
    "team removed the App (0 repositories)",
    "team installed the App (1 repository)",
    "team/shop#3 clean, $0.10, 5 s",
    "other/shop#4 clean, $0.10, 5 s",
  ];
  const input = lines
    .map((line) => "2026-12-04T12:00:00Z arnx: " + line)
    .join("\n");
  const report = execFileSync(
    process.execPath,
    ["scripts/acquisition-report.mjs"],
    { input },
  );
  assert.deepEqual(JSON.parse(report), {
    installation_completed: 2,
    first_pr_review_completed: 2,
    subsequent_pr_review_completed: 1,
    reviews_without_install_history: 1,
  });
});
