// Railway mounts an initially root-owned volume. Drop privileges before opening HTTP.
import { chownSync } from "node:fs";
if (process.getuid() === 0) {
  chownSync("/data", 1000, 1000);
  process.setgroups([]);
  process.setgid(1000);
  process.setuid(1000);
}
await import("./server.js");
