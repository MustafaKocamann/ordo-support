// npm test: every test, and a failure in any of them fails the run.
import { installIfMissing, run } from "./run.mjs";

installIfMissing();

const steps = [
  ["Type checks", "npm", ["run", "typecheck"]],
  ["Frontend unit tests", "npm", ["run", "test:frontend"]],
  ["Backend unit tests", "npm", ["run", "test:backend"]],
  ["End-to-end tests", "npx", ["playwright", "test", "--trace", "off"]],
];

const failed = [];
for (const [name, cmd, args] of steps) {
  console.log(`\n=== ${name} ===`);
  if (run(cmd, args).status !== 0) failed.push(name);
}
if (failed.length) {
  console.error(`\nFailed: ${failed.join(", ")}`);
  process.exit(1);
}
console.log("\nAll tests passed.");
