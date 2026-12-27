// Guard against common accidental disclosures. Print paths only, never matches.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const built = readdirSync("dist-sync/client", { recursive: true })
  .map((p) => "dist-sync/client/" + p)
  .filter((p) => statSync(p).isFile());
const patterns = [
  /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/,
  /\b(?:gh[pousr]_[a-zA-Z0-9]{36}|github_pat_[\w]{80,}|sk-(?:proj-)?[\w-]{36,}|AKIA[A-Z0-9]{16}|xox[baprs]-[\w-]{18,})\b/,
  /\bBearer\s+[A-Fa-f0-9]{64}\b/i,
  /https?:\/\/[^\s/@:]+:[^\s/@]+@(?:github\.com|git\.chatgpt-team\.site)/,
];
for (const path of [...tracked, ...built]) {
  const data = read(path);
  if (
    /(?:^|\/)\.env(?:$|\.(?!example$|sample$))|\.(?:p8|p12|mobileprovision|key|db|sqlite)$/i.test(
      path,
    ) ||
    patterns.some((r) => r.test(data))
  ) {
    console.error("Check possible credential in", path);
    process.exitCode = 1;
  }
}
function read(path) {
  return readFileSync(path, "latin1");
}
if (!process.exitCode)
  console.log(
    "Checked tracked files and hosted client for common credential formats.",
  );
