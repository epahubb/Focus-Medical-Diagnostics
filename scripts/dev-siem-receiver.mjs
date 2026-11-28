import http from 'node:http';
import fs from 'node:fs';

const port = Number(process.env.SIEM_PORT || 9099);
const out = process.env.SIEM_OUT || 'C:/TeapCareTools/siem-events.jsonl';
fs.writeFileSync(out, '');
const server = http.createServer((req, res) => {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end('method');
    return;
  }
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    try {
      const parsed = JSON.parse(body);
      const events = Array.isArray(parsed.events) ? parsed.events : [parsed];
      for (const event of events) fs.appendFileSync(out, JSON.stringify(event) + '\n');
      res.statusCode = 202;
      res.end('accepted');
    } catch {
      res.statusCode = 400;
      res.end('bad json');
    }
  });
});
server.listen(port, '127.0.0.1', () => console.log(`SIEM receiver on ${port}`));
