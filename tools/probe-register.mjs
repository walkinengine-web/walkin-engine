// Headless probe: open /register in Edge, fill the form, click Create Account,
// capture console messages + network requests/responses.
const { spawn } = await import('node:child_process');

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 9333;

const edge = spawn(EDGE, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--user-data-dir=C:/tmp/edge-probe',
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

const ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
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
    consoleMsgs.push('EXCEPTION: ' + JSON.stringify(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  }
  if (m.method === 'Network.responseReceived') {
    const p = m.params;
    responses.push(`${p.type} ${p.response.url} -> ${p.response.status}`);
  }
  if (m.method === 'Network.requestWillBeSent' && m.params.request.url.includes('/auth/')) {
    console.log('>> REQUEST:', m.params.request.method, m.params.request.url, m.params.request.postData || '');
  }
};
await new Promise(r => ws.onopen = r);

await send('Network.enable');
await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: 'http://localhost:3000/register' });
await new Promise(r => setTimeout(r, 6000));

// Fill inputs: 4 text inputs on the page (firstName, lastName, email, password, confirm)
const expr = `
(async () => {
  const inputs = Array.from(document.querySelectorAll('input'));
  const setVal = (el, v) => {
    const proto = Object.getPrototypeOf(el);
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    desc.set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  setVal(inputs[0], 'Probe');
  setVal(inputs[1], 'Headless');
  setVal(inputs[2], 'probe' + Date.now() + '@walkin.test');
  setVal(inputs[3], 'pass1234');
  setVal(inputs[4], 'pass1234');
  return inputs.length + ' inputs set';
})()
`;
const fillRes = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
console.log('FILL:', fillRes.result?.value, fillRes.exceptionDetails ? 'EXC: ' + JSON.stringify(fillRes.exceptionDetails) : '');

const clickRes = await send('Runtime.evaluate', {
  expression: `(() => { const b = Array.from(document.querySelectorAll('button')).find(x => /Create Account/i.test(x.textContent || '')); if (b) { b.click(); return 'clicked ' + b.textContent.trim(); } return 'button not found'; })()`,
  returnByValue: true,
});
console.log('CLICK:', clickRes.result?.value);

await new Promise(r => setTimeout(r, 8000));
const urlNow = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
console.log('FINAL URL:', urlNow.result?.value);
console.log('--- console messages ---');
consoleMsgs.forEach(m => console.log('  ', m));
console.log('--- network (auth + final) ---');
responses.filter(r => r.includes('/auth/') || r.includes('localhost:3001')).forEach(r => console.log('  ', r));

ws.close();
edge.kill();
process.exit(0);
