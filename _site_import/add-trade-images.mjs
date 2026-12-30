// usage: node add-trade-images.mjs "<image path>" "<caption>" "<trade1>|<trade2>..."
import fs from "node:fs";
import { upload } from "@vercel/blob/client";
const SITE = "https://1330paseodecaballo.com";
const KEY = Object.fromEntries(fs.readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; })).AGENT_API_KEY;
const j = async (u, opt) => { const r = await fetch(SITE + u, { ...opt, headers: { "Content-Type": "application/json", ...(opt?.headers || {}), "x-api-key": KEY } }); const t = await r.text(); if (!r.ok) throw new Error(u + " " + r.status + " " + t.slice(0, 300)); return JSON.parse(t); };
const [file, caption, list] = process.argv.slice(2);
const trades = (await j("/api/trades")).trades;
const buf = fs.readFileSync(file);
const safe = file.split("/").pop().replace(/[^\w.\-]/g, "_");
for (const name of list.split("|")) {
  const t = trades.find((x) => x.name === name); if (!t) { console.log("no trade", name); continue; }
  const b = await upload(`uploads/document/trade-refs/${t.id}/${Date.now()}-${safe}`, new Blob([buf], { type: "image/jpeg" }), { access: "private", handleUploadUrl: SITE + "/api/upload/client", headers: { "x-api-key": KEY }, contentType: "image/jpeg" });
  await j("/api/admin/trade-images", { method: "POST", body: JSON.stringify({ tradeId: t.id, url: b.url, caption }) });
  console.log("added", name);
}
process.exit(0);
