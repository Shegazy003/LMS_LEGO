// LMS wave 3a, "View as <learner>" (product-contract v2 on PIL-216, sections 5,
// 6.3 and 8.3; ux-plan UX-18 to UX-21). The banner that starts every preview
// page and the bottom line that ends it. The learner page between them is
// drawn by the learner's own view functions (learn.ts, exams.ts); this file
// only frames it. Both elements are found by their own id (N1 of section 7.3).
//
// The banner never uses the space's theme colour (UX-18), is in the page's
// language and named through aria-labelledby; its "Back to where I was" is the
// first Tab stop of the page (UX-20). Its own styles travel inside it, so the
// learner pages' shared stylesheet is unchanged. LMS redesign R2: see CSS below.
import { html, raw } from 'hono/html';
import { dirFor, type Label, type Lang } from '../labels.ts';
import { icon } from '../icons.ts';
import { TAGS } from '../look.ts';
import { sentence, type Html } from './layout.ts';
import type { PreviewFrame } from './space.ts';

/** What the scope line says (section 5). */
export type PreviewScope = 'admin-home' | 'publisher-home' | 'admin-one' | 'publisher-one' | 'owner';

// LMS redesign wave R2 (section 5 UX-18 row; ux-plan UX-113): one light banner,
// the first element of `main`, on the date tint (never the school colour): the
// eye icon, «معاينة: صفحة {learner}» and the existing Back as the end-preview
// button, the page's first Tab stop (tabindex 1, R2-B: the shell before `main`
// keeps the learner's own Tab order after it). No dashed frame, no bottom box.
// The scope, unpublished and reason lines stay for screen readers.
const CSS = `
.preview-banner{display:flex;align-items:center;gap:8px;margin:0 0 12px;padding:6px 8px 6px 12px;background:${TAGS.opens.bg};color:${TAGS.opens.fg};border:0;border-radius:12px;font-size:.9rem;font-weight:600;line-height:1.35}
.preview-banner .ico{flex:none;width:20px;height:20px}
.preview-banner .pv-line{flex:1 1 auto;min-width:0;margin:0;overflow-wrap:anywhere}
.preview-banner a.pv-end{flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;max-width:55%;box-sizing:border-box;padding:4px 12px;border:1px solid currentColor;border-radius:999px;background:transparent;color:inherit;font-weight:600;text-decoration:none;text-align:center;overflow-wrap:anywhere}
[aria-disabled=true]{cursor:not-allowed;text-decoration:none;outline:1px dashed #57606a;outline-offset:2px}
`;

export interface BannerInput {
  t: Label;
  lang: Lang;
  scope: PreviewScope;
  /** The previewed subject is not published yet (AT-2.4). */
  unpublished?: boolean;
  /** The checked Back address (section 8.3). */
  back: string;
}

const SCOPE_KEY = {
  'admin-home': 'previewScopeAdmin',
  'publisher-home': 'previewScopePublisher',
  'admin-one': 'previewScopeOne',
  'publisher-one': 'previewScopeOne',
  owner: 'previewScopeOwner',
} as const;

/** The scope line (section 5), with "Space notices are not shown here." for a publisher. */
function scopeLine(t: Label, scope: PreviewScope): Html {
  const key = SCOPE_KEY[scope];
  const main = key === 'previewScopeOwner' ? t(key) : sentence(t, key, { subject: t('subject') });
  const publisher = scope === 'publisher-home' || scope === 'publisher-one';
  return html`<p data-line id="preview-scope" class="sr-only">${main}${publisher ? html` ${t('previewNoNotice')}` : ''}</p>`;
}

export function previewBanner(v: BannerInput): Html {
  const { t, lang } = v;
  const unpublished = v.unpublished
    ? html`<p data-line id="preview-unpublished" class="sr-only">${sentence(t, 'previewUnpublished', { learner: t('learner'), subject: t('subject') })}</p>`
    : '';
  return html`<section id="preview-banner" class="preview-banner" aria-labelledby="preview-tag" lang="${lang}" dir="${dirFor(lang)}"><style>${raw(CSS)}</style>${icon('eye')}<p id="preview-line" class="pv-line" data-line>${sentence(t, 'previewFrameLine', { learner: t('learner') })}</p><p data-line id="preview-tag" class="sr-only">${t('previewTag')}</p>
${v.scope ? scopeLine(t, v.scope) : ''}
${unpublished}
<p data-line id="preview-reason" class="sr-only">${t('previewInert')}</p><a id="preview-back" class="pv-end" href="${v.back}" tabindex="1">${t('previewBack')}</a></section>`;
}

/** An entry point of section 9: "View as <learner>", opening the preview in the same tab (UX-22).
 * The words sit in one <span>: in a flex button, the kit word's <bdi> would
 * otherwise be a flex item of its own, split from "View as" (UX-26). */
export function viewAsLink(t: Label, id: string, href: string): Html {
  return html`<a id="${id}" class="button plain view-as" href="${href}"><span>${sentence(t, 'viewAsLearner', { learner: t('learner') })}</span></a>`;
}

/** The address of a preview page with its `from` (section 8.3). */
export const previewPath = (spaceId: string, rest: string, from: string) => `/s/${spaceId}/preview${rest}?from=${encodeURIComponent(from)}`;

/** The whole frame of one preview page. */
export function previewFrame(v: BannerInput & { base: string; from: string | null }): PreviewFrame {
  return { base: v.base, from: v.from, banner: previewBanner(v) };
}
