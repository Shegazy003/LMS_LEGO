// LMS wave 7, W7-2 (product-contract v2 on PIL-261, sections 5.1 to 5.4 and
// 5.6; ux-plan UX-72 to UX-74, UX-76 to UX-79): the learners side of quizzes.
// The quiz section of a subject page, the take page and the result page. The
// preview draws the same functions with its own addresses (learnerUrl).
// Plain HTML that works without script, and no script element at all: the
// take page carries no part of the key (no marker of the right answer in any
// tag, attribute or order; answers in the teachers order with random ids),
// and the server scores the sending. A refused sending shows its message at
// the top (role="alert", autofocus) with the answers that still fit checked.
// Teacher text is only shown as escaped text: titles in <bdi>, question and
// answer texts with dir="auto" (a line break shows through CSS pre-line).
// The result page reuses quizResultBody (W7-1), the same drawer as the
// teachers answers page. The CSS is the `/* wave 7 quizzes */` block.
import { html, raw } from 'hono/html';
import { utcDate } from '../access.ts';
import { icon } from '../icons.ts';
import type { Label, Lang } from '../labels.ts';
import type { LearnerQuizRow, QuizQuestion } from '../quiz.ts';
import { sentence, type Html } from './layout.ts';
import { spacePage } from './learn.ts';
import { filled, quizResultBody } from './quizzes.ts';
import { learnerUrl, type SpaceView } from './space.ts';

/** Items shown before the fold on the subject page (section 5.1). */
export const QUIZ_SECTION_SHOWN = 5;

const title = (text: string) => html`<bdi>${text}</bdi>`;

/** LMS redesign R3 (UX-116): the quiz cards' style, drawn with the take and result pages only (S13: the shared style of
 * every other page stays as it was). Below 600 px the track shows one card at a time (R3-A); the chosen answer is marked
 * by a thicker border as well as the native radio, not by colour alone. */
const QUIZ_CSS = `.qtrack{display:grid;gap:12px}
.qcard{position:relative;display:grid;gap:10px;align-content:start;min-width:0;padding:16px;background:var(--surface);border:1px solid var(--line);border-radius:16px}
.qcard>*{margin:0}
.qcount{font-size:.95rem;font-weight:700;color:var(--brand-strong)}
.qcount:focus{outline:3px solid var(--brand-strong);outline-offset:2px}
.qbar{display:block;height:6px;border-radius:3px;background:var(--line);overflow:hidden}
.qbar>span{display:block;height:100%;background:var(--brand-strong)}
.qcard fieldset.card{margin:0;padding:0;border:0;background:none;display:grid;gap:8px}
#quiz-take .qcard legend{padding:0 0 4px;font-size:1.1rem}
.qcard .quiz-choice{display:flex;flex-direction:row;align-items:center;justify-content:flex-start;gap:12px;min-height:52px;padding:6px 12px;text-align:start;border:2px solid var(--line);border-radius:12px;background:var(--surface)}
.qcard .quiz-choice:has(:checked){border-width:4px;border-color:var(--brand-strong);padding:4px 10px}
.qcard .quiz-radio{width:20px;height:20px;flex:none;accent-color:var(--brand-strong)}
.qnav{display:flex;flex-direction:column;gap:8px}
.qnav>*{display:flex;align-items:center;justify-content:center;min-height:48px;border-radius:12px;font-weight:600;text-decoration:none}
.qgo.qnext,.qnav button{background:var(--brand-strong);color:#fff;border:0}
.qgo.qprev{background:var(--surface);color:var(--brand-strong);border:2px solid var(--brand-strong)}
@media (min-width:600px){.qgo{display:none}}
@media (max-width:599.98px){.qtrack{display:flex;gap:0;overflow:hidden;scroll-snap-type:x mandatory;align-items:flex-start}.qcard{flex:0 0 100%;scroll-snap-align:start}}
.qresult{justify-items:center;text-align:center;margin:12px 0}
.qresult .quiz-score{font-size:2rem;color:var(--ink)}`;
const quizStyle = html`<style>${raw(QUIZ_CSS)}</style>`;

// --------------------------------------------------------- subject page ----

/** The quiz section of a subject page (UX-72), or nothing when the learner has no quiz to list. */
export function quizSection(t: Label, space: SpaceView, rows: readonly LearnerQuizRow[]): Html | string {
  if (rows.length === 0) return '';
  const item = (r: LearnerQuizRow) => html`<li class="quiz-row"><a class="quiz-row-link" href="${learnerUrl(space, r.score === null ? `/quiz/${r.id}` : `/quiz/${r.id}/result`)}">${title(r.title)}</a>
<span class="quiz-meta">${r.score === null
    ? sentence(t, 'quizNotTaken', { n: String(r.questions) })
    : sentence(t, 'quizTakenScore', { score: String(r.score), total: String(r.total ?? r.questions) })}</span></li>`;
  const shown = rows.slice(0, QUIZ_SECTION_SHOWN);
  const more = rows.slice(QUIZ_SECTION_SHOWN);
  return html`
<section id="quizzes" class="card quiz-section" aria-labelledby="quizzes-title"><h2 id="quizzes-title">${icon('quiz')}<span>${t('quizSectionTitle')}</span></h2>
<ul class="quiz-list">${shown.map(item)}</ul>${more.length
    ? html`
<details id="quiz-more" class="quiz-fold"><summary>${sentence(t, 'quizMoreTitle', { n: String(more.length) })}</summary><ul class="quiz-list">${more.map(item)}</ul></details>`
    : ''}
</section>`;
}

// ------------------------------------------------------------ take page ----

/** The take page (UX-73): every question a fieldset of radio buttons, one form, one primary button. `checked` holds
 * the answers kept after a refused sending; `message` the refusal shown at the top. */
export function quizTakePage(
  t: Label,
  lang: Lang,
  space: SpaceView,
  v: { quiz: { id: string; title: string; rev: number; questions: readonly QuizQuestion[] }; checked: Readonly<Record<string, string>>; message: string | null },
): Html {
  const q = v.quiz;
  const m = q.questions.length;
  const of = (n: number) => t('questionOf', { n: String(n), m: String(m) });
  // LMS redesign R3 (section 9, UX-116, R3-A): each question a card with its heading «سؤال n من m» and a decorative bar. On a
  // phone one card shows at a time: the cards sit in a track that scrolls sideways only by the next/previous links, which are
  // plain links to the next card's heading, so the browser scrolls the track and moves focus to that heading. No script
  // element (wave 7, AT-4.1d); without script the <noscript> style stacks every card. A scroll track (not hidden cards) so
  // the browser's own check of the required answers still reaches every card. Leaving and coming back starts at card 1.
  const question = (x: QuizQuestion, i: number) => {
    const n = i + 1;
    const go = (k: number, cls: string, key: 'nextLesson' | 'previousLesson') => html`<a class="qgo ${cls}" href="#qh-${k}"><span>${t(key, { title: of(k) })}</span></a>`;
    const way = n < m ? go(n + 1, 'qnext', 'nextLesson') : html`<button type="submit">${t('quizSubmit')}</button>`;
    return html`<section class="qcard" aria-labelledby="qh-${n}"><h2 id="qh-${n}" class="qcount" tabindex="-1">${of(n)}</h2><span class="qbar" aria-hidden="true"><span style="width:${Math.round((100 * n) / m)}%"></span></span>
<fieldset class="quiz-question card"><legend><span class="sr-only">${sentence(t, 'quizQuestionHeading', { n: String(n) })}: </span><span class="quiz-text" dir="auto">${x.text}</span></legend>
${x.answers.map((a) => html`<label class="quiz-choice"><input type="radio" class="quiz-radio" name="q-${x.id}" value="${a.id}" required${v.checked[x.id] === a.id ? html` checked` : ''}> <span class="quiz-answer-text" dir="auto">${a.text}</span></label>
`)}</fieldset>
<p class="qnav">${way}${n > 1 ? go(n - 1, 'qprev', 'previousLesson') : ''}</p></section>
`;
  };
  const body = html`<h1 id="quiz-take-title" dir="auto">${title(q.title)}</h1>
<div class="quiz-page">${v.message ? html`<p id="quiz-message" class="error" role="alert" tabindex="-1" autofocus>${v.message}</p>` : ''}
<p class="quiz-help">${sentence(t, 'quizTakeHelp', { n: String(m) })}</p>
${quizStyle}<noscript><style>.qtrack{display:grid!important;overflow:visible!important}.qgo{display:none!important}</style></noscript>
<form id="quiz-take" class="quiz-form" method="post" action="${learnerUrl(space, `/quiz/${q.id}`)}"><input type="hidden" name="rev" value="${q.rev}">
<div class="qtrack" data-track>${q.questions.map(question)}</div></form>
</div>`;
  return spacePage(t, lang, space, q.title, body, { bar: true });
}

// ---------------------------------------------------------- result page ----

/** The result page (UX-74): the score line, the sent date, the shared drawer, the way back. `status` is
 * quizAlreadySent after a second sending, or quizPreviewNotSaved in the preview. */
export function quizResultPage(
  t: Label,
  lang: Lang,
  space: SpaceView,
  v: {
    quiz: { title: string; questions: readonly QuizQuestion[] };
    subject: { id: string; title: string };
    answers: Readonly<Record<string, string>>;
    score: number;
    total: number;
    sentAt: number;
    status: 'quizAlreadySent' | 'quizPreviewNotSaved' | null;
  },
): Html {
  const body = html`<h1 id="quiz-result-title" dir="auto">${filled(t, 'quizResultTitle', { title: title(v.quiz.title) })}</h1>
<div class="quiz-page">${v.status ? html`<p class="quiz-status done" role="status" tabindex="-1" autofocus>${t(v.status)}</p>` : ''}
${quizStyle}<div class="qcard qresult"><p id="quiz-score" class="quiz-score">${sentence(t, 'quizScoreLine', { score: String(v.score), total: String(v.total) })}</p>
<p class="quiz-sub">${filled(t, 'quizSentOn', { date: html`<bdi dir="ltr" class="quiz-date">${utcDate(v.sentAt)}</bdi>` })}</p></div>
${quizResultBody(t, v.quiz.questions, v.answers)}
<p class="quiz-back"><a id="quiz-back" href="${learnerUrl(space, `/learn/${v.subject.id}`)}"><span>${filled(t, 'quizBackToSubject', { subjectTitle: title(v.subject.title) })}</span></a></p>
</div>`;
  return spacePage(t, lang, space, t('quizResultTitle', { title: v.quiz.title }), body, { bar: true });
}
