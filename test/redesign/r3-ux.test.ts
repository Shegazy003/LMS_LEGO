// LMS redesign wave R3 (product-contract v2 on PIL-322, section 9; ux-plan
// UX-116 to UX-119): the quiz cards, My results, the "well done" card and My
// account in a real browser (Chromium), in the seeded Arabic world, as سلمى and
// يوسف. One card at a time with focus on its heading, every card without
// script, choice sizes and the chosen-answer marking, neutral scores, the card's
// focus, Tab and motion, the account's space shell and language pair. Each test
// name starts with the item it proves, so each is its own CI step
// (--test-name-pattern). Screenshots go to evidence/ux/UX-<n>-<phone|tablet|desktop>.png
// (evidence only, not the gate). Made-up data only.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { ID, KHALED, MATH, SALMA, SCIENCE, YOUSSEF, lessonPage, r1aWorld, type Person, type R1aWorld } from './world.ts';
import { contrast } from '../../src/look.ts';

const UX = 'evidence/ux/';
const PHONE = { width: 375, height: 812 };
const TABLET = { width: 768, height: 1024 };
const DESKTOP = { width: 1280, height: 900 };
const QUIZ = `/s/${ID.space}/quiz/${ID.quiz}`;
/** A second open quiz of الرياضيات (test-local), for the no-script sending. */
const QUIZ2 = { id: 'r3-quiz-0002', title: 'اختبار قصير: الأعداد' };
const QUESTIONS2 = [
  { id: 'r3-q1', text: '3 + 4 = ?', answers: [{ id: 'r3-q1-a', text: '7' }, { id: 'r3-q1-b', text: '8' }], rightId: 'r3-q1-a' },
  { id: 'r3-q2', text: 'ما العدد الأكبر؟', answers: [{ id: 'r3-q2-a', text: '12' }, { id: 'r3-q2-b', text: '21' }], rightId: 'r3-q2-b' },
];

let w: R1aWorld;
let browser: Browser;
const contexts: BrowserContext[] = [];

/** A signed-in page of a person at a viewport (a fresh browser context each). */
async function as(who: Person, viewport: { width: number; height: number }, opts: { script?: boolean; reducedMotion?: 'reduce' | 'no-preference' } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport, locale: 'ar-EG', javaScriptEnabled: opts.script ?? true, reducedMotion: opts.reducedMotion ?? 'no-preference' });
  ctx.setDefaultTimeout(20_000);
  contexts.push(ctx);
  const page = await ctx.newPage();
  await page.goto(w.url + '/signin');
  await page.fill('form#signin input[name=username]', who.username);
  await page.fill('form#signin input[name=password]', who.password);
  await Promise.all([page.waitForEvent('load'), page.click('form#signin button[type=submit]')]);
  return page;
}

async function visit(page: Page, path: string): Promise<void> {
  const res = await page.goto(w.url + path);
  assert.equal(res?.status(), 200, `${path} answers 200`);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

const shot = (page: Page, name: string) => page.screenshot({ path: `${UX}${name}.png`, fullPage: true });
const hex = (rgb: string) => '#' + (rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map((n) => Math.round(Number(n)).toString(16).padStart(2, '0')).join('');
const activeId = (page: Page) => page.evaluate(() => document.activeElement?.id ?? '');
/** Sideways scroll of the page in px (what sticks out is logged as a diagnostic when it is not 0). */
async function sideways(page: Page): Promise<number> {
  const got = await page.evaluate(() => ({
    px: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    what: [...document.querySelectorAll('body *')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && (r.right > document.documentElement.clientWidth + 1 || r.left < -1) && !e.closest('.qtrack');
    }).slice(-3).map((e) => `${e.tagName.toLowerCase()}#${e.id}.${(e as HTMLElement).className}`).join('; '),
  }));
  lastWhat = got.what;
  return got.px;
}
/** What stuck out at the last sideways() check (for the assertion messages). */
let lastWhat = '';

/** The cards of the take page whose box lies inside the window sideways (what a person sees). */
const shownCards = (page: Page) => page.$$eval('.qcard', (cs) => cs.map((c, i) => {
  const r = c.getBoundingClientRect();
  return r.width > 0 && r.left >= -1 && r.right <= document.documentElement.clientWidth + 1 ? i + 1 : 0;
}).filter(Boolean));

async function follow(page: Page, selector: string): Promise<void> {
  await page.locator(selector).click();
  await page.waitForTimeout(150);
}

before(async () => {
  mkdirSync(UX, { recursive: true });
  w = await r1aWorld();
  w.run('INSERT INTO quiz (id, space_id, subject_id, title, questions_json, rev, state, created_at, removed_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?, NULL)',
    QUIZ2.id, ID.space, MATH.id, QUIZ2.title, JSON.stringify(QUESTIONS2), 'open', Date.parse('2026-09-01T08:00:00.000Z'));
  w.run('INSERT INTO exam (id, space_id, subject_id, title, exam_date, max_mark, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', 'r3-exam-full', ID.space, SCIENCE.id, 'امتحان كامل r3', '2026-11-01', 3, KHALED.id, 0);
  w.run('INSERT INTO exam_result (id, space_id, exam_id, learner_user_id, status, mark, published_at, changed_by, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', 'r3-exam-full-salma', ID.space, 'r3-exam-full', SALMA.id, 'marked', 3, Date.parse('2026-11-01T12:00:00.000Z'), KHALED.id, Date.parse('2026-11-01T12:00:00.000Z'));
  browser = await chromium.launch();
});
after(async () => {
  for (const c of contexts) await c.close().catch(() => undefined);
  await browser?.close();
  await w?.close();
});

describe('UX-116 quiz cards with and without script, focus on change', { concurrency: false }, () => {
  it('UX-116 AT-R3.2b with script at 375 px one card shows; next/previous move focus to the new card\'s heading «سؤال n من m»; the last card shows submit; leaving and coming back starts at card 1 (J8)', async () => {
    const page = await as(YOUSSEF, PHONE);
    await visit(page, QUIZ);
    assert.deepEqual(await shownCards(page), [1], 'card 1 only');
    assert.equal(await page.locator('.qcard').nth(0).locator('.qcount').innerText(), 'سؤال 1 من 3');
    // Choose an answer, then next: focus on card 2's heading, card 2 alone.
    await page.locator('.qcard').nth(0).locator('label.quiz-choice').first().click();
    await follow(page, '.qcard >> nth=0 >> a.qnext');
    assert.equal(await activeId(page), 'qh-2', 'focus on card 2\'s heading');
    assert.equal(await page.locator('#qh-2').innerText(), 'سؤال 2 من 3', 'the heading says where');
    assert.deepEqual(await shownCards(page), [2], 'card 2 only');
    assert.ok((await sideways(page)) <= 0, `the page itself does not move sideways (${lastWhat})`);
    assert.equal(await page.evaluate(() => window.scrollX), 0, 'the window is not scrolled sideways');
    await shot(page, 'UX-116-phone');
    // Previous: back to card 1, its answer still chosen.
    await follow(page, '.qcard >> nth=1 >> a.qprev');
    assert.equal(await activeId(page), 'qh-1', 'previous: focus on card 1\'s heading');
    assert.deepEqual(await shownCards(page), [1]);
    assert.equal(await page.locator('.qcard >> nth=0 >> input:checked').count(), 1, 'the answer is still chosen');
    await follow(page, '.qcard >> nth=0 >> a.qnext');
    await page.locator('.qcard').nth(1).locator('label.quiz-choice').first().click();
    await follow(page, '.qcard >> nth=1 >> a.qnext');
    assert.equal(await activeId(page), 'qh-3');
    assert.deepEqual(await shownCards(page), [3], 'card 3 only');
    const submit = page.locator('#quiz-take button[type=submit]');
    assert.equal(await submit.count(), 1, 'one submit');
    assert.equal(await page.locator('.qcard >> nth=2 >> button[type=submit]').count(), 1, 'the submit is on the last card');
    const box = await submit.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= PHONE.width + 1, 'the submit shows with the last card');
    assert.equal(await page.locator('.qcard >> nth=0 >> button, .qcard >> nth=1 >> button').count(), 0, 'no submit on the earlier cards');
    // J8: leave halfway and come back: card 1, nothing chosen, nothing stored.
    await visit(page, `/s/${ID.space}`);
    await visit(page, QUIZ);
    assert.deepEqual(await shownCards(page), [1], 'back at card 1');
    assert.equal(await page.locator('#quiz-take input:checked').count(), 0, 'no answer chosen');
    assert.equal(w.sql('SELECT COUNT(*) AS n FROM quiz_attempt WHERE learner_user_id = ?', YOUSSEF.id)[0].n, 0, 'nothing stored before submit');
    // The whole way with the keyboard's links and the browser's own check of required answers: submit with all chosen.
    for (let i = 0; i < 3; i++) {
      await page.locator('.qcard').nth(i).locator('label.quiz-choice').first().click();
      if (i < 2) await follow(page, `.qcard >> nth=${i} >> a.qnext`);
    }
    await Promise.all([page.waitForEvent('load'), submit.click()]);
    assert.match(page.url(), /\/result$/, 'sent: the result page');
    assert.equal(await page.locator('.qresult #quiz-score').count(), 1, 'the result card with the score');
    assert.equal(hex(await page.locator('#quiz-score').evaluate((e) => getComputedStyle(e).color)), hex(await page.evaluate(() => getComputedStyle(document.body).color)), 'the score in the ink colour');
    await shot(page, 'UX-116-phone-result');
  });

  it('UX-116 AT-R3.2c without script all cards show, one form, submit works', async () => {
    const page = await as(YOUSSEF, PHONE, { script: false });
    await visit(page, `/s/${ID.space}/quiz/${QUIZ2.id}`);
    assert.deepEqual(await shownCards(page), [1, 2], 'every card shows');
    assert.equal(await page.locator('form').count(), 2, 'one quiz form (and the bar\'s sign-out form)');
    assert.equal(await page.locator('a.qgo:visible').count(), 0, 'no next/previous without script');
    await page.locator('input[value="r3-q1-a"]').check();
    await page.locator('input[value="r3-q2-b"]').check();
    await shot(page, 'UX-116-phone-noscript');
    await Promise.all([page.waitForEvent('load'), page.locator('#quiz-take button[type=submit]').click()]);
    assert.match(page.url(), /\/result$/, 'sent without script');
    assert.equal(w.sql('SELECT score FROM quiz_attempt WHERE quiz_id = ? AND learner_user_id = ?', QUIZ2.id, YOUSSEF.id)[0]?.score, 2, 'stored and scored');
  });

  it('UX-116 AT-R3.2d choices ≥ 52 px; the chosen one marked by border and the native radio, not colour alone; no sideways scroll', async () => {
    w.run('DELETE FROM quiz_attempt WHERE learner_user_id = ?', YOUSSEF.id);
    for (const vp of [PHONE, TABLET, DESKTOP]) {
      const page = await as(YOUSSEF, vp);
      await visit(page, QUIZ);
      const sizes = await page.$$eval('.qcard label.quiz-choice', (ls) => ls.map((l) => l.getBoundingClientRect().height));
      assert.ok(sizes.length === 6 && sizes.every((h) => h >= 52), `${vp.width}: choices ${sizes.join(', ')} px`);
      const first = page.locator('.qcard >> nth=0 >> label.quiz-choice').first();
      const other = page.locator('.qcard >> nth=0 >> label.quiz-choice').nth(1);
      await first.click();
      const width = (l: typeof first) => l.evaluate((e) => parseFloat(getComputedStyle(e).borderTopWidth));
      assert.ok((await width(first)) > (await width(other)), `${vp.width}: the chosen answer has the thicker border`);
      const radio = await first.locator('input').evaluate((r) => ({ checked: (r as HTMLInputElement).checked, appearance: getComputedStyle(r).appearance, w: r.getBoundingClientRect().width }));
      assert.ok(radio.checked && radio.appearance !== 'none' && radio.w > 0, 'the native radio shows the choice');
      assert.ok((await sideways(page)) <= 0, `${vp.width}: no sideways scroll (${lastWhat})`);
      const c = await page.locator('#qh-1').evaluate((e) => ({ fg: getComputedStyle(e).color }));
      assert.ok(contrast(hex(c.fg), '#ffffff') >= 4.5, `${vp.width}: the heading ${hex(c.fg)} on white`);
      if (vp === DESKTOP) {
        assert.deepEqual(await shownCards(page), [1, 2, 3], 'computer: every card');
        await shot(page, 'UX-116-desktop');
      }
    }
  });
});

describe('UX-117 results cards neutral score', { concurrency: false }, () => {
  it('UX-117 AT-R3.3 newest first with the subject icon; 1 / 3 and 3 / 3 in the same computed colour and weight; no percentage, no red', async () => {
    const page = await as(SALMA, PHONE);
    await visit(page, `/s/${ID.space}/results`);
    const cards = await page.$$eval('#results li.result', (ls) => ls.map((l) => ({
      score: (l.querySelector('.score') as HTMLElement).innerText.trim(),
      colour: getComputedStyle(l.querySelector('.score')!).color,
      weight: getComputedStyle(l.querySelector('.score')!).fontWeight,
      size: parseFloat(getComputedStyle(l.querySelector('.score')!).fontSize),
      icon: Boolean(l.querySelector('.sicon svg[data-icon]')),
    })));
    assert.deepEqual(cards.map((c) => c.score), ['1 / 3', '3 / 3', '17 / 20'], 'newest first');
    assert.ok(cards.every((c) => c.icon), 'each with its subject icon');
    const low = cards[0];
    const full = cards[1];
    assert.deepEqual([low.colour, low.weight], [full.colour, full.weight], '1 / 3 and 3 / 3: the same colour and weight');
    assert.ok(cards.every((c) => c.colour === low.colour && c.weight === low.weight), 'every score the same');
    const [r, g, b] = (low.colour.match(/\d+/g) ?? []).map(Number);
    assert.ok(!(r > 150 && g < 100 && b < 100), `no red (${low.colour})`);
    const body = parseFloat(await page.evaluate(() => getComputedStyle(document.body).fontSize));
    assert.ok(low.size > body, 'the score a large figure');
    assert.ok(!/%|٪/.test(await page.innerText('main')), 'no percentage');
    assert.ok((await sideways(page)) <= 0, 'no sideways scroll');
    await shot(page, 'UX-117-phone');
    const desk = await as(SALMA, DESKTOP);
    await visit(desk, `/s/${ID.space}/results`);
    await shot(desk, 'UX-117-desktop');
  });

  it('UX-117 AT-R3.3 the cards stay readable at phone, tablet and desktop: no word broken, the name on at most two lines, its column at least 8 em', async () => {
    for (const [vp, name] of [[PHONE, 'phone'], [TABLET, 'tablet'], [DESKTOP, 'desktop']] as const) {
      const page = await as(SALMA, vp);
      await visit(page, `/s/${ID.space}/results`);
      const got = await page.$$eval('#results li.result', (ls) => ls.map((l) => {
        // A word is broken when its own box spans more than one line.
        const broken: string[] = [];
        for (const el of l.querySelectorAll('.rmain .title, .rmain .rsub')) {
          const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode()) {
            const text = n.textContent ?? '';
            for (const m of text.matchAll(/\S+/g)) {
              const range = document.createRange();
              range.setStart(n, m.index!);
              range.setEnd(n, m.index! + m[0].length);
              const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
              if (tops.size > 1) broken.push(m[0]);
            }
          }
        }
        const title = l.querySelector('.rmain .title') as HTMLElement;
        const lh = parseFloat(getComputedStyle(title).lineHeight) || parseFloat(getComputedStyle(title).fontSize) * 1.5;
        return {
          broken,
          lines: Math.round(title.getBoundingClientRect().height / lh),
          em: (l.querySelector('.rmain') as HTMLElement).getBoundingClientRect().width / parseFloat(getComputedStyle(title).fontSize),
        };
      }));
      assert.equal(got.length, 3, `${name}: three cards`);
      for (const c of got) {
        assert.deepEqual(c.broken, [], `${name}: no word broken across lines`);
        assert.ok(c.lines <= 2, `${name}: the name on ${c.lines} lines`);
        assert.ok(c.em >= 8, `${name}: the text column ${c.em.toFixed(1)} em wide`);
      }
      assert.ok((await sideways(page)) <= 0, `${name}: no sideways scroll (${lastWhat})`);
      await shot(page, `UX-117-${name}`);
    }
  });
});

describe('UX-118 well done card shown only when a chapter is finished', { concurrency: false }, () => {
  it('UX-118 AT-R3.1a/d/e the finishing press: the card with focus on its heading, Tab reaches its button then the done block; the pop ≤ 450 ms, none under reduced motion', async () => {
    const page = await as(SALMA, PHONE);
    const cell = SCIENCE.chapters[0];
    await visit(page, lessonPage(cell.lessons[1]));
    await Promise.all([page.waitForEvent('load'), page.click('#done-control button')]);
    assert.equal(await activeId(page), 'done-state', 'not finishing: focus on #done-state (UX-27)');
    assert.equal(await page.locator('#well-done-card').count(), 0, 'no card');
    await visit(page, lessonPage(cell.lessons[2]));
    await Promise.all([page.waitForEvent('load'), page.click('#done-control button')]);
    assert.match(page.url(), /#well-done$/);
    assert.equal(await activeId(page), 'well-done', 'focus on the card\'s heading');
    assert.equal(await page.locator('#well-done-card').getAttribute('role'), 'status');
    assert.equal((await page.locator('#well-done').innerText()).trim(), `أحسنت! أنهيت «${cell.title}»`);
    assert.equal((await page.locator('#well-done-go').innerText()).trim(), `ابدأ «${SCIENCE.chapters[1].title}»`);
    const anim = await page.locator('#well-done-card').evaluate((e) => ({ name: getComputedStyle(e).animationName, ms: parseFloat(getComputedStyle(e).animationDuration) * 1000 }));
    assert.ok(anim.name !== 'none' && anim.ms > 0 && anim.ms <= 450, `the pop: ${anim.name} ${anim.ms} ms`);
    await page.waitForTimeout(500);
    await shot(page, 'UX-118-phone');
    // DOM order and Tab: the card, its button, ... the done block's button.
    const order = await page.evaluate(() => Boolean(document.getElementById('well-done-card')!.compareDocumentPosition(document.getElementById('done-state')!) & Node.DOCUMENT_POSITION_FOLLOWING));
    assert.ok(order, '#done-state follows the card');
    const seen: string[] = [];
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      seen.push(await page.evaluate(() => (document.activeElement?.closest('#done-control') ? 'done-button' : document.activeElement?.id) || document.activeElement?.tagName.toLowerCase() || ''));
      if (seen.at(-1) === 'done-button') break;
    }
    assert.equal(seen[0], 'well-done-go', 'the first Tab after the heading: the card\'s button');
    assert.ok(seen.includes('done-button'), `Tab reaches the done block (${seen.join(', ')})`);
    // Reduced motion: no animation.
    const calm = await as(SALMA, PHONE, { reducedMotion: 'reduce' });
    await visit(calm, `${lessonPage(cell.lessons[2])}?marked=done`);
    assert.equal(await calm.locator('#well-done-card').evaluate((e) => getComputedStyle(e).animationName), 'none', 'reduced motion: animation none');
    // The card's button contrast.
    const go = await page.locator('#well-done-go').evaluate((e) => ({ fg: getComputedStyle(e).color, bg: getComputedStyle(e).backgroundColor }));
    assert.ok(contrast(hex(go.fg), hex(go.bg)) >= 4.5, `the button ${hex(go.fg)} on ${hex(go.bg)}`);
    const desk = await as(SALMA, DESKTOP);
    await visit(desk, `${lessonPage(MATH.chapters[0].lessons[1])}?marked=done#well-done`);
    await desk.waitForTimeout(500);
    await shot(desk, 'UX-118-desktop');
  });
});

describe('UX-119 account page and space shell', { concurrency: false }, () => {
  it('UX-119 AT-R3.4a from the bar: the space header and navigation with My account current; identity card, language pair (aria-pressed), change password, the C-7 line with the eye icon, sign out', async () => {
    const page = await as(SALMA, PHONE);
    await visit(page, `/s/${ID.space}`);
    await Promise.all([page.waitForEvent('load'), page.click('#nav-account')]);
    assert.ok(page.url().endsWith(`/account?s=${ID.space}`), 'the bar leads to My account inside the space');
    assert.equal(await page.locator('header.space-header').count(), 1, 'the space header');
    assert.equal(await page.locator('#nav-account').getAttribute('aria-current'), 'page', 'My account current');
    assert.equal(await page.locator('#account-who .av').innerText(), 'س');
    assert.deepEqual(await page.$$eval('#set-language button', (bs) => bs.map((b) => [b.getAttribute('value'), b.getAttribute('aria-pressed')])), [['ar', 'true'], ['en', 'false']]);
    for (const sel of ['#set-language button', '#change-password button', '#account-signout button']) {
      for (const h of await page.$$eval(sel, (bs) => bs.map((b) => b.getBoundingClientRect().height))) assert.ok(h >= 44, `${sel}: ${h} px`);
    }
    assert.equal(await page.locator('#guardian-sees svg[data-icon="eye"]').count(), 1, 'the C-7 line with an eye icon');
    assert.ok((await sideways(page)) <= 0, `no sideways scroll (${lastWhat})`);
    await shot(page, 'UX-119-phone');
    // The pair: English pressed, then back to Arabic, staying inside the space.
    await Promise.all([page.waitForEvent('load'), page.click('#set-language button[value=en]')]);
    assert.ok(page.url().includes(`/account?s=${ID.space}`), 'back on My account inside the space');
    assert.equal(await page.getAttribute('html', 'lang'), 'en');
    assert.equal(await page.locator('#set-language button[value=en]').getAttribute('aria-pressed'), 'true');
    await Promise.all([page.waitForEvent('load'), page.click('#set-language button[value=ar]')]);
    assert.equal(await page.getAttribute('html', 'lang'), 'ar');
    for (const vp of [{ width: 320, height: 700 }, TABLET, DESKTOP]) {
      await page.setViewportSize(vp);
      assert.ok((await sideways(page)) <= 0, `${vp.width}: no sideways scroll`);
    }
    await shot(page, 'UX-119-desktop');
  });
});
