<template>
    <svg
        v-if='model'
        class='flood-chart'
        :viewBox='`0 0 ${model.width} ${model.height}`'
        role='img'
        :aria-label='label'
    >
        <defs>
            <clipPath :id='`${uid}-past`'>
                <rect
                    x='0'
                    y='0'
                    :width='model.split'
                    :height='model.height'
                />
            </clipPath>
            <clipPath :id='`${uid}-future`'>
                <rect
                    :x='model.split'
                    y='0'
                    :width='model.width - model.split'
                    :height='model.height'
                />
            </clipPath>
        </defs>
        <!-- Scale -->
        <g class='flood-chart-scale'>
            <template
                v-for='tick in model.yTicks'
                :key='`y${tick.label}`'
            >
                <line
                    :x1='model.plot.left'
                    :x2='model.plot.right'
                    :y1='tick.pos'
                    :y2='tick.pos'
                    class='flood-chart-grid'
                />
                <text
                    :x='model.plot.left - 6'
                    :y='tick.pos'
                    text-anchor='end'
                    dominant-baseline='middle'
                    v-text='tick.label'
                />
            </template>
            <text
                v-for='tick in model.xTicks'
                :key='`x${tick.label}`'
                :x='tick.pos'
                :y='model.plot.bottom + 15'
                text-anchor='middle'
                v-text='tick.label'
            />
        </g>
        <!-- The thresholds, in the colours of the markers of their levels -->
        <line
            v-for='threshold in model.lines'
            :key='threshold.key'
            :x1='model.plot.left'
            :x2='model.plot.right'
            :y1='threshold.y'
            :y2='threshold.y'
            :stroke='severityColour(threshold.severity)'
            stroke-width='1.5'
        />
        <!-- What has happened is solid and filled, what is forecast is dotted and fainter -->
        <path
            :d='model.area'
            class='flood-chart-area'
            :clip-path='`url(#${uid}-past)`'
            fill-opacity='0.28'
        />
        <path
            :d='model.area'
            class='flood-chart-area'
            :clip-path='`url(#${uid}-future)`'
            fill-opacity='0.1'
        />
        <path
            :d='model.line'
            class='flood-chart-line'
            :clip-path='`url(#${uid}-past)`'
        />
        <path
            :d='model.line'
            class='flood-chart-line flood-chart-forecast'
            :clip-path='`url(#${uid}-future)`'
        />
        <circle
            v-for='point in model.points'
            :key='point.period.start'
            :cx='point.x'
            :cy='point.y'
            r='2.5'
            class='flood-chart-point'
        />
        <g v-if='model.nowX !== undefined'>
            <line
                :x1='model.nowX'
                :x2='model.nowX'
                :y1='model.plot.top'
                :y2='model.plot.bottom'
                class='flood-chart-now'
            />
            <text
                :x='model.nowX + 4'
                :y='model.plot.top + 8'
                class='flood-chart-now-label'
            >
                Now
            </text>
        </g>
    </svg>
</template>

<script setup lang='ts'>
import { computed } from 'vue';
import type { FloodGauge } from './parse.ts';
import { buildChart } from './chart.ts';
import { formatValue, severityColour } from './format.ts';

let counter = 0;

function nextId(): string {
    counter += 1;
    return `flood-chart-${counter}`;
}

const props = defineProps<{
    gauge: FloodGauge;
    /** The time now, in milliseconds */
    now: number;
}>();

// Ids in an inline SVG are shared by the whole page, so each chart has its own
const uid = nextId();

const model = computed(() => buildChart(props.gauge, props.now));

/** The chart in words, for a screen reader. The table under it has every value */
const label = computed(() => {
    const periods = props.gauge.periods;
    if (!periods.length) return 'No forecast';
    const values = periods.map((p) => p.value);
    return `Forecast of ${props.gauge.unit}, from ${formatValue(Math.min(...values))} to ${formatValue(Math.max(...values))} over ${periods.length} days`;
});
</script>

<style scoped>
.flood-chart {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
}
.flood-chart-scale text {
    font-size: 10px;
    fill: currentColor;
    opacity: 0.7;
}
.flood-chart-grid {
    stroke: currentColor;
    stroke-opacity: 0.12;
}
.flood-chart-area {
    fill: var(--tblr-blue, #4299e1);
}
.flood-chart-line {
    fill: none;
    stroke: var(--tblr-blue, #4299e1);
    stroke-width: 2.5;
    stroke-linejoin: round;
    stroke-linecap: round;
}
.flood-chart-forecast {
    stroke-dasharray: 0.1 5;
}
.flood-chart-point {
    fill: var(--tblr-blue, #4299e1);
}
.flood-chart-now {
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-dasharray: 4 3;
}
.flood-chart-now-label {
    font-size: 11px;
    font-weight: 600;
    fill: currentColor;
}
</style>
