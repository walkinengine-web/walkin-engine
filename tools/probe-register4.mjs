// Probe 4: realistic 1280x720 viewport + real Input.dispatchMouseEvent click.
const { spawn } = await import('node:child_process');

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 9336;

const edge = spawn(EDGE, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--window-size=1280,720',
  '--user-data-dir=C:/tmp/edge-probe4',
  'http://localhost:3000/register',
]);

await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('edge did not open CDP')), 15000);
  (async function poll() {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) { clearTimeout(t); res(); return; }
    } catch {}
    setTimeout(poll, 400);
  })();
});

let target = null;
for (let i = 0; i < 30; i++) {
  const l2 = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  target = l2.find(t => t.type === 'page' && t.url.includes('localhost')) || null;
  if (target) break;
  await new Promise(r => setTimeout(r, 500));
}
if (!target) { console.log('no page target'); process.exit(1); }
console.log('TARGET:', target.url);
const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const consoleMsgs = [];
const responses = [];
function send(method, params = {}) {
  return new Promise((resolve) => {
    const mid = ++id;
    pending.set(mid, resolve);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
}
ws.onmessage = async (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); return; }
  if (m.method === 'Runtime.consoleAPICalled') consoleMsgs.push(m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
  if (m.method === 'Runtime.exceptionThrown') consoleMsgs.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Network.responseReceived') {
    const p = m.params;
    if (p.response.url.includes('localhost:3001')) responses.push(`${p.response.url} -> ${p.response.status}`);
  }
};
await new Promise(r => (ws.onopen = r));
await send('Network.enable');
await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://localhost:3000/register' });
await new Promise(r => setTimeout(r, 8000));

const diag = await send('Runtime.evaluate', {
  expression: `(() => {
    const out = { viewport: { w: window.innerWidth, h: window.innerHeight } };
    const b = Array.from(document.querySelectorAll('button')).find(x => /Create Account/i.test(x.textContent || ''));
    if (!b) { out.btn = 'NOT FOUND'; return out; }
    b.scrollIntoView({ block: 'center' });
    const r = b.getBoundingClientRect();
    out.btnRect = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    out.topEl = document.elementFromPoint(cx, cy);
    out.hitIsBtn = out.topEl === b;
    window.__cx = cx; window.__cy = cy;
    return out;
  })()`,
  returnByValue: true,
});
console.log('DIAG:', JSON.stringify(diag.result?.value));

const fill = await send('Runtime.evaluate', {
  expression: `(() => {
    const inputs = Array.from(document.querySelectorAll('input'));
    const setVal = (el, v) => {
      const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
      desc.set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    setVal(inputs[0], 'Probe4'); setVal(inputs[1], 'Mouse');
    setVal(inputs[2], 'p4' + Date.now() + '@walkin.test');
    setVal(inputs[3], 'pass1234'); setVal(inputs[4], 'pass1234');
    const r = Array.from(document.querySelectorAll('button')).find(x => /Create Account/i.test(x.textContent)).getBoundingClientRect();
    window.__cx = r.left + r.width / 2; window.__cy = r.top + r.height / 2;
    return 'filled, target ' + Math.round(window.__cx) + ',' + Math.round(window.__cy);
  })()`,
  returnByValue: true,
});
console.log('FILL:', fill.result?.value);

const m = /target (\d+),(\d+)/.exec(fill.result?.value || '');
const cx = m ? Number(m[1]) : 640, cy = m ? Number(m[2]) : 360;
console.log('CLICK AT:', cx, cy);
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
await new Promise(r => setTimeout(r, 150));
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });

await new Promise(r => setTimeout(r, 10000));
const urlNow = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
console.log('FINAL URL:', urlNow.result?.value);
console.log('--- console ---');
consoleMsgs.forEach(x => console.log('  ', x));
console.log('--- API ---');
responses.forEach(x => console.log('  ', x));

ws.close();
edge.kill();
process.exit(0);
