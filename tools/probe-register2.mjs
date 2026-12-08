// Enhanced probe: same flow + click-target diagnostics (elementFromPoint,
// disabled state, React handler attachment) to reproduce "button does nothing".
const { spawn } = await import('node:child_process');

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 9334;

const edge = spawn(EDGE, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--user-data-dir=C:/tmp/edge-probe2',
  'about:blank',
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
const target = list.find(t => t.type === 'page') || list[0];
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
    if (p.response.url.includes('localhost:3000') || p.response.url.includes('localhost:3001')) {
      responses.push(`${p.type} ${p.response.url.replace(/^https?:\/\//, '').split('?')[0]} -> ${p.response.status}`);
    }
  }
};
await new Promise(r => (ws.onopen = r));

await send('Network.enable');
await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: 'http://localhost:3000/register' });
await new Promise(r => setTimeout(r, 7000));

const diag = await send('Runtime.evaluate', {
  expression: `(() => {
    const b = Array.from(document.querySelectorAll('button')).find(x => /Create Account/i.test(x.textContent || ''));
    if (!b) return { found: false };
    const r = b.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const top = document.elementFromPoint(cx, cy);
    const reactKey = Object.keys(b).find(k => k.startsWith('__reactProps'));
    const hasClick = reactKey ? ('onClick' in b[reactKey]) : false;
    return {
      found: true,
      disabled: b.disabled,
      rect: { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y) },
      topElement: top ? top.tagName + (top.className ? '.' + String(top.className).slice(0, 60) : '') : 'none',
      topIsButton: top === b,
      reactAttached: !!reactKey,
      hasClickHandler: hasClick,
      hydration: !!document.getElementById('__next'),
      nextData: !!window.__NEXT_DATA__,
    };
  })()`,
  returnByValue: true,
});
console.log('DIAG:', JSON.stringify(diag.result?.value, null, 2));

const fillRes = await send('Runtime.evaluate', {
  expression: `(() => {
    const inputs = Array.from(document.querySelectorAll('input'));
    const setVal = (el, v) => {
      const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
      desc.set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    setVal(inputs[0], 'Probe');
    setVal(inputs[1], 'Headless');
    setVal(inputs[2], 'probe' + Date.now() + '@walkin.test');
    setVal(inputs[3], 'pass1234');
    setVal(inputs[4], 'pass1234');
    return { inputs: inputs.length, btnDisabledNow: Array.from(document.querySelectorAll('button')).find(x => /Create Account/i.test(x.textContent))?.disabled };
  })()`,
  returnByValue: true,
});
console.log('FILL:', JSON.stringify(fillRes.result?.value));

// Real mouse click via Input.dispatchMouseEvent at the button center
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500, y: 400 });
const clickRes = await send('Runtime.evaluate', {
  expression: `(() => {
    const b = Array.from(document.querySelectorAll('button')).find(x => /Create Account/i.test(x.textContent || ''));
    const r = b.getBoundingClientRect();
    window.__cx = r.left + r.width / 2; window.__cy = r.top + r.height / 2;
    return 'marked ' + window.__cx + ',' + window.__cy;
  })()`,
  returnByValue: true,
});
console.log('MARK:', clickRes.result?.value);
const pos = clickRes.result?.value.replace('marked ', '').split(',').map(Number);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos[0], y: pos[1], button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos[0], y: pos[1], button: 'left', clickCount: 1 });

await new Promise(r => setTimeout(r, 9000));
const urlNow = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
console.log('FINAL URL:', urlNow.result?.value);
console.log('--- console ---');
consoleMsgs.forEach(m => console.log('  ', m));
console.log('--- network (3000/3001) ---');
responses.forEach(r => console.log('  ', r));

ws.close();
edge.kill();
process.exit(0);
