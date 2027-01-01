# Müll kompakt Card

A compact Home Assistant dashboard card for waste collection schedules. It shows the **next pickup day**: the date and a countdown in the header, and one colored icon tile per waste type that is collected that day. Built to replace tall, vertically stacked cards with a single slim card.

**Deutsche Kurzfassung:** Kompakte Karte für den Hausmüll – Kopfzeile „Nächste Abholung: <Datum> in X Tagen", darunter je Abfallart eine farbige Icon-Kachel mit zentriertem Namen; am Vortag hebt sich die Kopfzeile in der Warnfarbe des Themes hervor; optionale Zeile „folgende Abholung: …". Funktioniert mit jedem HA-Kalender (z. B. Waste Collection Schedule).

![The card on a dashboard: header with the next pickup date and countdown, colored icon tiles for each waste type](https://raw.githubusercontent.com/werkkater/muell-kompakt-card/main/screenshot_example_01.png)

## Features

- Header with the next collection date and a countdown (`today` / `tomorrow` / `in 3 days`), highlighted in the theme warning color the day before
- One tile per waste type collected that day: icon, color, centered name; wraps into a second row automatically when narrow or crowded
- Optional follow-up line with the next date after that
- Tap opens the calendar's more-info dialog (configurable)
- Reads Home Assistant's documented calendar REST API – works with **any** `calendar.*` entity, no sensor or integration coupling
- Refreshes every 5 minutes and at midnight; theme-aware colors; keyboard accessible
- English and German UI texts, auto-selected from your Home Assistant profile language (every text overridable)

<!-- ha-marketplace:exclude-start -->

## Installation

### One-click

[![Open your Home Assistant instance and add the Müll kompakt Card repository.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=werkkater&repository=muell-kompakt-card&category=plugin)

### Home Assistant 2026.11+ (Marketplace)

1. **Settings → Marketplace**
2. Open the **⋯ menu → Custom repositories**
3. Add `https://github.com/werkkater/muell-kompakt-card` as a **Dashboard** repository
4. Search for **Müll kompakt Card** → **Install**, then hard-refresh your browser (`Ctrl`+`Shift`+`R`)

### Older versions (HACS, before 2026.11)

1. In HACS, open the **⋯ menu → Custom repositories**
2. Add the repository URL, category **Lovelace**
3. Install **Müll kompakt Card**, then hard-refresh your browser (`Ctrl`+`Shift`+`R`)

### Manual

1. Download `muell-kompakt-card.js` and place it in `/config/www/`
2. Settings → Dashboards → ⋯ → Resources → add `/local/muell-kompakt-card.js` as a **JavaScript module**
3. Hard-refresh your browser

<!-- ha-marketplace:exclude-end -->

## Usage

```yaml
type: custom:muell-kompakt
entity: calendar.my_waste
```

### Options

| Name | Default | Description |
| ---- | ------- | ----------- |
| `entity` | – | **(required)** any `calendar.*` entity |
| `title` | – | small headline above the card |
| `days` | `30` | lookup window in days |
| `tap_action` | `more-info` | what a tap does: `more-info` (calendar dialog) or `none` |
| `show_followup` | `true` | show the follow-up line |
| `label` | auto | header text (empty = automatic, localized) |
| `followup_label` | auto | follow-up line text (empty = automatic, localized) |
| `header_icon` | `mdi:recycle` | small header icon (empty string = none) |
| `header_icon_color` | `#4a90d9` | header icon color |
| `types` | – | per-type overrides, e.g. `types: { Paper: { icon: "mdi:package-variant", color: "#2196f3" } }` |

### Type names and styles

Tiles are matched by the exact calendar event summary. German defaults are built in (Altpapier, Biomüll, Restmüll, Wertstoffe, Grünschnitt); unknown summaries fall back to a neutral gray bin. Use `types` to map your own names, icons and colors.

## Notes

- All-day events are treated as calendar days; the countdown follows your Home Assistant profile time zone.
- The card queries the calendar every 5 minutes via the documented REST API (`GET /api/calendars/<entity>` with the `start` and `end` parameters).

## License

[MIT](LICENSE)
