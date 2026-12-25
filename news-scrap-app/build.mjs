// src/api.js + src/index.html → worker.js (Cloudflare 대시보드에 그대로 붙여넣는 한 파일)
import { readFileSync, writeFileSync } from "node:fs";
const api = readFileSync(new URL("./src/api.js", import.meta.url), "utf8");
const html = readFileSync(new URL("./src/index.html", import.meta.url), "utf8");
const out = `${api}\nconst INDEX_HTML = ${JSON.stringify(html)};\n\nexport default makeHandler(INDEX_HTML);\n`;
writeFileSync(new URL("./worker.js", import.meta.url), out);
console.log("worker.js", out.length, "bytes");
