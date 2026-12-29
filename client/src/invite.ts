/**
 * «Пригласи друга» (Олег 04.12.2026): нажатие на аватарку/имя → окно с личной реф-ссылкой игрока на Crownville Survivors.
 * Друг, пришедший по ней, становится рефералом игрока во всех наших играх (бот Survivors пишет пригласителя
 * в MemberRewards, витрина подставляет его рефку в ссылки игр — см. refs.ts).
 */
import { myTgId } from './refs';
import { openGameLink } from './open-link';
import { t, lang } from './l10n';

const BOT = 'NewCrownVilleSurvivorBot';

type TgWA = {
  initData?: string; initDataUnsafe?: { user?: { is_premium?: boolean } }; isVersionAtLeast?: (v: string) => boolean;
  shareMessage?: (id: string, cb?: (sent: boolean) => void) => void;
  shareToStory?: (url: string, p?: { text?: string; widget_link?: { url: string; name?: string } }) => void;
  HapticFeedback?: { impactOccurred?: (s: string) => void; notificationOccurred?: (s: string) => void };
};
const MR_API = 'https://memberrewards.pro';
const IMG = new URL('assets/v5/', document.baseURI).href;   // …/survivors/assets/v5/
// в русской картинке сторис есть русский текст — для остальных языков без него (L10N-0412)
const storyImg = (): string => IMG + (lang() === 'ru' ? 'story-1080.jpg' : 'story-1080-intl.jpg');
const can = (v: string): boolean => { try { return !!wa()?.isVersionAtLeast?.(v); } catch { return false; } };

/** Сообщение с картинкой замка и кнопкой — готовит сервер (savePreparedInlineMessage), иначе обычная ссылка. */
async function shareRich(link: string): Promise<void> {
  const tg = wa();
  const plain = (): void => openGameLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(t('share_text'))}`);
  if (!tg?.shareMessage || !tg.initData || !can('8.0')) { plain(); return; }
  try {
    const ctl = new AbortController(); const tm = window.setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(`${MR_API}/api/survivors/share/prepare`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData: tg.initData }), signal: ctl.signal });
    clearTimeout(tm);
    const d = await r.json() as { ok?: boolean; id?: string };
    if (d?.ok && d.id) { tg.shareMessage(d.id); return; }
  } catch { /* сеть/сервер — обычная ссылка */ }
  plain();
}

/** INVITED-0412: сколько друзей уже пришло по ссылке игрока (MemberRewards /ref/me → invited). */
const plural = (n: number, a: string, b: string, c: string): string => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
let invitedAsk: Promise<number | null> | null = null;
function fetchInvited(): Promise<number | null> {
  if (invitedAsk) return invitedAsk;
  invitedAsk = (async () => {
    const initData = String(wa()?.initData || '');
    if (!initData) return null;
    try {
      const r = await fetch(`${MR_API}/api/survivors/ref/me`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData, ref: '' }) });
      const d = await r.json() as { invited?: number };
      return typeof d?.invited === 'number' ? d.invited : null;
    } catch { return null; }
  })();
  invitedAsk.then((n) => { if (n === null) invitedAsk = null; }).catch(() => { invitedAsk = null; });
  return invitedAsk;
}
function showInvited(): void {
  const el = document.getElementById('inv-count'); if (!el) return;
  void fetchInvited().then((n) => {
    if (n === null) { el.hidden = true; return; }
    el.innerHTML = n > 0
      ? (lang() === 'ru' ? `Ты уже пригласил <b>${n}</b> ${plural(n, 'друга', 'друзей', 'друзей')} 👑` : t('invited_n', { n: `<b>${n}</b>` }))
      : t('invited_0');
    el.hidden = false;
  });
}

export const canStory = (): boolean => !!wa()?.shareToStory && can('7.8');
function shareStory(link: string): void {
  const tg = wa(); if (!tg?.shareToStory) return;
  const p: { text: string; widget_link?: { url: string; name: string } } = { text: t('story_text') };
  if (tg.initDataUnsafe?.user?.is_premium) p.widget_link = { url: link, name: 'Crownville Survivors' };
  try { tg.shareToStory(storyImg(), p); } catch { try { tg.shareToStory(storyImg(), { text: t('story_text') }); } catch { /* */ } }
}
const wa = (): TgWA | undefined => { try { return (window as unknown as { Telegram?: { WebApp?: TgWA } }).Telegram?.WebApp; } catch { return undefined; } };

export const myInviteLink = (): string => { const id = myTgId(); return id ? `https://t.me/${BOT}?start=ref${id}` : ''; };

async function copy(text: string): Promise<boolean> {
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* fallback ниже */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}

export function initInvite(): void {
  const btn = document.getElementById('inv-open');   // HERO-2912: аватар в шапке открывает героя
  const sheet = document.getElementById('invite');
  if (!btn || !sheet) return;
  const linkEl = document.getElementById('inv-link');
  const copyBtn = document.getElementById('inv-copy');
  const copyTxt = copyBtn?.querySelector('span');
  const shareBtn = document.getElementById('inv-share');
  const note = document.getElementById('inv-note');
  let lastFocus: HTMLElement | null = null;

  const close = (): void => {
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    window.setTimeout(() => { if (!sheet.classList.contains('open')) sheet.hidden = true; }, 220);
    lastFocus?.focus?.();
  };
  const open = (): void => {
    const link = myInviteLink();
    if (linkEl) linkEl.textContent = link ? link.replace('https://', '') : t('no_link');
    if (copyBtn) (copyBtn as HTMLButtonElement).disabled = !link;
    if (shareBtn) (shareBtn as HTMLButtonElement).disabled = !link;
    if (copyTxt) copyTxt.textContent = t('inv_copy');
    lastFocus = document.activeElement as HTMLElement | null;
    sheet.hidden = false;
    sheet.setAttribute('aria-hidden', 'false');
    showInvited();
    requestAnimationFrame(() => { sheet.classList.add('open'); (shareBtn as HTMLElement | null)?.focus?.(); });
    try { wa()?.HapticFeedback?.impactOccurred?.('light'); } catch { /* */ }
  };

  // переливающееся кольцо — пока игрок ни разу не открыл приглашение (на этом устройстве)
  const SEEN = 'surv:inv-seen';
  let seen = false; try { seen = !!localStorage.getItem(SEEN); } catch { /* */ }
  if (!seen) btn.classList.add('hint');

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    if (btn.classList.contains('hint')) {
      btn.classList.remove('hint');
      try { localStorage.setItem(SEEN, '1'); } catch { /* */ }
    }
    btn.classList.remove('tapped'); void (btn as HTMLElement).offsetWidth; btn.classList.add('tapped');   // короткая вспышка на нажатие
    open();
  });
  sheet.addEventListener('click', (e) => { const t = e.target as HTMLElement; if (t === sheet || t.closest('[data-inv-close]')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet.classList.contains('open')) close(); });

  let busy = false;
  shareBtn?.addEventListener('click', async (e) => {
    const el = e.currentTarget as HTMLElement;
    const link = myInviteLink(); if (!link || busy) return;
    busy = true; el.classList.add('wait');
    try { await shareRich(link); } finally { busy = false; el.classList.remove('wait'); }
  });
  const storyBtn = document.getElementById('inv-story') as HTMLButtonElement | null;
  if (storyBtn) {
    storyBtn.hidden = !canStory();
    storyBtn.addEventListener('click', () => { const link = myInviteLink(); if (link) shareStory(link); });
  }
  copyBtn?.addEventListener('click', async () => {
    const link = myInviteLink(); if (!link) return;
    const ok = await copy(link);
    if (copyTxt) copyTxt.textContent = ok ? t('copied') : t('copy_fail');
    if (ok) { try { wa()?.HapticFeedback?.notificationOccurred?.('success'); } catch { /* */ } }
    if (note && !ok && linkEl) { const r = document.createRange(); r.selectNodeContents(linkEl); const s = getSelection(); s?.removeAllRanges(); s?.addRange(r); }
  });
}
