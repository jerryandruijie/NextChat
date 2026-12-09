import type { Config, Context } from "@netlify/edge-functions";

const COOKIE_NAME = "__site_gate";

async function sha256(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const NOT_FOUND_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>404 Not Found</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; display: grid; place-items: center; min-height: 100vh; color: #333; background: #fff; }
    .box { text-align: center; }
    h1 { font-size: 64px; margin: 0; font-weight: 700; user-select: none; cursor: default; }
    p { color: #777; margin-top: 8px; }
    #k { margin-top: 20px; border: none; border-bottom: 1px solid transparent; outline: none; text-align: center; background: transparent; color: #333; font-size: 14px; width: 160px; opacity: 0; pointer-events: none; transition: opacity .2s; }
    #k.show { opacity: 1; pointer-events: auto; border-bottom-color: #ddd; }
  </style>
</head>
<body>
  <div class="box">
    <h1 id="t">404</h1>
    <p>The page you requested could not be found.</p>
    <input id="k" type="password" autocomplete="off" />
  </div>
  <script>
    let clicks = 0;
    const t = document.getElementById("t");
    const k = document.getElementById("k");
    t.addEventListener("click", () => {
      if (++clicks >= 3) { k.classList.add("show"); k.focus(); }
    });
    k.addEventListener("keydown", async (e) => {
      if (e.key !== "Enter") return;
      const res = await fetch("/__gate", { method: "POST", body: k.value });
      if (res.ok) location.reload();
      else { k.value = ""; }
    });
  </script>
</body>
</html>`;

export default async (request: Request, context: Context) => {
  const rawSecret = Netlify.env.get("GATE_SECRET");
  if (!rawSecret) return;

  const secrets = rawSecret
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (secrets.length === 0) return;

  const expectedToken = await sha256(`gate:${rawSecret}`);
  const url = new URL(request.url);

  if (url.pathname === "/__gate" && request.method === "POST") {
    const input = (await request.text()).trim();
    if (secrets.includes(input)) {
      return new Response("ok", {
        status: 200,
        headers: {
          "set-cookie": `${COOKIE_NAME}=${expectedToken}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`,
          "cache-control": "no-store",
        },
      });
    }
    return new Response("Not Found", { status: 404 });
  }

  if (context.cookies.get(COOKIE_NAME) === expectedToken) {
    return;
  }

  return new Response(NOT_FOUND_HTML, {
    status: 404,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
};

export const config: Config = {
  path: "/*",
};