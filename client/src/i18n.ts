/**
 * Crownville Survivors — shared i18n runtime for the in-game UI.
 *
 * The language is chosen once per session (persisted in `surv:lang` by the coming-soon
 * language picker, which does a full `location.reload()` on change — so reading the lang
 * at render time is enough; no reactive re-render is required).
 *
 * Strings live in the key-major `STRINGS` table: one entry per key, holding all 12
 * languages. Unknown keys / missing languages fall back to English, then to the key
 * itself. Interpolate with `{name}` placeholders: `t('foo', { name: x })`.
 */

export type Lang = 'en' | 'ru' | 'es' | 'pt' | 'zh' | 'ja' | 'ko' | 'hi' | 'id' | 'vi' | 'ar' | 'tr';
export const LANGS: Lang[] = ['en', 'ru', 'es', 'pt', 'zh', 'ja', 'ko', 'hi', 'id', 'vi', 'ar', 'tr'];

type TG = { initDataUnsafe?: { user?: { language_code?: string } } };
function tgLang(): string {
  try {
    return String((window as unknown as { Telegram?: { WebApp?: TG } }).Telegram?.WebApp?.initDataUnsafe?.user?.language_code || '');
  } catch { return ''; }
}

let _lang: Lang | null = null;
/** Current UI language, resolved once (persisted pick → Telegram → browser → en). */
export function currentLang(): Lang {
  if (_lang) return _lang;
  let saved = '';
  try { saved = localStorage.getItem('surv:lang') || ''; } catch { /* ignore */ }
  const raw = (saved || tgLang() || (typeof navigator !== 'undefined' ? navigator.language : '') || 'en').slice(0, 2).toLowerCase();
  _lang = (LANGS as string[]).includes(raw) ? (raw as Lang) : 'en';
  return _lang;
}

/** Persist a language choice and apply document direction (RTL for Arabic). */
export function setLang(l: Lang): void {
  _lang = l;
  try { localStorage.setItem('surv:lang', l); } catch { /* ignore */ }
  try { applyDir(); } catch { /* ignore */ }
}

/** Set <html dir> for RTL languages so mirrored UI reads correctly. */
export function applyDir(): void {
  try {
    const rtl = currentLang() === 'ar';
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('dir', rtl ? 'rtl' : 'ltr');
      document.documentElement.setAttribute('lang', currentLang());
    }
  } catch { /* ignore */ }
}

type Params = Record<string, string | number>;
type Entry = Partial<Record<Lang, string>> & { en: string };

// Namespaced dictionary fragments (key-major JSON, all 12 languages per entry).
// Each source file owns a namespace: g=game, w=weapons, k=kingdoms, h=heroes, wc=welcome.
import gData from './i18n-data/g.json';
import wData from './i18n-data/w.json';
// 03.12.2026: only the 32 k.* keys used outside the disabled Open World (k.json 440 KB stays on disk)
import kData from './i18n-data/k-core.json';
import hData from './i18n-data/h.json';
import wcData from './i18n-data/wc.json';
import mData from './i18n-data/m.json';
import brData from './i18n-data/br.json';
import upData from './i18n-data/up.json';
import wlData from './i18n-data/wl.json';
import chData from './i18n-data/ch.json';
import lbData from './i18n-data/lb.json';   // лобби и статические подписи из index.html

/** Key-major string table; unknown keys / missing languages fall back to English. */
const STRINGS: Record<string, Entry> = {};

/** Translate `key` into the current language, interpolating `{name}` placeholders. */
export function t(key: string, params?: Params): string {
  const e = STRINGS[key];
  let s: string = e ? (e[currentLang()] ?? e.en) : key;
  if (params) {
    s = s.replace(/\{(\w+)\}/g, (_m, k: string) => (params[k] != null ? String(params[k]) : `{${k}}`));
  }
  return s;
}

/** Register a namespace fragment (used to keep the table modular / mergeable). */
export function register(fragment: Record<string, Record<string, string>>): void {
  for (const k in fragment) STRINGS[k] = fragment[k] as unknown as Entry;
}

// Merge all fragments at module load. Later namespaces cannot collide: keys are prefixed.
register(gData as Record<string, Record<string, string>>);
register(wData as Record<string, Record<string, string>>);
register(kData as Record<string, Record<string, string>>);
register(hData as Record<string, Record<string, string>>);
register(wcData as Record<string, Record<string, string>>);
register(mData as Record<string, Record<string, string>>);
register(brData as Record<string, Record<string, string>>);
register(upData as Record<string, Record<string, string>>);
register(wlData as Record<string, Record<string, string>>);
register(chData as Record<string, Record<string, string>>);
register(lbData as Record<string, Record<string, string>>);
applyDir();

/**
 * Переводит статическую разметку: элементы с data-i18n получают текст, а data-i18n-<attr> — подпись.
 * Вызывается при старте и после смены языка (разметка в index.html написана по-русски как исходник).
 */
export function applyDom(root?: ParentNode): void {
  try {
    const scope: ParentNode = root || document;
    scope.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n'); if (k) el.textContent = t(k);
    });
    const attrs = ['title', 'placeholder', 'alt', 'aria-label', 'value', 'data-label'];
    for (const a of attrs) {
      scope.querySelectorAll<HTMLElement>('[data-i18n-' + a + ']').forEach((el) => {
        const k = el.getAttribute('data-i18n-' + a); if (k) el.setAttribute(a, t(k));
      });
    }
  } catch { /* разметка ещё не готова */ }
}
