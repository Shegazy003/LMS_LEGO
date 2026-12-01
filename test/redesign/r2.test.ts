// LMS redesign wave R2 (product-contract v2 on PIL-322, section 8; ux-plan
// UX-107 to UX-114): the subject page, the lesson page, the locked-lesson page
// and the light preview frame, read from the server's HTML in the seeded Arabic
// world (test/redesign/world.ts), in process. What needs a real browser
// (measured contrast, sizes, widths, Tab order) is in r2-ux.test.ts. Each test
// name starts with its criterion, so each is its own CI step. Made-up data only.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { measure, PAGES } from './budget.ts';
import {
  ADMIN, HERO_LESSON, ID, KHALED, KINDS_LESSON, MATH, MONA, OWNER, SALMA, SCIENCE, SUBJECTS, YOUSSEF,
  lessonPage, r1aWorld, subjectPage, textOf, type R1aWorld, type Person,
} from './world.ts';
import { makeLabel, type Label } from '../../src/labels.ts';
import { seedKit } from '../../src/kits/seed.ts';
import { contrast, lookOf, subjectColours } from '../../src/look.ts';
import { showDate } from '../../src/format.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const baseline = JSON.parse(readFileSync(join(import.meta.dirname, 'baseline.json'), 'utf8')) as Record<'subject' | 'lesson', { queries: number; htmlBytes: number }>;
const TODAY = '2026-11-27';
const ENGLISH = SUBJECTS[3];
const KIND_WORD = { pdf: 'kindPdf', image: 'kindImage', video_link: 'kindVideo', link: 'kindLink', note: 'kindNote' } as const;
const KIND_ICON = { pdf: 'pdf', image: 'image', video_link: 'play', link: 'link', note: 'note' } as const;
/** A hidden chapter of الرياضيات not open yet (test-local), and two more materials (one removed). */
const HIDDEN = { chapter: 'r2-chap-hidden', lesson: 'r2-less-hidden', title: 'وحدة مخفية r2' };
const TWO_KINDS = MATH.chapters[1].lessons[0];

let w: R1aWorld;
const school = seedKit('school');
const T = (lang: 'ar' | 'en' = 'ar', kit = school): Label => makeLabel(lang, { ...kit, languages: ['ar', 'en'] });

async function get(who: Person, path: string, lang?: 'ar' | 'en'): Promise<string> {
  const c = await w.as(who, lang);
  const res = await c.get(path);
  assert.equal(res.status, 200, `${who.key} ${path} answers ${res.status}`);
  return res.text();
}

/** The element with this id, start tag to its matching end tag (as r1b.test.ts reads it). */
export function elementById(page: string, id: string): string | null {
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

/** The inside of <main>. */
const mainOf = (page: string) => /<main\b[^>]*>([\s\S]*)<\/main>/.exec(page)?.[1] ?? '';
/** One chapter card of the outline. */
const chapterOf = (page: string, chapterId: string) => {
  const card = elementById(page, `chapter-${chapterId}`);
  assert.ok(card, `the card of ${chapterId}`);
  return card;
};
const summaryOf = (card: string) => /<summary>([\s\S]*?)<\/summary>/.exec(card)?.[1] ?? '';
/** The row of a lesson inside a card (its <li>). */
const rowOf = (card: string, lessonId: string) => {
  const m = new RegExp(`<li\\b[^>]*>(?:(?!<li\\b)[\\s\\S])*?data-lesson="${lessonId}"[\\s\\S]*?</li>`).exec(card);
  assert.ok(m, `the row of ${lessonId}`);
  return m[0];
};
const iconsIn = (fragment: string) => [...fragment.matchAll(/<svg[^>]*data-icon="([a-z-]+)"/g)].map((m) => m[1]);
/** The span with this class, start to its matching end tag. */
function elementSpan(fragment: string, cls: string): string {
  const open = new RegExp(`<span class="${cls}(?: [^"]*)?"[^>]*>`).exec(fragment);
  if (!open) return '';
  const re = /<span\b[^>]*>|<\/span>/g;
  re.lastIndex = open.index + open[0].length;
  let depth = 1;
  for (let m = re.exec(fragment); m; m = re.exec(fragment)) {
    depth += m[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return fragment.slice(open.index, m.index + m[0].length);
  }
  return '';
}
const reasonText = (fragment: string) => textOf(elementSpan(fragment, 'lock-reasons'));

before(async () => {
  w = await r1aWorld();
  // Test-local: a hidden chapter (not open yet, hidden) with a lesson, and materials on «مقدمة في الكسور»: a PDF, a note and a removed video link.
  w.run('INSERT INTO chapter (id, space_id, subject_id, title, position, due_on, opens_on, opens_hidden) VALUES (?, ?, ?, ?, 9, NULL, ?, 1)', HIDDEN.chapter, ID.space, MATH.id, HIDDEN.title, '2026-12-30');
  w.run('INSERT INTO lesson (id, space_id, chapter_id, title, body_text, position, due_on) VALUES (?, ?, ?, ?, ?, 1, NULL)', HIDDEN.lesson, ID.space, HIDDEN.chapter, 'درس مخفي', 'x');
  const mat = (id: string, kind: string, removed: string | null) => w.run(
    'INSERT INTO material (id, space_id, lesson_id, kind, title, storage_key, url, note_text, position, removed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id, ID.space, TWO_KINDS.id, kind, `مادة ${kind}`, kind === 'pdf' ? `spaces/${ID.space}/files/r2-none` : null, kind === 'video_link' ? 'https://video.example.org/x' : null, kind === 'note' ? 'نص' : null, 1, removed,
  );
  mat('r2-mat-1', 'pdf', null);
  mat('r2-mat-2', 'note', null);
  mat('r2-mat-3', 'video_link', '2026-11-20T00:00:00.000Z');
});
after(async () => {
  await w?.close();
});

// ------------------------------------------------------------- AT-R2.1 ----
describe('AT-R2.1 subject page', () => {
  it('AT-R2.1a UX-107 DOM order band → announcements → quizzes → outline; the band on the subject colour (onSubject ≥ 4.5 : 1) with icon, name, teacher, progress text, decorative bar and «continue»', async () => {
    const page = await get(SALMA, subjectPage(MATH));
    const main = mainOf(page);
    const at = (id: string) => main.indexOf(`id="${id}"`);
    for (const id of ['subject-band', 'announcements', 'quizzes', 'outline']) assert.ok(at(id) >= 0, `#${id} is on the page`);
    assert.ok(at('subject-band') < at('announcements') && at('announcements') < at('quizzes') && at('quizzes') < at('outline'), 'UX-72 order');
    const band = elementById(page, 'subject-band')!;
    const pair = subjectColours(lookOf(MATH.id, null, null).colour.hex);
    // The colour pairs sit on the page wrapper the band opens (the band, chapter bars and accents read them).
    const vars = /<div class="s-page" style="([^"]*)"><section id="subject-band"/.exec(page)?.[1] ?? '';
    assert.match(vars, new RegExp(`--subj:${pair.subject};--on-subj:${pair.onSubject}`, 'i'), 'the band is on the subject colour with onSubject text');
    assert.ok(contrast(pair.onSubject, pair.subject) >= 4.5, `onSubject ${pair.onSubject} on ${pair.subject}`);
    assert.deepEqual(iconsIn(/<span class="sicon">[\s\S]*?<\/span>/.exec(band)?.[0] ?? '').length, 1, 'one subject icon tile');
    assert.match(band, /<h1 id="subject-title" dir="auto">الرياضيات<\/h1>/, 'the name as h1');
    assert.match(textOf(band), /منى سالم/, 'the teacher');
    const progress = elementById(band, 'done-progress');
    assert.ok(progress, 'the progress text');
    assert.match(textOf(progress), /3 من 8/, 'progress text «3 من 8»');
    assert.match(band, /<span class="pbar" aria-hidden="true">/, 'a decorative bar');
    const go = elementById(band, 'band-continue');
    assert.ok(go, 'the continue button');
    assert.match(go, new RegExp(`href="/s/${ID.space}/read/${HERO_LESSON.id}"`), 'continue leads to the first open lesson not done');
    assert.ok(!/%/.test(textOf(band)), 'no percentage (non-goal)');
  });

  it('AT-R2.1b UX-108 chapter cards in order, each with «n من m» and an aria-hidden bar; a hidden chapter is absent', async () => {
    const page = await get(SALMA, subjectPage(MATH));
    const ids = [...mainOf(page).matchAll(/<details class="card fold[^"]*" id="chapter-([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids, MATH.chapters.map((c) => c.id), 'the chapters in order, the hidden one absent');
    assert.ok(!page.includes(HIDDEN.title) && !page.includes(HIDDEN.lesson), 'nothing of the hidden chapter');
    const want = [[2, 2], [1, 4], [0, 2]];
    MATH.chapters.forEach((ch, i) => {
      const s = summaryOf(chapterOf(page, ch.id));
      assert.match(textOf(s), new RegExp(`${want[i][0]} من ${want[i][1]}`), `${ch.title}: «${want[i][0]} من ${want[i][1]}»`);
      assert.match(s, /<span class="pbar" aria-hidden="true">/, `${ch.title}: a decorative bar`);
    });
  });

  it('AT-R2.1c UX-108 rows: tick with words (done) or aria-hidden ring; one icon per material kind present, exactly the lesson kinds, with a hidden list of kind words', async () => {
    const page = await get(SALMA, subjectPage(MATH));
    const t = T();
    for (const ch of MATH.chapters.slice(0, 2)) {
      const card = chapterOf(page, ch.id);
      for (const l of ch.lessons) {
        const row = rowOf(card, l.id);
        if (l.done) {
          assert.match(row, /<span class="tick" data-done="lesson">/, `${l.title}: a tick`);
          assert.ok(textOf(elementSpan(row, 'tick')).includes(t('doneTag')), `${l.title}: the tick has its words`);
          assert.ok(!row.includes('class="ring0"'), `${l.title}: no ring`);
        } else {
          assert.match(row, /<span class="ring0" aria-hidden="true"><\/span>/, `${l.title}: an empty decorative ring`);
          assert.ok(!row.includes('data-done='), `${l.title}: no tick`);
        }
      }
    }
    const kinds = (lessonId: string) => {
      const row = rowOf(chapterOf(page, MATH.chapters[1].id), lessonId);
      const k = elementSpan(row, 'kinds');
      return { icons: iconsIn(k), words: textOf(elementSpan(k, 'sr-only')) };
    };
    const five = kinds(KINDS_LESSON.id);
    assert.deepEqual(five.icons, ['pdf', 'image', 'play', 'link', 'note'], 'the five kinds of «جمع الكسور», one icon each');
    for (const k of Object.values(KIND_WORD)) assert.ok(five.words.includes(t(k)), `hidden word ${t(k)}`);
    const two = kinds(TWO_KINDS.id);
    assert.deepEqual(two.icons, ['pdf', 'note'], 'PDF and note on «مقدمة في الكسور» (the removed video link does not count)');
    assert.ok(!two.words.includes(t('kindVideo')), 'no word for the removed kind');
    const none = rowOf(chapterOf(page, MATH.chapters[1].id), MATH.chapters[1].lessons[3].id);
    assert.ok(!none.includes('class="kinds"'), 'a lesson with no material has no kind icons');
  });

  it('AT-R2.1d S6 due tags on the outline: late, today and due by the seeded dates', async () => {
    const t = T();
    const math = await get(SALMA, subjectPage(MATH));
    const tagOf = (row: string) => /<span class="tag (late|today|due)[^"]*">/.exec(row)?.[1] ?? '';
    const fractions = chapterOf(math, MATH.chapters[1].id);
    const today = rowOf(fractions, MATH.chapters[1].lessons[1].id);
    assert.equal(tagOf(today), 'today', 'due today');
    assert.ok(textOf(today).includes(t('tagToday')), '«الموعد اليوم»');
    const tomorrow = rowOf(fractions, MATH.chapters[1].lessons[2].id);
    assert.equal(tagOf(tomorrow), 'due', 'due tomorrow');
    const science = await get(SALMA, subjectPage(SCIENCE));
    const late = rowOf(chapterOf(science, SCIENCE.chapters[0].id), SCIENCE.chapters[0].lessons[1].id);
    assert.equal(tagOf(late), 'late', 'late (25 Nov, not done)');
    assert.ok(textOf(late).includes(`فات الموعد · ${showDate('2026-11-25', 'ar', TODAY)}`), '«فات الموعد · 25 نوفمبر»');
    for (const row of [today, tomorrow, late]) {
      assert.equal(iconsIn(elementSpan(row, `tag ${tagOf(row)}`)).length, 1, 'the tag has its icon');
      assert.match(elementSpan(row, `tag ${tagOf(row)}`), /<svg[^>]*aria-hidden="true"/, 'the icon is aria-hidden');
    }
    const arabic = await get(SALMA, subjectPage(SUBJECTS[2]));
    const reading = summaryOf(chapterOf(arabic, SUBJECTS[2].chapters[1].id));
    assert.equal(tagOf(reading), 'due', 'a chapter due on 2 Dec: due');
    assert.ok(textOf(reading).includes(showDate('2026-12-02', 'ar', TODAY)), 'its date');
  });

  it('AT-R2.1e UX-109 the order-locked and the date-locked chapter: lock surface, lock / calendar icon, «مغلق», the short reason in the folded summary, no link into a locked lesson', async () => {
    const t = T();
    const science = await get(SALMA, subjectPage(SCIENCE));
    const math = await get(SALMA, subjectPage(MATH));
    const cases = [
      { page: science, ch: SCIENCE.chapters[1], icon: 'lock', reason: t('lockOrderShort', { title: SCIENCE.chapters[0].title, count: t('lockedCount', { n: '2' }) }) },
      { page: math, ch: MATH.chapters[2], icon: 'cal', reason: t('lockDateShort', { date: showDate('2026-12-10', 'ar', TODAY) }) },
    ];
    for (const c of cases) {
      const card = chapterOf(c.page, c.ch.id);
      assert.match(card, /^<details class="card fold locked"[^>]* data-locked/, `${c.ch.title}: a locked card`);
      const s = summaryOf(card);
      assert.equal(iconsIn(elementSpan(s, 'lock-ico'))[0], c.icon, `${c.ch.title}: the ${c.icon} icon`);
      assert.ok(textOf(elementSpan(s, 'lock-tag')).includes('مغلق'), `${c.ch.title}: «مغلق» tag`);
      assert.equal(reasonText(s), c.reason, `${c.ch.title}: the short reason inside the summary (visible folded)`);
      for (const l of c.ch.lessons) assert.ok(!c.page.includes(`/read/${l.id}"`), `${l.title}: no link into a locked lesson`);
    }
  });

  it('AT-R2.1g D1 queries ≤ baseline + 1 and HTML ≤ baseline + 25 KB (S13)', async (t) => {
    const fresh = await r1aWorld();
    try {
      const m = await measure(fresh, PAGES.subject);
      t.diagnostic(`S13 subject page: ${m.queries} queries (baseline ${baseline.subject.queries}, limit ${baseline.subject.queries + 1}); HTML ${m.htmlBytes} B (baseline ${baseline.subject.htmlBytes}, limit ${baseline.subject.htmlBytes + 25 * 1024})`);
      assert.ok(m.queries <= baseline.subject.queries + 1, `queries ${m.queries} (baseline ${baseline.subject.queries})`);
      assert.ok(m.htmlBytes <= baseline.subject.htmlBytes + 25 * 1024, `HTML ${m.htmlBytes} B (baseline ${baseline.subject.htmlBytes})`);
    } finally {
      await fresh.close();
    }
  });
});

// ------------------------------------------------------------- AT-R2.2 ----
describe('AT-R2.2 lesson page', () => {
  it('AT-R2.2a UX-110 one card per material: type icon and type word; each one link (the note a text block)', async () => {
    const t = T();
    const page = await get(SALMA, lessonPage(KINDS_LESSON));
    const items = elementById(page, 'items')!;
    const cards = [...items.matchAll(/<li class="card mat[^"]*" data-kind="([a-z_]+)"[\s\S]*?<\/li>/g)];
    assert.deepEqual(cards.map((m) => m[1]), ['pdf', 'image', 'video_link', 'link', 'note'], 'five cards in order');
    for (const [card, kind] of cards.map((m) => [m[0], m[1] as keyof typeof KIND_WORD] as const)) {
      assert.equal(iconsIn(elementSpan(card, 'mtile'))[0], KIND_ICON[kind], `${kind}: its type icon`);
      assert.ok(textOf(card).includes(t(KIND_WORD[kind])), `${kind}: its type word`);
      const links = [...card.matchAll(/<a\b/g)].length;
      if (kind === 'note') assert.equal(links, 0, 'the note is a text block');
      else {
        assert.equal(links, 1, `${kind}: one link`);
        assert.match(card, /<a class="mat-link/, `${kind}: the card's link`);
      }
    }
    assert.match(cards[2][0], /target="_blank" rel="noopener noreferrer"/, 'the video opens its link as today');
    assert.match(cards[2][0], /class="mat-link open play"/, 'the video is a play card');
  });

  it('AT-R2.2b UX-27 the done toggle works as today and returns to #done-state', async () => {
    const c = await w.as(SALMA);
    const res = await c.post(`/s/${ID.space}/read/${KINDS_LESSON.id}/done`, { state: 'done' });
    assert.ok([302, 303].includes(res.status), `a redirect (${res.status})`);
    assert.match(res.headers.get('location') ?? '', /marked=done#done-state$/, 'back to the done block');
    const page = await (await c.get(`/s/${ID.space}/read/${KINDS_LESSON.id}?marked=done`)).text();
    assert.ok(elementById(page, 'done-status'), 'the status line');
    const undo = await c.post(`/s/${ID.space}/read/${KINDS_LESSON.id}/done`, { state: 'not-done' });
    assert.match(undo.headers.get('location') ?? '', /marked=not-done#done-state$/, 'undo as today');
  });

  it('AT-R2.2c UX-111 "next lesson" the only filled button; previous and «العودة إلى «…»» outlined; at the last lesson «العودة إلى «…»» is the strong one, once', async () => {
    const page = await get(SALMA, lessonPage(KINDS_LESSON));
    const nav = elementById(page, 'lesson-nav')!;
    // The filled style: `btn-strong`, or main's own `go next` (kept as is: wave 3a AT-2.2 reads that exact class).
    const strong = [...nav.matchAll(/<a\b[^>]*class="(?:go next|[^"]*\bbtn-strong\b[^"]*)"[^>]*>/g)];
    assert.equal(strong.length, 1, 'one filled button');
    assert.match(strong[0][0], /id="next-lesson"/, 'it is "next lesson"');
    assert.match(nav, /<a id="previous-lesson" class="go prev"/, 'previous is outlined (main\'s `go prev`, styled as `btn-quiet`)');
    const back = elementById(nav, 'back-to-outline')!;
    assert.match(back, /class="[^"]*\bbtn-quiet\b/, 'back is outlined');
    assert.equal(textOf(back), 'العودة إلى «الرياضيات»', '«العودة إلى «الرياضيات»»');
    const order = ['next-lesson', 'previous-lesson', 'back-to-outline'].map((id) => nav.indexOf(`id="${id}"`));
    assert.deepEqual([...order].sort((a, b) => a - b), order, 'next, previous, back');
    const last = await get(SALMA, lessonPage(ENGLISH.chapters[0].lessons[1]));
    const lastNav = elementById(last, 'lesson-nav')!;
    const lastStrong = [...lastNav.matchAll(/<a\b[^>]*class="(?:go next|[^"]*\bbtn-strong\b[^"]*)"[^>]*>/g)];
    assert.equal(lastStrong.length, 1, 'one filled button at the last lesson');
    assert.match(lastStrong[0][0], /id="back-to-outline"/, 'the strong one is back to the subject');
    assert.equal([...textOf(lastNav).matchAll(/«اللغة الإنجليزية»/g)].length, 1, 'no duplicate back button');
    assert.ok(!lastNav.includes('id="next-lesson"'), 'no next at the last lesson');
  });

  it('AT-R2.2d UX-112 a locked lesson by its address: lock or calendar disc, the outline short reason (string-equal), one button to the subject', async () => {
    const science = await get(SALMA, subjectPage(SCIENCE));
    const math = await get(SALMA, subjectPage(MATH));
    for (const [outline, ch, iconName, subject] of [[science, SCIENCE.chapters[1], 'lock', SCIENCE], [math, MATH.chapters[2], 'cal', MATH]] as const) {
      const page = await get(SALMA, lessonPage(ch.lessons[0]));
      const locked = elementById(page, 'locked-lesson');
      assert.ok(locked, `${ch.title}: the locked page`);
      assert.equal(iconsIn(elementSpan(locked, 'disc'))[0], iconName, `${ch.title}: the ${iconName} disc`);
      assert.equal(reasonText(locked), reasonText(summaryOf(chapterOf(outline, ch.id))), `${ch.title}: the same short reason as the outline`);
      const buttons = [...locked.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]);
      assert.equal(buttons.length, 1, `${ch.title}: one button (${buttons.join(' ')})`);
      assert.match(buttons[0], new RegExp(`id="back-to-(?:outline|subject)"[^>]*href="/s/${ID.space}/learn/${subject.id}`), 'to the subject page');
      assert.ok(!page.includes('id="items"') && !page.includes('id="done-state"'), 'nothing of the lesson');
    }
  });

  it('AT-R2.2e D1 queries ≤ baseline + 1 and HTML ≤ baseline + 25 KB (S13)', async (t) => {
    const fresh = await r1aWorld();
    try {
      const m = await measure(fresh, PAGES.lesson);
      t.diagnostic(`S13 lesson page: ${m.queries} queries (baseline ${baseline.lesson.queries}, limit ${baseline.lesson.queries + 1}); HTML ${m.htmlBytes} B (baseline ${baseline.lesson.htmlBytes}, limit ${baseline.lesson.htmlBytes + 25 * 1024})`);
      assert.ok(m.queries <= baseline.lesson.queries + 1, `queries ${m.queries} (baseline ${baseline.lesson.queries})`);
      assert.ok(m.htmlBytes <= baseline.lesson.htmlBytes + 25 * 1024, `HTML ${m.htmlBytes} B (baseline ${baseline.lesson.htmlBytes})`);
    } finally {
      await fresh.close();
    }
  });
});

// ------------------------------------------------------------- AT-R2.3 ----
describe('AT-R2.3 short lock texts, same facts', () => {
  it('AT-R2.3 every kit × language: outline and locked page say the same short text (blocking title + count 1, 2, 3; or the date); no old sentence; date line before order line', async () => {
    const fresh = await r1aWorld();
    try {
      const cell = SCIENCE.chapters[0];
      const states = SCIENCE.chapters[1];
      const marks = (ids: string[]) => {
        fresh.run('DELETE FROM done_mark WHERE learner_user_id = ? AND lesson_id IN (?, ?, ?)', SALMA.id, ...cell.lessons.map((l) => l.id));
        for (const id of ids) fresh.run('INSERT INTO done_mark (space_id, learner_user_id, lesson_id, marked_at) VALUES (?, ?, ?, ?)', ID.space, SALMA.id, id, Date.parse('2026-11-26T10:00:00.000Z'));
      };
      const read = async (lang: 'ar' | 'en', path: string, chapterId?: string) => {
        const c = await fresh.as(SALMA, lang);
        const page = await (await c.get(path)).text();
        return chapterId ? summaryOf(chapterOf(page, chapterId)) : elementById(page, 'locked-lesson') ?? '';
      };
      for (const kind of ['school', 'company', 'university'] as const) {
        const kit = { ...seedKit(kind), languages: ['ar', 'en'] as ('ar' | 'en')[] };
        kit.theme.primaryColor = '#e9a020';
        fresh.run('UPDATE kit SET json = ? WHERE id = ?', JSON.stringify(kit), ID.kit);
        for (const lang of ['ar', 'en'] as const) {
          const t = makeLabel(lang, kit);
          for (const [done, left] of [[[cell.lessons[0].id, cell.lessons[1].id], 1], [[cell.lessons[0].id], 2], [[], 3]] as const) {
            marks([...done]);
            const count = left === 1 ? t('lockedCountOne', { lesson: t('lesson').toLocaleLowerCase(lang) }) : t('lockedCount', { n: String(left) });
            const want = t('lockOrderShort', { title: cell.title, count });
            // The full sentences of waves 4 and 8 for this case (the first words of the old order sentence, and the dotted date sentence).
            const old = [t('lockedReason', { chapter: t('chapter'), title: cell.title, count }), t('lockedLater', { count }), t('lockedReason', { chapter: t('chapter'), title: '', count: '' }).split(t('chapter'))[0] + t('chapter')];
            const outline = await read(lang, subjectPage(SCIENCE), states.id);
            const locked = await read(lang, lessonPage(states.lessons[0]));
            assert.equal(reasonText(outline), want, `${kind} ${lang} ${left} left: outline`);
            assert.equal(reasonText(locked), want, `${kind} ${lang} ${left} left: locked page`);
            for (const o of old) assert.ok(!textOf(outline).includes(o) && !textOf(locked).includes(o), `${kind} ${lang}: no old sentence (${o})`);
          }
          const date = t('lockDateShort', { date: showDate('2026-12-10', lang, TODAY) });
          assert.equal(reasonText(await read(lang, subjectPage(MATH), MATH.chapters[2].id)), date, `${kind} ${lang}: date line (outline)`);
          assert.equal(reasonText(await read(lang, lessonPage(MATH.chapters[2].lessons[0]))), date, `${kind} ${lang}: date line (locked page)`);
          // Both: the date line first, then the order line.
          fresh.run('UPDATE chapter SET opens_on = ? WHERE id = ?', '2026-12-20', states.id);
          marks([cell.lessons[0].id]);
          const both = [t('lockDateShort', { date: showDate('2026-12-20', lang, TODAY) }), t('lockOrderShort', { title: cell.title, count: t('lockedCount', { n: '2' }) })];
          const lines = (f: string) => [...elementSpan(f, 'lock-reasons').matchAll(/<span class="lock-reason"[^>]*>([\s\S]*?)<\/span>(?=\s*(?:<span class="lock-reason"|<\/span>))/g)].map((m) => textOf(m[1]));
          assert.deepEqual(lines(await read(lang, subjectPage(SCIENCE), states.id)), both, `${kind} ${lang}: date line before order line (outline)`);
          assert.deepEqual(lines(await read(lang, lessonPage(states.lessons[0]))), both, `${kind} ${lang}: date line before order line (locked page)`);
          fresh.run('UPDATE chapter SET opens_on = NULL WHERE id = ?', states.id);
        }
      }
    } finally {
      await fresh.close();
    }
  });
});

// ------------------------------------------------------------- AT-R2.4 ----
describe('AT-R2.4 light preview frame', () => {
  const pv = (rest: string) => `/s/${ID.space}/preview${rest}${rest.includes('?') ? '&' : '?'}from=home`;
  const pages = (): [Person, string, string][] => [
    [ADMIN, 'admin home', pv('')], [ADMIN, 'admin subject', pv(`/learn/${MATH.id}`)], [ADMIN, 'admin lesson', pv(`/read/${KINDS_LESSON.id}`)],
    [MONA, 'teacher home', pv('')], [MONA, 'teacher subject', pv(`/learn/${MATH.id}`)], [MONA, 'teacher lesson', pv(`/read/${KINDS_LESSON.id}`)],
    [KHALED, 'teacher locked lesson', pv(`/read/${SCIENCE.chapters[1].lessons[0].id}`)],
    [OWNER, 'owner home', `/owner/spaces/${ID.space}/preview`],
  ];

  it('AT-R2.4a UX-113 the banner is the first element of main, «معاينة: صفحة <learner>», its end-preview button the first Tab stop', async () => {
    const t = T();
    for (const [who, name, path] of pages()) {
      const page = await get(who, path);
      const main = mainOf(page);
      assert.match(main, /^<section id="preview-banner"/, `${name}: the banner opens main`);
      const banner = elementById(page, 'preview-banner')!;
      assert.equal(textOf(elementById(banner, 'preview-line') ?? ''), t('previewFrameLine', { learner: t('learner') }), `${name}: «معاينة: صفحة طالب»`);
      assert.equal(iconsIn(banner)[0], 'eye', `${name}: the eye icon`);
      assert.match(banner, /<a id="preview-back" class="[^"]*" href="[^"]+" tabindex="1">/, `${name}: the end-preview button, first Tab stop`);
      assert.deepEqual([...page.matchAll(/tabindex="([1-9]\d*)"/g)].map((m) => m[1]), ['1'], `${name}: no other positive tabindex`);
      assert.ok(!page.includes('style="background:var(--brand)') && !/preview-banner\{[^}]*var\(--brand\)/.test(page), `${name}: not the school colour`);
    }
  });

  it('AT-R2.4b UX-113 no dashed frame and no bottom box', async () => {
    for (const [who, name, path] of pages()) {
      const page = await get(who, path);
      assert.ok(!page.includes('id="preview-end"') && !page.includes('id="preview-back-end"'), `${name}: no bottom box`);
      const css = /\.preview-banner\{[^}]*\}/.exec(page)?.[0] ?? '';
      assert.ok(css && !/dashed|dotted/.test(css), `${name}: no dashed frame (${css})`);
    }
  });

  it('AT-R2.4c UX-31 no tick, ring, bar, progress text or "well done"; the quiz block equals the learner\'s', async () => {
    for (const [who, name, path] of pages()) {
      const main = mainOf(await get(who, path));
      for (const [what, re] of [['tick', /data-done=/], ['ring', /class="ring0"|<svg[^>]*class="ring/], ['bar', /class="pbar"/], ['progress text', /id="done-progress"|class="[^"]*done-count/], ['well done', /أحسنت|Well done/]] as const) {
        assert.ok(!re.test(main), `${name}: no ${what}`);
      }
    }
    const learner = elementById(await get(YOUSSEF, subjectPage(MATH)), 'quizzes')!;
    const preview = elementById(await get(ADMIN, pv(`/learn/${MATH.id}`)), 'quizzes')!;
    assert.equal(preview.replace(/\/preview(\/quiz\/[^"?]+)\?from=home/g, '$1'), learner, 'the quiz block markup equals the learner\'s');
  });
});
