/**
 * Tiny zero-dep static file server for the CEO Dashboard.
 * Usage: node serve.cjs   (then open http://localhost:5173)
 */
const http = require("http");
const fs   = require("fs");
const path = require("path");

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 5173;
const MIME = {
  ".html":"text/html; charset=utf-8",
  ".js":"application/javascript; charset=utf-8",
  ".json":"application/json; charset=utf-8",
  ".css":"text/css; charset=utf-8",
  ".png":"image/png", ".jpg":"image/jpeg", ".svg":"image/svg+xml",
  ".ico":"image/x-icon", ".map":"application/json"
};

http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  let rel = urlPath === "/" ? "/index.html" : urlPath;
  const abs = path.join(ROOT, rel);
  if (!abs.startsWith(ROOT)) { res.writeHead(403); return res.end("Forbidden"); }
  fs.stat(abs, (err, stat) => {
    if (err || !stat.isFile()) { res.writeHead(404); return res.end("Not found: " + rel); }
    const ext = path.extname(abs).toLowerCase();
    res.writeHead(200, {
      "content-type": MIME[ext] || "application/octet-stream",
      "cache-control": "no-store"
    });
    fs.createReadStream(abs).pipe(res);
  });
}).listen(PORT, "127.0.0.1", () => {
  console.log(`CEO Dashboard → http://localhost:${PORT}/`);
});
