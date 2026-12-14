import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.join(root, "supabase/functions/ultimate-chess-api/index.ts");
const outfile = path.join(root, "supabase/functions/ultimate-chess-api/.generated.js");
const authEntry = path.join(root, "supabase/functions/username-auth/index.ts");
const authOutfile = path.join(root, "supabase/functions/username-auth/.generated.js");

await Promise.all([
  build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: "browser",
    format: "esm",
    target: "es2022",
    external: ["npm:@supabase/supabase-js@2"],
    plugins: [{
      name: "deno-npm-imports",
      setup(buildContext) {
        buildContext.onResolve({ filter: /^chess\.js$/ }, () => ({ path: "npm:chess.js@1.4.0", external: true }));
      },
    }],
    minify: true,
    legalComments: "none",
  }),
  build({
    entryPoints: [authEntry],
    outfile: authOutfile,
    bundle: true,
    platform: "browser",
    format: "esm",
    target: "es2022",
    external: ["npm:@supabase/supabase-js@2"],
    minify: true,
    legalComments: "none",
  }),
]);

console.log(`Supabase Edge Function bundles written to ${path.relative(root, outfile)} and ${path.relative(root, authOutfile)}`);
