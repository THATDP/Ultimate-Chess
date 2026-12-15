import { build } from "esbuild";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.join(root, "supabase/functions/ultimate-chess-api/index.ts");
const outfile = path.join(root, "supabase/functions/ultimate-chess-api/.generated.js");
const authEntry = path.join(root, "supabase/functions/username-auth/index.ts");
const authOutfile = path.join(root, "supabase/functions/username-auth/.generated.js");
const deployBundleDir = path.join(root, "supabase/deploy");
const deployApiBundle = path.join(deployBundleDir, "ultimate-chess-api.bundle.js");
const sdkImport = "npm:@supabase/supabase-js@2";
const chessPackage = JSON.parse(readFileSync(path.join(root, "node_modules/chess.js/package.json"), "utf8"));
const chessImport = `npm:chess.js@${chessPackage.version}`;
const denoNpmImports = {
  name: "deno-npm-imports",
  setup(buildContext) {
    buildContext.onResolve({ filter: /^chess\.js$/ }, () => ({ path: chessImport, external: true }));
  },
};

function assertExpectedImports(label, result, expected) {
  const imports = Object.values(result.metafile.outputs).flatMap((output) => output.imports);
  assert.deepEqual(imports, expected.map((modulePath) => ({ path: modulePath, kind: "import-statement", external: true })),
    `${label} must use only direct static Deno npm imports and no generated dynamic loader`);
}

const [apiBuild, authBuild] = await Promise.all([
  build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: "browser",
    format: "esm",
    target: "es2022",
    external: [sdkImport],
    plugins: [denoNpmImports],
    minify: true,
    legalComments: "none",
    metafile: true,
  }),
  build({
    entryPoints: [authEntry],
    outfile: authOutfile,
    bundle: true,
    platform: "browser",
    format: "esm",
    target: "es2022",
    external: [sdkImport],
    minify: true,
    legalComments: "none",
    metafile: true,
  }),
]);

assertExpectedImports("ultimate-chess-api", apiBuild, [sdkImport, chessImport]);
assertExpectedImports("username-auth", authBuild, [sdkImport]);

mkdirSync(deployBundleDir, { recursive: true });
copyFileSync(outfile, deployApiBundle);

console.log(`Direct ESM Supabase Edge Function bundles written to ${path.relative(root, outfile)}, ${path.relative(root, authOutfile)}, and deployable ${path.relative(root, deployApiBundle)}; no dynamic loader was generated.`);
