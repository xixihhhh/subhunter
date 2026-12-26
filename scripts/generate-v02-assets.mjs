import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FFMPEG_PATH = '/opt/homebrew/bin/ffmpeg';
const ROOT = process.cwd();
const DOCS_DIR = path.join(ROOT, 'docs');
const PUBLIC_ASSETS_DIR = path.join(ROOT, 'public', 'assets');
const DOCS_ASSETS_DIR = path.join(DOCS_DIR, 'assets');
const PREVIEW_DIR = path.join(os.tmpdir(), 'subhunter-v02-preview');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function startStaticDocsServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let relPath = decodeURIComponent(reqUrl.pathname);
      if (relPath === '/' || relPath === '') relPath = '/index.html';
      const filePath = path.join(DOCS_DIR, relPath);
      if (!filePath.startsWith(DOCS_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise((r) => {
            server.closeAllConnections?.();
            server.close(() => r());
          }),
      });
    });
  });
}

async function launchChromeWithCdp() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'subhunter-chrome-'));
  const port = 9450 + Math.floor(Math.random() * 400);
  const proc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--use-mock-keychain',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-default-apps',
      '--disable-extensions',
      '--disable-sync',
      '--hide-scrollbars',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1200,760',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  let pageTarget = null;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) {
          pageTarget = page;
          break;
        }
      }
    } catch {
      // keep polling
    }
    await sleep(150);
  }

  if (!pageTarget) {
    proc.kill('SIGKILL');
    fs.rmSync(userDataDir, { recursive: true, force: true });
    throw new Error('Timed out waiting for headless Chrome CDP endpoint');
  }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method && listeners.has(msg.method)) {
      for (const fn of listeners.get(msg.method)) fn(msg.params);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const on = (event, fn) => {
    if (!listeners.has(event)) listeners.set(event, []);
    listeners.get(event).push(fn);
  };

  const cleanup = async () => {
    try {
      ws.close();
    } catch {}
    try {
      proc.kill('SIGTERM');
    } catch {}
    await sleep(300);
    try {
      if (!proc.killed) proc.kill('SIGKILL');
    } catch {}
    fs.rmSync(userDataDir, { recursive: true, force: true });
  };

  return { send, on, cleanup };
}

async function waitPaint(cdp, delayMs = 200) {
  await cdp.send('Runtime.evaluate', {
    expression: `new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, ${delayMs}))))`,
    awaitPromise: true,
  });
}

async function capturePng(cdp, outPath) {
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
}

async function generatePwaIcons(cdp) {
  fs.mkdirSync(PUBLIC_ASSETS_DIR, { recursive: true });
  const renderIcon = async (size, filename) => {
    const html = `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>*{margin:0;padding:0;box-sizing:border-box;}html,body{width:${size}px;height:${size}px;background:#0C0C0E;display:flex;align-items:center;justify-content:center;overflow:hidden;}</style></head>
<body>
  <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" fill="none">
    <rect width="64" height="64" fill="#0C0C0E"/>
    <rect x="3" y="3" width="58" height="58" stroke="#27272A" stroke-width="1"/>
    <circle cx="32" cy="32" r="20" stroke="#F7F6F2" stroke-width="2.6"/>
    <circle cx="32" cy="32" r="11.2" stroke="#F7F6F2" stroke-width="1.6" stroke-dasharray="3.2 3.2" opacity="0.72"/>
    <line x1="32" y1="6" x2="32" y2="17" stroke="#F7F6F2" stroke-width="2.6" stroke-linecap="square"/>
    <line x1="32" y1="47" x2="32" y2="58" stroke="#F7F6F2" stroke-width="2.6" stroke-linecap="square"/>
    <line x1="6" y1="32" x2="17" y2="32" stroke="#F7F6F2" stroke-width="2.6" stroke-linecap="square"/>
    <line x1="47" y1="32" x2="58" y2="32" stroke="#F7F6F2" stroke-width="2.6" stroke-linecap="square"/>
    <circle cx="32" cy="32" r="4.8" fill="#DC2626"/>
  </svg>
</body>
</html>`;
    const tmp = path.join(os.tmpdir(), `subhunter-icon-${size}-${Date.now()}.html`);
    fs.writeFileSync(tmp, html, 'utf8');
    try {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: size,
        height: size,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await cdp.send('Page.navigate', { url: `file://${tmp}` });
      await waitPaint(cdp, 150);
      const out = path.join(PUBLIC_ASSETS_DIR, filename);
      await capturePng(cdp, out);
      console.log(`Generated PWA icon ${size}x${size} -> ${out}`);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  };

  await renderIcon(192, 'icon-192.png');
  await renderIcon(512, 'icon-512.png');
}

async function evalJs(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  return res.result?.value;
}

async function generateDemoGif(cdp) {
  const server = await startStaticDocsServer();
  const framesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'subhunter-gif-frames-'));
  fs.mkdirSync(PREVIEW_DIR, { recursive: true });
  fs.mkdirSync(DOCS_ASSETS_DIR, { recursive: true });

  const consoleErrors = [];
  const externalRequests = [];

  try {
    cdp.on('Runtime.exceptionThrown', (params) => {
      consoleErrors.push(params.exceptionDetails?.text || 'Uncaught exception');
    });
    cdp.on('Network.requestWillBeSent', (params) => {
      const reqUrl = params.request?.url || '';
      if ((reqUrl.startsWith('http://') || reqUrl.startsWith('https://')) && !reqUrl.startsWith(server.url)) {
        externalRequests.push(reqUrl);
      }
    });

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1200,
      height: 760,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // Load live built CN demo
    await cdp.send('Page.navigate', { url: `${server.url}/?demo=cn&lang=zh&theme=light` });
    await sleep(1000);
    await waitPaint(cdp, 300);

    // Ensure clean killed state in localStorage
    await evalJs(
      cdp,
      `(() => { localStorage.removeItem('subhunter_killed_ids_v1'); return true; })()`
    );
    await cdp.send('Page.reload', { ignoreCache: false });
    await sleep(900);
    await waitPaint(cdp, 300);

    // Check Service Worker registration
    const swStatus = await evalJs(
      cdp,
      `(async () => {
        if (!('serviceWorker' in navigator)) return 'unsupported';
        const reg = await navigator.serviceWorker.getRegistration();
        return reg ? (reg.active ? 'active' : reg.installing ? 'installing' : 'registered') : 'none';
      })()`
    );
    console.log('Service Worker status:', swStatus);

    const timeline = []; // { file, durationSec }
    let idx = 1;
    const snap = async (durationSec, previewName = null) => {
      const p = path.join(framesDir, `frame_${String(idx++).padStart(3, '0')}.png`);
      await capturePng(cdp, p);
      timeline.push({ file: p, durationSec });
      if (previewName) {
        fs.copyFileSync(p, path.join(PREVIEW_DIR, previewName));
      }
    };

    // Scene 1: Initial CN Demo landing (KPI strip + Red Assassin Traps visible)
    await snap(1.5, '01-cn-demo-traps.png');

    // Scene 2: Expand top red assassin card (Tencent Video duplicate) & smooth scroll to show 12m chart + cancel guide
    await evalJs(
      cdp,
      `(() => {
        const btns = Array.from(document.querySelectorAll('article button'));
        const expandBtn = btns.find((b) => b.textContent && b.textContent.includes('展开流水与退订指南'));
        if (expandBtn) expandBtn.click();
        return Boolean(expandBtn);
      })()`
    );
    await waitPaint(cdp, 250);
    await snap(0.7);
    await evalJs(cdp, `window.scrollTo({ top: 185, behavior: 'instant' })`);
    await waitPaint(cdp, 200);
    await snap(1.6, '02-expanded-trap-playbook.png');

    // Scene 3: Collapse and scroll back up to KPI Strip, then kill 3 top red assassins step-by-step
    await evalJs(
      cdp,
      `(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        const btns = Array.from(document.querySelectorAll('article button'));
        const collapseBtn = btns.find((b) => b.textContent && b.textContent.includes('收起详情'));
        if (collapseBtn) collapseBtn.click();
      })()`
    );
    await waitPaint(cdp, 250);
    await snap(0.5);

    for (let k = 0; k < 3; k++) {
      await evalJs(
        cdp,
        `(() => {
          const cards = Array.from(document.querySelectorAll('article'));
          const btn = cards[${k}]?.querySelector('button[aria-label]');
          if (btn) btn.click();
          return btn?.getAttribute('aria-label') || null;
        })()`
      );
      await waitPaint(cdp, 250);
      await snap(k === 2 ? 1.4 : 0.75, k === 2 ? '03-killed-saved-counter.png' : null);
    }

    // Scene 4: Click "品类分布" (Annual Category Breakdown Chart) tab + click top category bar to drill down!
    await evalJs(
      cdp,
      `(() => {
        const navBtns = Array.from(document.querySelectorAll('nav button'));
        const catBtn = navBtns.find((b) => b.textContent && b.textContent.includes('品类分布'));
        if (catBtn) catBtn.click();
        return Boolean(catBtn);
      })()`
    );
    await waitPaint(cdp, 300);
    await snap(1.4, '04-category-breakdown.png');

    // Click top category bar (Video & Streaming) to show interactive drill-down + scroll slightly
    await evalJs(
      cdp,
      `(() => {
        const barBtns = Array.from(document.querySelectorAll('section button'));
        const streamBtn = barBtns.find((b) => b.textContent && b.textContent.includes('视频与流媒体'));
        if (streamBtn) streamBtn.click();
      })()`
    );
    await waitPaint(cdp, 250);
    await evalJs(cdp, `window.scrollTo({ top: 210, behavior: 'instant' })`);
    await waitPaint(cdp, 200);
    await snap(1.3, '05-category-drilldown.png');

    // Scene 5: Scroll to top & open Redacted Share Card Studio modal!
    await evalJs(
      cdp,
      `(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        const hdrBtns = Array.from(document.querySelectorAll('header button'));
        const shareBtn = hdrBtns.find((b) => b.textContent && b.textContent.includes('生成战报卡片'));
        if (shareBtn) shareBtn.click();
        return Boolean(shareBtn);
      })()`
    );
    await waitPaint(cdp, 400);
    await snap(2.1, '06-share-card-modal.png');

    console.log(`Captured ${timeline.length} storyboard frames. Console errors: ${consoleErrors.length}, External requests: ${externalRequests.length}`);
    if (consoleErrors.length > 0) {
      throw new Error(`Console errors detected: ${consoleErrors.join('; ')}`);
    }
    if (externalRequests.length > 0) {
      throw new Error(`External network requests detected: ${externalRequests.join('; ')}`);
    }

    // Build FFmpeg concat demuxer manifest (repeat last frame once per ffmpeg concat spec)
    const concatPath = path.join(framesDir, 'frames.txt');
    const concatLines = [];
    for (const item of timeline) {
      concatLines.push(`file '${item.file.replace(/'/g, "'\\''")}'`);
      concatLines.push(`duration ${item.durationSec}`);
    }
    concatLines.push(`file '${timeline[timeline.length - 1].file.replace(/'/g, "'\\''")}'`);
    fs.writeFileSync(concatPath, concatLines.join('\n') + '\n', 'utf8');

    const palettePath = path.join(framesDir, 'palette.png');
    const outGif = path.join(DOCS_ASSETS_DIR, 'demo.gif');

    // 2-Pass FFmpeg palettegen + paletteuse for crisp editorial UI typography & small file size
    execFileSync(
      FFMPEG_PATH,
      [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        concatPath,
        '-vf',
        'fps=6,scale=1100:-1:flags=lanczos,palettegen=max_colors=160:stats_mode=diff',
        palettePath,
      ],
      { stdio: 'pipe' }
    );

    execFileSync(
      FFMPEG_PATH,
      [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        concatPath,
        '-i',
        palettePath,
        '-lavfi',
        'fps=6,scale=1100:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle',
        '-loop',
        '0',
        outGif,
      ],
      { stdio: 'pipe' }
    );

    const bytes = fs.statSync(outGif).size;
    console.log(`Generated ${outGif} (${bytes} bytes / ${(bytes / 1024).toFixed(1)} KB)`);
    if (bytes >= 1_600_000) {
      throw new Error(`demo.gif exceeded 1.6MB limit: ${bytes} bytes`);
    }
    console.log(`Preview keyframes saved in ${PREVIEW_DIR}`);
  } finally {
    fs.rmSync(framesDir, { recursive: true, force: true });
    await server.close();
  }
}

async function main() {
  const mode = process.argv[2] || '--all';
  const cdp = await launchChromeWithCdp();
  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    if (mode === '--icons' || mode === '--all') {
      await generatePwaIcons(cdp);
    }
    if (mode === '--demo' || mode === '--all') {
      await generateDemoGif(cdp);
    }
  } finally {
    await cdp.cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
