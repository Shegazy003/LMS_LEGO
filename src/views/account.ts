// My account: change your own password (docs/02-LEGO-MODEL.md, rule 5), and
// the language of your own pages (AT-5), which also has a page of its own.
// Shown in the person's chosen language, else the language of their space,
// else the browser's.
//
// LMS redesign wave R3 (product-contract v2 on PIL-322, section 9; ux-plan
// UX-119; prototype P10): an identity card (initial disc, name, username), the
// language as two buttons with aria-pressed, the change-password form, sign
// out as a button. Opened from a space's bar (`?s=<space>`, an active learner
// membership there): inside that space's header and navigation with My account
// current, with the kit's learner word on the identity card and, for a learner
// a guardian sees (Q2), the C-7 line beside an eye icon. Otherwise the plain
// product header, byte for byte the page without `?s=`.
import { html, raw } from 'hono/html';
import { icon } from '../icons.ts';
import { makeLabel, type Label, type Lang } from '../labels.ts';
import { errorBox, layout, sentence, type Html } from './layout.ts';
import { spacePage } from './learn.ts';
import type { SpaceView } from './space.ts';

/** My account's style (LMS redesign R3), drawn with this page only. */
const ACCOUNT_CSS = `.acct{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;max-width:560px}
.acct>*{margin:0;min-width:0}
#account-who{display:flex;align-items:center;gap:12px;padding:14px}
#account-who p{margin:0}
.av{display:grid;place-items:center;flex:none;width:48px;height:48px;border-radius:50%;background:var(--brand-tint);color:var(--brand-strong);font-weight:700;font-size:1.25rem}
.who-name{font-weight:700}
.lang-card{display:grid;gap:10px;padding:14px}
.lang-card>*{margin:0}
.lang-card h2{font-size:1rem}
.seg{display:flex;gap:8px}
.seg button{flex:1 1 0;min-height:48px;background:var(--surface);color:var(--brand-strong);border:2px solid var(--brand-strong)}
.seg button[aria-pressed=true]{background:var(--brand-strong);color:#fff;border-width:3px}
.sees{display:flex;align-items:flex-start;gap:10px;padding:14px}
.sees .ico{color:var(--brand-strong)}
.sees p{margin:0}
#account-signout button{width:100%;min-height:48px;background:var(--surface);color:var(--brand-strong);border:2px solid var(--brand-strong)}`;

/** Each language named in its own words, so anyone can find theirs. */
const ownName = (l: Lang) => makeLabel(l)(l === 'ar' ? 'langNameAr' : 'langNameEn');

/** The space My account is drawn inside (R3): its view, its languages, and what the C-7 line says. */
export interface AccountShell {
  view: SpaceView;
  languages: readonly Lang[];
  /** A guardian sees this learner here now (Q2: the line shows only then). */
  guarded: boolean;
  /** Lesson activity is on in this space (the line's second sentence). */
  activity: boolean;
}

export function accountPage(
  t: Label,
  lang: Lang,
  v: { displayName: string; username: string; languages: readonly Lang[]; error?: string; done?: boolean; languageDone?: boolean; shell?: AccountShell | null },
): Html {
  const shell = v.shell ?? null;
  const initial = [...v.displayName.trim()][0] ?? '';
  const who = html`<div id="account-who" class="card who"><span class="av" aria-hidden="true">${initial}</span><div><p class="who-name"><bdi>${v.displayName}</bdi></p>
<p class="muted">${shell ? html`<span>${t('learner')}</span> · ` : ''}<bdi dir="ltr">${v.username}</bdi></p></div></div>`;
  const pair = v.languages.length > 1
    ? html`<form id="set-language" class="lang-pair" method="post" action="/account/language">${shell ? html`<input type="hidden" name="s" value="${shell.view.id}">` : ''}<div class="seg">${v.languages.map(
      (l) => html`<button type="submit" name="lang" value="${l}" lang="${l}" aria-pressed="${l === lang ? 'true' : 'false'}">${ownName(l)}</button>`,
    )}</div></form>`
    : '';
  const sees = shell?.guarded
    ? html`<div id="guardian-sees" class="card sees">${icon('eye')}<p>${t('guardianSees')}${shell.activity ? html` ${t('guardianSeesActivity')}` : ''}</p></div>`
    : '';
  const body = html`<h1>${t('myAccount')}</h1>
<p class="muted">${t('signedInAs', { name: v.displayName, username: v.username })}</p>
${v.done ? html`<p id="done" class="done" role="status">${t('passwordChanged')}</p>` : ''}
${v.languageDone ? html`<p id="language-done" class="done" role="status">${t('languageSaved')}</p>` : ''}
${errorBox(v.error)}
<style>${raw(ACCOUNT_CSS)}</style><div class="acct">${who}
<section class="card lang-card" aria-labelledby="lang-head"><h2 id="lang-head">${t('languageTitle')}</h2>
${pair}<p class="muted">${sentence(t, 'languageCurrent', { language: ownName(lang) })} · <a id="change-language" href="/account/language">${t('changeLanguage')}</a></p>
</section>
<h2>${t('changePassword')}</h2>
<form id="change-password" class="stack card" method="post" action="/account/password">
  <label>${t('currentPassword')}<input name="current_password" type="password" required autocomplete="current-password"></label>
  <label>${t('newPassword')}<input name="new_password" type="password" required minlength="8" autocomplete="new-password"><span class="hint">${t('passwordHint')}</span></label>
  <button type="submit">${t('saveNewPassword')}</button>
</form>
${sees}
<form id="account-signout" method="post" action="/signout"><button type="submit" class="btn-quiet">${t('signOut')}</button></form>
</div>
<p><a id="back-home" href="/">${t('home')}</a></p>`;
  if (shell) return spacePage(t, lang, shell.view, t('myAccount'), body, { current: 'account', bar: true });
  return layout({ t, lang, title: t('myAccount'), body, signedIn: true });
}

/** The language of your own pages: a choice among the languages of your space. */
export function languagePage(t: Label, lang: Lang, v: { languages: readonly Lang[]; error?: string }): Html {
  const body = html`<h1>${t('languageTitle')}</h1>
${errorBox(v.error)}
<form id="language" class="stack card" method="post" action="/account/language">
  <label>${t('languageTitle')}<select name="lang">${v.languages.map(
    (l) => html`<option value="${l}" lang="${l}" ${l === lang ? 'selected' : ''}>${ownName(l)}</option>`,
  )}</select><span class="hint">${t('languageNote')}</span></label>
  <button type="submit">${t('saveLanguage')}</button>
</form>
<p><a id="back-account" href="/account">${t('myAccount')}</a></p>`;
  return layout({ t, lang, title: t('languageTitle'), body, signedIn: true });
}
