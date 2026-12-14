# Flood Hub

CloudTAK plugin that adds a **Flood** tab to the page of a [Google Flood Hub](https://sites.research.google/floods/) gauge marker. The tab shows the forecast the way Flood Hub draws it: a chart of the discharge with the three thresholds and a line for now, the gauge's level and trend, and the gauge information.

The markers come from [etl-floodhub](https://github.com/TAK-NZ/etl-floodhub). The plugin reads the forecast from a structured detail element that the ETL adds to each gauge, so it does not parse the marker's remarks.

## What it does

* A **Flood** tab on the page of every gauge, in front of Details and open by default. The page is reached from the map, the radial menu, a list or a link, and the tab is on all of them. A marker without the forecast element has no tab.
* **Header**: the level of the gauge as a badge in the colour of its marker (Above normal, Severe, Extreme), the trend (Rising, Falling, Steady), the peak with the day it is expected and how far to trust it (`+0d, High confidence`), and how long ago the forecast was issued.
* **Chart**, as Flood Hub's: the discharge (or the water level, for a gauge that reports one) against the date. What has happened is a solid line over a filled area, what is forecast is a dotted line over a fainter area, with a dashed line at **Now**. The thresholds are horizontal lines in the colours of the markers of their levels, with their values under the chart. The chart follows the clock, so a tab that stays open moves its Now line.
* **Forecast table** with every period: when it starts, its value, a dot for the level it reaches and the confidence. Flood Hub's forecast gets less reliable with the days ahead, so each day carries its lead time and a High, Medium or Low confidence. The chart does not show that, the table does. Periods that are over are greyed out and the one in progress is marked Now.
* **Gauge information**: whether it is a higher-confidence gauge, the gauge ID, the source, the position and whether an inundation map exists.
* Times are in the time zone and on the clock of the user's settings (Settings, Display Preferences, or the organisation's default), with the name of the zone in the table's header. A CloudTAK without those settings shows them in the time zone of the device.
* When the level of the marker is lower than the level Flood Hub reports, because the higher one comes from a forecast period that is over, the tab says so.

The thresholds are named as the marker names them: **Above normal**, **Severe** and **Extreme**. Flood Hub calls the same three Warning, Danger and Extreme.

## The `floodhub` detail element

The ETL adds one element to the CoT of each gauge, which CloudTAK carries as `properties.extensions.floodhub` (the fork's `EXTENSION_ELEMENTS` list in `api/common/detail-extensions.ts` names it). ATAK ignores a detail element it does not know. Version 1:

```xml
<floodhub version="1" gaugeId="subhybas_5120625060" source="HYBAS" qualityVerified="true"
          severity="SEVERE" googleSeverity="SEVERE" trend="FALL" unit="m³/s"
          issued="2026-12-12T01:33:36.082Z" inundationMap="false">
  <thresholds aboveNormal="1650.4" severe="2123.9" extreme="2791.5"/>
  <period start="2026-12-10T00:00:00.000Z" end="2026-12-11T00:00:00.000Z" value="1775" severity="ABOVE_NORMAL"/>
  <period start="2026-12-12T00:00:00.000Z" end="2026-12-13T00:00:00.000Z" value="2170.2" severity="SEVERE" lead="0" confidence="High"/>
  ...
</floodhub>
```

| Attribute | Meaning |
| --- | --- |
| `version` | `1`. The plugin shows a notice for any other value, and does not guess |
| `severity` | `NO_FLOODING`, `ABOVE_NORMAL`, `SEVERE` or `EXTREME`: the level the marker shows |
| `googleSeverity` | The level Flood Hub reports. It differs from `severity` only when it comes from a period that is over |
| `trend` | `RISE`, `FALL` or `NO_CHANGE` |
| `unit` | As shown: `m³/s`, or `m` for a gauge that reports a water level |
| `issued` | When the forecast was issued (UTC) |
| `inundationMap` | Whether Flood Hub has inundation maps for the gauge |
| `thresholds` | `aboveNormal`, `severe` and, when Flood Hub gives one, `extreme` |
| `period` | One per forecast period, in `unit`. `start` and `end` are UTC. `value` is for the 24 h from `start`. `severity` is the level the value reaches (absent below every threshold). `lead` and `confidence` say how many local days after the issue date the period starts and how far to trust it. They are absent for a period that started before the forecast was issued |

A period without a `start` or a `value` is left out. XML has no numbers or lists, so the plugin reads numbers from strings and treats a single `period` as a list of one.

## Requirements

The [TAK-NZ CloudTAK fork](https://github.com/TAK-NZ/CloudTAK). Without the pieces below the plugin still loads, and each missing piece means there is no tab to show.

* **Marker tabs** (`cotTabs`) add the Flood tab to a marker's page. A CloudTAK without them gets no tab.
* **The `floodhub` element reaches the browser** as `properties.extensions.floodhub`, which needs `floodhub` in the fork's `EXTENSION_ELEMENTS`. Without it no marker has a tab.
* **etl-floodhub** with the element. Markers made by an older version of the ETL have no forecast element and so no tab, until they are replaced by the next run.

## Install

The plugin is compiled into the CloudTAK web bundle when the CloudTAK image is built. List its URL in the `webPlugins` setting of the CDK context (several plugins can be separated by commas or spaces):

```json
"webPlugins": "https://github.com/TAK-NZ/cloudtak-plugin-floodhub.git"
```

The build clones the default branch (`main`) with `--depth 1`. A change to this repository alone does not change the image hash, so re-run the image build with `force_rebuild` or change a file under `api/` or `app/`. Users then choose **Settings → Refresh App**, because the service worker caches the old app.

## Development

Put a clone at `app/plugins/cloudtak-plugin-floodhub` inside a CloudTAK checkout of the fork (the folder is git-ignored by CloudTAK). The name must be `cloudtak-plugin-floodhub`. A symlink does not work with the tests, because Vitest does not follow it out of the app. The app's own ESLint, `vue-tsc` and Vitest configuration apply:

```bash
npm run lint
npm run check   # vue-tsc for the whole app
npm test
```

The scripts work only from inside `app/plugins/`. The same lint and type checks run when the CloudTAK image is built, so a plugin that fails them breaks the build.

`test/fixtures/gauge.json` is a gauge as the tab receives it. It follows a real marker of etl-floodhub, with the forecast table of its remarks.

## Licence

GNU Affero General Public License v3.0 only. See [LICENSE](LICENSE). This project is not affiliated with Google or the TAK Product Center; see [NOTICE](NOTICE).
