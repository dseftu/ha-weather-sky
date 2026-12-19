/*
 * Weather Sky for Home Assistant
 * An animated sky behind your dashboard that follows the real weather and the sun.
 * https://github.com/dseftu/ha-weather-sky  ·  MIT License
 */
(() => {
  const VERSION = '1.0.0';
  const ENGINE_VERSION = 1;

  const DEFAULTS = {
    entity: 'weather.home',
    sun_entity: 'sun.sun',
    debug_weather_entity: 'input_select.weather_sky_weather',
    debug_time_entity: 'input_select.weather_sky_time',
    height: 290,
    forecast: true,
    show_debug: false,
  };

  // ------------------------------------------------------------------ engine (one per page)
  function createEngine() {
    const S = { VER: ENGINE_VERSION, key: '', host: null, cfg: { ...DEFAULTS }, fc: { at: 0, busy: false, p: null, entity: '' } };
    const rng = s => () => (s = (s * 16807) % 2147483647, (s - 1) / 2147483646);
    const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const mix = (a, b, t) => '#' + hx(a).map((v, i) => Math.round(v + (hx(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
    const mix3 = (A, B, t) => A.map((c, i) => mix(c, B[i], t));
    const rgba = (h, a) => 'rgba(' + hx(h).join(',') + ',' + a + ')';

    // Sky colors, top to bottom, for each time of day and each kind of weather.
    const PAL = { day: ['#1C5FB0', '#3F86D6', '#7FB7EA'], set: ['#1B2350', '#46377A', '#9A5A82'], rise: ['#2B2F6B', '#9A5A82', '#D9906A'], night: ['#060A1E', '#0E1534', '#1A2148'] };
    const G = { over: ['#4A5568', '#6B7587', '#8E97A6'], rainL: ['#3A4A60', '#56677E', '#73849A'], rainH: ['#1C2534', '#2B3648', '#3E4A5E'], storm: ['#120F22', '#1E1A33', '#2C2846'], fog: ['#5E6878', '#8A93A2', '#A9B0BC'], snow: ['#5B6577', '#7C8697', '#A3ACBA'] };
    const DARK = ['#05070F', '#0A0E1C', '#141A2C'];
    // Home Assistant weather states -> [look, intensity 0..1]
    const COND = { sunny: ['clear', 0], 'clear-night': ['clear', 0], partlycloudy: ['partly', 0], windy: ['partly', 0], cloudy: ['over', 0], 'windy-variant': ['over', 0], exceptional: ['over', 0], fog: ['fog', 0], rainy: ['rain', .35], pouring: ['rain', 1], hail: ['rain', .8], 'snowy-rainy': ['rain', .5], lightning: ['storm', .5], 'lightning-rainy': ['storm', .7], snowy: ['snow', .5] };
    // Options of the optional debug helpers.
    const DBG = { 'Clear': ['clear', 0], 'Partly cloudy': ['partly', 0], 'Overcast': ['over', 0], 'Light rain': ['rain', .1], 'Rain': ['rain', .45], 'Heavy rain': ['rain', 1], 'Thunderstorm': ['storm', .7], 'Snow': ['snow', .5], 'Fog': ['fog', 0] };
    const TOD = { Day: 'day', Sunrise: 'rise', Sunset: 'set', Night: 'night' };
    // Precipitation (inches/hour) -> rain intensity, on a log scale from drizzle to downpour.
    const inten = p => Math.max(.05, Math.min(1, Math.log10(Math.max(p, .005) / .005) / Math.log10(.4 / .005)));

    S.fetchForecast = hass => {
      const f = S.fc, ent = S.cfg.entity;
      if (!S.cfg.forecast || !hass.states[ent]) return;
      if (f.entity !== ent) { f.entity = ent; f.at = 0; f.p = null; }
      if (f.busy || Date.now() - f.at < 600000) return;
      f.busy = true;
      hass.callWS({ type: 'call_service', domain: 'weather', service: 'get_forecasts', target: { entity_id: ent }, service_data: { type: 'hourly' }, return_response: true })
        .then(r => { const l = (((r.response || {})[ent] || {}).forecast) || []; f.p = l.length ? (l[0].precipitation || 0) : null; })
        .catch(() => { })
        .finally(() => { f.at = Date.now(); f.busy = false; S.key = ''; S.apply(S.hass, S.cfg); });
    };

    S.state = hass => {
      const c = S.cfg, st = hass.states, w = st[c.entity], sun = st[c.sun_entity];
      const dw = c.debug_weather_entity && st[c.debug_weather_entity], dt = c.debug_time_entity && st[c.debug_time_entity];
      const el = sun ? sun.attributes.elevation : 20, rising = sun ? sun.attributes.rising : true;
      let tod = el > 8 ? 'day' : el > -6 ? (rising ? 'rise' : 'set') : 'night';
      let [kind, i] = COND[w && w.state] || ['partly', 0];
      if ((kind === 'rain' || kind === 'storm') && S.fc.p != null && w.state !== 'pouring') i = Math.max(kind === 'storm' ? .5 : 0, inten(S.fc.p));
      const live = { kind, i: Math.round(i * 20) / 20, tod, cond: w ? w.state : '', p: S.fc.p };
      let dbg = '';
      if (dw && DBG[dw.state]) { [kind, i] = DBG[dw.state]; dbg = dw.state; }
      if (dt && TOD[dt.state]) { tod = TOD[dt.state]; dbg = (dbg ? dbg + ' · ' : '') + dt.state; }
      return { kind, i: Math.round(i * 20) / 20, tod, dbg, live };
    };

    const palette = ({ kind, i, tod }) => {
      const base = PAL[tod];
      if (kind === 'clear') return base;
      if (kind === 'partly') return mix3(base, G.over, tod === 'day' ? .12 : .08);
      let t = kind === 'rain' ? mix3(G.rainL, G.rainH, i) : G[kind];
      if (tod === 'night') t = mix3(t, DARK, kind === 'snow' || kind === 'fog' ? .55 : .7);
      else if (tod !== 'day') t = mix3(t, base, .45);
      return t;
    };

    // One seamless tile of raindrops or snowflakes, scrolled by CSS.
    const tile = (r, w, n, lo, hi, op, sw, sl, snow) => {
      let s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + w + '">';
      for (let k = 0; k < n; k++) {
        const x = r() * w, y = r() * w, L = lo + r() * (hi - lo), o = (op[0] + r() * (op[1] - op[0])).toFixed(2);
        for (const dy of [0, -w, w]) s += snow
          ? '<circle cx="' + x.toFixed(1) + '" cy="' + (y + dy).toFixed(1) + '" r="' + (L / 10).toFixed(1) + '" fill="#F4F7FF" fill-opacity="' + o + '"/>'
          : '<line x1="' + x.toFixed(1) + '" y1="' + (y + dy).toFixed(1) + '" x2="' + (x - L * sl).toFixed(1) + '" y2="' + (y + dy + L).toFixed(1) + '" stroke="#CDDCFF" stroke-opacity="' + o + '" stroke-width="' + sw + '" stroke-linecap="round"/>';
      }
      return "url('data:image/svg+xml," + encodeURIComponent(s + '</svg>') + "')";
    };
    const fall = (r, w, n, lo, hi, op, sw, sl, sec, snow) =>
      '<div class="fall" style="--t:' + w + 'px;--dx:' + (-w * sl).toFixed(0) + 'px;background-image:' + tile(r, w, n, lo, hi, op, sw, sl, snow) + ';background-size:' + w + 'px ' + w + 'px;animation-duration:' + sec.toFixed(2) + 's"></div>';
    // A drifting bank of soft cloud puffs.
    const bank = (r, pal, rows, dense) => {
      const lit = mix(pal[2], '#ffffff', .18), mid = mix(pal[1], pal[2], .3), deep = mix(pal[0], pal[1], .5);
      let out = '';
      rows.forEach(([y0, n, a, b], ri) => {
        for (let k = 0; k < n; k++) {
          const x = k * (112 / n) - 6 + (r() - .5) * 6, h = a + r() * (b - a);
          out += '<i class="pf" style="left:' + x.toFixed(1) + '%;top:' + (y0 + (r() - .5) * 20).toFixed(0) + 'px;width:' + (h * 1.5).toFixed(0) + 'px;height:' + h.toFixed(0) + 'px;background:radial-gradient(closest-side at 50% 35%,' + (ri ? mid : lit) + ',' + rgba(ri ? deep : mid, dense) + ' 65%,' + rgba(deep, 0) + ')"></i>';
        }
      });
      return '<div class="bank">' + out + '</div><div class="l" style="background:linear-gradient(180deg,transparent 90px,' + rgba(DARK[0], .3) + ' 118px,transparent 170px)"></div>';
    };
    // The moon, in its real phase for today.
    const moon = (pal) => {
      const syn = 29.530588853, ref = Date.UTC(2000, 0, 6, 18, 14) / 864e5;
      const ph = (((Date.now() / 864e5 - ref) % syn) + syn) % syn / syn;
      if (ph < .03 || ph > .97) return '';
      const off = Math.round((ph < .5 ? 1 - ph * 2 : (ph - .5) * 2) * 30) * (ph < .5 ? 1 : -1);
      return '<div style="position:absolute;right:12%;top:34px;width:38px;height:38px;border-radius:50%;background:#F3EAD3;box-shadow:0 0 18px rgba(243,234,211,.45);overflow:hidden"><div style="position:absolute;inset:-1px;border-radius:50%;background:' + pal[0] + ';transform:translateX(' + off + 'px)"></div></div>';
    };

    S.render = (s, pal) => {
      const r = rng(1234 + s.kind.length * 97 + Math.round(s.i * 20));
      const { kind, tod } = s, i = s.i;
      let h = '';
      if (kind === 'clear' || kind === 'partly') {
        if (tod === 'day') h += '<div class="l" style="background:radial-gradient(240px 220px at 86% 14%,rgba(255,240,190,' + (kind === 'clear' ? .8 : .55) + '),rgba(255,220,140,.2) 45%,transparent 70%)"></div>';
        else if (tod !== 'night') h += '<div class="l" style="background:radial-gradient(320px 130px at ' + (tod === 'rise' ? '72%' : '28%') + ' 100%,rgba(255,190,120,.65),transparent 70%)"></div>';
        else {
          for (let k = 0; k < 46; k++) h += '<i class="star" style="left:' + (r() * 100).toFixed(1) + '%;top:' + (r() * 150).toFixed(0) + 'px;opacity:' + (.3 + r() * .7).toFixed(2) + (r() < .2 ? ';animation:wstw ' + (3 + r() * 4).toFixed(1) + 's ease-in-out infinite alternate' : ';animation:none') + '"></i>';
          h += moon(pal);
        }
      }
      if (kind === 'partly') {
        const c = tod === 'day' ? 'rgba(255,255,255,' : tod === 'night' ? 'rgba(120,130,165,' : 'rgba(255,175,150,';
        [[52, 16, 240, 70, .7, 40], [66, 50, 200, 56, .6, 55], [20, 10, 170, 48, .45, 48], [36, 64, 150, 40, .35, 62]].forEach(([x, y, w, hh, a, d]) =>
          h += '<i class="cl" style="left:' + x + '%;top:' + y + 'px;width:' + w + 'px;height:' + hh + 'px;background:' + c + (tod === 'night' ? a * .6 : a) + ');animation-duration:' + d + 's"></i>');
      }
      if (kind === 'over' || kind === 'rain' || kind === 'storm' || kind === 'snow') {
        const rows = kind === 'over' ? [[-30, 7, 160, 210], [36, 8, 110, 150]] : kind === 'rain' && i < .25 ? [[-40, 6, 150, 190]] : [[-32, 8, 170, 225], [40, 9, 120, 165]];
        h += bank(r, pal, rows, kind === 'storm' ? .95 : .85);
      }
      if (kind === 'storm') {
        const bx = 35 + r() * 35;
        h += '<div class="l glow" style="background:radial-gradient(500px 260px at ' + bx + '% 55%,rgba(190,180,255,.35),transparent 70%)"></div>' +
          '<div class="l lit" style="background:radial-gradient(260px 120px at ' + bx + '% 34%,rgba(210,200,255,.75),rgba(150,140,230,.25) 50%,transparent 75%)"></div>' +
          '<svg class="bolt" viewBox="0 0 120 200" style="left:calc(' + bx + '% - 50px);top:56px;width:100px;height:180px"><path d="M58 0 L50 46 L64 50 L44 102 L58 106 L36 170 M50 46 L30 74 L36 78 L22 104 M58 106 L74 138" fill="none" stroke="#F4F1FF" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>' +
          '<div class="l far" style="background:radial-gradient(220px 90px at ' + (bx > 50 ? 16 : 84) + '% 26%,rgba(200,190,255,.5),transparent 70%)"></div>';
      }
      if (kind === 'rain' || kind === 'storm') {
        const sl = .12 + .2 * i;
        h += '<div class="wet">' + fall(r, 140, Math.round(6 + 22 * i), 4 + 3 * i, 7 + 6 * i, [.12 + .06 * i, .22 + .12 * i], 1, sl, 1.6 - .85 * i) +
          fall(r, 220, Math.round(3 + 13 * i), 9 + 9 * i, 13 + 17 * i, [.22 + .1 * i, .35 + .2 * i], 1.1 + .4 * i, sl, 1.1 - .6 * i) + '</div>';
        if (i > .6) h += '<div class="l" style="background:linear-gradient(180deg,transparent 40%,rgba(150,165,190,' + (.1 + .1 * i).toFixed(2) + ') 80%,transparent 100%)"></div>';
      }
      if (kind === 'snow') h += '<div class="wet">' + fall(r, 160, 16, 10, 18, [.35, .7], 0, .05, 9, 1) + fall(r, 240, 10, 18, 30, [.55, .9], 0, .08, 6, 1) + '</div>';
      if (kind === 'fog') h += '<div class="l fog" style="background:repeating-linear-gradient(180deg,rgba(235,238,245,0) 0 28px,rgba(235,238,245,' + (tod === 'night' ? .1 : .22) + ') 28px 52px)"></div><div class="l fog" style="animation-duration:46s;animation-direction:alternate-reverse;background:repeating-linear-gradient(180deg,rgba(235,238,245,0) 0 40px,rgba(235,238,245,' + (tod === 'night' ? .07 : .14) + ') 40px 70px)"></div>';
      return h;
    };

    const css = height => '.wsky{position:absolute;left:0;right:0;top:0;height:' + height + 'px;overflow:hidden;pointer-events:none;z-index:0;-webkit-mask-image:linear-gradient(180deg,#000 50%,transparent 100%);mask-image:linear-gradient(180deg,#000 50%,transparent 100%)}.wsky .l{position:absolute;inset:0}.wsky .star{position:absolute;width:2px;height:2px;border-radius:50%;background:#fff}.wsky .cl{position:absolute;border-radius:50%;filter:blur(14px);animation:wsdrift 40s linear infinite alternate}.wsky .bank{position:absolute;inset:0 -40px;animation:wsdrift 80s linear infinite alternate}.wsky .pf{position:absolute;border-radius:50%;filter:blur(6px)}.wsky .wet{position:absolute;inset:0;overflow:hidden;-webkit-mask-image:linear-gradient(180deg,transparent 50px,#000 105px);mask-image:linear-gradient(180deg,transparent 50px,#000 105px)}.wsky .fall{position:absolute;left:0;top:calc(-1*var(--t));width:calc(100% + var(--t));height:calc(100% + var(--t));will-change:transform;animation:wsfall 1s linear infinite}.wsky .fog{filter:blur(8px);animation:wsdrift 30s ease-in-out infinite alternate}.wsky .lit,.wsky .glow{opacity:0;animation:wsstrike 8s infinite}.wsky .lit,.wsky .far{mix-blend-mode:screen}.wsky .bolt{position:absolute;opacity:0;filter:drop-shadow(0 0 3px #fff) drop-shadow(0 0 10px #B8AEFF) drop-shadow(0 0 22px #8C7CFF);animation:wsstrike 8s infinite}.wsky .far{opacity:0;animation:wsfar 11s 3s infinite}@keyframes wsdrift{from{transform:translateX(-30px)}to{transform:translateX(30px)}}@keyframes wsfall{from{transform:translate(0,0)}to{transform:translate(var(--dx),var(--t))}}@keyframes wsstrike{0%,88%,100%{opacity:0}89%{opacity:1}90%{opacity:.2}91.5%{opacity:.9}94%{opacity:0}}@keyframes wsfar{0%,70%,100%{opacity:0}72%{opacity:.8}74%{opacity:0}75%{opacity:.5}78%{opacity:0}}@keyframes wstw{from{opacity:.25}to{opacity:1}}@media (prefers-reduced-motion:reduce){.wsky *{animation:none!important}.wsky .lit{opacity:.2}}';

    // The sky is drawn inside the view's background layer, which exists when the view sets `background:`.
    const findHost = () => {
      if (S.host && S.host.isConnected) return S.host;
      const walk = root => {
        const hit = root.querySelector('hui-view-background');
        if (hit) return hit;
        for (const e of root.querySelectorAll('*')) if (e.shadowRoot) { const x = walk(e.shadowRoot); if (x) return x; }
        return null;
      };
      return S.host = walk(document);
    };

    S.palette = palette;
    S.apply = (hass, cfg) => {
      if (!hass) return;
      S.hass = hass;
      if (cfg) S.cfg = { ...DEFAULTS, ...cfg };
      S.fetchForecast(hass);
      const s = S.state(hass), pal = palette(s);
      S.cur = s;
      const rs = document.documentElement.style;
      pal.forEach((c, k) => { if (rs.getPropertyValue('--weather-sky-' + (k + 1)) !== c) rs.setProperty('--weather-sky-' + (k + 1), c); });
      const host = findHost();
      if (!host) return;
      const root = host.shadowRoot || host;
      const cssId = 'wsky-css-' + ENGINE_VERSION + '-' + S.cfg.height;
      if (!root.querySelector('#' + cssId)) {
        root.querySelectorAll('style[id^="wsky-css"]').forEach(e => e.remove());
        const st = document.createElement('style'); st.id = cssId; st.textContent = css(S.cfg.height); root.appendChild(st);
      }
      let fx = root.querySelector('.wsky');
      if (!fx) { fx = document.createElement('div'); fx.className = 'wsky'; root.appendChild(fx); S.key = ''; }
      const key = [s.kind, s.i, s.tod, pal.join()].join('|');
      if (key === S.key) return;
      S.key = key;
      fx.innerHTML = S.render(s, pal);
    };
    return S;
  }

  const engine = () => {
    if (!window.__weatherSky || window.__weatherSky.VER !== ENGINE_VERSION) window.__weatherSky = createEngine();
    return window.__weatherSky;
  };

  // ------------------------------------------------------------------ the card
  const W_OPTS = ['Live', 'Clear', 'Partly cloudy', 'Overcast', 'Light rain', 'Rain', 'Heavy rain', 'Thunderstorm', 'Snow', 'Fog'];
  const T_OPTS = ['Live', 'Day', 'Sunrise', 'Sunset', 'Night'];
  const KN = { clear: 'clear', partly: 'partly cloudy', over: 'overcast', rain: 'rain', storm: 'thunderstorm', snow: 'snow', fog: 'fog' };
  const TN = { day: 'day', rise: 'sunrise', set: 'sunset', night: 'night' };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  class WeatherSkyCard extends HTMLElement {
    setConfig(config) {
      this._config = { ...DEFAULTS, ...(config || {}) };
      if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
      this._panelKey = '';
      this._render();
    }

    set hass(hass) {
      this._hass = hass;
      engine().apply(hass, this._config);
      this._render();
    }

    connectedCallback() {
      // Re-attach after switching views; the background layer is replaced on navigation.
      const S = engine(); S.host = null; S.key = '';
      if (this._hass) S.apply(this._hass, this._config);
    }

    getCardSize() { return this._config && this._config.show_debug ? 3 : 0; }
    getGridOptions() { return this._config && this._config.show_debug ? { columns: 12, rows: 'auto' } : { columns: 12, rows: 0 }; }
    static getStubConfig() { return { entity: 'weather.home' }; }

    _render() {
      if (!this.shadowRoot || !this._config) return;
      const c = this._config;
      if (!c.show_debug) {
        if (this._panelKey !== 'hidden') { this.shadowRoot.innerHTML = '<style>:host{display:block;height:0;margin:0;padding:0}</style>'; this._panelKey = 'hidden'; }
        return;
      }
      const h = this._hass, st = h ? h.states : {};
      const sw = st[c.debug_weather_entity], stt = st[c.debug_time_entity];
      const S = window.__weatherSky, cur = S && S.cur, L = cur && cur.live;
      const key = [sw && sw.state, stt && stt.state, L && JSON.stringify(L)].join('|');
      if (key === this._panelKey) return;
      this._panelKey = key;
      const missing = !sw || !stt;
      const pill = (ent, opt, on) => '<button data-ent="' + esc(ent) + '" data-opt="' + esc(opt) + '" class="' + (on ? 'on' : '') + '">' + esc(opt) + '</button>';
      const row = (label, ent, opts, val) => '<div class="row"><span class="lab">' + label + '</span>' + opts.map(o => pill(ent, o, o === val)).join('') + '</div>';
      const over = (sw && sw.state !== 'Live') || (stt && stt.state !== 'Live');
      const live = L ? 'Live right now: ' + KN[L.kind] + (L.kind === 'rain' || L.kind === 'storm' ? ' at ' + Math.round(L.i * 100) + '% intensity' + (L.p != null ? ' (' + L.p + ' in/hr forecast this hour)' : '') : '') + ', ' + TN[L.tod] + '. Weather reports “' + esc(L.cond) + '”.' : 'Waiting for the sky to load…';
      this.shadowRoot.innerHTML = '<style>' +
        ':host{display:block}.p{display:flex;flex-direction:column;gap:12px;padding:16px 18px;border-radius:20px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.10);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);color:#EEF1F7;font-family:var(--ha-font-family-body,Inter,system-ui,sans-serif)}' +
        '.t{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.t b{font-size:16px}.t span{font-size:12px;color:#8E97AE}.t span.o{color:#FFD9A0}' +
        '.row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.lab{width:70px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#8E97AE}' +
        'button{cursor:pointer;min-height:34px;padding:0 13px;border-radius:999px;font-size:13px;font-family:inherit;white-space:nowrap;background:rgba(10,12,24,.35);border:1px solid rgba(255,255,255,.10);color:#C9CFE0}' +
        'button.on{background:rgba(255,255,255,.18);border-color:rgba(255,255,255,.3);color:#fff;font-weight:600}.n{font-size:12px;color:#8E97AE;line-height:1.4}.w{color:#FFD9A0}</style>' +
        '<div class="p"><div class="t"><b>Sky debug</b><span class="' + (over ? 'o' : '') + '">' + (over ? 'Override on for every screen.' : 'Showing live weather on every screen.') + '</span></div>' +
        (missing
          ? '<div class="n w">Add the two debug helpers (' + esc(c.debug_weather_entity) + ', ' + esc(c.debug_time_entity) + ') to use these controls. See examples/debug-helpers.yaml.</div>'
          : row('Weather', c.debug_weather_entity, W_OPTS, sw.state) + row('Time', c.debug_time_entity, T_OPTS, stt.state)) +
        '<div class="n">' + live + '</div></div>';
      this.shadowRoot.querySelectorAll('button').forEach(b => b.addEventListener('click', e => {
        e.stopPropagation();
        if (this._hass) this._hass.callService('input_select', 'select_option', { entity_id: b.dataset.ent, option: b.dataset.opt });
      }));
    }
  }

  if (!customElements.get('weather-sky-card')) customElements.define('weather-sky-card', WeatherSkyCard);
  window.customCards = window.customCards || [];
  if (!window.customCards.some(c => c.type === 'weather-sky-card')) {
    window.customCards.push({ type: 'weather-sky-card', name: 'Weather Sky', description: 'Animated sky behind the view that follows the weather and the sun.', preview: false });
  }
  console.info('%c WEATHER-SKY %c ' + VERSION + ' ', 'color:#fff;background:#3F86D6;font-weight:700', 'color:#3F86D6;background:#fff');
})();
