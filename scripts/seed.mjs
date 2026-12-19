// npm run seed: reset the database to the sample data, after asking.
import { createInterface } from "node:readline/promises";
import { installIfMissing, run } from "./run.mjs";

installIfMissing();

if (!process.argv.includes("--yes")) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question("This replaces every ticket and article with the sample data. Continue? (y/N) ");
  rl.close();
  if (!/^y(es)?$/i.test(answer.trim())) {
    console.log("Nothing changed.");
    process.exit(0);
  }
}
process.exit(run("uv", ["run", "python", "-m", "support.seed"], {
  env: { ...process.env, PYTHONPATH: "backend" },
}).status ?? 1);
