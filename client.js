window.__ModuleLoader__.load({
  id: '@ahmed-khaled-z/zadloop-quota',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useSyncExternalStore } = React;
    const ReactDOM = require('react-dom');

    const NS = 'local.quotaTracker';
    const PANEL_ID = 'local-quota-tracker';
    const STYLE_ID = 'local-quota-tracker-style';
    // Browser-relative, so the request follows the page's base path and cookie.
    const ROUTE = 'quota-tracker/usage';
    const POLL_MS = 5 * 60 * 1000;

    const en = {
      panel: 'Quota',
      heading: 'Provider quota',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      updated: 'Updated {time}',
      loading: 'Reading quota from your providers…',
      loadFailed: 'Could not reach the quota service: {reason}',
      none: 'No linked provider was found. Sign in to a provider or add an API key in Settings → Providers.',
      authOauth: 'Subscription',
      authKey: 'API key',
      limitReached: 'Limit reached',
      used: '{percent}% used',
      resetsIn: 'Resets in {duration} · {time}',
      resetsUnknown: 'Reset time not reported',
      w_five_hour: '5-hour window',
      w_seven_day: 'Weekly',
      w_seven_day_opus: 'Weekly · Opus',
      w_seven_day_sonnet: 'Weekly · Sonnet',
      w_seven_day_oauth_apps: 'Weekly · apps',
      w_primary: 'Short window',
      w_secondary: 'Long window',
      w_credit: 'Key credit',
      w_hours: '{n}-hour window',
      w_days: '{n}-day window',
      w_weekly: 'Weekly',
      b_extraUsage: 'Extra usage: {used} of {limit}',
      b_extraUsageNoLimit: 'Extra usage: {used}',
      b_credits: 'Credits: {remaining}',
      b_creditsUnlimited: 'Credits: unlimited',
      b_keyUsage: 'Used {used}',
      b_keyLimit: '{remaining} left of {limit}',
      b_balance: 'Balance: {remaining}',
      s_unsupported: 'This provider offers no endpoint for reading quota.',
      s_expired: 'The sign-in token has expired. Send one message with this provider to renew it, then refresh.',
      s_unauthorized: 'The provider rejected the credential.',
      s_forbidden: 'The provider refused the quota request.',
      s_rateLimited: 'The provider is rate-limiting quota reads; try again shortly.',
      s_timeout: 'The provider did not answer in time.',
      s_network: 'Network error.',
      s_http: 'The provider answered with an error.',
      n_noQuotaApi: 'The key works, but this provider does not expose remaining credit to an inference key.',
      n_keyBlocked: 'This key or its team is blocked.',
      n_xaiNoUsage: 'xAI no longer reports weekly usage for this account, so there is nothing to show.',
      d: 'd', hr: 'h', min: 'm',
      now: 'now',
      remaining: '{percent}% left',
      left: 'Left',
      lowest: 'Lowest left {percent}%',
      notStarted: 'Not started yet; the window starts with your first request',
      openHint: 'Click to open the quota page',
      moreSection: 'Provider quota',
      na: 'N/A',
      err: 'Error',
    };
    const ar = {
      panel: 'الكوته',
      heading: 'كوته المزودين',
      refresh: 'تحديث',
      refreshing: 'جارٍ التحديث…',
      updated: 'آخر تحديث {time}',
      loading: 'جارٍ قراءة الكوته من المزودين…',
      loadFailed: 'تعذّر الوصول إلى خدمة الكوته: {reason}',
      none: 'لا يوجد مزود مربوط. سجّل الدخول إلى مزود أو أضف مفتاح API من الإعدادات ← المزودون.',
      authOauth: 'اشتراك',
      authKey: 'مفتاح API',
      limitReached: 'تم بلوغ الحد',
      used: 'مستخدم {percent}%',
      resetsIn: 'يتجدد بعد {duration} · {time}',
      resetsUnknown: 'وقت التجديد غير معروف',
      w_five_hour: 'نافذة 5 ساعات',
      w_seven_day: 'أسبوعي',
      w_seven_day_opus: 'أسبوعي · Opus',
      w_seven_day_sonnet: 'أسبوعي · Sonnet',
      w_seven_day_oauth_apps: 'أسبوعي · التطبيقات',
      w_primary: 'النافذة القصيرة',
      w_secondary: 'النافذة الطويلة',
      w_credit: 'رصيد المفتاح',
      w_hours: 'نافذة {n} ساعات',
      w_days: 'نافذة {n} أيام',
      w_weekly: 'أسبوعي',
      b_extraUsage: 'الاستخدام الإضافي: {used} من {limit}',
      b_extraUsageNoLimit: 'الاستخدام الإضافي: {used}',
      b_credits: 'الرصيد: {remaining}',
      b_creditsUnlimited: 'الرصيد: غير محدود',
      b_keyUsage: 'المستخدم {used}',
      b_keyLimit: 'المتبقي {remaining} من {limit}',
      b_balance: 'الرصيد: {remaining}',
      s_unsupported: 'هذا المزود لا يوفّر واجهة لقراءة الكوته.',
      s_expired: 'انتهت صلاحية رمز الدخول. أرسل رسالة واحدة بهذا المزود لتجديده ثم اضغط تحديث.',
      s_unauthorized: 'رفض المزود بيانات الدخول.',
      s_forbidden: 'رفض المزود طلب قراءة الكوته.',
      s_rateLimited: 'المزود يحدّ من طلبات القراءة الآن؛ حاول بعد قليل.',
      s_timeout: 'لم يرد المزود في الوقت المحدد.',
      s_network: 'خطأ في الشبكة.',
      s_http: 'ردّ المزود بخطأ.',
      n_noQuotaApi: 'المفتاح يعمل، لكن هذا المزود لا يتيح قراءة الرصيد المتبقي بمفتاح الاستدلال.',
      n_keyBlocked: 'هذا المفتاح أو فريقه محظور.',
      n_xaiNoUsage: 'xAI لم يعد يرسل نسبة الاستهلاك الأسبوعي لهذا الحساب، فلا يوجد ما يُعرض.',
      d: 'ي', hr: 'س', min: 'د',
      now: 'الآن',
      remaining: 'متبقي {percent}%',
      left: 'المتبقي',
      lowest: 'أقل متبقي {percent}%',
      notStarted: 'لم يبدأ بعد؛ النافذة تبدأ مع أول طلب',
      openHint: 'اضغط لفتح صفحة الكوته',
      moreSection: 'كوته المزودين',
      na: 'غير متاح',
      err: 'خطأ',
    };

    const CSS = `
.lqt-page{width:100%;min-width:0;height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-size:14px;line-height:1.6}
.lqt-head{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:28px clamp(24px,4vw,48px) 16px}
[data-platform=darwin] .lqt-head{padding-top:calc(28px + var(--dsh-frame-top-clearance,0px))}
.lqt-head h1{margin:0;font-size:20px;font-weight:500;line-height:28px}
.lqt-sub{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.lqt-btn{height:32px;padding:0 14px;border:.5px solid var(--dsw-alias-border-l2);border-radius:16px;cursor:pointer;font:inherit;font-size:13px;line-height:20px;white-space:nowrap;background:transparent;color:var(--dsw-alias-label-primary)}
.lqt-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-1)}
.lqt-btn:disabled{opacity:.55;cursor:default}
.lqt-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.lqt-body{flex:1;min-height:0;overflow:auto;padding:0 clamp(24px,4vw,48px) 32px}
.lqt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px;align-items:start}
.lqt-card{border:.5px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-layer-1);padding:16px 18px;display:flex;flex-direction:column;gap:14px;min-width:0}
.lqt-card-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
.lqt-name{font-size:15px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lqt-badges{display:flex;gap:6px;flex:none;flex-wrap:wrap;justify-content:flex-end}
.lqt-badge{font-size:11px;line-height:18px;padding:0 8px;border-radius:9px;border:.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.lqt-badge[data-tone=error]{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.lqt-win{display:flex;flex-direction:column;gap:6px}
.lqt-win-top{display:flex;justify-content:space-between;gap:8px;font-size:13px}
.lqt-win-pct{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.lqt-bar{height:6px;border-radius:3px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.lqt-fill{height:100%;border-radius:3px;background:var(--dsw-alias-brand-primary);transition:width .4s ease}
.lqt-reset{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.lqt-line{font-size:13px;color:var(--dsw-alias-label-secondary)}
.lqt-msg{font-size:13px;color:var(--dsw-alias-label-secondary)}
.lqt-msg[data-tone=error]{color:var(--dsw-alias-state-error-primary)}
.lqt-detail{display:block;font-size:12px;opacity:.8;word-break:break-word}
.lqt-empty{color:var(--dsw-alias-label-secondary);padding:24px 0}
.lqt-strip{display:grid;grid-template-columns:repeat(var(--lqt-cols,4),minmax(0,1fr));column-gap:4px;row-gap:10px;align-items:start;flex:1 1 auto;width:100%;min-width:0;min-height:58px;padding:4px 0;box-sizing:border-box;color:var(--dsw-alias-label-primary)}
.lqt-prov{display:flex;flex-direction:column;align-items:center;gap:3px;min-width:0}
.lqt-prov-icon{display:block;color:var(--dsw-alias-label-primary);opacity:.9}
.lqt-prov-name{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.lqt-prov-bar{width:80%;height:3px;border-radius:2px;background:var(--dsw-alias-border-l2);overflow:hidden}
.lqt-prov-bar[hidden]{display:block;visibility:hidden}
.lqt-prov-bar>span{display:block;height:100%;border-radius:2px;background:var(--dsw-alias-state-success-primary)}
.lqt-rail{display:flex;flex-direction:column;align-items:center;gap:6px;padding:2px 0}
.lqt-rail .lqt-prov{gap:2px}
.lqt-rail .lqt-prov-bar{width:20px}
.lqt-glyph-empty{display:flex;align-items:center;justify-content:center;min-height:58px}
button:has(.lqt-strip) > span:has(.lqt-strip){flex:1 1 auto;min-width:0;align-self:stretch}
button:has(.lqt-strip) > span:not(:has(.lqt-strip)){display:none}
.lqt-gauge-text{font-size:9px;font-weight:600;fill:currentColor;font-variant-numeric:tabular-nums}
.lqt-gauge-arc{stroke:var(--dsw-alias-brand-primary);transition:stroke-dasharray .4s ease}
.lqt-gauge-arc[data-tone=warn]{stroke:var(--dsw-alias-state-warn-primary)}
.lqt-gauge-arc[data-tone=error]{stroke:var(--dsw-alias-state-error-primary)}
.lqt-gauge-track{stroke:var(--dsw-alias-border-l2)}
.lqt-hover{position:fixed;z-index:1200;box-sizing:border-box;width:380px;max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);overflow:auto;padding:14px 16px;border-radius:14px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-prominent,0 8px 28px rgba(0,0,0,.18));font-size:13px;line-height:1.5;display:flex;flex-direction:column;gap:12px}
.lqt-hover-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.lqt-hover-title{font-weight:500;font-size:14px}
.lqt-hover-prov{display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:.5px solid var(--dsw-alias-border-l1)}
.lqt-hover-prov:first-of-type{border-top:0;padding-top:0}
.lqt-hover .lqt-win{gap:4px}
.lqt-hover .lqt-name{font-size:13px}
.lqt-hint{font-size:11px;color:var(--dsw-alias-label-secondary)}
`;

    function QuotaIcon({ size = 18 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, style: { display: 'block' },
      },
      h('path', { d: 'M4.5 16.5a8 8 0 1 1 15 0' }),
      h('path', { d: 'M12 12.5l3.5-3.5' }),
      h('circle', { cx: 12, cy: 13, r: 1.2 }),
      h('path', { d: 'M4 19.5h16' }));
    }

    function lang() {
      return document.documentElement.lang || undefined;
    }

    function formatClock(ms) {
      try {
        const d = new Date(ms);
        const sameDay = new Date().toDateString() === d.toDateString();
        return new Intl.DateTimeFormat(lang(), sameDay
          ? { hour: 'numeric', minute: '2-digit' }
          : { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(d);
      } catch (_error) {
        return '';
      }
    }

    function formatDuration(ms, t) {
      if (ms <= 0) return t('now');
      const total = Math.round(ms / 60000);
      const days = Math.floor(total / 1440);
      const hours = Math.floor((total % 1440) / 60);
      const minutes = total % 60;
      const parts = [];
      if (days) parts.push(`${days}${t('d')}`);
      if (hours) parts.push(`${hours}${t('hr')}`);
      if (!days && (minutes || parts.length === 0)) parts.push(`${minutes}${t('min')}`);
      return parts.join(' ');
    }

    function formatMoney(value, currency) {
      if (typeof value !== 'number') return '—';
      try {
        if (currency) return new Intl.NumberFormat(lang(), { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
      } catch (_error) { /* unknown currency code */ }
      return new Intl.NumberFormat(lang(), { maximumFractionDigits: 2 }).format(value);
    }

    function windowLabel(w, t) {
      const fixed = { five_hour: 1, seven_day: 1, seven_day_opus: 1, seven_day_sonnet: 1, seven_day_oauth_apps: 1, credit: 1 };
      if (fixed[w.key]) return t('w_' + w.key);
      let prefix = '';
      let key = w.key;
      if (key.startsWith('extra:')) {
        const parts = key.split(':');
        prefix = parts[1] + ' · ';
        key = parts[2];
      }
      if (typeof w.seconds === 'number' && w.seconds > 0) {
        const hours = w.seconds / 3600;
        if (Math.abs(hours - 168) < 1) return prefix + t('w_weekly');
        if (hours < 48) return prefix + t('w_hours', { n: Math.round(hours) });
        return prefix + t('w_days', { n: Math.round(hours / 24) });
      }
      if (key === 'primary' || key === 'secondary') return prefix + t('w_' + key);
      return prefix + w.key;
    }

    function balanceLine(b, t) {
      switch (b.key) {
        case 'extraUsage':
          return b.limit === undefined
            ? t('b_extraUsageNoLimit', { used: formatMoney(b.used, b.currency) })
            : t('b_extraUsage', { used: formatMoney(b.used, b.currency), limit: formatMoney(b.limit, b.currency) });
        case 'credits':
          return b.unlimited ? t('b_creditsUnlimited') : t('b_credits', { remaining: formatMoney(b.remaining) });
        case 'keyUsage':
          return typeof b.limit === 'number'
            ? `${t('b_keyUsage', { used: formatMoney(b.used, b.currency) })} · ${t('b_keyLimit', { remaining: formatMoney(b.remaining, b.currency), limit: formatMoney(b.limit, b.currency) })}`
            : t('b_keyUsage', { used: formatMoney(b.used, b.currency) });
        case 'balance':
          return t('b_balance', { remaining: formatMoney(b.remaining, b.currency) });
        default:
          return null;
      }
    }

    function tone(percent) {
      if (percent >= 90) return 'error';
      if (percent >= 70) return 'warn';
      return 'ok';
    }

    /**
     * Bar colour from what is left: a continuous hue from red (nothing left, 0°)
     * through amber and yellow to green (all left, 130°).
     */
    function quotaColor(usedPercent) {
      const left = Math.max(0, Math.min(100, 100 - usedPercent));
      return `hsl(${Math.round(left * 1.3)} 72% 47%)`;
    }

    function WindowRow({ w, t, now }) {
      // Bars and text show what is left, the same reading as the sidebar widget.
      const left = Math.max(0, Math.min(100, 100 - w.usedPercent));
      const shown = Math.round(left * 10) / 10;
      return h('div', { className: 'lqt-win' },
        h('div', { className: 'lqt-win-top' },
          h('span', null, windowLabel(w, t)),
          h('span', { className: 'lqt-win-pct' }, t('remaining', { percent: shown }))),
        h('div', {
          className: 'lqt-bar', role: 'progressbar',
          'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(left),
          'aria-label': windowLabel(w, t),
        }, h('div', { className: 'lqt-fill', style: { width: `${left}%`, background: quotaColor(w.usedPercent) } })),
        h('div', { className: 'lqt-reset' }, typeof w.resetsAt === 'number'
          ? t('resetsIn', { duration: formatDuration(w.resetsAt - now, t), time: formatClock(w.resetsAt) })
          : w.usedPercent === 0 ? t('notStarted') : t('resetsUnknown')));
    }

    function ProviderCard({ p, t, now }) {
      const badges = [];
      if (p.plan) badges.push(h('span', { key: 'plan', className: 'lqt-badge' }, p.plan));
      if (p.auth) badges.push(h('span', { key: 'auth', className: 'lqt-badge' }, p.auth === 'oauth' ? t('authOauth') : t('authKey')));
      if (p.limitReached) badges.push(h('span', { key: 'lim', className: 'lqt-badge', 'data-tone': 'error' }, t('limitReached')));

      let body;
      if (p.status === 'ok') {
        const windows = (p.windows || []).map((w) => h(WindowRow, { key: w.key, w, t, now }));
        const balances = (p.balances || []).map((b, i) => {
          const line = balanceLine(b, t);
          return line ? h('div', { key: 'b' + i, className: 'lqt-line' }, line) : null;
        });
        const note = p.note ? h('div', { key: 'note', className: 'lqt-msg' }, t('n_' + p.note)) : null;
        body = [...windows, ...balances, note];
      } else {
        const isError = p.status !== 'unsupported';
        body = h('div', { className: 'lqt-msg', 'data-tone': isError ? 'error' : undefined },
          t('s_' + (p.status === 'unsupported' ? 'unsupported' : p.code || 'http')),
          p.message ? h('span', { className: 'lqt-detail' }, p.message) : null);
      }
      return h('article', { className: 'lqt-card', 'aria-label': p.name },
        h('div', { className: 'lqt-card-head' },
          h('span', { className: 'lqt-name', title: p.name }, shortName(p)),
          h('span', { className: 'lqt-badges' }, badges)),
        body);
    }

    /**
     * One shared quota reader for the page, the sidebar gauge, its hover card and
     * the More menu: a single fetch serves all of them, and polling runs only while
     * at least one view is mounted.
     */
    function createQuotaStore() {
      const listeners = new Set();
      let state = { data: null, error: null, busy: false, at: 0 };
      let holders = 0;
      let timer = 0;
      let running = null;
      const emit = () => { for (const fn of listeners) fn(); };
      const set = (patch) => { state = { ...state, ...patch }; emit(); };
      // Returning to the window re-reads (names and quota; the Host's one-minute cache bounds provider calls).
      const onFocus = () => { if (document.visibilityState !== 'hidden') load(false); };
      async function load(force) {
        if (running && !force) return running;
        set({ busy: true });
        running = (async () => {
          try {
            const response = await fetch(ROUTE + (force ? '?force=1' : ''), {
              credentials: 'same-origin',
              headers: { accept: 'application/json' },
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            set({ data, error: null, busy: false, at: Date.now() });
          } catch (error) {
            set({ error: String((error && error.message) || error), busy: false, at: Date.now() });
          } finally {
            running = null;
          }
        })();
        return running;
      }
      return {
        getSnapshot: () => state,
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        load,
        retain() {
          holders += 1;
          if (holders === 1) {
            if (Date.now() - state.at > 60000) load(false);
            timer = window.setInterval(() => load(false), POLL_MS);
            window.addEventListener('focus', onFocus);
            document.addEventListener('visibilitychange', onFocus);
          }
          return () => {
            holders -= 1;
            if (holders === 0) {
              window.clearInterval(timer); timer = 0;
              window.removeEventListener('focus', onFocus);
              document.removeEventListener('visibilitychange', onFocus);
            }
          };
        },
        dispose() {
          window.clearInterval(timer);
          window.removeEventListener('focus', onFocus);
          document.removeEventListener('visibilitychange', onFocus);
          listeners.clear();
        },
      };
    }

    function useQuota(store) {
      const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
      useEffect(() => store.retain(), [store]);
      return snapshot;
    }

    function useNow(ms) {
      const [now, setNow] = useState(() => Date.now());
      useEffect(() => {
        const id = window.setInterval(() => setNow(Date.now()), ms);
        return () => window.clearInterval(id);
      }, [ms]);
      return now;
    }

    /** Highest used percentage of one provider's windows, or undefined without numbers. */
    function peakOf(p) {
      if (!p || p.status !== 'ok') return undefined;
      const values = (p.windows || []).map((w) => w.usedPercent).filter((v) => typeof v === 'number');
      return values.length ? Math.max(...values) : undefined;
    }

    const WINDOW_SECONDS = { five_hour: 18000, seven_day: 604800 };

    /**
     * A provider's plan windows for the compact views: the short and long limits,
     * shortest first, skipping per-model and add-on windows (shown in the details).
     */
    function mainWindows(p) {
      if (!p || p.status !== 'ok') return [];
      const plain = (p.windows || []).filter((w) => typeof w.usedPercent === 'number'
        && !w.key.startsWith('extra:') && !/opus|sonnet|oauth_apps/.test(w.key));
      const pool = plain.length ? plain : (p.windows || []).filter((w) => typeof w.usedPercent === 'number');
      const seconds = (w) => w.seconds ?? WINDOW_SECONDS[w.key] ?? (w.key === 'primary' ? 1 : w.key === 'secondary' ? 2 : 3);
      return [...pool].sort((a, b) => seconds(a) - seconds(b)).slice(0, 2);
    }

    const CATALOG_NAMES = {
      anthropic: 'Claude',
      'openai-codex': 'Codex',
      openai: 'ChatGPT',
      xai: 'Grok',
      openrouter: 'OpenRouter',
      deepseek: 'DeepSeek',
    };

    /** Names the Harness gives a route when the user has not named it. */
    const DEFAULT_NAMES = new Set(['anthropic', 'openai codex', 'openai-codex', 'openai', 'xai', 'openrouter', 'deepseek']);

    /**
     * A name the user chose always wins; only a default name (the route id or the
     * catalog's own label) is replaced by the shorter product name.
     */
    function shortName(p) {
      const name = String(p.name || p.id);
      const isDefault = name === p.id || DEFAULT_NAMES.has(name.trim().toLowerCase());
      if (isDefault && CATALOG_NAMES[p.catalog]) return CATALOG_NAMES[p.catalog];
      return name;
    }

    /** Simple monochrome marks drawn for this plugin, one family per catalog provider. */
    function ProviderLogo({ p, size }) {
      const common = {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
        className: 'lqt-prov-icon', 'aria-hidden': true,
      };
      switch (p.catalog) {
        case 'anthropic': {
          const rays = [];
          for (let i = 0; i < 12; i += 1) {
            const a = (i * Math.PI) / 6;
            const r1 = 2.2;
            const r2 = i % 2 === 0 ? 9.5 : 7.5;
            rays.push(h('path', { key: i, d: `M${12 + r1 * Math.cos(a)} ${12 + r1 * Math.sin(a)}L${12 + r2 * Math.cos(a)} ${12 + r2 * Math.sin(a)}` }));
          }
          return h('svg', common, rays);
        }
        case 'openai-codex':
        case 'openai':
          return h('svg', common,
            [0, 60, 120].map((deg) => h('rect', {
              key: deg, x: 8, y: 3.5, width: 8, height: 17, rx: 4, transform: `rotate(${deg} 12 12)`,
            })));
        case 'xai':
          return h('svg', common, h('circle', { cx: 12, cy: 12, r: 7.5 }), h('path', { d: 'M5 19L19 5' }));
        default:
          return h('svg', common, h('path', { d: 'M4.5 16.5a8 8 0 1 1 15 0' }), h('path', { d: 'M12 12.5l3.5-3.5' }));
      }
    }

    function leftOf(w) {
      return Math.max(0, Math.min(100, Math.round(100 - w.usedPercent)));
    }

    function overallPeak(data) {
      if (!data) return undefined;
      const values = data.providers.map(peakOf).filter((v) => v !== undefined);
      return values.length ? Math.max(...values) : undefined;
    }

    function Gauge({ percent, size }) {
      const stroke = Math.max(3, Math.round(size / 9));
      const r = (size - stroke) / 2;
      const c = 2 * Math.PI * r;
      const has = typeof percent === 'number';
      const pct = has ? Math.max(0, Math.min(100, percent)) : 0;
      return h('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}`, 'aria-hidden': true, style: { display: 'block' } },
        h('circle', { className: 'lqt-gauge-track', cx: size / 2, cy: size / 2, r, fill: 'none', strokeWidth: stroke }),
        has && h('circle', {
          className: 'lqt-gauge-arc', 'data-tone': tone(pct),
          cx: size / 2, cy: size / 2, r, fill: 'none', strokeWidth: stroke, strokeLinecap: 'round',
          strokeDasharray: `${(pct / 100) * c} ${c}`,
          transform: `rotate(-90 ${size / 2} ${size / 2})`,
        }),
        has
          ? h('text', { className: 'lqt-gauge-text', x: '50%', y: '50%', textAnchor: 'middle', dominantBaseline: 'central' }, `${Math.round(pct)}%`)
          : h('g', { transform: `translate(${size / 2 - 9} ${size / 2 - 9})` }, h(QuotaIcon, { size: 18 })));
    }

    function HoverCard({ anchor, store, t, onEnter, onLeave }) {
      const { data, error, busy } = useQuota(store);
      const now = useNow(30000);
      const rect = anchor.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const style = { top: Math.max(12, Math.min(rect.top - 8, vh - 420)) };
      // Open toward the wider side of the window, so the card clears the sidebar in either direction.
      if (rect.left + rect.width / 2 > vw / 2) style.right = Math.max(12, vw - rect.left + 10);
      else style.left = Math.min(vw - 392, rect.right + 10);
      const peak = overallPeak(data);
      let body;
      if (!data) body = h('div', { className: 'lqt-msg' }, error ? t('loadFailed', { reason: error }) : t('loading'));
      else if (data.providers.length === 0) body = h('div', { className: 'lqt-msg' }, t('none'));
      else {
        body = data.providers.map((p) => h('section', { key: p.id, className: 'lqt-hover-prov' },
          h('div', { className: 'lqt-card-head' },
            h('span', { className: 'lqt-name', title: p.name }, shortName(p)),
            h('span', { className: 'lqt-badges' },
              p.plan ? h('span', { className: 'lqt-badge' }, p.plan) : null,
              p.limitReached ? h('span', { className: 'lqt-badge', 'data-tone': 'error' }, t('limitReached')) : null)),
          p.status === 'ok'
            ? [
              ...(p.windows || []).map((w) => h(WindowRow, { key: w.key, w, t, now })),
              ...(p.balances || []).map((b, i) => {
                const line = balanceLine(b, t);
                return line ? h('div', { key: 'b' + i, className: 'lqt-line' }, line) : null;
              }),
              p.note ? h('div', { key: 'note', className: 'lqt-msg' }, t('n_' + p.note)) : null,
            ]
            : h('div', { className: 'lqt-msg', 'data-tone': p.status === 'unsupported' ? undefined : 'error' },
              t('s_' + (p.status === 'unsupported' ? 'unsupported' : p.code || 'http')))));
      }
      return ReactDOM.createPortal(h('div', {
        className: 'lqt-hover', role: 'tooltip', style,
        onMouseEnter: onEnter, onMouseLeave: onLeave,
      },
      h('div', { className: 'lqt-hover-head' },
        h('span', { className: 'lqt-hover-title' }, t('heading')),
        h('span', { className: 'lqt-hint' }, busy ? t('refreshing') : peak !== undefined ? t('lowest', { percent: Math.max(0, Math.round(100 - peak)) }) : '')),
      body,
      h('div', { className: 'lqt-hint' }, data ? `${t('updated', { time: formatClock(data.fetchedAt) })} · ${t('openHint')}` : t('openHint'))),
      document.body);
    }

    /**
     * The sidebar row's glyph: a gauge twice the usual icon size, in a 58px-high box so
     * the row grows to double height, and a hover card with the details.
     */
    function SidebarGlyph({ size, store, useT }) {
      const t = useT();
      const { data } = useQuota(store);
      const ref = useRef(null);
      const [anchor, setAnchor] = useState(null);
      const timers = useRef({ show: 0, hide: 0 });

      useEffect(() => {
        const row = ref.current && ref.current.closest('button');
        if (!row) return undefined;
        const clear = () => { window.clearTimeout(timers.current.show); window.clearTimeout(timers.current.hide); };
        const show = () => {
          clear();
          timers.current.show = window.setTimeout(() => { setAnchor(row); store.load(false); }, 250);
        };
        const hide = () => {
          clear();
          timers.current.hide = window.setTimeout(() => setAnchor(null), 150);
        };
        const now = () => { clear(); setAnchor(null); };
        const onKey = (event) => { if (event.key === 'Escape') now(); };
        row.addEventListener('mouseenter', show);
        row.addEventListener('mouseleave', hide);
        row.addEventListener('focus', show);
        row.addEventListener('blur', now);
        row.addEventListener('click', now);
        row.addEventListener('keydown', onKey);
        return () => {
          clear();
          row.removeEventListener('mouseenter', show);
          row.removeEventListener('mouseleave', hide);
          row.removeEventListener('focus', show);
          row.removeEventListener('blur', now);
          row.removeEventListener('click', now);
          row.removeEventListener('keydown', onKey);
        };
      }, [store]);

      const keep = () => window.clearTimeout(timers.current.hide);
      const leave = () => {
        window.clearTimeout(timers.current.hide);
        timers.current.hide = window.setTimeout(() => setAnchor(null), 150);
      };
      const card = anchor ? h(HoverCard, { anchor, store, t, onEnter: keep, onLeave: leave }) : null;
      const providers = data ? data.providers : [];
      if (providers.length === 0) {
        return h('span', { ref, className: 'lqt-glyph-empty' },
          h(Gauge, { percent: undefined, size: (size || 16) * 2 }), card);
      }
      const wide = (size || 16) < 18;
      // One column per provider: logo, short name, then two bars (5-hour over weekly) of what is left.
      // A provider without readable limits keeps its column with empty bar space.
      const columns = providers.map((p) => {
        // Slot by window length so a weekly-only plan (Grok) fills the weekly bar, not the 5-hour one.
        const windows = mainWindows(p);
        const lengthOf = (w) => w.seconds ?? WINDOW_SECONDS[w.key] ?? (w.key === 'primary' ? 18000 : 604800);
        const short = windows.find((w) => lengthOf(w) < 86400);
        const long = windows.find((w) => lengthOf(w) >= 86400);
        const bar = (w, slot) => h('span', { key: slot, className: 'lqt-prov-bar', hidden: w ? undefined : true },
          w ? h('span', { style: { width: `${leftOf(w)}%`, background: quotaColor(w.usedPercent) } }) : null);
        return h('span', { key: p.id, className: 'lqt-prov' },
          h(ProviderLogo, { p, size: wide ? 18 : 14 }),
          wide ? h('span', { className: 'lqt-prov-name', dir: 'auto', title: shortName(p) }, shortName(p)) : null,
          bar(short, 'short'),
          bar(long, 'long'));
      });
      if (!wide) return h('span', { ref, className: 'lqt-rail' }, columns, card);
      // At most four providers per line; more wrap onto further lines and the row grows with them.
      return h('span', {
        ref, className: 'lqt-strip',
        style: { '--lqt-cols': String(Math.min(4, columns.length)) },
      }, columns, card);
    }

    function QuotaPage({ store, useT }) {
      const t = useT();
      const { data, error, busy } = useQuota(store);
      const now = useNow(30000);
      let content;
      if (!data && (busy || !error)) content = h('div', { className: 'lqt-empty' }, t('loading'));
      else if (!data && error) content = h('div', { className: 'lqt-empty' }, t('loadFailed', { reason: error }));
      else if (data.providers.length === 0) content = h('div', { className: 'lqt-empty' }, t('none'));
      else {
        content = h('div', { className: 'lqt-grid' },
          data.providers.map((p) => h(ProviderCard, { key: p.id, p, t, now })));
      }

      return h('section', { className: 'lqt-page', 'aria-label': t('heading') },
        h('header', { className: 'lqt-head' },
          h('div', null,
            h('h1', null, t('heading')),
            h('div', { className: 'lqt-sub', 'aria-live': 'polite' },
              error && data ? t('loadFailed', { reason: error })
                : data ? t('updated', { time: formatClock(data.fetchedAt) }) : '\u00a0')),
          h('button', {
            type: 'button', className: 'lqt-btn', disabled: busy,
            onClick: () => store.load(true),
          }, busy ? t('refreshing') : t('refresh'))),
        h('div', { className: 'lqt-body' }, content));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en }), 'local-quota-tracker: en');
        ctx.effect(() => ctx.locale.register(NS, 'ar', ar), 'local-quota-tracker: ar');
        const t = ctx.locale.bind(NS);
        const useT = () => {
          useSyncExternalStore(ctx.locale.subscribe.bind(ctx.locale), () => ctx.locale.getSnapshot());
          return t;
        };

        ctx.effect(() => {
          const tag = document.createElement('style');
          tag.id = STYLE_ID;
          tag.dataset.plugin = '@ahmed-khaled-z/zadloop-quota';
          tag.textContent = CSS;
          document.head.appendChild(tag);
          return () => tag.remove();
        }, 'local-quota-tracker: styles');

        const store = createQuotaStore();
        ctx.effect(() => () => store.dispose(), 'local-quota-tracker: quota store');

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ store, useT }),
        }, QuotaPage));

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 21,
          locale: NS,
          label: () => t('panel'),
          inject: () => ({ store, useT }),
        }, SidebarGlyph));
      },
    };
  },
});
