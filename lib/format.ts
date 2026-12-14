import { hostTime } from './hostTime.ts';
import type { Severity } from './parse.ts';

/** The levels as the callsign and remarks of the marker name them */
const NAMES: Record<Severity, string> = {
    NO_FLOODING: 'No flooding',
    ABOVE_NORMAL: 'Above normal',
    SEVERE: 'Severe',
    EXTREME: 'Extreme',
    UNKNOWN: 'Unknown',
};

/** The colours etl-floodhub gives the marker of each level, so the tab and the map agree */
const COLOURS: Record<Severity, string> = {
    NO_FLOODING: '#2fb344',
    ABOVE_NORMAL: '#ff7700',
    SEVERE: '#ff0000',
    EXTREME: '#7f007f',
    UNKNOWN: '#777777',
};

export function severityName(severity: Severity): string {
    return NAMES[severity];
}

export function severityColour(severity: Severity): string {
    return COLOURS[severity];
}

/** A discharge is shown without decimals once it is large, a water level with one */
export function formatValue(value: number): string {
    return value.toLocaleString(undefined, { maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 1 });
}

/** The parts of a time as the viewer's locale writes them, in the viewer's time zone unless one is given */
function parts(ms: number, timeZone: string | undefined, zone: boolean): (type: string) => string {
    const found = new Intl.DateTimeFormat(undefined, {
        timeZone,
        weekday: 'short',
        day: 'numeric',
        month: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        ...(zone ? { timeZoneName: 'short' as const } : {}),
    }).formatToParts(new Date(ms));
    return (type) => found.find((p) => p.type === type)?.value ?? '';
}

/** The time zone and the clock of the settings of the app, when the app has them: `2026-12-12 13:00 NZDT`, or without the zone `2026-12-12 13:00` */
function appDay(ms: number, zone: boolean): string | undefined {
    if (zone) return hostTime(ms, 'full');
    const date = hostTime(ms, 'date');
    const time = hostTime(ms, 'time');
    return date !== undefined && time !== undefined ? `${date} ${time}` : undefined;
}
/**
 * `Sat 12/12 13:00 NZDT`: the time a forecast period starts. Without the zone it is `Sat 12/12 13:00`. In the time zone and on the
 * clock of the settings of the app when it has them (`2026-12-12 13:00 NZDT`), unless a time zone is given
 */
export function formatDay(ms: number, timeZone?: string, zone = true): string {
    const app = timeZone === undefined ? appDay(ms, zone) : undefined;
    if (app !== undefined) return app;
    const part = parts(ms, timeZone, zone);
    return `${part('weekday')} ${part('day')}/${part('month')} ${part('hour')}:${part('minute')}${zone ? ` ${part('timeZoneName')}` : ''}`;
}

/** `NZDT`: the name of the time zone at that time, which changes with daylight saving */
export function zoneName(ms: number, timeZone?: string): string {
    // The zone is the last word of a time that names it
    const app = timeZone === undefined ? hostTime(ms, 'full')?.split(' ').pop() : undefined;
    if (app) return app;
    return parts(ms, timeZone, true)('timeZoneName');
}

/** `12/12`, for the axis of the chart */
export function formatAxisDate(ms: number, timeZone?: string): string {
    const app = timeZone === undefined ? hostTime(ms, 'day') : undefined;
    if (app !== undefined) return app;
    return new Intl.DateTimeFormat(undefined, { timeZone, day: 'numeric', month: 'numeric' }).format(new Date(ms));
}

/** `2 hours ago` */
export function ago(ms: number, now: number): string {
    const seconds = Math.round((now - ms) / 1000);
    if (seconds < 0) return 'in the future';
    if (seconds < 90) return 'just now';
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} minutes ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 36) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
    const days = Math.round(hours / 24);
    return `${days} days ago`;
}

/** Flood Hub's forecast trend as a word */
export function trendName(trend: string | undefined): string | undefined {
    switch (trend) {
        case 'RISE': return 'Rising';
        case 'FALL': return 'Falling';
        case 'NO_CHANGE': return 'Steady';
        default: return undefined;
    }
}

/** The position as Flood Hub writes it: `-46.168750,169.635417` */
export function formatLatLng(lat: number, lng: number): string {
    return `${lat.toFixed(6)},${lng.toFixed(6)}`;
}
