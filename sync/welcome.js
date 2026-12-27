import { html, secret } from "./auth.js";
export function home(path) {
  const root = path === "/";
  const heading = root
    ? "Bring your log to your AI coach."
    : path === "/setup"
      ? "Connect Apple Health."
      : path === "/import-health"
        ? "Review a Health export."
        : path === "/check-in"
          ? "Quick check-in."
          : "Review your check-in.";
  const nonce = secret();
  const page = html(`<style>
*{box-sizing:border-box}body{background:linear-gradient(158deg,#e0f0e7 0%,#fafbf8 43%) fixed;min-height:100vh}main{max-width:504px;margin:0 auto;padding:clamp(32px,9vh,100px) 22px}h1{font-size:clamp(37px,9vw,52px);line-height:1.04;letter-spacing:-.055em;margin:36px 0 16px}section{background:#fff;border:1px solid #dfe7df;border-radius:22px;padding:20px;box-shadow:0 8px 24px #26372a07;margin:24px 0 14px}label{font-size:13px;font-weight:650;color:#37614c}input{display:block;border:0;background:#f3f6f3;color:#313d35;border-radius:10px;padding:12px;width:100%;font:16px system-ui;margin:10px 0}button,.cta{width:100%;text-align:center;margin:0}details{font-size:14px;margin-top:16px}summary{cursor:pointer;font-weight:600}section p{margin-bottom:0}footer{text-align:center;font-size:14px;padding-top:10px}small{line-height:1.5}
</style><h1>${heading}</h1>
${
  root
    ? `<p>Connect ChatGPT, Claude, Grok Bot or another assistant that supports remote MCP.</p>
<section><label for="endpoint">MCP server URL</label><input id="endpoint" readonly><button id="copy" aria-live="polite">Copy MCP link</button>
<details><summary>Where do I paste this?</summary><p>In your assistant’s connector settings, add a remote MCP server. Paste the link, choose OAuth and approve Forma. Then ask “What’s in my log today?”</p><p>Already connected? Open your log to manage access or add Apple Health.</p></details></section>
<footer><a href="/signin-with-chatgpt" target="_top">Sign in to your log →</a></footer>
<script nonce="${nonce}">const link=document.querySelector('#endpoint'),copy=document.querySelector('#copy');link.value=location.origin+'/api/mcp';copy.onclick=async()=>{try{await navigator.clipboard.writeText(link.value);copy.textContent="Copied · paste in your assistant"}catch{link.focus();link.select();copy.textContent="Select and copy the link above"}}</script>`
    : `<p>Use the same account you connected to your assistant.</p><a class="cta" href="/signin-with-chatgpt?return_to=${encodeURIComponent(path)}" target="_top">Sign in with ChatGPT</a>`
}
<small>Forma uses ChatGPT for sign-in. Apple Health is optional and requires separate setup. The service operator can access hosted records. <a href="/privacy">Privacy</a> · <a href="https://niharnm.github.io/forma-health-mcp/">Offline app</a></small>`);
  if (root)
    page.headers.set(
      "Content-Security-Policy",
      page.headers.get("Content-Security-Policy") +
        "; base-uri 'none'; script-src 'nonce-" +
        nonce +
        "'",
    );
  return page;
}
