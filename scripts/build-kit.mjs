// Builds the step 1 test kit into test-kit/dist: one page and one script, ready for any https host.
import { build } from "esbuild";
import fs from "node:fs";

const dist = new URL("../test-kit/dist/", import.meta.url);
fs.mkdirSync(dist, { recursive: true });
await build({
  entryPoints: [new URL("../test-kit/kit.ts", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")],
  bundle: true,
  format: "esm",
  target: ["es2020", "safari14"],
  minify: true,
  outfile: new URL("kit.js", dist).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
});
fs.copyFileSync(new URL("../test-kit/index.html", import.meta.url), new URL("index.html", dist));
console.log("test-kit/dist ready");
