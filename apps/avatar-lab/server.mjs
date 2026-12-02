import http from 'node:http';
import { readFile, mkdtemp, rm, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseEnv } from 'node:util';
const execute = promisify(execFile);
const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3101);
const mime = { '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.glb':'model/gltf-binary', '.json':'application/json', '.wasm':'application/wasm', '.png':'image/png', '.mp4':'video/mp4' };
let generating = false;
let chatting = false;
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-cache');
  const host = req.headers.host;
  if (![ `127.0.0.1:${port}`, `localhost:${port}` ].includes(host)) { res.writeHead(403).end(); return; }
  try {
    if (req.url === '/api/chat' && req.method === 'POST') {
      if (req.headers.origin && ![`http://127.0.0.1:${port}`, `http://localhost:${port}`].includes(req.headers.origin)) { res.writeHead(403).end(); return; }
      if (chatting) { res.writeHead(429).end('A reply is already in progress.'); return; }
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 20000) { res.writeHead(413).end(); return; } }
      const { messages } = JSON.parse(body);
      if (!Array.isArray(messages) || !messages.length || messages.length > 12 || messages.at(-1)?.role !== 'user' || messages.some(m => !['user','model'].includes(m.role) || typeof m.text !== 'string' || !m.text.trim() || m.text.length > 2000)) { res.writeHead(400).end('Invalid conversation.'); return; }
      chatting = true;
      try {
        const env = parseEnv(await readFile(path.resolve(root, '../../orchestra_ai/.env'), 'utf8'));
        const key = env.GOOGLE_API_KEY || env.GEMINI_API_KEY;
        if (!key) { res.writeHead(503).end('Google key is missing.'); return; }
        const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
          method: 'POST', headers: { 'Content-Type':'application/json', 'x-goog-api-key':key }, signal: AbortSignal.timeout(45000),
          body: JSON.stringify({ systemInstruction: { parts: [{ text: 'You are Aya, a friendly AI conversation partner. Answer the user substantively in 1–3 short sentences, at most 100 words. Return JSON with answer and reaction. Reaction must be none, curiosity, thinking, encouragement, amusement, or reply. The reaction plays a FIXED spoken clip: curiosity="Oh, really?", thinking="Let me think.", encouragement="That sounds great. Go on.", amusement="Well, that was unexpected!", reply="Tell me a little more." Choose only when those literal words suit the context before your answer. Use none for sensitive topics or when no clip fits. Do not claim to see, hear, or perform actions you cannot. This is an AI demo, not a human.' }] }, contents: messages.map(m => ({ role:m.role, parts:[{text:m.text}] })), generationConfig: { responseMimeType:'application/json', maxOutputTokens:1500, thinkingConfig:{thinkingBudget:0} } })
        });
        if (!upstream.ok) { res.writeHead(502).end(`AI service returned ${upstream.status}. Try again later.`); return; }
        const data = await upstream.json();
        const result = JSON.parse(data.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('') || '{}');
        if (typeof result.answer !== 'string' || !result.answer.trim()) { res.writeHead(502).end('AI returned no answer.'); return; }
        const reaction = ['curiosity','thinking','encouragement','amusement','reply'].includes(result.reaction) ? result.reaction : 'none';
        res.writeHead(200, {'Content-Type':'application/json'}).end(JSON.stringify({answer:result.answer.slice(0,2000),reaction}));
      } finally { chatting = false; }
      return;
    }
    if (req.url === '/api/speech' && req.method === 'POST') {
      if (req.headers.origin && ![`http://127.0.0.1:${port}`, `http://localhost:${port}`].includes(req.headers.origin)) { res.writeHead(403).end(); return; }
      if (process.platform !== 'darwin') { res.writeHead(501).end('Local speech currently requires macOS.'); return; }
      if (generating) { res.writeHead(429).end('Speech is busy. Try again in a moment.'); return; }
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 5000) { res.writeHead(413).end('Text too long'); return; } }
      const { text } = JSON.parse(body);
      if (typeof text !== 'string' || !text.trim() || text.length > 600) { res.writeHead(400).end('Enter 1–600 characters.'); return; }
      generating = true;
      let temp;
      try {
        temp = await mkdtemp(path.join(tmpdir(), 'orchestra-speech-'));
        const output = path.join(temp, 'speech.wav');
        // stdin is text, not a shell command or a speech-CLI option.
        const input = path.join(temp, 'text.txt');
        const { writeFile } = await import('node:fs/promises');
        await writeFile(input, text.replace(/\[\[.*?\]\]/gs, ''));
        const timings = path.join(temp, 'timings.json');
        const cancellation = new AbortController();
        const cancel = () => { if (!res.writableEnded) cancellation.abort(); };
        res.on('close', cancel);
        try {
          await execute(path.join(root, '.cache/speech'), [input, output, timings], { timeout: 45000, signal: cancellation.signal });
          const audio = await readFile(output);
          const timing = JSON.parse(await readFile(timings, 'utf8'));
          if (!timing.words?.length) throw new Error('Native voice returned no timing markers');
          res.writeHead(200, { 'Content-Type':'application/json' }).end(JSON.stringify({ audio: audio.toString('base64'), ...timing }));
        } finally { res.off('close', cancel); }

      } finally { generating = false; if (temp) await rm(temp, { recursive:true, force:true }); }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const isThree = pathname.startsWith('/vendor/three/');
    const base = path.join(root, isThree ? 'node_modules/three' : 'public');
    const relative = isThree ? pathname.slice('/vendor/three/'.length) : pathname === '/' ? 'index.html' : pathname.slice(1);
    const file = path.resolve(base, relative);
    if (!file.startsWith(base + path.sep)) { res.writeHead(403).end(); return; }
    const info = await stat(file);
    if (!info.isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Content-Length': info.size });
    if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
  } catch (error) {
    if (!res.headersSent) res.writeHead(error.code === 'ENOENT' ? 404 : error instanceof SyntaxError ? 400 : 500);
    res.end(error.code === 'ENOENT' ? 'File not found. Run npm run prepare-assets and npm run prepare-speech if assets are missing.' : 'Request failed. Check the local server terminal.');
    if (error.code !== 'ENOENT' && error.name !== 'AbortError') console.error(error.message);
  }
});
server.listen(port, '127.0.0.1', () => console.log(`Avatar Lab: http://127.0.0.1:${port}`));
