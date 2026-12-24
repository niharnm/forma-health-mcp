// Generate a content-versioned allowlist from the static device build alone.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const dir = "dist-device/";
const files = readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== "sw.js")
  .map((f) => (f.parentPath + "/" + f.name).replace(/^dist-device\/+/, ""))
  .sort();
const hash = createHash("sha256");
for (const file of files) hash.update(file).update(readFileSync(dir + file));
const version = hash.digest("hex").slice(0, 20);
writeFileSync(
  dir + "sw.js",
  `
const cacheName = "forma-health-mcp-${version}";
const urls = ${JSON.stringify(files)}.map(file=>new URL(file,self.registration.scope).href);
const index = new URL('index.html',self.registration.scope).href;
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(urls.map(url=>new Request(url,{cache:'reload'})))));
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
 for(const name of await caches.keys()){
 if(name.startsWith("forma-health-mcp-")&&name!==cacheName)await caches.delete(name);
 }
 await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url);
 url.search='';
 const key=url.href===self.registration.scope?index:url.href;
 if(!urls.includes(key))return;
 event.respondWith(caches.open(cacheName).then(cache=>cache.match(key)).then(hit=>hit||fetch(event.request)));
});
`,
);
