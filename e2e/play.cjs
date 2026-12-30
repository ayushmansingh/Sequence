// Plays real games in real browsers against the local room server.
// Needs `npm run rooms` and `npx vite preview` running, and Playwright available.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.BASE ?? 'http://localhost:4173';
const shots = process.env.SHOTS;
const NAMES = ['Asha', 'Dev', 'Mira', 'Rohan', 'Tara', 'Neel'];
const sizes = [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 820, height: 1180 }];

/** Does the next sensible click for whoever is looking at this page. */
const step = (page) => page.evaluate(() => {
  const main = document.querySelector('.act .primary');
  if (document.querySelector('.result') || !main) return 'over';
  if (document.querySelector('.mine h2')?.textContent !== 'Your turn') return 'wait';
  if (/Sending/.test(document.querySelector('.act p').textContent)) return 'wait';
  if (!main.disabled) { main.click(); return 'played'; }
  const targets = [...document.querySelectorAll('.cell.target')];
  if (targets.length) { targets[Math.floor(Math.random() * targets.length)].click(); return 'aimed'; }
  const cards = [...document.querySelectorAll('.card')];
  cards[Math.floor(Math.random() * cards.length)].click();
  return 'picked';
});
const chips = (page) => page.evaluate(() => [...document.querySelectorAll('.cell')]
  .map((c) => c.querySelector('.drop')?.getAttribute('class').match(/team\d/)[0] ?? '-').join(''));
const myTurn = async (page) => (await page.textContent('.mine h2')) === 'Your turn';
const shoot = (page, name) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : null);

async function table(browser, n, split) {
  const pages = [];
  for (let i = 0; i < n; i++) {
    const viewport = sizes[i % sizes.length];
    const context = await browser.newContext({ viewport, hasTouch: viewport.width < 900, deviceScaleFactor: shots ? 2 : 1 });
    const page = await context.newPage();
    page.on('pageerror', (e) => { console.error(e); process.exit(1); });
    pages.push(page);
  }
  await pages[0].goto(BASE);
  await shoot(pages[0], 'home');
  await pages[0].fill('#name', NAMES[0]);
  await pages[0].click('text=Start a new table');
  await pages[0].waitForSelector('.seats li');
  for (let i = 1; i < n; i++) {
    await pages[i].goto(pages[0].url());
    if (i === 1) await shoot(pages[1], 'invite-phone');
    await pages[i].fill('#name', NAMES[i]);
    await pages[i].click('text=Join table');
    await pages[i].waitForSelector('.seats li');
  }
  await pages[0].waitForFunction((k) => document.querySelectorAll('.seats li').length === k, n);
  await shoot(pages[0], 'lobby');
  await shoot(pages[1], 'lobby-phone');
  if (split) await pages[0].click(`text=${split}`);
  await pages[0].click('text=Start the game');
  await Promise.all(pages.map((p) => p.waitForSelector('.hand .card')));
  return pages;
}

async function run(pages, { until = Infinity, chaos = false } = {}) {
  let played = 0;
  let drops = 0;
  const started = Date.now();
  while (played < until) {
    assert.ok(Date.now() - started < 90_000, 'game stalled');
    const results = await Promise.all(pages.map(step));
    const n = results.filter((r) => r === 'played').length;
    played += n;
    if (results.includes('over')) break;
    if (chaos && n && Math.random() < 0.12) {
      const page = pages[Math.floor(Math.random() * pages.length)];
      drops++;
      if (drops % 2) {
        await page.context().setOffline(true);
        await page.waitForTimeout(150);
        await page.context().setOffline(false);
      } else {
        await page.reload();
        await page.waitForSelector('.hand .card');
      }
    }
    await pages[0].waitForTimeout(8);
  }
  return { played, drops };
}

/** All 100 spaces and the whole hand are on screen, with nothing spilling out. */
const checkLayout = async (page) => {
  const found = await page.evaluate(() => {
    const inside = (e) => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 20 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; };
    const cells = [...document.querySelectorAll('.cell')];
    const cards = [...document.querySelectorAll('.card')];
    const box = cells[55].getBoundingClientRect();
    return {
      cells: cells.filter(inside).length, cards: cards.length - cards.filter(inside).length,
      button: inside(document.querySelector('.act button')), sideways: document.documentElement.scrollWidth > innerWidth,
      cell: `${Math.round(box.width)}x${Math.round(box.height)}`,
    };
  });
  const size = JSON.stringify(page.viewportSize());
  assert.deepEqual({ ...found, cell: 0 }, { cells: 100, cards: 0, button: true, sideways: false, cell: 0 }, size);
  return `${size} space ${found.cell}`;
};

/** A chip must never hide which card is under it. */
const checkCards = async (page) => assert.equal(await page.evaluate(() => [...document.querySelectorAll('.cell .rank')].filter((rank) => {
  const { left, top, width, height } = rank.getBoundingClientRect();
  const hit = document.elementFromPoint(left + width / 2, top + height / 2);
  return getComputedStyle(rank).visibility === 'visible' && rank.contains(hit);
}).length), 96);

async function whoseTurn(pages) {
  for (;;) {
    for (const p of pages) if (await myTurn(p)) return p;
    await pages[0].waitForTimeout(50);
  }
}

const scenarios = {
  async full(browser) {
    const pages = await table(browser, 4);
    await run(pages, { until: 26 });
    for (const p of pages) { await checkLayout(p); await checkCards(p); }
    if (shots) {
      const mine = await whoseTurn(pages);
      for (const card of await mine.$$('.card')) {
        await card.click();
        if (await mine.$('.cell.target')) break;
      }
      await mine.waitForTimeout(500);
      for (const [i, name] of ['desktop', 'phone', 'landscape', 'tablet'].entries()) await shoot(pages[i], `game-${name}`);
    }
    const result = await run(pages, { chaos: true });
    await pages[0].waitForTimeout(400);
    for (const [i, name] of ['desktop', 'phone', 'landscape'].entries()) {
      assert.ok(!(await pages[i].isVisible('.result')), 'the winning move stays in view first');
      await shoot(pages[i], `end-${name}`);
    }
    await Promise.all(pages.map((p) => p.waitForSelector('.result')));
    const boards = await Promise.all(pages.map(chips));
    assert.equal(new Set(boards).size, 1, 'every browser shows the same board');
    const titles = await Promise.all(pages.map((p) => p.textContent('.result h2')));
    await shoot(pages[0], 'result');
    await shoot(pages[1], 'result-phone');
    await pages[1].click('text=Play again');
    await pages[0].waitForFunction(() => !document.querySelector('.result') && document.querySelectorAll('.card').length === 6);
    return { ...result, titles };
  },
  /** Six players in three teams, on the screens that are hardest to fit. */
  async layouts(browser) {
    const pages = await table(browser, 6, '3 teams of 2');
    await run(pages, { until: 8 });
    const seen = [];
    for (const [width, height] of [[320, 568], [360, 640], [375, 667], [390, 664], [412, 915], [667, 375], [932, 430], [768, 1024], [1024, 768], [1280, 640], [1920, 1080]]) {
      await pages[0].setViewportSize({ width, height });
      await pages[0].waitForTimeout(60);
      seen.push(await checkLayout(pages[0]));
      if (width === 360 || width === 1024) await shoot(pages[0], `layout-${width}`);
    }
    return seen;
  },
  /** Restarting the room server (as a deploy does) must not lose the game. */
  async serverRestart(browser) {
    const fs = require('node:fs');
    const file = `${__dirname}/../worker/index.ts`;
    const pages = await table(browser, 2);
    await run(pages, { until: 6 });
    await pages[0].waitForTimeout(200);
    const before = await chips(pages[0]);
    const source = fs.readFileSync(file, 'utf8');
    const lost = pages[0].waitForSelector('text=/Reconnecting/', { timeout: 20_000 });
    fs.writeFileSync(file, `${source}\n// reload\n`);
    try { await lost; } finally { fs.writeFileSync(file, source); }
    await pages[0].waitForSelector('.toast:not(.show)', { state: 'attached', timeout: 20_000 });
    assert.equal(await chips(pages[0]), before);
    return run(pages, { until: 6 });
  },
  /** A move made with no connection must arrive once, by itself, after it returns. */
  async offlineMove(browser) {
    const pages = await table(browser, 2);
    await run(pages, { until: 3 });
    const page = await whoseTurn(pages);
    const other = pages.find((p) => p !== page);
    while (!(await page.$('.act .primary:not([disabled])'))) await step(page);
    await page.context().setOffline(true);
    await page.waitForTimeout(300);
    await page.click('.act .primary');
    await page.waitForSelector('text=/Your move is saved/');
    await page.waitForTimeout(700);
    assert.equal(await myTurn(other), false, 'nothing arrived while offline');
    const at = Date.now();
    await page.context().setOffline(false);
    await other.waitForFunction(() => document.querySelector('.mine h2').textContent === 'Your turn');
    const recoveredInMs = Date.now() - at;
    await page.waitForTimeout(200);
    assert.equal(await chips(page), await chips(other));
    return { recoveredInMs };
  },
  /** The player to move is told, on screen, by sound and from another tab. */
  async turnAlert(browser) {
    const pages = await table(browser, 2);
    for (const page of pages) {
      await page.evaluate(() => {
        window.notes = 0;
        window.alerts = [];
        const start = OscillatorNode.prototype.start;
        OscillatorNode.prototype.start = function (...a) { window.notes++; return start.apply(this, a); };
      });
      await page.click('.title h1, .scores');
    }
    const first = await whoseTurn(pages);
    const other = pages.find((p) => p !== first);
    assert.equal(await other.title(), 'Regalia');
    const move = async (page) => { while (await myTurn(page)) { await step(page); await page.waitForTimeout(30); } };
    await move(first);
    await other.waitForSelector('.turn-banner');
    await other.waitForTimeout(300);
    await shoot(other, `turn-${other.viewportSize().width}`);
    assert.equal(await other.title(), 'Your turn!');
    assert.equal(await other.evaluate(() => window.notes), 2);
    // Taps pass through the ribbon, and it leaves by itself.
    await other.click('.cell:nth-child(45)', { timeout: 1000 });
    await other.waitForSelector('.turn-banner', { state: 'detached', timeout: 4000 });
    assert.equal(await first.$('.turn-banner'), null);

    // The other player looks at a different tab: no ribbon is wasted, an alert is sent, and the ribbon waits.
    await first.evaluate(() => {
      window.Notification = class { static permission = 'granted'; static requestPermission = async () => 'granted'; constructor(t) { window.alerts.push(t); } close() {} };
    });
    const desktop = first.viewportSize().width > 1000;
    await first.click('text=Menu');
    if (desktop) await first.click('text=/Alerts from other tabs/');
    await first.click('text=/Turn sound: on/');
    await shoot(first, 'turn-menu');
    await first.click('text=Menu');
    await first.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); });
    await move(other);
    await first.waitForFunction(() => document.querySelector('.mine h2').textContent === 'Your turn');
    assert.equal(await first.$('.turn-banner'), null);
    assert.deepEqual(await first.evaluate(() => [window.alerts, window.notes]), [desktop ? ['Your turn'] : [], 0]);
    await first.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    await first.waitForSelector('.turn-banner');
    await first.waitForTimeout(300);
    await shoot(first, `turn-${first.viewportSize().width}`);
    return { desktopAlertChecked: desktop };
  },
  /** A page from before the official layout gets a board it can draw, or is asked to refresh. */
  async oldPage(browser) {
    const page = await browser.newPage();
    await page.goto(BASE);
    return page.evaluate(async (rooms) => {
      const open = (code, hello) => new Promise((done) => {
        const ws = new WebSocket(`${rooms.replace('http', 'ws')}/rooms/${code}`);
        ws.seen = [];
        ws.onmessage = (e) => { ws.seen.push(JSON.parse(e.data)); done(ws); };
        ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', ...hello }));
      });
      const play = async (v) => {
        const { code } = await (await fetch(`${rooms}/rooms`, { method: 'POST' })).json();
        const a = await open(code, { key: 'a'.repeat(20), name: 'A', v: 2 });
        const b = await open(code, { key: 'b'.repeat(20), name: 'B', v });
        a.send(JSON.stringify({ t: 'start' }));
        await new Promise((r) => setTimeout(r, 300));
        const late = await open(code, { key: 'b'.repeat(20), name: 'B' });
        return [a.seen.at(-1).game.layout, b.seen.at(-1).game.layout, late.seen[0].code === 'outdated' ? 'outdated' : 'welcome'].join();
      };
      const result = { oldPagePresent: await play(undefined), allCurrent: await play(2) };
      if (result.oldPagePresent !== 'original,original,welcome' || result.allCurrent !== 'official,official,outdated') throw new Error(JSON.stringify(result));
      return result;
    }, process.env.ROOMS ?? 'http://localhost:8787');
  },
};

(async () => {
  const browser = await chromium.launch();
  const wanted = process.argv.slice(2);
  for (const name of wanted.length ? wanted : Object.keys(scenarios)) {
    console.log(name, JSON.stringify(await scenarios[name](browser)));
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
