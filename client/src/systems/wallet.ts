// TON-кошелёк Survivors: привязка через TON Connect + пополнение (депозит на пресейл-кошелёк).
// Зачисление баланса на аккаунт — отдельным бэкенд-воркером (позже). Здесь только UI + отправка TON.
import { TonConnectUI } from '@tonconnect/ui';
import { beginCell, Address } from '@ton/core';
import { t } from '../i18n';

const API_BASE = (window as unknown as { SURV_API?: string }).SURV_API || 'https://memberrewards.pro';

export class Wallet {
  private tc: TonConnectUI | null = null;
  private myId: string;
  private uname: string;
  private cachedAddr = '';
  private onChange: (() => void) | null = null;

  constructor(myId: string, uname: string) {
    this.myId = String(myId || '0');
    this.uname = String(uname || '');
    void this.uname;   // ник в подпись перевода не пишем (12.12: без личных данных)
  }

  init(): void {
    try {
      const manifestUrl = new URL('tonconnect-manifest.json', document.baseURI).href;
      this.tc = new TonConnectUI({ manifestUrl, buttonRootId: 'wallet-tc-btn' });
      this.tc.onStatusChange(() => { this.paint(); try { window.dispatchEvent(new Event('surv-wallet')); } catch { /* */ } });   // 03.12.2026: «Мои NFT» следят за кошельком
      this.paint();
    } catch (e) { console.warn('[wallet] tonconnect init failed', e); }
  }

  connected(): boolean { return !!this.tc?.account?.address; }

  // ── CrownPay (владелец, 11.09.2026): голда за TON через токен CROWN — окно «в GRAM / в CROWN»,
  // счёт выставляет mp-сервер через хаб Crown Miner, зачисление после подтверждения сети. ──
  private cpInfo: { enabled: boolean; rate: number; goldPerTon: number } | null = null;
  private mpBase(): string {
    const host = (typeof location !== 'undefined' && location.host) ? location.host : 'test.crownville.online';
    const proto = (typeof location !== 'undefined' && location.protocol === 'http:') ? 'http://' : 'https://';
    const mp = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) || '/mp/';
    return `${proto}${host}${mp.replace(/\/$/, '')}`;
  }
  async crownPayInfo(): Promise<{ enabled: boolean; rate: number; goldPerTon: number }> {
    if (this.cpInfo) return this.cpInfo;
    try {
      const r = await fetch(`${this.mpBase()}/crownpay/info?id=${encodeURIComponent(this.myId)}`);
      const j = await r.json();
      this.cpInfo = { enabled: !!j.enabled, rate: Number(j.rate) || 0, goldPerTon: Number(j.goldPerTon) || 0 };
    } catch { this.cpInfo = { enabled: false, rate: 0, goldPerTon: 0 }; }
    return this.cpInfo;
  }
  // Пополнение ТОЛЬКО в CROWN (задача Олега 23.09.2026: «привяжи пополнение не в Грам, а в CROWN»).
  // Кнопка оплаты в GRAM убрана — впускаем в игру лишь за оплату токеном CROWN.
  private cpPrompt(crown: number, rate: number): Promise<'crown' | null> {
    return new Promise((resolve) => {
      const old = document.getElementById('cp-modal'); if (old) old.remove();
      const el = document.createElement('div'); el.id = 'cp-modal';
      el.style.cssText = 'position:fixed;inset:0;z-index:99990;background:rgba(4,8,16,.78);display:flex;align-items:center;justify-content:center;padding:16px';
      const btn = 'display:block;width:100%;padding:13px 12px;border-radius:12px;border:none;font-weight:800;font-size:15px;margin-bottom:10px;cursor:pointer;';
      el.innerHTML = `<div style="width:min(360px,94vw);background:linear-gradient(180deg,#1c2238,#0f1424);border:1px solid rgba(212,160,23,.55);border-radius:16px;padding:18px;color:#e8ecf7;box-shadow:0 18px 48px rgba(0,0,0,.6);font-family:inherit">
        <div style="font-size:17px;font-weight:800;text-align:center;margin-bottom:6px">👑 Голда за ${crown} CROWN</div>
        <div style="font-size:12.5px;color:#9aa3b8;text-align:center;margin-bottom:14px;line-height:1.4">Оплата токеном CROWN с кошелька. 50% CROWN сжигается.<br>Курс: 1 GRAM = ${rate.toFixed(2)} CROWN</div>
        <button id="cp-crown" style="${btn}background:linear-gradient(180deg,#f2c94c,#c99a12);color:#1b1400">Оплатить ${crown} CROWN</button>
        <button id="cp-cancel" style="${btn}margin-bottom:0;background:rgba(255,255,255,.08);color:#c9d0e0">Отмена</button></div>`;
      document.body.appendChild(el);
      const done = (v: 'crown' | null) => { el.remove(); resolve(v); };
      el.querySelector('#cp-crown')?.addEventListener('click', () => done('crown'));
      el.querySelector('#cp-cancel')?.addEventListener('click', () => done(null));
      el.addEventListener('click', (e) => { if (e.target === el) done(null); });
    });
  }
  private async topupCrownPay(ton: number, cp: { rate: number }): Promise<boolean> {
    const choice = await this.cpPrompt(Math.max(1, Math.round(ton * cp.rate)), cp.rate);
    if (!choice) return false;
    const mp = this.mpBase();
    let q: { ok?: boolean; qid?: string; to?: string; amount?: string; payload?: string; error?: string } = {};
    try {
      const r = await fetch(`${mp}/crownpay/quote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: this.myId, ton, pay: choice, wallet: this.address() }) });
      q = await r.json();
    } catch { q = {}; }
    if (!q || !q.ok || !q.qid || !q.to || !q.amount) { this.toast('Не удалось выставить счёт: ' + ((q && q.error) || 'сеть')); return false; }
    try {
      await this.tc!.sendTransaction({ validUntil: Math.floor(Date.now() / 1000) + 600, messages: [{ address: q.to, amount: q.amount, payload: q.payload }] });
    } catch (e) { console.warn('[wallet] crownpay cancelled', e); return false; }
    this.toast('Оплата отправлена, ждём подтверждения сети…');
    const qid = q.qid; const t0 = Date.now();
    const poll = async () => {
      while (Date.now() - t0 < 6 * 60000) {
        await new Promise((r) => setTimeout(r, 5000));
        try {
          const r = await fetch(`${mp}/crownpay/status?qid=${encodeURIComponent(qid)}`); const st = await r.json();
          if (st && st.paid) { this.toast(`✅ Оплата подтверждена: +${Number(st.gold || 0).toLocaleString('ru-RU')} голды`); window.dispatchEvent(new CustomEvent('surv:crownpay-paid')); return; }
        } catch { /* */ }
      }
      this.toast('Сеть ещё не подтвердила оплату — голда придёт автоматически.');
    };
    void poll();
    return true;
  }

  /** Подписка на изменение статуса кошелька (для панели профиля). */
  setOnChange(cb: () => void): void { this.onChange = cb; }

  /** Человекочитаемый адрес привязанного кошелька (urlSafe, non-bounceable) или ''. */
  address(): string {
    const a = this.tc?.account?.address || '';
    if (!a) return '';
    try { return Address.parse(a).toString({ urlSafe: true, bounceable: false }); } catch { return a; }
  }

  /** Привязать кошелёк — открывает модалку TON Connect. */
  connect(): void { try { this.tc?.openModal(); } catch { /* */ } }

  /** Баланс привязанного TON-кошелька в TON (или null, если нет кошелька/ошибка сети). */
  async balanceTon(): Promise<number | null> {
    const a = this.address();
    if (!a) return null;
    try {
      const r = await fetch(`https://toncenter.com/api/v2/getAddressBalance?address=${encodeURIComponent(a)}`);
      const j = await r.json();
      if (j && j.ok && j.result != null) return Number(j.result) / 1e9;
    } catch { /* сеть недоступна */ }
    return null;
  }

  /**
   * Сумма всех пополнений баланса CS этим игроком (в TON) — считается ончейн:
   * входящие переводы на пресейл-кошелёк с комментом «Buyer <tgid>».
   * Возвращает null, если сеть недоступна и в кэше ничего нет.
   */
  async depositedTon(): Promise<number | null> {
    const address = await this.presaleAddress();
    const id = String(this.myId || '');
    if (!address || !id || id === '0') return null;
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Считаем ТОЛЬКО собственные пополнения игрока — где его id стоит как ПОКУПАТЕЛЬ
    // (сразу после «Buyer [@ник]»), а НЕ как реферал («Ref <id>» в чужих пресейл-
    // покупках по его ссылке). Иначе чужие покупки капали игроку в баланс CS
    // (баг: реально пополнил 0.5, а показывало кратно больше за счёт рефералов).
    const buyerMarker = new RegExp('Buyer\\s+(?:@\\S+\\s+)?' + esc + '(?:\\D|$)');
    let total = 0; let found = false; let lt = ''; let hash = '';
    try {
      for (let page = 0; page < 4; page++) {
        let url = `https://toncenter.com/api/v2/getTransactions?address=${encodeURIComponent(address)}&limit=50&archival=true`;
        if (lt && hash) url += `&lt=${encodeURIComponent(lt)}&hash=${encodeURIComponent(hash)}`;
        const r = await fetch(url);
        const j = await r.json();
        const list = (j && j.ok && Array.isArray(j.result)) ? j.result as Array<{ in_msg?: { message?: string; value?: string }; transaction_id?: { lt?: string; hash?: string } }> : [];
        if (!list.length) break;
        for (const tx of list) {
          const msg = tx?.in_msg?.message || '';
          if (buyerMarker.test(msg)) {
            total += (Number(tx.in_msg?.value) || 0) / 1e9; found = true;
          }
        }
        if (list.length < 50) break;
        const last = list[list.length - 1];
        lt = String(last?.transaction_id?.lt || ''); hash = String(last?.transaction_id?.hash || '');
        if (!lt || !hash) break;
      }
    } catch { return found ? total : null; }
    return total;
  }

  /** Отвязать кошелёк. */
  async disconnect(): Promise<void> { try { await this.tc?.disconnect(); } catch { /* */ } }

  /** Пополнить баланс: депозит `ton` TON на пресейл-кошелёк с машинным комментом. */
  async topup(ton: number): Promise<boolean> {
    if (!this.tc) { this.toast(t('wl.walletNotReady')); return false; }
    if (!this.connected()) { try { this.tc.openModal(); } catch { /* */ } return false; }
    if (!(ton > 0)) return false;
    const cp = await this.crownPayInfo();
    if (cp.enabled) return this.topupCrownPay(ton, cp);   // CrownPay: через CROWN, не прямой депозит
    try {
      const address = await this.presaleAddress();
      if (!address) { this.toast(t('wl.addrNotReady')); return false; }
      const comment = `Crownville Survivors topup. Buyer ${this.myId}. Amount ${ton} GRAM`;
      const body = beginCell().storeUint(0, 32).storeStringTail(comment).endCell();
      const amount = BigInt(Math.round(ton * 1e9)).toString();
      await this.tc.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 600,
        messages: [{ address, amount, payload: body.toBoc().toString('base64') }],
      });
      (window as unknown as { Telegram?: { WebApp?: { HapticFeedback?: { impactOccurred?: (s: string) => void } } } }).Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('medium');
      this.toast(t('wl.sentBalance'));
      return true;
    } catch (e) { console.warn('[wallet] topup cancelled/failed', e); return false; }
  }

  /**
   * Пополнить ВНУТРЕННИЙ (игровой) TON-баланс со своего кошелька: депозит `ton` TON
   * на пресейл-кошелёк с ОТДЕЛЬНЫМ маркером «TON deposit» (не голда-топап, не реферал,
   * не пресейл) — сервер зачтёт ровно эту сумму как внутр. TON. Так исключены ошибочные
   * пополнения (чужие реф-покупки/пакеты пресейла во внутр. TON НЕ капают).
   */
  async topupTonBalance(ton: number): Promise<void> {
    if (!this.tc) { this.toast(t('wl.walletNotReady')); return; }
    if (!this.connected()) { try { this.tc.openModal(); } catch { /* */ } return; }
    if (!(ton > 0)) return;
    try {
      const address = await this.presaleAddress();
      if (!address) { this.toast(t('wl.addrNotReady')); return; }
      const comment = `Crownville Survivors TON deposit. Buyer ${this.myId}. Amount ${ton} GRAM`;
      const body = beginCell().storeUint(0, 32).storeStringTail(comment).endCell();
      const amount = BigInt(Math.round(ton * 1e9)).toString();
      await this.tc.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 600,
        messages: [{ address, amount, payload: body.toBoc().toString('base64') }],
      });
      (window as unknown as { Telegram?: { WebApp?: { HapticFeedback?: { impactOccurred?: (s: string) => void } } } }).Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('medium');
      this.toast(t('wl.sentTon'));
    } catch (e) { console.warn('[wallet] ton topup cancelled/failed', e); }
  }

  /**
   * Разовый платёж 1 TON, открывающий доступ к P2P-рынку голды.
   * Тот же пресейл-кошелёк, но с машинным маркером «P2P unlock» в комменте.
   */
  async unlockP2P(): Promise<void> {
    if (!this.tc) { this.toast(t('wl.walletNotReady')); return; }
    if (!this.connected()) { try { this.tc.openModal(); } catch { /* */ } return; }
    try {
      const address = await this.presaleAddress();
      if (!address) { this.toast(t('wl.addrNotReady')); return; }
      const comment = `Crownville Survivors P2P unlock. Buyer ${this.myId}. Amount 1 GRAM`;
      const body = beginCell().storeUint(0, 32).storeStringTail(comment).endCell();
      const amount = BigInt(1_000_000_000).toString(); // 1 TON
      await this.tc.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 600,
        messages: [{ address, amount, payload: body.toBoc().toString('base64') }],
      });
      (window as unknown as { Telegram?: { WebApp?: { HapticFeedback?: { impactOccurred?: (s: string) => void } } } }).Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('medium');
      this.toast(t('wl.sentP2P'));
    } catch (e) { console.warn('[wallet] p2p unlock cancelled/failed', e); }
  }

  /**
   * Открыт ли этому игроку P2P-рынок: ищем ончейн входящий платёж
   * пресейл-кошелька с маркером «P2P unlock» и его id как покупателя.
   */
  async p2pUnlocked(): Promise<boolean> {
    const address = await this.presaleAddress();
    const id = String(this.myId || '');
    if (!address || !id || id === '0') return false;
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const marker = new RegExp('P2P unlock\\..*Buyer\\s+(?:@\\S+\\s+)?' + esc + '(?:\\D|$)');
    let lt = ''; let hash = '';
    try {
      for (let page = 0; page < 4; page++) {
        let url = `https://toncenter.com/api/v2/getTransactions?address=${encodeURIComponent(address)}&limit=50&archival=true`;
        if (lt && hash) url += `&lt=${encodeURIComponent(lt)}&hash=${encodeURIComponent(hash)}`;
        const r = await fetch(url);
        const j = await r.json();
        const list = (j && j.ok && Array.isArray(j.result)) ? j.result as Array<{ in_msg?: { message?: string }; transaction_id?: { lt?: string; hash?: string } }> : [];
        if (!list.length) break;
        for (const tx of list) {
          const msg = tx?.in_msg?.message || '';
          if (marker.test(msg)) return true;
        }
        if (list.length < 50) break;
        const last = list[list.length - 1];
        lt = String(last?.transaction_id?.lt || ''); hash = String(last?.transaction_id?.hash || '');
        if (!lt || !hash) break;
      }
    } catch { /* сеть недоступна */ }
    return false;
  }

  private async presaleAddress(): Promise<string> {
    if (this.cachedAddr) return this.cachedAddr;
    try {
      const r = await fetch(`${API_BASE}/api/survivors/presale`);
      const st = await r.json();
      this.cachedAddr = st?.address || (window as unknown as { SURV_ADDR?: string }).SURV_ADDR || '';
    } catch { this.cachedAddr = (window as unknown as { SURV_ADDR?: string }).SURV_ADDR || ''; }
    return this.cachedAddr;
  }

  private paint(): void {
    try { this.onChange?.(); } catch { /* */ }
    const a = this.tc?.account?.address || '';
    let label = t('wl.notLinked');
    if (a) {
      let f = a;
      try { f = Address.parse(a).toString({ urlSafe: true, bounceable: false }); } catch { /* */ }
      label = t('wl.linked', { addr: f.slice(0, 6) + '…' + f.slice(-4) });
    }
    // Один и тот же адрес показываем и в модалке рынка, и в модалке пополнения CS.
    for (const id of ['wallet-addr', 'topup-addr']) {
      const el = document.getElementById(id);
      if (el) el.textContent = label;
    }
  }

  private toast(msg: string): void {
    // Пишем в обе модалки — видна будет только открытая (P2P-рынок / пополнение CS).
    for (const id of ['wallet-note', 'topup-note']) {
      const el = document.getElementById(id);
      if (el) el.textContent = msg;
    }
  }
}
