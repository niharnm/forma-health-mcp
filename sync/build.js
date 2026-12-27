import { build } from "vite";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const dir = "dist-sync/";
await build({
  mode: "sync",
  build: { outDir: dir + "client", emptyOutDir: true },
  logLevel: "error",
});
const mime = {
  shortcut: "application/octet-stream",
  js: "text/javascript",
  css: "text/css",
  html: "text/html;charset=utf-8",
  png: "image/png",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  webp: "image/webp",
  webmanifest: "application/manifest+json",
};
const assets = {};
for (const path of readdirSync(dir + "client", { recursive: true })) {
  const type = mime[path.split(".").at(-1)];
  if (type)
    assets["/" + path] = [
      type,
      readFileSync(dir + "client/" + path).toString("base64"),
    ];
}
writeFileSync(
  dir + "entry.js",
  `import {handle} from "../sync/worker.js";
const files=${JSON.stringify(assets)}
function serve(path){
 const entry=files[path]
 if(!entry)return new Response("Missing",{status:404})
 const [type,data]=entry
 return new Response(Uint8Array.from(atob(data),c=>c.charCodeAt(0)),{headers:{"Content-Type":type}})
}
export default {fetch(req,env){return handle(req,env.DB,serve)}};`,
);
await build({
  build: {
    outDir: dir + "server",
    emptyOutDir: true,
    minify: true,
    lib: {
      entry: dir + "entry.js",
      formats: ["es"],
      fileName: () => "index.js",
    },
  },
  logLevel: "error",
});
