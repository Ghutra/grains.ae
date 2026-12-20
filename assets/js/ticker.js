/* ============================================================
   GRAINS HUB — SMART TICKER v3.0
   LADY STARK / CANONICAL COMMERCIAL DATA
   Static messaging: /assets/data/ticker.json
   Market observations and stock: GrainsHubData v4.2+
   No duplicated price figures, no assumed freight or availability.
   ============================================================ */

(function (window, document) {
  'use strict';

  if (window.GrainsHubTicker) return;

  const TICKER_URL = '/assets/data/ticker.json';
  const DATA_SCRIPT = '/assets/js/grainsData.js?v=4.2';

  const DEFAULTS = {
    refreshIntervalMs: 300000,
    scrollDurationSeconds: 65,
    maxMarketQuoteAgeDays: 14,
    maxStockPriceAgeDays: 7,
    maxMarketHighlights: 3,
    maxStockHighlights: 2,
    marketHighlights: [
      { origin: 'India', variety: '1121', processing: 'Steam' },
      { origin: 'India', variety: '1509', processing: 'White Sella' },
      { origin: 'India', variety: 'PR-11', processing: 'Raw' }
    ],
    messages: [
      '🌾 <strong>Grains Hub:</strong> B2B grain procurement in Dubai',
      '📊 <strong>Market Pulse:</strong> Dated origin observations and commercial price references',
      '🚢 <strong>FCL Booking:</strong> Origin sourcing on request',
      '👑 <strong>Trade Desk:</strong> Confirm price, packing and availability'
    ]
  };

  let config = { ...DEFAULTS };
  let messages = DEFAULTS.messages.slice();
  let refreshPromise = null;
  let refreshTimer = null;
  let dataScriptPromise = null;
  let started = false;
  let renderQueued = false;
  const rendered = new WeakMap();

  function boundedNumber(value, fallback, min, max) {
    return typeof value === 'number' && Number.isFinite(value)
      ? Math.round(Math.max(min, Math.min(max, value))) : fallback;
  }

  function normalizeConfig(data) {
    // An older ticker.json still contains fixed price offers.
    // Never bring those unverified offers back as fallback headlines.
    if (!data || String(data.version) !== '3.0') return { ...DEFAULTS };

    return {
      refreshIntervalMs: boundedNumber(data.refreshIntervalMs, DEFAULTS.refreshIntervalMs, 60000, 3600000),
      scrollDurationSeconds: boundedNumber(data.scrollDurationSeconds, DEFAULTS.scrollDurationSeconds, 20, 180),
      maxMarketQuoteAgeDays: boundedNumber(data.maxMarketQuoteAgeDays, 14, 0, 90),
      maxStockPriceAgeDays: boundedNumber(data.maxStockPriceAgeDays, 7, 0, 30),
      maxMarketHighlights: boundedNumber(data.maxMarketHighlights, 3, 0, 6),
      maxStockHighlights: boundedNumber(data.maxStockHighlights, 2, 0, 6),
      marketHighlights: Array.isArray(data.marketHighlights) ? data.marketHighlights : DEFAULTS.marketHighlights,
      messages: Array.isArray(data.messages)
        ? data.messages.filter(m => typeof m === 'string' && m.trim()).slice(0, 20)
        : DEFAULTS.messages.slice()
    };
  }

  function withDeadline(promise, ms) {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Ticker data deadline exceeded')), ms);
    })]).finally(() => clearTimeout(timer));
  }

  async function loadConfig() {
    try {
      const response = await withDeadline(fetch(TICKER_URL + '?t=' + Date.now(), {
        cache: 'no-store'
      }), 8000);
      if (!response.ok) throw new Error('Ticker config HTTP ' + response.status);
      return normalizeConfig(await withDeadline(response.json(), 8000));
    } catch (error) {
      console.warn('[Smart Ticker] Using safe fallback messages:', error);
      return { ...DEFAULTS };
    }
  }

  function compatibleData() {
    const data = window.GrainsHubData;
    if (!data || typeof data.ready !== 'function') return null;
    const version = String(data.version || '').split('.').map(Number);
    return (version[0] > 4 || (version[0] === 4 && version[1] >= 2))
      ? data : null;
  }

  // Reuse the canonical layer already included on Shop and Pulse.
  // Other pages may load it once, without creating a duplicate script.
  function ensureData() {
    if (compatibleData()) return Promise.resolve(compatibleData());
    if (window.GrainsHubData) return Promise.resolve(null); // older engine: static fallback
    if (dataScriptPromise) return dataScriptPromise;

    dataScriptPromise = new Promise(resolve => {
      let script = Array.from(document.scripts).find(s =>
        /\/assets\/js\/grainsData\.js(?:[?#]|$)/i.test(s.src || '')
      );
      const existing = Boolean(script);
      if (!existing) {
        script = document.createElement('script');
        script.src = DATA_SCRIPT;
        script.async = true;
      }

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        script.removeEventListener('load', finish);
        script.removeEventListener('error', finish);
        if (!existing && !compatibleData()) script.remove();
        resolve(compatibleData());
      };
      const timeout = setTimeout(finish, 8000);
      script.addEventListener('load', finish, { once: true });
      script.addEventListener('error', finish, { once: true });
      if (!existing) document.head.appendChild(script);
      if (window.GrainsHubData) finish();
    }).finally(() => { dataScriptPromise = null; });

    return dataScriptPromise;
  }

  // Calculate calendar-day age in Dubai, not the visitor's local timezone.
  function dateKey(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value)) return null;
    const key = value.slice(0, 10);
    const date = new Date(key + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key ? key : null;
  }

  function dubaiToday() {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const get = name => parts.find(part => part.type === name).value;
    return get('year') + '-' + get('month') + '-' + get('day');
  }

  function freshDate(value, maxAgeDays) {
    const key = dateKey(value);
    if (!key) return false;
    const age = (Date.parse(dubaiToday()) - Date.parse(key)) / 86400000;
    return age >= 0 && age <= maxAgeDays;
  }

  function displayDate(value) {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric'
    }).format(new Date(dateKey(value) + 'T00:00:00Z'));
  }

  function positive(value) {
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
  }

  function key(value) {
    return String(value || '').trim().toLowerCase();
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  }

  function marketMessages(quotes) {
    const eligible = quotes.filter(q =>
      q && q.basis === 'FOB_ORIGIN' && q.currency === 'USD' && q.unit === 'MT' &&
      q.sourceType === 'supplier_quote' && q.variety && q.processing && q.origin && q.port &&
      positive(q.priceUSDPerMT) && freshDate(q.quoteDate, config.maxMarketQuoteAgeDays)
    ).sort((a, b) => dateKey(b.quoteDate).localeCompare(dateKey(a.quoteDate)));

    const selected = [];
    const used = new Set();

    function add(q) {
      if (!q || selected.length >= config.maxMarketHighlights) return;
      const identity = [q.origin, q.variety, q.processing, q.port, q.crop, q.packing].map(key).join('|');
      if (used.has(identity)) return;
      used.add(identity);
      selected.push(q);
    }

    // Exact identity only. No PR-11/PR-106 substitutions, for example.
    config.marketHighlights.forEach(h => {
      if (!h || !h.origin || !h.variety || !h.processing) return;
      add(eligible.find(q =>
        key(q.origin) === key(h.origin) &&
        key(q.variety) === key(h.variety) &&
        key(q.processing) === key(h.processing)
      ));
    });

    // Fill spare slots with other actual, eligible observations.
    eligible.forEach(add);

    return selected.map(q => {
      const name = q.variety + ' ' + (q.processing === 'White Sella' ? 'Creamy Sella' : q.processing);
      const price = q.priceUSDPerMT.toLocaleString('en-US', { maximumFractionDigits: 2 });
      const packing = q.packing ? ' • ' + q.packing : ' • Packing TBC';
      const crop = q.crop ? ' • Crop ' + q.crop : ' • Crop TBC';
      return '📊 <strong>FOB observation:</strong> ' +
        escapeHtml(q.origin + ' ' + name + ' — USD ' + price + '/MT FOB ' + q.port +
        ' • ' + displayDate(q.quoteDate) + packing + crop + ' • Indicative; reconfirm');
    });
  }

  function stockMessages(products, data) {
    const eligible = products.filter(p => {
      const raw = p && p.raw;
      return p && raw && p.priceBasis === 'DUBAI_STOCK' &&
        p.currency === 'AED' && p.availability === 'IN_STOCK' &&
        p.priceStatus === 'CONFIRMED' && raw.priceStatus === 'CONFIRMED' &&
        raw.availabilityStatus === 'CONFIRMED' &&
        (positive(p.stockMT) || positive(p.stockBags)) &&
        positive(p.price) && p.name && p.origin && p.packaging &&
        ['PACKAGE', 'KG', 'MT'].includes(p.priceUnit) &&
        (p.priceUnit !== 'PACKAGE' || positive(p.packageKg)) &&
        freshDate(p.priceAsOf, config.maxStockPriceAgeDays);
    }).sort((a, b) => dateKey(b.priceAsOf).localeCompare(dateKey(a.priceAsOf)));

    const used = new Set();
    const selected = eligible.filter(p => {
      const identity = [p.origin, p.name, p.packaging, p.crop].map(key).join('|');
      if (used.has(identity)) return false;
      used.add(identity);
      return true;
    }).slice(0, config.maxStockHighlights);

    return selected.map(p =>
      '📦 <strong>Dubai stock listing:</strong> ' +
      escapeHtml(p.origin + ' ' + p.name + ' — ' + data.formatPrice(p) +
      ' • ' + p.packaging + ' • Listed ' + displayDate(p.priceAsOf) +
      ' • Reconfirm availability')
    );
  }

  // Static messages are plain text with optional <strong> tags.
  // Only those tags are rendered; arbitrary HTML is not executed.
  function appendMessage(el, message) {
    const span = document.createElement('span');
    span.style.margin = '0 30px';
    span.style.whiteSpace = 'nowrap';

    let target = span;
    for (const part of message.split(/(<\/?strong>)/i)) {
      if (/^<strong>$/i.test(part)) {
        const strong = document.createElement('strong');
        span.appendChild(strong);
        target = strong;
      } else if (/^<\/strong>$/i.test(part)) {
        target = span;
      } else if (part) {
        const text = part.replace(/&(?:amp|lt|gt|quot|#39);/g, token =>
          ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" })[token]);
        target.appendChild(document.createTextNode(text));
      }
    }
    el.appendChild(span);
  }

  function installStyle() {
    if (document.getElementById('gh-smart-ticker-style')) return;
    const style = document.createElement('style');
    style.id = 'gh-smart-ticker-style';
    style.textContent = `
      .gh-smart-ticker { background:#f8f5ec; padding:10px 20px; border-bottom:1px solid #e8e4d8; overflow:hidden; position:relative; }
      .gh-smart-ticker .ticker-wrapper { overflow:hidden; white-space:nowrap; position:relative; }
      .gh-smart-ticker .ticker-content { display:inline-block; white-space:nowrap; padding-left:100%; animation:ghSmartTickerScroll 65s linear infinite; }
      @keyframes ghSmartTickerScroll {
        from { transform:translateX(0); }
        to { transform:translateX(-100%); }
      }
      .ticker-container:hover .ticker-content,
      .ticker-container:focus-within .ticker-content { animation-play-state:paused; }
      @media (prefers-reduced-motion: reduce) {
        .ticker-container .ticker-content { animation:none !important; transform:none !important; padding-left:0 !important; }
        .ticker-container .ticker-wrapper { overflow-x:auto !important; }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureContainers() {
    const containers = Array.from(document.querySelectorAll('.ticker-container'));
    if (!containers.length && !document.querySelector('#tickerContent, .ticker-content')) {
      const banner = document.querySelector('.top-banner');
      if (banner && banner.parentNode) {
        const container = document.createElement('div');
        container.className = 'ticker-container gh-smart-ticker';
        container.innerHTML = '<div class="ticker-wrapper" tabindex="0" aria-label="Grains Hub news"><div class="ticker-content" id="tickerContent"></div></div>';
        banner.parentNode.insertBefore(container, banner.nextSibling);
        containers.push(container);
      }
    }

    // Support pre-existing empty containers and layouts inserted by include.js.
    containers.forEach(container => {
      if (container.querySelector('#tickerContent, .ticker-content')) return;
      const content = document.createElement('div');
      content.className = 'ticker-content';
      const wrapper = container.querySelector('.ticker-wrapper') || container;
      wrapper.appendChild(content);
    });

    return Array.from(document.querySelectorAll('#tickerContent, .ticker-content'));
  }

  function render() {
    const signature = JSON.stringify([messages, config.scrollDurationSeconds]);
    ensureContainers().forEach(el => {
      if (rendered.get(el) === signature && el.childNodes.length) return;
      el.replaceChildren();
      messages.forEach(msg => appendMessage(el, msg));
      el.style.animationDuration = config.scrollDurationSeconds + 's';
      rendered.set(el, signature);
    });
  }

  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    window.requestAnimationFrame(() => {
      renderQueued = false;
      render();
    });
  }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => refresh(), config.refreshIntervalMs);
  }

  async function refresh() {
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
      config = await loadConfig();
      messages = config.messages.length ? config.messages.slice() : DEFAULTS.messages.slice();
      scheduleRender();

      try {
        const data = await ensureData();
        if (!data) return;
        const { products, quotes } = await withDeadline(data.ready(), 12000);

        // Fresh quotes and confirmed stock, never inferred selling prices.
        messages = [
          ...marketMessages(Array.isArray(quotes) ? quotes : []),
          ...stockMessages(Array.isArray(products) ? products : [], data),
          ...messages
        ];
      } catch (error) {
        console.warn('[Smart Ticker] Canonical data temporarily unavailable:', error);
      }
    })().finally(() => {
      scheduleRender();
      scheduleRefresh();
      refreshPromise = null;
    });

    return refreshPromise;
  }

  function start() {
    if (started) return;
    started = true;
    installStyle();
    render();

    // A shared header may arrive after DOMContentLoaded.
    // Observe new markup, not the ticker animation itself.
    if (window.MutationObserver && document.body) {
      const observer = new MutationObserver(records => {
        const selector = '.top-banner, .ticker-container, #tickerContent, .ticker-content';
        if (records.some(record => Array.from(record.addedNodes).some(node =>
          node.nodeType === 1 && (node.matches(selector) || node.querySelector(selector))
        ))) scheduleRender();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }

    refresh();
  }

  window.GrainsHubTicker = { version: '3.0', refresh, getMessages: () => messages.slice() };

  // Compatibility with existing manual refresh calls.
  window.refreshTicker = refresh;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }

})(window, document);
