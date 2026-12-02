// Reading pages inside a space: the learner’s home, a subject with its
// chapters and lessons, and a lesson with its materials. Shown in the space’s
// first language with its kit’s labels and theme. Nothing here changes
// anything (the publisher’s pages are in publish.ts).
//
// LMS wave 1, task L1 (product-contract v2 on PIL-210, sections 4 to 7; ux-plan
// UX-1 to UX-8): the home is a set of subject cards with one Start link each;
// every page has the top navigation with My results; a long outline folds; a
// lesson ends with Next and Previous in the outline’s order; the activity
// notice is told in full once, then folded.
import { html, raw } from 'hono/html';
import { TODO_AHEAD_DAYS, TODO_MAX_PER_GROUP, type TodoGroup, type TodoItem } from '../due.ts';
import type { Label, Lang, LabelKey } from '../labels.ts';
import { lessonSequence, type CardProgress, type ChapterLocks, type ContinueArea, type LearnerCard, type LessonRow, type LockReason, type MaterialKind, type MaterialRow, type OutlineChapter, type SequenceStep, type WaitingFor, type WellDone } from '../learning.ts';
import { externalUrl } from '../links.ts';
import type { NoticeForm } from '../notice.ts';
import { cutText } from '../announcements.ts';
import { now } from '../clock.ts';
import { dayLabel } from '../format.ts';
import { icon, ring, type IconName } from '../icons.ts';
import { lookOf, subjectVars, type Look } from '../look.ts';
import { activityNotice } from './activity.ts';
import { dateText, layout, marked, sentence, type Html } from './layout.ts';
import { INERT, learnerUrl, spaceHeader, spaceNav, type NavCurrent, type SpaceView } from './space.ts';

/** A page inside a space. LMS redesign R1a (S2, S8, S9): every one in the school colour; `bar` for the learner and
 * guardian pages, whose navigation is a bottom bar below 960 px (staff pages keep it in the header). */
export function spacePage(t: Label, lang: Lang, space: SpaceView, title: string, body: Html, opts: { current?: NavCurrent; wide?: boolean; bar?: boolean; mainClass?: string } = {}): Html {
  // LMS wave 3a (section 7.2): a preview's title starts with "Preview · ", and its banner and bottom line frame the page.
  const shown = space.preview ? `${t('previewTitlePrefix')} · ${title}` : title;
  const preview = space.preview ? { banner: space.preview.banner } : undefined;
  const bar = Boolean(opts.bar);
  return layout({
    t, lang, title: shown, signedIn: true, wide: opts.wide, header: html`${spaceHeader(space)}${spaceNav(t, space, opts.current, bar)}`, body, preview,
    school: space.primaryColor, bar, mainClass: opts.mainClass,
  });
}

// Every learner link goes through learnerUrl, so in a preview it leads to the matching preview address (wave 3a, section 8.2).
const subjectHref = (space: SpaceView, subjectId: string, chapterId?: string) =>
  learnerUrl(space, chapterId ? `/learn/${subjectId}?open=${chapterId}#${anchor(chapterId)}` : `/learn/${subjectId}`);
/** The id of a chapter on the outline, which the way back scrolls to (section 6.3). */
const anchor = (chapterId: string) => ['chapter', chapterId].join('-');
const lessonHref = (space: SpaceView, lessonId: string) => learnerUrl(space, `/read/${lessonId}`);

/** "<n> <lessons>", or "1 <lesson>" in lower case for one (section 4.2), the number isolated. */
function lessonCount(t: Label, lang: Lang, n: number): Html[] | string[] {
  return n === 1
    ? sentence(t, 'lessonCountOne', { lesson: t('lesson').toLocaleLowerCase(lang) })
    : sentence(t, 'lessonCount', { n: String(n) });
}

/** A card's latest announcement (LMS redesign R1a, UX-55 row): the first item its subject page shows this learner. */
export interface CardAnnouncement {
  id: string;
  body: string;
}

/** The colour pairs of a subject surface (S2, S7: the automatic colour until its teacher chooses one, wave R1b). */
const subjStyle = (subjectId: string, look?: Look) => subjectVars(subjectId, look);
/** A subject's icon (S7, R1b): its chosen one, else the neutral book. */
const subjIcon = (look?: Look) => icon(look?.icon ?? 'book');
/** LMS redesign R1b: the looks of the subjects a page lists, by subject id (rows of a subject not in it are automatic). */
export type Looks = Map<string, Look>;
/** The school colour as a subject surface (the hero with no subject: first time, all done). */
const SCHOOL_AS_SUBJECT = '--subj:var(--brand);--on-subj:var(--on-brand);--subj-strong:var(--brand-strong);--subj-tint:var(--brand-tint)';

/** One subject card (section 4.1, UX-1; LMS redesign R1a, UX-99): the subject's colour band and icon tile, its
 * title linking to the outline, the teacher line only with a publisher, a decorative ring beside the progress
 * text (UX-29) and one action («ابدأ» / «تابع», named with the lesson), then the latest-announcement line.
 * LMS wave 2, W2-2 (section 8.3, UX-34): once the learner marked one of its lessons, "Done: N of M <lessons>" (or
 * "All done: M <lessons>") in place of the count, and Continue (or Read again) in place of Start. No ring or
 * progress in a preview (UX-31). */
function subjectCard(t: Label, lang: Lang, space: SpaceView, card: LearnerCard, p?: CardProgress, ann?: CardAnnouncement): Html {
  const teacher = card.publisherName ? html`<p class="teacher by">${sentence(t, 'teacherLine', { publisher: t('publisher'), name: card.publisherName })}</p>` : '';
  // LMS wave 8 (L2, UX-90): when what is left waits for an opening date, the card says so as plain text, never as a link.
  const waiting = p ? (p.target ? null : p.waiting ?? null) : null;
  const go = waiting ? null : p?.target ?? card.first;
  const action = (kind: 'start' | 'continue' | 'read-again', lesson: { id: string; title: string }) => {
    const word = t(kind === 'start' ? 'cardStart' : kind === 'continue' ? 'cardContinue' : 'cardReadAgain');
    const name = t(kind === 'start' ? 'startLesson' : kind === 'continue' ? 'cardContinueName' : 'readAgain', { title: lesson.title });
    return html`<a class="button start go-card"${kind === 'start' ? '' : html` data-action="${kind}"`} href="${lessonHref(space, lesson.id)}" aria-label="${name}">${word}</a>`;
  };
  const progress = p ? html`<p class="count done-count" data-done="card">${doneLine(t, lang, p.done, card.count)}</p>` : html`<p class="count muted">${lessonCount(t, lang, card.count)}</p>`;
  const ringed = (done: number) => (space.preview ? '' : ring(done, card.count));
  const side = p && waiting
    ? html`${ringed(p.done)}${progress}${openNextLine(t, lang, waiting, undefined, 'wait')}`
    : p && go
    ? html`${ringed(p.done)}${progress}${action(p.target ? 'continue' : 'read-again', go)}`
    : p
    ? html`${ringed(p.done)}${progress}`
    : card.first
    ? html`${ringed(0)}${progress}${action('start', card.first)}`
    : card.next
    ? html`${progress}${openNextLine(t, lang, card.next, undefined, 'wait')}`
    : html`<p class="none muted">${t('noLessonsYet')}</p>`;
  const line = ann ? annLine(t, space, card.id, ann) : '';
  return html`<li class="card subj" data-subject="${card.id}" style="${subjStyle(card.id, card.look)}">
  <span class="band" aria-hidden="true"></span>
  <div class="body"><span class="sicon">${subjIcon(card.look)}</span><h2 class="title"><a href="${subjectHref(space, card.id)}"><bdi>${card.title}</bdi></a></h2>
  ${teacher}</div>
  <div class="side">${side}</div>${line}
</li>`;
}

/** The announcement line of a card (UX-55 row, UX-99): bell icon, the text cut at 100 code points by the rule of the subject block, one link to the announcements of the subject page. */
function annLine(t: Label, space: SpaceView, subjectId: string, ann: CardAnnouncement): Html {
  const cut = cutText(ann.body);
  return html`
  <p class="ann" data-ann="${ann.id}">${icon('bell')}<span class="sr-only">${t('latestAnnouncement')}: </span><a href="${subjectHref(space, subjectId)}#announcements" dir="auto">${cut.text}${cut.cut ? '…' : ''}</a></p>`;
}

/** "Continue where you stopped" (LMS wave 2, W2-2, section 8, UX-34; LMS redesign R1a, UX-97): the hero on the
 * target subject's colour, after the greeting and the notice, before the due strip. First time (and in every
 * preview): how it works, no link; with a target: the subject · chapter kicker, the lesson, its progress and one
 * link to the lesson; waiting (L2, UX-90): what it waits for as plain text beside a calendar icon, no link;
 * everything started done: one line, no link. A plain link: opening it is a normal open. */
function continueArea(t: Label, lang: Lang, space: SpaceView, area: ContinueArea): Html {
  let inner: Html;
  let style = SCHOOL_AS_SUBJECT;
  const kick = (card: LearnerCard, chapterTitle: string) =>
    html`<p id="continue-subject" class="kick">${subjIcon(card.look)}<span>${sentence(t, 'heroLesson', { subjectTitle: card.title, chapterTitle })}</span></p>`;
  if (area.kind === 'target') {
    style = subjStyle(area.card.id, area.card.look);
    inner = html`${kick(area.card, area.target.chapterTitle)}
<p class="hero-title"><bdi>${area.target.title}</bdi></p>
<p id="continue-progress" data-done="area">${doneLine(t, lang, area.done, area.card.count)}</p>
${ring(area.done, area.card.count, 62)}
<a id="continue-link" class="hero-btn" href="${lessonHref(space, area.target.id)}"><span>${sentence(t, 'continueLink', { title: area.target.title })}</span>${icon('chev', 'flip')}</a>`;
  } else if (area.kind === 'waiting') {
    // LMS wave 8 (L2, UX-90): the subject and its progress, then what it waits for, with no link.
    style = subjStyle(area.card.id, area.card.look);
    inner = html`<p id="continue-subject" class="kick">${subjIcon(area.card.look)}<span><bdi>${area.card.title}</bdi></span></p>
<p id="continue-progress" data-done="area">${doneLine(t, lang, area.done, area.card.count)}</p>
${ring(area.done, area.card.count, 62)}
${openNextLine(t, lang, area.next, 'continue-state', 'hero-state')}`;
  } else if (area.kind === 'all-done') {
    inner = html`<p id="continue-state" class="hero-title hero-state" data-done="area">${icon('check')}<span>${t('everythingDone')}</span></p>`;
  } else {
    inner = html`<p id="continue-state" class="hero-state">${sentence(t, 'continueFirst', { lesson: t('lesson').toLocaleLowerCase(lang) })}</p>`;
  }
  return html`<section id="continue" class="hero" style="${style}" aria-labelledby="continue-heading">
<h2 id="continue-heading" class="sr-only">${t('continueHeading')}</h2>
${inner}
</section>`;
}

/** A learner’s home (LMS redesign R1a, P2, UX-34/UX-54/UX-62 rows, UX-97 to UX-99, UX-103, UX-105): the greeting,
 * the activity notice while lesson activity is on (R2-d, AT-15f: in full once, then folded), the "continue" hero,
 * the due-soon strip (the to-do list's first three items), then exactly the published subjects assigned to them
 * as cards, each with its latest announcement (no announcements block on the home). */
export function learnerHome(
  t: Label, lang: Lang, space: SpaceView, displayName: string, cards: LearnerCard[], notice: NoticeForm | null = null,
  where: { area: ContinueArea; progress: Map<string, CardProgress> } | null = { area: { kind: 'first' }, progress: new Map() },
  /** The latest announcement of each card's subject, by subject id. */
  latest: Map<string, CardAnnouncement> = new Map(),
  /** The request's UTC day (S4: the tags' today / tomorrow / yesterday). */
  today = '',
  /** LMS wave 6: the learner's to-do groups (null: no strip, for a person without the learner role). */
  groups: TodoGroup[] | null = null,
): Html {
  // The continue area (W2-2, section 8.1) is on every learner home and every
  // preview home, also with nothing assigned (the first-time state, AT-5.4);
  // `null` only for a signed-in person without the learner role.
  // The heading carries the kit's subject word, as before (release 1 AT-5.6;
  // contract section 10 keeps kit-word assertions unchanged).
  const list = html`<section class="home-cards">
<h2>${t('assignedToYou')} <span class="muted">· ${t('subject')}</span></h2>
${cards.length
    ? subjectList(t, lang, space, cards, where?.progress, latest)
    : html`<div id="nothing-yet" class="card empty"><span class="disc">${icon('books')}</span><h2>${t('nothingAssigned')}</h2><p>${t('emptyHomeLine')}</p></div>`}
</section>`;
  const body = html`<div class="home-grid">
<p id="greeting">${t('welcome', { name: displayName })}</p>
${notice ? activityNotice(t, notice, learnerUrl(space), Boolean(space.preview)) : ''}
${where ? html`${continueArea(t, lang, space, where.area)}
` : ''}${groups && cards.length ? dueStrip(t, lang, space, groups, today, new Map(cards.map((c) => [c.id, c.look]))) : ''}${list}
</div>`;
  return spacePage(t, lang, space, space.name, body, { current: 'home', bar: true, mainClass: 'home' });
}

/** The cards of the home and of My subjects (the same markup on both). */
function subjectList(t: Label, lang: Lang, space: SpaceView, cards: LearnerCard[], progress: Map<string, CardProgress> | undefined, latest: Map<string, CardAnnouncement>): Html {
  return html`<ul id="my-list" class="cards">${cards.map((card) => subjectCard(t, lang, space, card, progress?.get(card.id), latest.get(card.id)))}</ul>`;
}

/** LMS redesign R1a (S9, UX-102): My subjects, the home's subject cards and nothing else. */
export function mySubjectsPage(t: Label, lang: Lang, space: SpaceView, cards: LearnerCard[], progress: Map<string, CardProgress>, latest: Map<string, CardAnnouncement>): Html {
  const body = html`<h1 class="page-title">${t('mySubjects')}</h1>
${cards.length
    ? subjectList(t, lang, space, cards, progress, latest)
    : html`<div id="nothing-yet" class="card empty"><span class="disc">${icon('books')}</span><h2>${t('nothingAssigned')}</h2><p>${t('emptyHomeLine')}</p></div>`}`;
  return spacePage(t, lang, space, t('mySubjects'), body, { current: 'mySubjects', bar: true, mainClass: 'home' });
}

// ------------------------------------------------------------ to-do list ----
// LMS wave 6, W6-1b (product-contract v2 on PIL-257, sections 5.3 and 5.5;
// ux-plan UX-62, UX-64): the learner's own to-do list. LMS redesign R1a
// (product-contract v2 on PIL-322, UX-34/UX-54/UX-62 rows, UX-98, UX-102): the
// home shows its first three items as the due-soon strip; the full block moved,
// unchanged in content, to /s/<space>/todo; every row carries its group's S6 tag
// (colour + icon + words). The CSS is in layout.ts.

/** How many items of a group show before its fold (section 5.3), and how many the home's strip shows. */
const TODO_SHOWN = 3;
const STRIP_SHOWN = 3;

/** A UTC day as the product shows it (S4): day and month name, the year when it is not this year; the ISO day stays in `datetime`. */
const dueDate = (iso: string, lang: Lang) => html`<bdi dir="${lang === 'ar' ? 'rtl' : 'ltr'}" class="due-date">${dateText(iso, lang)}</bdi>`;

const TODO_HEADING = { overdue: 'todoOverdue', today: 'todoToday', next: 'todoNext7' } as const;
const TODO_ICON = { overdue: 'alert', today: 'clock', next: 'cal' } as const;
const TODO_TAG = { overdue: 'late', today: 'today', next: 'due' } as const;

/** The S6 tag of a to-do item: words + icon + colour pair; the words alone say the state. */
function dueTag(t: Label, lang: Lang, group: TodoGroup['key'], iso: string, today: string): Html {
  const state = TODO_TAG[group];
  const day = html`<time datetime="${iso}">${dayLabel(iso, lang, today || iso)}</time>`;
  const words = state === 'late' ? withMarkup(t, 'tagLate', { date: day }) : state === 'today' ? t('tagToday') : withMarkup(t, 'tagDue', { date: day });
  return html`<span class="tag ${state}">${icon(TODO_ICON[group])}<span>${words}</span></span>`;
}

/** One item (UX-62, UX-102): the subject icon, the title link (a lesson to its page, a chapter to the outline with that chapter open), then its
 * line with the tag, and for a chapter wave 2's done count on wave 2's rule: drawn from the first mark on, so never with no marks and never in the preview. */
function todoItem(t: Label, lang: Lang, space: SpaceView, item: TodoItem, group: TodoGroup['key'], today: string, looks: Looks): Html {
  const href = item.kind === 'lesson' ? lessonHref(space, item.id) : subjectHref(space, item.subjectId, item.id);
  const progress = item.progress && item.progress.done > 0 ? html`
<p class="todo-progress">${doneLine(t, lang, item.progress.done, item.progress.total)}</p>` : '';
  return html`<li class="todo-item" data-kind="${item.kind}" data-item="${item.id}" data-subject="${item.subjectId}" style="${subjStyle(item.subjectId, looks.get(item.subjectId))}"><span class="sicon">${subjIcon(looks.get(item.subjectId))}</span><div class="todo-main"><a class="todo-link" href="${href}"><bdi>${item.title}</bdi></a>
<p class="todo-line">${t(item.kind)} · <bdi>${item.subjectTitle}</bdi> ${dueTag(t, lang, group, item.dueOn, today)}</p>${progress}</div></li>`;
}

/** One group (UX-62): its icon and heading with the full count, the first three items, then up to seven more in a closed native fold that ends with todoCapped when the group has more than it draws. */
function todoGroup(t: Label, lang: Lang, space: SpaceView, g: TodoGroup, today: string, looks: Looks): Html {
  const heading = t(TODO_HEADING[g.key], { n: String(g.count), days: String(TODO_AHEAD_DAYS) });
  const shown = g.items.slice(0, TODO_SHOWN);
  const rest = g.items.slice(TODO_SHOWN);
  const capped = g.count > TODO_MAX_PER_GROUP
    ? html`
<p class="todo-capped">${t('todoCapped', { n: String(g.count - TODO_MAX_PER_GROUP), subject: t('subject').toLocaleLowerCase(lang) })}</p>`
    : '';
  const fold = rest.length
    ? html`
<details class="todo-more"><summary>${t('todoMore', { n: String(rest.length) })}</summary>
<ul class="todo-list">${rest.map((i) => todoItem(t, lang, space, i, g.key, today, looks))}</ul>${capped}
</details>`
    : '';
  return html`<div class="todo-group" data-group="${g.key}">
<h3 id="todo-${g.key}">${icon(TODO_ICON[g.key])}<span>${heading}</span></h3>
<ul class="todo-list">${shown.map((i) => todoItem(t, lang, space, i, g.key, today, looks))}</ul>${fold}
</div>`;
}

/** The to-do block (section 5.3, UX-62), now the to-do page's content; with nothing due, «لا شيء مطلوب الآن». */
export function todoBlock(t: Label, lang: Lang, space: SpaceView, groups: TodoGroup[], today = '', looks: Looks = new Map()): Html {
  return html`<section id="todo" class="card todo-block" aria-labelledby="todo-heading">
<h1 id="todo-heading">${t('todoTitle')}</h1>
${groups.length ? groups.map((g) => todoGroup(t, lang, space, g, today, looks)) : html`<p id="todo-none" class="strip-none">${t('nothingDue')}</p>`}
</section>
`;
}

/** LMS redesign R1a (S9, UX-102): the to-do page. */
export function todoPage(t: Label, lang: Lang, space: SpaceView, groups: TodoGroup[], today: string, looks: Looks = new Map()): Html {
  return spacePage(t, lang, space, t('todoTitle'), todoBlock(t, lang, space, groups, today, looks), { current: 'todo', bar: true });
}

/** The home's due-soon strip (UX-98): the heading and "see all", then the first three items of the list (overdue, then today, then the
 * next days), each one link with the subject icon, title, subject name and tag; with nothing due, «لا شيء مطلوب الآن». In a preview,
 * "see all" keeps its text and place and leads nowhere (the to-do page is not previewable, S9). */
function dueStrip(t: Label, lang: Lang, space: SpaceView, groups: TodoGroup[], today: string, looks: Looks): Html {
  const items = groups.flatMap((g) => g.items.map((item) => ({ item, group: g.key }))).slice(0, STRIP_SHOWN);
  const all = space.preview
    ? html`<a id="todo-all" tabindex="0"${INERT}>${t('seeAll')}${icon('chev', 'flip')}</a>`
    : html`<a id="todo-all" href="${learnerUrl(space, '/todo')}">${t('seeAll')}${icon('chev', 'flip')}</a>`;
  const row = ({ item, group }: (typeof items)[number]) => {
    const href = item.kind === 'lesson' ? lessonHref(space, item.id) : subjectHref(space, item.subjectId, item.id);
    return html`<li class="strip-row" data-group="${group}" data-kind="${item.kind}" data-item="${item.id}" data-subject="${item.subjectId}"><a class="row-link" href="${href}" style="${subjStyle(item.subjectId, looks.get(item.subjectId))}"><span class="sicon">${subjIcon(looks.get(item.subjectId))}</span><span class="t"><bdi>${item.title}</bdi></span><span class="s"><bdi>${item.subjectTitle}</bdi>${dueTag(t, lang, group, item.dueOn, today)}</span></a></li>`;
  };
  return html`<section id="todo" class="strip" aria-labelledby="todo-heading">
<div class="sec-h"><h2 id="todo-heading">${t('dueSoonHeading')}</h2>${all}</div>
${items.length ? html`<ul class="strip-rows">${items.map(row)}</ul>` : html`<p id="todo-none" class="strip-none">${t('nothingDue')}</p>`}
</section>
`;
}

/** A tick (LMS wave 2, UX-28): a sign, never a control, with its words for screen readers; `data-done` marks it for the privacy scans. */
function tick(t: Label, kind: 'lesson' | 'chapter'): Html {
  return html`<span class="tick" data-done="${kind}">${icon('check')}<span class="sr-only">${t(kind === 'lesson' ? 'doneTag' : 'chapterAllDone')}</span></span>`;
}

// ------------------------------------------------------- subject page ----
// LMS redesign wave R2 (product-contract v2 on PIL-322, section 8; ux-plan
// UX-107 to UX-109, UX-114): the subject band, chapter cards with their
// progress, lesson rows with a tick or an empty ring, the material kinds and the
// S6 due tag, locked chapters on the lock surface with their short reason, and
// from 960 px the outline column. The CSS is in layout.ts.

/** The request's UTC day (S4, S6: today / tomorrow / late), from the one clock of the product. */
const todayOf = () => new Date(now()).toISOString().slice(0, 10);

/** A decorative bar (UX-29: the progress is told in words beside it). */
const pbar = (n: number, total: number) =>
  html`<span class="pbar" aria-hidden="true"><span style="width:${total > 0 ? Math.round((100 * Math.min(n, total)) / total) : 0}%"></span></span>`;

/** The icon of each material kind (S5; the video link's is "play"). */
const KIND_ICON: Record<MaterialKind, IconName> = { pdf: 'pdf', image: 'image', video_link: 'play', link: 'link', note: 'note' };

/** A row's material kinds (UX-108): one icon per kind present, with the kind words for screen readers. */
function kindIcons(t: Label, lang: Lang, kinds?: MaterialKind[]): Html | string {
  if (!kinds?.length) return '';
  return html`<span class="kinds">${kinds.map((k) => icon(KIND_ICON[k]))}<span class="sr-only">${t('materialKinds')}: ${kinds.map((k) => t(KIND_LABEL[k])).join(lang === 'ar' ? '، ' : ', ')}</span></span>`;
}

/** The S6 tag of a dated row or chapter on the outline (UX-63 row, R2): late before today unless done, today, else due. */
function outlineTag(t: Label, lang: Lang, iso: string, today: string, done: boolean): Html {
  const group: TodoGroup['key'] = done || iso > today ? 'next' : iso === today ? 'today' : 'overdue';
  return dueTag(t, lang, group, iso, today);
}

/** The chapter before this one in reading order (the nearest earlier chapter with shown lessons), for a later chapter's short reason (R2-A). */
function chapterBefore(steps: SequenceStep[], chapterId: string): string | null {
  const i = steps.findIndex((s) => s.chapterId === chapterId);
  return i > 0 ? steps[i - 1].chapterTitle : null;
}

/** What a chapter card draws for its reader. */
interface CardOpts {
  /** Read as a learner (not a preview): a tick or an empty ring on every row. */
  learner: boolean;
  /** «n من m» and a bar on every card: a learner with at least one mark in the subject (wave 2's "from the first mark on"). */
  progress: boolean;
  today: string;
  lock?: LockReason;
  /** The chapter before it (R2-A). */
  before: string | null;
}

/** One chapter as a native disclosure (section 6.1, UX-6; R2, UX-108/UX-109): the summary holds the state icon of a locked chapter,
 * the label and title, the count or «n من m» with a bar, and, locked, the tag and the short reason, so it shows while folded. */
function chapterBlock(t: Label, lang: Lang, space: SpaceView, ch: OutlineChapter, open: boolean, done: Set<string>, o: CardOpts): Html {
  const lock = o.lock;
  const rows = ch.lessons.map((l) => {
    // LMS wave 4 (section 5.4, UX-45): a locked chapter lists its lessons as plain text (no link, not focusable), each with the hidden tag.
    const link = lock
      ? html`<span class="lock-item" data-lesson="${l.id}"><span class="sr-only">${t('lockedTag')}</span><bdi>${l.title}</bdi></span>`
      : html`<a data-lesson="${l.id}" href="${lessonHref(space, l.id)}"><bdi>${l.title}</bdi></a>`;
    const isDone = done.has(l.id);
    const mark = isDone ? tick(t, 'lesson') : o.learner ? html`<span class="ring0" aria-hidden="true"></span>` : '';
    const due = l.due_on ? outlineTag(t, lang, l.due_on, o.today, isDone) : '';
    const cls = ['row', isDone ? 'is-done' : '', l.due_on ? 'due-dated' : ''].filter(Boolean).join(' ');
    return html`<li class="${cls}">${mark}<span class="rt">${link}${kindIcons(t, lang, l.kinds)}${due}</span></li>`;
  });
  const list = ch.lessons.length ? html`<ol class="list">${rows}</ol>` : html`<p class="none muted">${t('noLessonsYet')}</p>`;
  const n = ch.lessons.filter((l) => done.has(l.id)).length;
  const all = ch.lessons.length > 0 && n === ch.lessons.length;
  const allDone = all ? html` ${tick(t, 'chapter')}` : '';
  const count = o.progress
    ? html`<span class="count muted">${sentence(t, 'chapterProgress', { n: String(n), total: String(ch.lessons.length) })}</span>${pbar(n, ch.lessons.length)}`
    : html`<span class="count muted">${lessonCount(t, lang, ch.lessons.length)}</span>`;
  const lockIco = lock ? html`<span class="lock-ico">${icon(lock.kind === 'date' ? 'cal' : 'lock')}</span>` : '';
  const lockLine = lock ? html`<span class="lock-line">${lockTag(t)} ${reasonSpans(t, lang, lock, o.before)}</span>` : '';
  const due = ch.due_on ? outlineTag(t, lang, ch.due_on, o.today, all) : '';
  const cls = lock ? 'card fold locked' : 'card fold';
  const flags = raw(`${lock ? ' data-locked' : ''}${open ? ' open' : ''}`);
  return html`<details class="${cls}" id="chapter-${ch.id}" data-chapter="${ch.id}"${flags}>
  <summary><span class="mark" aria-hidden="true"></span>${lockIco}<span class="head"><span class="muted">${t('chapter')}</span> <bdi class="title">${ch.title}</bdi>${allDone}${due}</span> ${count}${lockLine}</summary>
  ${list}
</details>`;
}

// ------------------------------------------------------ chapters in order ----
// LMS wave 4, W4-1a (product-contract v2 on PIL-238, section 5.4; ux-plan
// UX-45 to UX-47). Drawn only for a person reading a subject in order as a
// learner (or a preview's made-up learner): with the setting off, or for
// anyone else, every page is exactly today's, style included.

/** The style of the order box, the tag, the reasons, the locked lessons, the locked page and the locked Next (UX-45 to UX-47, UX-50). */
const ORDER_CSS = `.order-box{display:flex;flex-direction:column;gap:8px;margin:8px 0 12px}
.order-box p{margin:0}
a.button.go-to{display:flex;align-items:center;justify-content:center;width:100%;min-height:48px;min-width:44px;box-sizing:border-box;text-align:center;background:var(--brand-strong);overflow-wrap:anywhere}
@media (min-width:700px){a.button.go-to{width:auto;align-self:flex-start;max-width:100%}}
.lock-reason{color:var(--ink);font-size:.9rem;font-weight:400;overflow-wrap:anywhere;min-width:0}
details.fold .lock-line{flex:1 0 100%;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;min-width:0}
details.fold .list .lock-item{display:flex;align-items:center;min-height:44px;color:var(--ink);overflow-wrap:anywhere;min-width:0}
.next-locked{display:flex;flex-direction:column;gap:4px;padding:12px 0;border:0;background:none;color:var(--ink);overflow-wrap:anywhere;min-width:0}
.next-locked .lock-tag{align-self:flex-start}`;
const orderStyle = html`<style>${raw(ORDER_CSS)}</style>`;

/** The tag "Locked" (S6): words, the lock icon and the lock colour pair. */
const lockTag = (t: Label) => html`<span class="lock-tag">${icon('lock')}<span>${t('lockedTag')}</span></span>`;

/** A product sentence whose values are ready markup (each already isolated). */
function withMarkup(t: Label, key: LabelKey, values: Record<string, Html | (Html | string)[]>): (Html | string | (Html | string)[])[] {
  const names = Object.keys(values);
  const markers = Object.fromEntries(names.map((n, i) => [n, `\u0001${i}\u0002`]));
  return t(key, markers).split(/\u0001(\d+)\u0002/).map((part, i) => (i % 2 === 1 ? values[names[Number(part)]] : part));
}

// ------------------------------------------------------- opening dates ----
// LMS wave 8, W8-1b (product-contract v2 on PIL-299, sections 3.3 and 3.5;
// ux-plan UX-88 to UX-91): a chapter not open yet by its date carries wave 4's
// tag, with the date line first and wave 4's line after it when both apply
// (C4). LMS redesign R2 (section 5 lock-text row): both lines are the short ones.

/** Each reason on its own line in the outline's summary and on the locked page. */
const DATE_CSS = `.lock-reasons{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 100%}
.open-next{margin:0;overflow-wrap:anywhere}
.open-next .due-date,.lock-reason[data-reason=date] .due-date{white-space:nowrap}`;
const dateStyle = html`<style>${raw(DATE_CSS)}</style>`;

/** Whether a reason carries an opening date. */
const dateOf = (r: LockReason): string | null => (r.kind === 'date' ? r.opensOn : r.opensOn ?? null);

/** A chapter's short reasons (section 5 lock-text row, UX-109): the date line first, then the order line when both apply (C4). The
 * outline and the locked page draw exactly this, so they say the same. */
function reasonSpans(t: Label, lang: Lang, r: LockReason, before: string | null): Html {
  const date = dateOf(r);
  const dated = date ? html`<span class="lock-reason" data-reason="date">${withMarkup(t, 'lockDateShort', { date: dueDate(date, lang) })}</span>` : '';
  const order = r.kind === 'date' ? '' : html`<span class="lock-reason">${lockReasonText(t, lang, r, before)}</span>`;
  return html`<span class="lock-reasons">${dated}${dated && order ? ' ' : ''}${order}</span>`;
}

/** "Next: <chapter>: <title>, opens on <date>." (openNext, L2, UX-90): plain text, never a link. */
function openNextLine(t: Label, lang: Lang, next: WaitingFor, id?: string, cls?: string): Html {
  // LMS redesign R1a (UX-97, UX-90): beside a calendar icon, still plain text.
  return html`${dateStyle}<p${id ? html` id="${id}"` : ''} class="open-next${cls ? ` ${cls}` : ''}">${icon('cal')}<span>${withMarkup(t, 'openNext', { title: html`<bdi>${next.title}</bdi>`, date: dueDate(next.date, lang) })}</span></p>`;
}

/** An order reason, short (R2): «يُتاح الوصول بعد إنهاء «<chapter>» · المتبقّي: <count>»; the first locked chapter names the blocking
 * chapter, a later one the chapter right before it (R2-A); the count is wave 4's (lockedCount / lockedCountOne). */
function lockReasonText(t: Label, lang: Lang, r: Exclude<LockReason, { kind: 'date' }>, before: string | null): (Html | string | (Html | string)[])[] {
  const count = r.left === 1
    ? sentence(t, 'lockedCountOne', { lesson: t('lesson').toLocaleLowerCase(lang) })
    : sentence(t, 'lockedCount', { n: String(r.left) });
  const title = r.kind === 'first' ? r.blocking.title : before ?? '';
  return withMarkup(t, 'lockOrderShort', { title: html`<bdi>${title}</bdi>`, count: [...count] });
}

/** "Go to: <title>": the one lesson to do now, a button-styled link (UX-45, UX-46). */
const goToLink = (t: Label, space: SpaceView, target: { id: string; title: string }) =>
  html`<a id="go-to" class="button go-to" href="${lessonHref(space, target.id)}"><span>${sentence(t, 'goTo', { title: target.title })}</span></a>`;

/** The order box under the band (section 5.4, UX-45), outside the folds: the order line and, while any chapter is locked, "Go to". */
function orderBox(t: Label, lang: Lang, space: SpaceView, locks: ChapterLocks): Html {
  const line = t('orderLine', { chapter: t('chapter').toLocaleLowerCase(lang), lesson: t('lesson').toLocaleLowerCase(lang) });
  return html`
<section id="order-box" class="order-box">${orderStyle}<p id="order-line">${line}</p>${locks.goTo ? goToLink(t, space, locks.goTo) : ''}</section>`;
}

/** "Done: N of M <lessons>", or "All done: M <lessons>" when N = M (section 5): the band's progress text, and from W2-2 the home's. */
function doneLine(t: Label, lang: Lang, n: number, total: number): (Html | string)[] {
  const digits = (v: number) => html`<bdi dir="ltr" class="nowrap">${String(v)}</bdi>`;
  // The total with the plural kit word (AT-1.6); for one, the count line of today.
  const count = html`${total === 1 ? lessonCount(t, lang, 1) : sentence(t, 'doneCount', { n: String(total) })}`;
  return n >= total
    ? marked(t, 'allDone', { count, total: digits(total) })
    : marked(t, 'doneProgress', { n: digits(n), count, total: digits(total) });
}

/** Which chapters open (sections 6.1 to 6.3): three or fewer, all; more, none,
 * or all with ?open=all, or the one chapter of this subject ?open= names
 * (any other value is ignored). */
export function openChapters(parts: OutlineChapter[], open: string | undefined): Set<string> {
  if (parts.length <= 3 || open === 'all') return new Set(parts.map((ch) => ch.id));
  const one = parts.find((ch) => ch.id === open);
  return new Set(one ? [one.id] : []);
}

/** The subject a reading page shows: its row, with the look keys and the teacher's name (R2, one read). */
export interface SubjectHead {
  id: string;
  title: string;
  look_colour?: string | null;
  look_icon?: string | null;
  publisher_name?: string | null;
}

/** The subject band (UX-107): the subject colour with onSubject text, the icon tile, the title (h1), the teacher, then for a learner
 * with marks the progress text and a decorative bar (else the lesson count; never progress in a preview), and «continue» to the first
 * lesson not done and open now (R2-C), «ابدأ» with no mark yet. */
function subjectBand(t: Label, lang: Lang, space: SpaceView, head: SubjectHead, steps: SequenceStep[], done: Set<string>, locks: ChapterLocks | null, learner: boolean): Html {
  const look = lookOf(head.id, head.look_colour, head.look_icon);
  const teacher = head.publisher_name ? html`<p class="teacher by">${sentence(t, 'teacherLine', { publisher: t('publisher'), name: head.publisher_name })}</p>` : '';
  const progress = learner && done.size > 0
    ? html`<p id="done-progress" class="band-progress">${doneLine(t, lang, done.size, steps.length)}</p>${pbar(done.size, steps.length)}`
    : html`<p class="band-count">${lessonCount(t, lang, steps.length)}</p>`;
  const target = steps.find((s) => !done.has(s.id) && !locks?.locked.has(s.chapterId));
  const go = target
    ? html`<a id="band-continue" class="band-btn" href="${lessonHref(space, target.id)}"><span>${sentence(t, learner && done.size > 0 ? 'continueLink' : 'startLesson', { title: target.title })}</span>${icon('chev', 'flip')}</a>`
    : '';
  return html`<section id="subject-band" class="sband" aria-labelledby="subject-title"><span class="sicon">${icon(look.icon)}</span><div class="sb-head"><p class="kick">${t('subject')}</p>
<h1 id="subject-title" dir="auto">${head.title}</h1>${teacher}</div>${progress}${go}</section>`;
}

/** The outline column (UX-114), from 960 px beside the chapters: each chapter with its state icon and words, linking to its card. */
function outlineColumn(t: Label, space: SpaceView, head: SubjectHead, parts: OutlineChapter[], done: Set<string>, locks: ChapterLocks | null, learner: boolean): Html {
  const items = parts.map((ch) => {
    const lock = locks?.locked.get(ch.id);
    const all = learner && ch.lessons.length > 0 && ch.lessons.every((l) => done.has(l.id));
    const state = lock
      ? html`${icon(lock.kind === 'date' ? 'cal' : 'lock')}<bdi>${ch.title}</bdi><span class="sr-only"> · ${t('lockedTag')}</span>`
      : all ? html`${icon('check')}<bdi>${ch.title}</bdi><span class="sr-only"> · ${t('chapterAllDone')}</span>` : html`<span class="dot" aria-hidden="true"></span><bdi>${ch.title}</bdi>`;
    return html`<li${lock ? html` class="locked"` : all ? html` class="all"` : ''}><a href="${subjectHref(space, head.id, ch.id)}">${state}</a></li>`;
  });
  return html`<nav id="outline-col" class="ocol" aria-label="${t('outlineNav')}"><ol>${items}</ol></nav>`;
}

/** A subject (LMS redesign R2, P3): the band, the order box, the announcements, the quizzes, then the chapters, each with its lessons in
 * order, folded when there are more than three; from 960 px the outline column beside the chapters.
 * LMS wave 2: `marks` holds the ids of the lessons the person reading as a learner marked done (undefined for anyone else and in a
 * preview); only lessons of this outline count (AT-3.6). */
export function subjectPage(
  t: Label, lang: Lang, space: SpaceView, head: SubjectHead, parts: OutlineChapter[], open?: string, marks?: Set<string>,
  locks: ChapterLocks | null = null,
  announcements: Html | string = '',
  /** LMS wave 7 (section 5.1, UX-72): the quiz section, after the announcements and before the outline. */
  quizzes: Html | string = '',
): Html {
  const opened = openChapters(parts, open);
  const steps = lessonSequence(parts);
  const done = new Set(steps.map((s) => s.id).filter((id) => marks?.has(id)));
  const learner = Boolean(marks) && !space.preview;
  const today = todayOf();
  const o = (ch: OutlineChapter): CardOpts => ({ learner, progress: learner && done.size > 0, today, lock: locks?.locked.get(ch.id), before: chapterBefore(steps, ch.id) });
  // LMS wave 4: `locks` only for a subject in order read as a learner (or a preview's made-up learner); null draws no lock.
  const blocks = parts.length ? parts.map((ch) => chapterBlock(t, lang, space, ch, opened.has(ch.id), done, o(ch))) : html`<p class="card muted">${t('nothingHere')}</p>`;
  const fold = parts.length > 3
    ? html`<p id="fold-all" class="fold-all"><a id="expand-all" class="button plain" href="${learnerUrl(space, `/learn/${head.id}?open=all`)}">${t('expandAll')}</a><a id="collapse-all" class="button plain" href="${learnerUrl(space, `/learn/${head.id}?open=none`)}">${t('collapseAll')}</a></p>`
    : '';
  const lockedAny = locks && locks.locked.size ? html`${orderStyle}${dateStyle}` : '';
  const body = html`<div class="s-page" style="${subjectVars(head.id, lookOf(head.id, head.look_colour, head.look_icon))}">${subjectBand(t, lang, space, head, steps, done, locks, learner)}${lockedAny}${locks?.inOrder ? orderBox(t, lang, space, locks) : ''}${announcements}${quizzes}
${fold}
<div class="s-cols">${parts.length ? outlineColumn(t, space, head, parts, done, locks, learner) : ''}<div id="outline">${blocks}</div></div></div>`;
  return spacePage(t, lang, space, head.title, body, { bar: true, mainClass: 'pg-s' });
}

export const KIND_LABEL: Record<MaterialKind, LabelKey> = {
  pdf: 'kindPdf',
  image: 'kindImage',
  video_link: 'kindVideo',
  link: 'kindLink',
  note: 'kindNote',
};

/** One material as it is read on the publisher's lesson editor, which adds its own controls after it (staff pages keep their layout, S11). */
export function materialItem(t: Label, space: SpaceView, m: MaterialRow, controls: Html | string = ''): Html {
  const head = html`<div class="kind muted">${t(KIND_LABEL[m.kind])}</div><div class="title" dir="auto">${m.title}</div>`;
  const file = `/s/${space.id}/file/${m.id}`;
  let content: Html | string = '';
  if (m.kind === 'pdf') {
    content = html`<a class="open" href="${file}">${t('open')}</a>`;
  } else if (m.kind === 'image') {
    content = html`<img class="preview" src="${file}" alt="${m.title}"><a class="open" href="${file}">${t('open')}</a>`;
  } else if (m.kind === 'video_link' || m.kind === 'link') {
    const url = externalUrl(m.url ?? '');
    content = url
      ? html`<a class="open" href="${url}" target="_blank" rel="noopener noreferrer">${t('openNewTab')}</a>
  <bdi class="muted url" dir="ltr">${new URL(url).host}</bdi>`
      : html`<p class="muted">${t('linkUnusable')}</p>`;
  } else if (m.kind === 'note') {
    content = html`<div class="note" dir="auto">${m.note_text ?? ''}</div>`;
  }
  return html`<li class="card" data-kind="${m.kind}" data-id="${m.id}">${head}${content}${controls}</li>`;
}

/** One material on the lesson page (LMS redesign R2, UX-110): the type tile, the title, the type word and the "open" word, the whole
 * card one link (a PDF or an image opens its file, a link or a video link its address in a new tab, as before; the video a play card);
 * a note is a text block with its words (R2-E); an image keeps its picture under the card's link. */
function materialCard(t: Label, space: SpaceView, m: MaterialRow): Html {
  const tile = html`<span class="mtile">${icon(KIND_ICON[m.kind])}</span>`;
  const words = (extra: Html | string = '') => html`<span class="mt"><span class="title" dir="auto">${m.title}</span><span class="kind">${t(KIND_LABEL[m.kind])}${extra}</span></span>`;
  const file = `/s/${space.id}/file/${m.id}`;
  if (m.kind === 'note') {
    return html`<li class="card mat note-block" data-kind="note" data-id="${m.id}"><div class="mhead">${tile}${words()}</div><div class="note" dir="auto">${m.note_text ?? ''}</div></li>`;
  }
  if (m.kind === 'pdf' || m.kind === 'image') {
    const picture = m.kind === 'image' ? html`<img class="preview" src="${file}" alt="${m.title}">` : '';
    return html`<li class="card mat" data-kind="${m.kind}" data-id="${m.id}"><a class="mat-link open" href="${file}">${tile}${words()}<span class="go-word">${t('open')}${icon('chev', 'flip')}</span></a>${picture}</li>`;
  }
  const url = externalUrl(m.url ?? '');
  if (!url) return html`<li class="card mat" data-kind="${m.kind}" data-id="${m.id}"><div class="mhead">${tile}${words()}</div><p class="muted">${t('linkUnusable')}</p></li>`;
  const host = html` · <bdi class="url" dir="ltr">${new URL(url).host}</bdi>`;
  return html`<li class="card mat" data-kind="${m.kind}" data-id="${m.id}"><a class="mat-link open${m.kind === 'video_link' ? ' play' : ''}" href="${url}" target="_blank" rel="noopener noreferrer">${tile}${words(host)}<span class="go-word">${t('openNewTab')}${icon('chev', 'flip')}</span></a></li>`;
}

/** Where a lesson sits in its subject's sequence (section 5.1). */
export interface LessonPlace {
  index: number;
  steps: SequenceStep[];
}

/** The way on (section 5.2, UX-4, UX-5; LMS redesign R2, UX-111): Next (the existing next-link text, its chapter on a second
 * line when it crosses into another) as the strongest element, then Previous and «العودة إلى «<subject>»» outlined (the way back in
 * Previous's place on the first lesson); on the last lesson the end sentence, «العودة إلى «<subject>»» as the strong one (once),
 * then Previous and Home. Every way back to the subject opens this lesson's chapter. Plain links only: nothing is prefetched,
 * because opening a lesson may record it. */
function lessonNav(t: Label, lang: Lang, space: SpaceView, subject: { id: string; title: string }, lesson: LessonRow, place: LessonPlace, locks: ChapterLocks | null = null): Html {
  const next = place.steps[place.index + 1];
  // LMS wave 4 (section 5.4, UX-47): when Next leads into a locked chapter, a plain block in its place (not a link, not focusable).
  const nextLock = next && locks?.locked.get(next.chapterId);
  const previous = place.steps[place.index - 1];
  const forward = lang === 'ar' ? '←' : '→';
  const backward = lang === 'ar' ? '→' : '←';
  const back = (strong: boolean) => html`<a id="back-to-outline" class="go back ${strong ? 'btn-strong' : 'btn-quiet'}" href="${subjectHref(space, subject.id, lesson.chapter_id)}"><span>${withMarkup(t, 'backToSubject', { title: html`<bdi>${subject.title}</bdi>` })}</span></a>`;
  // When Next crosses into another chapter, that chapter goes on a second line of the same link.
  const crossing = next && next.chapterId !== lesson.chapter_id ? html`<span class="line2">${sentence(t, 'chapterLine', { title: next.chapterTitle })}</span>` : '';
  const nextLink = nextLock
    ? html`<div id="next-locked" class="next-locked">${orderStyle}${dateStyle}<span class="line1">${sentence(t, 'nextLesson', { title: next.title })}</span>${lockTag(t)}${reasonSpans(t, lang, nextLock, chapterBefore(place.steps, next.chapterId))}</div>`
    : next
    ? html`<a id="next-lesson" class="go next" href="${lessonHref(space, next.id)}"><span class="line1">${sentence(t, 'nextLesson', { title: next.title })}</span>${crossing}<span class="arrow" aria-hidden="true">${forward}</span></a>`
    : '';
  const previousLink = previous
    ? html`<a id="previous-lesson" class="go prev" href="${lessonHref(space, previous.id)}"><span class="arrow" aria-hidden="true">${backward}</span><span class="line1">${sentence(t, 'previousLesson', { title: previous.title })}</span></a>`
    : '';
  const rows = next
    ? html`${nextLink}<div class="pager">${previousLink}${back(false)}</div>`
    : html`<p id="last-lesson" class="done" role="status">${sentence(t, 'lastLesson', { title: subject.title })}</p>
${back(true)}<div class="pager">${previousLink}<a id="end-home" class="go back btn-quiet" href="${learnerUrl(space)}">${t('home')}</a></div>`;
  return html`<nav id="lesson-nav" class="${next ? 'way-on mid' : 'way-on'}" aria-label="${t('lessonNav')}">${rows}</nav>`;
}

/** The done block of a lesson page (LMS wave 2, section 4): for a person reading
 * as a learner, their own state, and the status line of a press only when it
 * matches the stored state (the router decides); in a preview, "Mark as done"
 * inert (UX-31). Nobody else gets one. */
export type DoneBlock =
  | { kind: 'learner'; done: boolean; status: 'done' | 'not-done' | 'failed' | null; change?: OpenChange | null }
  | { kind: 'inert' };

/** LMS wave 4, W4-1b (section 5.4): what a press changed in a subject in order,
 * shown after wave 2's sentence only when it changed what is open: the first
 * chapter a mark opened, or the lesson's own chapter after an undo locked what follows. */
export type OpenChange = { kind: 'opened' | 'relocked'; title: string };

const CHANGE_KEY = { opened: 'markedOpened', relocked: 'markedRelocked' } as const;

const STATUS_KEY = { done: 'markedDone', 'not-done': 'markedNotDone', failed: 'markFailed' } as const;

/** The block's and the "Done" tag's style, drawn with the block (as the
 * preview banner does), so pages without a done block carry none of it. */
const DONE_CSS = `.done-block{display:flex;flex-direction:column;gap:12px;margin:24px 0 0;border-radius:12px}
.done-block:focus{outline:3px solid #1b1f24;outline-offset:4px}
.done-block>*{margin:0}
.done-block form{display:flex}
.done-block button{flex:1 1 auto;display:flex;align-items:center;justify-content:center;min-height:48px;min-width:44px;background:var(--brand-strong);font-size:1.05rem}
.done-block button.undo{min-height:44px;background:#fff;color:var(--brand-strong);border:2px solid var(--brand-strong);font-size:1rem}
@media (min-width:700px){.done-block button{flex:0 1 auto;min-width:240px}}
.done-now{display:flex;align-items:center;gap:8px;font-weight:700;color:#0f5132}
.done-now .tick{flex:0 0 auto;color:#1a7f37;font-weight:700}
.done-tag{display:inline-flex;align-items:center;gap:6px;margin-top:8px!important;padding:2px 12px;border:1px solid #2f7d4a;border-radius:999px;background:#e8f5ec;color:#0f5132;font-weight:600;font-size:.9rem}
.mark-hint{font-size:.875rem;color:var(--muted)}`;
const doneStyle = html`<style>${raw(DONE_CSS)}</style>`;

/** The "well done" card's style (LMS redesign R3), drawn with the card only. Its pop (at most 450 ms, S14) is none under
 * reduced motion. */
const WD_CSS = `.wd{display:grid;justify-items:center;gap:10px;margin:8px 0 16px;padding:20px 16px;text-align:center;background:var(--surface);border:2px solid var(--subj-strong);border-radius:16px;animation:wdpop .42s ease-out}
.wd>*{margin:0}
.wd .disc{background:var(--subj-tint);color:var(--subj-strong)}
.wd h2{font-size:1.25rem}
.wd h2:focus{outline:3px solid var(--subj-strong);outline-offset:4px}
.wd .pbar,.wd a.go{justify-self:stretch}
@keyframes wdpop{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.wd{animation:none}}`;

/** The block after the materials (UX-27): it takes focus when the page opens at #done-state, after a press. */
function doneBlock(t: Label, space: SpaceView, lessonId: string, d: DoneBlock): Html {
  // LMS redesign R3 (ux-plan section 2, markHint): the marks are the learner's only; a preview shows the same line (W3a AT-2).
  const hint = html`<p class="mark-hint">${t('markHint')}</p>`;
  if (d.kind === 'inert') {
    return html`
<section id="done-state" class="done-block" tabindex="-1">${doneStyle}<button type="button" id="done-control"${INERT}>${t('markDone')}</button>${hint}</section>`;
  }
  const status = d.status
    ? html`<p id="done-status" class="${d.status === 'failed' ? 'error' : 'done'}" role="status">${t(STATUS_KEY[d.status])}${d.change ? html` <span id="open-change" data-change="${d.change.kind}">${sentence(t, CHANGE_KEY[d.change.kind], { title: d.change.title })}</span>` : ''}</p>`
    : '';
  const now = d.done ? html`<p class="done-now" data-done="block"><span class="tick" aria-hidden="true">✓</span><span>${t('doneTag')}</span></p>` : '';
  const control = html`<form id="done-control" method="post" action="${`/s/${space.id}/read/${lessonId}/done`}"><input type="hidden" name="state" value="${d.done ? 'not-done' : 'done'}"><button type="submit"${d.done ? html` class="undo"` : ''}>${t(d.done ? 'markNotDone' : 'markDone')}</button></form>`;
  return html`
<section id="done-state" class="done-block" tabindex="-1">${doneStyle}${status}${now}${control}${hint}</section>`;
}

/** The "well done" card (LMS redesign R3, product-contract section 9, P5, UX-118): at the top of the lesson page in the
 * GET after the press that finished the chapter, from the viewer's own marks. A role=status region whose heading takes
 * focus from the address (#well-done); a star disc, the subject's progress text with a decorative bar, and one filled
 * button: «ابدأ «<next chapter>»» when it is open for the viewer, otherwise «العودة إلى «<subject>»». The done block
 * (#done-state) stays after it. Its pop is off under reduced motion (the shared rule in layout.ts). */
function wellDoneCard(t: Label, lang: Lang, space: SpaceView, subject: { id: string; title: string }, chapterId: string, w: WellDone): Html {
  const go = w.next
    ? html`<a id="well-done-go" class="go btn-strong" href="${lessonHref(space, w.next.lessonId)}"><span>${withMarkup(t, 'startChapter', { title: html`<bdi>${w.next.title}</bdi>` })}</span></a>`
    : html`<a id="well-done-go" class="go btn-strong" href="${subjectHref(space, subject.id, chapterId)}"><span>${withMarkup(t, 'backToSubject', { title: html`<bdi>${subject.title}</bdi>` })}</span></a>`;
  return html`<section id="well-done-card" class="wd" role="status" aria-labelledby="well-done"><style>${raw(WD_CSS)}</style><span class="disc wd-star">${icon('star')}</span>
<h2 id="well-done" tabindex="-1">${withMarkup(t, 'wellDone', { title: html`<bdi>${w.chapterTitle}</bdi>` })}</h2>
<p class="wd-progress"><bdi>${subject.title}</bdi> · <span>${doneLine(t, lang, w.done, w.total)}</span></p>${pbar(w.done, w.total)}
${go}</section>`;
}

/** The breadcrumb of a lesson (R2, UX-111): subject › chapter, the kit words kept for screen readers. */
function crumbs(t: Label, space: SpaceView, subject: { id: string; title: string }, lesson: LessonRow): Html {
  return html`<nav id="trail" class="trail crumbs" aria-label="${t('subject')} · ${t('chapter')}"><a href="${subjectHref(space, subject.id, lesson.chapter_id)}"><span class="sr-only">${t('subject')}: </span><bdi>${subject.title}</bdi></a><span class="sep" aria-hidden="true">›</span><span><span class="sr-only">${t('chapter')}: </span><bdi>${lesson.chapter_title}</bdi><span class="sr-only"> · ${t('lesson')}</span></span></nav>`;
}

/** A lesson (LMS redesign R2, P4, UX-111): the breadcrumb, the title and its place line ("<lesson> N / M", with wave 2's "Done" tag),
 * the learner's notice while lesson activity is on (R2-d, in the same response that is recorded, AT-15f; wave 1: in full once, then
 * folded), the intro, the material cards, then the done block (UX-27) and the way on; from 960 px the materials beside a side column
 * with the done block and the way on. */
export function lessonPage(
  t: Label,
  lang: Lang,
  space: SpaceView,
  v: { subject: SubjectHead; lesson: LessonRow; materials: MaterialRow[]; place: LessonPlace; notice?: NoticeForm | null; done?: DoneBlock | null; locks?: ChapterLocks | null; well?: WellDone | null },
): Html {
  const { title, body_text: intro } = v.lesson;
  const well = v.well ? wellDoneCard(t, lang, space, { id: v.subject.id, title: v.subject.title }, v.lesson.chapter_id, v.well) : '';
  const top = { id: v.subject.id, title: v.subject.title };
  const files = v.materials;
  const introBlock = intro ? html`<p class="body" dir="auto">${intro}</p>` : '';
  const list = files.length
    ? html`<ol id="items" class="items mats">${files.map((m) => materialCard(t, space, m))}</ol>`
    : html`<p class="card muted">${t('nothingHere')}</p>`;
  const where = `${v.place.index + 1} / ${v.place.steps.length}`;
  const tag = v.done?.kind === 'learner' && v.done.done
    ? html`
<p id="done-tag" class="done-tag" data-done="tag"><span aria-hidden="true">✓</span><span>${t('doneTag')}</span></p>`
    : '';
  const body = html`<div class="l-page" style="${subjectVars(v.subject.id, lookOf(v.subject.id, v.subject.look_colour, v.subject.look_icon))}">${well}${crumbs(t, space, top, v.lesson)}
<div id="lesson-head" class="title-block">
<h1 id="lesson-title" dir="auto">${title}</h1>
<p id="lesson-place" class="muted">${sentence(t, 'lessonPlace', { place: where })}</p>${tag}
</div>
${v.notice ? activityNotice(t, v.notice, lessonHref(space, v.lesson.id), Boolean(space.preview)) : ''}
${introBlock}
<div class="l-cols"><section class="l-mats" aria-labelledby="mats-heading"><h2 id="mats-heading">${t('material')}</h2>
${list}</section><div class="l-side">${v.done ? doneBlock(t, space, v.lesson.id, v.done) : ''}
${lessonNav(t, lang, space, top, v.lesson, v.place, v.locks)}</div></div></div>`;
  return spacePage(t, lang, space, title, body, { bar: true, mainClass: 'pg-l' });
}

/** A locked lesson opened by its address (LMS wave 4, section 5.4; wave 8, UX-89; LMS redesign R2, P6, UX-112): the breadcrumb, then
 * an icon disc (lock, or calendar when only a date locks it), the title, the tag, the same short reason as the outline, and one button
 * to the subject page (which opens the blocking chapter, or for a date the chapter of the page). Nothing of the content: no intro,
 * materials, done block, Next or Previous. Nothing is recorded. `steps` (the reading sequence of the subject) names the chapter
 * before a later locked one, as on the outline (R2-A). */
export function lockedLessonPage(
  t: Label,
  lang: Lang,
  space: SpaceView,
  v: { subject: SubjectHead; lesson: LessonRow; reason: LockReason; locks: ChapterLocks; steps: SequenceStep[] },
): Html {
  const top = { id: v.subject.id, title: v.subject.title };
  const dated = v.reason.kind === 'date';
  // As before R2: a date sends back to the lesson's chapter (#back-to-subject, UX-89), the order rule to the blocking one (#back-to-outline).
  const byDate = dateOf(v.reason) !== null;
  const back = subjectHref(space, top.id, byDate ? v.lesson.chapter_id : v.locks.blocking ?? v.lesson.chapter_id);
  const body = html`<div class="l-page" style="${subjectVars(v.subject.id, lookOf(v.subject.id, v.subject.look_colour, v.subject.look_icon))}">${crumbs(t, space, top, v.lesson)}
<section id="locked-lesson" class="locked-page" data-locked>${orderStyle}${dateStyle}<span class="disc">${icon(dated ? 'cal' : 'lock')}</span>
<h1 id="lesson-title" dir="auto">${v.lesson.title}</h1>
<p id="lock-tag">${lockTag(t)}</p>
<p id="lock-reason" class="lock-reason">${reasonSpans(t, lang, v.reason, chapterBefore(v.steps, v.lesson.chapter_id))}</p>
<p class="lp-go"><a id="${byDate ? 'back-to-subject' : 'back-to-outline'}" class="go back btn-strong" href="${back}"><span>${withMarkup(t, 'backToSubject', { title: html`<bdi>${top.title}</bdi>` })}</span></a></p>
</section></div>`;
  return spacePage(t, lang, space, v.lesson.title, body, { bar: true, mainClass: 'pg-l' });
}
