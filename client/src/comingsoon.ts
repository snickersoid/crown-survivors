/**
 * Crownville Survivors — "coming soon" splash overlay.
 *
 * Sits on top of the running game (which plays itself in attract mode; see game.ts `comingSoon`).
 * Shows the logo, a multilingual "Coming soon", a 2-week countdown, an early-backer GRAM presale
 * (fixed tiers, founder badges, progress toward a soft cap) via TON Connect, and — on the main
 * screen — the player's referral link. All presale numbers come from the MemberRewards backend
 * (/api/survivors/presale); deposits go straight on-chain to the presale wallet via TON Connect.
 */
import { TonConnectUI } from '@tonconnect/ui';
import { beginCell, Address } from '@ton/core';
import { buildGameLink, refCode, type GameKey } from './refs';

const API_BASE = (window as unknown as { SURV_API?: string }).SURV_API || 'https://memberrewards.pro';
const BOT = (window as unknown as { SURV_BOT?: string }).SURV_BOT || 'CrownvilleSurvivorsBot';

type TG = {
  initDataUnsafe?: { user?: { id?: number; language_code?: string; username?: string }; start_param?: string };
  openTelegramLink?: (u: string) => void;
  HapticFeedback?: { impactOccurred?: (s: string) => void };
};
function tg(): TG | undefined {
  return (window as unknown as { Telegram?: { WebApp?: TG } }).Telegram?.WebApp;
}

// ── i18n (12 languages). Headline + the visible UI; unknown keys fall back to English. ──
type Dict = Record<string, string>;
const I18N: Record<string, Dict> = {
  en: { soon: 'Coming soon', tag: 'The arena is almost open. Back it early and enter as a founder.', back: 'Become a founder', connect: 'Connect wallet', pay: 'Back', founder: 'Founder pass', yours: 'Your founder passes', raised: 'raised', backers: 'backers', ends: 'Presale ends in', d: 'd', h: 'h', m: 'm', s: 's', over: 'Goal reached — overfunding', refT: 'Invite friends', refD: 'Share your link. You earn 10% of every deposit made through it.', copy: 'Copy link', copied: 'Copied!', earned: 'you earn', invited: 'invited', bindW: 'Connect payout wallet', wSet: 'Payout wallet', perks: 'Founder badge now, in-game perks at launch.', thanks: 'Thank you, founder!' },
  ru: { soon: 'Скоро', tag: 'Арена почти открыта. Поддержи заранее и войди как основатель.', back: 'Стать основателем', connect: 'Подключить кошелёк', pay: 'Поддержать', founder: 'Пропуск основателя', yours: 'Твои пропуска основателя', raised: 'собрано', backers: 'участников', ends: 'До конца пресейла', d: 'д', h: 'ч', m: 'м', s: 'с', over: 'Цель достигнута — оверкап', refT: 'Зови друзей', refD: 'Делись ссылкой. Получаешь 10% с каждого депозита по ней.', copy: 'Скопировать ссылку', copied: 'Скопировано!', earned: 'твой доход', invited: 'приглашено', bindW: 'Кошелёк для наград', wSet: 'Кошелёк наград', perks: 'Бейдж основателя сейчас, бонусы в игре на старте.', thanks: 'Спасибо, основатель!' },
  es: { soon: 'Muy pronto', tag: 'La arena está por abrir. Apóyala antes y entra como fundador.', back: 'Ser fundador', connect: 'Conectar cartera', pay: 'Apoyar', founder: 'Pase de fundador', yours: 'Tus pases de fundador', raised: 'recaudado', backers: 'patrocinadores', ends: 'La preventa termina en', d: 'd', h: 'h', m: 'm', s: 's', over: 'Meta alcanzada — sobrefinanciación', refT: 'Invita amigos', refD: 'Comparte tu enlace. Ganas el 10% de cada depósito hecho con él.', copy: 'Copiar enlace', copied: '¡Copiado!', earned: 'ganas', invited: 'invitados', perks: 'Insignia de fundador ahora, ventajas en el juego al lanzar.', thanks: '¡Gracias, fundador!' },
  pt: { soon: 'Em breve', tag: 'A arena está quase aberta. Apoie antes e entre como fundador.', back: 'Tornar-se fundador', connect: 'Conectar carteira', pay: 'Apoiar', founder: 'Passe de fundador', yours: 'Seus passes de fundador', raised: 'arrecadado', backers: 'apoiadores', ends: 'A pré-venda termina em', d: 'd', h: 'h', m: 'm', s: 's', over: 'Meta atingida — sobre-financiamento', refT: 'Convide amigos', refD: 'Compartilhe seu link. Você ganha 10% de cada depósito feito por ele.', copy: 'Copiar link', copied: 'Copiado!', earned: 'você ganha', invited: 'convidados', perks: 'Selo de fundador agora, vantagens no jogo no lançamento.', thanks: 'Obrigado, fundador!' },
  zh: { soon: '即将推出', tag: '竞技场即将开放。提前支持，以创始人身份进入。', back: '成为创始人', connect: '连接钱包', pay: '支持', founder: '创始人通行证', yours: '你的创始人通行证', raised: '已筹集', backers: '支持者', ends: '预售结束倒计时', d: '天', h: '时', m: '分', s: '秒', over: '目标达成 — 超额认购', refT: '邀请好友', refD: '分享你的链接。通过它的每笔存款你都能赚取 10%。', copy: '复制链接', copied: '已复制！', earned: '你可赚', invited: '已邀请', perks: '现在获得创始人徽章，上线时享游戏特权。', thanks: '谢谢你，创始人！' },
  ja: { soon: '近日公開', tag: 'アリーナはまもなく開放。今すぐ支援して創設者として参加。', back: '創設者になる', connect: 'ウォレット接続', pay: '支援する', founder: '創設者パス', yours: 'あなたの創設者パス', raised: '集まった額', backers: '支援者', ends: 'プレセール終了まで', d: '日', h: '時', m: '分', s: '秒', over: '目標達成 — 超過調達', refT: '友達を招待', refD: 'リンクを共有。経由の入金ごとに10%を獲得。', copy: 'リンクをコピー', copied: 'コピーしました！', earned: '獲得', invited: '招待済み', perks: '今は創設者バッジ、ローンチ時にゲーム内特典。', thanks: 'ありがとう、創設者！' },
  ko: { soon: '출시 예정', tag: '아레나가 곧 열립니다. 미리 후원하고 창립자로 입장하세요.', back: '창립자 되기', connect: '지갑 연결', pay: '후원', founder: '창립자 패스', yours: '내 창립자 패스', raised: '모금액', backers: '후원자', ends: '프리세일 종료까지', d: '일', h: '시', m: '분', s: '초', over: '목표 달성 — 초과 모금', refT: '친구 초대', refD: '링크를 공유하세요. 링크로 이뤄진 입금의 10%를 받습니다.', copy: '링크 복사', copied: '복사됨!', earned: '수익', invited: '초대함', perks: '지금은 창립자 배지, 출시 때 인게임 혜택.', thanks: '감사합니다, 창립자님!' },
  hi: { soon: 'जल्द आ रहा है', tag: 'अरीना लगभग खुलने वाला है। पहले समर्थन करें और संस्थापक बनें।', back: 'संस्थापक बनें', connect: 'वॉलेट कनेक्ट करें', pay: 'समर्थन करें', founder: 'संस्थापक पास', yours: 'आपके संस्थापक पास', raised: 'जुटाया', backers: 'समर्थक', ends: 'प्रीसेल समाप्त होने में', d: 'दि', h: 'घं', m: 'मि', s: 'से', over: 'लक्ष्य पूरा — ओवरफंडिंग', refT: 'दोस्तों को बुलाएँ', refD: 'अपना लिंक साझा करें। इसके ज़रिए हर जमा पर आप 10% कमाते हैं।', copy: 'लिंक कॉपी करें', copied: 'कॉपी हो गया!', earned: 'आपकी कमाई', invited: 'आमंत्रित', perks: 'अभी संस्थापक बैज, लॉन्च पर इन-गेम लाभ।', thanks: 'धन्यवाद, संस्थापक!' },
  id: { soon: 'Segera hadir', tag: 'Arena hampir dibuka. Dukung lebih awal dan masuk sebagai pendiri.', back: 'Jadi pendiri', connect: 'Hubungkan dompet', pay: 'Dukung', founder: 'Pass pendiri', yours: 'Pass pendiri kamu', raised: 'terkumpul', backers: 'pendukung', ends: 'Presale berakhir dalam', d: 'h', h: 'j', m: 'mnt', s: 'dtk', over: 'Target tercapai — overfunding', refT: 'Undang teman', refD: 'Bagikan tautanmu. Kamu dapat 10% dari setiap deposit lewat tautan itu.', copy: 'Salin tautan', copied: 'Tersalin!', earned: 'kamu dapat', invited: 'diundang', perks: 'Lencana pendiri sekarang, perk dalam game saat rilis.', thanks: 'Terima kasih, pendiri!' },
  vi: { soon: 'Sắp ra mắt', tag: 'Đấu trường sắp mở. Ủng hộ sớm và vào với tư cách nhà sáng lập.', back: 'Trở thành nhà sáng lập', connect: 'Kết nối ví', pay: 'Ủng hộ', founder: 'Vé nhà sáng lập', yours: 'Vé nhà sáng lập của bạn', raised: 'đã gọi vốn', backers: 'người ủng hộ', ends: 'Presale kết thúc sau', d: 'ng', h: 'g', m: 'ph', s: 'gy', over: 'Đạt mục tiêu — vượt vốn', refT: 'Mời bạn bè', refD: 'Chia sẻ liên kết. Bạn nhận 10% mỗi khoản nạp qua nó.', copy: 'Sao chép liên kết', copied: 'Đã sao chép!', earned: 'bạn nhận', invited: 'đã mời', perks: 'Huy hiệu nhà sáng lập ngay, đặc quyền trong game khi ra mắt.', thanks: 'Cảm ơn, nhà sáng lập!' },
  ar: { soon: 'قريباً', tag: 'الساحة على وشك الفتح. ادعمها مبكراً وادخل كمؤسس.', back: 'كن مؤسساً', connect: 'ربط المحفظة', pay: 'ادعم', founder: 'بطاقة المؤسس', yours: 'بطاقات المؤسس الخاصة بك', raised: 'تم جمع', backers: 'داعمون', ends: 'ينتهي البيع المسبق خلال', d: 'ي', h: 'س', m: 'د', s: 'ث', over: 'تم بلوغ الهدف — تمويل زائد', refT: 'ادعُ أصدقاءك', refD: 'شارك رابطك. تكسب 10% من كل إيداع يتم عبره.', copy: 'نسخ الرابط', copied: 'تم النسخ!', earned: 'تكسب', invited: 'مدعوون', perks: 'شارة المؤسس الآن، مزايا داخل اللعبة عند الإطلاق.', thanks: 'شكراً أيها المؤسس!' },
  tr: { soon: 'Çok yakında', tag: 'Arena neredeyse açılıyor. Erken destek ol ve kurucu olarak gir.', back: 'Kurucu ol', connect: 'Cüzdan bağla', pay: 'Destekle', founder: 'Kurucu pası', yours: 'Kurucu pasların', raised: 'toplandı', backers: 'destekçi', ends: 'Ön satış bitişine', d: 'g', h: 's', m: 'dk', s: 'sn', over: 'Hedefe ulaşıldı — aşırı fonlama', refT: 'Arkadaş davet et', refD: 'Bağlantını paylaş. Üzerinden yapılan her yatırımın %10\'unu kazan.', copy: 'Bağlantıyı kopyala', copied: 'Kopyalandı!', earned: 'kazancın', invited: 'davet edildi', perks: 'Şimdi kurucu rozeti, lansmanda oyun içi ayrıcalıklar.', thanks: 'Teşekkürler kurucu!' },
};
declare const __ASSET_VER__: string;
const ASSET_BASE = ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) || '/';
const AV = typeof __ASSET_VER__ !== 'undefined' ? `?v=${__ASSET_VER__}` : ''; // cache-bust public images per build
const asset = (p: string) => `${ASSET_BASE}${p}${AV}`;
const medalSrc = (tier: number) => asset(`assets/medals/tier-${tier}.png`);
let csLang = 'en';
const TIER_INFO: Record<number, { name: { ru: string; en: string }; rw: { ru: string[]; en: string[] } }> = {
  1:  { name: { ru: 'Деревянный', en: 'Wooden' },  rw: { ru: ['50 000 Gold', 'Базовые ресурсы', 'Необычные артефакты для первой экипировки'], en: ['50,000 Gold', 'Base resources', 'Uncommon starter artifacts'] } },
  5:  { name: { ru: 'Оловянный', en: 'Tin' },      rw: { ru: ['300 000 Gold', 'Усиленные ресурсы', 'Редкие артефакты'], en: ['300,000 Gold', 'Boosted resources', 'Rare artifacts'] } },
  10: { name: { ru: 'Серебряный', en: 'Silver' },  rw: { ru: ['800 000 Gold', 'Большой набор ресурсов', 'Эпические артефакты'], en: ['800,000 Gold', 'Large resource pack', 'Epic artifacts'] } },
  30: { name: { ru: 'Золотой', en: 'Gold' },       rw: { ru: ['1 NFT Genesis — доля в прибыли Crownville Corp', '3 000 000 Gold', 'Ресурсы высокого уровня', 'HydraNFT', '8 легендарных артефактов (3%)'], en: ['1 NFT Genesis — share of Crownville Corp profit', '3,000,000 Gold', 'High-tier resources', 'HydraNFT', '8 legendary artifacts (3%)'] } },
  50: { name: { ru: 'Основателя', en: 'Founder' }, rw: { ru: ['2 NFT Genesis — расширенная доля', '7 000 000 Gold', 'Ресурсы высокого уровня', '2 HydraNFT', '18 легендарных артефактов (3%)', 'Подписка на 5 сезонов Королевской битвы'], en: ['2 NFT Genesis — extended share', '7,000,000 Gold', 'High-tier resources', '2 HydraNFT', '18 legendary artifacts (3%)', '5 seasons of Royal Battle access'] } },
};
const OWNED_LABEL: Record<string, string> = { en: 'Owned', ru: 'Куплено', es: 'Comprado', pt: 'Comprado', zh: '已拥有', ja: '所持済み', ko: '보유함', hi: 'खरीदा', id: 'Dimiliki', vi: 'Đã sở hữu', ar: 'مملوك', tr: 'Sahip olundu' };
let ownedTiers: number[] = [];
let ownedLabel = 'Owned';
let lastState: State | null = null;
let tFn: (k: string) => string = (k) => k;

const LANG_FLAG: Record<string, string> = { en: '🇬🇧', ru: '🇷🇺', es: '🇪🇸', pt: '🇵🇹', zh: '🇨🇳', ja: '🇯🇵', ko: '🇰🇷', hi: '🇮🇳', id: '🇮🇩', vi: '🇻🇳', ar: '🇸🇦', tr: '🇹🇷' };
const OUR_GAMES: Record<string, string> = { en: 'Our games', ru: 'Наши игры', es: 'Nuestros juegos', pt: 'Nossos jogos', zh: '我们的游戏', ja: '私たちのゲーム', ko: '우리 게임', hi: 'हमारे गेम', id: 'Game kami', vi: 'Trò chơi của chúng tôi', ar: 'ألعابنا', tr: 'Oyunlarımız' };
// Олег 20.11.2026: 6 игр; 03.12.2026 — ссылки через buildGameLink с рефкой пригласителя игрока (иначе Олега).
const GAMES: Array<{ name: string; key: GameKey; ic: string }> = [
  { name: 'Crownville', key: 'crownville', ic: 'assets/games/gl-crownville.jpg' },
  { name: 'Basilisk', key: 'basilisk', ic: 'assets/games/gl-basilisk.jpg' },
  { name: 'Crown Miner', key: 'miner', ic: 'assets/games/gl-miner.jpg' },
  { name: 'Lands', key: 'lands', ic: 'assets/games/gl-lands.jpg' },
  { name: 'CrownCards', key: 'cards', ic: 'assets/games/gl-cards.jpg' },
  { name: 'TouchMyHeart', key: 'heart', ic: 'assets/games/gl-heart.jpg' },
];

function pickLang(): string {
  let saved = '';
  try { saved = localStorage.getItem('surv:lang') || ''; } catch { /* ignore */ }
  if (saved && I18N[saved]) return saved;
  const lc = (tg()?.initDataUnsafe?.user?.language_code || navigator.language || 'en').slice(0, 2).toLowerCase();
  return I18N[lc] ? lc : 'en';
}

type State = {
  address: string; tiers: number[]; cap: number; raised: number; overcap: boolean;
  progressPct: number; backers: number; refPct: number; endAt: number; now: number;
};

let tc: TonConnectUI | null = null;

export function initComingSoon(): void {
  const lang = pickLang();
  csLang = lang;
  const t = (k: string): string => I18N[lang]?.[k] ?? I18N.en[k] ?? k;
  tFn = t;
  ownedLabel = OWNED_LABEL[lang] || OWNED_LABEL.en;
  const rtl = lang === 'ar';
  const me = tg()?.initDataUnsafe?.user;
  const myId = me?.id ? String(me.id) : '';
  const uname = me?.username ? String(me.username) : '';
  const rawRef = String(tg()?.initDataUnsafe?.start_param || '');
  const qref = new URLSearchParams(location.search).get('tgref') || ''; // ref passed via bot ?start= flow
  let seenRef = (/^ref(\d+)$/.exec(rawRef)?.[1]) || (/^\d+$/.test(qref) ? qref : '') || '';
  // Persist the referrer the FIRST time we see it, so a deposit still attributes to them even if
  // the player later reopens via the menu button (no ref in the URL then). Never self-refer.
  try {
    if (seenRef && seenRef !== myId) { localStorage.setItem('surv:ref', seenRef); if (myId && !localStorage.getItem('surv:ref:' + myId)) localStorage.setItem('surv:ref:' + myId, seenRef); }
    if (!seenRef) seenRef = localStorage.getItem('surv:ref') || '';
  } catch { /* ignore */ }
  const refId = (seenRef && seenRef !== myId) ? seenRef : '';

  injectStyles();
  const root = document.createElement('div');
  root.id = 'cs-overlay';
  if (rtl) root.setAttribute('dir', 'rtl');
  document.body.appendChild(root);

  // Multilingual "Coming soon" that cycles through languages for flair.
  const soonList = Object.values(I18N).map((d) => d.soon);
  const langOptions = Object.keys(I18N).map((l) => `<option value="${l}" ${l === lang ? 'selected' : ''}>${LANG_FLAG[l] || ''} ${l.toUpperCase()}</option>`).join('');
  const gamesHtml = GAMES.map((g) => `<a class="cs-game" href="${esc(buildGameLink(g.key, refId || refCode()))}" target="_blank" rel="noopener"><img class="cs-game-ic" src="${asset(g.ic)}" alt=""> ${esc(g.name)}</a>`).join('');
  const ourGames = OUR_GAMES[lang] || OUR_GAMES.en;

  root.innerHTML = `
    <div class="cs-scrim"></div>
    <button id="cs-mute" class="cs-mute" aria-label="sound">🔊</button>
    <div class="cs-card">
      <div class="cs-top"><div class="cs-logo">👑<span>Crownville Survivors</span></div><select id="cs-lang" class="cs-lang">${langOptions}</select></div>
      <div class="cs-soon" id="cs-soon">${esc(t('soon'))}</div>
      <div class="cs-tag">${esc(t('tag'))}</div>

      <div class="cs-count" id="cs-count"></div>

      <div class="cs-prog">
        <div class="cs-prog-bar"><div class="cs-prog-fill" id="cs-fill"></div></div>
        <div class="cs-prog-meta"><span id="cs-raised"></span><span id="cs-backers"></span></div>
      </div>

      <div class="cs-tiers" id="cs-tiers"></div>
      <div class="cs-badges" id="cs-badges"></div>
      <div id="ton-connect-btn" class="cs-connect"></div>
      <img class="cs-founder-img" src="${asset('assets/medals/founder.png')}" alt="" />
      <div class="cs-perks">${esc(t('perks'))}</div>

      <div class="cs-ref">
        <div class="cs-ref-t">🎁 ${esc(t('refT'))}</div>
        <div class="cs-ref-d">${esc(t('refD'))}</div>
        <div class="cs-ref-row">
          <input id="cs-ref-link" class="cs-ref-input" readonly value="${esc(refLink(myId))}" />
          <button id="cs-ref-copy" class="cs-ref-copy">${esc(t('copy'))}</button>
        </div>
        <div class="cs-ref-stats" id="cs-ref-stats"></div>
        <div class="cs-ref-row" style="margin-top:8px">
          <button id="cs-payout-btn" class="cs-ref-copy" style="flex:1">💳 ${esc(t('bindW'))}</button>
        </div>
        <div class="cs-ref-stats" id="cs-payout-cur"></div>
      </div>

      <div class="cs-games">
        <div class="cs-games-t">🎮 ${esc(ourGames)}</div>
        <div class="cs-games-row">${gamesHtml}</div>
      </div>
    </div>`;

  // Big sound toggle (top-left; Telegram's close button sits top-right). Controls the game audio.
  const gameRef = () => (window as unknown as { game?: { soundOn: boolean; toggleSound(): boolean } }).game;
  const muteBtn = document.getElementById('cs-mute');
  if (muteBtn) muteBtn.textContent = (gameRef()?.soundOn ?? true) ? '🔊' : '🔇';
  muteBtn?.addEventListener('click', () => {
    const on = gameRef()?.toggleSound();
    if (muteBtn) muteBtn.textContent = on ? '🔊' : '🔇';
    tg()?.HapticFeedback?.impactOccurred?.('light');
  });

  // Manual language selector — fixes the UI language (persisted), overriding auto-detect.
  document.getElementById('cs-lang')?.addEventListener('change', (e) => {
    const v = (e.target as HTMLSelectElement).value;
    try { localStorage.setItem('surv:lang', v); } catch { /* ignore */ }
    location.reload();
  });

  // Cycle the headline through languages.
  let si = 0;
  setInterval(() => { si = (si + 1) % soonList.length; const el = document.getElementById('cs-soon'); if (el) el.textContent = soonList[si]!; }, 1800);

  // Copy referral link.
  document.getElementById('cs-ref-copy')?.addEventListener('click', () => {
    const inp = document.getElementById('cs-ref-link') as HTMLInputElement | null;
    if (!inp) return;
    navigator.clipboard?.writeText(inp.value).catch(() => { inp.select(); document.execCommand('copy'); });
    const btn = document.getElementById('cs-ref-copy'); if (btn) { btn.textContent = t('copied'); setTimeout(() => (btn.textContent = t('copy')), 1500); }
    tg()?.HapticFeedback?.impactOccurred?.('light');
  });

  // Bind a payout wallet (where the referrer receives their reward). Uses the already-integrated GRAM
  // Connect; the tgid is proven by Telegram initData server-side, so nobody can bind someone else's.
  document.getElementById('cs-payout-btn')?.addEventListener('click', async () => {
    const L = (ruTxt: string, enTxt: string): string => (lang === 'ru' ? ruTxt : enTxt);
    if (!tc) { alert(L('Кошелёк не готов', 'Wallet not ready')); return; }
    try {
      let rawAddr = tc.account?.address || '';
      if (!rawAddr) {
        rawAddr = await new Promise<string>((resolve) => {
          const unsub = tc!.onStatusChange((w: { account?: { address?: string } } | null) => {
            if (w && w.account && w.account.address) { try { unsub(); } catch { /* */ } resolve(w.account.address); }
          });
          tc!.openModal();
          setTimeout(() => { try { unsub(); } catch { /* */ } resolve(tc?.account?.address || ''); }, 60000);
        });
      }
      if (!rawAddr) return;
      const friendly = Address.parse(rawAddr).toString({ urlSafe: true, bounceable: false });
      const initData = (tg() as unknown as { initData?: string })?.initData || '';
      const resp = await fetch(`${API_BASE}/api/survivors/payout-wallet`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData, wallet: friendly }),
      });
      const jr = await resp.json();
      if (jr && jr.ok) {
        const cur = document.getElementById('cs-payout-cur');
        if (cur) cur.textContent = '💳 ' + friendly.slice(0, 6) + '…' + friendly.slice(-4);
        tg()?.HapticFeedback?.impactOccurred?.('medium');
      } else {
        alert(L('Не удалось привязать кошелёк', 'Failed to bind wallet') + (jr && jr.error ? ': ' + jr.error : ''));
      }
    } catch (e) { console.warn('[comingsoon] payout bind failed', e); }
  });

  // TON Connect.
  try {
    const manifestUrl = new URL('tonconnect-manifest.json', document.baseURI).href;
    tc = new TonConnectUI({ manifestUrl, buttonRootId: 'ton-connect-btn' });
    // The splash overlay is semi-transparent and sits above the game; TON Connect's wallet modal
    // was rendering BEHIND it (looked like it opened "inside the game"). Hide the overlay while the
    // wallet modal is open so the wallet UI is fully visible and tappable.
    tc.onModalStateChange((state: { status: string }) => setOverlayHidden(state.status === 'opened'));
  } catch (e) { console.warn('[comingsoon] tonconnect init failed', e); }

  // Load presale state + wire tiers, then poll.
  const render = (st: State) => {
    const fill = document.getElementById('cs-fill'); if (fill) fill.style.width = Math.min(100, st.progressPct) + '%';
    const raisedEl = document.getElementById('cs-raised');
    if (raisedEl) raisedEl.textContent = `${fmt(st.raised)} / ${fmt(st.cap)} GRAM ${t('raised')}${st.overcap ? ' · ' + t('over') : ''}`;
    const backEl = document.getElementById('cs-backers'); if (backEl) backEl.textContent = `${st.backers} ${t('backers')}`;
    lastState = st;
    startCountdown(st.endAt, t);
    buildTiers(st);
  };

  fetchState().then((st) => { if (st) render(st); }).catch(() => {});
  if (myId) fetchMe(myId, t);
  setInterval(() => { fetchState().then((st) => { if (st) render(st); }).catch(() => {}); if (myId) fetchMe(myId, t); }, 20000);

  // stash for tier handlers
  (window as unknown as { __csDepose?: (tier: number) => void }).__csDepose = (tier: number) => depose(tier, refId, myId, uname);
}

function refLink(myId: string): string {
  // t.me/<bot>?start=ref<id> works WITHOUT any BotFather Mini App config: the bot opens the app
  // with the referral (?tgref). Also compatible with ?startapp if the main Mini App is enabled.
  return `https://t.me/${BOT}?start=ref${myId || '0'}`;
}

function buildTiers(st: State): void {
  const wrap = document.getElementById('cs-tiers'); if (!wrap) return;
  wrap.innerHTML = st.tiers.map((tier) => {
    const owned = ownedTiers.includes(tier);
    const _ti = TIER_INFO[tier];
    const _L = csLang === 'ru' ? 'ru' : 'en';
    const _nm = _ti ? _ti.name[_L] : '';
    const _rw = _ti ? _ti.rw[_L].map((r) => `<span class="cs-rw-i">${esc(r)}</span>`).join('') : '';
    return `
    <button class="cs-tier${owned ? ' cs-tier--owned' : ''}" ${owned ? 'disabled' : `onclick="window.__csDepose(${tier})"`}>
      <span class="cs-tier-badge"><img class="cs-tier-chest" src="${asset(`assets/chests/tier-${tier}.png`)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${medalSrc(tier)}'">${owned ? '<span class="cs-owned-chk">✓</span>' : ''}</span>
      <span class="cs-tier-nm">${esc(_nm)}</span>
      <span class="cs-tier-amt">${tier} GRAM</span>
      <span class="cs-tier-rw">${_rw}</span>
      <span class="cs-tier-cta">${owned ? '✓ ' + esc(ownedLabel) : esc(tFn('pay'))}</span>
    </button>`;
  }).join('');
}

async function depose(tier: number, refId: string, myId: string, uname: string): Promise<void> {
  void uname;   // ник в подпись перевода не пишем (12.12: без личных данных)
  if (ownedTiers.includes(tier)) return; // already a founder at this tier
  if (!tc) { alert('Wallet not ready'); return; }
  setOverlayHidden(true); // keep the wallet confirm UI above the splash
  try {
    const st = await fetchState();
    const address = st?.address || (window as unknown as { SURV_ADDR?: string }).SURV_ADDR || '';
    if (!address) throw new Error('no address');
    // Human-readable comment so the wallet history shows who/what each deposit is, while still
    // machine-parseable (Tier N / Buyer <id> / Ref <id>) by the presale watcher.
    const comment = `Crownville Survivors presale. Tier ${tier} (${tier} GRAM). Buyer ${myId || '0'}. Ref ${refId || '0'}`;
    const body = beginCell().storeUint(0, 32).storeStringTail(comment).endCell();
    const amount = (BigInt(Math.round(tier * 1e9))).toString();
    await tc.sendTransaction({
      validUntil: Math.floor(Date.now() / 1000) + 600,
      messages: [{ address, amount, payload: body.toBoc().toString('base64') }],
    });
    tg()?.HapticFeedback?.impactOccurred?.('medium');
  } catch (e) {
    console.warn('[comingsoon] deposit cancelled/failed', e);
  } finally {
    setOverlayHidden(false);
  }
}

let countdownTimer: number | null = null;
const ENDED: Record<string, { t: string; d: string }> = {
  ru: { t: 'Спасибо, что поверили в нас! 🙏', d: 'Пресейл завершён. Подводим итоги — совсем скоро тестовый запуск. Ожидайте, вы с нами с самого начала.' },
  en: { t: 'Thank you for believing in us! 🙏', d: 'The presale has ended. We are tallying the results — the test launch is coming very soon. Stay tuned, you were with us from day one.' },
  uk: { t: 'Дякуємо, що повірили в нас! 🙏', d: 'Пресейл завершено. Підбиваємо підсумки — зовсім скоро тестовий запуск. Очікуйте, ви з нами від початку.' },
};
function showEnded(): void {
  const card = document.querySelector('.cs-card'); if (!card) return;
  if (document.getElementById('cs-ended')) return;
  const cnt = document.getElementById('cs-count'); if (cnt) (cnt as HTMLElement).style.display = 'none';
  card.querySelectorAll('.cs-prog, .cs-tiers, .cs-badges, .cs-connect, .cs-founder-img, .cs-perks, .cs-ref, .cs-tag').forEach((el) => { (el as HTMLElement).style.display = 'none'; });
  const info = ENDED[(csLang || 'en').slice(0, 2)] || ENDED.en;
  const block = document.createElement('div');
  block.id = 'cs-ended';
  block.innerHTML = '<div style="font-size:22px;font-weight:900;color:#ffd166;text-align:center;margin:14px 8px 10px;line-height:1.3">' + esc(info.t) + '</div>'
    + '<div style="font-size:14px;color:#e8eefc;text-align:center;line-height:1.55;opacity:.92;padding:0 6px">' + esc(info.d) + '</div>'
    + '<img src="' + asset('assets/medals/founder.png') + '" alt="" style="display:block;width:104px;margin:18px auto 6px" />';
  const soon = document.getElementById('cs-soon');
  if (soon && soon.parentNode) soon.parentNode.insertBefore(block, soon.nextSibling); else card.appendChild(block);
}
function startCountdown(endAt: number, t: (k: string) => string): void {
  const el = document.getElementById('cs-count'); if (!el) return;
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
  const tick = () => {
    const left = endAt - Math.floor(Date.now() / 1000);
    if (left <= 0) { if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; } showEnded(); return; }
    const d = Math.floor(left / 86400), h = Math.floor((left % 86400) / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
    el.innerHTML = `<span class="cs-c-lbl">${esc(t('ends'))}</span>` +
      `<span class="cs-c-nums"><b>${d}</b>${t('d')} <b>${h}</b>${t('h')} <b>${m}</b>${t('m')} <b>${s}</b>${t('s')}</span>`;
  };
  tick();
  countdownTimer = window.setInterval(tick, 1000);
}

async function fetchState(): Promise<State | null> {
  try { const r = await fetch(`${API_BASE}/api/survivors/presale`); return await r.json(); } catch { return null; }
}
async function fetchMe(myId: string, t: (k: string) => string): Promise<void> {
  try {
    const r = await fetch(`${API_BASE}/api/survivors/presale/me?tgid=${encodeURIComponent(myId)}`);
    const me = await r.json();
    ownedTiers = (me.badges as number[]) || [];
    if (lastState) buildTiers(lastState); // reflect owned tiers as "Owned"
    const badges = document.getElementById('cs-badges');
    if (badges) badges.innerHTML = (me.badges || []).length
      ? `<span class="cs-b-t">${esc(t('yours'))}:</span> ` + (me.badges as number[]).map((b) => `<img class="cs-b-img" src="${medalSrc(b)}" alt="" title="${b} GRAM">`).join('')
      : '';
    const rs = document.getElementById('cs-ref-stats');
    if (rs) rs.textContent = `${me.referrals || 0} ${t('invited')} · ${t('earned')} ${fmt(me.refReward || 0)} GRAM`;
    const pw = document.getElementById('cs-payout-cur');
    if (pw && me.payoutWallet) pw.textContent = '💳 ' + String(me.payoutWallet).slice(0, 6) + '…' + String(me.payoutWallet).slice(-4);
  } catch { /* ignore */ }
}

function setOverlayHidden(hidden: boolean): void {
  const ov = document.getElementById('cs-overlay');
  if (ov) ov.style.visibility = hidden ? 'hidden' : 'visible';
}

function fmt(n: number): string {
  n = Number(n) || 0;
  if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'K';
  return String(Math.round(n * 100) / 100);
}
function esc(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function injectStyles(): void {
  const css = `
  #cs-overlay{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;overflow-y:auto;font-family:system-ui,-apple-system,sans-serif;}
  #cs-overlay .cs-scrim{position:absolute;inset:0;background:linear-gradient(180deg,rgba(6,10,24,.42),rgba(6,10,24,.10) 42%,rgba(6,10,24,.5));}
  #cs-overlay .cs-card{position:relative;z-index:1;width:min(440px,94vw);max-height:96vh;overflow-y:auto;background:linear-gradient(180deg,rgba(20,28,54,.52),rgba(10,15,32,.6));backdrop-filter:blur(11px) saturate(1.2);-webkit-backdrop-filter:blur(11px) saturate(1.2);border:1px solid rgba(255,209,102,.45);border-radius:24px;padding:20px 18px 18px;box-shadow:0 26px 80px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.14),0 0 0 1px rgba(0,0,0,.25);text-align:center;color:#fff;text-shadow:0 1px 4px rgba(0,0,0,.9);}
  #cs-overlay .cs-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;}
  #cs-overlay .cs-lang{background:rgba(10,16,34,.6);color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:8px;font-size:12px;padding:4px 6px;cursor:pointer;}
  #cs-overlay .cs-games{border-top:1px solid rgba(255,255,255,.1);padding-top:12px;margin-top:14px;}
  #cs-overlay .cs-games-t{font-size:12px;opacity:.7;margin-bottom:8px;text-transform:uppercase;letter-spacing:.5px;}
  #cs-overlay .cs-games-row{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;}
  #cs-overlay .cs-game{flex:1 1 130px;text-decoration:none;color:#fff;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:10px 8px;font-size:14px;font-weight:700;}
  #cs-overlay .cs-game:active{transform:translateY(1px);}
  /* ── motion / polish ── */
  @keyframes cs-in{from{opacity:0;transform:translateY(16px) scale(.98)}to{opacity:1;transform:none}}
  @keyframes cs-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
  @keyframes cs-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
  @keyframes cs-shine{0%{background-position:-160% 0}100%{background-position:260% 0}}
  @keyframes cs-glow{0%,100%{box-shadow:0 0 0 rgba(96,165,250,0)}50%{box-shadow:0 0 22px 3px rgba(96,165,250,.5)}}
  #cs-overlay .cs-card{animation:cs-in .5s cubic-bezier(.2,.8,.2,1) both;}
  #cs-overlay .cs-scrim{animation:cs-in .6s ease both;}
  #cs-overlay .cs-soon{transition:opacity .35s ease;}
  #cs-overlay .cs-tier-badge{animation:cs-bob 4.5s ease-in-out infinite;}
  #cs-overlay .cs-tier:nth-child(2) .cs-tier-badge{animation-delay:.5s}
  #cs-overlay .cs-tier:nth-child(3) .cs-tier-badge{animation-delay:1s}
  #cs-overlay .cs-tier:nth-child(4) .cs-tier-badge{animation-delay:1.5s}
  #cs-overlay .cs-tier:nth-child(5) .cs-tier-badge{animation-delay:2s}
  #cs-overlay .cs-tier-badge img{transition:transform .16s ease, filter .16s ease;}
  #cs-overlay .cs-tier:hover .cs-tier-badge img{transform:scale(1.14) rotate(-3deg);filter:drop-shadow(0 0 13px rgba(255,209,102,.9));}
  #cs-overlay .cs-tier--owned{cursor:default;border-color:rgba(34,197,94,.65)!important;background:linear-gradient(180deg,rgba(34,197,94,.16),rgba(255,255,255,.03))!important;box-shadow:0 0 16px rgba(34,197,94,.25);}
  #cs-overlay .cs-tier--owned .cs-tier-cta{color:#053018;background:#22c55e;border-color:#22c55e;}
  #cs-overlay .cs-tier--owned .cs-tier-badge{animation:none;}
  #cs-overlay .cs-tier--owned:hover .cs-tier-badge img{transform:none;filter:none;}
  #cs-overlay .cs-founder-img{animation:cs-float 4s ease-in-out infinite;}
  #cs-overlay .cs-connect{width:fit-content;margin-left:auto;margin-right:auto;border-radius:14px;animation:cs-glow 2.8s ease-in-out infinite;}
  #cs-overlay .cs-prog-fill{background-image:linear-gradient(90deg,#4ade80,#a3e635,#4ade80);background-size:200% 100%;animation:cs-shine 2.2s linear infinite;}
  @media (prefers-reduced-motion: reduce){#cs-overlay *{animation:none!important;transition:none!important;}}
  #cs-overlay .cs-mute{position:fixed;top:calc(env(safe-area-inset-top,8px) + 8px);left:12px;z-index:3;width:46px;height:46px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(10,16,34,.6);backdrop-filter:blur(4px);color:#fff;font-size:20px;line-height:1;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.45);}
  #cs-overlay .cs-mute:active{transform:translateY(1px);}
  #cs-overlay .cs-logo{display:flex;align-items:center;justify-content:center;gap:8px;font-size:15px;font-weight:800;letter-spacing:.5px;color:#ffd166;}
  #cs-overlay .cs-logo span{color:#fff;}
  #cs-overlay .cs-soon{margin:14px 0 8px;font-size:42px;font-weight:900;line-height:1.02;letter-spacing:.5px;background:linear-gradient(90deg,#ffe08a,#ff9f43,#ffe08a);-webkit-background-clip:text;background-clip:text;color:transparent;min-height:46px;filter:drop-shadow(0 2px 12px rgba(255,159,67,.5));}
  #cs-overlay .cs-tag{font-size:13px;opacity:.88;line-height:1.45;margin-bottom:16px;}
  #cs-overlay .cs-count{margin:6px 0 16px;font-size:13px;}
  #cs-overlay .cs-c-lbl{display:block;opacity:.7;font-size:10px;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:8px;}
  #cs-overlay .cs-c-nums{display:inline-flex;gap:4px;align-items:baseline;}
  #cs-overlay .cs-c-nums b{display:inline-block;min-width:30px;font-size:22px;font-weight:800;color:#fff;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.16);border-radius:9px;padding:5px 6px;font-variant-numeric:tabular-nums;box-shadow:inset 0 1px 2px rgba(255,255,255,.1);}
  #cs-overlay .cs-prog{margin:10px 0 16px;}
  #cs-overlay .cs-prog-bar{height:14px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);border-radius:99px;overflow:hidden;box-shadow:inset 0 1px 3px rgba(0,0,0,.45);}
  #cs-overlay .cs-prog-fill{height:100%;width:0;background:linear-gradient(90deg,#4ade80,#a3e635);transition:width .6s ease;box-shadow:0 0 10px rgba(163,230,53,.5);}
  #cs-overlay .cs-prog-meta{display:flex;justify-content:space-between;font-size:12px;opacity:.92;margin-top:8px;font-weight:600;}
  #cs-overlay .cs-tiers{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin:8px 0;}
  #cs-overlay .cs-tier{flex:1 1 84px;min-width:80px;max-width:118px;background:linear-gradient(180deg,rgba(255,255,255,.09),rgba(255,255,255,.03));border:1px solid rgba(255,209,102,.28);border-radius:16px;padding:12px 6px 10px;color:#fff;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:5px;transition:transform .14s,border-color .14s,box-shadow .14s,background .14s;}
  #cs-overlay .cs-tier:not(.cs-tier--owned):hover{transform:translateY(-3px);border-color:#ffd166;box-shadow:0 10px 22px rgba(0,0,0,.45),0 0 18px rgba(255,209,102,.3);background:linear-gradient(180deg,rgba(255,209,102,.18),rgba(255,255,255,.04));}
  #cs-overlay .cs-tier:active{transform:translateY(1px);}
  #cs-overlay .cs-tier:hover{border-color:#ffd166;background:rgba(255,209,102,.1);}
  #cs-overlay .cs-tier-badge{width:64px;height:64px;display:flex;align-items:center;justify-content:center;position:relative;}
  #cs-overlay .cs-owned-chk{position:absolute;top:-3px;right:-3px;width:23px;height:23px;border-radius:50%;background:#22c55e;color:#fff;font-size:13px;font-weight:900;display:flex;align-items:center;justify-content:center;border:2px solid rgba(10,16,34,.92);box-shadow:0 2px 7px rgba(0,0,0,.55);}
  #cs-overlay .cs-tier-badge img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 2px 6px rgba(0,0,0,.55));}
  #cs-overlay .cs-game-ic{width:24px;height:24px;object-fit:contain;vertical-align:middle;margin-right:5px;}
  #cs-overlay .cs-founder-img{width:78px;height:78px;object-fit:contain;display:block;margin:4px auto 8px;filter:drop-shadow(0 3px 9px rgba(0,0,0,.55));}
  #cs-overlay .cs-b-img{width:28px;height:28px;object-fit:contain;vertical-align:middle;margin:0 3px;filter:drop-shadow(0 1px 3px rgba(0,0,0,.5));}
  #cs-overlay .cs-tier-amt{font-size:15px;font-weight:800;color:#ffe08a;}
  #cs-overlay .cs-tier-chest{width:66px;height:66px;object-fit:contain;filter:drop-shadow(0 4px 7px rgba(0,0,0,.55));}
  #cs-overlay .cs-tier-nm{display:block;font-size:13px;font-weight:800;color:#fff;margin:2px 0 1px;}
  #cs-overlay .cs-tier-rw{display:flex;flex-direction:column;gap:2px;margin:5px 2px 7px;}
  #cs-overlay .cs-rw-i{font-size:11px;line-height:1.3;color:#cdd6ea;text-align:left;position:relative;padding-left:11px;}
  #cs-overlay .cs-rw-i::before{content:'•';position:absolute;left:2px;color:#ffcf6b;}
  #cs-overlay .cs-tier-cta{font-size:10px;text-transform:uppercase;letter-spacing:.6px;font-weight:700;color:#dfe7ff;background:rgba(96,165,250,.2);border:1px solid rgba(96,165,250,.45);border-radius:99px;padding:3px 10px;}
  #cs-overlay .cs-badges{font-size:13px;margin:8px 0;color:#ffe9b0;min-height:16px;}
  #cs-overlay .cs-badges .cs-b-t{opacity:.6;}
  #cs-overlay .cs-connect{display:flex;justify-content:center;margin:12px 0 8px;}
  #cs-overlay .cs-perks{font-size:11px;opacity:.6;margin-bottom:14px;}
  #cs-overlay .cs-ref{border-top:1px solid rgba(255,255,255,.1);padding-top:14px;margin-top:4px;text-align:${'start'};}
  #cs-overlay .cs-ref-t{font-size:14px;font-weight:800;color:#ffd166;}
  #cs-overlay .cs-ref-d{font-size:12px;opacity:.8;margin:4px 0 8px;line-height:1.4;}
  #cs-overlay .cs-ref-row{display:flex;gap:6px;}
  #cs-overlay .cs-ref-input{flex:1;min-width:0;background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.14);border-radius:10px;color:#cfe;font-size:12px;padding:9px 10px;}
  #cs-overlay .cs-ref-copy{white-space:nowrap;background:linear-gradient(90deg,#3b82f6,#7c5cff);border:0;color:#fff;font-weight:700;font-size:12px;padding:9px 14px;border-radius:10px;cursor:pointer;}
  #cs-overlay .cs-ref-stats{font-size:11px;opacity:.75;margin-top:8px;}
  `;
  const style = document.createElement('style');
  style.id = 'cs-styles';
  style.textContent = css;
  document.head.appendChild(style);
}
