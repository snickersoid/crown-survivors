/**
 * L10N-0412: язык витрины (14 языков). Игровой i18n (../i18n.ts) сюда не тянем — он тяжёлый.
 * Язык: сохранённый surv:lang → language_code Telegram → браузер; be/kk → ru; прочие → en.
 * ru — это сама статическая разметка index.html; строки скрипта — ru.json (в основном чанке).
 * Остальные языки — по одному ленивому чанку (<lang>.json). Та же логика языка продублирована
 * инлайн-скриптом в head (index.template.html), чтобы не мигал русский текст.
 * Меняешь русский текст витрины или apps.json — поправь переводы здесь (генератор: tools/gen_l10n.py).
 */
import ru from './ru.json';
import type { AppItem, AppsData } from '../apps';

const LANGS = ['en', 'ru', 'uk', 'es', 'pt', 'de', 'tr', 'id', 'vi', 'zh', 'ja', 'ko', 'hi', 'ar'];
type Dict = Record<string, string>;
const loaders = import.meta.glob<Dict>(['./*.json', '!./ru.json'], { import: 'default' });

let cur = 'ru';
let dict: Dict = ru as Dict;
export const lang = (): string => cur;

function tgCode(): string {
  try {
    const c = (window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { language_code?: string } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.language_code;
    if (c) return c;
    const d = new URLSearchParams((location.hash || '').replace(/^#/, '')).get('tgWebAppData') || '';
    const u = new URLSearchParams(d).get('user');
    return u ? String((JSON.parse(u) as { language_code?: string }).language_code || '') : '';
  } catch { return ''; }
}

export function detectLang(): string {
  let saved = '';
  try { saved = localStorage.getItem('surv:lang') || ''; } catch { /* */ }
  let c = String(saved || tgCode() || navigator.language || 'en').toLowerCase().split(/[-_]/)[0] || 'en';
  if (c === 'be' || c === 'kk') c = 'ru';
  if (c === 'in') c = 'id';
  return LANGS.includes(c) ? c : 'en';
}

export function t(key: string, params?: Record<string, string>): string {
  let s = dict[key] ?? (ru as Dict)[key] ?? key;
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k: string) => params[k] ?? m);
  return s;
}

/** Загрузить словарь нужного языка и перевести статическую разметку. Не удалось — остаёмся на русском. */
export async function initL10n(): Promise<boolean> {
  const want = detectLang();
  if (want === cur) { if (cur === 'ru') setRoot('ru'); return false; }
  // русский уже затёрт переводом — назад только перезагрузкой, поэтому не переключаем
  if (want === 'ru') return false;
  try {
    const load = loaders[`./${want}.json`];
    if (!load) throw new Error('no dict');
    dict = await load();
    cur = want;
    setRoot(cur);
    applyStatic();
    return true;
  } catch {
    if (cur === 'ru') setRoot('ru');
    return false;
  }
}

function setRoot(l: string): void {
  const r = document.documentElement;
  r.lang = l;
  r.dir = l === 'ar' ? 'rtl' : 'ltr';
}

/** data-t — текст, data-th — наша разметка из словаря, data-ta — "атрибут:ключ атрибут:ключ". */
function applyStatic(): void {
  document.querySelectorAll<HTMLElement>('[data-t]').forEach((e) => { const v = dict[e.dataset.t || '']; if (v) e.textContent = v; });
  document.querySelectorAll<HTMLElement>('[data-th]').forEach((e) => { const v = dict[e.dataset.th || '']; if (v) e.innerHTML = v; });
  document.querySelectorAll<HTMLElement>('[data-ta]').forEach((e) => {
    for (const pair of (e.dataset.ta || '').split(' ')) {
      const [attr, key] = pair.split(':');
      const v = key ? dict[key] : '';
      if (attr && v) e.setAttribute(attr, v);
    }
  });
  // у секции #start атрибут не трогаем в разметке: make_index.py заменяет её тег по точной строке
  if (dict.start_aria) document.getElementById('start')?.setAttribute('aria-label', dict.start_aria);
  if (dict.title) document.title = dict.title;
}

/** Убрать заслонку head-скрипта (текст скрыт, пока грузится словарь). */
export function revealL10n(): void { document.documentElement.classList.remove('l10n-wait'); }

const KIND: Record<string, string> = { 'Игра': 'kind_game', 'Сервис': 'kind_service', 'Майнинг': 'kind_mining', 'Маркет': 'kind_market', 'Скоро': 'kind_soon', 'Видео': 'kind_video' };
const SHORT: Record<string, string> = { memberrewards: 'mr' };

/** Карточки из apps.json на языке игрока. Незнакомый проект (новый партнёр) остаётся как в apps.json. */
export function localizeApps(d: AppsData): AppsData {
  if (cur === 'ru') return d;
  const one = (a: AppItem): AppItem => {
    const k = SHORT[a.id] || a.id;
    const out: AppItem = { ...a, name: dict[`${k}_name`] || a.name, desc: dict[`${k}_desc`] || a.desc, long: dict[`${k}_l`] || a.long };
    if (a.kind) out.kind = dict[KIND[a.kind] || ''] || a.kind;
    if (a.tag === 'Начни здесь') out.tag = t('tag_start');
    if (a.points) out.points = a.points.map((p, i) => dict[`${k}_p${i + 1}`] || p);
    return out;
  };
  return {
    sections: d.sections.map((s) => ({ ...s, title: s.id === 'ours' ? t('sec_ours') : s.id === 'partners' ? t('sec_partners') : s.title })),
    apps: d.apps.map(one),
  };
}
