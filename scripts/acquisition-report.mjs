// Pipe the complete chronological control journal through this script.
// Keep account names in memory only. Output contains aggregate counts.
import { createInterface } from "node:readline";

const installed = new Map();
const totals = {
  installation_completed: 0,
  first_pr_review_completed: 0,
  subsequent_pr_review_completed: 0,
  reviews_without_install_history: 0,
};

for await (const line of createInterface({ input: process.stdin })) {
  const notice = line.match(/^\S+ arnx: (.*)$/)?.[1];
  if (!notice) continue;
  const installation = notice.match(/^([\w-]+) (installed|removed) the App \(/);
  if (installation) {
    const owner = installation[1].toLowerCase();
    if (installation[2] === "removed") installed.delete(owner);
    else if (!installed.has(owner)) {
      installed.set(owner, false);
      totals.installation_completed++;
    }
    continue;
  }
  const review = notice.match(
    /^([\w-]+)\/[\w.-]+#\d+ (?:clean|findings \(\d+ issues?\)), \$[\d.]+, \d+ s$/,
  );
  if (!review) continue;
  const owner = review[1].toLowerCase();
  if (!installed.has(owner)) totals.reviews_without_install_history++;
  else if (installed.get(owner)) totals.subsequent_pr_review_completed++;
  else {
    installed.set(owner, true);
    totals.first_pr_review_completed++;
  }
}
console.log(JSON.stringify(totals, null, 2));
