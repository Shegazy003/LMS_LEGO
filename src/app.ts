// LMS Lego router: server-rendered pages on Hono.
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppEnv, CurrentSpace } from './app-env.ts';
import { addDays, checkTypedEndDate, endedDate, isIsoDate, membershipStatus, utcDate } from './access.ts';
import {
  ADMIN_MANAGES, OWNER_MANAGES, appoint, correctPerson, createSet, createTopic, endAccess, findSet, findTopic, isAppointable, learnersOf,
  managedPerson, peopleOf, publishersOf, renameSet, renameTopic, restoreAccess, saveSetMembers, saveTopic, searchText, setPassword, setsOf,
  setTopicOrder, spaceAdmin, topicReaders, topicsOf, type ManagedRoles, type PersonRow,
} from './admin.ts';
import { attemptBlock, clearUser, minutesUntil, openDoor, recordFailure } from './auth/limits.ts';
import { dummyHash, hashPassword, passwordIterations, rehashIfNeeded, verifyPassword } from './auth/password.ts';
import { SESSION_COOKIE, SESSION_IDLE_MS, refreshSession, sessionDecision } from './auth/session.ts';
import { newRecoveryCode, randomToken, recoveryCodeHash, tokenHash } from './auth/tokens.ts';
import { now } from './clock.ts';
import { Db } from './db.ts';
import {
  LOGO_MAX_BYTES, MATERIAL_MAX_BYTES, fileHeaders, materialBodyTooLarge, materialFileHeaders, sniffLogo, sniffMaterial,
} from './files.ts';
import { LANGS, LANG_COOKIE, deviceLang, langChoice, makeLabel, type Concept, type KitJson, type Label, type Lang, type LabelKey } from './labels.ts';
import { cleanDisplayName, cleanItemName, isUsername, typedUsername } from './names.ts';
import { readLabels, switchedKit } from './kits/edit.ts';
import {
  chapterFinished, chapterLocks, continueWhere, findFile, findLesson, hiddenNow, learnerCards, learnerChapterLocks, lessonMaterials, lessonSequence, notOpenYet, outline,
  previewCards, previewTodo, previewableSubject, readableSubject, shownChapters,
  subjectLooks, subjectsForPublisher, wellDoneOf, type ChapterLocks, type OutlineChapter, type Previewer, type SubjectRow, type WellDone,
} from './learning.ts';
import { doneLessonIds, isDone, learnerTodo, linkedAsLearner, markDone, markNotDone, markOrder, readsAsLearner, signedInLearner } from './progress.ts';
import { previewFrame, type PreviewScope } from './views/preview.ts';
import { hasLinkedGuardian, isGuardianHere, isLearnerHere, link, linkedLearner, linkedLearners, linksOf, subjectsSeenBy, subjectsSeenByLinked, unlink } from './guardians.ts';
import { activityOf, activitySetting, lastOpenedOfLinked, linkedSince, recordOpen, recordingSince, switchOff, switchOn, type ActivitySetting } from './activity.ts';
import { noticeCookieName, noticeCookieOptions, noticeFormFor, type NoticeForm } from './notice.ts';
import { adminActivityOffPage, adminActivityPage, guardianActivityPage, type AdminActivityView } from './views/activity.ts';
import { externalUrl } from './links.ts';
import { logError } from './log.ts';
import {
  ANN_MAX, cardRows, checkText, latestRows, mayEdit, mayRemove, oneRow, postAnnouncement, removeAnnouncement, saveAnnouncement, subjectRows,
  type AnnouncementRow, type AuthorRole, type CheckedText, type Writer,
} from './announcements.ts';
import {
  announcementCard, announcementEditPage, announcementRemovePage, subjectBlock, type AnnRefusal, type AnnStatus,
} from './views/announcements.ts';
import { DUE_MAX_DAYS, TODO_MAX_PER_GROUP, dueChoice, dueItem, dueOutline, isDueKind, todoGroups, todoWindow, writeDue, type DueChapter, type DueWriter } from './due.ts';
import { dueCard, duePage, type DueRefusal, type DueStatus } from './views/due.ts';
import { OPEN_MAX_DAYS, ROW_PARAM, openChoice, openItem, openOutline, rowAnchor, writeOpening, type OpenRow } from './opening.ts';
import { openingCard, openingPage, type OpenRefusal, type OpenStatus } from './views/opening.ts';
import {
  ANSWER_FIELDS, QUIZ_OPTIONS_MAX, QUIZ_OPTIONS_MIN, QUIZ_OPTION_MAX, QUIZ_PER_SUBJECT_MAX, QUIZ_QUESTIONS_MAX, QUIZ_RESULTS_PAGE, QUIZ_TEXT_MAX, QUIZ_TITLE_MAX,
  buildAttempt, cleanTitle, copyQuiz, createQuiz, insertAttempt, isStateAction, learnerQuizzes, parseAnswers, postedAnswers, questionFrom, quizAttemptOf, quizCount, quizOf,
  quizAttemptCount, quizHeadOf, quizResults, quizScoresOfLinked, quizSummary, quizToTake, quizzesOf, readQuestion,
  withNewIds, writeQuestions, writeRemoved, writeRestored, writeState, writeTitle,
  type QuestionInput, type QuizListRow, type QuizQuestion, type QuizRow, type QuizWriter, type TakeRow,
} from './quiz.ts';
import { quizAnswersPage, quizCard, quizEditorPage, quizListPage, quizResultsPage, type QuestionKept, type QuizEditorRefusal, type QuizEditorStatus, type QuizListStatus } from './views/quizzes.ts';
import { quizResultPage, quizSection, quizTakePage } from './views/quiz-take.ts';
import { normaliseCountryCode, normaliseMobile } from './phone.ts';
import {
  addChapter, addLesson, addMaterial, editableChapter, editableLesson, editableMaterial, editableSubject, isDirection,
  moveChapter, moveLesson, moveMaterial, renameChapter, renameLesson, renameMaterial, replacementKey, setChaptersInOrder, setLook, setPublished, switchFile,
  type EditableChapter, type EditableLesson, type EditableMaterial, type NewMaterial,
} from './publishing.ts';
import {
  ownedItem, recentlyRemoved, removeChapter, removeLesson, removeMaterial, removedLessonSubject, removedMaterialSubject,
  restoreChapter, restoreLesson, restoreMaterial, stillShowing, type ContentKind,
} from './removal.ts';
import { SEED_KITS, seedKit } from './kits/seed.ts';
import {
  countWrongUsername, findResetLink, issueResetLink, lastDigits, resetLinkState, resetMessage, useResetLink, whatsappHref,
  type FoundLink,
} from './reset.ts';
import { registerTestHooks } from './test-hooks.ts';
import { FREE_PLAN, UsageMeter, type FlushBatch } from './usage.ts';
import { accountPage, languagePage, type AccountShell } from './views/account.ts';
import { peoplePage, setPage, setsPage, topicPage, topicsPage, type AppointForm, type ItemNotice, type OrderStatus } from './views/admin.ts';
import { recoverPage, recoveryCodePage, setupPage, signInPage } from './views/auth.ts';
import { layout, messagePage, type Html } from './views/layout.ts';
import { learnerHome, lessonPage, lockedLessonPage, mySubjectsPage, spacePage, subjectPage, todoPage, type DoneBlock, type OpenChange } from './views/learn.ts';
import {
  kitConfirmPage, newSpacePage, ownerHome, ownerSpacePage, type AdminRow, type AppointValues, type NewSpaceValues, type OwnerSpaceExtra,
} from './views/owner.ts';
import {
  confirmLinkPage, endConfirmPage, linkReadyPage, personPage, unlinkConfirmPage, type CorrectionValues, type LinksView, type PersonFrame,
  type PersonNotice, type PersonView, type UploadBack,
} from './views/people.ts';
import { guardianHome, guardianLearnerPage, type GlanceCard } from './views/guardian.ts';
import {
  ADD_KINDS, SEGMENT, chapterPage, lessonEditor, materialPage, publisherHome, removeConfirmPage, removedPage, subjectEditor, lookCard,
  type AddField, type AddKind, type AddState, type EditorNotice, type LookRefusal, type LookStatus,
} from './views/publish.ts';
import { AUTO, isColourKey, isIconKey } from './look.ts';
import { resetAlreadyChangedPage, resetDeadPage, resetDonePage, resetPage, type ResetSpace } from './views/reset.ts';
import {
  REASON_MAX, adminResultsPage, confirmPage, correctionPage, examListPage, historyPage, marksMessagePage, marksPage, myResultsPage, resultPage,
  type ConfirmRowView, type HistoryRowView, type MarkCorrectionValues, type MarkRowView, type MarksNotice, type NewExamValues,
} from './views/exams.ts';
import {
  correctRow, createExam, editExam, editableExam, examOfSpace, examsOfSubject, examsWithResults, historyOfExam, isLocked, latestResultsOfLinked, markText, ownResult,
  ownResults, publishRows, publishedRows, readMaxMark, readRow, resultsOfExam, rosterOf, saveDraft, secondIds,
  type DraftValue, type ExamRow, type ResultRow, type RosterRow,
} from './exams.ts';
import { accessEndedPage, adminHome, membershipsPage, SUBJECTS_SEGMENT, type MembershipItem, type SpaceView } from './views/space.ts';
import { isSameOrigin } from './origin.ts';
import {
  UPLOAD_MAX_BODY, UPLOAD_MAX_ROWS, addPeople, check as checkUpload, fileText, isBackFor, repeatOf, uploadOf, uploadsOf, type FileRefusal, type Place as UploadPlace,
} from './upload.ts';
import { checkPage, donePage, emptySheet, refusalText, uploadPage } from './views/upload.ts';
import { logoKey, saveTheme, storedLogoKey } from './theme.ts';

type C = Context<AppEnv>;

const COLOUR = /^#[0-9a-fA-F]{6}$/;
const MIN_PASSWORD = 8;

// ---------------------------------------------------------------- usage ----
let meter: UsageMeter | null = null;
const getMeter = () => (meter ??= new UsageMeter(now()));

async function flushUsage(d1: D1Database, batch: FlushBatch): Promise<void> {
  try {
    const res = await d1
      .prepare(
        `INSERT INTO usage_day (day, requests, writes) VALUES (?, ?, ?)
         ON CONFLICT (day) DO UPDATE SET requests = requests + excluded.requests, writes = writes + excluded.writes`,
      )
      .bind(batch.day, batch.requests, batch.writes)
      .run();
    getMeter().recordWrites(res.meta.rows_written ?? 0, now()); // the flush is a write too
  } catch (err) {
    getMeter().restore(batch);
    logError('usage flush failed', err);
  }
}

async function storedBytes(bucket: R2Bucket): Promise<number> {
  let total = 0;
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ cursor, limit: 1000 });
    for (const obj of page.objects) total += obj.size;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return total;
}

// -------------------------------------------------------------- helpers ----
const label = (c: C, kit?: KitJson) => makeLabel(c.get('lang'), kit);

function page(c: C, body: Html, status: 200 | 400 | 401 | 403 | 404 | 409 | 410 | 413 | 429 | 500 = 200) {
  c.header('cache-control', 'no-store');
  return c.html(body, status);
}

function refuse(c: C, status: 403 | 404, key: 'noAccess' | 'notFound' | 'setupClosed') {
  const t = label(c);
  return page(c, messagePage(t, c.get('lang'), t(key), Boolean(c.get('user'))), status);
}

const field = (body: Record<string, unknown>, name: string) => {
  const v = body[name];
  return typeof v === 'string' ? v.trim() : '';
};

async function ownerExists(db: Db): Promise<boolean> {
  return (await db.first('SELECT 1 AS one FROM user WHERE is_owner = 1')) !== null;
}

/** Starts a sign-in. Given the stored password hash a sign-in was checked
 * against, the session is written only if that hash is still the stored one,
 * in the same statement: a password changed since (a reset link, the admin,
 * the person's own change) wins, and the old password starts nothing
 * (hardening task H-1, test/guards/rehash-race.test.ts). Returns whether a
 * session was started. */
async function startSession(c: C, userId: string, checkedHash?: string): Promise<boolean> {
  const token = randomToken();
  const id = await tokenHash(token);
  const expires = now() + SESSION_IDLE_MS;
  const written = checkedHash === undefined
    ? await c.get('db').run('INSERT INTO session (id, user_id, expires_at) VALUES (?, ?, ?)', id, userId, expires)
    : await c.get('db').run(
      'INSERT INTO session (id, user_id, expires_at) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM user WHERE id = ? AND password_hash = ?)',
      id, userId, expires, userId, checkedHash,
    );
  if (written !== 1) return false;
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: new URL(c.req.url).protocol === 'https:',
    maxAge: SESSION_IDLE_MS / 1000,
  });
  return true;
}

function loadKit(json: string): KitJson {
  return JSON.parse(json) as KitJson;
}

/** The client's address as Cloudflare reports it (only used, hashed, by the rate limit). */
const clientAddress = (c: C) => c.req.header('cf-connecting-ip') ?? 'unknown';

/** Every value of a form field that may repeat (check boxes). */
function fieldList(body: Record<string, unknown>, name: string): string[] {
  const v = body[name];
  return (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === 'string' && x !== '');
}

// ------------------------------------------------------------------ app ----
export const app = new Hono<AppEnv>();

// Middleware is registered only through use(), which also declares it here.
// The role guard (test/guards/role-gates.test.ts) treats every other route,
// whatever its shape, as a handler that must sit behind its role gate.
const middleware = new Set<unknown>();
export const MIDDLEWARE: ReadonlySet<unknown> = middleware;
function use<P extends string>(path: P, handler: MiddlewareHandler<AppEnv, P>): void {
  middleware.add(handler);
  app.use(path, handler);
}

// Count every request in memory; flush at most once a minute, after the response.
// The password strength (PASSWORD_ITERATIONS, src/auth/password.ts) is read
// first: a value outside the floor and ceiling refuses every request with a
// server error, logged with the reason, instead of hashing at a strength
// nobody chose.
use('*', async (c, next) => {
  c.set('iterations', passwordIterations(c.env.PASSWORD_ITERATIONS));
  const m = getMeter();
  m.recordRequest(now());
  c.set('db', new Db(c.env.DB, (rows) => m.recordWrites(rows, now())));
  // Pages outside any space: the language chosen on this device (LMS wave 1, L2, section 8.3), else Arabic.
  c.set('lang', deviceLang(getCookie(c, LANG_COOKIE)));
  c.set('user', null);
  c.set('endedSignIn', null);
  await next();
  const batch = m.takeFlush(now());
  if (batch) c.executionCtx.waitUntil(flushUsage(c.env.DB, batch));
});

// Writes are accepted only from this site's own pages. A request that may
// change something (any method but GET, HEAD and OPTIONS), whatever its body
// type, must carry this site's own Origin, or a browser's same-origin
// Sec-Fetch-Site. This is Hono's csrf check without its exemption for bodies
// that are not forms, so a JSON or other body is held to the same rule; a
// request with no Origin at all is refused too (task 5, cross-origin guard).
const SAFE_METHOD = /^(GET|HEAD|OPTIONS)$/;
use('*', async (c, next) => {
  const sameOrigin = isSameOrigin(c.req.url, c.req.header('origin'), c.req.header('sec-fetch-site'));
  if (!SAFE_METHOD.test(c.req.method) && !sameOrigin) {
    throw new HTTPException(403, { res: new Response('Forbidden', { status: 403 }) });
  }
  await next();
});

// Server-side session from the HTTP-only cookie.
use('*', async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const db = c.get('db');
    const id = await tokenHash(token);
    const row = await db.first<{ expires_at: number; id: string; username: string; display_name: string; is_owner: number; lang: string | null }>(
      'SELECT s.expires_at, u.id, u.username, u.display_name, u.is_owner, u.lang FROM session s JOIN user u ON u.id = s.user_id WHERE s.id = ?',
      id,
    );
    const decision = row ? sessionDecision(row.expires_at, now()) : 'expired';
    if (row && decision !== 'expired') {
      // The refresh never revives a sign-in that End access stopped meanwhile (src/auth/session.ts).
      if (decision === 'refresh') await refreshSession(db, id, now() + SESSION_IDLE_MS);
      const lang = LANGS.find((l) => l === row.lang) ?? null;
      c.set('user', { id: row.id, username: row.username, display_name: row.display_name, is_owner: row.is_owner, sessionId: id, lang });
      // A person's own language choice (My account) also decides their pages outside any space.
      if (lang) c.set('lang', lang);
    } else {
      if (row) await db.run('DELETE FROM session WHERE id = ?', id);
      // A sign-in stopped by "End access now" (expiry 0, src/admin.ts) is over
      // with this request; the space's page may still say why, this once.
      if (row && Number(row.expires_at) === 0) c.set('endedSignIn', row.id);
      deleteCookie(c, SESSION_COOKIE, { path: '/' });
    }
  }
  await next();
});

if (__TEST_HOOKS__) registerTestHooks(app);

// ------------------------------------------------------- setup and auth ----
// The language switch of /setup, /signin and /recover (LMS wave 1, L2, section
// 8.3): a link to the same page with ?lang=ar or ?lang=en. Only those two
// values are taken; the choice is kept on this device in the lms_lang cookie
// for a year (nothing is stored on the server) and applies to this page at
// once. A person's own language (My account) still wins on their pages.
const LANG_MAX_AGE = 365 * 24 * 60 * 60;
function switchLanguage(c: C): void {
  const chosen = langChoice(c.req.query('lang'));
  if (!chosen) return;
  setCookie(c, LANG_COOKIE, chosen, { path: '/', httpOnly: true, secure: new URL(c.req.url).protocol === 'https:', sameSite: 'Lax', maxAge: LANG_MAX_AGE });
  if (!c.get('user')?.lang) c.set('lang', chosen);
}

app.get('/', async (c) => {
  const user = c.get('user');
  if (user) return c.redirect(user.is_owner ? '/owner' : '/home');
  return c.redirect((await ownerExists(c.get('db'))) ? '/signin' : '/setup');
});

app.get('/setup', async (c) => {
  switchLanguage(c);
  if (await ownerExists(c.get('db'))) return c.redirect('/signin');
  return page(c, setupPage(label(c), c.get('lang'), {}));
});

app.post('/setup', async (c) => {
  const db = c.get('db');
  if (await ownerExists(db)) return refuse(c, 403, 'setupClosed');
  const t = label(c);
  const body = await c.req.parseBody();
  const username = typedUsername(field(body, 'username'));
  const password = typeof body.password === 'string' ? body.password : '';
  const mobileInput = field(body, 'mobile');
  const mobile = normaliseMobile(mobileInput);
  const error = !isUsername(username)
    ? t('usernameInvalid')
    : password.length < MIN_PASSWORD
      ? t('passwordTooShort')
      : !mobile
        ? t('mobileNotInternational')
        : undefined;
  if (error || !mobile) return page(c, setupPage(t, c.get('lang'), { error, username, mobile: mobileInput }), 400);

  const id = crypto.randomUUID();
  const code = newRecoveryCode();
  try {
    await db.run(
      'INSERT INTO user (id, username, password_hash, display_name, mobile, is_owner, recovery_hash, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
      id, username, await hashPassword(password, c.get('iterations')), username, mobile, await recoveryCodeHash(code), now(),
    );
  } catch {
    return refuse(c, 403, 'setupClosed'); // a second owner, created in the same instant
  }
  await startSession(c, id);
  return page(c, recoveryCodePage(t, c.get('lang'), code));
});

app.get('/signin', (c) => {
  switchLanguage(c);
  if (c.get('user')) return c.redirect('/');
  return page(c, signInPage(label(c), c.get('lang'), {}));
});

/** The plain message for a door that is refused for now (src/auth/limits.ts). */
const tooMany = (t: Label, until: number) => t('tooManyAttempts', { minutes: String(minutesUntil(until, now())) });

// Sign-in is rate-limited per username and per client (src/auth/limits.ts):
// a refused attempt checks no password and writes nothing.
app.post('/signin', async (c) => {
  const db = c.get('db');
  const t = label(c);
  const body = await c.req.parseBody();
  const username = typedUsername(field(body, 'username'));
  const password = typeof body.password === 'string' ? body.password : '';
  const door = await openDoor(db, username, clientAddress(c));
  const block = attemptBlock(door.rows, now());
  if (block) return page(c, signInPage(t, c.get('lang'), { error: tooMany(t, block.until), username }), 429);
  const user = await db.first<{ id: string; password_hash: string }>('SELECT id, password_hash FROM user WHERE username = ?', username);
  // An unknown username spends the same work, at the configured strength.
  const ok = await verifyPassword(password, user?.password_hash ?? (await dummyHash(c.get('iterations'))));
  if (!user || !ok) {
    await recordFailure(db, door, now());
    return page(c, signInPage(t, c.get('lang'), { error: t('signInFailed'), username }), 401);
  }
  await clearUser(db, door);
  // A hash made at another strength is re-written at the configured one (one
  // write, only then). If the password changed since it was checked, neither
  // the re-write nor the sign-in happens: the newer password wins.
  const standing = await rehashIfNeeded(db, user, password, c.get('iterations'));
  if (standing === null || !(await startSession(c, user.id, standing))) {
    return page(c, signInPage(t, c.get('lang'), { error: t('signInFailed'), username }), 401);
  }
  return c.redirect('/');
});

app.post('/signout', async (c) => {
  const user = c.get('user');
  if (user) await c.get('db').run('DELETE FROM session WHERE id = ?', user.sessionId);
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.redirect('/signin');
});

app.get('/recover', (c) => {
  switchLanguage(c);
  return page(c, recoverPage(label(c), c.get('lang'), {}));
});

app.post('/recover', async (c) => {
  const db = c.get('db');
  const t = label(c);
  const body = await c.req.parseBody();
  const username = typedUsername(field(body, 'username'));
  const code = field(body, 'code');
  const password = typeof body.password === 'string' ? body.password : '';
  const door = await openDoor(db, username, clientAddress(c));
  const block = attemptBlock(door.rows, now());
  if (block) return page(c, recoverPage(t, c.get('lang'), { error: tooMany(t, block.until), username }), 429);
  const oldHash = await recoveryCodeHash(code);
  const owner = await db.first<{ id: string }>(
    'SELECT id FROM user WHERE username = ? AND is_owner = 1 AND recovery_hash = ?',
    username, oldHash,
  );
  if (!owner) {
    await recordFailure(db, door, now());
    return page(c, recoverPage(t, c.get('lang'), { error: t('recoverFailed'), username }), 401);
  }
  await clearUser(db, door);
  if (password.length < MIN_PASSWORD) return page(c, recoverPage(t, c.get('lang'), { error: t('passwordTooShort'), username }), 400);

  const next = newRecoveryCode();
  const changed = await db.run(
    'UPDATE user SET password_hash = ?, recovery_hash = ? WHERE id = ? AND recovery_hash = ?',
    await hashPassword(password, c.get('iterations')), await recoveryCodeHash(next), owner.id, oldHash,
  );
  if (changed !== 1) return page(c, recoverPage(t, c.get('lang'), { error: t('recoverFailed'), username }), 401);
  await db.run('DELETE FROM session WHERE user_id = ?', owner.id); // every old sign-in ends
  await startSession(c, owner.id);
  return page(c, recoveryCodePage(t, c.get('lang'), next, true));
});

// ----------------------------------------------------------------- owner ----
const requireOwner: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get('user');
  if (!user) return c.redirect('/signin');
  if (!user.is_owner) return refuse(c, 403, 'noAccess');
  await next();
};
use('/owner', requireOwner);
use('/owner/*', requireOwner);

app.get('/owner', async (c) => {
  const db = c.get('db');
  const lang = c.get('lang');
  const rows = await db.all<{ id: string; name: string; json: string; admins: number }>(
    `SELECT s.id, s.name, k.json,
            (SELECT COUNT(*) FROM membership m WHERE m.space_id = s.id AND m.role = 'admin') AS admins
       FROM space s JOIN kit k ON k.id = s.kit_id ORDER BY s.created_at`,
  );
  const spaces = rows.map((r) => {
    const kit = loadKit(r.json);
    return { id: r.id, name: r.name, t: makeLabel(lang, kit), kitName: kit.name[lang], adminCount: r.admins };
  });
  const today = utcDate(now());
  const stored = await db.first<{ requests: number; writes: number }>('SELECT requests, writes FROM usage_day WHERE day = ?', today);
  const pending = getMeter().pending(today);
  const usage = [
    { kind: 'requests' as const, value: (stored?.requests ?? 0) + pending.requests, limit: FREE_PLAN.requestsPerDay },
    { kind: 'writes' as const, value: (stored?.writes ?? 0) + pending.writes, limit: FREE_PLAN.writesPerDay },
    { kind: 'storage' as const, value: await storedBytes(c.env.FILES), limit: FREE_PLAN.storageBytes },
  ];
  return page(c, ownerHome(label(c), lang, { spaces, usage }));
});

app.post('/owner/recovery-code', async (c) => {
  const code = newRecoveryCode();
  await c.get('db').run('UPDATE user SET recovery_hash = ? WHERE id = ? AND is_owner = 1', await recoveryCodeHash(code), c.get('user')!.id);
  return page(c, recoveryCodePage(label(c), c.get('lang'), code));
});

const kitChoices = (lang: Lang) => SEED_KITS.map((k) => ({ id: k.seed, name: k.name[lang] }));

app.get('/owner/spaces/new', (c) => page(c, newSpacePage(label(c), c.get('lang'), kitChoices(c.get('lang')), {})));

app.post('/owner/spaces', async (c) => {
  const db = c.get('db');
  const lang = c.get('lang');
  const t = label(c);
  const body = await c.req.parseBody();
  const values: NewSpaceValues = {
    name: field(body, 'name'),
    kit: field(body, 'kit'),
    languages: field(body, 'languages'),
    primary_color: field(body, 'primary_color'),
    country_code: field(body, 'country_code'),
  };
  const fail = (error: string) => page(c, newSpacePage(t, lang, kitChoices(lang), { ...values, error }), 400);

  const name = values.name ?? '';
  if (!name || name.length > 100) return fail(t('nameRequired'));
  if (!SEED_KITS.some((k) => k.seed === values.kit)) return fail(t('kitInvalid'));
  const languages = values.languages === 'ar,en' ? (['ar', 'en'] as Lang[]) : values.languages === 'en,ar' ? (['en', 'ar'] as Lang[]) : null;
  if (!languages) return fail(t('languagesInvalid'));
  if (!COLOUR.test(values.primary_color ?? '')) return fail(t('colorInvalid'));
  const countryCode = normaliseCountryCode(values.country_code ?? '');
  if (!countryCode) return fail(t('countryCodeInvalid'));

  let logo: { bytes: Uint8Array; type: string } | null = null;
  const file = body.logo;
  if (file instanceof File && file.size > 0) {
    if (file.size > LOGO_MAX_BYTES) return fail(t('logoTooLarge'));
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffLogo(bytes);
    if (!type) return fail(t('logoType'));
    logo = { bytes, type };
  }

  const spaceId = crypto.randomUUID();
  const kitId = crypto.randomUUID();
  const kit = seedKit(values.kit!);
  kit.languages = languages;
  kit.theme = { ...kit.theme, primaryColor: values.primary_color!.toLowerCase(), logoKey: logo ? logoKey(spaceId) : null, logoType: logo?.type ?? null };
  if (logo) await c.env.FILES.put(logoKey(spaceId), logo.bytes, { httpMetadata: { contentType: logo.type } });
  try {
    await db.batch([
      ['INSERT INTO kit (id, name, json) VALUES (?, ?, ?)', kitId, kit.name.en, JSON.stringify(kit)],
      [
        'INSERT INTO space (id, name, kit_id, default_country_code, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        spaceId, name, kitId, countryCode, c.get('user')!.id, now(),
      ],
    ]);
  } catch (err) {
    if (logo) await c.env.FILES.delete(logoKey(spaceId));
    throw err;
  }
  return c.redirect(`/owner/spaces/${spaceId}`);
});

async function ownerSpace(c: C, spaceId: string) {
  const row = await c.get('db').first<{ id: string; name: string; default_country_code: string; kit_id: string; json: string }>(
    'SELECT s.id, s.name, s.default_country_code, s.kit_id, k.json FROM space s JOIN kit k ON k.id = s.kit_id WHERE s.id = ?',
    spaceId,
  );
  return row ? { id: row.id, name: row.name, countryCode: row.default_country_code, kitId: row.kit_id, kit: loadKit(row.json) } : null;
}

const OWNER_DONE = { kit: 'kitSwitched', labels: 'labelsSaved', theme: 'themeSaved' } as const;

async function renderOwnerSpace(c: C, spaceId: string, extra: OwnerSpaceExtra & { values?: AppointValues } = {}, status: 200 | 400 = 200) {
  const space = await ownerSpace(c, spaceId);
  if (!space) return refuse(c, 404, 'notFound');
  const done = c.req.method === 'GET' ? c.req.query('done') ?? '' : '';
  const doneKey = Object.hasOwn(OWNER_DONE, done) ? OWNER_DONE[done as keyof typeof OWNER_DONE] : undefined;
  const rows = await c.get('db').all<Omit<AdminRow, 'ended'> & { valid_from: string; ended_on: string | null }>(
    `SELECT u.id, u.username, u.display_name, u.mobile, m.valid_from, m.valid_until, m.ended_on
       FROM membership m JOIN user u ON u.id = m.user_id
      WHERE m.space_id = ? AND m.role = 'admin' ORDER BY u.username`,
    spaceId,
  );
  const admins: AdminRow[] = rows.map((a) => ({
    ...a, ended: membershipStatus(a.valid_from, a.valid_until, now(), a.ended_on) === 'ended' ? endedDate(a.valid_until, a.ended_on) : null,
  }));
  const t = makeLabel(c.get('lang'), space.kit);
  const body = ownerSpacePage(t, c.get('lang'), {
    space, admins, values: extra.values ?? {}, today: utcDate(now()), kits: kitChoices(c.get('lang')),
    errors: extra.errors, labelValues: extra.labelValues, done: doneKey && t(doneKey),
  });
  return page(c, body, status);
}

app.get('/owner/spaces/:id', (c) => renderOwnerSpace(c, c.req.param('id')));

app.post('/owner/spaces/:id/admins', async (c) => {
  const db = c.get('db');
  const spaceId = c.req.param('id');
  const space = await ownerSpace(c, spaceId);
  if (!space) return refuse(c, 404, 'notFound');
  const t = makeLabel(c.get('lang'), space.kit);
  const body = await c.req.parseBody();
  const values: AppointValues = {
    display_name: field(body, 'display_name'),
    username: field(body, 'username').toLowerCase(),
    mobile: field(body, 'mobile'),
    valid_until: field(body, 'valid_until'),
  };
  const password = typeof body.password === 'string' ? body.password : '';
  const mobile = normaliseMobile(values.mobile ?? '', space.countryCode);
  const displayName = cleanDisplayName(values.display_name ?? '');
  const today = utcDate(now());
  const error =
    !displayName
      ? t('displayNameInvalid')
      : !isUsername(values.username ?? '')
        ? t('usernameInvalid')
        : password.length < MIN_PASSWORD
          ? t('passwordTooShort')
          : !mobile
            ? t('mobileInvalid')
            : !isIsoDate(values.valid_until ?? '') || values.valid_until! < today
              ? t('endDateInvalid')
              : (await db.first('SELECT 1 AS one FROM user WHERE username = ?', values.username!))
                ? t('usernameTaken')
                : undefined;
  if (error || !mobile || !displayName) return renderOwnerSpace(c, spaceId, { errors: { appoint: error }, values }, 400);

  const userId = crypto.randomUUID();
  try {
    await db.batch([
      [
        'INSERT INTO user (id, username, password_hash, display_name, mobile, is_owner, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
        userId, values.username!, await hashPassword(password, c.get('iterations')), displayName, mobile, now(),
      ],
      [
        'INSERT INTO membership (id, space_id, user_id, role, valid_from, valid_until, granted_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
        crypto.randomUUID(), spaceId, userId, 'admin', today, values.valid_until!, c.get('user')!.id,
      ],
    ]);
  } catch {
    return renderOwnerSpace(c, spaceId, { errors: { appoint: t('usernameTaken') }, values }, 400); // taken in the same instant
  }
  return c.redirect(`/owner/spaces/${spaceId}`);
});

// The owner's kit editor (AT-5), on the owner's space page. Each form writes
// only this space's own kit row (src/kits/edit.ts), one statement each, and
// only the part it edits (json_set), so the three forms never overwrite each
// other: switching the kit (after a confirm step on the page) replaces the
// name and labels with a fresh copy of the chosen seed kit and keeps the
// languages and theme; the names form replaces the labels; the theme form
// replaces the colour and, when a file is sent, the logo.
app.post('/owner/spaces/:id/kit', async (c) => {
  const space = await ownerSpace(c, c.req.param('id'));
  if (!space) return refuse(c, 404, 'notFound');
  const t = makeLabel(c.get('lang'), space.kit);
  const body = await c.req.parseBody();
  const next = switchedKit(space.kit, field(body, 'kit'));
  if (!next) return renderOwnerSpace(c, space.id, { errors: { kit: t('kitInvalid') } }, 400);
  if (field(body, 'confirm') !== 'yes') {
    return page(c, kitConfirmPage(t, c.get('lang'), { space: { id: space.id, name: space.name }, kit: { id: next.seed, name: next.name[c.get('lang')] } }));
  }
  await c.get('db').run(
    `UPDATE kit SET name = ?, json = json_set(json, '$.seed', ?, '$.name', json(?), '$.labels', json(?), '$.gamification', json(?)) WHERE id = ?`,
    next.name.en, next.seed, JSON.stringify(next.name), JSON.stringify(next.labels), JSON.stringify(next.gamification), space.kitId,
  );
  return c.redirect(`/owner/spaces/${space.id}?done=kit#kit`, 303);
});

app.post('/owner/spaces/:id/labels', async (c) => {
  const space = await ownerSpace(c, c.req.param('id'));
  if (!space) return refuse(c, 404, 'notFound');
  const t = makeLabel(c.get('lang'), space.kit);
  const body = await c.req.parseBody();
  const read = readLabels(body, space.kit.languages);
  if (!read.ok) {
    const labelValues = Object.fromEntries(Object.entries(body).filter((e): e is [string, string] => typeof e[1] === 'string'));
    return renderOwnerSpace(c, space.id, { errors: { labels: t(read.error) }, labelValues }, 400);
  }
  await c.get('db').run(`UPDATE kit SET json = json_set(json, '$.labels', json(?)) WHERE id = ?`, JSON.stringify(read.labels), space.kitId);
  return c.redirect(`/owner/spaces/${space.id}?done=labels#labels`, 303);
});

app.post('/owner/spaces/:id/theme', async (c) => {
  const space = await ownerSpace(c, c.req.param('id'));
  if (!space) return refuse(c, 404, 'notFound');
  const t = makeLabel(c.get('lang'), space.kit);
  const body = await c.req.parseBody();
  const fail = (key: 'colorInvalid' | 'logoTooLarge' | 'logoType') => renderOwnerSpace(c, space.id, { errors: { theme: t(key) } }, 400);
  const colour = field(body, 'primary_color');
  if (!COLOUR.test(colour)) return fail('colorInvalid');
  const file = body.logo;
  let logo: { bytes: Uint8Array; type: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > LOGO_MAX_BYTES) return fail('logoTooLarge');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffLogo(bytes);
    if (!type) return fail('logoType');
    logo = { bytes, type };
  }
  const db = c.get('db');
  await saveTheme(
    { files: c.env.FILES, run: (sql, ...params) => db.run(sql, ...params) },
    { spaceId: space.id, kitId: space.kitId, colour, logo, currentLogoKey: space.kit.theme.logoKey },
  );
  return c.redirect(`/owner/spaces/${space.id}?done=theme#theme`, 303);
});

// Called only after the access check for the address has passed. The logo
// object is the one the space's kit points to (src/theme.ts).
async function serveLogo(c: C, spaceId: string, kitLogoKey: string | null) {
  const key = storedLogoKey(spaceId, kitLogoKey);
  const obj = key ? await c.env.FILES.get(key) : null;
  if (!obj) return refuse(c, 404, 'notFound');
  const headers = fileHeaders(obj.httpMetadata?.contentType ?? 'application/octet-stream', obj.httpEtag);
  if (c.req.header('if-none-match') === obj.httpEtag) {
    obj.body.cancel();
    return new Response(null, { status: 304, headers });
  }
  return new Response(obj.body, { headers });
}

app.get('/owner/spaces/:id/logo', async (c) => {
  const space = await ownerSpace(c, c.req.param('id'));
  if (!space) return refuse(c, 404, 'notFound');
  return serveLogo(c, space.id, space.kit.theme.logoKey);
});

// LMS wave 3a (section 4.3): the owner's preview is the learner home of a
// learner with nothing assigned, in the space's look and words; My results is
// the empty state. Only the space and its kit are read: nothing inside the
// space (no member, group, subject, lesson, material, link, exam, result or
// activity row), so no notice. Behind the owner gate; an unknown space is 404.
async function ownerPreview(c: C, spaceId: string, results: boolean) {
  const space = await ownerSpace(c, spaceId);
  if (!space) return refuse(c, 404, 'notFound');
  const own = c.get('user')!.lang;
  const lang = own && space.kit.languages.includes(own) ? own : space.kit.languages[0];
  const t = makeLabel(lang, space.kit);
  const frame = previewFrame({ t, lang, scope: 'owner', back: `/owner/spaces/${space.id}`, base: `/owner/spaces/${space.id}/preview`, from: null });
  const view: SpaceView = {
    id: space.id, name: space.name, primaryColor: space.kit.theme.primaryColor, hasLogo: Boolean(space.kit.theme.logoKey),
    guardian: false, learner: true, preview: frame,
  };
  return page(c, results ? myResultsPage(t, lang, view, []) : learnerHome(t, lang, view, t('learner'), [], null));
}
app.get('/owner/spaces/:id/preview', (c) => ownerPreview(c, c.req.param('id'), false));
app.get('/owner/spaces/:id/preview/results', (c) => ownerPreview(c, c.req.param('id'), true));

// ---------------------------------------------------------------- spaces ----
app.get('/home', async (c) => {
  const user = c.get('user');
  if (!user) return c.redirect('/signin');
  if (user.is_owner) return c.redirect('/owner');
  const rows = await c.get('db').all<{ id: string; name: string; valid_from: string; valid_until: string; ended_on: string | null }>(
    `SELECT s.id, s.name, m.valid_from, m.valid_until, m.ended_on
       FROM membership m JOIN space s ON s.id = m.space_id WHERE m.user_id = ? ORDER BY s.name, s.id`,
    user.id,
  );
  // One entry per space. A space is marked ended (with the day it ended) when
  // every place the person has there has ended (AT-6 follow-up).
  const spaces: MembershipItem[] = [];
  for (const r of rows) {
    const ended = membershipStatus(r.valid_from, r.valid_until, now(), r.ended_on) === 'ended' ? endedDate(r.valid_until, r.ended_on) : null;
    const item = spaces.find((s) => s.id === r.id);
    if (!item) spaces.push({ id: r.id, name: r.name, endedOn: ended });
    else if (item.endedOn !== null) item.endedOn = ended === null ? null : ended > item.endedOn ? ended : item.endedOn;
  }
  if (spaces.length === 1) return c.redirect(`/s/${spaces[0].id}`);
  return page(c, membershipsPage(label(c), c.get('lang'), spaces));
});

// Every address inside a space passes this check first: signed in, a member
// of this space, and within its start and end dates. Before the start date
// every address answers 403 with "your access starts on"; after the end date,
// with the plain "access ended" message.
const ROLE_ORDER = ['admin', 'publisher', 'learner'];

use('/s/:spaceId/*', async (c, next) => {
  const user = c.get('user');
  // A sign-in that "End access now" stopped arrives here once more: if this
  // space is where access ended, its page says so; otherwise, sign in.
  const spaceId = c.req.param('spaceId');
  // LMS wave 3a (section 4.3): the owner's preview carries the learner page's
  // own logo address, so the owner gets that one address too: the same logo
  // the owner already sees at /owner/spaces/<space>/logo. Nothing else here.
  if (user?.is_owner && c.req.path === `/s/${spaceId}/logo` && SAFE_METHOD.test(c.req.method)) {
    const owned = await ownerSpace(c, spaceId);
    if (!owned) return refuse(c, 404, 'notFound');
    return serveLogo(c, owned.id, owned.kit.theme.logoKey);
  }
  const personId = user?.id ?? c.get('endedSignIn');
  if (!personId) return c.redirect('/signin');
  const rows = await c.get('db').all<{ name: string; json: string; role: string; valid_from: string; valid_until: string; ended_on: string | null }>(
    `SELECT s.name, k.json, m.role, m.valid_from, m.valid_until, m.ended_on
       FROM membership m JOIN space s ON s.id = m.space_id JOIN kit k ON k.id = s.kit_id
      WHERE m.space_id = ? AND m.user_id = ?
      ORDER BY COALESCE(m.ended_on, m.valid_until) DESC`,
    spaceId, personId,
  );
  const status = (r: (typeof rows)[number]) => membershipStatus(r.valid_from, r.valid_until, now(), r.ended_on);
  if (!user && (!rows.length || rows.some((r) => status(r) !== 'ended'))) return c.redirect('/signin');
  if (!rows.length) return refuse(c, 403, 'noAccess');
  const kit = loadKit(rows[0].json);
  const [first, second] = kit.languages;
  const active = rows.filter((r) => status(r) === 'active');
  if (!active.length) {
    // A place that starts later is the one to tell about; otherwise the last that ended.
    const waiting = rows.filter((r) => status(r) === 'not-started').sort((x, y) => x.valid_from.localeCompare(y.valid_from))[0];
    const last = rows[0];
    const body = accessEndedPage(
      { t: makeLabel(first, kit), lang: first },
      second ? { t: makeLabel(second, kit), lang: second } : null,
      waiting
        ? { spaceName: waiting.name, date: waiting.valid_from, contactKey: 'admin', notStarted: true }
        : { spaceName: last.name, date: endedDate(last.valid_until, last.ended_on), contactKey: last.role === 'admin' ? 'ownerWord' : 'admin' },
      Boolean(user),
    );
    return page(c, body, 403);
  }
  if (!user) return c.redirect('/signin');
  const rank = (role: string) => (ROLE_ORDER.includes(role) ? ROLE_ORDER.indexOf(role) : ROLE_ORDER.length);
  const main = [...active].sort((x, y) => rank(x.role) - rank(y.role))[0];
  const space: CurrentSpace = {
    id: spaceId, name: main.name, kit, role: main.role, roles: active.map((r) => r.role), validUntil: main.valid_until,
  };
  c.set('space', space);
  // The person's own choice (My account) when this space offers it; otherwise the space's first language.
  const chosen = user.lang;
  c.set('lang', chosen && kit.languages.includes(chosen) ? chosen : first);
  await next();
});

// Role gates. Admin pages live under /s/<space>/admin, publisher pages under
// /s/<space>/publish. Anyone without that role today gets 403 with the plain
// refusal, before any page is looked up (so unknown addresses there are 403
// too, not 404).
const requireSpaceRole = (role: 'admin' | 'publisher' | 'guardian' | 'learner'): MiddlewareHandler<AppEnv> => async (c, next) => {
  if (!c.get('space').roles.includes(role)) return refuse(c, 403, 'noAccess');
  await next();
};
// A pattern ending in /* also matches its own base (…/admin itself).
use('/s/:spaceId/admin/*', requireSpaceRole('admin'));
use('/s/:spaceId/publish/*', requireSpaceRole('publisher'));
// Release 2 (R2-a): the guardian's pages live under /s/<space>/linked.
use('/s/:spaceId/linked/*', requireSpaceRole('guardian'));
// Release 2 (R2-b): a learner's own results live under /s/<space>/results.
use('/s/:spaceId/results/*', requireSpaceRole('learner'));
// LMS wave 3a (section 4.1): "View as <learner>" lives under /s/<space>/preview.
// Anyone without the admin or publisher role here today gets 403 with the
// plain refusal, before any lookup (so a made-up id gets the same answer).
use('/s/:spaceId/preview/*', async (c, next) => {
  if (!previewerOf(c)) return refuse(c, 403, 'noAccess');
  await next();
});
// LMS wave 2, W2-1 (product-contract v2 on PIL-225, sections 4 and 7): the
// mark address. Anyone without the learner role here today (an admin, a
// publisher, a guardian, the owner) gets today's plain 403 before any lookup,
// so before any done mark is read; a learner's press is then checked against
// the lesson as the reading page checks it.
use('/s/:spaceId/read/:lessonId/done', requireSpaceRole('learner'));
// LMS wave 7, W7-2 (product-contract v2 on PIL-261, sections 5.3 and 7): the
// learner's quiz addresses. A sending is a learner's only: anyone without the
// learner role here today gets today's plain 403 before any lookup, and nothing
// is stored. Reading stays open to everyone who reads the subject (AT-3.8: an
// admin or publisher opening the take address is sent to the preview).
use('/s/:spaceId/quiz/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && !c.get('space').roles.includes('learner')) return refuse(c, 403, 'noAccess');
  await next();
});

/** Who previews (section 4.1): with the widest role held here today, admin then publisher. */
function previewerOf(c: C): Previewer | null {
  const roles = c.get('space').roles;
  const userId = c.get('user')!.id;
  if (roles.includes('admin')) return { kind: 'admin', userId };
  if (roles.includes('publisher')) return { kind: 'publisher', userId };
  return null;
}

function spaceView(space: CurrentSpace): SpaceView {
  return {
    id: space.id, name: space.name, primaryColor: space.kit.theme.primaryColor, hasLogo: Boolean(space.kit.theme.logoKey),
    guardian: space.roles.includes('guardian'), learner: space.roles.includes('learner'),
    staff: space.roles.includes('admin') || space.roles.includes('publisher'),
  };
}

/** Words, language and theme of a page inside the space, in the language of this person's pages. */
function spaceLabel(c: C) {
  const space = c.get('space');
  const lang = c.get('lang');
  return { t: makeLabel(lang, space.kit), lang, view: spaceView(space) };
}

function renderAdminHome(c: C) {
  const { t, lang, view } = spaceLabel(c);
  return page(c, adminHome(t, lang, view, c.get('user')!.display_name));
}

async function renderPublisherHome(c: C) {
  const { t, lang, view } = spaceLabel(c);
  const user = c.get('user')!;
  const subjects = await subjectsForPublisher(c.get('db'), view.id, user.id);
  return page(c, publisherHome(t, lang, view, user.display_name, subjects));
}

// The notice of the learner while lesson activity is on (R2-d, AT-15f), told in full
// once per account, space, browser and switch-on, then folded (wave 1, section
// 7.2, src/notice.ts). The full form sets the cookie that holds the tick of
// the current switch-on; nothing is stored on the server. Off: no notice.
function noticeFor(c: C, setting: ActivitySetting): NoticeForm | null {
  if (!setting.enabled) return null;
  if (!setting.switchedOnAt) return 'full';
  const spaceId = c.get('space').id;
  const name = noticeCookieName(spaceId, c.get('user')!.id);
  const form = noticeFormFor(getCookie(c, name), setting.switchedOnAt);
  if (form === 'full' && c.req.method === 'GET') setCookie(c, name, setting.switchedOnAt, noticeCookieOptions(spaceId, new URL(c.req.url).protocol === 'https:'));
  return form;
}

/** The subject cards of the learner with their progress and latest announcements: the same cards on the home and on My subjects. */
async function learnerCardsView(c: C, today: string) {
  const { view } = spaceLabel(c);
  // Wave 1 (section 4): one card per subject, from one read whatever their number.
  const cards = await learnerCards(c.get('db'), view.id, c.get('user')!.id, today);
  // LMS wave 2, W2-2 (section 8): "Continue where you stopped" and the cards'
  // done lines, from this learner's own marks (one more read, whatever their
  // number); a mark counts only on a lesson of one of these cards (section 6.3).
  const where = continueWhere(cards, await markOrder(c.get('db'), signedInLearner(c)), today);
  // LMS redesign R1a (UX-55 row, S13): each card's latest announcement, as its subject page shows it, one more read
  // (in place of wave 5's home block, which is gone from the home).
  const latest = await latestRows(c.get('db'), view.id, cards.map((x) => x.id));
  return { cards, where, latest };
}

async function renderLearnerHome(c: C) {
  const { t, lang, view } = spaceLabel(c);
  const user = c.get('user')!;
  const learner = c.get('space').roles.includes('learner');
  // LMS wave 8 (D1): the one instant of the request, and its UTC day, for every date rule below.
  const at = now();
  const today = utcDate(at);
  const { cards, where, latest } = learner ? await learnerCardsView(c, today) : { cards: [], where: null, latest: new Map() };
  // R2-d (AT-15f): every learner is told while lesson activity is on, whether or not a guardian is linked.
  const notice = learner ? noticeFor(c, await activitySetting(c.get('db'), view.id)) : null;
  // LMS wave 6 (sections 5.1 to 5.4): this learner's own to-do list, one more read, every group from one instant;
  // from R1a its first three items are the home's due-soon strip.
  const day = todoWindow(at);
  const groups = learner ? todoGroups(await learnerTodo(c.get('db'), signedInLearner(c), day.today, day.last, TODO_MAX_PER_GROUP)) : null;
  return page(c, learnerHome(t, lang, view, user.display_name, cards, notice, where, latest, today, groups));
}

/** What /s/<space> answers this person (each role's home), so the learner's own pages refuse exactly as the home does. */
function homeFor(c: C) {
  const roles = c.get('space').roles;
  if (roles.includes('admin')) return renderAdminHome(c);
  if (roles.includes('publisher')) return renderPublisherHome(c);
  if (roles.includes('guardian') && !roles.includes('learner')) return renderGuardianHome(c);
  return renderLearnerHome(c);
}

// LMS redesign R1a (product-contract v2 on PIL-322, S9; ux-plan UX-102): My subjects and the to-do page, read
// only. Anyone the learner home is not drawn for gets exactly what /s/<space> gives them (the same access check,
// the same function, AT-R1a.3c); a learner gets the page.
const learnerHomeShown = (c: C) => {
  const roles = c.get('space').roles;
  return roles.includes('learner') && !roles.includes('admin') && !roles.includes('publisher');
};

app.get(`/s/:spaceId/${SUBJECTS_SEGMENT}`, async (c) => {
  if (!learnerHomeShown(c)) return homeFor(c);
  const { t, lang, view } = spaceLabel(c);
  const user = c.get('user')!;
  const today = utcDate(now());
  const { cards, where, latest } = await learnerCardsView(c, today);
  return page(c, mySubjectsPage(t, lang, view, cards, where.progress, latest));
});

app.get('/s/:spaceId/todo', async (c) => {
  if (!learnerHomeShown(c)) return homeFor(c);
  const { t, lang, view } = spaceLabel(c);
  const day = todoWindow(now());
  const groups = todoGroups(await learnerTodo(c.get('db'), signedInLearner(c), day.today, day.last, TODO_MAX_PER_GROUP));
  // LMS redesign R1b (S7): each row in its subject's chosen look, one read for all rows.
  const looks = await subjectLooks(c.get('db'), view.id, groups.flatMap((g) => g.items.map((i) => i.subjectId)));
  return page(c, todoPage(t, lang, view, groups, day.today, looks));
});

// The guardian home (release 2, R2-a): every learner actively linked to this
// person whose own access is active today, each with the subjects they see.
// Found from the session's person on every request, so a removed link or an
// ended learner is gone from the very next page. From R2-d, while lesson
// activity is on, each learner's card leads to their lesson-activity page.
// LMS wave 1, L2 (section 8.1): each card also shows the learner's first
// result row and, while activity is on, the newest row of their activity page.
// A fixed number of reads, whatever the number of cards: one per kind of
// thing, for all of this guardian's links at once, kept only for the learners
// linkedLearners found (the same rules as the learner and activity pages).
async function renderGuardianHome(c: C) {
  const { t, lang, view } = spaceLabel(c);
  const db = c.get('db');
  const user = c.get('user')!;
  const learners = await linkedLearners(db, view.id, user.id, now());
  const setting = await activitySetting(db, view.id);
  const on = setting.enabled && setting.since !== null;
  const cards: GlanceCard[] = [];
  if (learners.length) {
    const subjects = await subjectsSeenByLinked(db, view.id, user.id);
    const latest = await latestResultsOfLinked(db, view.id, user.id);
    const opened = on ? await lastOpenedOfLinked(db, view.id, user.id, setting.since!, utcDate(now())) : new Map<string, { title: string; date: string }>();
    for (const learner of learners) {
      cards.push({ learner, subjects: subjects.get(learner.id) ?? [], latest: latest.get(learner.id) ?? null, lastOpened: opened.get(learner.id) ?? null });
    }
  }
  return page(c, guardianHome(t, lang, view, user.display_name, cards, setting.enabled));
}

// The space home is the home of the person's main role: an admin gets the
// admin home, a publisher the publisher home, a learner the learner home, and
// a guardian with no other role here the guardian home. A guardian who also
// holds another role reaches the guardian home from the nav (AT-9h).
app.get('/s/:spaceId', (c) => homeFor(c));
app.get('/s/:spaceId/admin', (c) => renderAdminHome(c));
app.get('/s/:spaceId/publish', (c) => renderPublisherHome(c));
app.get('/s/:spaceId/linked', (c) => renderGuardianHome(c));

// One linked learner's page. Anyone the viewer may not see now (not linked,
// link removed, access ended, another space, no such person) gets the same
// 403 page, byte for byte, so an address reveals nothing.
app.get('/s/:spaceId/linked/:learnerId', async (c) => {
  const db = c.get('db');
  const { t, lang, view } = spaceLabel(c);
  const learner = await linkedLearner(db, view.id, c.get('user')!.id, c.req.param('learnerId'), now());
  if (!learner) return refuse(c, 403, 'noAccess');
  // R2-c (AT-11d): the learner's own published results, read only once the link is checked.
  const results = await ownResults(db, view.id, learner.id);
  const activity = (await activitySetting(db, view.id)).enabled;
  const subjects = await subjectsSeenBy(db, view.id, learner.id);
  // LMS wave 6, W6-1c (contract v3 addendum on PIL-265, G4): while lesson activity is on, that learner's own
  // to-do list, read only now that the link is checked, for the learner linkedLearner found (one more read).
  const day = todoWindow(now());
  const todo = activity ? todoGroups(await learnerTodo(db, linkedAsLearner(c, learner), day.today, day.last, TODO_MAX_PER_GROUP)) : [];
  // LMS wave 7, W7-3 (contract v3 addendum on PIL-285, G4): that learner's quiz scores, whatever the activity setting,
  // read only now that the link is checked, with the id linkedLearner returned (one more statement).
  const quizzes = await quizScoresOfLinked(db, view.id, learner.id);
  return page(c, guardianLearnerPage(t, lang, view, { learner, subjects }, results, activity, todo, quizzes));
});

// One linked learner's lesson activity (R2-d, AT-15c): read only once the link
// is checked, exactly as the learner's page above (the same 403 page for
// anyone the viewer may not see now). Dates on or after "Recording since",
// the later of the switch-on day and this guardian's link day (AT-15c-2).
// While the setting is off, the "not switched on" line only (AT-15a).
app.get('/s/:spaceId/linked/:learnerId/activity', async (c) => {
  const db = c.get('db');
  const { t, lang, view } = spaceLabel(c);
  const guardianId = c.get('user')!.id;
  const learners = await linkedLearners(db, view.id, guardianId, now());
  const learner = learners.find((l) => l.id === c.req.param('learnerId'));
  if (!learner) return refuse(c, 403, 'noAccess');
  const setting = await activitySetting(db, view.id);
  const linked = await linkedSince(db, view.id, guardianId, learner.id);
  let on = null;
  if (setting.enabled && setting.since && linked) {
    const since = recordingSince(setting.since, linked);
    on = { since, blocks: await activityOf(db, view.id, learner.id, since, utcDate(now())) };
  }
  return page(c, guardianActivityPage(t, lang, view, { learners, learner, on }));
});

// My results (release 2, R2-b, AT-11a to 11c), behind the learner gate: the
// own published results of the person signed in, found from that person only.
// One result's address answers the same 403 page, byte for byte, for anything
// that is not one of the viewer's own published results: another person's,
// a draft, another space's, or no such row.
app.get('/s/:spaceId/results', async (c) => {
  const { t, lang, view } = spaceLabel(c);
  return page(c, myResultsPage(t, lang, view, await ownResults(c.get('db'), view.id, c.get('user')!.id)));
});

app.get('/s/:spaceId/results/:resultId', async (c) => {
  const { t, lang, view } = spaceLabel(c);
  const result = await ownResult(c.get('db'), view.id, c.get('user')!.id, c.req.param('resultId'));
  if (!result) return refuse(c, 403, 'noAccess');
  return page(c, resultPage(t, lang, view, result));
});

app.get('/s/:spaceId/logo', (c) => serveLogo(c, c.get('space').id, c.get('space').kit.theme.logoKey));

// ------------------------------------------------------- view as learner ----
// LMS wave 3a (product-contract v2 on PIL-216, sections 4 to 9). A preview is
// the learner's page, drawn by the learner's own view functions from the same
// reads, as a made-up learner who exists only for the page: assigned what the
// banner's scope line says, with no results and no record. It writes nothing:
// recordOpen is never called, no cookie is set (the notice, when it shows, is
// always the full form and never reads or sets the notice cookie), and no
// result is read. Only the session upkeep and the usage count every page view
// makes remain (section 6.2). Every page is sent with Cache-Control: no-store
// by page().

// `from` (section 8.3): only these shapes are carried by the preview's links;
// anything else is dropped. The Back address is built from it only after its
// id is checked in this space and within the person's scope now.
const FROM_SHAPE = /^(home|(topic|subject|lesson):[A-Za-z0-9-]{1,64})$/;
const fromOf = (c: C): string | null => {
  const from = c.req.query('from') ?? '';
  return FROM_SHAPE.test(from) ? from : null;
};

/** The page the preview was opened from, or the person's space home (section 8.3). */
async function previewBack(c: C, previewer: Previewer, from: string | null): Promise<string> {
  const space = c.get('space');
  const home = `/s/${space.id}`;
  const [kind, id] = (from ?? '').split(':');
  const db = c.get('db');
  if (kind === 'topic' && previewer.kind === 'admin') {
    const subject = await previewableSubject(db, space.id, previewer, id);
    return subject ? `/s/${space.id}/admin/topics/${subject.id}` : home;
  }
  // The editors are the publisher's own pages: behind the publisher gate, for the subjects they publish.
  const publisher: Previewer = { kind: 'publisher', userId: previewer.userId };
  if (kind === 'subject' && space.roles.includes('publisher')) {
    const subject = await previewableSubject(db, space.id, publisher, id);
    return subject ? subjectEditorPath(space.id, subject.id) : home;
  }
  if (kind === 'lesson' && space.roles.includes('publisher')) {
    const lesson = await findLesson(db, space.id, id);
    const subject = lesson && (await previewableSubject(db, space.id, publisher, lesson.subject_id));
    return lesson && subject ? lessonEditorPath(space.id, lesson.id) : home;
  }
  return home;
}

/** The learner page's space view, drawn as a preview (sections 7.2 and 8). */
async function previewView(c: C, previewer: Previewer, scope: 'home' | 'one', unpublished = false): Promise<SpaceView> {
  const space = c.get('space');
  const from = fromOf(c);
  const s: PreviewScope = `${previewer.kind}-${scope}`;
  const frame = previewFrame({
    t: makeLabel(c.get('lang'), space.kit), lang: c.get('lang'), scope: s, unpublished,
    back: await previewBack(c, previewer, from), base: `/s/${space.id}/preview`, from,
  });
  // The made-up learner: a learner here (My results in the navigation), nothing else.
  return { ...spaceView(space), guardian: false, learner: true, preview: frame };
}

/** The admin's preview shows the learner's notice in full while activity is on; a publisher's never (section 5). */
async function previewNotice(c: C, previewer: Previewer): Promise<NoticeForm | null> {
  if (previewer.kind !== 'admin') return null;
  return (await activitySetting(c.get('db'), c.get('space').id)).enabled ? 'full' : null;
}

app.get('/s/:spaceId/preview', async (c) => {
  const previewer = previewerOf(c)!;
  const { t, lang } = spaceLabel(c);
  const view = await previewView(c, previewer, 'home');
  // LMS wave 8 (A1): the made-up learner meets the dates of today, from the request's one instant.
  const at = now();
  const cards = await previewCards(c.get('db'), view.id, previewer, utcDate(at));
  const notice = await previewNotice(c, previewer);
  // LMS redesign R1a (UX-55 row): each card's latest announcement, as the preview's subject page shows it, one more read.
  const latest = await latestRows(c.get('db'), view.id, cards.map((x) => x.id));
  // LMS wave 6 (section 5.6): the to-do list of that made-up learner, with no done marks, one more read (R1a: the due-soon strip).
  const day = todoWindow(at);
  const groups = todoGroups(await previewTodo(c.get('db'), view.id, previewer, day.today, day.last, TODO_MAX_PER_GROUP));
  return page(c, learnerHome(t, lang, view, t('learner'), cards, notice, undefined, latest, day.today, groups));
});

app.get('/s/:spaceId/preview/results', async (c) => {
  const previewer = previewerOf(c)!;
  const { t, lang } = spaceLabel(c);
  // No result is read: the made-up learner has none (section 5).
  return page(c, myResultsPage(t, lang, await previewView(c, previewer, 'home'), []));
});

app.get('/s/:spaceId/preview/learn/:subjectId', async (c) => {
  const previewer = previewerOf(c)!;
  const db = c.get('db');
  const space = c.get('space');
  const subject = await previewableSubject(db, space.id, previewer, c.req.param('subjectId'));
  if (!subject) return refuse(c, 403, 'noAccess');
  const { t, lang } = spaceLabel(c);
  const view = await previewView(c, previewer, 'one', subject.is_published !== 1);
  // LMS wave 8 (A1): a new learner today: a hidden chapter not open yet is absent.
  const today = utcDate(now());
  const parts = shownChapters(await outline(db, space.id, subject.id), today);
  // LMS wave 5 (section 5.4): the block exactly as a learner sees it (an unpublished subject's as it will be once published), one more read.
  const ann = subjectBlock(t, lang, await subjectRows(db, space.id, subject.id));
  // LMS wave 7 (section 5.6): the quiz section of a made-up learner with no attempt, one more read.
  const quizzes = quizSection(t, view, await learnerQuizzes(db, space.id, subject.id, PREVIEW_LEARNER));
  // LMS wave 4 (section 5.5): a subject in order shows a new learner's locks (no marks); no done mark is read.
  return page(c, subjectPage(t, lang, view, subject, parts, c.req.query('open'), undefined, newLearnerLocks(subject, parts, today), ann, quizzes));
});

/** LMS wave 4 (section 5.5): the locks a new learner with no marks meets in a subject in order (the made-up learner of a preview); null with the setting off.
 * LMS wave 8 (A1): and the dates of today, so a chapter not open yet is locked with its date; null when nothing locks and the setting is off. */
const newLearnerLocks = (subject: SubjectRow, parts: OutlineChapter[], today: string): ChapterLocks | null =>
  learnerChapterLocks(parts, new Set(), subject.chapters_in_order === 1, today);

app.get('/s/:spaceId/preview/read/:lessonId', async (c) => {
  const previewer = previewerOf(c)!;
  const db = c.get('db');
  const space = c.get('space');
  const lesson = await findLesson(db, space.id, c.req.param('lessonId'));
  if (!lesson) {
    // Removed, itself or with its chapter: "not found" within scope, as for a learner; otherwise the refusal.
    const removedFrom = await removedLessonSubject(db, space.id, c.req.param('lessonId'));
    const inScope = removedFrom && (await previewableSubject(db, space.id, previewer, removedFrom));
    return inScope ? refuse(c, 404, 'notFound') : refuse(c, 403, 'noAccess');
  }
  const subject = await previewableSubject(db, space.id, previewer, lesson.subject_id);
  if (!subject) return refuse(c, 403, 'noAccess');
  // LMS wave 8 (A1, L1): a lesson of a hidden chapter not open yet answers as a lesson id that does not exist.
  const today = utcDate(now());
  if (hiddenNow(lesson, today)) return refuse(c, 403, 'noAccess');
  const { t, lang } = spaceLabel(c);
  const view = await previewView(c, previewer, 'one', subject.is_published !== 1);
  const parts = shownChapters(await outline(db, space.id, subject.id), today);
  // LMS wave 4 (section 5.5): in a subject in order, a lesson a new learner cannot open yet is the locked page, with preview addresses (wave 8: also by date).
  const locks = newLearnerLocks(subject, parts, today);
  const reason = locks?.locked.get(lesson.chapter_id);
  if (locks && reason) return page(c, lockedLessonPage(t, lang, view, { subject, lesson, reason, locks, steps: lessonSequence(parts) }));
  const materials = await lessonMaterials(db, space.id, lesson.id);
  const steps = lessonSequence(parts);
  const place = { steps, index: Math.max(0, steps.findIndex((s) => s.id === lesson.id)) };
  // LMS wave 2 (UX-31): the made-up learner has no marks; the done block is "Mark as done", inert, and no done mark is read.
  return page(c, lessonPage(t, lang, view, { subject, lesson, materials, place, notice: await previewNotice(c, previewer), done: { kind: 'inert' }, locks }));
});

// Reading: a subject, a lesson, a stored file. Anything the person may not
// read here (another space's id, a subject not assigned, unpublished, or no
// such id) answers the same 403, so an address reveals nothing. A lesson or a
// file that was removed (AT-8), itself or with its lesson or chapter, answers
// "not found" (404) to someone who may read its subject, and 403 to anyone
// else; no removed row is ever read for the page itself (src/learning.ts).
async function removedOrRefused(c: C, subjectId: string | null) {
  const subject = subjectId && (await readableSubject(c.get('db'), c.get('space'), c.get('user')!.id, subjectId));
  return subject ? refuse(c, 404, 'notFound') : refuse(c, 403, 'noAccess');
}

app.get('/s/:spaceId/learn/:subjectId', async (c) => {
  const db = c.get('db');
  const space = c.get('space');
  const subject = await readableSubject(db, space, c.get('user')!.id, c.req.param('subjectId'));
  if (!subject) return refuse(c, 403, 'noAccess');
  const { t, lang, view } = spaceLabel(c);
  // LMS wave 2 (section 5): ticks and the progress line, from this person's own marks, only when they read it as a learner.
  const marks = (await readsAsLearner(db, space, c.get('user')!.id, subject)) ? await doneLessonIds(db, signedInLearner(c)) : undefined;
  // LMS wave 8 (section 3.3, T1): read as a learner, a hidden chapter not open yet is absent; everyone else sees every chapter.
  const today = utcDate(now());
  const all = await outline(db, space.id, subject.id);
  const parts = marks ? shownChapters(all, today) : all;
  // LMS wave 4 (section 5.1): the locks, from the same outline and marks, only for a subject read as a learner: by order
  // when the subject is in order, and (LMS wave 8, C1) by date; null when nothing locks with the setting off.
  const locks = marks ? learnerChapterLocks(parts, marks, subject.chapters_in_order === 1, today) : null;
  // LMS wave 5 (sections 5.1, 5.2): the subject's announcements for everyone who reads it here, one more read.
  const ann = subjectBlock(t, lang, await subjectRows(db, space.id, subject.id));
  // LMS wave 7 (section 5.1): the quiz section, one more read, with this person's own scores (staff have none).
  const quizzes = quizSection(t, view, await learnerQuizzes(db, space.id, subject.id, c.get('user')!.id));
  // Wave 1 (section 6): ?open=all, ?open=none or one chapter of this subject; any other value is ignored.
  return page(c, subjectPage(t, lang, view, subject, parts, c.req.query('open'), marks, locks, ann, quizzes));
});

/** LMS wave 4 (sections 5.1 to 5.4): for a subject in order read as a learner,
 * the outline, this learner's marks and the locks they give (two reads: the
 * outline and the marks); null with the setting off or for anyone not reading
 * it as a learner, who never meets a lock. LMS wave 8: a route that already
 * asked wave 2's learner check passes its answer (asLearner), so it is asked once. */
async function learnerLocks(c: C, subject: SubjectRow, today: string, asLearner?: boolean): Promise<{ parts: OutlineChapter[]; marks: Set<string>; locks: ChapterLocks } | null> {
  const db = c.get('db');
  const space = c.get('space');
  if (subject.chapters_in_order !== 1 || !(asLearner ?? (await readsAsLearner(db, space, c.get('user')!.id, subject)))) return null;
  const marks = await doneLessonIds(db, signedInLearner(c));
  // LMS wave 8 (C1, C2): the chapters shown today, with their dates in the rule.
  const parts = shownChapters(await outline(db, space.id, subject.id), today);
  return { parts, marks, locks: chapterLocks(parts, marks, { today, inOrder: true }) };
}

/** LMS wave 4, W4-1b (section 5.4): the status line after a press that changed
 * what is open, only when the address's flag is there and matches the current
 * state (as wave 2's status rule). A mark opened the chapter after this
 * lesson's chapter (the first with shown lessons; it is the first one a mark
 * here can open), so it is named while it is open; an undo locked what comes
 * after this lesson's chapter, so that chapter is named while the one after it
 * is locked. Anything else shows only wave 2's sentence. */
function openChange(c: C, order: { parts: OutlineChapter[]; locks: ChapterLocks }, lesson: { chapter_id: string; chapter_title: string }, status: string): OpenChange | null {
  const at = order.parts.findIndex((ch) => ch.id === lesson.chapter_id);
  const following = at < 0 ? undefined : order.parts.slice(at + 1).find((ch) => ch.lessons.length > 0);
  if (!following) return null;
  if (status === 'done' && c.req.query('opened') === '1' && !order.locks.locked.has(following.id)) return { kind: 'opened', title: following.title };
  if (status === 'not-done' && c.req.query('relocked') === '1' && order.locks.locked.has(following.id)) return { kind: 'relocked', title: lesson.chapter_title };
  return null;
}

/** The chapter a lesson sits in, on an outline. */
const chapterOfLesson = (parts: OutlineChapter[], lessonId: string) => parts.find((ch) => ch.lessons.some((l) => l.id === lessonId))?.id ?? null;

app.get('/s/:spaceId/read/:lessonId', async (c) => {
  const db = c.get('db');
  const space = c.get('space');
  const lesson = await findLesson(db, space.id, c.req.param('lessonId'));
  if (!lesson) return removedOrRefused(c, await removedLessonSubject(db, space.id, c.req.param('lessonId')));
  const subject = await readableSubject(db, space, c.get('user')!.id, lesson.subject_id);
  if (!subject) return refuse(c, 403, 'noAccess');
  const { t, lang, view } = spaceLabel(c);
  // LMS wave 8 (D1): the request's one instant and its UTC day.
  const at = now();
  const today = utcDate(at);
  // Wave 2's one check whether this person reads the subject as a learner (asked once, as before; free for a learner alone).
  const asLearner = await readsAsLearner(db, space, c.get('user')!.id, subject);
  // LMS wave 8 (section 3.3, L1): a lesson of a hidden chapter not open yet answers exactly as a lesson that does not exist.
  if (asLearner && hiddenNow(lesson, today)) return removedOrRefused(c, null);
  const inOrder = subject.chapters_in_order === 1;
  // In order, wave 4's lock gate reads the marks and the outline; otherwise the outline alone.
  const order = asLearner && inOrder ? await learnerLocks(c, subject, today, true) : null;
  const marks = order?.marks ?? null;
  const all = order ? null : await outline(db, space.id, subject.id);
  const parts = order ? order.parts : asLearner ? shownChapters(all!, today) : all!;
  // LMS wave 4 (section 5.4) and wave 8 (C1): a lesson of a chapter locked by order or by date is the locked page (200): no material is read, no open recorded, no done block.
  const locks = order ? order.locks : asLearner ? learnerChapterLocks(parts, new Set(), false, today) : null;
  const reason = locks?.locked.get(lesson.chapter_id);
  if (locks && reason) return page(c, lockedLessonPage(t, lang, view, { subject, lesson, reason, locks, steps: lessonSequence(parts) }));
  const materials = await lessonMaterials(db, space.id, lesson.id);
  // Wave 1 (section 5.1): where the lesson sits in the sequence of its subject, from the outline the subject page shows.
  const steps = lessonSequence(parts);
  const place = { steps, index: Math.max(0, steps.findIndex((s) => s.id === lesson.id)) };
  // R2-d (AT-15d, 15f): a learner opening their own lesson is told while lesson
  // activity is on, and the day is kept (one statement that checks the setting
  // and the assignment again). Only a GET is an open: HEAD answers the same
  // page and writes nothing. A failed write never stops the lesson (AT-15i);
  // its log line is the fixed event alone, with no name, title or id.
  const learner = space.roles.includes('learner');
  const notice = learner ? noticeFor(c, await activitySetting(db, space.id)) : null;
  if (notice && c.req.method === 'GET') {
    try {
      await recordOpen(db, { spaceId: space.id, lessonId: lesson.id, learnerId: c.get('user')!.id, now: at });
    } catch {
      logError('activity write failed');
    }
  }
  // LMS wave 2 (section 4): the done block, only for a person reading this lesson as a learner, with their own state.
  // The status line of a press shows only when it matches the stored state; a failed save always says so.
  let done: DoneBlock | null = null;
  let well: WellDone | null = null;
  // In order, the marks already read give this lesson's state (no further read); otherwise wave 2's one read, which
  // after a done press (LMS redesign R3) reads all of this learner's marks instead of one, for the "well done" card.
  if (asLearner) {
    const asked = c.req.query('marked');
    const own = marks ?? (asked === 'done' ? await doneLessonIds(db, signedInLearner(c)) : null);
    const isMarked = own ? own.has(lesson.id) : await isDone(db, signedInLearner(c), lesson.id);
    const status = asked === 'failed' || (asked === 'done' && isMarked) || (asked === 'not-done' && !isMarked) ? asked : null;
    done = { kind: 'learner', done: isMarked, status, change: inOrder && locks && status ? openChange(c, { parts, locks }, lesson, status) : null };
    // LMS redesign R3 (section 9, UX-118): computed at this GET from the viewer's own marks, nothing stored.
    if (status === 'done' && own) well = wellDoneOf(parts, own, locks, lesson.chapter_id);
  }
  return page(c, lessonPage(t, lang, view, { subject, lesson, materials, place, notice, done, locks, well }));
});

// LMS wave 2 (section 4): "Mark as done" and "Mark as not done", a plain form
// with one field, state. Behind the learner gate above. Refused with the
// reading page's own answer for this person and lesson, and nothing stored,
// unless the person reads this lesson as a learner (published, assigned to
// them, not removed). The learner is the signed-in person and the space the
// address's: nothing else in the request is read. A set, not a switch: done
// makes the mark exist, not-done makes it not exist. Then back to the same
// lesson at its done block, whose status line says what happened. A failed
// write keeps the state and says so; its log line is the fixed event alone.
// GET and HEAD have no route here: 404 to a learner, and nothing is written.
app.post('/s/:spaceId/read/:lessonId/done', async (c) => {
  const db = c.get('db');
  const space = c.get('space');
  const lesson = await findLesson(db, space.id, c.req.param('lessonId'));
  if (!lesson) return removedOrRefused(c, await removedLessonSubject(db, space.id, c.req.param('lessonId')));
  const subject = await readableSubject(db, space, c.get('user')!.id, lesson.subject_id);
  if (!subject || !(await readsAsLearner(db, space, c.get('user')!.id, subject))) return refuse(c, 403, 'noAccess');
  // LMS wave 8 (section 3.3): before its chapter opens, a press is refused and nothing is stored: as a lesson
  // that does not exist when the chapter is hidden, as a locked lesson when it is shown locked.
  const today = utcDate(now());
  if (hiddenNow(lesson, today)) return removedOrRefused(c, null);
  if (notOpenYet(lesson, today)) return refuse(c, 403, 'noAccess');
  // LMS wave 4 (section 5.4): a lesson of a locked chapter accepts no press (done or not-done); nothing is stored.
  const order = await learnerLocks(c, subject, today);
  if (order?.locks.locked.has(lesson.chapter_id)) return refuse(c, 403, 'noAccess');
  const state = field(await c.req.parseBody(), 'state');
  if (state !== 'done' && state !== 'not-done') {
    const t = label(c, space.kit);
    return page(c, messagePage(t, c.get('lang'), t('choiceInvalid'), true), 400);
  }
  let marked: string = state;
  try {
    if (state === 'done') await markDone(db, signedInLearner(c), lesson.id);
    else await markNotDone(db, signedInLearner(c), lesson.id);
  } catch {
    logError('progress write failed');
    marked = 'failed';
  }
  // LMS wave 4, W4-1b (section 5.4): in order, the open chapters before and after the write, from the marks
  // already read (no further read); the address says so only when they differ.
  let change = '';
  if (order && marked !== 'failed') {
    const after = new Set(order.marks);
    if (marked === 'done') after.add(lesson.id);
    else after.delete(lesson.id);
    const lockedAfter = chapterLocks(order.parts, after, { today, inOrder: true }).locked;
    const lockedBefore = order.locks.locked;
    if ([...lockedBefore.keys()].some((id) => !lockedAfter.has(id))) change = '&opened=1';
    else if ([...lockedAfter.keys()].some((id) => !lockedBefore.has(id))) change = '&relocked=1';
  }
  // LMS redesign R3 (section 5, UX-27 row): the press that finishes the chapter lands on the "well done" card's heading;
  // the page decides by itself whether to draw the card. In order the marks and outline are already read; otherwise two reads.
  let at = '#done-state';
  if (marked === 'done') {
    const parts = order ? order.parts : shownChapters(await outline(db, space.id, subject.id), today);
    const after = order ? new Set(order.marks) : await doneLessonIds(db, signedInLearner(c));
    after.add(lesson.id);
    if (chapterFinished(parts, after, lesson.chapter_id)) at = '#well-done';
  }
  return c.redirect(`/s/${space.id}/read/${lesson.id}?marked=${marked}${change}${at}`, 303);
});

app.get('/s/:spaceId/file/:materialId', async (c) => {
  const db = c.get('db');
  const space = c.get('space');
  const file = await findFile(db, space.id, c.req.param('materialId'));
  if (!file) return removedOrRefused(c, await removedMaterialSubject(db, space.id, c.req.param('materialId')));
  const subject = await readableSubject(db, space, c.get('user')!.id, file.subject_id);
  if (!subject) return refuse(c, 403, 'noAccess');
  // LMS wave 8 (section 3.3): read as a learner before its chapter opens, a file is refused with no bytes: as a
  // file that does not exist when the chapter is hidden, as wave 4 refuses a locked lesson's file when shown locked.
  // The learner check is asked only for a chapter not open yet, so no other request reads more.
  const today = utcDate(now());
  if (notOpenYet(file, today) && (await readsAsLearner(db, space, c.get('user')!.id, subject))) {
    return hiddenNow(file, today) ? removedOrRefused(c, null) : refuse(c, 403, 'noAccess');
  }
  // LMS wave 4 (section 5.4): a file of a lesson in a locked chapter answers 403, with no bytes.
  const order = await learnerLocks(c, subject, today);
  const chapterId = order && chapterOfLesson(order.parts, file.lesson_id);
  if (order && chapterId && order.locks.locked.has(chapterId)) return refuse(c, 403, 'noAccess');
  const obj = await c.env.FILES.get(file.storage_key);
  if (!obj) return refuse(c, 404, 'notFound');
  const headers = materialFileHeaders(file.kind, obj.httpMetadata?.contentType ?? '', obj.httpEtag);
  if (c.req.header('if-none-match') === obj.httpEtag) {
    obj.body.cancel();
    return new Response(null, { status: 304, headers });
  }
  return new Response(obj.body, { headers });
});

// ----------------------------------------------------------------- admin ----
// The admin's screens (AT-2), all under /s/<space>/admin behind the admin
// gate: people (appoint a publisher or a learner; one person's page with a
// new password and a reset link), groups and subjects. Every lookup and write
// is inside this space (src/admin.ts). A refused form shows its plain message
// on the same page and stores nothing; a done form answers 303.
const NAME_MAX = 100;

async function countryCodeOf(c: C, spaceId: string): Promise<string> {
  const row = await c.get('db').first<{ default_country_code: string }>('SELECT default_country_code FROM space WHERE id = ?', spaceId);
  return row?.default_country_code ?? '';
}

/** Whether a person's access here has ended (by its end date, or with "End access now"). */
const hasEnded = (p: PersonRow) => membershipStatus(p.valid_from, p.valid_until, now(), p.ended_on) === 'ended';

// The people list (release 1.1): a search box that the server answers (part
// of a name or a username, in this space only), and the people whose access
// has ended in a collapsed "Ended" part below the others.
async function renderPeople(c: C, extra: { values?: AppointForm; error?: string; roleError?: boolean } = {}, status: 200 | 400 = 200) {
  const { t, lang, view } = spaceLabel(c);
  const search = c.req.method === 'GET' ? searchText(c.req.query('q') ?? '') : '';
  const people = (await peopleOf(c.get('db'), view.id, search)).map((p) => ({ ...p, ended: hasEnded(p) }));
  // LMS-D9: after Appoint, the person just added (found only among this space's people, by id).
  const addedId = c.req.method === 'GET' ? c.req.query('added') ?? '' : '';
  const added = addedId ? people.find((p) => p.id === addedId && !p.ended) : undefined;
  const body = peoplePage(t, lang, view, {
    people, search, today: utcDate(now()), ownEnd: c.get('space').validUntil, values: extra.values ?? {}, error: extra.error, roleError: extra.roleError, added,
  });
  return page(c, body, status);
}

app.get('/s/:spaceId/admin/people', (c) => renderPeople(c));

// Rules 1 and 2: an admin appoints a publisher or a learner only, never past
// their own end date. The mobile is read the local way with the space's
// default country code and kept in international form.
app.post('/s/:spaceId/admin/people', async (c) => {
  const db = c.get('db');
  const space = c.get('space');
  const { t } = spaceLabel(c);
  const body = await c.req.parseBody();
  const values: AppointForm = {
    display_name: field(body, 'display_name'),
    username: field(body, 'username').toLowerCase(),
    role: field(body, 'role'),
    mobile: field(body, 'mobile'),
    valid_until: field(body, 'valid_until'),
  };
  const password = typeof body.password === 'string' ? body.password : '';
  const mobile = normaliseMobile(values.mobile ?? '', await countryCodeOf(c, space.id));
  const today = utcDate(now());
  const end = values.valid_until ?? '';
  const role = values.role ?? '';
  const displayName = cleanDisplayName(values.display_name ?? '');
  const error =
    !displayName ? t('displayNameInvalid')
      : !isUsername(values.username ?? '') ? t('usernameInvalid')
        : password.length < MIN_PASSWORD ? t('passwordTooShort')
          // LMS-D9: no role is preselected, so none chosen is its own plain refusal.
          : role === '' ? t('roleRequired')
            : !isAppointable(role) ? t('roleInvalid')
              : !mobile ? t('mobileInvalid')
                : !isIsoDate(end) || end < today ? t('endDateInvalid')
                  : end > space.validUntil ? t('endDateBeyondOwn', { date: space.validUntil })
                    : (await db.first('SELECT 1 AS one FROM user WHERE username = ?', values.username!)) ? t('usernameTaken')
                      : undefined;
  if (error || !mobile || !displayName || !isAppointable(role)) {
    return renderPeople(c, { values, error, roleError: error !== undefined && (error === t('roleRequired') || error === t('roleInvalid')) }, 400);
  }
  let added: string;
  try {
    added = await appoint(db, {
      spaceId: space.id, grantedBy: c.get('user')!.id, username: values.username!, passwordHash: await hashPassword(password, c.get('iterations')),
      displayName, mobile, role, validFrom: today, validUntil: end, now: now(),
    });
  } catch {
    return renderPeople(c, { values, error: t('usernameTaken') }, 400); // taken in the same instant
  }
  return c.redirect(`/s/${space.id}/admin/people?added=${added}#done`, 303);
});

// LMS wave 3b, W3b-1 (product-contract v2 on PIL-232, sections 4 to 7): add a
// class from a spreadsheet, behind the admin gate, into the space of the
// address only (never one named in the form). The check reads the file and
// saves nothing; the add reads the carried text again, runs every rule again
// and saves exactly the rows that passed in one batch, or nothing (src/upload.ts).
// No password is hashed and no reset link is made here. Every answer carries
// no-store and no-referrer; nothing from the file reaches a log line.
function uploadHeaders(c: C): void {
  c.header('cache-control', 'no-store');
  c.header('referrer-policy', 'no-referrer');
}

function uploadPlace(c: C): UploadPlace {
  const space = c.get('space');
  return { spaceId: space.id, adminId: c.get('user')!.id, kit: space.kit, today: utcDate(now()), ownEnd: space.validUntil };
}

/** A whole file refused: the upload page again with the message at the top (400), nothing listed, nothing saved. */
async function refuseFile(c: C, refusal: FileRefusal) {
  const { t, lang, view } = spaceLabel(c);
  const uploads = await uploadsOf(c.get('db'), view.id);
  return page(c, uploadPage(t, lang, view, { ownEnd: c.get('space').validUntil, refusal: refusalText(t, lang, refusal), uploads }), 400);
}

/** The body of an upload form, unless it is too large to read at all. */
async function uploadBody(c: C): Promise<Record<string, unknown> | null> {
  if (Number(c.req.header('content-length') ?? '0') > UPLOAD_MAX_BODY) return null;
  return c.req.parseBody();
}
const TOO_BIG: FileRefusal = { kind: 'tooBig', people: `${UPLOAD_MAX_ROWS}+` };

// The upload page, with this space's earlier uploads below the form (W3b-1b, AT-5.2).
app.get('/s/:spaceId/admin/upload', async (c) => {
  uploadHeaders(c);
  const { t, lang, view } = spaceLabel(c);
  const uploads = await uploadsOf(c.get('db'), view.id);
  return page(c, uploadPage(t, lang, view, { ownEnd: c.get('space').validUntil, uploads }));
});

// The empty sheet: the header line in the space's first language, UTF-8 with a byte-order mark (Excel then shows Arabic).
app.get('/s/:spaceId/admin/upload/sheet.csv', (c) => {
  const kit = c.get('space').kit;
  return new Response(emptySheet(makeLabel(kit.languages[0], kit)), {
    headers: {
      'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="people.csv"',
      'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
    },
  });
});

app.post('/s/:spaceId/admin/upload/check', async (c) => {
  uploadHeaders(c);
  const body = await uploadBody(c);
  if (!body) return refuseFile(c, TOO_BIG);
  const file = body.file;
  if (!(file instanceof File)) return refuseFile(c, { kind: 'empty' });
  if (file.size > UPLOAD_MAX_BODY) return refuseFile(c, TOO_BIG);
  const read = fileText(new Uint8Array(await file.arrayBuffer()));
  if ('kind' in read) return refuseFile(c, read);
  const place = uploadPlace(c);
  const checked = await checkUpload(c.get('db'), place, read.text);
  if ('refusal' in checked) return refuseFile(c, checked.refusal);
  const { t, lang, view } = spaceLabel(c);
  return page(c, checkPage(t, lang, view, { checked, text: read.text, ownEnd: place.ownEnd }));
});

app.post('/s/:spaceId/admin/upload/add', async (c) => {
  uploadHeaders(c);
  const body = await uploadBody(c);
  if (!body) return refuseFile(c, TOO_BIG);
  const text = typeof body.text === 'string' ? body.text : '';
  const carried = typeof body.fp === 'string' ? body.fp : '';
  const place = uploadPlace(c);
  const db = c.get('db');
  const checked = await checkUpload(db, place, text);
  if ('refusal' in checked) return refuseFile(c, checked.refusal);
  const { t, lang, view } = spaceLabel(c);
  if (checked.add.length && checked.fingerprint === carried) {
    try {
      const id = await addPeople(db, place, { add: checked.add, refused: checked.refused.length, iterations: c.get('iterations'), now: now() });
      return c.redirect(`/s/${place.spaceId}/admin/upload/${id}`, 303);
    } catch {
      logError('class upload failed');
      return page(c, checkPage(t, lang, view, { checked, text, ownEnd: place.ownEnd, notice: 'uploadFailed' }), 500);
    }
  }
  // The repeat rule (section 4 step 4): this very form was already added by this admin's earlier upload.
  const repeat = await repeatOf(place, checked, carried);
  if (repeat) return c.redirect(`/s/${place.spaceId}/admin/upload/${repeat}?again=1`, 303);
  return page(c, checkPage(t, lang, view, { checked, text, ownEnd: place.ownEnd, notice: 'checkChanged' }), 409);
});

// The done page: read only with the space id of the address (another space's or an unknown id: 404).
app.get('/s/:spaceId/admin/upload/:uploadId', async (c) => {
  uploadHeaders(c);
  const { t, lang, view } = spaceLabel(c);
  const found = await uploadOf(c.get('db'), view.id, c.req.param('uploadId'));
  if (!found) return refuse(c, 404, 'notFound');
  return page(c, donePage(t, lang, view, { ...found, again: c.req.query('again') === '1' }));
});

// One person's page and its actions (rule 5): set a new password, or send a
// one-time reset link; and from release 1.1 (AT-6) correct the name, the
// mobile number and the end date, end access now, and restore access. The
// same pages serve the owner for the admins they appointed (AMBER: the owner
// already had this page for them; the owner has no end date of their own).
function personView(p: PersonRow & { no_password?: boolean }, roleLabel: string): PersonView {
  return {
    id: p.id, username: p.username, display_name: p.display_name, roleLabel, valid_until: p.valid_until, digits: lastDigits(p.mobile),
    ended: hasEnded(p), endedDate: endedDate(p.valid_until, p.ended_on), noPassword: p.no_password === true,
  };
}

interface PersonPlace {
  frame: PersonFrame;
  view: PersonView;
  person: PersonRow;
  spaceId: string;
  /** The memberships this appointer manages (src/admin.ts). */
  roles: ManagedRoles;
  /** Mobile numbers typed the local way are read with this country code. */
  countryCode: string;
  /** The message's language: the space's first, with its kit. */
  message: { t: Label; spaceName: string; role: string };
  /** For a guardian of this space (release 2, R2-a): their links, shown on their page. */
  links?: LinksView;
}

/** A guardian's links as their person page shows them: linked now, removed,
 * and the learners of the space who can still be linked (never the guardian
 * themselves). */
async function linksView(c: C, spaceId: string, guardianId: string): Promise<LinksView> {
  const db = c.get('db');
  const rows = await linksOf(db, spaceId, guardianId);
  const active = rows.filter((r) => r.ended_at === null).map(({ id, display_name }) => ({ id, display_name }));
  const ended = rows.filter((r) => r.ended_at !== null).map(({ id, display_name }) => ({ id, display_name }));
  const linked = new Set(rows.map((r) => r.id));
  const choices = (await learnersOf(db, spaceId)).filter((l) => l.id !== guardianId && !linked.has(l.id));
  return { active, ended, choices };
}

async function adminPlace(c: C): Promise<PersonPlace | null> {
  const { t, lang, view } = spaceLabel(c);
  const person = await managedPerson(c.get('db'), view.id, c.req.param('userId') ?? '');
  if (!person) return null;
  const links = (await isGuardianHere(c.get('db'), view.id, person.id)) ? await linksView(c, view.id, person.id) : undefined;
  // The WhatsApp message is always in the space's first language, whatever the admin reads.
  const kit = c.get('space').kit;
  const firstT = makeLabel(kit.languages[0], kit);
  return {
    frame: {
      t,
      base: `/s/${view.id}/admin/people/${person.id}`,
      back: { href: `/s/${view.id}/admin/people`, label: t('backToPeople') },
      frame: (title, body) => spacePage(t, lang, view, title, body),
      today: utcDate(now()),
      ownEnd: c.get('space').validUntil,
      spaceName: view.name,
    },
    view: personView(person, t(person.role as Concept | 'guardian')),
    person,
    spaceId: view.id,
    roles: ADMIN_MANAGES,
    countryCode: await countryCodeOf(c, view.id),
    message: { t: firstT, spaceName: view.name, role: firstT('admin') },
    links,
  };
}

async function ownerPlace(c: C): Promise<PersonPlace | null> {
  const space = await ownerSpace(c, c.req.param('id') ?? '');
  const person = space && (await spaceAdmin(c.get('db'), space.id, c.req.param('userId') ?? ''));
  if (!space || !person) return null;
  const t = makeLabel(c.get('lang'), space.kit);
  const first = space.kit.languages[0];
  const spaceT = makeLabel(first, space.kit);
  return {
    frame: {
      t,
      base: `/owner/spaces/${space.id}/people/${person.id}`,
      back: { href: `/owner/spaces/${space.id}`, label: space.name },
      frame: (title, body) => layout({ t, lang: c.get('lang'), title, body, signedIn: true }),
      today: utcDate(now()),
      ownEnd: null,
      spaceName: space.name,
    },
    view: personView(person, t('admin')),
    person,
    spaceId: space.id,
    roles: OWNER_MANAGES,
    countryCode: space.countryCode,
    message: { t: spaceT, spaceName: space.name, role: spaceT('ownerWord') },
  };
}

const NOTICES = {
  saved: 'saved', mobile: 'mobileChanged', ended: 'accessEndedDone', restored: 'accessRestored',
  linked: 'linkDone', unlinked: 'unlinkDone', relinked: 'linkRestored',
} as const satisfies Record<string, PersonNotice>;

/** The notice a person page shows after a done form (?done=…), if any. */
function noticeOf(c: C): PersonNotice | undefined {
  const done = c.req.query('done') ?? '';
  return Object.hasOwn(NOTICES, done) ? NOTICES[done as keyof typeof NOTICES] : undefined;
}

/** The refusal for a typed end date, in the appointer's language, or undefined when it may be used. */
function typedEndDateError(p: PersonPlace, date: string): string | undefined {
  const check = checkTypedEndDate(date, now(), p.frame.ownEnd);
  if (check.ok) return undefined;
  return check.error === 'endDateBeyondOwn' ? p.frame.t('endDateBeyondOwn', { date: p.frame.ownEnd ?? '' }) : p.frame.t('endDateInvalid');
}

function personRoutes(path: string, place: (c: C) => Promise<PersonPlace | null>): void {
  app.get(path, async (c) => {
    const p = await place(c);
    return p ? page(c, personPage(p.frame, p.view, { links: p.links, notice: noticeOf(c) })) : refuse(c, 403, 'noAccess');
  });

  // Corrections (AT-6): the display name (release 1 bounds), the mobile
  // number (read with the space's country code; empty keeps the old one; a new
  // one kills every earlier reset link), and, while access lasts, the end date.
  // A typed end date is a real date, not before today and not later than the
  // appointer's own; an end date left as it was is not checked again.
  app.post(`${path}/correct`, async (c) => {
    const p = await place(c);
    if (!p) return refuse(c, 403, 'noAccess');
    const { t } = p.frame;
    const body = await c.req.parseBody();
    const values: CorrectionValues = { display_name: field(body, 'display_name'), mobile: field(body, 'mobile'), valid_until: field(body, 'valid_until') };
    const displayName = cleanDisplayName(values.display_name ?? '');
    const mobile = values.mobile ? normaliseMobile(values.mobile, p.countryCode) : p.person.mobile;
    const end = p.view.ended ? null : values.valid_until ?? '';
    const changedEnd = end !== null && end !== p.person.valid_until ? end : null;
    const error = !displayName ? t('displayNameInvalid')
      : !mobile ? t('mobileInvalid')
        : changedEnd !== null ? typedEndDateError(p, changedEnd)
          : undefined;
    if (error || !displayName || !mobile) return page(c, personPage(p.frame, p.view, { links: p.links, error, values }), 400);
    const mobileChanged = mobile !== p.person.mobile;
    await correctPerson(c.get('db'), {
      spaceId: p.spaceId, userId: p.person.id, roles: p.roles, displayName, mobile, mobileChanged, validUntil: changedEnd, now: now(),
    });
    return c.redirect(`${p.frame.base}?done=${mobileChanged ? 'mobile' : 'saved'}`, 303);
  });

  // End access now, step one: a page that names the person (a GET changes nothing).
  app.get(`${path}/end`, async (c) => {
    const p = await place(c);
    if (!p) return refuse(c, 403, 'noAccess');
    return p.view.ended ? c.redirect(p.frame.base) : page(c, endConfirmPage(p.frame, p.view));
  });

  // The confirming tap: access ends at once, with every sign-in and open reset
  // link of the person (src/admin.ts). Ending an ended person changes nothing.
  app.post(`${path}/end`, async (c) => {
    const p = await place(c);
    if (!p) return refuse(c, 403, 'noAccess');
    if (p.view.ended) return c.redirect(p.frame.base, 303);
    await endAccess(c.get('db'), { spaceId: p.spaceId, userId: p.person.id, roles: p.roles, today: utcDate(now()), now: now() });
    return c.redirect(`${p.frame.base}?done=ended`, 303);
  });

  // Restore access: a new (typed) end date; the groups and subjects were never removed.
  app.post(`${path}/restore`, async (c) => {
    const p = await place(c);
    if (!p) return refuse(c, 403, 'noAccess');
    if (!p.view.ended) return c.redirect(p.frame.base, 303);
    const end = field(await c.req.parseBody(), 'valid_until');
    const error = typedEndDateError(p, end);
    if (error) return page(c, personPage(p.frame, p.view, { links: p.links, error, values: { valid_until: end } }), 400);
    await restoreAccess(c.get('db'), { spaceId: p.spaceId, userId: p.person.id, roles: p.roles, validUntil: end });
    return c.redirect(`${p.frame.base}?done=restored`, 303);
  });

  // A person whose access has ended gets no reset link and no new password
  // (AT-6 follow-up): the appointer restores access first. The page says so
  // plainly and nothing is stored.
  const endedRefusal = (c: C, p: PersonPlace) =>
    page(c, personPage(p.frame, p.view, { links: p.links, error: p.frame.t('endedNoReset', { name: p.person.display_name }) }), 400);

  // W3b-1b (section 4 step 5): opened from an upload's done page with `back`,
  // both steps also show "Back to the upload", to that person's row. `back` is
  // used only when it names an upload of this space that added this person;
  // anything else is ignored and the pages are exactly today's.
  const uploadBack = async (c: C, p: PersonPlace): Promise<UploadBack | undefined> => {
    const back = c.req.query('back');
    if (!back || p.roles !== ADMIN_MANAGES || !(await isBackFor(c.get('db'), p.spaceId, back, p.person.id))) return undefined;
    return { uploadId: back, href: `/s/${p.spaceId}/admin/upload/${back}#p-${p.person.id}` };
  };

  app.get(`${path}/link`, async (c) => {
    const p = await place(c);
    if (!p) return refuse(c, 403, 'noAccess');
    return p.view.ended ? endedRefusal(c, p) : page(c, confirmLinkPage(p.frame, p.view, await uploadBack(c, p)));
  });

  // The confirming tap: kills every earlier link of this person, makes a new
  // one, and shows it once as a WhatsApp button and a Copy button. The message
  // is the product's fixed text; nothing in the request enters it.
  app.post(`${path}/link`, async (c) => {
    const p = await place(c);
    if (!p) return refuse(c, 403, 'noAccess');
    if (p.view.ended) return endedRefusal(c, p);
    const sender = c.get('user')!;
    const token = await issueResetLink(c.get('db'), { userId: p.person.id, spaceId: p.spaceId, createdBy: sender.id, now: now() });
    const address = new URL(c.req.url).origin;
    const link = `${address}/r/${token}`;
    const message = resetMessage(p.message.t, {
      space: p.message.spaceName, sender: sender.display_name, role: p.message.role, name: p.person.display_name, address, link,
    });
    c.header('referrer-policy', 'no-referrer');
    return page(c, linkReadyPage(p.frame, p.view, { link, whatsapp: whatsappHref(p.person.mobile, message), back: await uploadBack(c, p) }));
  });

  app.post(`${path}/password`, async (c) => {
    const p = await place(c);
    if (!p) return refuse(c, 403, 'noAccess');
    if (p.view.ended) return endedRefusal(c, p);
    const body = await c.req.parseBody();
    const password = typeof body.new_password === 'string' ? body.new_password : '';
    if (password.length < MIN_PASSWORD) return page(c, personPage(p.frame, p.view, { links: p.links, error: p.frame.t('passwordTooShort') }), 400);
    await setPassword(c.get('db'), p.person.id, await hashPassword(password, c.get('iterations')));
    // The person now has a password: the "No password yet" line is gone from this answer too.
    return page(c, personPage(p.frame, { ...p.view, noPassword: false }, { links: p.links, notice: 'setPasswordDone' }));
  });
}

personRoutes('/s/:spaceId/admin/people/:userId', adminPlace);
personRoutes('/owner/spaces/:id/people/:userId', ownerPlace);

// The links of a guardian (release 2, R2-a, AT-9b and 9e), on the person page
// of the guardian, behind the admin gate. Linking (or restoring a removed link) takes a
// learner of this space who is not the guardian themselves; anything else is
// refused on the same page and changes nothing. Removing a link is two steps:
// a page that names both people (a GET changes nothing), then the confirming
// tap. The guardian's next request no longer shows the learner.
app.post('/s/:spaceId/admin/people/:userId/links', async (c) => {
  const p = await adminPlace(c);
  if (!p || !p.links) return refuse(c, 403, 'noAccess');
  const body = await c.req.parseBody();
  const learnerId = field(body, 'learner');
  const db = c.get('db');
  const error = learnerId === p.person.id ? p.frame.t('linkSelfRefused')
    : !(await isLearnerHere(db, p.spaceId, learnerId)) ? p.frame.t('linkRefused')
      : undefined;
  if (error || !(await link(db, { spaceId: p.spaceId, guardianId: p.person.id, learnerId, by: c.get('user')!.id, now: now() }))) {
    return page(c, personPage(p.frame, p.view, { links: p.links, error: error ?? p.frame.t('linkRefused') }), 400);
  }
  return c.redirect(`${p.frame.base}?done=${field(body, 'restore') === '1' ? 'relinked' : 'linked'}#links-title`, 303);
});

/** The guardian's place and the learner of an active link of theirs, or null. */
async function activeLink(c: C): Promise<{ p: PersonPlace; learner: { id: string; display_name: string } } | null> {
  const p = await adminPlace(c);
  const learner = p?.links?.active.find((l) => l.id === c.req.param('learnerId'));
  return p && learner ? { p, learner } : null;
}

app.get('/s/:spaceId/admin/people/:userId/links/:learnerId/remove', async (c) => {
  const found = await activeLink(c);
  if (!found) return refuse(c, 403, 'noAccess');
  return page(c, unlinkConfirmPage(found.p.frame, found.p.view, found.learner));
});

app.post('/s/:spaceId/admin/people/:userId/links/:learnerId/remove', async (c) => {
  const found = await activeLink(c);
  if (!found) return refuse(c, 403, 'noAccess');
  const { p, learner } = found;
  await unlink(c.get('db'), { spaceId: p.spaceId, guardianId: p.person.id, learnerId: learner.id, now: now() });
  return c.redirect(`${p.frame.base}?done=unlinked#links-title`, 303);
});

// Groups: a name and the learners in it.
async function renderSets(c: C, extra: { error?: string; name?: string } = {}, status: 200 | 400 = 200) {
  const { t, lang, view } = spaceLabel(c);
  const db = c.get('db');
  const body = setsPage(t, lang, view, { sets: await setsOf(db, view.id), learners: await learnersOf(db, view.id), ...extra });
  return page(c, body, status);
}

/** The chosen learners, when every one is a learner of this space; otherwise null. */
async function chosenLearners(c: C, body: Record<string, unknown>, name: string): Promise<string[] | null> {
  const chosen = [...new Set(fieldList(body, name))];
  const learners = new Set((await learnersOf(c.get('db'), c.get('space').id)).map((l) => l.id));
  return chosen.every((id) => learners.has(id)) ? chosen : null;
}

app.get('/s/:spaceId/admin/sets', (c) => renderSets(c));

app.post('/s/:spaceId/admin/sets', async (c) => {
  const { t } = spaceLabel(c);
  const body = await c.req.parseBody({ all: true });
  const name = field(body, 'name');
  if (!name || name.length > NAME_MAX) return renderSets(c, { error: t('nameRequired'), name }, 400);
  const members = await chosenLearners(c, body, 'member');
  if (!members) return renderSets(c, { error: t('choiceInvalid'), name }, 400);
  await createSet(c.get('db'), c.get('space').id, name, members);
  return c.redirect(`/s/${c.get('space').id}/admin/sets#sets`, 303);
});

/** The notice on the page of a group or a subject after a done form (?saved=1, ?renamed=1). */
function itemNotice(c: C): ItemNotice | undefined {
  return c.req.query('renamed') === '1' ? 'renamed' : c.req.query('saved') === '1' ? 'saved' : undefined;
}

/** A new name for a group or a subject (AT-7): the display-name bounds (1 to
 * 100 characters, one line), or null with nothing to store. */
const typedItemName = (body: Record<string, unknown>, name: string) => cleanItemName(typeof body[name] === 'string' ? body[name] : '');

async function renderSet(
  c: C,
  set: { id: string; name: string },
  extra: { notice?: ItemNotice; error?: string; typedName?: string } = {},
  status: 200 | 400 = 200,
) {
  const { t, lang, view } = spaceLabel(c);
  const db = c.get('db');
  const members = (await setsOf(db, view.id)).find((s) => s.id === set.id)?.members.map((m) => m.id) ?? [];
  return page(c, setPage(t, lang, view, { set, learners: await learnersOf(db, view.id), members, ...extra }), status);
}

app.get('/s/:spaceId/admin/sets/:groupId', async (c) => {
  const set = await findSet(c.get('db'), c.get('space').id, c.req.param('groupId'));
  return set ? renderSet(c, set, { notice: itemNotice(c) }) : refuse(c, 403, 'noAccess');
});

app.post('/s/:spaceId/admin/sets/:groupId', async (c) => {
  const spaceId = c.get('space').id;
  const set = await findSet(c.get('db'), spaceId, c.req.param('groupId'));
  if (!set) return refuse(c, 403, 'noAccess');
  const members = await chosenLearners(c, await c.req.parseBody({ all: true }), 'member');
  if (!members) return renderSet(c, set, { error: spaceLabel(c).t('choiceInvalid') }, 400);
  await saveSetMembers(c.get('db'), spaceId, set.id, members);
  return c.redirect(`/s/${spaceId}/admin/sets/${set.id}?saved=1`, 303);
});

// Renaming a group (AT-7): every page reads the name from the group's row, so
// the new name shows everywhere at the next page. A refused name stores nothing.
app.post('/s/:spaceId/admin/sets/:groupId/name', async (c) => {
  const spaceId = c.get('space').id;
  const set = await findSet(c.get('db'), spaceId, c.req.param('groupId'));
  if (!set) return refuse(c, 403, 'noAccess');
  const body = await c.req.parseBody();
  const name = typedItemName(body, 'name');
  if (!name) return renderSet(c, set, { error: spaceLabel(c).t('renameInvalid'), typedName: field(body, 'name') }, 400);
  await renameSet(c.get('db'), spaceId, set.id, name);
  return c.redirect(`/s/${spaceId}/admin/sets/${set.id}?renamed=1`, 303);
});

// Subjects: a title, one responsible publisher, and who may read it.
async function renderTopics(c: C, extra: { error?: string; title?: string } = {}, status: 200 | 400 = 200) {
  const { t, lang, view } = spaceLabel(c);
  const db = c.get('db');
  const body = topicsPage(t, lang, view, { topics: await topicsOf(db, view.id), publishers: await publishersOf(db, view.id), ...extra });
  return page(c, body, status);
}

/** The chosen publisher ('' for nobody yet), when it is a publisher of this space; otherwise undefined. */
async function chosenPublisher(c: C, body: Record<string, unknown>): Promise<string | null | undefined> {
  const id = field(body, 'publisher');
  if (!id) return null;
  const publishers = await publishersOf(c.get('db'), c.get('space').id);
  return publishers.some((p) => p.id === id) ? id : undefined;
}

app.get('/s/:spaceId/admin/topics', (c) => renderTopics(c));

app.post('/s/:spaceId/admin/topics', async (c) => {
  const { t } = spaceLabel(c);
  const body = await c.req.parseBody();
  const title = field(body, 'title');
  if (!title || title.length > TITLE_MAX) return renderTopics(c, { error: t('titleInvalid'), title }, 400);
  const publisher = await chosenPublisher(c, body);
  if (publisher === undefined) return renderTopics(c, { error: t('choiceInvalid'), title }, 400);
  const id = await createTopic(c.get('db'), c.get('space').id, title, publisher);
  return c.redirect(`/s/${c.get('space').id}/admin/topics/${id}`, 303);
});

async function renderTopic(
  c: C,
  subjectId: string,
  extra: { notice?: ItemNotice; error?: string; typedName?: string; annRefusal?: AnnRefusal } = {},
  status: 200 | 400 = 200,
) {
  const db = c.get('db');
  const { t, lang, view } = spaceLabel(c);
  const topic = await findTopic(db, view.id, subjectId);
  if (!topic) return refuse(c, 403, 'noAccess');
  const { annRefusal, ...shown } = extra;
  // LMS wave 5 (section 4.1): the announcement card, after the setting card.
  const announcements = await announcementsOf(c, { subjectId: topic.id, role: 'admin', page: `/s/${view.id}/admin/topics/${topic.id}`, published: topic.is_published === 1 }, annRefusal);
  const body = topicPage(t, lang, view, {
    announcements,
    // LMS wave 6 (section 4.2): the due card, after the announcement card (a link only, no read).
    due: dueCard(t, lang, `/s/${view.id}/admin/topics/${topic.id}/due`),
    // LMS wave 7 (section 4.2): the quiz card, after the due card (a link only, no read).
    quizzes: quizCard(t, lang, `/s/${view.id}/admin/topics/${topic.id}/quizzes`, topic.title),
    // LMS wave 8 (S1): the Opening dates card, after the quiz card (a link only, no read).
    opening: openingCard(t, `/s/${view.id}/admin/topics/${topic.id}/opening`),
    topic,
    publishers: await publishersOf(db, view.id),
    sets: (await setsOf(db, view.id)).map((s) => ({ id: s.id, display_name: s.name })),
    learners: await learnersOf(db, view.id),
    readers: await topicReaders(db, view.id, topic.id),
    // LMS wave 4 (section 4.2): the setting card's status line after a press.
    order: orderStatus(c, topic.chapters_in_order),
    ...shown,
  });
  return page(c, body, status);
}

app.get('/s/:spaceId/admin/topics/:subjectId', (c) => renderTopic(c, c.req.param('subjectId'), { notice: itemNotice(c) }));

app.post('/s/:spaceId/admin/topics/:subjectId', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const topic = await findTopic(db, spaceId, c.req.param('subjectId'));
  if (!topic) return refuse(c, 403, 'noAccess');
  const body = await c.req.parseBody({ all: true });
  const publisher = await chosenPublisher(c, body);
  const learnerIds = await chosenLearners(c, body, 'learner');
  const sets = new Set((await setsOf(db, spaceId)).map((s) => s.id));
  const setIds = [...new Set(fieldList(body, 'set'))];
  if (publisher === undefined || !learnerIds || !setIds.every((id) => sets.has(id))) {
    return renderTopic(c, topic.id, { error: spaceLabel(c).t('choiceInvalid') }, 400);
  }
  await saveTopic(db, spaceId, topic.id, { publisherId: publisher, setIds, learnerIds });
  return c.redirect(`/s/${spaceId}/admin/topics/${topic.id}?saved=1`, 303);
});

// Renaming a subject (AT-7): only its title changes; the publisher's chapters,
// lessons and materials, and who may read it, are untouched.
app.post('/s/:spaceId/admin/topics/:subjectId/name', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const topic = await findTopic(db, spaceId, c.req.param('subjectId'));
  if (!topic) return refuse(c, 403, 'noAccess');
  const body = await c.req.parseBody();
  const title = typedItemName(body, 'title');
  if (!title) return renderTopic(c, topic.id, { error: spaceLabel(c).t('renameInvalid'), typedName: field(body, 'title') }, 400);
  await renameTopic(db, spaceId, topic.id, title);
  return c.redirect(`/s/${spaceId}/admin/topics/${topic.id}?renamed=1`, 303);
});

// ------------------------------------------------------------ reset link ----
// The page a one-time reset link opens (src/reset.ts). The link is the
// permission: it works once, for 30 minutes, and only with the username it
// was made for. Failed usernames count for the link (a bounded number) and
// for the rate limit (the link's person and the client). The page is in the
// space's first language, with its name; the token never leaves in a Referer.
interface ResetPlace {
  link: FoundLink;
  t: Label;
  lang: Lang;
  space: ResetSpace;
}

async function resetPlace(c: C): Promise<ResetPlace | null> {
  c.header('referrer-policy', 'no-referrer');
  const link = await findResetLink(c.get('db'), c.req.param('token') ?? '');
  if (!link) return null;
  const kit = loadKit(link.kit_json);
  const lang = kit.languages[0];
  return { link, t: makeLabel(lang, kit), lang, space: { name: link.space_name, primaryColor: kit.theme.primaryColor } };
}

const deadLink = (c: C, r: ResetPlace | null) =>
  page(c, r ? resetDeadPage(r.t, r.lang, r.space) : resetDeadPage(label(c), c.get('lang'), null), 410);

app.get('/r/:token', async (c) => {
  const r = await resetPlace(c);
  if (!r || resetLinkState(r.link, now()) !== 'usable') return deadLink(c, r);
  return page(c, resetPage(r.t, r.lang, r.space, { action: new URL(c.req.url).pathname }));
});

// The retry of a form whose first send changed the password but never got its
// answer back (the client cut it off, HTTP 499; release 2, AT-10g). On a link
// that this very password change used, within its 30 minutes, the same
// username with the password now stored says so plainly, in both languages of
// the space, instead of "link gone". Anything else on a used link (another
// username or password, an expired link) gets the usual dead-link page; a
// wrong guess counts toward the rate limit like a failed sign-in, so a used
// link is no way to try passwords.
async function retriedReset(c: C, r: ResetPlace) {
  if (resetLinkState(r.link, now()) !== 'used' || now() >= Number(r.link.expires_at)) return null;
  const db = c.get('db');
  const body = await c.req.parseBody();
  const username = typedUsername(field(body, 'username'));
  const password = typeof body.new_password === 'string' ? body.new_password : '';
  if (username !== r.link.username || password.length < MIN_PASSWORD) return null;
  const door = await openDoor(db, r.link.username, clientAddress(c));
  if (attemptBlock(door.rows, now())) return null;
  const user = await db.first<{ password_hash: string }>('SELECT password_hash FROM user WHERE id = ?', r.link.user_id);
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    await recordFailure(db, door, now());
    return null;
  }
  const kit = loadKit(r.link.kit_json);
  const [first, second] = kit.languages;
  return page(c, resetAlreadyChangedPage(
    { t: makeLabel(first, kit), lang: first },
    second ? { t: makeLabel(second, kit), lang: second } : null,
    r.space,
  ));
}

app.post('/r/:token', async (c) => {
  const db = c.get('db');
  const r = await resetPlace(c);
  if (!r) return deadLink(c, r);
  if (resetLinkState(r.link, now()) !== 'usable') return (await retriedReset(c, r)) ?? deadLink(c, r);
  const { t, lang, space, link } = r;
  const action = new URL(c.req.url).pathname;
  const body = await c.req.parseBody();
  const username = typedUsername(field(body, 'username'));
  const password = typeof body.new_password === 'string' ? body.new_password : '';
  const door = await openDoor(db, link.username, clientAddress(c));
  const block = attemptBlock(door.rows, now());
  if (block) return page(c, resetPage(t, lang, space, { action, username, error: tooMany(t, block.until) }), 429);
  if (username !== link.username) {
    await countWrongUsername(db, link.id);
    await recordFailure(db, door, now());
    return page(c, resetPage(t, lang, space, { action, username, error: t('resetWrongUser') }), 401);
  }
  if (password.length < MIN_PASSWORD) return page(c, resetPage(t, lang, space, { action, username, error: t('passwordTooShort') }), 400);
  if (!(await useResetLink(db, link, await hashPassword(password, c.get('iterations')), now()))) return deadLink(c, r);
  await clearUser(db, door);
  return page(c, resetDonePage(t, lang, space));
});

// ------------------------------------------------------------ publishing ----
// The publisher's editor (AT-3). Every address is under /s/<space>/publish,
// so the publisher gate has already run; each handler then finds the item
// only inside this space and only in a subject this publisher is responsible
// for, and each write repeats that check in its own statement. Anything else
// answers the same 403 as a reading page. A refused form shows its plain
// message on the same page and changes nothing; a done form goes back to the
// editor (303, so a reload does not post again).
const TITLE_MAX = 200;
const NOTE_MAX = 10_000;
const materialKey = (spaceId: string, materialId: string) => `spaces/${spaceId}/files/${materialId}`;
const subjectEditorPath = (spaceId: string, subjectId: string) => `/s/${spaceId}/publish/edit/${subjectId}`;
const lessonEditorPath = (spaceId: string, lessonId: string) => `/s/${spaceId}/publish/compose/${lessonId}`;

function titleFrom(body: Record<string, unknown>): string | null {
  const title = field(body, 'title');
  return title && title.length <= TITLE_MAX ? title : null;
}

/** What an editor page says after a done form (?done=…, AT-8). */
const DONE: Record<string, EditorNotice> = { renamed: 'renamed', removed: 'removedDone', restored: 'restoredDone', replaced: 'replacedDone' };
const editorNotice = (c: C): EditorNotice | undefined => DONE[c.req.query('done') ?? ''];

async function renderSubjectEditor(c: C, subject: SubjectRow, error?: LabelKey, notice?: EditorNotice, refusal?: AnnRefusal, lookRefused: LookRefusal = null) {
  const { t, lang, view } = spaceLabel(c);
  const parts = await outline(c.get('db'), view.id, subject.id);
  // LMS wave 5 (section 4.1): the announcement card after the card of Publish, Preview and the setting.
  const card = await announcementsOf(c, { subjectId: subject.id, role: 'publisher', page: subjectEditorPath(view.id, subject.id), published: subject.is_published === 1 }, refusal);
  // LMS redesign R1b (S7, UX-101): the Look card right after the first card.
  const look = lookCard(t, lang, subject, `${subjectEditorPath(view.id, subject.id)}/look`, lookRefused ? null : lookStatus(c), lookRefused);
  return page(c, subjectEditor(t, lang, view, subject, parts, error && t(error), notice, orderStatus(c, subject.chapters_in_order), card, dueCard(t, lang, `${subjectEditorPath(view.id, subject.id)}/due`), quizCard(t, lang, `${subjectEditorPath(view.id, subject.id)}/quizzes`, subject.title), openingCard(t, `${subjectEditorPath(view.id, subject.id)}/opening`), look), error || refusal || lookRefused ? 400 : 200);
}

/** The Look card's status line (R1b): ?look=saved or failed, anything else none. */
function lookStatus(c: C): LookStatus {
  const asked = c.req.query('look');
  return asked === 'saved' || asked === 'failed' ? asked : null;
}

// LMS redesign wave R1b (product-contract v2 on PIL-322, S7; ux-plan UX-101):
// the subject's colour and icon, from the Look card of the responsible
// publisher's editor (the publisher gate has run; a subject that is not theirs
// here, of another space or not there answers 403 as the editor's other forms).
// colour = auto or c01…c12, icon = auto or one of the sixteen keys; anything
// else redraws the editor with the refusal beside its group (400) and stores
// nothing. Both columns in one statement; "auto" stores NULL. Then back to the
// editor at the card (303). A failed write keeps the stored look and says so.
app.post('/s/:spaceId/publish/edit/:subjectId/look', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const subject = await editableSubject(db, spaceId, userId, c.req.param('subjectId'));
  if (!subject) return refuse(c, 403, 'noAccess');
  const body = await c.req.parseBody();
  const colour = field(body, 'colour');
  const iconKey = field(body, 'icon');
  if (colour !== AUTO && !isColourKey(colour)) return renderSubjectEditor(c, subject, undefined, undefined, undefined, 'colour');
  if (iconKey !== AUTO && !isIconKey(iconKey)) return renderSubjectEditor(c, subject, undefined, undefined, undefined, 'icon');
  let said: LookStatus = 'saved';
  try {
    if (!(await setLook(db, spaceId, userId, subject.id, colour === AUTO ? null : colour, iconKey === AUTO ? null : iconKey))) return refuse(c, 403, 'noAccess');
  } catch {
    logError('look write failed');
    said = 'failed';
  }
  return c.redirect(`${subjectEditorPath(spaceId, subject.id)}?look=${said}#look`, 303);
});

// LMS wave 4 (product-contract v2 on PIL-238, section 4): the subject's "open
// in order" setting. A plain form with one field, state = on or off (a set,
// not a switch), from the responsible publisher's editor or the admin's
// subject page, each behind its own gate (publisher, admin; access ended and
// another site refused before any lookup). A subject that is not theirs here
// answers 403 and nothing is stored; any other state 400 (today's plain error
// page). Then back to the same page at the setting block, whose status line
// says the new value only when it matches the stored one. A failed write keeps
// the value and says so; its log line is the fixed event alone. GET and HEAD
// have no route here (404). Only the subject row changes: no mark, no lesson.
type OrderWrite = (on: boolean) => Promise<boolean>;

async function orderPost(c: C, write: OrderWrite, back: string) {
  const state = field(await c.req.parseBody(), 'state');
  if (state !== 'on' && state !== 'off') {
    const t = label(c, c.get('space').kit);
    return page(c, messagePage(t, c.get('lang'), t('choiceInvalid'), true), 400);
  }
  let said: string = state;
  try {
    if (!(await write(state === 'on'))) return refuse(c, 403, 'noAccess');
  } catch {
    logError('order write failed');
    said = 'failed';
  }
  return c.redirect(`${back}?order=${said}#order-state`, 303);
}

/** The setting card's status line (section 4.2): ?order=on or off only when it matches the stored value; failed always; anything else none. */
function orderStatus(c: C, stored: number): OrderStatus {
  const asked = c.req.query('order');
  return asked === 'failed' || (asked === 'on' && stored === 1) || (asked === 'off' && stored === 0) ? asked : null;
}

app.post('/s/:spaceId/publish/edit/:subjectId/order', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const subject = await editableSubject(db, spaceId, userId, c.req.param('subjectId'));
  if (!subject) return refuse(c, 403, 'noAccess');
  return orderPost(c, (on) => setChaptersInOrder(db, spaceId, userId, subject.id, on), subjectEditorPath(spaceId, subject.id));
});

app.post('/s/:spaceId/admin/topics/:subjectId/order', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const topic = await findTopic(db, spaceId, c.req.param('subjectId'));
  if (!topic) return refuse(c, 403, 'noAccess');
  return orderPost(c, (on) => setTopicOrder(db, spaceId, topic.id, on), `/s/${spaceId}/admin/topics/${topic.id}`);
});

// ------------------------------------------------------- announcements ----
// LMS wave 5 (product-contract v2 on PIL-246, sections 4 and 7): a subject's
// announcement card, on the responsible publisher's editor and on the admin's
// subject page, each behind its own gate (publisher, admin; access ended and
// another site refused before any lookup). A subject that is not theirs here
// answers 403; an announcement that is not this subject's, or is removed, 404;
// an item of the other role that this role may not edit or remove, 403.
// Each write is one gate read (the subject), at most one read of the
// announcement (or of the newest one, for the double tap) and one write that
// repeats the gate. Then 303 back to the card. GET and HEAD of the post
// address have no route (404). The writer is kept as a role only.

/** Where a card lives: the subject, the role that uses it, and the page it sits on. */
interface AnnPlace {
  subjectId: string;
  subjectTitle: string;
  role: AuthorRole;
  writer: Writer;
  page: string;
  published: boolean;
}

/** The publisher's place: only the subject they are responsible for (one read). */
async function publisherAnnPlace(c: C): Promise<AnnPlace | null> {
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const subject = await editableSubject(c.get('db'), spaceId, userId, c.req.param('subjectId') ?? '');
  if (!subject) return null;
  return { subjectId: subject.id, subjectTitle: subject.title, role: 'publisher', writer: { role: 'publisher', userId }, page: subjectEditorPath(spaceId, subject.id), published: subject.is_published === 1 };
}

/** The admin's place: any subject of the space (one read). */
async function adminAnnPlace(c: C): Promise<AnnPlace | null> {
  const spaceId = c.get('space').id;
  const topic = await findTopic(c.get('db'), spaceId, c.req.param('subjectId') ?? '');
  if (!topic) return null;
  return { subjectId: topic.id, subjectTitle: topic.title, role: 'admin', writer: { role: 'admin' }, page: `/s/${spaceId}/admin/topics/${topic.id}`, published: topic.is_published === 1 };
}

/** The card's status line (section 4.2): ?announcement= shows only when it matches what is stored; failed always. */
function annStatus(c: C, rows: AnnouncementRow[], role: AuthorRole): AnnStatus {
  const asked = c.req.query('announcement');
  const shown = rows.filter((r) => r.removed_at === null);
  if (asked === 'failed') return 'failed';
  if (asked === 'posted') return shown[0]?.author_role === role ? 'posted' : null;
  if (asked === 'saved') return shown.some((r) => r.author_role === role && r.edited_at !== null) ? 'saved' : null;
  if (asked === 'removed') return rows.some((r) => r.removed_at !== null) ? 'removed' : null;
  return null;
}

/** The card for a page: its list in one read, the status line, a refused text kept. */
async function announcementsOf(c: C, v: { subjectId: string; role: AuthorRole; page: string; published: boolean }, refusal?: AnnRefusal) {
  const { t, lang, view } = spaceLabel(c);
  const rows = await cardRows(c.get('db'), view.id, v.subjectId);
  return announcementCard(t, lang, { action: `${v.page}/announcements`, role: v.role, published: v.published, rows, status: refusal ? null : annStatus(c, rows, v.role), refusal });
}

/** The refusal of a typed text (section 4.3), in the page's words. */
function annRefusal(c: C, typed: string, checked: Exclude<CheckedText, { ok: true }>): AnnRefusal {
  const { t } = spaceLabel(c);
  return { typed, error: checked.key === 'annTooLong' ? t('annTooLong', { n: String(checked.n), max: String(ANN_MAX) }) : t('annEmptyError') };
}

const typedBody = async (c: C): Promise<string> => {
  const body = (await c.req.parseBody()).body;
  return typeof body === 'string' ? body : '';
};

/** A write, then 303 back to the card; a failed write keeps everything and says so (its log line is the fixed event alone). */
async function annWrite(c: C, place: AnnPlace, said: 'posted' | 'saved' | 'removed', write: () => Promise<boolean>) {
  try {
    if (!(await write())) return refuse(c, 403, 'noAccess');
  } catch {
    logError('announcement write failed');
    return c.redirect(`${place.page}?announcement=failed#announcements`, 303);
  }
  return c.redirect(`${place.page}?announcement=${said}#announcements`, 303);
}

/** The announcement an edit or remove address names: 404 unless it is this subject's and not removed; 403 for an item this role may not use. */
async function annItem(c: C, place: AnnPlace, may: (role: AuthorRole, row: AnnouncementRow) => boolean): Promise<AnnouncementRow | Response> {
  const row = await oneRow(c.get('db'), c.get('space').id, place.subjectId, c.req.param('annId') ?? '');
  if (!row || row.removed_at !== null) return refuse(c, 404, 'notFound');
  if (!may(place.role, row)) return refuse(c, 403, 'noAccess');
  return row;
}

type PlaceOf = (c: C) => Promise<AnnPlace | null>;

/** The page a refused post is drawn again on: the card's own page, 400, the typed text kept. */
async function refusedPost(c: C, place: AnnPlace, refusal: AnnRefusal) {
  if (place.role === 'admin') return renderTopic(c, place.subjectId, { annRefusal: refusal }, 400);
  const subject = await editableSubject(c.get('db'), c.get('space').id, c.get('user')!.id, place.subjectId);
  if (!subject) return refuse(c, 403, 'noAccess');
  return renderSubjectEditor(c, subject, undefined, undefined, refusal);
}

function editPage(c: C, place: AnnPlace, row: AnnouncementRow, refusal?: AnnRefusal) {
  const { t, lang, view } = spaceLabel(c);
  const action = `${place.page}/announcements/${row.id}`;
  return page(c, announcementEditPage(t, lang, view, { subjectTitle: place.subjectTitle, action, back: `${place.page}#announcements`, row, refusal }), refusal ? 400 : 200);
}

function announcementRoutes(prefix: string, placeOf: PlaceOf) {
  app.post(`${prefix}/announcements`, async (c) => {
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const typed = await typedBody(c);
    const checked = checkText(typed);
    if (!checked.ok) return refusedPost(c, place, annRefusal(c, typed, checked));
    return annWrite(c, place, 'posted', async () =>
      (await postAnnouncement(c.get('db'), c.get('space').id, place.subjectId, place.writer, checked.text, now())) !== 'refused');
  });
  app.get(`${prefix}/announcements/:annId`, async (c) => {
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const row = await annItem(c, place, mayEdit);
    return row instanceof Response ? row : editPage(c, place, row);
  });
  app.post(`${prefix}/announcements/:annId`, async (c) => {
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const row = await annItem(c, place, mayEdit);
    if (row instanceof Response) return row;
    const typed = await typedBody(c);
    const checked = checkText(typed);
    if (!checked.ok) return editPage(c, place, row, annRefusal(c, typed, checked));
    return annWrite(c, place, 'saved', () => saveAnnouncement(c.get('db'), c.get('space').id, place.subjectId, row.id, place.writer, checked.text, now()));
  });
  app.get(`${prefix}/announcements/:annId/remove`, async (c) => {
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const row = await annItem(c, place, mayRemove);
    if (row instanceof Response) return row;
    const { t, lang, view } = spaceLabel(c);
    const action = `${place.page}/announcements/${row.id}/remove`;
    return page(c, announcementRemovePage(t, lang, view, { subjectTitle: place.subjectTitle, action, back: `${place.page}#announcements`, row }));
  });
  app.post(`${prefix}/announcements/:annId/remove`, async (c) => {
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const row = await annItem(c, place, mayRemove);
    if (row instanceof Response) return row;
    return annWrite(c, place, 'removed', () => removeAnnouncement(c.get('db'), c.get('space').id, place.subjectId, row.id, place.writer, now()));
  });
}

announcementRoutes('/s/:spaceId/publish/edit/:subjectId', publisherAnnPlace);
announcementRoutes('/s/:spaceId/admin/topics/:subjectId', adminAnnPlace);

// ----------------------------------------------------------- due dates ----
// LMS wave 6, W6-1a (product-contract v2 on PIL-257, sections 4 and 7): a
// subject's due-dates page, reached from the due card on the responsible
// publisher's editor and on the admin's subject page, each behind its own gate
// (publisher, admin; access ended and another site refused before any
// lookup). The gate checks the address's subject first (403 when it is not
// theirs here), then the item (404 unless it is this subject's and not
// removed). Each write is one gate read, one item read and one write that
// repeats the gate; then 303 back to the row. GET and HEAD of a post address
// have no route (404). A due date names no person.

/** Where the page lives: the subject, who writes, and the page it is reached from. */
interface DuePlace {
  subjectId: string;
  subjectTitle: string;
  writer: DueWriter;
  /** The editor or the subject admin page (the back link). */
  from: string;
  /** LMS wave 8 (C3): the subject's "Open in order", from the same gate read (the Opening dates page's cascade line). */
  inOrder: boolean;
}

/** The publisher's place: only the subject they are responsible for (one read). */
async function publisherDuePlace(c: C): Promise<DuePlace | null> {
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const subject = await editableSubject(c.get('db'), spaceId, userId, c.req.param('subjectId') ?? '');
  if (!subject) return null;
  return { subjectId: subject.id, subjectTitle: subject.title, writer: { role: 'publisher', userId }, from: subjectEditorPath(spaceId, subject.id), inOrder: subject.chapters_in_order === 1 };
}

/** The admin's place: any subject of the space (one read). */
async function adminDuePlace(c: C): Promise<DuePlace | null> {
  const spaceId = c.get('space').id;
  const topic = await findTopic(c.get('db'), spaceId, c.req.param('subjectId') ?? '');
  if (!topic) return null;
  return { subjectId: topic.id, subjectTitle: topic.title, writer: { role: 'admin' }, from: `/s/${spaceId}/admin/topics/${topic.id}`, inOrder: topic.chapters_in_order === 1 };
}

/** The row's status line (section 4.2): ?due=saved or cleared only when it matches the stored state of that row; failed always. */
function dueStatus(c: C, outline: DueChapter[]): DueStatus {
  const said = c.req.query('due');
  const item = c.req.query('item') ?? '';
  const row = outline.flatMap((ch) => [ch, ...ch.lessons]).find((r) => r.id === item);
  if (!row) return null;
  if (said === 'failed') return { item, said };
  if (said === 'saved' && row.due_on !== null) return { item, said };
  if (said === 'cleared' && row.due_on === null) return { item, said };
  return null;
}

/** The page (two reads: the gate's, then the outline with its dates); a refused date draws it again with 400. */
async function renderDue(c: C, place: DuePlace, at: number, refusal: DueRefusal | null = null) {
  const { t, lang, view } = spaceLabel(c);
  const outline = await dueOutline(c.get('db'), view.id, place.subjectId);
  const body = duePage(t, lang, view, {
    subjectTitle: place.subjectTitle, back: place.from, action: `${place.from}/due`, outline, now: at,
    status: refusal ? null : dueStatus(c, outline), refusal,
  });
  return page(c, body, refusal ? 400 : 200);
}

function dueRoutes(prefix: string, placeOf: (c: C) => Promise<DuePlace | null>) {
  app.get(`${prefix}/due`, async (c) => {
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    return renderDue(c, place, now());
  });
  app.post(`${prefix}/due/:kind/:itemId`, async (c) => {
    const at = now();
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const kind = c.req.param('kind');
    if (!isDueKind(kind)) return refuse(c, 404, 'notFound');
    const db = c.get('db');
    const spaceId = c.get('space').id;
    const item = await dueItem(db, spaceId, place.subjectId, kind, c.req.param('itemId'));
    if (!item) return refuse(c, 404, 'notFound');
    const choice = dueChoice(field(await c.req.parseBody(), 'due_on'), item.due_on, at);
    const back = (said: string) => c.redirect(`${place.from}/due?due=${said}&item=${item.id}#item-${item.id}`, 303);
    if (choice.kind === 'invalid') {
      const { t } = spaceLabel(c);
      return renderDue(c, place, at, { item: item.id, kept: choice.kept, error: t('dueInvalid', { date: addDays(utcDate(at), DUE_MAX_DAYS) }) });
    }
    // Re-saving the stored date, or clearing a row with no date, stores nothing (section 4.3, rule 3).
    if (choice.kind === 'same') return back('saved');
    if (choice.kind === 'clear' && item.due_on === null) return back('cleared');
    try {
      if (!(await writeDue(db, spaceId, place.subjectId, kind, item.id, choice.kind === 'set' ? choice.date : null, place.writer))) return refuse(c, 403, 'noAccess');
    } catch {
      logError('due date write failed');
      return back('failed');
    }
    return back(choice.kind === 'set' ? 'saved' : 'cleared');
  });
}

dueRoutes('/s/:spaceId/publish/edit/:subjectId', publisherDuePlace);
dueRoutes('/s/:spaceId/admin/topics/:subjectId', adminDuePlace);

// ------------------------------------------------------- opening dates ----
// LMS wave 8, W8-1a (product-contract v2 on PIL-299, sections 3.1, 3.2, 3.7
// and 6): a subject's Opening dates page, reached from the card on the
// responsible publisher's editor and on the admin's subject page, behind the
// same gates as the due-dates page (S1). The page is two reads: the gate's,
// then the chapters with their opening and due dates (B2). Each press is one
// gate read, one chapter read (404 unless it is this subject's and not
// removed) and at most one write that repeats the gate (S3); then 303 back to
// the row (#chapter-id). A refused Save draws the page again with 400 and
// stores nothing (S2a, S2b). In W8-1a no learner, guardian or preview read
// uses the dates (every learner response is a41f7d8's, N1).

/** The row's status line: ?opening=saved or cleared only when it matches the stored state of that row; failed always. */
function openStatus(c: C, rows: OpenRow[]): OpenStatus {
  const said = c.req.query('opening');
  const chapter = c.req.query(ROW_PARAM) ?? '';
  const row = rows.find((r) => r.id === chapter);
  if (!row) return null;
  if (said === 'failed') return { chapter, said };
  if (said === 'saved' && row.opens_on !== null) return { chapter, said };
  if (said === 'cleared' && row.opens_on === null) return { chapter, said };
  return null;
}

async function renderOpening(c: C, place: DuePlace, at: number, refusal: OpenRefusal | null = null) {
  const { t, lang, view } = spaceLabel(c);
  const rows = await openOutline(c.get('db'), view.id, place.subjectId);
  const body = openingPage(t, lang, view, {
    subjectTitle: place.subjectTitle, back: place.from, action: `${place.from}/opening`, rows, inOrder: place.inOrder, now: at,
    status: refusal ? null : openStatus(c, rows), refusal,
  });
  return page(c, body, refusal ? 400 : 200);
}

function openingRoutes(prefix: string, placeOf: (c: C) => Promise<DuePlace | null>) {
  app.get(`${prefix}/opening`, async (c) => {
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    return renderOpening(c, place, now());
  });
  app.post(`${prefix}/opening/:chapterId`, async (c) => {
    const at = now();
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const db = c.get('db');
    const spaceId = c.get('space').id;
    const item = await openItem(db, spaceId, place.subjectId, c.req.param('chapterId'));
    if (!item) return refuse(c, 404, 'notFound');
    const body = await c.req.parseBody();
    const posted = { action: field(body, 'action'), opens_on: field(body, 'opens_on'), before: field(body, 'before') };
    const choice = openChoice(posted, item, at);
    const back = (said: string) => c.redirect(`${place.from}/opening?opening=${said}&${ROW_PARAM}=${item.id}#${rowAnchor(item.id)}`, 303);
    if (choice.kind === 'needs-date' || choice.kind === 'invalid') {
      const { t } = spaceLabel(c);
      const error = choice.kind === 'needs-date' ? t('openNeedsDate') : t('openInvalid', { date: addDays(utcDate(at), OPEN_MAX_DAYS) });
      return renderOpening(c, place, at, { chapter: item.id, kept: choice.kind === 'invalid' ? choice.kept : '', error, before: posted.before === 'hidden' ? 'hidden' : 'locked' });
    }
    // The stored date and choice re-sent, or Clear on a row with no date, store nothing (S2c, S3).
    if (choice.kind === 'same') return back('saved');
    if (choice.kind === 'cleared-already') return back('cleared');
    const [date, hidden] = choice.kind === 'set' ? [choice.date, choice.hidden] : choice.kind === 'choice' ? [item.opens_on, choice.hidden] : [null, false];
    try {
      if (!(await writeOpening(db, spaceId, place.subjectId, item.id, date, hidden, place.writer))) return refuse(c, 403, 'noAccess');
    } catch {
      logError('opening date write failed');
      return back('failed');
    }
    return back(choice.kind === 'clear' ? 'cleared' : 'saved');
  });
}

openingRoutes('/s/:spaceId/publish/edit/:subjectId', publisherDuePlace);
openingRoutes('/s/:spaceId/admin/topics/:subjectId', adminDuePlace);

// ------------------------------------------------------------- quizzes ----
// LMS wave 7, W7-1 (product-contract v2 on PIL-261, sections 4, 5.5 and 7):
// a subject's quiz list and quiz editor, reached from the quiz card on the
// responsible publisher's editor and on the admin's subject page, each behind
// its own gate (publisher, admin; access ended and another site refused before
// any lookup). The gate checks the address's subject first (403 when it is not
// theirs here), then the quiz (404 unless it is this subject's; a removed quiz
// is 404 but for Restore and the list). Each write is one gate read, one quiz
// read and one write statement that repeats the gate; then 303 back to the
// changed place with ?quiz=<status>. Only the responsible publisher, through
// the publisher address, reads results (the admin address has no results page
// until the owner decides, section 16 Q1). A quiz names no person.

/** Where the quiz pages live: the subject, who writes, the page the list is reached from, the list itself, and whether results show. */
interface QuizPlace extends DuePlace {
  writer: QuizWriter;
  list: string;
  results: boolean;
}

async function publisherQuizPlace(c: C): Promise<QuizPlace | null> {
  const place = await publisherDuePlace(c);
  return place && { ...place, list: `${place.from}/quizzes`, results: true };
}

async function adminQuizPlace(c: C): Promise<QuizPlace | null> {
  const place = await adminDuePlace(c);
  return place && { ...place, list: `${place.from}/quizzes`, results: false };
}

const todayOf = () => utcDate(now());

/** The list's status (section 4.2): ?quiz=removed / restored only when that quiz is so; failed always. */
function quizListStatus(c: C, rows: QuizListRow[]): QuizListStatus {
  const said = c.req.query('quiz');
  const row = rows.find((r) => r.id === (c.req.query('id') ?? ''));
  // A failed create has no quiz yet: the failed line shows without one.
  if (said === 'failed') return { said, title: row?.title ?? '' };
  if (!row) return null;
  if (said === 'removed' && row.removed_at !== null) return { said, title: row.title };
  if (said === 'restored' && row.removed_at === null) return { said, title: row.title };
  return null;
}

async function renderQuizList(c: C, place: QuizPlace, refusal: { kept: string; error: string } | null = null, restoreRefused: string | null = null) {
  const { t, lang, view } = spaceLabel(c);
  // W7-3 [B] (contract v4 on PIL-295, G5.2): the admin's list also shows each quiz's results link with its count, from the
  // publisher list's own count statement (reused, not copied).
  const rows = await quizzesOf(c.get('db'), view.id, place.subjectId, todayOf());
  const body = quizListPage(t, lang, view, {
    subjectTitle: place.subjectTitle, back: place.from, path: place.list, rows, publisher: true,
    status: refusal || restoreRefused ? null : quizListStatus(c, rows), refusal, restoreRefused,
  });
  return page(c, body, refusal || restoreRefused ? 400 : 200);
}

/** The editor's status (section 4.2): shown only when it matches the stored state of the quiz or question. */
function quizEditorStatus(c: C, quiz: QuizRow): QuizEditorStatus {
  const said = c.req.query('quiz') ?? '';
  const question = c.req.query('q') ?? '';
  const has = quiz.questions.some((x) => x.id === question);
  switch (said) {
    case 'created': return quiz.state === 'draft' ? { at: 'state', key: 'quizCreated' } : null;
    case 'copied': return quiz.state === 'draft' ? { at: 'state', key: 'quizCopied' } : null;
    case 'saved': return { at: 'state', key: 'quizSaved' };
    case 'opened': return quiz.state === 'open' ? { at: 'state', key: 'quizOpened' } : null;
    case 'closed': return quiz.state === 'closed' ? { at: 'state', key: 'quizClosed' } : null;
    case 'failed': return has ? { at: 'question', key: 'markFailed', question } : { at: 'state', key: 'markFailed' };
    case 'question-saved': return has ? { at: 'question', key: 'quizQuestionSaved', question } : null;
    case 'question-removed': return question && !has ? { at: 'questions', key: 'quizQuestionRemoved' } : null;
    default: return null;
  }
}

function renderQuizEditor(
  c: C,
  place: QuizPlace,
  quiz: QuizRow,
  opts: { refusal?: QuizEditorRefusal; message?: { at: 'questions' | 'state'; text: string }; status?: 400 | 409 } = {},
) {
  const { t, lang, view } = spaceLabel(c);
  const refused = Boolean(opts.refusal || opts.message);
  // W7-2 (section 5.6): the preview take page; its Back returns to the page the quiz list is reached from.
  const preview = `/s/${view.id}/preview/quiz/${quiz.id}?from=${place.results ? 'subject' : 'topic'}:${place.subjectId}`;
  const body = quizEditorPage(t, lang, view, {
    list: place.list, preview, subjectTitle: place.subjectTitle, quiz,
    status: refused ? null : quizEditorStatus(c, quiz), refusal: opts.refusal ?? null, message: opts.message ?? null,
  });
  return page(c, body, opts.status ?? 200);
}

/** The values a refused question form keeps: what was typed, as typed (UX-71). */
function keptQuestion(body: Record<string, unknown>): QuestionKept {
  const str = (name: string) => (typeof body[name] === 'string' ? (body[name] as string) : '');
  return { text: str('text').replace(/\r\n?/g, '\n'), answers: ANSWER_FIELDS.map(str), right: str('right') };
}

/** The quiz an address names, not removed (404 otherwise); with its place. */
async function quizHere(c: C, place: QuizPlace, allowRemoved = false): Promise<QuizRow | null> {
  const quiz = await quizOf(c.get('db'), c.get('space').id, place.subjectId, c.req.param('quizId') ?? '');
  if (!quiz || (quiz.removed_at !== null && !allowRemoved)) return null;
  return quiz;
}

/** Before a question write (add, change, remove): the lock first, then the loaded rev (409 with the latest version); null when both hold. */
function questionGuard(c: C, place: QuizPlace, quiz: QuizRow, body: Record<string, unknown>) {
  const { t } = spaceLabel(c);
  if (quiz.locked) return renderQuizEditor(c, place, quiz, { message: { at: 'questions', text: t('quizLocked') }, status: 409 });
  if (field(body, 'rev') !== String(quiz.rev)) return renderQuizEditor(c, place, quiz, { message: { at: 'questions', text: t('quizStale') }, status: 409 });
  return null;
}

/** A quiz write that failed: the one place the event is logged (log guard), then 303 to the page that shows quizFailed. */
function quizFailed(c: C, to: string) {
  logError('quiz write failed');
  return c.redirect(to, 303);
}

/** The question write itself: one statement guarded by the loaded rev and "no attempt exists"; null when stored. */
async function questionSave(c: C, place: QuizPlace, quiz: QuizRow, questions: QuizQuestion[], at: string) {
  const { t } = spaceLabel(c);
  const db = c.get('db');
  const spaceId = c.get('space').id;
  try {
    if (!(await writeQuestions(db, spaceId, place.subjectId, quiz.id, questions, quiz.rev, place.writer))) {
      // The guard did not hold: an attempt arrived, another window saved, or the gate no longer holds (one more read, on this path only).
      const now = await quizOf(db, spaceId, place.subjectId, quiz.id);
      if (!now || now.removed_at !== null) return refuse(c, 404, 'notFound');
      if (now.locked) return renderQuizEditor(c, place, now, { message: { at: 'questions', text: t('quizLocked') }, status: 409 });
      if (now.rev !== quiz.rev) return renderQuizEditor(c, place, now, { message: { at: 'questions', text: t('quizStale') }, status: 409 });
      return refuse(c, 403, 'noAccess');
    }
  } catch {
    return quizFailed(c, `${place.list}/${quiz.id}?quiz=failed${at}`);
  }
  return null;
}

function quizRoutes(prefix: string, placeOf: (c: C) => Promise<QuizPlace | null>) {
  const list = `${prefix}/quizzes`;
  app.get(list, async (c) => {
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    return renderQuizList(c, place);
  });
  // Create a draft (AT-1.1): one gate read, one write; 303 to its editor.
  app.post(list, async (c) => {
    const at = now();
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const { t } = spaceLabel(c);
    const posted = await c.req.parseBody();
    const typed = typeof posted.title === 'string' ? posted.title : '';
    const clean = cleanTitle(typed);
    if (clean === null) return renderQuizList(c, place, { kept: typed, error: t('quizTitleInvalid', { max: String(QUIZ_TITLE_MAX) }) });
    const db = c.get('db');
    const spaceId = c.get('space').id;
    let id: string | null;
    try {
      id = await createQuiz(db, spaceId, place.subjectId, clean, place.writer, at);
    } catch {
      return quizFailed(c, `${place.list}?quiz=failed`);
    }
    if (id === null) {
      // Refused: the subject is full (one read on this path only), or the gate no longer holds.
      if ((await quizCount(db, spaceId, place.subjectId)) >= QUIZ_PER_SUBJECT_MAX) {
        return renderQuizList(c, place, { kept: typed, error: t('quizLimit', { subjectTitle: place.subjectTitle, max: String(QUIZ_PER_SUBJECT_MAX) }) });
      }
      return refuse(c, 403, 'noAccess');
    }
    return c.redirect(`${place.list}/${id}?quiz=created`, 303);
  });
  app.get(`${list}/:quizId`, async (c) => {
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const quiz = await quizHere(c, place);
    if (!quiz) return refuse(c, 404, 'notFound');
    return renderQuizEditor(c, place, quiz);
  });
  // Add a question (AT-1.1, AT-1.2): the new question goes last; 303 to it.
  app.post(`${list}/:quizId/question`, async (c) => {
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const quiz = await quizHere(c, place);
    if (!quiz) return refuse(c, 404, 'notFound');
    const { t } = spaceLabel(c);
    const body = await c.req.parseBody();
    const guard = questionGuard(c, place, quiz, body);
    if (guard) return guard;
    if (quiz.questions.length >= QUIZ_QUESTIONS_MAX) return renderQuizEditor(c, place, quiz, { message: { at: 'questions', text: t('quizFull', { max: String(QUIZ_QUESTIONS_MAX) }) }, status: 400 });
    const input = readQuestion(body);
    if (!input.ok) return renderQuizEditor(c, place, quiz, { refusal: questionRefusal(t, 'new', input, body), status: 400 });
    const added = questionFrom(input);
    const refused = await questionSave(c, place, quiz, [...quiz.questions, added], '');
    if (refused) return refused;
    return c.redirect(`${place.list}/${quiz.id}?quiz=question-saved&q=${added.id}#question-${added.id}`, 303);
  });
  // Change one question (AT-1.1, AT-1.5): each answer box keeps the id of the answer it showed.
  app.post(`${list}/:quizId/question/:questionId`, async (c) => {
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const quiz = await quizHere(c, place);
    if (!quiz) return refuse(c, 404, 'notFound');
    const { t } = spaceLabel(c);
    const qid = c.req.param('questionId');
    const body = await c.req.parseBody();
    const guard = questionGuard(c, place, quiz, body);
    if (guard) return guard;
    const i = quiz.questions.findIndex((x) => x.id === qid);
    if (i < 0) return refuse(c, 404, 'notFound');
    const input = readQuestion(body);
    if (!input.ok) return renderQuizEditor(c, place, quiz, { refusal: questionRefusal(t, qid, input, body), status: 400 });
    const out = [...quiz.questions];
    out[i] = questionFrom(input, qid, quiz.questions[i].answers.map((a) => a.id));
    const refused = await questionSave(c, place, quiz, out, `&q=${qid}#question-${qid}`);
    if (refused) return refused;
    return c.redirect(`${place.list}/${quiz.id}?quiz=question-saved&q=${qid}#question-${qid}`, 303);
  });
  app.post(`${list}/:quizId/question/:questionId/remove`, async (c) => {
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const quiz = await quizHere(c, place);
    if (!quiz) return refuse(c, 404, 'notFound');
    const qid = c.req.param('questionId');
    const body = await c.req.parseBody();
    const guard = questionGuard(c, place, quiz, body);
    if (guard) return guard;
    if (!quiz.questions.some((x) => x.id === qid)) return refuse(c, 404, 'notFound');
    const refused = await questionSave(c, place, quiz, quiz.questions.filter((x) => x.id !== qid), '');
    if (refused) return refused;
    return c.redirect(`${place.list}/${quiz.id}?quiz=question-removed&q=${qid}#quiz-questions`, 303);
  });
  // The title, the state actions, remove, restore and copy (AT-1.3, AT-1.4, AT-1.7): allowed when locked.
  app.post(`${list}/:quizId/:action`, async (c) => {
    const at = now();
    const place = await placeOf(c);
    if (!place) return refuse(c, 403, 'noAccess');
    const action = c.req.param('action');
    if (!['title', 'open', 'close', 'reopen', 'remove', 'restore', 'copy'].includes(action)) return refuse(c, 404, 'notFound');
    const quiz = await quizHere(c, place, action === 'restore');
    if (!quiz) return refuse(c, 404, 'notFound');
    const { t } = spaceLabel(c);
    const db = c.get('db');
    const spaceId = c.get('space').id;
    const editor = `${place.list}/${quiz.id}`;
    const body = await c.req.parseBody();
    try {
      if (action === 'title') {
        const typed = typeof body.title === 'string' ? body.title : '';
        const clean = cleanTitle(typed);
        if (clean === null) return renderQuizEditor(c, place, quiz, { refusal: { form: 'title', kept: typed, error: t('quizTitleInvalid', { max: String(QUIZ_TITLE_MAX) }) }, status: 400 });
        if (!(await writeTitle(db, spaceId, place.subjectId, quiz.id, clean, place.writer))) return refuse(c, 403, 'noAccess');
        return c.redirect(`${editor}?quiz=saved#quiz-state`, 303);
      }
      if (isStateAction(action)) {
        if (action === 'open' && quiz.questions.length === 0) return renderQuizEditor(c, place, quiz, { message: { at: 'state', text: t('quizNotReady') }, status: 400 });
        // A press that no longer applies (another window moved the state) stores nothing; the status then shows nothing false.
        await writeState(db, spaceId, place.subjectId, quiz.id, action, place.writer);
        return c.redirect(`${editor}?quiz=${action === 'close' ? 'closed' : 'opened'}#quiz-state`, 303);
      }
      if (action === 'remove') {
        await writeRemoved(db, spaceId, place.subjectId, quiz.id, place.writer, at);
        return c.redirect(`${place.list}?quiz=removed&id=${quiz.id}`, 303);
      }
      const limit = t('quizLimit', { subjectTitle: place.subjectTitle, max: String(QUIZ_PER_SUBJECT_MAX) });
      if (action === 'restore') {
        if (quiz.removed_at !== null && quiz.inSubject >= QUIZ_PER_SUBJECT_MAX) return renderQuizList(c, place, null, limit);
        await writeRestored(db, spaceId, place.subjectId, quiz.id, place.writer);
        return c.redirect(`${place.list}?quiz=restored&id=${quiz.id}`, 303);
      }
      // copy
      if (quiz.inSubject >= QUIZ_PER_SUBJECT_MAX) return renderQuizEditor(c, place, quiz, { refusal: { form: 'copy', error: limit }, status: 400 });
      const id = await copyQuiz(db, spaceId, place.subjectId, quiz.id, withNewIds(quiz.questions), place.writer, at);
      if (id === null) return refuse(c, 403, 'noAccess');
      return c.redirect(`${place.list}/${id}?quiz=copied`, 303);
    } catch {
      return quizFailed(c, action === 'remove' || action === 'restore' ? `${place.list}?quiz=failed&id=${quiz.id}` : `${editor}?quiz=failed#quiz-state`);
    }
  });
}

/** A refused question form (400): the message beside the field it concerns, every typed value kept. */
function questionRefusal(t: Label, question: string, input: Extract<QuestionInput, { ok: false }>, body: Record<string, unknown>): QuizEditorRefusal {
  const error = input.error === 'quizTextInvalid'
    ? t('quizTextInvalid', { max: String(QUIZ_TEXT_MAX) })
    : input.error === 'quizOptionsInvalid'
      ? t('quizOptionsInvalid', { min: String(QUIZ_OPTIONS_MIN), max: String(QUIZ_OPTIONS_MAX), len: String(QUIZ_OPTION_MAX) })
      : t('quizCorrectInvalid');
  return { form: 'question', question, field: input.field, error, kept: keptQuestion(body) };
}

quizRoutes('/s/:spaceId/publish/edit/:subjectId', publisherQuizPlace);
quizRoutes('/s/:spaceId/admin/topics/:subjectId', adminQuizPlace);

// The results (section 5.5, AT-2): full results and answers for the responsible publisher only, through the publisher
// address; the admin address has the scores page below (W7-3 [B]). Pages of QUIZ_RESULTS_PAGE names; past the end 404.
const PUBLISHER_QUIZZES = '/s/:spaceId/publish/edit/:subjectId/quizzes';

// W7-3 [B] (product-contract v4 amendment on PIL-295, G5.2; owner 22 Nov 2026, "score only"): the admin's scores page.
// The admin gate, then the address's subject, then the quiz (its header only: never questions_json), then the count
// (never right_flags) and one page of names, scores and dates. No per-question summary and no name links. The admin
// answers address keeps W7-1's answer: 403 for everyone, before any read.
app.get('/s/:spaceId/admin/topics/:subjectId/quizzes/:quizId/results', async (c) => {
  const place = await adminQuizPlace(c);
  if (!place) return refuse(c, 403, 'noAccess');
  const db = c.get('db');
  const quiz = await quizHeadOf(db, c.get('space').id, place.subjectId, c.req.param('quizId'));
  if (!quiz || quiz.removed_at !== null) return refuse(c, 404, 'notFound');
  const asked = c.req.query('page') ?? '1';
  if (!/^[1-9]\d{0,4}$/.test(asked)) return refuse(c, 404, 'notFound');
  const pageNo = Number(asked);
  const today = todayOf();
  const count = await quizAttemptCount(db, c.get('space').id, quiz.id, today);
  const pages = Math.max(1, Math.ceil(count / QUIZ_RESULTS_PAGE));
  if (pageNo > pages) return refuse(c, 404, 'notFound');
  const rows = count === 0 ? [] : await quizResults(db, c.get('space').id, quiz.id, today, pageNo);
  const { t, lang, view } = spaceLabel(c);
  return page(c, quizResultsPage(t, lang, view, { list: place.list, quiz, rows, count, right: null, page: pageNo, pages }));
});
app.get('/s/:spaceId/admin/topics/:subjectId/quizzes/:quizId/results/:learnerId', (c) => refuse(c, 403, 'noAccess'));

app.get(`${PUBLISHER_QUIZZES}/:quizId/results`, async (c) => {
  const place = await publisherQuizPlace(c);
  if (!place) return refuse(c, 403, 'noAccess');
  const quiz = await quizHere(c, place);
  if (!quiz) return refuse(c, 404, 'notFound');
  const asked = c.req.query('page') ?? '1';
  if (!/^[1-9]\d{0,4}$/.test(asked)) return refuse(c, 404, 'notFound');
  const pageNo = Number(asked);
  const db = c.get('db');
  const today = todayOf();
  const summary = await quizSummary(db, c.get('space').id, quiz.id, today, quiz.questions.length);
  const pages = Math.max(1, Math.ceil(summary.n / QUIZ_RESULTS_PAGE));
  if (pageNo > pages) return refuse(c, 404, 'notFound');
  const rows = summary.n === 0 ? [] : await quizResults(db, c.get('space').id, quiz.id, today, pageNo);
  const { t, lang, view } = spaceLabel(c);
  return page(c, quizResultsPage(t, lang, view, { list: place.list, quiz, rows, count: summary.n, right: summary.right, page: pageNo, pages }));
});

app.get(`${PUBLISHER_QUIZZES}/:quizId/results/:learnerId`, async (c) => {
  const place = await publisherQuizPlace(c);
  if (!place) return refuse(c, 403, 'noAccess');
  const quiz = await quizHere(c, place);
  if (!quiz) return refuse(c, 404, 'notFound');
  const attempt = await quizAttemptOf(c.get('db'), c.get('space').id, quiz.id, c.req.param('learnerId'), todayOf());
  if (!attempt) return refuse(c, 404, 'notFound');
  const { t, lang, view } = spaceLabel(c);
  return page(c, quizAnswersPage(t, lang, view, {
    results: `${place.list}/${quiz.id}/results`, quiz, name: attempt.display_name, answers: attempt.answers, score: attempt.score, total: attempt.question_count,
  }));
});

// ------------------------------------------------------ quizzes: learners ----
// LMS wave 7, W7-2 (product-contract v2 on PIL-261, sections 5.1 to 5.4, 5.6
// and 7): the take page and the result page under /s/<space>/quiz/<quiz>. The
// gate is the subject's: a quiz of a subject this person cannot read here (or
// no such quiz) answers today's 403, so an address reveals nothing; a removed
// quiz answers 404 to someone who can read its subject. Only a person reading
// the subject as a learner takes it; anyone else who reads it (an admin, the
// responsible publisher) is sent to the preview, and their POST is refused. A
// sending is scored on the server from the stored quiz (buildAttempt) and
// stored in one statement that re-checks the state, the rev and the removal;
// one attempt per learner per quiz. Each learner reads only their own attempt
// (the address carries no learner id).

/** The quiz a learner address names, with its subject and whether this person reads it as a learner; or the refusal. */
async function learnerQuiz(c: C): Promise<{ quiz: TakeRow; subject: SubjectRow; learner: boolean } | Response> {
  const db = c.get('db');
  const space = c.get('space');
  const userId = c.get('user')!.id;
  const quiz = await quizToTake(db, space.id, c.req.param('quizId') ?? '', userId);
  const subject = quiz && (await readableSubject(db, space, userId, quiz.subject_id));
  if (!quiz || !subject) return refuse(c, 403, 'noAccess');
  if (quiz.removed_at !== null) return refuse(c, 404, 'notFound');
  return { quiz, subject, learner: await readsAsLearner(db, space, userId, subject) };
}

/** The answers of a refused sending that still fit the quiz drawn (their question and answer ids exist). */
function keptAnswers(questions: readonly QuizQuestion[], posted: Record<string, string>): Record<string, string> {
  return Object.fromEntries(questions.filter((q) => q.answers.some((a) => a.id === posted[q.id])).map((q) => [q.id, posted[q.id]]));
}

/** The take page drawn again after a refused sending (UX-73): the message at the top, the fitting answers checked. */
function takeRefused(c: C, quiz: { id: string; title: string; rev: number; questions: QuizQuestion[] }, posted: Record<string, string>, key: LabelKey, status: 400 | 409) {
  const { t, lang, view } = spaceLabel(c);
  return page(c, quizTakePage(t, lang, view, { quiz, checked: keptAnswers(quiz.questions, posted), message: t(key) }), status);
}

const quizAddress = (c: C, quizId: string) => `/s/${c.get('space').id}/quiz/${quizId}`;

app.get('/s/:spaceId/quiz/:quizId', async (c) => {
  const got = await learnerQuiz(c);
  if (got instanceof Response) return got;
  const { quiz } = got;
  // AT-3.8: staff reading the subject see the quiz as a learner would, in the preview.
  if (!got.learner) return c.redirect(`/s/${c.get('space').id}/preview/quiz/${quiz.id}`, 303);
  if (quiz.attempt) return c.redirect(`${quizAddress(c, quiz.id)}/result`, 303);
  if (quiz.state !== 'open') return refuse(c, 404, 'notFound');
  const { t, lang, view } = spaceLabel(c);
  return page(c, quizTakePage(t, lang, view, { quiz, checked: {}, message: c.req.query('quiz') === 'failed' ? t('markFailed') : null }));
});

app.post('/s/:spaceId/quiz/:quizId', async (c) => {
  const got = await learnerQuiz(c);
  if (got instanceof Response) return got;
  const { quiz } = got;
  if (!got.learner) return refuse(c, 403, 'noAccess');
  const result = `${quizAddress(c, quiz.id)}/result`;
  // AT-3.4: one attempt; a second sending stores nothing and the first one counts.
  if (quiz.attempt) return c.redirect(`${result}?quiz=already`, 303);
  if (quiz.state === 'draft') return refuse(c, 404, 'notFound');
  const body = await c.req.parseBody();
  const posted = postedAnswers(body);
  if (quiz.state !== 'open') return takeRefused(c, quiz, posted, 'quizNowClosed', 409);
  if (field(body, 'rev') !== String(quiz.rev)) return takeRefused(c, quiz, posted, 'quizChanged', 409);
  const built = buildAttempt(quiz.questions, posted);
  if (!built) return takeRefused(c, quiz, posted, 'quizAnswerInvalid', 400);
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const learnerId = c.get('user')!.id;
  try {
    if (await insertAttempt(db, { spaceId, quizId: quiz.id, learnerId, rev: quiz.rev, built, nowMs: now() })) return c.redirect(result, 303);
  } catch {
    return quizFailed(c, `${quizAddress(c, quiz.id)}?quiz=failed`);
  }
  // Not stored: the quiz changed since it was read (AT-3.10c), or this learner's other sending came first.
  const fresh = await quizToTake(db, spaceId, quiz.id, learnerId);
  if (!fresh || fresh.removed_at !== null) return refuse(c, 404, 'notFound');
  if (fresh.attempt) return c.redirect(`${result}?quiz=already`, 303);
  return takeRefused(c, fresh, posted, fresh.state === 'open' ? 'quizChanged' : 'quizNowClosed', 409);
});

app.get('/s/:spaceId/quiz/:quizId/result', async (c) => {
  const got = await learnerQuiz(c);
  if (got instanceof Response) return got;
  const { quiz, subject } = got;
  // Before any sending (and for staff, who never send here): the take page.
  if (!quiz.attempt) return c.redirect(quizAddress(c, quiz.id), 303);
  const { t, lang, view } = spaceLabel(c);
  return page(c, quizResultPage(t, lang, view, {
    quiz, subject, answers: quiz.attempt.answers, score: quiz.attempt.score, total: quiz.attempt.total, sentAt: quiz.attempt.sent_at,
    status: c.req.query('quiz') === 'already' ? 'quizAlreadySent' : null,
  }));
});

// LMS wave 7 (section 5.6): the preview's take page, as a made-up learner with no attempt sees it, also for a draft
// (from the editor's preview link). Its sending is scored on the server and drawn with quizPreviewNotSaved; nothing is
// written (no attempt, no record).
const PREVIEW_LEARNER = '';

async function previewQuiz(c: C): Promise<{ quiz: TakeRow; subject: SubjectRow } | Response> {
  const db = c.get('db');
  const space = c.get('space');
  const quiz = await quizToTake(db, space.id, c.req.param('quizId') ?? '', PREVIEW_LEARNER);
  const subject = quiz && (await previewableSubject(db, space.id, previewerOf(c)!, quiz.subject_id));
  if (!quiz || !subject) return refuse(c, 403, 'noAccess');
  if (quiz.removed_at !== null) return refuse(c, 404, 'notFound');
  return { quiz, subject };
}

app.get('/s/:spaceId/preview/quiz/:quizId', async (c) => {
  const got = await previewQuiz(c);
  if (got instanceof Response) return got;
  const { t, lang } = spaceLabel(c);
  const view = await previewView(c, previewerOf(c)!, 'one', got.subject.is_published !== 1);
  return page(c, quizTakePage(t, lang, view, { quiz: got.quiz, checked: {}, message: null }));
});

app.post('/s/:spaceId/preview/quiz/:quizId', async (c) => {
  const got = await previewQuiz(c);
  if (got instanceof Response) return got;
  const { quiz, subject } = got;
  const { t, lang } = spaceLabel(c);
  const view = await previewView(c, previewerOf(c)!, 'one', subject.is_published !== 1);
  const body = await c.req.parseBody();
  const posted = postedAnswers(body);
  const redraw = (key: LabelKey, status: 400 | 409) => page(c, quizTakePage(t, lang, view, { quiz, checked: keptAnswers(quiz.questions, posted), message: t(key) }), status);
  if (field(body, 'rev') !== String(quiz.rev)) return redraw('quizChanged', 409);
  const built = buildAttempt(quiz.questions, posted);
  if (!built) return redraw('quizAnswerInvalid', 400);
  return page(c, quizResultPage(t, lang, view, {
    quiz, subject, answers: parseAnswers(built.answers_json), score: built.score, total: built.question_count, sentAt: now(), status: 'quizPreviewNotSaved',
  }));
});

/** The add-material chooser's state as the editor is asked for it (LMS wave 1, L2, section 8.2). */
interface AddAsked {
  /** The one form to show open (?add=<kind>, or the form a refusal came from). */
  open?: AddKind;
  /** A refusal: today's message, beside this field of the open form, with the typed title kept. */
  refused?: { field: AddField; key: LabelKey; title: string };
  /** A material just added (?added=<id>): its title is announced, the chooser closed. */
  addedId?: string;
}

async function renderLessonEditor(
  c: C,
  lesson: EditableLesson,
  error?: LabelKey,
  status: 200 | 400 | 413 = 200,
  extra: { notice?: EditorNotice; typedName?: string; add?: AddAsked } = {},
) {
  const db = c.get('db');
  const { t, lang, view } = spaceLabel(c);
  const subject = await editableSubject(db, view.id, c.get('user')!.id, lesson.subject_id);
  if (!subject) return refuse(c, 403, 'noAccess');
  const materials = await lessonMaterials(db, view.id, lesson.id);
  const { add: asked, ...rest } = extra;
  const add: AddState = {
    open: asked?.open,
    error: asked?.refused && { field: asked.refused.field, message: t(asked.refused.key) },
    title: asked?.refused?.title,
    added: asked?.addedId ? materials.find((m) => m.id === asked.addedId)?.title : undefined,
  };
  return page(c, lessonEditor(t, lang, view, { subject, lesson, materials, error: error && t(error), add, ...rest }), status);
}

/** ?add=<kind>: one of the chooser's four kinds, anything else none. */
const addKind = (value: string | undefined): AddKind | undefined => ADD_KINDS.find((k) => k === value);

app.get('/s/:spaceId/publish/edit/:subjectId', async (c) => {
  const subject = await editableSubject(c.get('db'), c.get('space').id, c.get('user')!.id, c.req.param('subjectId'));
  if (!subject) return refuse(c, 403, 'noAccess');
  return renderSubjectEditor(c, subject, undefined, editorNotice(c));
});

app.post('/s/:spaceId/publish/edit/:subjectId/add', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const subject = await editableSubject(db, spaceId, userId, c.req.param('subjectId'));
  if (!subject) return refuse(c, 403, 'noAccess');
  const title = titleFrom(await c.req.parseBody());
  if (!title) return renderSubjectEditor(c, subject, 'titleInvalid');
  if (!(await addChapter(db, spaceId, userId, subject.id, title))) return refuse(c, 403, 'noAccess');
  return c.redirect(subjectEditorPath(spaceId, subject.id) + '#outline', 303);
});

for (const [action, published] of [['publish', true], ['unpublish', false]] as const) {
  app.post(`/s/:spaceId/publish/edit/:subjectId/${action}`, async (c) => {
    const spaceId = c.get('space').id;
    const subjectId = c.req.param('subjectId');
    if (!(await setPublished(c.get('db'), spaceId, c.get('user')!.id, subjectId, published))) return refuse(c, 403, 'noAccess');
    return c.redirect(subjectEditorPath(spaceId, subjectId), 303);
  });
}

app.post('/s/:spaceId/publish/part/:chapterId/add', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const chapter = await editableChapter(db, spaceId, userId, c.req.param('chapterId'));
  const subject = chapter && (await editableSubject(db, spaceId, userId, chapter.subject_id));
  if (!chapter || !subject) return refuse(c, 403, 'noAccess');
  const title = titleFrom(await c.req.parseBody());
  if (!title) return renderSubjectEditor(c, subject, 'titleInvalid');
  if (!(await addLesson(db, spaceId, userId, chapter.id, title))) return refuse(c, 403, 'noAccess');
  return c.redirect(subjectEditorPath(spaceId, subject.id) + '#outline', 303);
});

app.post('/s/:spaceId/publish/part/:chapterId/move', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const chapter = await editableChapter(db, spaceId, c.get('user')!.id, c.req.param('chapterId'));
  if (!chapter) return refuse(c, 403, 'noAccess');
  const direction = field(await c.req.parseBody(), 'direction');
  if (isDirection(direction)) await moveChapter(db, spaceId, chapter, direction);
  return c.redirect(subjectEditorPath(spaceId, chapter.subject_id) + '#outline', 303);
});

app.get('/s/:spaceId/publish/compose/:lessonId', async (c) => {
  const lesson = await editableLesson(c.get('db'), c.get('space').id, c.get('user')!.id, c.req.param('lessonId'));
  if (!lesson) return missingItem(c, 'lesson', c.req.param('lessonId'));
  const added = c.req.query('added');
  return renderLessonEditor(c, lesson, undefined, 200, { notice: editorNotice(c), add: { open: added ? undefined : addKind(c.req.query('add')), addedId: added } });
});

app.post('/s/:spaceId/publish/compose/:lessonId/move', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const lesson = await editableLesson(db, spaceId, c.get('user')!.id, c.req.param('lessonId'));
  if (!lesson) return refuse(c, 403, 'noAccess');
  const direction = field(await c.req.parseBody(), 'direction');
  if (isDirection(direction)) await moveLesson(db, spaceId, lesson, direction);
  return c.redirect(subjectEditorPath(spaceId, lesson.subject_id) + '#outline', 303);
});

// One address for the four forms (file, video link, web link, note). A file's
// kind (PDF or image) and its stored type come from its content; a refused
// file never reaches storage, and a stored file whose row cannot be written is
// removed again.
app.post('/s/:spaceId/publish/compose/:lessonId/add', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const lesson = await editableLesson(db, spaceId, userId, c.req.param('lessonId'));
  if (!lesson) return refuse(c, 403, 'noAccess');
  // LMS wave 1, L2 (section 8.2): a refusal returns the editor with the same
  // form open, today's message beside its field and the typed title kept.
  // Only the file form posts multipart: a body too large to read is its own.
  const refused = (open: AddKind | undefined, fieldName: AddField, key: LabelKey, status: 400 | 413, title = '') =>
    open ? renderLessonEditor(c, lesson, undefined, status, { add: { open, refused: { field: fieldName, key, title } } }) : renderLessonEditor(c, lesson, key, status);
  if (materialBodyTooLarge(c.req.header('content-length'))) {
    return refused((c.req.header('content-type') ?? '').startsWith('multipart/form-data') ? 'file' : undefined, 'file', 'uploadTooLarge', 413);
  }
  const body = await c.req.parseBody();
  const kind = field(body, 'kind');
  const open = addKind(kind);
  const typed = (typeof body.title === 'string' ? body.title : '').slice(0, TITLE_MAX);
  const title = titleFrom(body);
  if (!title) return refused(open, 'title', 'titleInvalid', 400, typed);
  const item: NewMaterial = { id: crypto.randomUUID(), kind: 'note', title, storageKey: null, url: null, noteText: null };
  let upload: { bytes: Uint8Array; type: string } | null = null;

  if (kind === 'file') {
    const file = body.file;
    if (!(file instanceof File) || file.size === 0) return refused(open, 'file', 'uploadMissing', 400, typed);
    if (file.size > MATERIAL_MAX_BYTES) return refused(open, 'file', 'uploadTooLarge', 413, typed);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const found = sniffMaterial(bytes);
    if (!found) return refused(open, 'file', 'uploadType', 400, typed);
    item.kind = found.kind;
    item.storageKey = materialKey(spaceId, item.id);
    upload = { bytes, type: found.type };
  } else if (kind === 'video_link' || kind === 'link') {
    const url = externalUrl(field(body, 'url'));
    if (!url) return refused(open, 'url', 'linkInvalid', 400, typed);
    item.kind = kind;
    item.url = url;
  } else if (kind === 'note') {
    // Browsers send a text box's line breaks as CR LF; keep them as LF.
    const text = (typeof body.text === 'string' ? body.text : '').replace(/\r\n?/g, '\n').trim();
    if (!text || text.length > NOTE_MAX) return refused(open, 'text', 'noteInvalid', 400, typed);
    item.noteText = text;
  } else {
    return renderLessonEditor(c, lesson, 'kindInvalid', 400);
  }

  if (upload && item.storageKey) await c.env.FILES.put(item.storageKey, upload.bytes, { httpMetadata: { contentType: upload.type } });
  let written = false;
  try {
    written = await addMaterial(db, spaceId, userId, lesson.id, item);
  } finally {
    if (!written && item.storageKey) await c.env.FILES.delete(item.storageKey);
  }
  if (!written) return refuse(c, 403, 'noAccess');
  // LMS wave 1, L2: back to the editor with the chooser closed and "Added: <title>" in its status line.
  return c.redirect(`${lessonEditorPath(spaceId, lesson.id)}?added=${item.id}#added`, 303);
});

app.post('/s/:spaceId/publish/item/:materialId/move', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const material = await editableMaterial(db, spaceId, c.get('user')!.id, c.req.param('materialId'));
  if (!material) return refuse(c, 403, 'noAccess');
  const direction = field(await c.req.parseBody(), 'direction');
  if (isDirection(direction)) await moveMaterial(db, spaceId, material, direction);
  return c.redirect(lessonEditorPath(spaceId, material.lesson_id) + '#items', 303);
});

// ------------------------------------------- correcting content (AT-8) ----
// Renaming a chapter, a lesson or a material; replacing a material's file;
// removing (a GET step that names the item, then a POST) and restoring from
// Recently removed. Still under /s/<space>/publish, behind the publisher gate
// and the cross-origin check; each lookup and each write repeats the
// ownership check (src/publishing.ts, src/removal.ts). A removal or a restore
// is one database statement; nothing is deleted from the database or storage.
const partPath = (spaceId: string, chapterId: string) => `/s/${spaceId}/publish/part/${chapterId}`;
const itemPath = (spaceId: string, materialId: string) => `/s/${spaceId}/publish/item/${materialId}`;
const PARAM: Record<ContentKind, 'chapterId' | 'lessonId' | 'materialId'> = { chapter: 'chapterId', lesson: 'lessonId', material: 'materialId' };
const INSIDE: Record<'chapter' | 'lesson', 'lesson' | 'material'> = { chapter: 'lesson', lesson: 'material' };

/** An address of the publisher's that finds nothing that shows: "not found"
 * when it is one of her own removed items, otherwise the usual 403. */
async function missingItem(c: C, kind: ContentKind, id: string) {
  const item = await ownedItem(c.get('db'), c.get('space').id, c.get('user')!.id, kind, id);
  return item ? refuse(c, 404, 'notFound') : refuse(c, 403, 'noAccess');
}

async function renderChapterPage(
  c: C,
  chapter: EditableChapter,
  extra: { error?: LabelKey; notice?: EditorNotice; typedName?: string } = {},
  status: 200 | 400 = 200,
) {
  const db = c.get('db');
  const { t, lang, view } = spaceLabel(c);
  const subject = await editableSubject(db, view.id, c.get('user')!.id, chapter.subject_id);
  if (!subject) return refuse(c, 403, 'noAccess');
  const lessons = (await outline(db, view.id, subject.id)).find((ch) => ch.id === chapter.id)?.lessons ?? [];
  const { error, ...rest } = extra;
  return page(c, chapterPage(t, lang, view, { subject, chapter, lessons, error: error && t(error), ...rest }), status);
}

async function renderMaterialPage(
  c: C,
  material: EditableMaterial,
  extra: { error?: LabelKey; notice?: EditorNotice; typedName?: string } = {},
  status: 200 | 400 | 413 = 200,
) {
  const { t, lang, view } = spaceLabel(c);
  const subject = await editableSubject(c.get('db'), view.id, c.get('user')!.id, material.subject_id);
  if (!subject) return refuse(c, 403, 'noAccess');
  const { error, ...rest } = extra;
  return page(c, materialPage(t, lang, view, { subject, material, error: error && t(error), ...rest }), status);
}

app.get('/s/:spaceId/publish/part/:chapterId', async (c) => {
  const chapter = await editableChapter(c.get('db'), c.get('space').id, c.get('user')!.id, c.req.param('chapterId'));
  if (!chapter) return missingItem(c, 'chapter', c.req.param('chapterId'));
  return renderChapterPage(c, chapter, { notice: editorNotice(c) });
});

app.get('/s/:spaceId/publish/item/:materialId', async (c) => {
  const material = await editableMaterial(c.get('db'), c.get('space').id, c.get('user')!.id, c.req.param('materialId'));
  if (!material) return missingItem(c, 'material', c.req.param('materialId'));
  return renderMaterialPage(c, material, { notice: editorNotice(c) });
});

// Renaming (AT-8): the title only, with the AT-7 bounds (1 to 100 characters,
// one line). Every page reads the title from its row, so learners see the new
// one at their next page. A refused title stores nothing.
app.post('/s/:spaceId/publish/part/:chapterId/name', async (c) => {
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const chapter = await editableChapter(c.get('db'), spaceId, userId, c.req.param('chapterId'));
  if (!chapter) return missingItem(c, 'chapter', c.req.param('chapterId'));
  const body = await c.req.parseBody();
  const title = typedItemName(body, 'title');
  if (!title) return renderChapterPage(c, chapter, { error: 'renameInvalid', typedName: field(body, 'title') }, 400);
  if (!(await renameChapter(c.get('db'), spaceId, userId, chapter.id, title))) return refuse(c, 403, 'noAccess');
  return c.redirect(`${partPath(spaceId, chapter.id)}?done=renamed`, 303);
});

app.post('/s/:spaceId/publish/compose/:lessonId/name', async (c) => {
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const lesson = await editableLesson(c.get('db'), spaceId, userId, c.req.param('lessonId'));
  if (!lesson) return missingItem(c, 'lesson', c.req.param('lessonId'));
  const body = await c.req.parseBody();
  const title = typedItemName(body, 'title');
  if (!title) return renderLessonEditor(c, lesson, 'renameInvalid', 400, { typedName: field(body, 'title') });
  if (!(await renameLesson(c.get('db'), spaceId, userId, lesson.id, title))) return refuse(c, 403, 'noAccess');
  return c.redirect(`${lessonEditorPath(spaceId, lesson.id)}?done=renamed`, 303);
});

app.post('/s/:spaceId/publish/item/:materialId/name', async (c) => {
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const material = await editableMaterial(c.get('db'), spaceId, userId, c.req.param('materialId'));
  if (!material) return missingItem(c, 'material', c.req.param('materialId'));
  const body = await c.req.parseBody();
  const title = typedItemName(body, 'title');
  if (!title) return renderMaterialPage(c, material, { error: 'renameInvalid', typedName: field(body, 'title') }, 400);
  if (!(await renameMaterial(c.get('db'), spaceId, userId, material.id, title))) return refuse(c, 403, 'noAccess');
  return c.redirect(`${itemPath(spaceId, material.id)}?done=renamed`, 303);
});

// Replacing a material's file (AT-8): the upload rules apply (kind and type
// from the content, at most 25 MB), and the new file must be of the same kind
// (a PDF for a PDF, an image for an image). The new bytes go under a new key;
// one statement switches the material to it; a refused or failed switch
// removes only the new, never-served object again. The old object is kept.
app.post('/s/:spaceId/publish/item/:materialId/file', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const material = await editableMaterial(db, spaceId, userId, c.req.param('materialId'));
  if (!material) return missingItem(c, 'material', c.req.param('materialId'));
  if (material.kind !== 'pdf' && material.kind !== 'image') return renderMaterialPage(c, material, { error: 'replaceKind' }, 400);
  if (materialBodyTooLarge(c.req.header('content-length'))) return renderMaterialPage(c, material, { error: 'uploadTooLarge' }, 413);
  const file = (await c.req.parseBody()).file;
  if (!(file instanceof File) || file.size === 0) return renderMaterialPage(c, material, { error: 'uploadMissing' }, 400);
  if (file.size > MATERIAL_MAX_BYTES) return renderMaterialPage(c, material, { error: 'uploadTooLarge' }, 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const found = sniffMaterial(bytes);
  if (!found) return renderMaterialPage(c, material, { error: 'uploadType' }, 400);
  if (found.kind !== material.kind) return renderMaterialPage(c, material, { error: 'replaceKind' }, 400);
  const key = replacementKey(spaceId, material.id);
  await c.env.FILES.put(key, bytes, { httpMetadata: { contentType: found.type } });
  let switched = false;
  try {
    switched = await switchFile(db, spaceId, userId, material, key);
  } finally {
    if (!switched) await c.env.FILES.delete(key);
  }
  if (!switched) return refuse(c, 403, 'noAccess');
  return c.redirect(`${itemPath(spaceId, material.id)}?done=replaced`, 303);
});

/** An item that shows, as the remove step needs it: its title, where Cancel goes, and where a done removal goes. */
async function shownItem(c: C, kind: ContentKind, id: string): Promise<{ title: string; back: string; after: string } | null> {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  if (kind === 'chapter') {
    const ch = await editableChapter(db, spaceId, userId, id);
    return ch && { title: ch.title, back: partPath(spaceId, ch.id), after: `${subjectEditorPath(spaceId, ch.subject_id)}?done=removed#outline` };
  }
  if (kind === 'lesson') {
    const l = await editableLesson(db, spaceId, userId, id);
    return l && { title: l.title, back: lessonEditorPath(spaceId, l.id), after: `${subjectEditorPath(spaceId, l.subject_id)}?done=removed#outline` };
  }
  const m = await editableMaterial(db, spaceId, userId, id);
  return m && { title: m.title, back: itemPath(spaceId, m.id), after: `${lessonEditorPath(spaceId, m.lesson_id)}?done=removed#items` };
}

const REMOVE = { chapter: removeChapter, lesson: removeLesson, material: removeMaterial };
const RESTORE = { chapter: restoreChapter, lesson: restoreLesson, material: restoreMaterial };

for (const kind of ['chapter', 'lesson', 'material'] as const) {
  const path = `/s/:spaceId/publish/${SEGMENT[kind]}/:${PARAM[kind]}`;
  const idOf = (c: C) => c.req.param(PARAM[kind]) ?? '';

  /** The remove step, or its refusal when a lesson or chapter still shows content. */
  async function renderStep(c: C, id: string, item: { title: string; back: string }, status: 200 | 400 = 200) {
    const { t, lang, view } = spaceLabel(c);
    const titles = kind === 'material' ? [] : await stillShowing(c.get('db'), view.id, kind, id);
    const refused = kind !== 'material' && titles.length ? { inside: INSIDE[kind], titles } : undefined;
    return page(c, removeConfirmPage(t, lang, view, { kind, id, title: item.title, back: item.back, refused }), refused ? status : 200);
  }

  // Step one: a page that names the item (a plain GET, which changes nothing).
  app.get(`${path}/remove`, async (c) => {
    const item = await shownItem(c, kind, idOf(c));
    if (!item) return missingItem(c, kind, idOf(c));
    return renderStep(c, idOf(c), item);
  });

  // The confirming tap: one statement, which also refuses a lesson or chapter that still shows content.
  app.post(`${path}/remove`, async (c) => {
    const id = idOf(c);
    const item = await shownItem(c, kind, id);
    if (!item) return missingItem(c, kind, id);
    if (await REMOVE[kind](c.get('db'), c.get('space').id, c.get('user')!.id, id, now())) return c.redirect(item.after, 303);
    return renderStep(c, id, item, 400);
  });

  // Restore (from Recently removed): back in its old place, with the same file.
  app.post(`${path}/restore`, async (c) => {
    const db = c.get('db');
    const spaceId = c.get('space').id;
    const id = idOf(c);
    const item = await ownedItem(db, spaceId, c.get('user')!.id, kind, id);
    if (!item) return refuse(c, 403, 'noAccess');
    const place = kind === 'material'
      ? `${lessonEditorPath(spaceId, item.parent_id ?? '')}?done=restored#items`
      : `${subjectEditorPath(spaceId, item.subject_id)}?done=restored#outline`;
    if (await RESTORE[kind](db, spaceId, c.get('user')!.id, id, now())) return c.redirect(place, 303);
    if (!item.removed && !item.parent_removed) return c.redirect(place, 303); // already back (a second tap)
    if (!item.parent_removed) return refuse(c, 403, 'noAccess');
    // What holds it is removed too: restore that first.
    const { t, lang, view } = spaceLabel(c);
    const subject = await editableSubject(db, spaceId, c.get('user')!.id, item.subject_id);
    if (!subject) return refuse(c, 403, 'noAccess');
    const items = await recentlyRemoved(db, spaceId, subject.id);
    const blocking = items.find((i) => i.id === id)?.blocked_by ?? item.parent_title ?? '';
    return page(c, removedPage(t, lang, view, { subject, items, error: t('restoreParentFirst', { name: blocking }) }), 400);
  });
}

// Recently removed: everything removed in one of the publisher's subjects.
app.get('/s/:spaceId/publish/edit/:subjectId/removed', async (c) => {
  const db = c.get('db');
  const subject = await editableSubject(db, c.get('space').id, c.get('user')!.id, c.req.param('subjectId'));
  if (!subject) return refuse(c, 403, 'noAccess');
  const { t, lang, view } = spaceLabel(c);
  return page(c, removedPage(t, lang, view, { subject, items: await recentlyRemoved(db, view.id, subject.id) }));
});

// ------------------------------------------------- exams and marks (R2-b) ----
// The publisher's exams and marks (release 2, AT-10), under /s/<space>/publish
// behind the publisher gate. Each handler finds the subject or the exam only
// inside this space and only when this publisher is responsible for its
// subject (src/exams.ts), and each write repeats that check in its own
// statement; anything else answers the same 403. Publishing takes two steps:
// Publish on the marks page saves the typed marks as the draft and shows a
// page listing every row (a POST answer: a plain link never publishes); its
// confirming button publishes that list in one atomic batch.
async function renderExamList(c: C, subject: SubjectRow, extra: { values?: NewExamValues; error?: string } = {}, status: 200 | 400 = 200) {
  const { t, lang, view } = spaceLabel(c);
  const exams = await examsOfSubject(c.get('db'), view.id, c.get('user')!.id, subject.id);
  return page(c, examListPage(t, lang, view, { subject, exams, ...extra }), status);
}

app.get('/s/:spaceId/publish/edit/:subjectId/marks', async (c) => {
  const subject = await editableSubject(c.get('db'), c.get('space').id, c.get('user')!.id, c.req.param('subjectId'));
  if (!subject) return refuse(c, 403, 'noAccess');
  return renderExamList(c, subject);
});

app.post('/s/:spaceId/publish/edit/:subjectId/marks', async (c) => {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const subject = await editableSubject(db, spaceId, userId, c.req.param('subjectId'));
  if (!subject) return refuse(c, 403, 'noAccess');
  const { t } = spaceLabel(c);
  const body = await c.req.parseBody();
  const values: NewExamValues = { title: field(body, 'title'), exam_date: field(body, 'exam_date'), max_mark: field(body, 'max_mark') };
  const title = titleFrom(body);
  const max = readMaxMark(values.max_mark ?? '');
  const error = !title ? t('titleInvalid') : !isIsoDate(values.exam_date ?? '') ? t('examDateInvalid') : max === null ? t('maxMarkInvalid') : undefined;
  if (error || !title || max === null) return renderExamList(c, subject, { values, error }, 400);
  const id = await createExam(db, { spaceId, publisherId: userId, subjectId: subject.id, title, date: values.exam_date!, max, now: now() });
  if (!id) return refuse(c, 403, 'noAccess');
  return c.redirect(`/s/${spaceId}/publish/marks/${id}`, 303);
});

/** An exam of this publisher, with today's list of its subject and its stored rows; null when the exam is not theirs. */
interface MarksPlace {
  exam: ExamRow;
  roster: RosterRow[];
  tails: Map<string, string>;
  results: Map<string, ResultRow>;
}

async function marksPlace(c: C): Promise<MarksPlace | null> {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const userId = c.get('user')!.id;
  const exam = await editableExam(db, spaceId, userId, c.req.param('examId') ?? '');
  if (!exam) return null;
  const roster = await rosterOf(db, spaceId, exam.subject_id, now());
  const results = new Map((await resultsOfExam(db, spaceId, userId, exam.id)).map((r) => [r.learner_user_id, r]));
  return { exam, roster, tails: secondIds(roster), results };
}

const MARKS_DONE: Record<string, MarksNotice> = { draft: 'draftSaved', published: 'marksPublished', details: 'examSaved' };

/** The marks page; typed values and errors come from a refused form, otherwise from the stored draft. */
function renderMarks(
  c: C,
  m: MarksPlace,
  typed?: Map<string, { typed: string; absent: boolean; error?: string }>,
  error?: string,
  examForm?: { values: NewExamValues; error: string },
) {
  const { t, lang, view } = spaceLabel(c);
  const rows: MarkRowView[] = m.roster.map((learner) => {
    const stored = m.results.get(learner.id);
    const tail = m.tails.get(learner.id) ?? '';
    if (stored?.published_at != null) return { learner, tail, typed: '', absent: false, published: stored };
    const entry = typed?.get(learner.id);
    if (entry) return { learner, tail, ...entry };
    return { learner, tail, typed: stored?.status === 'marked' ? markText(stored.mark ?? 0) : '', absent: stored?.status === 'absent' };
  });
  const notice = c.req.method === 'GET' ? MARKS_DONE[c.req.query('done') ?? ''] : undefined;
  // R2-c (AT-12d): once any row is published, the exam's title, date and maximum are locked.
  const locked = [...m.results.values()].some((r) => r.published_at != null);
  return page(
    c,
    marksPage(t, lang, view, { exam: m.exam, rows, notice, error, locked, examValues: examForm?.values, examError: examForm?.error }),
    typed || examForm ? 400 : 200,
  );
}

/** The rows to publish now (every learner on today's list whose row is not
 * published yet), how many people changed since the page the publisher
 * filled in (`seen`), and a fingerprint of exactly what the page showed. */
async function confirmation(m: MarksPlace, seen: string[]) {
  const open = m.roster.filter((l) => m.results.get(l.id)?.published_at == null);
  const rows: ConfirmRowView[] = open.map((learner) => ({ learner, tail: m.tails.get(learner.id) ?? '', result: m.results.get(learner.id) ?? null }));
  const current = new Set(m.roster.map((l) => l.id));
  const before = new Set(seen);
  const changed = [...before].filter((id) => !current.has(id)).length + [...current].filter((id) => !before.has(id)).length;
  const shown = JSON.stringify([m.roster.map((l) => l.id), rows.map((r) => [r.learner.id, r.result?.status ?? '', r.result?.mark ?? ''])]);
  return { rows, changed, version: await tokenHash(shown) };
}

function renderConfirm(c: C, m: MarksPlace, v: Awaited<ReturnType<typeof confirmation>>, status: 200 | 409 = 200, error?: string) {
  const { t, lang, view } = spaceLabel(c);
  return page(c, confirmPage(t, lang, view, { exam: m.exam, ...v, learners: m.roster.map((l) => l.id), error }), status);
}

function alreadyPublished(c: C, m: MarksPlace) {
  const { t, lang, view } = spaceLabel(c);
  return page(c, marksMessagePage(t, lang, view, m.exam, t('alreadyPublished')), 409);
}

app.get('/s/:spaceId/publish/marks/:examId', async (c) => {
  const m = await marksPlace(c);
  return m ? renderMarks(c, m) : refuse(c, 403, 'noAccess');
});

// Save draft, or Publish (step one). Every row of the page is read first; any
// refused row (letters, two decimals, outside 0 to the maximum, a mark and
// Absent together, and for Publish an empty row) sends the page back with the
// error beside it, and nothing is saved or published. A row published already
// is never changed here, and a person who left the list is never saved.
app.post('/s/:spaceId/publish/marks/:examId', async (c) => {
  const m = await marksPlace(c);
  if (!m) return refuse(c, 403, 'noAccess');
  const { t } = spaceLabel(c);
  const body = await c.req.parseBody({ all: true });
  const publishing = field(body, 'action') === 'publish';
  const seen = [...new Set(fieldList(body, 'learner'))];
  const onList = new Set(m.roster.map((l) => l.id));
  const typed = new Map<string, { typed: string; absent: boolean; error?: string }>();
  const draft: { learnerId: string; value: DraftValue }[] = [];
  let refused = false;
  for (const id of seen) {
    if (!onList.has(id) || m.results.get(id)?.published_at != null) continue;
    const text = field(body, `mark:${id}`);
    const absent = field(body, `absent:${id}`) === '1';
    const row = readRow(text, absent, m.exam.max_mark);
    const error = row.kind === 'refused' ? row.error : publishing && row.kind === 'empty' ? 'markMissing' as const : undefined;
    typed.set(id, { typed: text, absent, error: error && t(error, { max: markText(m.exam.max_mark) }) });
    if (error) refused = true;
    else if (row.kind !== 'refused') draft.push({ learnerId: id, value: row });
  }
  if (refused) return renderMarks(c, m, typed, t('marksRefused'));
  await saveDraft(c.get('db'), { spaceId: c.get('space').id, publisherId: c.get('user')!.id, examId: m.exam.id, rows: draft, now: now() });
  if (!publishing) return c.redirect(`/s/${c.get('space').id}/publish/marks/${m.exam.id}?done=draft`, 303);
  const saved = (await marksPlace(c))!;
  const v = await confirmation(saved, seen);
  if (!v.rows.length) return alreadyPublished(c, saved);
  return renderConfirm(c, saved, v);
});

// Publish (step two): the confirming tap. It publishes exactly the rows the
// confirmation page listed, in one batch, each with its history row. If the
// list or a value changed since that page (another tab saved, a person joined
// or left), nothing is published and the page is shown again; if those rows
// are published already (a second tab), it says so and changes nothing.
app.post('/s/:spaceId/publish/marks/:examId/publish', async (c) => {
  const m = await marksPlace(c);
  if (!m) return refuse(c, 403, 'noAccess');
  const body = await c.req.parseBody({ all: true });
  const v = await confirmation(m, [...new Set(fieldList(body, 'learner'))]);
  if (!v.rows.length) return alreadyPublished(c, m);
  if (v.changed || v.rows.some((r) => !r.result)) return renderConfirm(c, m, v, 409);
  if (field(body, 'version') !== v.version) return renderConfirm(c, m, v, 409, spaceLabel(c).t('marksChanged'));
  const db = c.get('db');
  const spaceId = c.get('space').id;
  try {
    await publishRows(db, { spaceId, publisherId: c.get('user')!.id, examId: m.exam.id, rows: v.rows.map((r) => r.result!), now: now() });
  } catch (err) {
    // Another tab published these rows in the same moment: nothing of this batch was written.
    const after = await marksPlace(c);
    if (after && v.rows.every((r) => after.results.get(r.learner.id)?.published_at != null)) return alreadyPublished(c, after);
    throw err;
  }
  return c.redirect(`/s/${spaceId}/publish/marks/${m.exam.id}?done=published#rows`, 303);
});

// ------------------------------------------- results views, corrections ----
// Release 2, R2-c (contract product-contract-r2, AT-11d to 11f and AT-12).
//
// The exam's own fields: editable on the marks page until any row is
// published, then locked (AT-12d). The statement that saves them repeats both
// rules (src/exams.ts), so a row published meanwhile still locks them.
app.post('/s/:spaceId/publish/marks/:examId/details', async (c) => {
  const m = await marksPlace(c);
  if (!m) return refuse(c, 403, 'noAccess');
  const { t, lang, view } = spaceLabel(c);
  const body = await c.req.parseBody();
  const values: NewExamValues = { title: field(body, 'title'), exam_date: field(body, 'exam_date'), max_mark: field(body, 'max_mark') };
  const title = titleFrom(body);
  const max = readMaxMark(values.max_mark ?? '');
  const locked = () => page(c, marksMessagePage(t, lang, view, m.exam, t('examLocked')), 409);
  if (await isLocked(c.get('db'), view.id, m.exam.id)) return locked();
  const error = !title ? t('titleInvalid') : !isIsoDate(values.exam_date ?? '') ? t('examDateInvalid') : max === null ? t('maxMarkInvalid') : undefined;
  if (error || !title || max === null) return renderMarks(c, m, undefined, undefined, { values, error: error ?? t('titleInvalid') });
  const saved = await editExam(c.get('db'), { spaceId: view.id, publisherId: c.get('user')!.id, examId: m.exam.id, title, date: values.exam_date!, max });
  if (saved === 'locked') return locked();
  if (saved === 'belowDraft') return renderMarks(c, m, undefined, undefined, { values, error: t('maxBelowDraft') });
  return c.redirect(`/s/${view.id}/publish/marks/${m.exam.id}?done=details`, 303);
});

/** The history of every published row of an exam, with each row's second identifier. */
async function historyRowsOf(c: C, exam: ExamRow): Promise<HistoryRowView[]> {
  const db = c.get('db');
  const spaceId = c.get('space').id;
  const rows = await publishedRows(db, spaceId, exam.id);
  const entries = await historyOfExam(db, spaceId, exam.id);
  const tails = secondIds(rows.map((r) => ({ id: r.learner_user_id, display_name: r.display_name, username: r.username })));
  return rows.map((row) => ({ row, tail: tails.get(row.learner_user_id) ?? '', entries: entries.filter((e) => e.result_id === row.id) }));
}

// The publisher's view (AT-11e, AT-12b): every published row of an exam of
// theirs, with its history and a way to correct it. Anything else (one of
// another publisher, one of another space, or none) answers the same 403.
app.get('/s/:spaceId/publish/marks/:examId/history', async (c) => {
  const exam = await editableExam(c.get('db'), c.get('space').id, c.get('user')!.id, c.req.param('examId'));
  if (!exam) return refuse(c, 403, 'noAccess');
  const { t, lang, view } = spaceLabel(c);
  const notice = c.req.query('done') === 'corrected' ? t('correctionDone') : undefined;
  const back = { href: `/s/${view.id}/publish/marks/${exam.id}`, label: t('backToMarks') };
  return page(c, historyPage(t, lang, view, { exam, rows: await historyRowsOf(c, exam), back, correctable: true, notice }));
});

/** One published row of an exam of this publisher, by its learner, with its history; null for anything else. */
async function correctionPlace(c: C, learnerId: string): Promise<{ exam: ExamRow; row: HistoryRowView } | null> {
  const exam = await editableExam(c.get('db'), c.get('space').id, c.get('user')!.id, c.req.param('examId') ?? '');
  if (!exam || !learnerId) return null;
  const row = (await historyRowsOf(c, exam)).find((h) => h.row.learner_user_id === learnerId);
  return row ? { exam, row } : null;
}

function renderCorrection(c: C, p: { exam: ExamRow; row: HistoryRowView }, extra: { values?: MarkCorrectionValues; error?: string } = {}, status: 200 | 400 | 409 = 200) {
  const { t, lang, view } = spaceLabel(c);
  return page(c, correctionPage(t, lang, view, { exam: p.exam, row: p.row, ...extra }), status);
}

// A correction (AT-12a, 12c): only the subject's current publisher, only a
// published row, a new value from 0 to the maximum (or Absent) that differs
// from the current one, and a reason. The publisher's own mistakes (no reason,
// a mark out of range) bring the page back with the message and store
// nothing; anyone else, or any other row, gets the same 403. The page's
// version (the row's number of history rows) must still be the row's: a
// correction made meanwhile makes this one change nothing (409).
app.get('/s/:spaceId/publish/marks/:examId/correct', async (c) => {
  const p = await correctionPlace(c, c.req.query('learner') ?? '');
  return p ? renderCorrection(c, p) : refuse(c, 403, 'noAccess');
});

app.post('/s/:spaceId/publish/marks/:examId/correct', async (c) => {
  const body = await c.req.parseBody();
  const p = await correctionPlace(c, field(body, 'learner'));
  if (!p) return refuse(c, 403, 'noAccess');
  const { t } = spaceLabel(c);
  const values: MarkCorrectionValues = { mark: field(body, 'mark'), absent: field(body, 'absent') === '1', reason: field(body, 'reason') };
  const { row } = p.row;
  // A page older than the row (another tab corrected it since) changes nothing.
  if (field(body, 'version') !== String(row.versions)) return renderCorrection(c, p, { values, error: t('correctionChanged') }, 409);
  const max = markText(p.exam.max_mark);
  const read = readRow(values.mark ?? '', Boolean(values.absent), p.exam.max_mark);
  if (read.kind === 'refused') return renderCorrection(c, p, { values, error: t(read.error, { max }) }, 400);
  if (read.kind === 'empty') return renderCorrection(c, p, { values, error: t('markMissing') }, 400);
  const reason = (values.reason ?? '').replace(/\s+/g, ' ').trim().slice(0, REASON_MAX);
  if (!reason) return renderCorrection(c, p, { values, error: t('correctionReasonMissing') }, 400);
  const next = read.kind === 'absent' ? { status: 'absent' as const, mark: null } : { status: 'marked' as const, mark: read.mark };
  if (next.status === row.status && next.mark === row.mark) return renderCorrection(c, p, { values, error: t('correctionSame') }, 400);
  const spaceId = c.get('space').id;
  try {
    await correctRow(c.get('db'), { spaceId, publisherId: c.get('user')!.id, examId: p.exam.id, row, next, reason, now: now() });
  } catch (err) {
    // Another tab corrected this row in the same moment: nothing of this batch was written.
    const after = await correctionPlace(c, row.learner_user_id);
    if (after && after.row.row.versions !== row.versions) return renderCorrection(c, after, { values, error: t('correctionChanged') }, 409);
    throw err;
  }
  return c.redirect(`/s/${spaceId}/publish/marks/${p.exam.id}/history?done=corrected#row-${row.learner_user_id}`, 303);
});

// The admin's view (AT-11e, AT-12b): every exam of the space with a published
// row, and each one's rows with their history, read-only. Drafts are their
// publisher's only. Another space's exam, or none, answers the same 403.
app.get('/s/:spaceId/admin/results', async (c) => {
  const { t, lang, view } = spaceLabel(c);
  return page(c, adminResultsPage(t, lang, view, await examsWithResults(c.get('db'), view.id)));
});

app.get('/s/:spaceId/admin/results/:examId', async (c) => {
  const exam = await examOfSpace(c.get('db'), c.get('space').id, c.req.param('examId'));
  if (!exam) return refuse(c, 403, 'noAccess');
  const { t, lang, view } = spaceLabel(c);
  const back = { href: `/s/${view.id}/admin/results`, label: t('resultsAll') };
  return page(c, historyPage(t, lang, view, { exam, rows: await historyRowsOf(c, exam), back, correctable: false }));
});

// ------------------------------------------------------- lesson activity ----
// The admin's switch (R2-d, AT-15b), behind the admin gate: one page that
// says what is recorded, who sees it and how long it is kept, with the
// learner's notice. Switching on needs the "people were told" tick, or
// nothing changes; switching off has its own step that names the effect, then
// deletes every lesson-view row of the space. A plain link (GET) changes nothing.
async function renderActivity(c: C, extra: Partial<AdminActivityView> = {}, status: 200 | 400 = 200) {
  const { t, lang, view } = spaceLabel(c);
  const setting = await activitySetting(c.get('db'), view.id);
  const done = c.req.method === 'GET' ? c.req.query('done') : undefined;
  return page(c, adminActivityPage(t, lang, view, {
    ...setting, done: done === 'on' || done === 'off' ? done : undefined, ...extra,
  }), status);
}

app.get('/s/:spaceId/admin/activity', (c) => renderActivity(c));

app.post('/s/:spaceId/admin/activity', async (c) => {
  const body = await c.req.parseBody();
  if (field(body, 'told') !== '1') return renderActivity(c, { error: spaceLabel(c).t('activityToldMissing') }, 400);
  await switchOn(c.get('db'), { spaceId: c.get('space').id, by: c.get('user')!.id, now: now() });
  return c.redirect(`/s/${c.get('space').id}/admin/activity?done=on`, 303);
});

app.get('/s/:spaceId/admin/activity/off', (c) => {
  const { t, lang, view } = spaceLabel(c);
  return page(c, adminActivityOffPage(t, lang, view));
});

app.post('/s/:spaceId/admin/activity/off', async (c) => {
  await switchOff(c.get('db'), { spaceId: c.get('space').id, by: c.get('user')!.id, now: now() });
  return c.redirect(`/s/${c.get('space').id}/admin/activity?done=off`, 303);
});

// ------------------------------------------------------------ my account ----
// Everyone can change their own password and choose the language of their own
// pages. The choice is among the languages of the person's space (their latest
// membership; for the owner, who has none, both product languages) and is
// stored on the person (user.lang). Inside a space it decides the page
// language and direction when the space offers it; outside any space it
// decides every signed-in page. Without a choice: the space's first language,
// else the browser's, as before.
// LMS redesign R3 (S13): My account now shows the language pair itself, so it reuses the choices the gate below read
// for this request instead of reading them a second time (every other page reads as before).
const accountLanguagesRead = new WeakMap<Request, { lang: Lang; choices: readonly Lang[] }>();
async function accountLanguages(c: C): Promise<{ lang: Lang; choices: readonly Lang[] }> {
  const read = await readAccountLanguages(c);
  accountLanguagesRead.set(c.req.raw, read);
  return read;
}
async function readAccountLanguages(c: C): Promise<{ lang: Lang; choices: readonly Lang[] }> {
  const user = c.get('user')!;
  const row = await c.get('db').first<{ json: string }>(
    `SELECT k.json FROM membership m JOIN space s ON s.id = m.space_id JOIN kit k ON k.id = s.kit_id
      WHERE m.user_id = ? ORDER BY m.valid_until DESC LIMIT 1`,
    user.id,
  );
  const choices = row ? loadKit(row.json).languages : LANGS;
  const lang = user.lang && choices.includes(user.lang) ? user.lang : row ? choices[0] : c.get('lang');
  return { lang, choices };
}

use('/account/*', async (c, next) => {
  if (!c.get('user')) return c.redirect('/signin');
  c.set('lang', (await accountLanguages(c)).lang);
  await next();
});

/** LMS redesign R3 (product-contract section 9, UX-119): with ?s=<space> and an active learner membership there, My
 * account is drawn inside that space (its header, its navigation with My account current, its words and language rule)
 * with the C-7 line's facts; otherwise null, and the page is the plain one, byte for byte. */
async function accountShell(c: C): Promise<{ shell: AccountShell; t: Label; lang: Lang } | null> {
  const spaceId = c.req.query('s');
  if (!spaceId) return null;
  const db = c.get('db');
  const user = c.get('user')!;
  const at = now();
  const rows = await db.all<{ name: string; json: string; role: string; valid_from: string; valid_until: string; ended_on: string | null }>(
    `SELECT s.name, k.json, m.role, m.valid_from, m.valid_until, m.ended_on
       FROM membership m JOIN space s ON s.id = m.space_id JOIN kit k ON k.id = s.kit_id
      WHERE m.space_id = ? AND m.user_id = ?`,
    spaceId, user.id,
  );
  const roles = rows.filter((r) => membershipStatus(r.valid_from, r.valid_until, at, r.ended_on) === 'active').map((r) => r.role);
  if (!roles.includes('learner')) return null;
  const kit = loadKit(rows[0].json);
  const lang = user.lang && kit.languages.includes(user.lang) ? user.lang : kit.languages[0];
  const view: SpaceView = {
    id: spaceId, name: rows[0].name, primaryColor: kit.theme.primaryColor, hasLogo: Boolean(kit.theme.logoKey),
    guardian: roles.includes('guardian'), learner: true, staff: roles.includes('admin') || roles.includes('publisher'),
  };
  const guarded = await hasLinkedGuardian(db, spaceId, user.id, at);
  const activity = guarded && (await activitySetting(db, spaceId)).enabled;
  return { shell: { view, languages: kit.languages, guarded, activity }, t: makeLabel(lang, kit), lang };
}

async function renderAccount(c: C, extra: { error?: string; done?: boolean; languageDone?: boolean } = {}, status: 200 | 400 = 200) {
  const user = c.get('user')!;
  const inSpace = await accountShell(c);
  const { choices } = accountLanguagesRead.get(c.req.raw) ?? (await accountLanguages(c));
  const v = { displayName: user.display_name, username: user.username, ...extra };
  if (inSpace) return page(c, accountPage(inSpace.t, inSpace.lang, { ...v, languages: inSpace.shell.languages, shell: inSpace.shell }), status);
  return page(c, accountPage(label(c), c.get('lang'), { ...v, languages: choices }), status);
}

app.get('/account', (c) => renderAccount(c, { languageDone: c.req.query('done') === 'language' }));

async function renderLanguage(c: C, error?: string) {
  const { choices } = await accountLanguages(c);
  return page(c, languagePage(label(c), c.get('lang'), { languages: choices, error }), error ? 400 : 200);
}

app.get('/account/language', (c) => renderLanguage(c));

app.post('/account/language', async (c) => {
  const user = c.get('user')!;
  const { choices } = await accountLanguages(c);
  const body = await c.req.parseBody();
  const typed = field(body, 'lang');
  const chosen = choices.find((l) => l === typed);
  if (!chosen) return renderLanguage(c, label(c)('languageInvalid'));
  await c.get('db').run('UPDATE user SET lang = ? WHERE id = ?', chosen, user.id);
  // LMS redesign R3: the pair on My account inside a space sends its space back (only a plain id shape is kept).
  const from = field(body, 's');
  return c.redirect(/^[A-Za-z0-9-]{1,64}$/.test(from) ? `/account?s=${from}&done=language` : '/account?done=language', 303);
});

app.post('/account/password', async (c) => {
  const db = c.get('db');
  const user = c.get('user')!;
  const t = label(c);
  const body = await c.req.parseBody();
  const current = typeof body.current_password === 'string' ? body.current_password : '';
  const next = typeof body.new_password === 'string' ? body.new_password : '';
  const row = await db.first<{ password_hash: string }>('SELECT password_hash FROM user WHERE id = ?', user.id);
  if (!row || !(await verifyPassword(current, row.password_hash))) return renderAccount(c, { error: t('currentPasswordWrong') }, 400);
  if (next.length < MIN_PASSWORD) return renderAccount(c, { error: t('passwordTooShort') }, 400);
  await db.batch([
    ['UPDATE user SET password_hash = ? WHERE id = ?', await hashPassword(next, c.get('iterations')), user.id],
    ['DELETE FROM session WHERE user_id = ? AND id <> ?', user.id, user.sessionId], // every other sign-in ends
  ]);
  return renderAccount(c, { done: true });
});

// ------------------------------------------------------- not found, errors ----
app.notFound((c) => {
  const space = c.var.space;
  const lang = c.var.lang ?? (space ? space.kit.languages[0] : 'en');
  const t = makeLabel(lang, space?.kit);
  return page(c, messagePage(t, lang, t('notFound'), Boolean(c.var.user)), 404);
});

app.onError((err, c) => {
  const lang = c.var.lang ?? 'en';
  const t = makeLabel(lang);
  // A refusal raised by a middleware (the csrf check answers 403) stays a refusal.
  if (err instanceof HTTPException && err.status === 403) {
    return page(c, messagePage(t, lang, t('noAccess'), Boolean(c.var.user)), 403);
  }
  if (err instanceof HTTPException && err.status < 500) return err.getResponse();
  logError('request failed', err);
  return page(c, messagePage(t, lang, t('serverError'), false), 500);
});

