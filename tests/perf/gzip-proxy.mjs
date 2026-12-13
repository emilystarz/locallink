// Test-only reverse proxy: forwards to the disposable local Supabase API and gzips responses for clients that accept
// it, as the live Supabase API does (confirmed by the read-only preflight: content-encoding gzip). Without this the
// local stack sends uncompressed JSON and network-throttled timings overstate what visitors download.
import http from 'node:http';
import { gzipSync } from 'node:zlib';
const TARGET = new URL(process.env.TARGET ?? 'http://127.0.0.1:54321');
const PORT = Number(process.env.PORT ?? 54399);
http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const headers = { ...req.headers, host: TARGET.host, 'accept-encoding': 'identity' };
    const up = http.request({ hostname: TARGET.hostname, port: TARGET.port, path: req.url, method: req.method, headers }, (r) => {
      const body = []; r.on('data', (c) => body.push(c));
      r.on('end', () => {
        let buf = Buffer.concat(body); const h = { ...r.headers };
        delete h['content-length']; delete h['transfer-encoding'];
        if (/\bgzip\b/.test(req.headers['accept-encoding'] ?? '') && buf.length > 512 && /json|text/.test(h['content-type'] ?? '')) {
          buf = gzipSync(buf); h['content-encoding'] = 'gzip'; h.vary = 'Accept-Encoding';
        }
        h['content-length'] = buf.length;
        res.writeHead(r.statusCode, h); res.end(buf);
      });
    });
    up.on('error', (e) => { res.writeHead(502); res.end(String(e)); });
    up.end(Buffer.concat(chunks));
  });
}).listen(PORT, '127.0.0.1', () => console.log(`gzip proxy :${PORT} -> ${TARGET.origin}`));
