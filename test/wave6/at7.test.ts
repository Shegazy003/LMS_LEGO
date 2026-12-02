// LMS wave 6, W6-1c (product-contract v3 addendum on PIL-265, G5, AT-7.2 and
// AT-7.5): nobody else sees the guardian's view. AT-7.2 crawls, in Arabic and
// English, every page reachable by Mona, Laila Test, Tamer Test, Rania Test,
// Salma, Omar C, Amal, Hadeer and the owner, with W6-a, W6-b and Salma's mark
// present and lesson activity on (the candidate alone): on every guardian page
// the release 2 scans (AT-9d, AT-13a, AT-13b) and v2's AT-3.1 forbidden lists
// run unchanged on the page with `#guardian-todo` taken out (contract G9.1);
// inside the block an allow-list of elements, attributes and text; and no
// other page shows the block or its words. (Release 2's AT-15a runs on the
// whole page, unchanged, in job release-2-activity: there is no block while
// activity is off.) AT-7.5 checks that every existing CI step and the rollback
// job are W6-1b-main's, and that only the named test files changed; the CI run
// itself shows them passing. Made-up data only.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from '../support/http.ts';
import { UI } from '../../src/i18n/ui.ts';
import { TODO_AHEAD_DAYS } from '../../src/due.ts';
import { activityIn, annHits, doneHits, doneWords, exemptRemoved, isExemptPage, lockHits, resultsSection, todoHits, uploadHits, visible } from '../at13/pages.ts';
import {
  AT, ADMIN, HADEER, LAILA6, MONA, OMAR, RANIA6, SALMA, TAMER6, YARA6, as, clockAt, closeWave6, home, press, wave6World, withTamer, withW6b, withW6f, words,
  type W6a, type W6b, type Wave1World,
} from './world.ts';
import { allowListProblems, guardianLineFor, guardianTodoOf, todoOf, todoPath, withoutGuardianTodo } from './todo.ts';

const repo = fileURLToPath(new URL('../..', import.meta.url));
type Lang = 'ar' | 'en';
const keep = (path: string) => !path.startsWith('/__test') && !/\/signout\b/.test(path);
const LINKED = /^\/s\/[^/]+\/linked\/[^/?#]+(\?|$)/;

/** Every HTML page one client reaches from its home (the candidate). */
async function crawlOne(c: Client, url: string, limit = 600): Promise<{ path: string; status: number; body: string }[]> {
  const seen = new Set<string>();
  const out: { path: string; status: number; body: string }[] = [];
  const queue = ['/'];
  while (queue.length && seen.size < limit) {
    const path = queue.shift()!;
    if (seen.has(path)) continue;
    seen.add(path);
    const res = await c.get(path);
    if (res.status >= 300 && res.status < 400) {
      await res.arrayBuffer();
      const to = (res.headers.get('location') ?? '').replace(url, '');
      if (to.startsWith('/') && keep(to)) queue.push(to);
      continue;
    }
    if (!(res.headers.get('content-type') ?? '').startsWith('text/html')) {
      await res.arrayBuffer();
      continue;
    }
    const body = await res.text();
    out.push({ path, status: res.status, body });
    for (const m of body.matchAll(/(?:href|src)="(\/[^"#]*)/g)) {
      const next = m[1].replace(/&amp;/g, '&');
      if (!seen.has(next) && keep(next)) queue.push(next);
    }
  }
  assert.ok(seen.size < limit, `the crawl ends before ${limit} pages`);
  return out;
}

/** v2 AT-3.1's group words (any count), in both languages. */
const GROUP_WORDS: [string, RegExp][] = (['en', 'ar'] as const).flatMap((lang) => (['todoOverdue', 'todoToday', 'todoNext7'] as const).map((key): [string, RegExp] => [
  `${lang} ${key}`, new RegExp(UI[lang][key].replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace('{days}', String(TODO_AHEAD_DAYS)).replace('{n}', '\\d+')),
]));

/** The guardian's own words as whole text nodes (the learner's todoTitle and todoCapped are not these). */
function guardianWordsIn(body: string): string[] {
  const nodes = body.replace(/<style>[\s\S]*?<\/style>/g, '').split(/<[^>]*>/).map((x) => x.replace(/&amp;/g, '&').trim()).filter(Boolean);
  const hits: string[] = [];
  for (const lang of ['en', 'ar'] as const) {
    const title = UI[lang].guardianTodoTitle.split('{name}')[0].trim();
    const capped = new RegExp(`^${UI[lang].guardianTodoCapped.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace('\\{n\\}', '\\d+').replace('{n}', '\\d+')}$`);
    for (const n of nodes) {
      if (n === title) hits.push(`${lang} guardianTodoTitle`);
      if (n === UI[lang].guardianTodoNote) hits.push(`${lang} guardianTodoNote`);
      if (capped.test(n)) hits.push(`${lang} guardianTodoCapped`);
    }
  }
  if (/\bid="guardian-todo"/.test(body)) hits.push('the element #guardian-todo');
  return hits;
}

// ------------------------------------------------------------------ AT-7.2 ----
describe('W6 AT-7.2 privacy scans: outside the block the release 2 and v2 scans unchanged; inside it an allow-list; no other page shows it', { concurrency: false }, () => {
  let w: Wave1World;
  let a: W6a;
  let b: W6b;
  before(async () => {
    ({ w, a } = await wave6World({ activity: true }));
    await withW6f(w, a);
    b = await withW6b(w);
    await withTamer(w, b);
    assert.equal((await press(await as(w, SALMA, 'en'), w.school, a.L.L3, 'done')).status, 303, 'Salma marks L3');
  });
  after(() => closeWave6(w));

  it('W6 AT-7.2 every page of Mona, Laila Test, Tamer Test, Rania Test, Salma, Omar C, Amal, Hadeer and the owner, Arabic and English', async (t) => {
    t.diagnostic(`instant ${await clockAt(w, AT.noon)}`);
    const viewers = [['Mona', MONA], ['Laila Test', LAILA6], ['Tamer Test', TAMER6], ['Rania Test', RANIA6], ['Salma', SALMA], ['Omar C', OMAR], ['Amal', ADMIN], ['Hadeer', HADEER]] as const;
    const learners: Record<string, { person: { username: string; password: string; display_name: string }; space: { id: string } }> = {
      [w.ids[SALMA.username]]: { person: SALMA, space: w.school },
      [w.ids[OMAR.username]]: { person: OMAR, space: w.school },
      [w.ids[YARA6.username]]: { person: YARA6, space: { id: b.id } },
    };
    // AT-9d and AT-13b: no lesson or material title of the world, and no learner the viewer is not linked to, outside the block.
    const lessonWords = (await w.p.sql("SELECT title FROM lesson UNION SELECT title FROM material WHERE title IS NOT NULL")).map((r) => String(r.title)).filter((x) => x.length >= 6);
    const linksOf = async (username: string) => new Set((await w.p.sql(`SELECT u.display_name AS n FROM guardian_link gl JOIN user u ON u.id = gl.learner_user_id JOIN user g ON g.id = gl.guardian_user_id WHERE g.username = '${username}' AND gl.ended_at IS NULL`)).map((r) => String(r.n)));
    const learnerNames = (await w.p.sql("SELECT DISTINCT u.display_name AS n FROM membership m JOIN user u ON u.id = m.user_id WHERE m.role = 'learner'")).map((r) => String(r.n));
    let guardianPages = 0;
    let blocks = 0;
    let others = 0;
    for (const lang of ['ar', 'en'] as const) {
      const tt = words('school', lang);
      for (const [who, person] of [...viewers, ['owner', null] as const]) {
        const c = person ? await as(w, person, lang) : w.owner;
        if (!person) await c.post('/account/language', { lang });
        const linked = person ? await linksOf(person.username) : new Set<string>();
        for (const page of await crawlOne(c, w.p.url)) {
          const where = `${who} ${lang} ${page.path} (${page.status})`;
          if (!page.path.includes('/linked')) {
            others++;
            assert.deepEqual(guardianWordsIn(page.body), [], `${where}: not a guardian page: no block and none of its words`);
            continue;
          }
          if (!LINKED.test(page.path)) assert.equal(guardianTodoOf(page.body), null, `${where}: the block only on a linked learner's page`);
          // Inside the block (AT-7.2 allow-list), against the learner's own block at this instant.
          const g = guardianTodoOf(page.body);
          if (g) {
            blocks++;
            const learnerId = /\/linked\/([^/?#]+)/.exec(page.path)![1];
            const l = learners[learnerId];
            assert.ok(l, `${where}: a block for a learner of the world`);
            const lc = await as(w, l.person, lang);
            // LMS redesign R1a (UX-62/UX-63, UX-16a rows): the learner's list is the to-do page; the guardian's line is todoItemLine with the S4 date.
            const own = todoOf(await (await lc.get(todoPath(l.space))).text());
            assert.ok(own, `${where}: the learner has their own block`);
            const today = new Date(AT.noon).toISOString().slice(0, 10);
            const groups = own.groups.map((x) => {
              const n = Number(/\d+/.exec(x.heading.replace(String(TODO_AHEAD_DAYS), ''))![0]);
              return { heading: x.heading, more: x.more, capped: x.capped ? tt('guardianTodoCapped', { n: String(n - 10) }) : null, items: x.items.map((i) => ({ title: i.title, line: guardianLineFor(tt, lang, i, x.key, today) })) };
            });
            assert.deepEqual(allowListProblems(g.block, { heading: tt('guardianTodoTitle', { name: l.person.display_name }), note: tt('guardianTodoNote'), groups }), [], `${where}: the allow-list inside the block`);
          }
          // Outside the block: the release 2 and v2 scans, unchanged.
          guardianPages++;
          const body = withoutGuardianTodo(page.body);
          if (!isExemptPage(page.path)) {
            const cut = exemptRemoved(body);
            assert.deepEqual(activityIn(visible(cut)).filter((h) => !h.startsWith('a ')), [], `${where}: AT-13a no lesson-activity phrase`);
            const { rest, strays } = resultsSection(cut);
            assert.deepEqual(strays, [], `${where}: AT-13a the results section holds digits only in its own forms`);
            assert.deepEqual(activityIn(visible(rest)), [], `${where}: AT-13a no date, count or time outside the results`);
            const text = visible(cut);
            assert.deepEqual(lessonWords.filter((x) => text.includes(x)), [], `${where}: AT-9d and AT-13b no lesson or material title`);
            assert.deepEqual(learnerNames.filter((n) => !linked.has(n) && n !== person?.display_name && text.includes(n)), [], `${where}: AT-9d no learner the viewer is not linked to`);
          }
          assert.deepEqual(doneHits(body, doneWords(false)), [], `${where}: W2 AT-2.4 no done mark`);
          assert.deepEqual(uploadHits(body), [], `${where}: no upload word`);
          assert.deepEqual(lockHits(body), [], `${where}: W4 AT-4.5 no lock state`);
          assert.deepEqual(annHits(body), [], `${where}: W5 AT-3.1 no announcement`);
          assert.deepEqual(todoHits(body), [], `${where}: v2 AT-3.1 no to-do state or due date`);
          assert.deepEqual(GROUP_WORDS.filter(([, re]) => re.test(visible(body))).map(([n]) => n), [], `${where}: v2 AT-3.1 no group word`);
        }
      }
    }
    t.diagnostic(`AT-7.2: ${guardianPages} guardian pages scanned with the block taken out, ${blocks} blocks checked against the allow-list, ${others} other pages without the block or its words`);
    assert.ok(blocks >= 8, `blocks checked (${blocks}): Mona, Laila Test (2), Rania Test and Tamer Test, in both languages`);
    assert.ok(guardianPages >= 20 && others >= 200, `the crawl reached the pages (${guardianPages} guardian, ${others} other)`);
  });

  it('W6 AT-7.2 self-check: the allow-list and the scans catch a link, a done count, a data attribute, another name and a date outside the block', () => {
    const ok = '<section id="guardian-todo" class="card todo-block">\n<h2 id="guardian-todo-heading">To do: <bdi>Salma Test</bdi></h2>\n<p class="muted">Read only. An item leaves the list when it is done.</p>\n<section class="todo-group" id="guardian-todo-overdue">\n<h3>Overdue (1)</h3>\n<ul class="todo-list"><li class="todo-item"><span class="due-title"><bdi>Practice L1</bdi></span>\n<p class="todo-line">Lesson · <bdi>Mathematics</bdi> · Due <bdi dir="ltr" class="due-date">2026-12-07</bdi></p></li></ul>\n</section>\n</section>';
    const expected = { heading: 'To do: Salma Test', note: 'Read only. An item leaves the list when it is done.', groups: [{ heading: 'Overdue (1)', more: null, capped: null, items: [{ title: 'Practice L1', line: 'Lesson · Mathematics · Due 2026-12-07' }] }] };
    assert.deepEqual(allowListProblems(ok, expected), []);
    assert.ok(allowListProblems(ok.replace('<bdi>Practice L1</bdi>', '<a href="/x"><bdi>Practice L1</bdi></a>'), expected).length >= 2, 'a link');
    assert.ok(allowListProblems(ok.replace('</p></li>', '</p><p class="todo-progress">Done: 1 of 2</p></li>'), expected).length >= 1, 'a done count');
    assert.ok(allowListProblems(ok.replace('<li class="todo-item">', '<li class="todo-item" data-item="x">'), expected).length >= 1, 'a data attribute');
    assert.ok(allowListProblems(ok.replace('Salma Test', 'Omar Test'), expected).length >= 1, 'another learner\'s name');
    assert.ok(allowListProblems(ok.replace('2026-12-07', '2026-12-01'), expected).length >= 1, 'another date');
    assert.ok(allowListProblems(ok.replace('</section>\n</section>', '<p>Opened 2026-12-01</p></section>\n</section>'), expected).length >= 1, 'an open date');
    assert.deepEqual(guardianWordsIn(`<p>x</p>${ok}`).sort(), ['en guardianTodoNote', 'en guardianTodoTitle', 'the element #guardian-todo'], 'the guardian words are found');
    assert.deepEqual(guardianWordsIn('<h2 id="todo-heading">To do</h2><p class="todo-capped">Other items not shown: 5. Every due date is in its subject outline.</p>'), [], 'the learner\'s own title and capped line are not the guardian\'s');
    assert.deepEqual(todoHits(withoutGuardianTodo(`<p>a</p>${ok}<p>b</p>`)), [], 'with the block taken out, the v2 scan passes');
    assert.ok(todoHits(`<p>a</p>${ok}`).length >= 1, 'with the block in, the v2 scan would not');
  });
});

// ------------------------------------------------------------------ AT-7.5 ----

/** The jobs of a workflow and each step's text (name, if, env, run, with), by a plain reading of its two-space layout. */
function stepsOf(yml: string): Map<string, Map<string, string>> {
  const jobs = new Map<string, Map<string, string>>();
  const text = yml.replace(/\r\n/g, '\n');
  const jobsAt = text.indexOf('\njobs:\n');
  let job: Map<string, string> | null = null;
  let step: string[] = [];
  const flush = () => {
    if (job && step.length) {
      const name = /^\s*- (?:name: (.+)|uses: (.+))$/m.exec(step.join('\n'));
      const key = name ? (name[1] ?? `uses ${name[2]}`) : step[0].trim();
      let k = key;
      for (let i = 2; job.has(k); i++) k = `${key} #${i}`;
      job.set(k, step.join('\n'));
    }
    step = [];
  };
  for (const line of text.slice(jobsAt + 7).split('\n')) {
    const j = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (j) {
      flush();
      job = new Map();
      jobs.set(j[1], job);
      continue;
    }
    if (/^ {6}- /.test(line)) {
      flush();
      step = [line];
    } else if (step.length && (/^ {7,}/.test(line) || line.trim() === '')) step.push(line);
    else if (job && /^ {4}\S/.test(line)) {
      flush();
      job.set(`(job) ${line.trim()}`, line);
    }
  }
  flush();
  return jobs;
}

/** The test files of a tree (relative paths, LF text). */
function testFiles(root: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else out.set(relative(root, p).replace(/\\/g, '/'), readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
    }
  };
  walk(join(root, 'test'));
  return out;
}

/** The existing test files W6-1c changes, each with its reason (contract G9 and the clock fix); any other change fails the step. */
const CHANGED_TESTS: Record<string, string> = {
  'test/wave6/base.test.ts': 'G9.2 (AT-3.1 allowed difference: #guardian-todo) and G9.5 (AT-3.4b: the linked learner\'s page +1)',
  'test/wave6/ux.test.ts': 'G9.4 (UX-64 keys and the new dueCardHelp value; UX-59 computes the same help line)',
  'test/wave6/world.ts': 'the W6-f world (new people and helpers only)',
  'test/wave6/todo.ts': 'the guardian block reader (new helpers only)',
  'test/wave5/base.test.ts': 'G9.5 (W5 AT-3.5 statement counts: the linked learner\'s page +1 while lesson activity is on)',
  'test/wave5/world.ts':'the 00:00 to 01:00 UTC clock flake of withAt2 (posting times inside the current UTC day)',
  'test/wave2/at2.test.ts': 'outside G9, for the Lead: W2 AT-2.5 code guard allows the second Learner maker linkedAsLearner',
  'test/wave2/at3.test.ts': 'outside G9, for the Lead: W2 AT-3.7 export list gains linkedAsLearner',
};

/** LMS wave 7, W7-1 (product-contract v2 on PIL-261, section 11): the existing test files W7-1 changes, each with its section 11
 * item. This step pins W6-1c's state against W6-1b-main, so wave 7's own allowed changes are named here (outside section 11:
 * this file itself, named in CANDIDATE READY for the Lead). */
const W7_CHANGED_TESTS: Record<string, string> = {
  'test/at13/pages.ts': 'W7 11.6: the quiz words, the quiz world addition and the scan',
  'test/at13/at13a.test.ts': 'W7 11.6: AT-13a gains the quiz words for guardian pages',
  'test/at13/at13b.test.ts': 'W7 11.6: AT-13b gains the quiz words for guardian pages',
  'test/guards/role-gates.test.ts': 'W7 11.6: role-gates lists the quiz addresses',
  'test/rollback/old-code.test.ts': 'W7 11.6: the AT-6.3 case',
  'test/wave3a/at3.test.ts': 'W7 11.1: the migration list gains 0016_quizzes.sql',
  'test/wave3a/at5.test.ts': 'W7 11.6: the job list gains wave-7',
  'test/wave1/at3-4.test.ts': 'W7 11.1: the migration list gains 0016_quizzes.sql',
  'test/l2/at5-5.test.ts': 'W7 11.1: the migration list gains 0016_quizzes.sql',
  'test/wave4/base.test.ts': 'W7 11.3: the quiz card on teacher pages and the wave 7 style block',
  'test/wave5/base.test.ts': 'W7 11.3: the quiz card on teacher pages and the wave 7 style block',
  'test/wave6/base.test.ts': 'W7 11.3 and 11.5: the quiz card on teacher pages and the wave 7 style block (also left out of AT-3.4b\'s size bound)',
  'test/wave4/ux.test.ts': 'W7 UX-77 (outside section 11, named in CANDIDATE READY): UX-49\'s deny list moved unchanged to test/wave4/world.ts so UX-77 imports it',
  'test/wave4/world.ts': 'W7 UX-77 (outside section 11, named in CANDIDATE READY): exports UX-49\'s deny list, unchanged',
  'test/wave6/base-guardian.test.ts':'W7 11.3: the quiz card on teacher pages and the wave 7 style block',
  'test/guards/space-isolation.test.ts': 'W7 addition (outside section 11, named in CANDIDATE READY): the space tables gain quiz and quiz_attempt, as each wave adds its tables',
  'test/guards/log-redaction.test.ts': 'W7 addition (outside section 11, named in CANDIDATE READY): the fixed events gain quiz write failed, as each wave adds its event',
  'test/guards/cross-origin.test.ts': 'W7-2 addition (section 11.6 in kind, named in CANDIDATE READY): the same-origin sweep gains the learner quiz POST addresses',
  'test/guards/removed-content.test.ts': 'W7-2 addition (section 11.6 in kind, named in CANDIDATE READY): the removed-content sweep gains the quiz id kind',
  'test/wave4/at1.test.ts': 'W7-2 11.4 (outside section 11\'s list, named in CANDIDATE READY): the pinned read counts gain WAVE7 +1 on the learner and preview subject pages',
  'test/wave4/at4.test.ts': 'W7-2 11.4 (outside section 11\'s list, named in CANDIDATE READY): the pinned read counts gain WAVE7 +1 on the learner and preview subject pages',
};
/** LMS wave 8, W8-1a (product-contract v2 on PIL-299): the existing test files W8-1a changes, each with its reason
 * (named in CANDIDATE READY for the Lead). Files W7 also changed are listed in W7_CHANGED_TESTS already. */
const W8_CHANGED_TESTS: Record<string, string> = {
  'test/wave1/at3-4.test.ts': 'W8 R1: the migration list gains 0017_chapter_opening.sql',
  'test/l2/at5-5.test.ts': 'W8 R1: the migration list gains 0017_chapter_opening.sql',
  'test/wave3a/at3.test.ts': 'W8 R1: the migration list gains 0017_chapter_opening.sql',
  'test/wave3a/at5.test.ts': 'W8 N1: the job list gains wave-8',
  'test/wave4/base.test.ts': 'W8 B1: the Opening dates card on teacher pages; D9 R-1/R-3: the appoint form help line and role choices (test/d9/base.ts)',
  'test/wave5/base.test.ts': 'W8 B1: the Opening dates card on teacher pages; D9 R-1/R-3: the appoint form help line and role choices (test/d9/base.ts)',
  'test/wave6/base.test.ts': 'W8 B1: the Opening dates card on teacher pages; D9 R-1/R-3: the appoint form help line and role choices (test/d9/base.ts)',
  'test/wave6/base-guardian.test.ts': 'W8 B1: the Opening dates card on teacher pages; D9 R-1/R-3: the appoint form help line and role choices (test/d9/base.ts)',
  'test/wave7/base.test.ts': 'W8 B1: the Opening dates card on teacher pages; D9 R-1/R-3: the appoint form help line and role choices (test/d9/base.ts)',
  'test/wave7/base-guardian.test.ts': 'W8 B1: the Opening dates card on teacher pages; D9 R-1/R-3: the appoint form help line and role choices (test/d9/base.ts)',
  'test/guards/role-gates.test.ts': 'W8 S1: role-gates lists the Opening dates addresses',
  'test/guards/cross-origin.test.ts': 'W8 S1: the same-origin sweep gains the Opening dates POST addresses',
  'test/guards/log-redaction.test.ts': 'W8: the fixed events gain opening date write failed, as each wave adds its event',
  // W8-1a fix round 1 (CI run 45815410094): W4 AT-2.7 skips the admin-only /admin/ addresses as it skips /publish/.
  // (W4 AT-4.1 in test/wave4/at4.test.ts and W2 AT-2.2/2.6 in test/wave2/at2.test.ts also take out the Opening dates
  // wording before their scans; both files are already named above.)
  'test/wave4/at2.test.ts': 'W8 S1: W4 AT-2.7 skips the admin-only /admin/ addresses (the admin Opening dates POST takes a :chapterId)',
  // W8-1b (contract section 3.6 and AT-3.7): the wave 6 to-do agreement test is extended, as the contract names it.
  'test/wave6/at2.test.ts': 'W8 AT-3.7 (section 3.6): learnerTodo and both previewTodo variants agree with chapterLocks on every opening-date combination',
  // W8-1b (C6, AT-3.8): the learner reads use the opening-date columns, so the base comparisons' database copies gain
  // migration 0017 (no date stored) in the shared harness, keeping test/wave4/ untouched.
  'test/support/in-process.ts': 'W8 C6 and AT-3.8: a database copy filled by an earlier build gains migration 0017 (no date stored) before this checkout runs on it',
  // LMS-D9 (PIL-320): the role field starts on a disabled "Choose a role" placeholder, which AT-2.1b leaves out of the
  // roles that can be chosen; H-1 makes the W3b AT-5.5 sign-in timing stable (test/rollback/old-code.test.ts, named above).
  'test/at2/at2.test.ts': 'D9 R-1: AT-2.1b lists the roles that can be chosen without the disabled placeholder',
  'test/at5/at5.test.ts': 'D9 R-1: AT-5.6 reads the role choices without the disabled placeholder',
  'test/at9/at9a.test.ts': 'D9 R-1: AT-9a reads the role choices without the disabled placeholder',
};
/** LMS redesign R1a (PIL-325, contract c63f0eed section 5): old test files whose steps change, each with its rule-register row. */
const R1A_CHANGED_TESTS: Record<string, string> = {
  'test/wave6/todo.ts': 'R1a UX-34/UX-54/UX-62 and UX-62/UX-63 rows: the full to-do list is the to-do page; rows carry the S6 tag; the home strip read apart; UX-16a row: S4 dates',
  'test/wave6/at2.test.ts': 'R1a UX-34/UX-54/UX-62 and UX-62/UX-63 rows: the list read on /s/<space>/todo; the block placement is the strip\'s; UX-16a row: S4 dates in the tag',
  'test/wave6/at3.test.ts': 'R1a UX-34/UX-54/UX-62 rows: preview home and learner home compared by their due strips; the full list on the to-do page',
  'test/wave6/at6.test.ts': 'R1a UX-62/UX-63 rows: the guardian block equals the learner\'s to-do page (lines apart: the learner\'s end with the S6 tag); UX-16a row: S4 dates',
  'test/wave6/at7.test.ts': 'R1a UX-62/UX-63 and UX-16a rows: the allow-list\'s guardian lines from the learner\'s to-do page rows; the job redesign-r1a; this map',
  'test/at13/pages.ts': 'R1a S9: the to-do word scan leaves out nav#top-nav (a learner\'s own To-do link); UX-16a row: the results section allows S4 dates',
  'test/at13/at13a.test.ts': 'R1a UX-16a row: the results-section self-check uses S4 dates and <time datetime>',
  'test/guards/reset-links.test.ts': 'R1a S2/UX-94: the reset page\'s <html> carries the school colour (class and style) after lang and dir; still an Arabic RTL page',
  'test/wave6/ux-guardian.test.ts': 'R1a UX-16a row: UX-81 the guardian line\'s date as S4 shows it, in the page\'s direction',
  'test/wave6/ux-learner.test.ts': 'R1a UX-34/UX-54/UX-62 and UX-62/UX-63 rows: UX-62 to UX-67 read the to-do page and the home strip; UX-16a row: S4 dates',
  'test/at11/at11a.test.ts': 'R1a UX-16a row: the result date read from <time datetime> (shown as S4); the mark scan leaves the dates out',
  'test/at12/corrections.ts': 'R1a UX-16a row: a result card\'s date read from <time datetime>',
  'test/at12/at12a.test.ts': 'R1a UX-16a row: "Corrected on" with the S4 date on learner pages',
  'test/at13/at13d.test.ts': 'R1a S2: <html> carries the school colour variables after lang and dir',
  'test/at13/at13d-activity.test.ts': 'R1a S2: <html> carries the school colour variables after lang and dir',
  'test/support/product.ts': 'R1a S3: the in-process product serves the font assets with their _headers before the router, as Cloudflare does',
  'test/wave1/ux.ts': 'R1a UX-99: the overflow check skips visually hidden text and one-line ellipsis (the card\'s announcement line)',
  'test/wave2/at1.test.ts': 'R1a UX-34 row: AT-1.3 reads the new card markup',
  'test/wave2/at5.test.ts': 'R1a UX-34 row: the continue hero (kicker, lesson title, progress, one link) and the card action by its accessible name',
  'test/wave2/ux-home.test.ts': 'R1a UX-34 row: UX-34/UX-35 home order hero, due strip, cards; one hero link of at least 44 px; Tab order through the strip',
  'test/wave5/at2.test.ts': 'R1a UX-55 row: the home announcements block is replaced by each card\'s latest-announcement line; UX-16a row: S4 by-line dates',
  'test/wave5/at3.test.ts': 'R1a UX-55 row: AT-3.4(b) reads the card lines',
  'test/wave5/at5.test.ts': 'R1a UX-55 row and S9: the AT-5.5 crawl allows /s/<space>/subjects',
  'test/wave5/ux-learner.test.ts': 'R1a UX-55 row: UX-55 to UX-58 home halves read the card lines (the first-screen clause kept)',
  'test/wave4/at2.test.ts': 'R1a UX-34 row, UX-97/UX-99: AT-2.5 reads the one-line hero link and the card action by its accessible name',
  'test/wave4/ux.test.ts': 'R1a UX-96: UX-46 "no focus move" allows body.has-bar (learner pages with the bottom bar)',
  'test/wave3a/at1.test.ts': 'R1a UX-1 row (look only), UX-99: cards read as `card subj`; S2/UX-94: the space colour as --brand on <html>',
  'test/wave3a/at2.test.ts': 'R1a UX-1 row (look only), UX-99: cards read as `card subj`',
  'test/wave3a/at3.test.ts': 'R1a UX-55 row: the preview home shows announcements as card lines; S9: see-all is an inert control; S3/UX-95: static font assets are no Worker request',
  'test/wave3a/at5.test.ts': 'R1a UX-99: cards counted as `card subj`; S12: the job list gains redesign-r1a',
  'test/wave3a/world.ts': 'R1a S9/UX-96: My subjects and To do are not previewable (left out of the learner side; see-all inert); UX-99: no ring in a preview',
  'test/wave3a/ux.test.ts': 'R1a S9/UX-96: the learner Tab order without the two not-previewable nav items; UX-103: the empty home heading',
  'test/wave1/home.ts': 'R1a UX-1 row (look only), UX-99: the card action is read by its accessible name «<word>: <title>»',
  'test/wave1/ux1.test.ts': 'R1a UX-1 row (look only), UX-99: the action\'s accessible name starts with its visible word; UX-105: content up to 1120 px',
  'test/wave1/ux2.test.ts': 'R1a UX-103: the empty home\'s heading is nothingAssigned; UX-99: "no gap" read in the title block (the count is in the side column)',
  'test/wave1/at1-3.test.ts': 'R1a UX-34 row, UX-103: the home parts in main > .home-grid; the empty home = nothingAssigned heading + one sentence',
  'test/wave1/at2-5.test.ts': 'R1a UX-3 row (S9, UX-96): below 960 px the nav is a bottom bar; in view = inside the viewport and above the bar',
  'test/wave1/ux6.test.ts': 'R1a UX-3 row (S9, UX-96): below 960 px the nav is a bottom bar; in view = inside the viewport and above the bar',
  'test/l2/world.ts': 'R1a UX-16a row: result and activity dates read from <time datetime>; s4() gives the date as shown; expectedLine takes the shown date',
  'test/l2/at4-1.test.ts': 'R1a UX-16a row: the guardian result line reads with the S4 date',
  'test/l2/at4-2.test.ts': 'R1a UX-16a row: "Last opened" reads with the S4 date; the newest activity row keeps its stored day',
  'test/l2/ux16b.test.ts': 'R1a UX-16a row: the result date as S4 shows it, the stored day compared with the learner page',
  'test/at15/activity.ts': 'R1a UX-16a row: the guardian activity page\'s dates (last opened, recording since) read from <time datetime> (shown as S4)',
  'test/at15/at15c.test.ts': 'R1a UX-16a row: "every date is a calendar day" now checks the stored day in <time datetime> and the S4 display (year only when not this UTC year)',
  'test/wave5/ux.test.ts': 'R1a UX-55 row: the removed home keys leave the key list; UX-94: staff secondary colour is the school\'s strong colour',
  'test/wave8/learner.ts': 'R1a UX-99: the card read as `card subj`, its waiting line as `open-next wait`; UX-62/UX-63 rows: the to-do page path and its group reader; UX-16a row: shown() gives a date as S4 shows it',
  'test/wave8/at2.test.ts': 'R1a UX-16a row: openedOn with the S4 date; UX-62/UX-63 rows: the to-do list read on /s/<space>/todo',
  'test/wave8/at3.test.ts': 'R1a UX-16a row: openedOn and openNext with the S4 date',
  'test/wave8/at4.test.ts': 'R1a UX-16a row: openedOn and openNext with the S4 date; AT-4.4 also scans for Ch3\'s date as S4 shows it',
  'test/wave8/at5.test.ts': 'R1a UX-55 row (S13): AT-5.2 allows the rows of the one latest-announcement read on the home and preview home, nothing else (budget AT-R1a.6a); UX-3, UX-1, UX-34/UX-54/UX-62, UX-55, UX-62/UX-63 and UX-16a rows: AT-5.1 compares the candidate with a41f7d8\'s live capture (itself equal to the stored fixtures) by N1 and the shared R1a normaliser (test/redesign/base.ts); AT-5.3 (a41f7d8\'s code) stays strict; R1b (PIL-332, S7): AT-5.3 applies the candidate\'s migrations up to 0017 (0018 is R1b\'s, tested by AT-R1b.4)',
  'test/wave4/base.test.ts': 'R1a UX-3, UX-1 (look), UX-34/UX-54/UX-62, UX-55 and UX-16a rows: the shared R1a normaliser (test/redesign/base.ts) on both sides; the crawl follows main\'s own links',
  'test/wave5/base.test.ts': 'R1a rows as wave 4\'s base; UX-55 row: a home with no subject card makes no latest-announcement read; AT-3.5 sees the card lines in place of the block',
  'test/wave6/base.test.ts': 'R1a rows as wave 4\'s base; UX-62/UX-63 rows: the list read on the to-do page, the home strip apart; the W6-e size bound measures the dates\' growth on the candidate (undated home, to-do page), without the shared style',
  'test/wave6/base-guardian.test.ts': 'R1a rows as wave 4\'s base; UX-62/UX-63 rows: the learner\'s own block on her to-do page, compared without lines; UX-55 row: no announcement read on a home with no card; the W6-e page bound without the shared style',
  'test/wave7/base.test.ts': 'R1a rows as wave 4\'s base; UX-94: wave 7\'s CSS block weighed up to R1a\'s blocks with wave 7\'s colour; UX-55 row: no announcement read on a home with no card',
  'test/wave7/base-guardian.test.ts': 'R1a rows as wave 4\'s base; UX-55 row: no announcement read on a home with no card',
  'test/wave8/ux-learn.test.ts': 'R1a UX-16a row: openedOn and openNext with the S4 date, isolated in the page\'s direction and kept on one line; UX-99: `open-next wait`',
};
/** LMS redesign R2 (PIL-334, contract c63f0eed sections 5 and 8): old test files whose steps change, each with its rule-register row. */
const R2_CHANGED_TESTS: Record<string, string> = {
  'test/wave1/at2-3.test.ts': 'R2 section 8 (P4, UX-111): the lesson page\'s way back reads «العودة إلى «<subject title>»» (backToSubject), same id and href',
  'test/wave1/ux4.test.ts': 'R2 UX-111 (AMBER R2-G): on a computer the next/previous block sits in the side column beside the materials; tablet and phone keep UX-4',
  'test/wave2/at1.test.ts': 'R2 UX-107/UX-108: the band and chapter-card markup (progress text «n من m», tick with words, decorative ring)',
  'test/wave2/ux-outline.test.ts': 'R2 UX-107/UX-108: the band and rows read in their R2 markup (same facts: ticks with words, progress as text, bars decorative)',
  'test/wave3a/at4.test.ts': 'R2 UX-18 row (UX-113): the banner is the first element of main with «معاينة: صفحة {learner}»; no bottom box, so no bottom Back',
  'test/wave3a/at5.test.ts': 'R2 S12: the job list gains redesign-r2',
  'test/wave3a/ux.test.ts': 'R2 UX-18 row (UX-113): banner first in main, light, no dashed frame, at most 64 px, no bottom box; UX-20/UX-21/UX-25 without the bottom Back',
  'test/wave3a/world.ts': 'R2 UX-108 (as UX-31): the learner\'s decorative empty row ring leaves the preview comparison',
  'test/wave4/at2.test.ts': 'R2 D7/AT-R2.3: the short lock texts (lockOrderShort/lockDateShort) in place of the old full sentences',
  'test/wave4/at3.test.ts': 'R2 D7/AT-R2.3 and UX-112 (P6): short lock texts; the locked lesson page has one button to the subject (no Go to)',
  'test/wave4/at4.test.ts': 'R2 D7/AT-R2.3: short lock texts; the W4 base comparison reads the R2 reading pages through the shared normaliser',
  'test/wave4/ux.test.ts': 'R2 UX-109/UX-112: UX-45/46/50 read the locked card and the P6 page (one full-width button, the band\'s continue before it in Tab order)',
  'test/wave5/base.test.ts': 'R2 section 8: the subject page is one token in the compared body, so the announcement block is seen on the raw candidate page',
  'test/wave6/at2.test.ts': 'R2 rule register UX-62/UX-63 row (S6 tags on the outline): AT-2.7 reads each dated item\'s S6 tag (late before today unless done, today, due) in place of dueOn; the strip-out check removes the tags',
  'test/wave6/at7.test.ts': 'R2 S12: the job redesign-r2; this map',
  'test/wave6/base.test.ts': 'R2 section 8: the subject page is one token in the compared body, so wave 5\'s announcement block is compared on the page kept whole (same normaliser)',
  'test/wave6/todo.ts': 'R2 rule register UX-62/UX-63 row: dueLinesOf reads the outline\'s S6 tags; outlineTagWords and doneOnOutline added',
  'test/wave6/ux-learner.test.ts': 'R2 rule register UX-62/UX-63 row: UX-63/64/66 read the outline\'s S6 tags (state, words, icon, <time datetime>) in place of the grey dueOn line; "no late word or colour" replaced by that row',
  'test/wave8/at2.test.ts': 'R2 D7/AT-R2.3: lockDateShort in place of openedOn on the outline and the locked page',
  'test/wave8/at3.test.ts': 'R2 D7/AT-R2.3: the short lock texts lockOrderShort/lockDateShort, same facts',
  'test/wave8/at4.test.ts': 'R2 D7/AT-R2.3: lockDateShort in place of openedOn in 3 kits x 2 languages',
  'test/wave8/ux-learn.test.ts': 'R2 D7/AT-R2.3 and UX-112 (P6): lockDateShort in place of openedOn; the locked page\'s button reads backToSubject (section 8); the reason lines sit in one .lock-reasons wrapper',
  'test/wave8/at5.test.ts': 'R2 S13 (no new statement): AT-5.2 also allows the rows read by R2\'s two subqueries (the band\'s teacher name, the outline\'s material kinds), measured as the reads with and without them, nothing else',
  'test/wave8/n1.ts': 'Test fault found in R2 (not an R2 change): the capture\'s done press took the real time, so the home\'s continue (newest mark) changed for every build on 30 Nov 2026; the mark clock is pinned to the fixtures\' day (stored fixtures unchanged)',
  'test/at5/at5.test.ts': 'R2 section 8 (P4, UX-111): AT-5.9 reads the breadcrumb as subject › chapter; the kit\'s words unchanged',
  'test/wave7/base.test.ts': 'R2 section 8 and rule register UX-62/UX-63 row: AT-5.1b compares the announcement and to-do blocks on the pages kept whole and the outline\'s due days (grey due line on W6-main, S6 tag on R2); AT-5.3\'s gate accepts the band\'s look keys and teacher name on the same subject-row read (S13, no new statement)',
  'test/redesign/base.ts': 'R2 section 8: the R1a normaliser reads the R2 reading pages (subject, lesson) as one token each and drops the old preview bottom box on both sides',
};
/** LMS redesign R3 (PIL-351, contract c63f0eed sections 5 and 9): old test files whose steps change, each with its rule-register row. */
const R3_CHANGED_TESTS: Record<string, string> = {
  'test/at4/at4.test.ts': 'R3 section 9 (P10, UX-119): from the bar a learner opens /account?s=<space>; the page also holds the language pair (set-language) and a sign-out button (account-signout)',
  'test/wave2/at3.test.ts': 'R3 section 9 ("well done" trigger): two more readers of doneLessonIds, both with the signed-in learner only (the lesson page after a press, the press itself)',
  'test/wave2/at4.test.ts': 'R3 rule register UX-27 row: a press that finishes the chapter lands on the "well done" card heading (#well-done), #done-state after it; other presses as before; AT-4.3 the preview done block also ends with the markHint line (ux-plan section 2)',
  'test/wave3a/at5.test.ts': 'R3 S12: the job list gains redesign-r3',
  'test/wave6/at7.test.ts': 'R3 S12: the job redesign-r3; this map',
  'test/wave7/base.test.ts': 'R3 rule register UX-27 row: a done press that finishes its chapter redirects to #well-done; the comparison reads it as #done-state (the rest of the Location compared); AT-5.3 allows that saved done press (subject not in order) two more reads, the outline and the learner\'s own marks (AMBER R3-C)',
  'test/wave4/base.test.ts': 'R3 rule register UX-27 row: a done press that finishes its chapter redirects to #well-done; the comparison reads it as #done-state (the rest of the Location compared)',
  'test/wave5/base.test.ts': 'R3 rule register UX-27 row: a done press that finishes its chapter redirects to #well-done; the comparison reads it as #done-state (the rest of the Location compared); a saved done press of a subject not in order may read two more, the outline and the learner\'s own marks (AMBER R3-C)',
  'test/wave6/base.test.ts': 'R3 rule register UX-27 row: a done press that finishes its chapter redirects to #well-done; the comparison reads it as #done-state (the rest of the Location compared); AT-3.4b allows that saved done press (subject not in order) two more reads, the outline and the learner\'s own marks (AMBER R3-C)',
  'test/wave6/base-guardian.test.ts': 'R3 rule register UX-27 row: a done press that finishes its chapter redirects to #well-done; the comparison reads it as #done-state (the rest of the Location compared); AT-6.4 on the crawl allows that saved done press (subject not in order) two more reads, the outline and the learner\'s own marks (AMBER R3-C)',
  'test/wave4/at1.test.ts': 'R3 section 9 (AMBER R3-C): AT-1.4 (d) allows the done press two more reads with the setting off, the outline and the learner\'s own marks (S13 budgets pages, not the press)',
  'test/wave4/at4.test.ts': 'R3 section 9 (AMBER R3-C): AT-4.6 with the setting off, the done press reads two more (the outline and the learner\'s own marks); with the setting on, unchanged',
  'test/wave4/ux.test.ts': 'R3 rule register UX-27 row: the UX-47 press that finishes Fractions focuses the "well done" heading; #done-state and its status element as before',
  'test/wave8/n1.ts': 'R3 rule register UX-27 row: N1 reads a done press\'s Location #well-done as #done-state (the rest of the address compared)',
  'test/wave8/at5.test.ts': 'R3 section 9 (AMBER R3-C): AT-5.2 with Open in order off allows the done press its two reads after the write (the outline and the learner\'s own marks) and their rows',
  'test/wave1/ux.ts': 'R3 section 9 (UX-116, AMBER R3-A): the overflow check skips the quiz card track (wider than its box on purpose, one card at a time on a phone); each card is still checked',
  'test/wave7/ux-learner.test.ts': 'R3 section 9 (UX-116, AMBER R3-A): UX-79 J3 by keyboard on a phone goes card by card (Tab to the next link, Enter, Tab into the next group); the rest as before',
  'test/redesign/base.ts': 'R3 section 9: the shared normaliser reads My account, My results and the quiz take and result pages as one token each, and the bar\'s /account?s=<space> as /account',
};
/** W7-1's additions to the workflow: the job wave-7 (W7 11.6) and the rollback job's AT-6.3 step (W7 11.6); W8-1a's job wave-8; R1a's job redesign-r1a; R1b's job redesign-r1b; R2's job redesign-r2; R3's job redesign-r3. */
const W7_JOBS = ['wave-7', 'wave-8', 'redesign-r1a', 'redesign-r1b', 'redesign-r2', 'redesign-r3'];
const W7_ROLLBACK_STEP = /^W7 AT-6\.3 /;

describe('W6 AT-7.5 keep working: every existing CI step and the rollback job are W6-1b-main\'s; only the named test files changed', { concurrency: false }, () => {
  it('W6 AT-7.5 ci.yml and the test tree against W6-1b-main', (t) => {
    const baseRoot = process.env.LMS_BASE_ROOT ?? join(repo, '.base-w6c');
    const baseYml = join(baseRoot, '.github', 'workflows', 'ci.yml');
    assert.ok(existsSync(baseYml), `W6-1b-main's ci.yml at ${baseYml}`);
    const base = stepsOf(readFileSync(baseYml, 'utf8'));
    const cand = stepsOf(readFileSync(join(repo, '.github', 'workflows', 'ci.yml'), 'utf8'));
    assert.ok(base.size >= 10 && base.has('rollback') && base.has('wave-6'), `W6-1b-main's jobs read (${[...base.keys()].join(', ')})`);
    let steps = 0;
    for (const [job, list] of base) {
      const mine = cand.get(job);
      assert.ok(mine, `job ${job} is still there`);
      for (const [name, text] of list) {
        steps++;
        assert.equal(mine.get(name), text, `${job}: "${name}" is W6-1b-main's, unchanged`);
      }
      // W7-1: the rollback job's one added step (its AT-6.3 case) is wave 7's.
      if (job !== 'wave-6') assert.deepEqual([...mine.keys()].filter((k) => !(job === 'rollback' && W7_ROLLBACK_STEP.test(k))), [...list.keys()], `${job}: no step added or removed`);
    }
    assert.deepEqual([...cand.keys()].filter((j) => !W7_JOBS.includes(j)), [...base.keys()], 'the same jobs (and wave 7\'s job wave-7)');
    const added = [...cand.get('wave-6')!.keys()].filter((k) => !base.get('wave-6')!.has(k));
    for (const name of added) assert.match(name, /^(W6 AT-[67]\.|UX-8[012] |Check out W6-1b-main |Upload evidence)/, `wave-6: an added step is W6-1c's (${name})`);
    const baseTests = testFiles(baseRoot);
    const candTests = testFiles(repo);
    const changed = [...baseTests].filter(([p, text]) => candTests.has(p) && candTests.get(p) !== text).map(([p]) => p).sort();
    const removed = [...baseTests.keys()].filter((p) => !candTests.has(p));
    assert.deepEqual(removed, [], 'no test file removed');
    // W6-1c's named files all changed; any other changed file is one W7-1 names (section 11).
    assert.deepEqual(Object.keys(CHANGED_TESTS).filter((p) => !changed.includes(p)), [], 'every file W6-1c names is changed');
    assert.deepEqual(changed.filter((p) => !CHANGED_TESTS[p] && !W7_CHANGED_TESTS[p] && !W8_CHANGED_TESTS[p] && !R1A_CHANGED_TESTS[p] && !R2_CHANGED_TESTS[p] && !R3_CHANGED_TESTS[p]), [], 'only the named test files changed (W6-1c\'s, W7\'s, W8\'s, R1a\'s, R2\'s and R3\'s)');
    t.diagnostic(`AT-7.5: ${steps} W6-1b-main steps unchanged in ${base.size} jobs (rollback included); ${added.length} steps added to wave-6; changed test files:\n${changed.map((p) => `${p}: ${[CHANGED_TESTS[p], W7_CHANGED_TESTS[p], W8_CHANGED_TESTS[p], R1A_CHANGED_TESTS[p], R2_CHANGED_TESTS[p], R3_CHANGED_TESTS[p]].filter(Boolean).join('; ')}`).join('\n')}`);
  });
});
