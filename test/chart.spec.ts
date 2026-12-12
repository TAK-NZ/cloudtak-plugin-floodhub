import { describe, expect, it } from 'vitest';
import fixture from './fixtures/gauge.json';
import { buildChart, niceStep } from '../lib/chart.ts';
import { ago, formatDay, formatValue, trendName, zoneName } from '../lib/format.ts';
import { isUnsupported, parseFloodhub } from '../lib/parse.ts';
import type { FloodGauge } from '../lib/parse.ts';
import { peakOf, phaseOf } from '../lib/summary.ts';

const result = parseFloodhub(structuredClone(fixture.properties) as Record<string, unknown>);
if (!result || isUnsupported(result)) throw new Error('fixture is not a forecast');
const gauge: FloodGauge = result.gauge;

// Saturday 12/12 17:21 NZDT, as in the marker the fixture comes from
const NOW = Date.parse('2026-12-12T04:21:18.303Z');

describe('niceStep', () => {
    it('rounds to 1, 2, 2.5 or 5 times a power of ten', () => {
        expect(niceStep(430)).toBe(500);
        expect(niceStep(180)).toBe(200);
        expect(niceStep(0.8)).toBe(1);
        expect(niceStep(22)).toBe(25);
        expect(niceStep(0)).toBe(1);
        expect(niceStep(Number.NaN)).toBe(1);
    });
});

describe('buildChart', () => {
    const chart = buildChart(gauge, NOW, { timeZone: 'Pacific/Auckland' });

    it('has a point for every period, left to right in time order and inside the plot', () => {
        expect(chart?.points).toHaveLength(8);
        const xs = chart?.points.map((p) => p.x) ?? [];
        expect(xs).toEqual([...xs].sort((a, b) => a - b));
        for (const point of chart?.points ?? []) {
            expect(point.x).toBeGreaterThanOrEqual(chart!.plot.left);
            expect(point.x).toBeLessThanOrEqual(chart!.plot.right);
            expect(point.y).toBeGreaterThanOrEqual(chart!.plot.top);
            expect(point.y).toBeLessThanOrEqual(chart!.plot.bottom);
        }
    });

    it('puts a higher value higher up', () => {
        const [low, high] = [chart!.points[7], chart!.points[2]];
        expect(high.period.value).toBeGreaterThan(low.period.value);
        expect(high.y).toBeLessThan(low.y);
    });

    it('draws the three thresholds in order, each at the height of its value, above the lower one', () => {
        expect(chart?.lines.map((l) => l.key)).toEqual(['aboveNormal', 'severe', 'extreme']);
        const [a, s, e] = chart!.lines;
        expect(e.y).toBeLessThan(s.y);
        expect(s.y).toBeLessThan(a.y);
        // The scale holds the highest threshold even though no value reaches it
        expect(e.y).toBeGreaterThanOrEqual(chart!.plot.top);
    });

    it('puts now between the points of the day it is in, and splits the past from the forecast there', () => {
        expect(chart?.nowX).toBeDefined();
        expect(chart!.nowX!).toBeGreaterThan(chart!.points[2].x);
        expect(chart!.nowX!).toBeLessThan(chart!.points[3].x);
        expect(chart?.split).toBe(chart?.nowX);
    });

    it('has no now when it is before the forecast, and splits at the left edge', () => {
        const before = buildChart(gauge, Date.parse('2026-12-01T00:00:00Z'));
        expect(before?.nowX).toBeUndefined();
        expect(before?.split).toBe(before?.plot.left);
    });

    it('keeps now inside the chart while it is inside the last period', () => {
        const late = buildChart(gauge, Date.parse('2026-12-17T12:00:00Z'));
        expect(late?.nowX).toBeDefined();
        expect(late!.nowX!).toBeLessThanOrEqual(late!.plot.right);
        expect(late?.points[7].x).toBeLessThan(late!.nowX!);
    });

    it('has no now once every period is over, and splits at the right edge', () => {
        const after = buildChart(gauge, Date.parse('2026-12-30T00:00:00Z'));
        expect(after?.nowX).toBeUndefined();
        expect(after?.split).toBe(after?.plot.right);
    });

    it('labels the dates without crowding them', () => {
        const ticks = chart?.xTicks ?? [];
        expect(ticks.length).toBeGreaterThan(2);
        for (let i = 1; i < ticks.length; i++) expect(ticks[i].pos - ticks[i - 1].pos).toBeGreaterThanOrEqual(46);
        expect(ticks[0].label).toMatch(/10/);
    });

    it('labels the scale with values that are on it', () => {
        const ticks = chart?.yTicks ?? [];
        expect(ticks.length).toBeGreaterThan(2);
        for (const tick of ticks) {
            expect(tick.pos).toBeGreaterThanOrEqual(chart!.plot.top - 0.5);
            expect(tick.pos).toBeLessThanOrEqual(chart!.plot.bottom + 0.5);
        }
    });

    it('draws a gauge without thresholds', () => {
        const bare = buildChart({ ...gauge, thresholds: undefined }, NOW);
        expect(bare?.lines).toEqual([]);
        expect(bare?.points).toHaveLength(8);
    });

    it('draws a gauge with no extreme threshold', () => {
        const some = buildChart({ ...gauge, thresholds: { aboveNormal: 1650, severe: 2124 } }, NOW);
        expect(some?.lines.map((l) => l.key)).toEqual(['aboveNormal', 'severe']);
    });

    it('draws one period, and a flat forecast, without a division by zero', () => {
        const one = buildChart({ ...gauge, thresholds: undefined, periods: [gauge.periods[0]] }, NOW);
        expect(one?.points).toHaveLength(1);
        const flat = buildChart({ ...gauge, thresholds: undefined, periods: gauge.periods.map((p) => ({ ...p, value: 100 })) }, NOW);
        for (const point of flat?.points ?? []) expect(Number.isFinite(point.y)).toBe(true);
        expect(`${flat?.line}${flat?.area}`).not.toMatch(/NaN|Infinity/);
    });

    it('has nothing to draw without a forecast', () => {
        expect(buildChart({ ...gauge, periods: [] }, NOW)).toBeUndefined();
    });

    it('closes the area down to the bottom of the plot', () => {
        expect(chart?.area).toMatch(new RegExp(`L[\\d.]+,${chart!.plot.bottom} L[\\d.]+,${chart!.plot.bottom} Z$`));
    });
});

describe('phaseOf and peakOf', () => {
    it('says what is over, what is going on and what is to come', () => {
        expect(gauge.periods.map((p) => phaseOf(p, NOW))).toEqual(['past', 'past', 'current', 'future', 'future', 'future', 'future', 'future']);
    });

    it('finds the highest value that is not over, and not one that is', () => {
        expect(peakOf(gauge, NOW)?.value).toBe(2170.2);
        const later = Date.parse('2026-12-13T12:00:00Z');
        // Saturday's period is over by Sunday afternoon, so the peak is Sunday's
        expect(peakOf(gauge, later)?.value).toBe(2134.8);
        expect(peakOf(gauge, Date.parse('2026-12-30T00:00:00Z'))).toBeUndefined();
    });
});

describe('format', () => {
    it('writes a number the way the size of it asks for', () => {
        expect(formatValue(2170.2)).toBe((2170).toLocaleString());
        expect(formatValue(12.34)).toBe((12.3).toLocaleString(undefined, { minimumFractionDigits: 1 }));
    });

    it('says how long ago', () => {
        expect(ago(NOW - 20 * 1000, NOW)).toBe('just now');
        expect(ago(NOW - 12 * 60 * 1000, NOW)).toBe('12 minutes ago');
        expect(ago(NOW - 60 * 60 * 1000, NOW)).toBe('1 hour ago');
        expect(ago(NOW - 2 * 3600 * 1000, NOW)).toBe('2 hours ago');
        expect(ago(NOW - 3 * 86400 * 1000, NOW)).toBe('3 days ago');
        expect(ago(NOW + 5000, NOW)).toBe('in the future');
    });

    it('writes the start of a period in the time zone it is asked for, with the zone or without it', () => {
        // Thursday 10/12 00:00 UTC is 13:00 in Auckland, where it is summer time
        const start = Date.parse('2026-12-10T00:00:00Z');
        expect(formatDay(start, 'Pacific/Auckland', false)).toBe('Thu 10/12 13:00');
        expect(formatDay(start, 'UTC', false)).toBe('Thu 10/12 00:00');
        expect(formatDay(start, 'UTC')).toMatch(/^Thu 10\/12 00:00 \S+$/);
        expect(zoneName(start, 'UTC')).toMatch(/UTC|GMT/);
    });

    it('names the trend', () => {
        expect(trendName('RISE')).toBe('Rising');
        expect(trendName('FALL')).toBe('Falling');
        expect(trendName('NO_CHANGE')).toBe('Steady');
        expect(trendName('SOMETHING')).toBeUndefined();
        expect(trendName(undefined)).toBeUndefined();
    });
});
