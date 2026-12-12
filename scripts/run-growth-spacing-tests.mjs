import { spawnSync } from "node:child_process";
import { rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const workspace = dirname(dirname(fileURLToPath(import.meta.url)));
const output = join(workspace, ".growth-spacing-test");
const require = createRequire(import.meta.url);
try {
  let status = spawnSync(process.execPath, [require.resolve("typescript/bin/tsc"),
    "--rootDir", "src/lib", "--outDir", output, "--module", "commonjs", "--moduleResolution", "node",
    "--target", "ES2020", "--esModuleInterop", "--skipLibCheck", "--strict",
    "src/lib/canvas/growth-spacing.test.ts"], { cwd: workspace, stdio: "inherit" }).status ?? 1;
  if (!status) status = spawnSync(process.execPath,
    ["--test", join(output, "canvas", "growth-spacing.test.js")], { cwd: workspace, stdio: "inherit" }).status ?? 1;
  process.exitCode = status;
} finally {
  await rm(output, { recursive: true, force: true });
}
