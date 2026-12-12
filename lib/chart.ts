import type { FloodGauge, FloodPeriod, Severity } from './parse.ts';
import { formatAxisDate, formatValue } from './format.ts';

export interface ChartPoint {
    x: number;
    y: number;
    period: FloodPeriod;
}

export interface ChartLine {
    key: 'aboveNormal' | 'severe' | 'extreme';
    severity: Severity;
    value: number;
    y: number;
}

export interface ChartTick {
    pos: number;
    label: string;
}

export interface ChartModel {
    width: number;
    height: number;
    plot: { left: number; top: number; right: number; bottom: number };
    points: ChartPoint[];
    /** The forecast as a line, and as an area down to the bottom of the plot */
    line: string;
    area: string;
    /** Where now is on the horizontal axis. Undefined when it is before the first point or there is nothing to show */
    nowX?: number;
    /** Where the past ends and the forecast starts: now, or an edge of the plot when now is outside the chart */
    split: number;
    lines: ChartLine[];
    xTicks: ChartTick[];
    yTicks: ChartTick[];
}

export interface ChartOptions {
    width?: number;
    height?: number;
    /** The time zone of the dates on the axis, the viewer's unless one is given */
    timeZone?: string;
}

const MARGIN = { left: 46, right: 12, top: 12, bottom: 24 };
/** The least room between two dates on the axis, in pixels */
const MIN_LABEL_GAP = 46;
const TARGET_Y_TICKS = 4;
const DAY = 24 * 3600 * 1000;

/** A step of 1, 2, 2.5 or 5 times a power of ten that is close to `raw` */
export function niceStep(raw: number): number {
    if (!(raw > 0) || !Number.isFinite(raw)) return 1;
    const magnitude = 10 ** Math.floor(Math.log10(raw));
    const fraction = raw / magnitude;
    const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
    return nice * magnitude;
}

function path(points: Array<{ x: number; y: number }>): string {
    return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

/**
 * The geometry of the forecast chart, in the pixels of its own coordinate system, so the component only has to draw it
 *
 * Each value is plotted at the start of its period. The vertical axis runs over the values and the thresholds with some
 * room, so a threshold line is always in view, and it does not start at 0, as Flood Hub's own chart does not.
 */
export function buildChart(gauge: FloodGauge, now: number, opts: ChartOptions = {}): ChartModel | undefined {
    const periods = gauge.periods;
    if (periods.length === 0) return undefined;
    const width = opts.width ?? 360;
    const height = opts.height ?? 220;
    const plot = { left: MARGIN.left, top: MARGIN.top, right: width - MARGIN.right, bottom: height - MARGIN.bottom };

    const first = periods[0];
    const last = periods[periods.length - 1];
    const startTime = first.start;
    // Now is inside the chart while it is inside the last period, so the line is not cut off before it
    let endTime = Math.max(last.start, Math.min(now, last.end));
    // A lone period is drawn over its own day
    if (endTime <= startTime) endTime = startTime + DAY;
    const x = (t: number): number => plot.left + (plot.right - plot.left) * (t - startTime) / (endTime - startTime);

    const limits = gauge.thresholds
        ? [gauge.thresholds.aboveNormal, gauge.thresholds.severe, ...(gauge.thresholds.extreme !== undefined ? [gauge.thresholds.extreme] : [])]
        : [];
    const values = periods.map((p) => p.value);
    let low = Math.min(...values, ...(limits.length ? [limits[0]] : []));
    let high = Math.max(...values, ...limits);
    if (high === low) {
        // A flat line gets a range of its own, or the scale would have no height
        const spread = Math.abs(high) * 0.1 || 1;
        low -= spread;
        high += spread;
    }
    const pad = (high - low) * 0.1;
    low = Math.max(0, low - pad);
    high += pad;
    const y = (v: number): number => plot.bottom - (plot.bottom - plot.top) * (v - low) / (high - low);

    const points = periods.map((period) => ({ x: x(period.start), y: y(period.value), period }));
    const line = path(points);
    const area = `${line} L${points[points.length - 1].x.toFixed(1)},${plot.bottom} L${points[0].x.toFixed(1)},${plot.bottom} Z`;

    const lines: ChartLine[] = [];
    if (gauge.thresholds) {
        lines.push({ key: 'aboveNormal', severity: 'ABOVE_NORMAL', value: gauge.thresholds.aboveNormal, y: y(gauge.thresholds.aboveNormal) });
        lines.push({ key: 'severe', severity: 'SEVERE', value: gauge.thresholds.severe, y: y(gauge.thresholds.severe) });
        if (gauge.thresholds.extreme !== undefined) {
            lines.push({ key: 'extreme', severity: 'EXTREME', value: gauge.thresholds.extreme, y: y(gauge.thresholds.extreme) });
        }
    }

    const step = niceStep((high - low) / TARGET_Y_TICKS);
    const yTicks: ChartTick[] = [];
    for (let v = Math.ceil(low / step) * step; v <= high; v += step) {
        yTicks.push({ pos: y(v), label: formatValue(v) });
    }

    // One date per period, as many as fit
    const xTicks: ChartTick[] = [];
    let lastX = -Infinity;
    for (const point of points) {
        if (point.x - lastX < MIN_LABEL_GAP) continue;
        xTicks.push({ pos: point.x, label: formatAxisDate(point.period.start, opts.timeZone) });
        lastX = point.x;
    }

    const nowX = now >= startTime && now <= endTime ? x(now) : undefined;
    const split = nowX ?? (now < startTime ? plot.left : plot.right);
    return { width, height, plot, points, line, area, nowX, split, lines, xTicks, yTicks };
}
