
/**
 * Müll kompakt – Kompakt-Karte für Abfallkalender in Home Assistant
 * Version 1.0.0 (01.01.2027)
 *
 * Zeigt den nächsten Abholtermin: oben das Datum + „heute | morgen | in X Tagen“,
 * darunter je Abfallart eine farbige Icon-Kachel mit zentriertem Namen darunter.
 * Am Vortag der Abholung („morgen“) wird die Kopfzeile in der Warnfarbe des
 * Themes hervorgehoben. Funktioniert mit jedem HA-Kalender.
 *
 * Datenquelle: dokumentierte Kalender-REST-API (GET /api/calendars/… mit den
 * Parametern start und end, verifiziert am HA-Core-Quellcode).
 * Auffrischung spätestens alle 5 Minuten, Neuberechnung um Mitternacht,
 * Wiederholungsversuch nach 60 Sekunden bei Fehler.
 * UI-Texte: Deutsch/Englisch je nach HA-Profilsprache, alle übersteuerbar.
 *
 * Konfiguration (YAML):
 *   type: custom:muell-kompakt
 *   entity: calendar.mein_abfallkalender   # beliebiger Kalender (calendar.*)
 *   # optional:
 *   title: Müll               # zusätzliche kleine Überschrift
 *   days: 30                  # Suchfenster in Tagen (Standard 30)
 *   tap_action: more-info     # Antippen öffnet den Kalender; "none" schaltet ab
 *   show_followup: true       # Folgetermin-Zeile anzeigen (Standard true)
 *   label: ""                 # Text vor dem Datum ("" = automatisch je Sprache)
 *   followup_label: ""        # Text der Folgetermin-Zeile ("" = automatisch)
 *   header_icon: mdi:recycle  # kleines Kopfzeilen-Icon ("" = keins)
 *   header_icon_color: "#4a90d9"  # Farbe des Kopfzeilen-Icons
 *   types:                    # eigene Icons/Farben je Abfallart (optional), z. B.:
 *     Altpapier: { icon: "mdi:package-variant", color: "#4a90d9" }
 */

const MUELL_ARTEN = {
  'Altpapier': { icon: 'mdi:package-variant', color: '#4a90d9' },
  'Biomüll': { icon: 'mdi:leaf', color: '#7cb342' },
  'Restmüll': { icon: 'mdi:trash-can', color: '#78909c' },
  'Wertstoffe': { icon: 'mdi:recycle', color: '#f2b331' },
  'Grünschnitt': { icon: 'mdi:pine-tree', color: '#2e7d32' },
};
const STANDARD_ART = { icon: 'mdi:trash-can-outline', color: '#90a4ae' };

const TEXTE = {
  de: {
    label: 'Nächste Abholung',
    followup: 'folgende Abholung',
    heute: 'heute',
    morgen: 'morgen',
    tage: (n) => `in ${n} Tagen`,
    laden: 'Termine werden geladen …',
    keine: 'Keine Abholung im Zeitraum gefunden.',
    fehler: 'Kalender konnte nicht geladen werden',
  },
  en: {
    label: 'Next pickup',
    followup: 'next pickup',
    heute: 'today',
    morgen: 'tomorrow',
    tage: (n) => `in ${n} days`,
    laden: 'Loading events …',
    keine: 'No collection found in the period.',
    fehler: 'Could not load the calendar',
  },
};

const STYLES = `
  ha-card { padding: 16px; display: block; }
  .titel { font-size: 13px; font-weight: 500; opacity: 0.7; margin-bottom: 6px; }
  .kopf { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; text-align: center; }
  .kopf-icon { width: 20px; height: 20px; color: var(--kopf-farbe, #4a90d9); }
  .label { font-size: 15px; opacity: 0.8; }
  .datum { font-size: 18px; font-weight: 600; }
  .hinweis { font-size: 14px; opacity: 0.7; }
  .reihen { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px 20px; margin-top: 12px; }
  .art { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 64px; }
  .kachel { width: 44px; height: 44px; border-radius: 50%; display: flex; align-items: center; justify-content: center; border: 2px solid var(--farbe); background: var(--hintergrund); }
  .kachel ha-icon { color: var(--farbe); width: 24px; height: 24px; }
  .name { font-size: 12.5px; text-align: center; line-height: 1.2; max-width: 76px; }
  .kopf.warn .datum, .kopf.warn .hinweis, .kopf.warn .kopf-icon { color: var(--warning-color, #f2a93b); }
  .danach { margin-top: 10px; font-size: 12.5px; opacity: 0.65; text-align: center; }
  .empty { opacity: 0.7; font-size: 14px; padding: 8px 0; }
`;

class MuellKompaktCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._events = null;
    this._error = null;
    this._lastFetch = 0;
    this._fetching = false;
    this._midnightTimer = null;
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error('Bitte einen Kalender unter "entity" angeben.');
    }
    if (!String(config.entity).startsWith('calendar.')) {
      throw new Error('entity muss eine Kalender-Entität sein (calendar.*).');
    }
    const days = Number(config.days) > 0 ? Number(config.days) : 30;
    this._config = {
      tap_action: 'more-info',
      show_followup: true,
      label: '',
      followup_label: '',
      header_icon: 'mdi:recycle',
      header_icon_color: '#4a90d9',
      ...config,
      days,
    };
    if (this._config.tap_action !== 'none') this._config.tap_action = 'more-info';
    const eigene = config.types && typeof config.types === 'object' ? config.types : {};
    this._arten = {};
    for (const name of new Set([...Object.keys(MUELL_ARTEN), ...Object.keys(eigene)])) {
      this._arten[name] = { ...STANDARD_ART, ...MUELL_ARTEN[name], ...eigene[name] };
    }
    this._events = null;
    this._error = null;
    this._lastFetch = 0;
    this._fetching = false;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._scheduleFetch();
  }

  connectedCallback() {
    this._scheduleFetch();
  }

  disconnectedCallback() {
    if (this._midnightTimer) clearTimeout(this._midnightTimer);
  }

  getCardSize() {
    return 2;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 4, max_columns: 12, min_rows: 1, max_rows: 2 };
  }

  _sprache() {
    const l = (this._hass && this._hass.locale && this._hass.locale.language) || 'de';
    return String(l).toLowerCase().startsWith('de') ? TEXTE.de : TEXTE.en;
  }

  async _scheduleFetch() {
    if (!this._hass || !this._config) return;
    const warteMs = this._error && !this._events ? 60 * 1000 : 5 * 60 * 1000;
    if (this._fetching || Date.now() - this._lastFetch < warteMs) return;
    this._fetching = true;
    this._lastFetch = Date.now();
    try {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const end = new Date(start.getTime() + this._config.days * 86400000);
      this._events = await this._fetchEvents(start, end);
      this._error = null;
    } catch (err) {
      if (!this._events) this._error = err;
    }
    this._fetching = false;
    this._render();
    this._scheduleMidnight();
  }

  async _fetchEvents(start, end) {
    // REST-Sicht /api/calendars/{entity_id} – Parameter heißen start und end
    // (verifiziert am HA-Core: homeassistant/components/calendar/__init__.py)
    const url =
      `calendars/${this._config.entity}` +
      `?start=${encodeURIComponent(start.toISOString())}` +
      `&end=${encodeURIComponent(end.toISOString())}`;
    const res = await this._hass.callApi('get', url);
    if (Array.isArray(res)) return res;
    return [];
  }

  _scheduleMidnight() {
    if (this._midnightTimer) clearTimeout(this._midnightTimer);
    const now = new Date();
    const nacht = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    this._midnightTimer = setTimeout(() => {
      this._lastFetch = 0;
      this._render();
      this._scheduleFetch();
    }, nacht - now);
  }

  _parseLocal(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  _nextPickup() {
    if (!this._events) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const byDate = new Map();
    for (const ev of this._events) {
      if (!ev.start) continue;
      const iso = ev.start.date || (ev.start.dateTime ? ev.start.dateTime.slice(0, 10) : null);
      if (!iso) continue;
      const name = (ev.summary || '').trim();
      if (!name) continue;
      if (!byDate.has(iso)) byDate.set(iso, []);
      if (!byDate.get(iso).includes(name)) byDate.get(iso).push(name);
    }
    const keys = [...byDate.keys()].filter((iso) => this._parseLocal(iso) >= today).sort();
    if (!keys.length) return null;
    const date = this._parseLocal(keys[0]);
    const daysTo = Math.round((date - today) / 86400000);
    const danach = keys[1] ? { datum: this._parseLocal(keys[1]), arten: byDate.get(keys[1]) } : null;
    return { date, daysTo, arten: byDate.get(keys[0]), danach };
  }

  _hexRgba(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }

  _hintergrund(color) {
    const wert = this._stil_wert(color);
    if (/^#[0-9a-fA-F]{6}$/.test(wert)) return this._hexRgba(wert, 0.16);
    return `color-mix(in srgb, ${wert} 16%, transparent)`;
  }

  _stil_wert(wert) {
    return String(wert).replace(/[;"'{}]/g, '');
  }

  _escape(text) {
    return String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  _render() {
    if (!this._config) return;
    const t = this._sprache();
    let body;
    const next = this._nextPickup();
    if (next) {
      const locale = (this._hass && this._hass.locale && this._hass.locale.language) || 'de';
      const datum = next.date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
      const hinweis = next.daysTo === 0 ? t.heute : next.daysTo === 1 ? t.morgen : t.tage(next.daysTo);
      const kacheln = next.arten
        .map((name) => {
          const art = (this._arten && this._arten[name]) || STANDARD_ART;
          return `<div class="art">
            <div class="kachel" style="--farbe: ${this._stil_wert(art.color)}; --hintergrund: ${this._hintergrund(art.color)};">
              <ha-icon icon="${this._escape(art.icon)}"></ha-icon>
            </div>
            <div class="name">${this._escape(name)}</div>
          </div>`;
        })
        .join('');
      const danach = this._config.show_followup && next.danach
        ? `<div class="danach">${this._escape(this._config.followup_label || t.followup)}: ${this._escape(
            next.danach.datum.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })
          )} – ${this._escape(next.danach.arten.join(', '))}</div>`
        : '';
      const kopf = next.daysTo === 1 ? 'kopf warn' : 'kopf';
      const kopfIcon = this._config.header_icon
        ? `<ha-icon class="kopf-icon" icon="${this._escape(this._config.header_icon)}" style="--kopf-farbe: ${this._stil_wert(this._config.header_icon_color)}"></ha-icon>`
        : '';
      const label = this._config.label || t.label;
      body = `
        <div class="${kopf}">
          ${kopfIcon}<span class="label">${this._escape(label)}:</span><span class="datum">${this._escape(datum)}</span>
          <span class="hinweis">${this._escape(hinweis)}</span>
        </div>
        <div class="reihen">${kacheln}</div>
        ${danach}`;
    } else if (!this._events && !this._error) {
      body = `<div class="empty">${t.laden}</div>`;
    } else if (this._error) {
      body = `<div class="empty">${t.fehler} (${this._escape(this._error.message || this._error)}).</div>`;
    } else {
      body = `<div class="empty">${t.keine}</div>`;
    }
    const titel = this._config.title ? `<div class="titel">${this._escape(this._config.title)}</div>` : '';
    this.shadowRoot.innerHTML = `<ha-card>${titel}${body}</ha-card><style>${STYLES}</style>`;
    if (this._config.tap_action === 'more-info') {
      const card = this.shadowRoot.querySelector('ha-card');
      card.style.cursor = 'pointer';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      const oeffnen = () =>
        this.dispatchEvent(
          new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: this._config.entity } })
        );
      card.addEventListener('click', oeffnen);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          oeffnen();
        }
      });
    }
  }
}

customElements.define('muell-kompakt', MuellKompaktCard);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c && c.type === 'muell-kompakt')) {
  window.customCards.push({
    type: 'muell-kompakt',
    name: 'Müll kompakt',
    description: 'Nächste Abholung: Datum, Countdown und Abfallart-Kacheln',
    preview: false,
  });
}
