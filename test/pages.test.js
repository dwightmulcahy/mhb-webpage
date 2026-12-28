const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startServer } = require('./helpers');

let s;
before(async () => { s = await startServer(); });
after(() => s.stop());

test('home page renders server-side in English', async () => {
  const r = await s.req('/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.equal(r.headers.get('content-language'), 'en');
  const html = await r.text();
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/">/);
  assert.doesNotMatch(html, /<!--@\w+-->/, 'all template placeholders filled');
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld['@graph'][0]['@type'], 'Brewery');
});

test('Spanish page', async () => {
  const r = await s.req('/es');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-language'), 'es');
  const html = await r.text();
  assert.match(html, /<html lang="es">/);
  assert.match(html, /id="langBtn" href="\/" hreflang="en"/);
});

test('How It\'s Done section: eight steps, translated, drawings served', async () => {
  for (const [url, title] of [['/', 'How It’s Done'], ['/es', 'Así se Hace']]) {
    const html = await (await s.req(url)).text();
    const how = html.match(/<section class="how"[\s\S]*?<\/section>/)[0];
    assert.ok(how.includes(`>${title}</h2>`));
    assert.doesNotMatch(how, /><\/(h3|p)>|>how\./, 'every string is filled in');
    const imgs = [...how.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(imgs.length, 8);
    for (const src of imgs) {
      const r = await s.req(src);
      assert.equal(r.status, 200);
      assert.match(r.headers.get('content-type'), /image\/svg\+xml/);
    }
  }
});

test('18+ prompt: on the home page only, translated, content still in the HTML', async () => {
  for (const [url, q] of [['/', 'Are you 18 or older?'], ['/es', '¿Es mayor de 18 años?']]) {
    const html = await (await s.req(url)).text();
    assert.ok(html.includes(`<h2 id="age-h" data-i18n="age.title">${q}</h2>`));
    assert.match(html, /<dialog class="age-dlg" id="ageDlg" aria-labelledby="age-h">/, 'closed until age.js opens it');
    assert.ok(html.indexOf('/age.js') < html.indexOf('<main>'), 'opens before the page paints');
    assert.match(html, /id="taplist"|id="board"/);
  }
  for (const url of ['/board', '/privacy']) assert.doesNotMatch(await (await s.req(url)).text(), /ageDlg/);
});

test('security headers on HTML', async () => {
  const r = await s.req('/');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.equal(r.headers.get('strict-transport-security'), null, 'no HSTS over plain http');
  const https = await s.req('/', { headers: { 'X-Forwarded-Proto': 'https' } });
  assert.match(https.headers.get('strict-transport-security'), /max-age=31536000/);
});

test('CSP allows exactly the inline scripts on /admin', async () => {
  const r = await s.req('/admin');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
  const html = await r.text();
  const csp = r.headers.get('content-security-policy');
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter((m) => !/\bsrc=/.test(m[1]) && m[2]);
  assert.ok(inline.length > 0);
  for (const m of inline) {
    const h = crypto.createHash('sha256').update(m[2]).digest('base64');
    assert.ok(csp.includes(`'sha256-${h}'`), 'inline script hash in CSP');
  }
});

test('the admin version label opens What\'s new (whats-new.js)', async () => {
  const html = await (await s.req('/admin')).text();
  assert.match(html, /<span class="build" id="build" role="button" tabindex="0" aria-haspopup="dialog" data-whats-new /);
  const src = html.match(/<script src="(\/whats-new\.js\?v=\w+)" data-src="\/changelog\.json" data-key="mhb\.admin\.seenVersion" defer><\/script>/);
  assert.ok(src, 'whats-new.js is loaded with a cache-busting version');
  const js = await s.req(src[1]);
  assert.equal(js.status, 200);
  assert.match(await js.text(), /\[data-whats-new\]/);
});

test('assets get cache-busting versions and immutable caching', async () => {
  const html = await (await s.req('/')).text();
  const css = html.match(/href="(\/styles\.css\?v=\w+)"/)[1];
  const r = await s.req(css);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control'), /immutable/);
  const etag = r.headers.get('etag');
  const again = await s.req(css, { headers: { 'If-None-Match': etag } });
  assert.equal(again.status, 304);
});

test('gzip for large text responses', async () => {
  const r = await s.req('/styles.css', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(r.headers.get('content-encoding'), 'gzip');
});

test('robots, sitemap, manifest, security.txt, version', async () => {
  const robots = await (await s.req('/robots.txt')).text();
  assert.match(robots, /Disallow: \/admin/);
  assert.match(robots, /Sitemap: http:\/\/127\.0\.0\.1:\d+\/sitemap\.xml/);
  const sm = await (await s.req('/sitemap.xml')).text();
  assert.match(sm, /<loc>http:\/\/127\.0\.0\.1:\d+\/es<\/loc>/);
  assert.match(sm, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  const mf = await (await s.req('/manifest.webmanifest')).json();
  assert.equal(mf.short_name, 'Monkey Head');
  const sec = await (await s.req('/.well-known/security.txt')).text();
  assert.match(sec, /^Contact: /m);
  assert.match(sec, /^Expires: \d{4}-/m);
  const v = await (await s.req('/api/version')).json();
  assert.equal(v.version, 'dev');
});

test('path traversal is refused', async () => {
  for (const p of ['/..%2fserver.js', '/%2e%2e/server.js', '/uploads/..%2f..%2fserver.js']) {
    const r = await s.req(p);
    assert.ok([403, 404].includes(r.status), `${p} -> ${r.status}`);
    assert.doesNotMatch(await r.text(), /createServer/);
  }
});

test('non-GET on static paths is 405', async () => {
  assert.equal((await s.req('/', { method: 'POST' })).status, 405);
});

test('malformed URL is 400', async () => {
  assert.equal((await s.req('/%E0%A4%A')).status, 400);
});

test('home page: empty sections and their links are hidden; taplist headings nest under the section', async () => {
  const auth = s.auth();
  const put = (route, body) => s.req('/api/' + route, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify(body) });
  assert.equal((await put('events', { events: [] })).status, 200);
  let html = await (await s.req('/')).text();
  assert.match(html, /<section class="events" id="events" hidden/);
  assert.doesNotMatch(html, /<li><a href="#events"/, 'nav + footer links hidden');
  assert.match(html, /<li hidden><a href="#events"/);
  assert.equal((await put('events', { events: [{ title: 'Trivia', date: '2099-01-01' }] })).status, 200);
  html = await (await s.req('/')).text();
  assert.match(html, /<section class="events" id="events" aria-labelledby/);
  assert.match(html, /<li><a href="#events"/);
  const board = html.split('id="board">')[1].split('</section>\n')[0];
  assert.doesNotMatch(board, /<h2/, 'no h2 inside the taplist');
  assert.doesNotMatch(board, /ch-foot/, 'hours strip left out on the home page');
});

test('merch: bare-number prices shown as colones', async () => {
  const r = await s.req('/api/merch', { method: 'PUT', headers: { 'Content-Type': 'application/json', ...s.auth() }, body: JSON.stringify({ items: [{ name: 'Sticker', price: '1000' }, { name: 'Shirt', price: '$20' }] }) });
  assert.equal(r.status, 200);
  const html = await (await s.req('/')).text();
  assert.match(html, /₡1\.000/);
  assert.match(html, /\$20/);
});

test('"More than beer" section is editable and hides when empty', async () => {
  const put = (body) => s.req('/api/more', { method: 'PUT', headers: { 'Content-Type': 'application/json', ...s.auth() }, body: JSON.stringify(body) });
  let html = await (await s.req('/')).text();
  assert.match(html, /Fruit Ciders/, 'seeded cards render');
  assert.match(html, /<source type="image\/webp" srcset="\/img\/cas-cider\.webp\?v=\w+">/);
  assert.equal((await put({ title: 'Drinks', title_es: 'Bebidas', cards: [{ title: 'Kombucha', title_es: 'Kombucha CR', text: 'On <tap>', look: 'cocktail' }] })).status, 200);
  html = await (await s.req('/')).text();
  assert.match(html, /<h2 id="more-h">Drinks<\/h2>/);
  assert.match(html, /On &lt;tap&gt;/);
  assert.match(html, /class="glass"/);
  assert.match(await (await s.req('/es')).text(), /Bebidas[\s\S]*Kombucha CR/);
  assert.equal((await put({ cards: [{ title: 'x', image: 'https://evil/x.jpg' }] })).status, 400, 'only uploaded images');
  assert.equal((await put({ cards: [{ title: 'Beer', look: 'logo', image: '/img/cas-cider.jpg', alt: 'new pic' }, { title: 'Bar', look: 'cocktail', image: '/img/cas-cider.jpg' }] })).status, 200);
  html = await (await s.req('/')).text();
  assert.doesNotMatch(html.split('id="moreBox"')[1].split('</section>')[0], /class="(tile|glass)"/, 'uploaded photo wins over logo/cocktail');
  assert.match(html, /alt="new pic"/);
  assert.equal((await put({ cards: [] })).status, 200);
  html = await (await s.req('/')).text();
  assert.match(html, /<section class="more" id="more" hidden/);
  assert.match(html, /<li hidden><a href="#more"/);
});
