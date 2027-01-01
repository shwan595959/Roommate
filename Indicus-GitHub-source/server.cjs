"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const directory = require("./directory.cjs");
const port = Number(process.env.INDICUS_PORT || 4173);
const host = "127.0.0.1";
const origins = new Set(["http://"+host+":"+port,"http://localhost:"+port]);
const sample = directory.demo();
const assets = new Map([
  ["/",["index.html","text/html"]], ["/index.html",["index.html","text/html"]],
  ["/app.js",["app.js","text/javascript"]], ["/style.css",["style.css","text/css"]]
]);
let lookups = [];
const server = http.createServer(async (req,res) => {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("Content-Security-Policy","default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  const send = (status,body,type="application/json") => {
    res.writeHead(status,{"Content-Type":type+"; charset=utf-8"});
    res.end(type === "application/json" ? JSON.stringify(body) : body);
  };
  try {
    const origin = "http://"+req.headers.host;
    if (!origins.has(origin) || (req.headers.origin && req.headers.origin !== origin)) return send(403,{});
    if (req.method === "GET" && assets.has(req.url)) {
      const [file,type] = assets.get(req.url);
      return send(200,fs.readFileSync(path.join(__dirname,file)),type);
    }
    if (req.method === "GET" && req.url === "/api/mode") return send(200,{demo:!directory.real()});
    if (req.method !== "POST" || req.url !== "/api/lookup") return send(404,{});
    if (req.headers.origin !== origin || req.headers["content-type"] !== "application/json") return send(403,{});
    const now = Date.now();
    lookups = lookups.filter(time => now-time < 60_000);
    if (lookups.length >= 20) return send(429,{message:"조회가 많아요. 1분 후 다시 시도해 주세요."});
    lookups.push(now);
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length>1024) return send(413,{});
      chunks.push(chunk);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return send(400,{}); }
    if (typeof body?.name !== "string") return send(400,{});
    const name = directory.tidy(body.name);
    if (!name || name.length > 80) return send(400,{});
    return send(200,directory.search(name,sample));
  } catch { if (!res.headersSent) send(500,{message:"명단을 읽을 수 없습니다."}); }
});
server.on("error",error=>{console.error(error.message);process.exitCode=1});
server.listen(port,host,()=>console.log("Indicus · http://"+host+":"+port));
