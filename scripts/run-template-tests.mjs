import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const workspace = dirname(dirname(fileURLToPath(import.meta.url)));
const outputDirectory = join(workspace, ".template-test");
const typeScriptCli = join(workspace, "node_modules", "typescript", "bin", "tsc");

rmSync(outputDirectory, { recursive: true, force: true });

try {
  const compile = spawnSync(
    process.execPath,
    [
      typeScriptCli,
      "--outDir",
      outputDirectory,
      "--module",
      "commonjs",
      "--moduleResolution",
      "node",
      "--target",
      "ES2022",
      "--esModuleInterop",
      "--skipLibCheck",
      "src/lib/config.ts",
      "src/lib/types.ts",
      "src/lib/app-settings.test.ts",
      "src/lib/utils.ts",
      "src/lib/text-tools.ts",
      "src/lib/sanskrit/transliterate.ts",
      "src/lib/sanskrit/transliterate.test.ts",
      "src/lib/sanskrit/sutra-search.test.ts",
      "src/lib/canvas/shloka-card-editor.ts",
      "src/lib/canvas/shloka-card-editor.test.ts",
      "src/lib/canvas/shloka-study-migration.ts",
      "src/lib/canvas/shloka-study-migration.test.ts",
      "src/lib/canvas/shloka-study-palette.ts",
      "src/lib/canvas/shloka-study-palette.test.ts",
      "src/lib/templates/index.ts",
      "src/lib/templates/persistence.ts",
      "src/lib/templates/index.test.ts",
      "src/lib/templates/board-library.test.ts",
      "src/lib/canvas/board-style-templates.test.ts",
      "src/lib/canvas/card-templates.test.ts",
      "src/lib/canvas/inline-template.test.ts",
      "src/lib/canvas/field-occurrences.test.ts",
      "src/lib/canvas/template-field-search.test.ts",
      "src/lib/canvas/template-render-cache.test.ts",
      "src/lib/canvas/template-clipboard.test.ts",
      "src/lib/canvas/template-row-clipboard.test.ts",
      "src/lib/canvas/table.test.ts",
      "src/lib/canvas/table-template-rows.test.ts",
      "src/lib/canvas/apply-content-template.test.ts",
      "src/lib/canvas/sample-templates.test.ts",
      "src/lib/canvas/flexible-card.test.ts",
    ],
    { cwd: workspace, stdio: "inherit" }
  );
  if (compile.status !== 0) process.exit(compile.status ?? 1);

  const tests = spawnSync(
    process.execPath,
    [
      "--test",
      join(outputDirectory, "app-settings.test.js"),
      join(outputDirectory, "sanskrit", "transliterate.test.js"),
      join(outputDirectory, "sanskrit", "sutra-search.test.js"),
      join(outputDirectory, "canvas", "shloka-card-editor.test.js"),
      join(outputDirectory, "canvas", "shloka-study-migration.test.js"),
      join(outputDirectory, "canvas", "shloka-study-palette.test.js"),
      join(outputDirectory, "templates", "index.test.js"),
      join(outputDirectory, "templates", "board-library.test.js"),
      join(outputDirectory, "canvas", "board-style-templates.test.js"),
      join(outputDirectory, "canvas", "card-templates.test.js"),
      join(outputDirectory, "canvas", "inline-template.test.js"),
      join(outputDirectory, "canvas", "field-occurrences.test.js"),
      join(outputDirectory, "canvas", "template-field-search.test.js"),
      join(outputDirectory, "canvas", "template-render-cache.test.js"),
      join(outputDirectory, "canvas", "template-clipboard.test.js"),
      join(outputDirectory, "canvas", "template-row-clipboard.test.js"),
      join(outputDirectory, "canvas", "table.test.js"),
      join(outputDirectory, "canvas", "table-template-rows.test.js"),
      join(outputDirectory, "canvas", "apply-content-template.test.js"),
      join(outputDirectory, "canvas", "sample-templates.test.js"),
      join(outputDirectory, "canvas", "flexible-card.test.js"),
    ],
    { cwd: workspace, stdio: "inherit" }
  );
  if (tests.status !== 0) process.exit(tests.status ?? 1);
} finally {
  rmSync(outputDirectory, { recursive: true, force: true });
}
