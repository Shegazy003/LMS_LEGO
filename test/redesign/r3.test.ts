// LMS redesign wave R3 (product-contract v2 on PIL-322, section 9; ux-plan
// UX-116 to UX-119): the quiz pages, My results, the private "well done" card
// and My account, read from the server's HTML in the seeded Arabic world
// (test/redesign/world.ts), in process. What needs a real browser (focus,
// computed colours, sizes, one card at a time, motion) is in r3-ux.test.ts.
// Each test name starts with its criterion, so each is its own CI step.
// Made-up data only.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { measure } from './budget.ts';
import {
  ADMIN, AHMED, ID, KARIM, KHALED, MATH, OMAR, SALMA, SCIENCE, YOUSSEF,
  lessonPage, r1aWorld, subjectPage, textOf, type Person, type R1aWorld, type WorldLesson,
} from './world.ts';
import { makeLabel, type Label } from '../../src/labels.ts';
import { seedKit } from '../../src/kits/seed.ts';

const baseline = JSON.parse(readFileSync(join(import.meta.dirname, 'baseline.json'), 'utf8')) as Record<'lesson', { queries: number; htmlBytes: number }>;
const school = seedKit('school');
const T = (lang: 'ar' | 'en' = 'ar'): Label => makeLabel(lang, { ...school, languages: ['ar', 'en'] });
const QUIZ_PATH = `/s/${ID.space}/quiz/${ID.quiz}`;
/** A chapter of العلوم after «المادة وحالاتها», opening by date after today (test-local, for AT-R3.1b). */
const LATER = { chapter: 'r3-chap-later', lesson: 'r3-less-later', title: 'الطاقة r3' };
/** A third exam result for سلمى, a full mark (test-local, for AT-R3.3). */
const FULL = { exam: 'r3-exam-full', title: 'امتحان كامل r3' };

let w: R1aWorld;

async function get(who: Person, path: string, lang?: 'ar' | 'en'): Promise<string> {
  const c = await w.as(who, lang);
  const res = await c.get(path);
  assert.equal(res.status, 200, `${who.key} ${path} answers ${res.status}`);
  return res.text();
}

/** A done press (or undo) as a person: the redirect's address. */
async function press(who: Person, lesson: WorldLesson, state: 'done' | 'not-done'): Promise<string> {
  const c = await w.as(who);
  const res = await c.post(`${lessonPage(lesson)}/done`, { state });
  assert.equal(res.status, 303, `${who.key} ${state} ${lesson.title}`);
  return (res.headers.get('location') ?? '').replace(w.url, '');
}

/** The element with this id, start tag to its matching end tag (as r2.test.ts reads it; not imported, which would run its tests). */
function elementById(page: string, id: string): string | null {
  const open = new RegExp(`<([a-z0-9]+)\\b[^>]*\\sid="${id}"[^>]*>`).exec(page);
  if (!open) return null;
  const re = new RegExp(`<${open[1]}\\b[^>]*>|</${open[1]}>`, 'g');
  re.lastIndex = open.index + open[0].length;
  let depth = 1;
  for (let m = re.exec(page); m; m = re.exec(page)) {
    depth += m[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return page.slice(open.index, m.index + m[0].length);
  }
  return null;
}

const mainOf = (page: string) => /<main\b[^>]*>([\s\S]*)<\/main>/.exec(page)?.[1] ?? '';
const card = (page: string) => elementById(page, 'well-done-card');

before(async () => {
  w = await r1aWorld();
  w.run('INSERT INTO chapter (id, space_id, subject_id, title, position, due_on, opens_on, opens_hidden) VALUES (?, ?, ?, ?, 3, NULL, ?, 0)', LATER.chapter, ID.space, SCIENCE.id, LATER.title, '2026-12-15');
  w.run('INSERT INTO lesson (id, space_id, chapter_id, title, body_text, position, due_on) VALUES (?, ?, ?, ?, ?, 1, NULL)', LATER.lesson, ID.space, LATER.chapter, 'درس الطاقة', 'x');
  w.run('INSERT INTO exam (id, space_id, subject_id, title, exam_date, max_mark, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', FULL.exam, ID.space, SCIENCE.id, FULL.title, '2026-11-01', 3, KHALED.id, 0);
  w.run('INSERT INTO exam_result (id, space_id, exam_id, learner_user_id, status, mark, published_at, changed_by, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', `${FULL.exam}-salma`, ID.space, FULL.exam, SALMA.id, 'marked', 3, Date.parse('2026-11-01T12:00:00.000Z'), KHALED.id, Date.parse('2026-11-01T12:00:00.000Z'));
});
after(async () => {
  await w?.close();
});

// ------------------------------------------------------------- AT-R3.1 ----
describe('AT-R3.1 "well done", private', () => {
  const cell = SCIENCE.chapters[0];
  const matter = SCIENCE.chapters[1];

  it('AT-R3.1a UX-118 سلمى marks the last not-done lesson of «الخلية»: the next page shows the card (role=status, heading, chapter title, the subject\'s progress, «ابدأ «المادة وحالاتها»»)', async () => {
    // A press that does not finish the chapter: back to #done-state, no card (UX-27 unchanged).
    const first = await press(SALMA, cell.lessons[1], 'done');
    assert.equal(first, `${lessonPage(cell.lessons[1])}?marked=done#done-state`, 'not the last: #done-state');
    assert.equal(card(await get(SALMA, first.split('#')[0])), null, 'no card while the chapter has a lesson left');
    // The finishing press: the address focuses the card's heading.
    const last = await press(SALMA, cell.lessons[2], 'done');
    assert.equal(last, `${lessonPage(cell.lessons[2])}?marked=done&opened=1#well-done`, 'the finishing press lands on the card heading (wave 4\'s "opened" flag kept)');
    const page = await get(SALMA, last.split('#')[0]);
    const c = card(page);
    assert.ok(c, 'the card is on the page');
    assert.match(c, /^<section id="well-done-card"[^>]*role="status"/, 'a role=status region');
    const heading = /<h2 id="well-done" tabindex="-1"[^>]*>([\s\S]*?)<\/h2>/.exec(c);
    assert.ok(heading, 'its heading, focusable from the address');
    assert.equal(textOf(heading[1]), T()('wellDone', { title: cell.title }), 'wellDone with the chapter title');
    const subject = await get(SALMA, subjectPage(SCIENCE));
    const progress = textOf(elementById(subject, 'done-progress') ?? '');
    assert.ok(progress && textOf(c).includes(progress), `the subject's progress text (${progress})`);
    assert.match(c, /class="[^"]*\bpbar\b[^"]*"[^>]*aria-hidden="true"|aria-hidden="true"[^>]*class="[^"]*\bpbar\b/, 'a decorative bar');
    const go = /<a id="well-done-go"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(c);
    assert.ok(go, 'one button');
    assert.equal(textOf(go[2]), T()('startChapter', { title: matter.title }), '«ابدأ «المادة وحالاتها»»');
    assert.equal(go[1], lessonPage(matter.lessons[0]), 'it starts the next chapter\'s first lesson');
    assert.equal((c.match(/<a\b|<button\b/g) ?? []).length, 1, 'nothing else competing');
    // Reloading the same address restates the card.
    assert.ok(card(await get(SALMA, last.split('#')[0])), 'the reload shows the card again');
  });

  it('AT-R3.1b the last lesson of a chapter whose next chapter is locked: «العودة إلى «العلوم»» instead', async () => {
    // العلوم opens in order: finish «الخلية» first, so this test also runs alone (its own CI step).
    for (const l of cell.lessons.slice(1)) await press(SALMA, l, 'done');
    await press(SALMA, matter.lessons[0], 'done');
    const last = await press(SALMA, matter.lessons[1], 'done');
    assert.equal(last, `${lessonPage(matter.lessons[1])}?marked=done#well-done`);
    const c = card(await get(SALMA, last.split('#')[0]));
    assert.ok(c, 'the card');
    const go = /<a id="well-done-go"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(c!);
    assert.equal(textOf(go?.[2] ?? ''), T()('backToSubject', { title: SCIENCE.title }), `«العودة إلى «العلوم»» (${LATER.title} opens on 2026-12-15)`);
    assert.ok(go![1].startsWith(subjectPage(SCIENCE)), 'back to the subject page');
    // The same in a subject not in order: «الكسور» of الرياضيات is followed by «الهندسة», which opens by date.
    const fractions = MATH.chapters[1];
    for (const l of fractions.lessons.slice(1, -1)) await press(SALMA, l, 'done');
    const end = await press(SALMA, fractions.lessons.at(-1)!, 'done');
    const m = card(await get(SALMA, end.split('#')[0]));
    assert.equal(textOf(/<a id="well-done-go"[^>]*>([\s\S]*?)<\/a>/.exec(m ?? '')?.[1] ?? ''), T()('backToSubject', { title: MATH.title }));
  });

  it('AT-R3.1c no card: un-marking, a press that does not finish a chapter, no ?marked=, يوسف opening سلمى\'s address, every preview, every guardian page', async () => {
    const lesson = MATH.chapters[0].lessons[1];
    // سلمى's seeded marks finish «الأعداد»: the address after a press shows the card, everything else does not.
    assert.ok(card(await get(SALMA, `${lessonPage(lesson)}?marked=done`)), 'control: the card for سلمى');
    assert.equal(card(await get(SALMA, lessonPage(lesson))), null, 'without ?marked=');
    const undo = await press(SALMA, lesson, 'not-done');
    assert.equal(undo, `${lessonPage(lesson)}?marked=not-done#done-state`, 'an undo lands on #done-state');
    assert.equal(card(await get(SALMA, undo.split('#')[0])), null, 'after un-marking');
    assert.equal(card(await get(SALMA, `${lessonPage(lesson)}?marked=done`)), null, '?marked=done on a lesson no longer done');
    await press(SALMA, lesson, 'done');
    assert.ok(card(await get(SALMA, `${lessonPage(lesson)}?marked=done`)), 'marked again');
    assert.equal(card(await get(SALMA, `${lessonPage(MATH.chapters[0].lessons[1])}?marked=not-done`)), null, '?marked=not-done');
    // A press that does not finish a chapter (اللغة العربية «النحو» has two lessons, none done).
    const grammar = (await import('./world.ts')).SUBJECTS[2].chapters[0];
    const mid = await press(SALMA, grammar.lessons[0], 'done');
    assert.ok(mid.endsWith('#done-state'));
    assert.equal(card(await get(SALMA, mid.split('#')[0])), null, 'not finishing: no card');
    await press(SALMA, grammar.lessons[0], 'not-done');
    // يوسف, with no marks, opening سلمى's address.
    assert.equal(card(await get(YOUSSEF, `${lessonPage(lesson)}?marked=done`)), null, 'يوسف: his own marks decide');
    // Every preview (نادية the admin, خالد the teacher), and the owner's.
    for (const [who, lessons] of [[ADMIN, [lesson, SCIENCE.chapters[0].lessons[2]]], [KHALED, [SCIENCE.chapters[0].lessons[2]]]] as const) {
      for (const l of lessons) {
        assert.equal(card(await get(who, `/s/${ID.space}/preview/read/${l.id}?marked=done&from=home`)), null, `${who.key}: preview`);
        assert.equal(card(await get(who, `${lessonPage(l)}?marked=done`)), null, `${who.key}: the lesson as staff`);
      }
    }
    // Every guardian page of أحمد.
    for (const path of [`/s/${ID.space}/linked?marked=done`, `/s/${ID.space}/linked/${SALMA.id}?marked=done`, `/s/${ID.space}/linked/${SALMA.id}/activity?marked=done`]) {
      const page = await get(AHMED, path);
      assert.ok(!page.includes('well-done'), `${path}: no card`);
    }
  });

  it('AT-R3.1d the card sits before #done-state in the DOM (the done block stays on the page)', async () => {
    const page = mainOf(await get(SALMA, `${lessonPage(MATH.chapters[0].lessons[1])}?marked=done`));
    const at = page.indexOf('id="well-done-card"');
    assert.ok(at >= 0 && at < page.indexOf('id="done-state"'), 'card → #done-state');
    assert.ok(page.indexOf('id="done-control"') > at, 'the done control after the card');
  });

  it('AT-R3.1 S13 the lesson page with the card: queries ≤ baseline + 1, HTML ≤ baseline + 25 KB', async (t) => {
    const fresh = await r1aWorld();
    try {
      const m = await measure(fresh, `${lessonPage(MATH.chapters[0].lessons[1])}?marked=done`);
      t.diagnostic(`S13 lesson page with the card: ${m.queries} queries (baseline ${baseline.lesson.queries}, limit ${baseline.lesson.queries + 1}); HTML ${m.htmlBytes} B (baseline ${baseline.lesson.htmlBytes}, limit ${baseline.lesson.htmlBytes + 25 * 1024})`);
      assert.ok(m.queries <= baseline.lesson.queries + 1, `queries ${m.queries}`);
      assert.ok(m.htmlBytes <= baseline.lesson.htmlBytes + 25 * 1024, `HTML ${m.htmlBytes} B`);
    } finally {
      await fresh.close();
    }
  });
});

// ------------------------------------------------------------- AT-R3.2 ----
describe('AT-R3.2 quiz pages', () => {
  it('AT-R3.2 UX-116 the take page: one form, a card per question with «سؤال n من m» heading and a decorative bar, next/previous links to the next card\'s heading, submit in the last card, an all-cards fallback without script, no script element', async () => {
    const page = await get(YOUSSEF, QUIZ_PATH);
    assert.ok(!/<script\b/i.test(page), 'no script element (wave 7)');
    const main = mainOf(page);
    assert.equal((main.match(/<form\b/g) ?? []).length, 1, 'one form');
    const cards = [...main.matchAll(/<section class="qcard"[^>]*>[\s\S]*?<\/section>/g)].map((m) => m[0]);
    assert.equal(cards.length, 3, 'one card per question');
    cards.forEach((c, i) => {
      const n = i + 1;
      const h = new RegExp(`<h2 id="qh-${n}" class="qcount" tabindex="-1">([^<]*)</h2>`).exec(c);
      assert.equal(h?.[1], T()('questionOf', { n: String(n), m: '3' }), `card ${n}: its heading`);
      assert.match(c, /<span class="qbar" aria-hidden="true">/, `card ${n}: a decorative bar`);
      assert.equal((c.match(/<fieldset class="quiz-question/g) ?? []).length, 1, `card ${n}: one fieldset`);
      if (n < 3) assert.match(c, new RegExp(`<a class="qgo qnext" href="#qh-${n + 1}">`), `card ${n}: next`);
      if (n > 1) assert.match(c, new RegExp(`<a class="qgo qprev" href="#qh-${n - 1}">`), `card ${n}: previous`);
      assert.equal(/<button type="submit"/.test(c), n === 3, `card ${n}: submit only in the last`);
    });
    assert.match(page, /<noscript><style>[^<]*\.qtrack[^<]*<\/style><\/noscript>/, 'without script every card shows');
  });

  it('AT-R3.2 UX-116 the result card: a large neutral score, the way back', async () => {
    const page = await get(SALMA, `${QUIZ_PATH}/result`);
    assert.match(mainOf(page), /<div class="qcard qresult"[^>]*>[\s\S]*id="quiz-score"/, 'the score in the result card');
  });
});

// ------------------------------------------------------------- AT-R3.3 ----
describe('AT-R3.3 My results', () => {
  it('AT-R3.3 UX-117 the seeded results newest first, each with its subject icon, name, subject · date and the score as a figure; no percentage', async () => {
    const page = await get(SALMA, `/s/${ID.space}/results`);
    const items = [...mainOf(page).matchAll(/<li class="card result" data-result="([^"]+)">([\s\S]*?)<\/li>/g)];
    assert.deepEqual(items.map((m) => m[1]), [`${ID.exam2}-salma`, `${FULL.exam}-salma`, `${ID.exam1}-salma`], 'newest first');
    for (const [, id, body] of items) {
      assert.match(body, /<span class="sicon">\s*<svg[^>]*data-icon="[a-z-]+"/, `${id}: the subject icon tile`);
      assert.match(body, /<bdi class="exam">[^<]+<\/bdi>/, `${id}: the name`);
      assert.match(body, /<bdi class="subject">[^<]+<\/bdi> · <span class="muted date"/, `${id}: subject · date`);
    }
    assert.deepEqual(items.map((m) => /<span class="score" dir="auto">([^<]*)<\/span>/.exec(m[2])?.[1]), ['1 / 3', '3 / 3', '17 / 20']);
    assert.ok(!/%|٪/.test(textOf(mainOf(page))), 'no percentage');
  });
});

// ------------------------------------------------------------- AT-R3.4 ----
describe('AT-R3.4 My account', () => {
  const shell = `/account?s=${ID.space}`;

  it('AT-R3.4a UX-119 from the bar, /account?s=<space> shows the space header and the navigation with My account current', async () => {
    const home = await get(SALMA, `/s/${ID.space}`);
    assert.match(home, new RegExp(`<a id="nav-account" href="/account\\?s=${ID.space}">`), 'the bar leads to /account?s=<space>');
    const page = await get(SALMA, shell);
    assert.match(page, /<header class="space-header"/, 'the space header');
    assert.match(page, /<a id="nav-account" href="[^"]*" aria-current="page">/, 'My account current');
    assert.match(page, /<nav id="top-nav" class="nav tabbar"/, 'the learner navigation');
  });

  it('AT-R3.4a UX-119 the identity card, the language pair (aria-pressed), change password, sign out', async () => {
    const page = mainOf(await get(SALMA, shell));
    const id = elementById(page, 'account-who') ?? '';
    assert.match(id, /<span class="av" aria-hidden="true">س<\/span>/, 'the initial disc');
    assert.ok(textOf(id).includes(SALMA.display_name) && textOf(id).includes(SALMA.username), 'name and username');
    assert.ok(textOf(id).includes(T()('learner')), 'the kit learner word');
    const lang = elementById(page, 'set-language') ?? '';
    assert.match(lang, /<button type="submit" name="lang" value="ar" lang="ar" aria-pressed="true">/, 'Arabic pressed');
    assert.match(lang, /<button type="submit" name="lang" value="en" lang="en" aria-pressed="false">/, 'English not pressed');
    assert.match(page, /<form id="change-password"/, 'change password');
    assert.match(page, /<form id="account-signout" method="post" action="\/signout"><button type="submit"/, 'sign out as a button');
  });

  it('AT-R3.4b with a space the person is not an active learner member of, the page is byte-identical to /account', async () => {
    for (const [who, space] of [[SALMA, ID.otherSpace], [SALMA, 'no-such-space'], [KARIM, ID.space], [AHMED, ID.space], [ADMIN, ID.space]] as const) {
      const c = await w.as(who);
      const plain = await (await c.get('/account')).text();
      const res = await c.get(`/account?s=${space}`);
      assert.equal(res.status, 200, `${who.key} ?s=${space}`);
      assert.equal(await res.text(), plain, `${who.key} ?s=${space}: byte-identical to /account`);
    }
  });

  it('AT-R3.4c the C-7 line: shown to سلمى (linked guardian), not to a learner with no linked guardian; its second sentence only while activity is on', async () => {
    const t = T();
    const first = t('guardianSees', { yourGuardian: t('yourGuardian') });
    const second = t('guardianSeesActivity');
    const salma = textOf(mainOf(await get(SALMA, shell)));
    assert.ok(salma.includes(first) && salma.includes(second), 'سلمى: both sentences while activity is on');
    assert.match(elementById(mainOf(await get(SALMA, shell)), 'guardian-sees') ?? '', /data-icon="eye"/, 'with an eye icon');
    const omar = textOf(mainOf(await get(OMAR, `/account?s=${ID.space}`)));
    assert.ok(!omar.includes(first) && !omar.includes(second), 'عمر (no linked guardian): no line');
    assert.ok(!textOf(mainOf(await get(SALMA, '/account'))).includes(first), 'not on the plain page (no space)');
    w.run('UPDATE lesson_view_setting SET enabled = 0 WHERE space_id = ?', ID.space);
    try {
      const off = textOf(mainOf(await get(SALMA, shell)));
      assert.ok(off.includes(first) && !off.includes(second), 'activity off: the first sentence only');
    } finally {
      w.run('UPDATE lesson_view_setting SET enabled = 1 WHERE space_id = ?', ID.space);
    }
    const en = makeLabel('en', { ...school, languages: ['ar', 'en'] });
    assert.equal(en('guardianSees', { yourGuardian: en('yourGuardian') }), 'Your parent’s account shows your results and quiz scores, not your done marks.'.replace('’', '\''));
  });
});
