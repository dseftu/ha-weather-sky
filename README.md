# Weather Sky for Home Assistant

An animated sky behind your dashboard that follows the **real weather** and **the sun**.

![Thunderstorm at night](docs/thunderstorm-night.png)

It sits at the top of each view, behind your cards: blue with a sun glow on a clear day, warm at sunrise and sunset, stars and the moon in its real phase at night, drifting clouds, rain that gets heavier as the forecast does, lightning, snow and fog. The page's background colors shift with it, so everything blends.

![Every look](docs/gallery.png)

- **Follows your weather entity.** Any Home Assistant `weather.*` entity works.
- **Rain intensity from the forecast.** For rain and storms it reads the hourly forecast's precipitation and scales the rain from drizzle to downpour.
- **Day, sunrise, sunset, night** from `sun.sun`.
- **No dependencies.** One JavaScript file, no other custom cards needed.
- **Light on resources.** The sky only redraws when the weather or time of day changes. Animations are CSS, and they stop if your device asks for reduced motion.
- **Optional debug panel** to preview any look on every screen.

## Setup guide

You'll do four things: install the card, add a background to each view that should show the sky, add the card to those views, and (optionally) add the debug helpers. Allow about 10 minutes.

**Before you start**
- You need a **weather entity**. To find yours, go to **Settings > Devices & services > Entities** and search for `weather.`. Note its ID, e.g. `weather.home` or `weather.forecast_home`. If you have none, add a weather integration such as **Met.no** (Settings > Devices & services > Add integration).
- `sun.sun` comes with Home Assistant's default setup. Check that it shows up in the same entity search.
- Use a **dark theme** if you can. The sky fades into a dark page and looks best that way.

### Step 1: Install the card

**Option A: HACS (recommended)**
1. Open **HACS**, click **⋮** (top right) > **Custom repositories**.
2. Repository: `https://github.com/dseftu/ha-weather-sky`, Type: **Dashboard**, then **Add**.
3. Search HACS for **Weather Sky**, open it, and click **Download**.
4. Reload your browser when HACS asks (or press Ctrl+F5 / Cmd+Shift+R).

**Option B: Manual**
1. Download [`weather-sky.js`](weather-sky.js) and copy it to your `config/www/` folder (create `www` if it doesn't exist; Samba, File editor or Studio Code Server all work). If you just created `www`, restart Home Assistant once.
2. Go to **Settings > Dashboards**, click **⋮** (top right) > **Resources** > **Add resource**.
   - URL: `/local/weather-sky.js?v=1.0.0`
   - Resource type: **JavaScript module**
   - (If you don't see **Resources**, turn on **Advanced mode** in your user profile first.)
3. Reload your browser (Ctrl+F5 / Cmd+Shift+R).

When you update the file later, change `?v=1.0.0` in the resource URL so browsers fetch the new version.

### Step 2: Give each view the sky background

The sky draws inside a view's background layer, and Home Assistant only creates that layer when the view has a background. Do this for each view that should show the sky:

1. Open the dashboard and click the **pencil** (Edit dashboard). If it says the dashboard is auto-generated, choose **Take control** first.
2. Click the **pencil next to the view's tab** to open the view settings.
3. Click **⋮** > **Edit in YAML**.
4. Add the `background:` from [`examples/view-background.yaml`](examples/view-background.yaml) as a new top-level line (same indent as `title:` / `path:`), then **Save**.

It should look like this:

```yaml
title: Home
path: home
background: >-
  linear-gradient(180deg,
    var(--weather-sky-1, #1B2350) 0px,
    var(--weather-sky-2, #46377A) 80px,
    var(--weather-sky-3, #9A5A82) 170px,
    rgba(7,10,18,0) 290px) 0 0 / 100% 290px no-repeat,
  radial-gradient(600px 400px at 12% 45%, rgba(76,195,255,.12), transparent 70%) fixed,
  radial-gradient(700px 500px at 88% 60%, rgba(167,139,250,.12), transparent 70%) fixed,
  radial-gradient(rgba(255,255,255,.045) 1px, transparent 1px) 0 0 / 22px 22px,
  #070A12
cards:
  # ...your existing cards
```

Prefer the raw editor? **Edit dashboard > ⋮ > Raw configuration editor** and add the same `background:` under each view.

### Step 3: Add the card to each of those views

1. Still in edit mode, click **+ Add card** on the view.
2. Search for **Weather Sky** (or scroll down and choose **Manual**).
3. Use this, with your own weather entity:

```yaml
type: custom:weather-sky-card
entity: weather.home
```

4. **Save**, then **Done**.

The card is invisible and takes no space; it just drives the sky. Put it anywhere in the view. In a **sections** view it may show as an empty slot while editing, which is normal.

You should now see the sky behind the top of the page, matching the weather outside.

### Step 4 (optional): The debug panel

Lets you preview every look (rain, storm, night, and so on) without waiting for the weather.

1. Add the two dropdown helpers and the reset automation from [`examples/debug-helpers.yaml`](examples/debug-helpers.yaml):
   - **YAML:** paste it into `configuration.yaml` (or a package) and restart, or
   - **UI:** Settings > Devices & services > **Helpers** > **Create helper** > **Dropdown**. Create `weather_sky_weather` with options `Live, Clear, Partly cloudy, Overcast, Light rain, Rain, Heavy rain, Thunderstorm, Snow, Fog`, and `weather_sky_time` with options `Live, Day, Sunrise, Sunset, Night`. The names must match exactly.
2. Add a card with the panel turned on, ideally on an admin-only view:

```yaml
type: custom:weather-sky-card
entity: weather.home
show_debug: true
```

Tap a look to see it on every screen. Tap **Live** (or wait two hours, with the automation) to go back to the real weather. If you named the helpers differently, set `debug_weather_entity` and `debug_time_entity`.

### Troubleshooting

| What you see | Fix |
| --- | --- |
| **"Custom element doesn't exist: weather-sky-card"** | The resource isn't loading. Check Step 1, then hard-refresh. In the mobile app: Settings > Companion app > Debugging > **Reset frontend cache**. |
| The card is there but **no sky** | That view has no `background:` (Step 2). |
| The sky shows the **wrong weather** | Check the card's `entity`. If you added the debug helpers, make sure both are on **Live**. |
| The sky's colors **don't blend** into the page | Copy the background exactly: the first gradient must use `--weather-sky-1`, `-2` and `-3`. |
| An old version keeps showing after updating | Change the `?v=` number on the resource URL, then hard-refresh. |

## Options

| Option | Default | |
| --- | --- | --- |
| `entity` | `weather.home` | Your weather entity |
| `sun_entity` | `sun.sun` | Sets day, sunrise, sunset or night |
| `forecast` | `true` | Use the hourly forecast's precipitation for rain intensity |
| `height` | `290` | Height of the sky in px (also change the 290s in the view background) |
| `show_debug` | `false` | Show the Sky debug panel |
| `debug_weather_entity` | `input_select.weather_sky_weather` | Weather override helper |
| `debug_time_entity` | `input_select.weather_sky_time` | Time-of-day override helper |

## Debug panel

![Sky debug panel](docs/debug-panel.png)

Set up in [Step 4](#step-4-optional-the-debug-panel). An override shows on every screen until it's set back to **Live**.

## How weather maps to the sky

| Weather state | Look |
| --- | --- |
| `sunny`, `clear-night` | Clear |
| `partlycloudy`, `windy` | Partly cloudy |
| `cloudy`, `windy-variant`, `exceptional` | Overcast |
| `rainy`, `pouring`, `hail`, `snowy-rainy` | Rain (intensity from the forecast; `pouring` is always heavy) |
| `lightning`, `lightning-rainy` | Thunderstorm |
| `snowy` | Snow |
| `fog` | Fog |

## Preview without Home Assistant

Open [`tools/preview.html`](tools/preview.html) in a browser to see any look with a fake dashboard, e.g. `preview.html?w=Thunderstorm&t=Night` (add `&debug=1` for the panel).

## License

MIT
