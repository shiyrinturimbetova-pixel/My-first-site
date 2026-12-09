const http = require('http'), fs = require('fs'), path = require('path'), dgram = require('dgram');
const SERVERS = [
  { name: 'CSIMPERIA Public', host: '195.158.4.108', port: 27043 },
  { name: 'CSIMPERIA ClanWar #1', host: '195.158.4.108', port: 27049 }
];

function parse(buf) {
  let i = 5;
  const str = () => { const e = buf.indexOf(0, i); const s = buf.toString('utf8', i, e); i = e + 1; return s; };
  const type = buf[4];
  if (type === 0x49) i++;                 // yangi format: protocol bayti
  else if (type === 0x6d) str();          // eski GoldSrc format: manzil
  else return null;
  str();                                   // server nomi
  const map = str(); str(); str();
  if (type === 0x49) i += 2;               // app id
  return { online: true, map, players: buf[i], max: buf[i + 1] };
}

function query({ host, port }) {
  return new Promise(resolve => {
    const sock = dgram.createSocket('udp4');
    const base = Buffer.from('\xff\xff\xff\xffTSource Engine Query\0', 'latin1');
    let done = false;
    const end = r => { if (done) return; done = true; clearTimeout(t); sock.close(); resolve(r || { online: false }); };
    const t = setTimeout(end, 2500);
    sock.on('error', () => end());
    sock.on('message', msg => {
      try {
        if (msg[4] === 0x41) return sock.send(Buffer.concat([base, msg.subarray(5, 9)]), port, host);
        end(parse(msg));
      } catch { end(); }
    });
    sock.send(base, port, host);
  });
}

let cache, at = 0;
function status() {
  if (Date.now() - at > 15000) {
    at = Date.now();
    cache = Promise.all(SERVERS.map(async s => ({ name: s.name, address: `${s.host}:${s.port}`, ...(await query(s)) })));
  }
  return cache;
}

const ROOT = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg' };

http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/health') return res.end('ok');
  if (url === '/api/servers') {
    res.setHeader('Content-Type', TYPES['.json']);
    return res.end(JSON.stringify(await status()));
  }
  const file = path.join(ROOT, path.normalize(url === '/' ? '/index.html' : url));
  if (!file.startsWith(ROOT + path.sep)) { res.statusCode = 403; return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
}).listen(process.env.PORT || 3000);
