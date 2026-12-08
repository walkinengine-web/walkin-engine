// U3 — LLM provider diagnostic. Loads .env, probes each configured provider
// with ONE minimal chat completion. Prints status codes + key fingerprints
// (first 4 / last 4 chars ONLY) — never full keys.
import fs from 'node:fs';
const env = {};
for (const line of fs.readFileSync('E:/N GBP/.env', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^"|"$/g, '').trim();
}
const fp = (k) => (!k ? 'NOT SET' : k.length < 12 ? `SET(len ${k.length}, short?)` : `SET(${k.slice(0,4)}…${k.slice(-4)}, len ${k.length})`);

async function probe(name, url, headers, body) {
  try {
    const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
    const text = (await r.text()).slice(0, 300);
    console.log(`${name}: HTTP ${r.status}`);
    if (r.status >= 400) console.log(`  body: ${text.replace(/\s+/g, ' ')}`);
    else {
      let parsed; try { parsed = JSON.parse(text); } catch { parsed = null; }
      if (parsed?.choices?.[0]) {
        const content = JSON.stringify(parsed.choices[0].message?.content || parsed.choices[0].text || '').slice(0, 120);
        console.log(`  model=${parsed.model} tokens=${JSON.stringify(parsed.usage || {})} content=${content}`);
      } else console.log(`  raw: ${text.slice(0, 150)}`);
    }
  } catch (e) { console.log(`${name}: NETWORK/ERROR ${e.message}`); }
}

console.log('== config fingerprints (secrets masked) ==');
console.log('DEEPSEEK_API_KEY:', fp(env.DEEPSK_API_KEY || env.DEEPSEEK_API_KEY));
console.log('OPENAI_API_KEY:', fp(env.OPENAI_API_KEY));
console.log('ANTHROPIC_API_KEY:', fp(env.ANTHROPIC_API_KEY));
console.log('OMNIROUTE_API_KEY:', fp(env.OMNIROUTE_API_KEY));
console.log('OPENAI_BASE_URL override:', env.OPENAI_BASE_URL || '(none — default api.openai.com)');
console.log('DEEPSEEK_DEFAULT_MODEL:', env.DEEPSK_DEFAULT_MODEL || env.DEEPSEEK_DEFAULT_MODEL || '(none — code default deepseek-chat)');

console.log('\n== controlled real probes (one call each, tiny tokens) ==');
if (env.DEEPSEEK_API_KEY) await probe('DEEPSEEK', 'https://api.deepseek.com/v1/chat/completions',
  { 'Content-Type': 'application/json', Authorization: `Bearer ${env.DEEPSEEK_API_KEY}` },
  { model: 'deepseek-chat', messages: [{ role: 'user', content: 'Reply with exactly: ok' }], max_tokens: 10 });
if (env.OPENAI_API_KEY) await probe('OPENAI', 'https://api.openai.com/v1/chat/completions',
  { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
  { model: env.OPENAI_DEFAULT_MODEL || 'gpt-4o', messages: [{ role: 'user', content: 'Reply with exactly: ok' }], max_tokens: 10 });
