<template>
    <div class='flood-tab px-2 py-2'>
        <div
            v-if='!result'
            class='text-center text-secondary py-4'
        >
            This marker has no Flood Hub forecast.
        </div>
        <TablerInlineAlert
            v-else-if='isUnsupported(result)'
            severity='warning'
            title='Another forecast version'
            :description='`This marker uses forecast version ${result.unsupportedVersion}. This plugin reads version ${SUPPORTED_VERSION}.`'
        />
        <template v-else>
            <!-- What the gauge is doing: the level, the trend and the peak -->
            <div class='d-flex align-items-center gap-3 flex-wrap mb-1'>
                <span
                    class='badge text-white fs-4'
                    :style='`background-color: ${severityColour(gauge.severity)}`'
                    v-text='severityName(gauge.severity)'
                />
                <span
                    v-if='trend'
                    class='d-inline-flex align-items-center gap-1 text-secondary'
                >
                    <component
                        :is='trend.icon'
                        :size='18'
                        stroke='2'
                    />
                    {{ trend.name }}
                </span>
            </div>
            <div
                v-if='peak'
                class='mb-1'
            >
                Peak <strong>{{ formatValue(peak.value) }} {{ gauge.unit }}</strong> in the 24 h from {{ formatDay(peak.start) }}{{ peakNote ? ` (${peakNote})` : '' }}
            </div>
            <div
                v-if='gauge.issued !== undefined'
                class='text-secondary small mb-2'
                :title='issuedTitle'
            >
                Forecast issued {{ ago(gauge.issued, now) }}
            </div>
            <div
                v-if='gauge.googleSeverity && gauge.googleSeverity !== gauge.severity'
                class='text-secondary small mb-2'
            >
                Flood Hub status: {{ severityName(gauge.googleSeverity) }}, set by a forecast period that is over.
            </div>

            <!-- The forecast as Flood Hub draws it -->
            <div
                class='subheader mb-1'
                v-text='`${gauge.unit === "m" ? "Water level" : "Discharge"} in ${gauge.unit}`'
            />
            <div
                v-if='!gauge.periods.length'
                class='text-secondary py-3'
            >
                This gauge has no forecast.
            </div>
            <template v-else>
                <FloodChart
                    :gauge='gauge'
                    :now='now'
                />
                <div
                    v-if='gauge.thresholds'
                    class='d-flex justify-content-around text-center mt-2 mb-3'
                >
                    <div
                        v-for='level in levels'
                        :key='level.severity'
                    >
                        <div class='d-inline-flex align-items-center gap-1 small'>
                            <span
                                class='flood-dot'
                                :style='`background-color: ${severityColour(level.severity)}`'
                            />
                            {{ severityName(level.severity) }}
                        </div>
                        <div class='fw-bold'>
                            {{ formatValue(level.value) }}
                        </div>
                    </div>
                </div>

                <!-- Every value, with how far to trust it. The dot is the level the value reaches, as named in the legend -->
                <table class='table table-sm mb-3'>
                    <thead>
                        <tr>
                            <th>Period from ({{ zone }})</th>
                            <th class='text-end'>
                                {{ gauge.unit }}
                            </th>
                            <th>Confidence</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for='row in rows'
                            :key='row.period.start'
                            :class='{ "text-secondary": row.phase === "past", "fw-bold": row.phase === "current" }'
                        >
                            <td class='text-nowrap'>
                                {{ formatDay(row.period.start, undefined, false) }}
                                <span
                                    v-if='row.phase === "current"'
                                    class='badge bg-blue-lt ms-1'
                                >
                                    Now
                                </span>
                            </td>
                            <td class='text-end text-nowrap'>
                                <span
                                    v-if='row.period.severity && row.period.severity !== "NO_FLOODING"'
                                    class='flood-dot me-1'
                                    role='img'
                                    :aria-label='severityName(row.period.severity)'
                                    :title='severityName(row.period.severity)'
                                    :style='`background-color: ${severityColour(row.period.severity)}`'
                                />
                                {{ formatValue(row.period.value) }}
                            </td>
                            <td class='text-nowrap'>
                                {{ confidence(row.period) }}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </template>

            <!-- The gauge, as Flood Hub lists it -->
            <h3 class='mt-3 mb-2'>
                Gauge information
            </h3>
            <div class='d-flex align-items-center gap-2 mb-3'>
                <IconCircleCheck
                    v-if='gauge.qualityVerified'
                    :size='20'
                    class='text-blue'
                />
                <IconAlertTriangle
                    v-else
                    :size='20'
                    class='text-yellow'
                />
                {{ gauge.qualityVerified ? 'Higher-confidence gauge' : 'Lower-confidence gauge' }}
            </div>
            <div class='row g-3'>
                <div
                    v-for='item in info'
                    :key='item.label'
                    class='col-6'
                >
                    <div class='text-secondary small'>
                        {{ item.label }}
                    </div>
                    <div class='text-break'>
                        {{ item.value }}
                    </div>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup lang='ts'>
import { computed, onBeforeUnmount, ref } from 'vue';
import type { Component } from 'vue';
import { TablerInlineAlert } from '@tak-ps/vue-tabler';
import { IconAlertTriangle, IconCircleCheck, IconMinus, IconTrendingDown, IconTrendingUp } from '@tabler/icons-vue';
import FloodChart from './FloodChart.vue';
import { SUPPORTED_VERSION } from './constants.ts';
import { ago, formatDay, formatLatLng, formatValue, severityColour, severityName, trendName, zoneName } from './format.ts';
import { hostTime } from './hostTime.ts';
import { isUnsupported, parseFloodhub } from './parse.ts';
import type { FloodGauge, FloodPeriod, Severity } from './parse.ts';
import { peakOf, phaseOf } from './summary.ts';

const props = defineProps<{
    /** The marker the page shows, as the host hands it to a tab */
    feature: { id: string; properties: Record<string, unknown> };
}>();

// The chart and the table follow the clock, so a forecast that is open for an hour moves its "Now"
const now = ref(Date.now());
const timer = setInterval(() => { now.value = Date.now(); }, 60 * 1000);
onBeforeUnmount(() => clearInterval(timer));

const result = computed(() => parseFloodhub(props.feature.properties));

// The template only reaches `gauge` where `result` is a forecast. An empty one keeps the types and the checks simple
const EMPTY: FloodGauge = { gaugeId: '', qualityVerified: false, severity: 'UNKNOWN', unit: '', periods: [] };
const gauge = computed<FloodGauge>(() => {
    const current = result.value;
    return current && !isUnsupported(current) ? current.gauge : EMPTY;
});
// When the forecast was issued, in the time zone and on the clock of the settings of the app when it has them. The chart shows the gauge's own time
const issuedTitle = computed(() => gauge.value.issued === undefined ? undefined : (hostTime(gauge.value.issued, 'full') ?? new Date(gauge.value.issued).toLocaleString()));

const peak = computed(() => peakOf(gauge.value, now.value));

/** How far ahead of the forecast the peak is, and how far to trust it: `+0d, High confidence` */
const peakNote = computed(() => {
    const period = peak.value;
    if (!period) return '';
    return [period.lead !== undefined ? `+${period.lead}d` : '', period.confidence ? `${period.confidence} confidence` : ''].filter(Boolean).join(', ');
});

const trend = computed<{ name: string; icon: Component } | undefined>(() => {
    const name = trendName(gauge.value.trend);
    if (!name) return undefined;
    return { name, icon: gauge.value.trend === 'RISE' ? IconTrendingUp : gauge.value.trend === 'FALL' ? IconTrendingDown : IconMinus };
});

const levels = computed<Array<{ severity: Severity; value: number }>>(() => {
    const t = gauge.value.thresholds;
    if (!t) return [];
    return [
        { severity: 'ABOVE_NORMAL' as const, value: t.aboveNormal },
        { severity: 'SEVERE' as const, value: t.severe },
        ...(t.extreme !== undefined ? [{ severity: 'EXTREME' as const, value: t.extreme }] : []),
    ];
});

/** The name of the time zone the times are in, such as NZDT */
const zone = computed(() => zoneName(gauge.value.periods[0]?.start ?? now.value));

const rows = computed(() => gauge.value.periods.map((period) => ({ period, phase: phaseOf(period, now.value) })));

function confidence(period: FloodPeriod): string {
    return [period.lead !== undefined ? `+${period.lead}d` : '', period.confidence ?? ''].filter(Boolean).join(' ');
}

/** The position of the marker, as `[lng, lat, hae]` */
const position = computed(() => {
    const center = props.feature.properties.center;
    if (!Array.isArray(center) || typeof center[0] !== 'number' || typeof center[1] !== 'number') return undefined;
    return formatLatLng(center[1], center[0]);
});

const info = computed(() => {
    const items: Array<{ label: string; value: string }> = [
        { label: 'River gauge ID', value: gauge.value.gaugeId || '-' },
        { label: 'Source', value: gauge.value.source ?? '-' },
    ];
    if (position.value) items.push({ label: 'Lat/Long', value: position.value });
    if (gauge.value.inundationMap !== undefined) {
        items.push({ label: 'Inundation map', value: gauge.value.inundationMap ? 'Available' : 'None' });
    }
    return items;
});
</script>

<style scoped>
.flood-dot {
    display: inline-block;
    width: 0.65rem;
    height: 0.65rem;
    border-radius: 50%;
    flex-shrink: 0;
}
</style>
