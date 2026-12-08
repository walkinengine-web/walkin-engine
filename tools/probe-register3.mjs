// Probe 3: isolate why a real mouse click on the register button does nothing.
const { spawn } = await import('node:child_process');

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 9335;

const edge = spawn(EDGE, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--user-data-dir=C:/tmp/edge-probe3',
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

const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const target = list.find(t => t.type === 'page' && t.url.includes('localhost')) || list.find(t => t.type === 'page') || list[0];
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
  if (m.method === 'Runtime.consoleAPICalled') {
    consoleMsgs.push(m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
  }
  if (m.method === 'Runtime.exceptionThrown') {
    consoleMsgs.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  }
  if (m.method === 'Network.responseReceived') {
    const p = m.params;
    if (p.response.url.includes('localhost:3001')) responses.push(`${p.response.url} -> ${p.response.status}`);
  }
};
await new Promise(r => (ws.onopen = r));
await send('Network.enable');
await send('Runtime.enable');
await send('Page.enable');
// wait for page load + hydration
await new Promise(r => setTimeout(r, 8000));

const diag = await send('Runtime.evaluate', {
  expression: `(() => {
    const out = {
      viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio },
      scroll: { x: window.scrollX, y: window.scrollY, bodyH: document.body.scrollHeight, docH: document.documentElement.scrollHeight },
    };
    const b = Array.from(document.querySelectorAll('button')).find(x => /Create Account/i.test(x.textContent || ''));
    if (!b) { out.btn = 'NOT FOUND'; return out; }
    const r = b.getBoundingClientRect();
    out.btnRect = { x: r.x, y: r.y, w: r.width, h: r.height };
    // hit-test along the button
    out.hits = [];
    for (let i = 0; i <= 4; i++) {
      const px = r.left + (r.width / 4) * i;
      const py = r.top + r.height / 2;
      const el = document.elementFromPoint(px, py);
      out.hits.push({ px: Math.round(px), py: Math.round(py), el: el ? el.tagName + '.' + String(el.className).slice(0, 40) : null, isBtn: el === b });
    }
    // visibility chain
    out.visibilityChain = [];
    let n = b;
    while (n && n.tagName !== 'HTML') {
      const cs = getComputedStyle(n);
      if (cs.visibility !== 'visible' || cs.pointerEvents !== 'auto' || cs.display === 'none') {
        out.visibilityChain.push(n.tagName + '.' + String(n.className).slice(0, 50) + ' vis=' + cs.visibility + ' pe=' + cs.pointerEvents + ' disp=' + cs.display + ' opacity=' + cs.opacity);
      }
      n = n.parentElement;
    }
    out.invisibleWrapperStillPresent = !!document.querySelector('.invisible');
    out.themeWrapperClass = (document.querySelector('#__next')?.parentElement?.className) || document.body.firstElementChild?.className || 'n/a';
    return out;
  })()`,
  returnByValue: true,
});
console.log('DIAG:', JSON.stringify(diag.result?.value, null, 2));

// Fill + real JS MouseEvent click
const fillClick = await send('Runtime.evaluate', {
  expression: `(() => {
    const inputs = Array.from(document.querySelectorAll('input'));
    const setVal = (el, v) => {
      const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
      desc.set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    setVal(inputs[0], 'Probe3'); setVal(inputs[1], 'JS'); setVal(inputs[2], 'p3' + Date.now() + '@walkin.test');
    setVal(inputs[3], 'pass1234'); setVal(inputs[4], 'pass1234');
    const b = Array.from(document.querySelectorAll('button')).find(x => /Create Account/i.test(x.textContent || ''));
    b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    b.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    b.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return 'fired JS click';
  })()`,
  returnByValue: true,
});
console.log('FIRE:', fillClick.result?.value);

await new Promise(r => setTimeout(r, 10000));
const urlNow = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
console.log('FINAL URL:', urlNow.result?.value);
console.log('--- console ---');
consoleMsgs.forEach(m => console.log('  ', m));
console.log('--- API calls ---');
responses.forEach(r => console.log('  ', r));

ws.close();
edge.kill();
process.exit(0);
