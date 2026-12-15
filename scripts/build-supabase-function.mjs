import { build } from "esbuild";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync } from "node:fs";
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

function assertExpectedSdkImport(label, result) {
  const imports = Object.values(result.metafile.outputs).flatMap((output) => output.imports);
  assert.deepEqual(imports, [{ path: sdkImport, kind: "import-statement", external: true }],
    `${label} must use one direct static Deno npm import and no generated dynamic loader`);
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

assertExpectedSdkImport("ultimate-chess-api", apiBuild);
assertExpectedSdkImport("username-auth", authBuild);

mkdirSync(deployBundleDir, { recursive: true });
copyFileSync(outfile, deployApiBundle);

console.log(`Direct ESM Supabase Edge Function bundles written to ${path.relative(root, outfile)}, ${path.relative(root, authOutfile)}, and deployable ${path.relative(root, deployApiBundle)}; no dynamic loader was generated.`);
