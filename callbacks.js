// Grok Bot registers the Cursor web, desktop and legacy callbacks together.
// Keep native exceptions literal. Never grant an entire URI scheme or host.
const nativeCallbacks = new Set([
  "cursor://anysphere.cursor-mcp/oauth/callback",
  "http://localhost:8787/callback",
  "http://127.0.0.1:8787/callback",
  "http://[::1]:8787/callback",
]);
export function validCallback(uri) {
  if (typeof uri !== "string" || uri.length >= 2048 || /[\s#]/.test(uri))
    return false;
  if (nativeCallbacks.has(uri)) return true;
  try {
    const url = new URL(uri);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}
