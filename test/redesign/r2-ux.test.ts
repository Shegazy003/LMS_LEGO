// LMS redesign wave R2 (product-contract v2 on PIL-322, section 8; ux-plan
// UX-107 to UX-114): the subject page, the lesson page, the locked-lesson page
// and the light preview frame in a real browser (Chromium), in the seeded Arabic
// world, as سلمى (and نادية for the preview). Measured contrast, sizes, widths,
// the outline column and the first Tab stop. Each test name starts with the
// item it proves, so each is its own CI step (--test-name-pattern). Screenshots
// go to evidence/ux/UX-<n>-<phone|tablet|desktop>.png (evidence only, not the
// gate). Made-up data only.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { ADMIN, ID, KINDS_LESSON, MATH, SALMA, SCHOOL_COLOUR, SCIENCE, SUBJECTS, lessonPage, r1aWorld, subjectPage, type Person, type R1aWorld } from './world.ts';
import { TAGS, contrast } from '../../src/look.ts';

const UX = 'evidence/ux/';
const PHONE = { width: 375, height: 812 };
const TABLET = { width: 768, height: 1024 };
const DESKTOP = { width: 1280, height: 900 };
const WIDTHS = [320, 375, 768, 1280];
const ENGLISH = SUBJECTS[3];
const PREVIEW = (rest: string) => `/s/${ID.space}/preview${rest}?from=home`;

let w: R1aWorld;
let browser: Browser;
const contexts: BrowserContext[] = [];

/** A signed-in page of a person at a viewport (a fresh browser context each). */
async function as(who: Person, viewport: { width: number; height: number }): Promise<Page> {
  const ctx = await browser.newContext({ viewport, locale: 'ar-EG' });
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

/** The text colour of an element and the first opaque background behind it. */
async function colours(page: Page, selector: string): Promise<{ fg: string; bg: string }> {
  const got = await page.locator(selector).first().evaluate((el) => {
    let bg = 'rgb(255, 255, 255)';
    for (let e: Element | null = el; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      const a = /rgba\([^)]*,\s*([\d.]+)\)/.exec(c);
      if (c !== 'transparent' && (!a || Number(a[1]) > 0.99)) {
        bg = c;
        break;
      }
    }
    return { fg: getComputedStyle(el).color, bg };
  });
  return { fg: hex(got.fg), bg: hex(got.bg) };
}

const box = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, left: r.left, right: r.right };
});

/** Sideways scroll of the page, and what sticks out (for the message). */
async function sideways(page: Page): Promise<{ px: number; what: string }> {
  return page.evaluate(() => ({
    px: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    what: [...document.querySelectorAll('body *')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && (r.right > document.documentElement.clientWidth + 1 || r.left < -1) && !e.closest('.sr-only');
    }).slice(-3).map((e) => `${e.tagName.toLowerCase()}.${(e as HTMLElement).className}`).join('; '),
  }));
}

before(async () => {
  mkdirSync(UX, { recursive: true });
  w = await r1aWorld();
  browser = await chromium.launch();
});
after(async () => {
  for (const c of contexts) await c.close().catch(() => undefined);
  await browser?.close();
  await w?.close();
});

describe('UX-107 to UX-109, UX-114 subject page', { concurrency: false }, () => {
  it('UX-107 subject band: measured onSubject text ≥ 4.5 : 1 on the subject colour, «continue» ≥ 44 px, the bar decorative (AT-R2.1a)', async () => {
    const page = await as(SALMA, PHONE);
    await visit(page, subjectPage(MATH));
    for (const sel of ['#subject-title', '#subject-band .by', '#done-progress']) {
      const c = await colours(page, sel);
      assert.ok(contrast(c.fg, c.bg) >= 4.5, `${sel}: ${c.fg} on ${c.bg}`);
    }
    const btn = await colours(page, '#band-continue');
    assert.ok(contrast(btn.fg, btn.bg) >= 4.5, `continue: ${btn.fg} on ${btn.bg}`);
    assert.ok((await box(page, '#band-continue')).h >= 44, 'continue ≥ 44 px tall');
    assert.equal(await page.locator('#subject-band .pbar').getAttribute('aria-hidden'), 'true', 'the bar is decorative');
    await shot(page, 'UX-107-phone');
    const tablet = await as(SALMA, TABLET);
    await visit(tablet, subjectPage(MATH));
    await shot(tablet, 'UX-107-tablet');
  });

  it('UX-108 chapter cards rows icons and tags: native details, rows ≥ 44 px, tags with measured contrast (AT-R2.1b to d)', async () => {
    const page = await as(SALMA, PHONE);
    await visit(page, subjectPage(MATH));
    assert.equal(await page.locator('#outline > details.fold > summary').count(), MATH.chapters.length, 'native details cards');
    for (const a of await page.locator('#outline li.row a[data-lesson]').all()) {
      assert.ok((await a.boundingBox())!.height >= 44, 'a lesson link is ≥ 44 px tall');
    }
    for (const cls of ['today', 'due']) {
      const c = await colours(page, `#outline .tag.${cls} span`);
      assert.ok(contrast(c.fg, c.bg) >= 4.5, `tag ${cls}: ${c.fg} on ${c.bg}`);
    }
    const kinds = await page.locator(`#outline li.row:has(a[data-lesson="${KINDS_LESSON.id}"]) .kinds .ico`).count();
    assert.equal(kinds, 5, 'five kind icons on «جمع الكسور»');
    await shot(page, 'UX-108-phone');
  });

  it('UX-109 locked chapter cards short reasons: lock surface, text ≥ 4.5 : 1, the reason visible while folded (AT-R2.1e)', async () => {
    for (const [subject, ch] of [[SCIENCE, SCIENCE.chapters[1]], [MATH, MATH.chapters[2]]] as const) {
      const page = await as(SALMA, PHONE);
      await visit(page, subjectPage(subject));
      const card = `#chapter-${ch.id}`;
      // Folded by hand (a subject of three chapters or fewer opens them all).
      await page.locator(card).evaluate((d) => d.removeAttribute('open'));
      const bg = await page.locator(card).evaluate((d) => getComputedStyle(d).backgroundColor);
      assert.equal(hex(bg).toLowerCase(), TAGS.locked.bg.toLowerCase(), `${ch.title}: on the lock surface`);
      for (const sel of [`${card} .lock-reason`, `${card} .head .title`]) {
        const c = await colours(page, sel);
        assert.ok(contrast(c.fg, c.bg) >= 4.5, `${ch.title} ${sel}: ${c.fg} on ${c.bg}`);
      }
      const reason = await box(page, `${card} .lock-reasons`);
      assert.ok(reason.h > 0 && reason.w > 0, `${ch.title}: the reason shows while folded`);
      assert.ok((await page.locator(`${card} .lock-tag`).innerText()).includes('مغلق'), '«مغلق»');
      if (subject === SCIENCE) await shot(page, 'UX-109-phone');
    }
  });

  it('AT-R2.1f UX-114 subject outline column: at 1280 a 260 px sticky column precedes the chapters visually, after the quizzes in the DOM; no sideways scroll at 320/375/768/1280', async () => {
    const page = await as(SALMA, DESKTOP);
    await visit(page, subjectPage(MATH));
    const col = await box(page, '#outline-col');
    const chapters = await box(page, '#outline');
    assert.ok(Math.abs(col.w - 260) <= 1, `outline column ${col.w} px`);
    assert.ok(col.left >= chapters.right - 1, 'RTL: the column is on the start (right) side, before the chapters');
    assert.equal(await page.locator('#outline-col').evaluate((e) => getComputedStyle(e).position), 'sticky', 'sticky');
    const order = await page.evaluate(() => ['subject-band', 'announcements', 'quizzes', 'outline-col', 'outline'].map((id) => document.getElementById(id)!)
      .every((e, i, all) => i === 0 || (all[i - 1].compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)));
    assert.ok(order, 'DOM: band, announcements, quizzes, outline column, chapters (UX-72)');
    assert.equal(await page.locator('#outline-col li').count(), MATH.chapters.length, 'one entry per chapter');
    assert.equal(await page.locator('#outline-col li.locked .ico[data-icon="cal"]').count(), 1, 'the date-locked chapter with its calendar icon');
    await shot(page, 'UX-114-desktop');
    for (const width of WIDTHS) {
      const p = await as(SALMA, { width, height: 900 });
      for (const path of [subjectPage(MATH), subjectPage(SCIENCE), lessonPage(KINDS_LESSON), lessonPage(SCIENCE.chapters[1].lessons[0])]) {
        await visit(p, path);
        const s = await sideways(p);
        assert.ok(s.px <= 0, `${width} px ${path}: ${s.px} px sideways (${s.what})`);
      }
      if (width < 960) assert.equal(await p.locator('#outline-col').isVisible(), false, `${width} px: no outline column below 960 px`);
    }
  });
});

describe('UX-110 to UX-112 lesson page', { concurrency: false }, () => {
  it('UX-110 material cards per kind: each card one target ≥ 48 px with its type tile and word; the note on a start border (AT-R2.2a)', async () => {
    const page = await as(SALMA, PHONE);
    await visit(page, lessonPage(KINDS_LESSON));
    for (const kind of ['pdf', 'image', 'video_link', 'link']) {
      const link = page.locator(`#items li[data-kind="${kind}"] a.mat-link`);
      assert.equal(await link.count(), 1, `${kind}: one link`);
      const b = (await link.boundingBox())!;
      assert.ok(b.height >= 48, `${kind}: ${b.height} px tall`);
      const card = (await page.locator(`#items li[data-kind="${kind}"]`).boundingBox())!;
      assert.ok(b.width >= card.width - 2, `${kind}: the link spans the card`);
    }
    const note = await page.locator('#items li[data-kind="note"] .note').evaluate((e) => getComputedStyle(e).borderInlineStartWidth);
    assert.ok(parseFloat(note) >= 3, `the note has a start border (${note})`);
    await shot(page, 'UX-110-phone');
  });

  it('UX-111 lesson page order and strongest next: next filled ≥ 54 px full width, previous and back outlined; done block before; the last lesson\'s strong button is back (AT-R2.2b, c)', async () => {
    const page = await as(SALMA, PHONE);
    await visit(page, lessonPage(KINDS_LESSON));
    const next = await box(page, '#next-lesson');
    const nav = await box(page, '#lesson-nav');
    assert.ok(next.h >= 54, `next ${next.h} px tall`);
    assert.ok(next.w >= nav.w - 1, 'next is full width on the phone');
    const fill = (sel: string) => page.locator(sel).evaluate((e) => getComputedStyle(e).backgroundColor);
    assert.notEqual(hex(await fill('#next-lesson')), '#ffffff', 'next is filled');
    for (const sel of ['#previous-lesson', '#back-to-outline']) {
      assert.equal(hex(await fill(sel)), '#ffffff', `${sel} is outlined (white)`);
      assert.ok(parseFloat(await page.locator(sel).evaluate((e) => getComputedStyle(e).borderTopWidth)) >= 1, `${sel} has a border`);
    }
    const c = await colours(page, '#next-lesson .line1');
    assert.ok(contrast(c.fg, c.bg) >= 4.5, `next: ${c.fg} on ${c.bg}`);
    const order = await page.evaluate(() => ['items', 'done-state', 'next-lesson', 'previous-lesson', 'back-to-outline'].map((id) => document.getElementById(id)!)
      .every((e, i, all) => i === 0 || (all[i - 1].compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)));
    assert.ok(order, 'materials → done block → next → previous → back');
    await shot(page, 'UX-111-phone');
    // The done press that does not finish the chapter: focus on #done-state (UX-27), then undo.
    await Promise.all([page.waitForEvent('load'), page.click('#done-control button')]);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'done-state', 'focus lands on #done-state');
    await Promise.all([page.waitForEvent('load'), page.click('#done-control button')]);
    // The last lesson: back is the strong one.
    await visit(page, lessonPage(ENGLISH.chapters[0].lessons[1]));
    assert.ok((await box(page, '#back-to-outline')).h >= 54, 'the strong back ≥ 54 px');
    assert.notEqual(hex(await fill('#back-to-outline')), '#ffffff', 'back is filled at the last lesson');
    const desk = await as(SALMA, DESKTOP);
    await visit(desk, lessonPage(KINDS_LESSON));
    const mats = await box(desk, '.l-mats');
    const side = await box(desk, '.l-side');
    assert.ok(Math.abs(mats.y - side.y) < 40 && side.right <= mats.left + 1, 'computer: the side column beside the materials (RTL: on the left)');
    await shot(desk, 'UX-111-desktop');
  });

  it('UX-112 locked lesson page: icon disc, heading, the short reason, one button to the subject (AT-R2.2d)', async () => {
    const page = await as(SALMA, PHONE);
    await visit(page, lessonPage(SCIENCE.chapters[1].lessons[0]));
    assert.equal(await page.locator('#locked-lesson .disc .ico').getAttribute('data-icon'), 'lock', 'the lock disc');
    assert.equal(await page.locator('#locked-lesson a').count(), 1, 'one button');
    assert.ok((await box(page, '#back-to-outline, #back-to-subject')).h >= 44, 'the button ≥ 44 px');
    const c = await colours(page, '#lock-reason .lock-reason');
    assert.ok(contrast(c.fg, c.bg) >= 4.5, `reason: ${c.fg} on ${c.bg}`);
    await shot(page, 'UX-112-phone');
  });
});

describe('UX-113 preview banner light frame', { concurrency: false }, () => {
  it('UX-113 preview banner light frame: first element of main, not the school colour, no dashed frame, ≤ 64 px at 375 px, Back the first Tab stop; no bottom box (AT-R2.4a, b)', async () => {
    for (const [name, path] of [['home', PREVIEW('')], ['subject', PREVIEW(`/learn/${MATH.id}`)], ['lesson', PREVIEW(`/read/${KINDS_LESSON.id}`)]] as const) {
      const page = await as(ADMIN, PHONE);
      await visit(page, path);
      const facts = await page.evaluate(() => {
        const b = document.getElementById('preview-banner')!;
        const cs = getComputedStyle(b);
        return { first: document.querySelector('main')?.firstElementChild === b, bg: cs.backgroundColor, border: cs.borderTopStyle, h: b.getBoundingClientRect().height, end: Boolean(document.getElementById('preview-end')) };
      });
      assert.ok(facts.first, `${name}: the first element of main`);
      assert.notEqual(hex(facts.bg).toLowerCase(), SCHOOL_COLOUR.toLowerCase(), `${name}: not the school colour`);
      assert.ok(!['dashed', 'dotted'].includes(facts.border), `${name}: no dashed frame`);
      assert.ok(facts.h <= 64, `${name}: ${facts.h} px tall at 375 px`);
      assert.ok(!facts.end, `${name}: no bottom box`);
      const c = await colours(page, '#preview-line');
      assert.ok(contrast(c.fg, c.bg) >= 4.5, `${name}: banner text ${c.fg} on ${c.bg}`);
      assert.ok((await box(page, '#preview-back')).h >= 44, `${name}: the end-preview button ≥ 44 px`);
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'preview-back', `${name}: the first Tab stop`);
      if (name === 'subject') await shot(page, 'UX-113-phone');
    }
  });
});
