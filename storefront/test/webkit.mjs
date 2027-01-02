// Screenshots of the glass in the WebKit engine, which Safari uses: node test/webkit.mjs <folder>
// Needs the Ubuntu package webkit2gtk-driver. Without a screen, start it with xvfb-run.
import { writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
const site = new URL('../site/index.html', import.meta.url);
const driver = spawn('WebKitWebDriver', ['--port=4460'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const call = async (method, path, body) => {
  const res = await fetch(`http://127.0.0.1:4460${path}`, { method, body: body && JSON.stringify(body) });
  const { value } = await res.json();
  if (value?.error) throw new Error(`${value.error}: ${value.message}`);
  return value;
};
await wait(900);
let base = '';
try {
  const { sessionId } = await call('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: process.env.MINIBROWSER ?? '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } });
  base = `/session/${sessionId}`;
  const js = (script, ...args) => call('POST', `${base}/execute/sync`, { script, args });
  const shot = async (name) => { await wait(500); writeFileSync(`${out}/${name}.png`, Buffer.from(await call('GET', `${base}/screenshot`), 'base64')); };
  await call('POST', `${base}/window/rect`, { width: 1100, height: 760 });
  await call('POST', `${base}/url`, { url: fileURLToPath(site).replace(/^/, 'file://') });
  await js(`document.querySelector('#editor .open').click();
    document.querySelector('#login-user').value = 'owner'; document.querySelector('#login-pass').value = 'testing-pass-1';
    document.querySelector('#login .main').click();`);
  for (let i = 0; i < 40 && !await js("return !!document.querySelector('aside')"); i++) await wait(250);
  await js("document.querySelector('[data-arg=layout]').click()");
  const slide = (id, v) => js("const f = document.getElementById(arguments[0]); f.value = arguments[1]; f.dispatchEvent(new Event('input', { bubbles: true }))", id, v);
  await slide('f-theme-glass', 0.02);
  await js('scrollTo(0, 500)');
  await slide('f-theme-bend', 0.7);
  await call('POST', `${base}/refresh`, {}); await wait(400);
  await js('scrollTo(0, 500)'); await shot('fresh');
  await js("document.querySelector('#editor .open').click()");
  await js("document.querySelector('[data-arg=layout]').click()");
  for (const bend of [0, 0.3, 0.7, 1]) {
    await slide('f-theme-bend', bend);
    await js('scrollTo(0, 500)');
    await shot(`bend-${bend}`);
    const off = await js(`return [...document.querySelectorAll('#site > main .tile')].map((t) => {
      const a = t.querySelector('.pic img').getBoundingClientRect(), b = t.querySelector('.refract img')?.getBoundingClientRect();
      return b ? Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.width - b.width), Math.abs(a.height - b.height)) : 0;
    })`);
    if (Math.max(...off) > 1) throw new Error(`Bend ${bend}: copies are out of line by ${off}`);
  }
  await js("location.hash = 'shop'"); await wait(300); await js('scrollTo(0, 220)'); await shot('shop');
  await js("location.hash = 'home'"); await wait(300); await js("document.querySelector('#site > main .tile .copy').scrollIntoView({ block: 'center' })"); await shot('tiles');
} finally {
  if (base) await call('DELETE', base).catch(() => {});
  driver.kill();
}
