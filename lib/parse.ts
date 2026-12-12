import { ELEMENT, SUPPORTED_VERSION } from './constants.ts';

/** The levels Flood Hub reports, as etl-floodhub names them */
export type Severity = 'NO_FLOODING' | 'ABOVE_NORMAL' | 'SEVERE' | 'EXTREME' | 'UNKNOWN';

/** One forecast period. Flood Hub's value is for the 24 hours from `start` */
export interface FloodPeriod {
    /** Milliseconds since the epoch */
    start: number;
    end: number;
    value: number;
    /** The level this value reaches. Undefined when it is below every threshold */
    severity?: Severity;
    /** Local days after the forecast was issued, and how far to trust it (High, Medium or Low) */
    lead?: number;
    confidence?: string;
}

export interface FloodThresholds {
    aboveNormal: number;
    severe: number;
    /** Flood Hub does not always give one */
    extreme?: number;
}

export interface FloodGauge {
    gaugeId: string;
    source?: string;
    qualityVerified: boolean;
    /** The level to show. It is Flood Hub's, unless that comes from a period that is over, see `googleSeverity` */
    severity: Severity;
    googleSeverity?: Severity;
    trend?: string;
    /** As shown: `m³/s`, or `m` for a gauge that reports a water level */
    unit: string;
    /** Milliseconds since the epoch */
    issued?: number;
    inundationMap?: boolean;
    thresholds?: FloodThresholds;
    /** In time order */
    periods: FloodPeriod[];
}

export type FloodResult = { gauge: FloodGauge } | { unsupportedVersion: string };

const SEVERITIES: readonly string[] = ['NO_FLOODING', 'ABOVE_NORMAL', 'SEVERE', 'EXTREME', 'UNKNOWN'];

type Node = Record<string, unknown>;

function isNode(value: unknown): value is Node {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The attribute of an element in the shape the API carries a detail element in: `{ _attributes: { name: value } }` */
function attribute(element: unknown, name: string): unknown {
    if (!isNode(element) || !isNode(element._attributes)) return undefined;
    return element._attributes[name];
}

/** XML has no numbers, so a value read back from a CoT is a string. A missing or malformed one is undefined, never NaN */
function number(value: unknown): number | undefined {
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
    if (typeof value !== 'string' || value.trim() === '') return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
}

function text(value: unknown): string | undefined {
    if (typeof value === 'string') return value.length ? value : undefined;
    if (typeof value === 'number') return String(value);
    return undefined;
}

function bool(value: unknown): boolean | undefined {
    if (typeof value === 'boolean') return value;
    if (value === 'true') return true;
    if (value === 'false') return false;
    return undefined;
}

function time(value: unknown): number | undefined {
    const raw = text(value);
    if (!raw) return undefined;
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : undefined;
}

function severity(value: unknown): Severity | undefined {
    const raw = text(value);
    return raw !== undefined && SEVERITIES.includes(raw) ? raw as Severity : undefined;
}

/** A detail element that repeats is a list when there are several and a single object when there is one */
function list(value: unknown): unknown[] {
    if (Array.isArray(value)) return value;
    return value === undefined ? [] : [value];
}

/** Whether a marker is a gauge this plugin can show a tab for. Cheap, as it runs for every marker that is opened */
export function hasFloodhub(properties: Record<string, unknown>): boolean {
    const extensions = properties.extensions;
    return isNode(extensions) && isNode(extensions[ELEMENT]);
}

/**
 * Read the forecast of a gauge from the marker's properties
 *
 * Returns undefined for a marker that is not a gauge. A period that is missing a time or a value is left out, so one
 * malformed period does not hide the others.
 */
export function parseFloodhub(properties: Record<string, unknown>): FloodResult | undefined {
    if (!hasFloodhub(properties)) return undefined;
    const element = (properties.extensions as Node)[ELEMENT];
    const version = text(attribute(element, 'version')) ?? '';
    if (version !== SUPPORTED_VERSION) return { unsupportedVersion: version || 'unknown' };

    const periods: FloodPeriod[] = [];
    for (const raw of list((element as Node).period)) {
        const start = time(attribute(raw, 'start'));
        const end = time(attribute(raw, 'end'));
        const value = number(attribute(raw, 'value'));
        if (start === undefined || value === undefined) continue;
        periods.push({
            start,
            // A period is a day long when the end is missing
            end: end ?? start + 24 * 3600 * 1000,
            value,
            severity: severity(attribute(raw, 'severity')),
            lead: number(attribute(raw, 'lead')),
            confidence: text(attribute(raw, 'confidence')),
        });
    }
    periods.sort((a, b) => a.start - b.start);

    const levels = isNode(element) ? (element as Node).thresholds : undefined;
    const aboveNormal = number(attribute(levels, 'aboveNormal'));
    const severe = number(attribute(levels, 'severe'));
    const thresholds = aboveNormal !== undefined && severe !== undefined
        ? { aboveNormal, severe, extreme: number(attribute(levels, 'extreme')) }
        : undefined;

    return {
        gauge: {
            gaugeId: text(attribute(element, 'gaugeId')) ?? '',
            source: text(attribute(element, 'source')),
            qualityVerified: bool(attribute(element, 'qualityVerified')) ?? false,
            severity: severity(attribute(element, 'severity')) ?? 'UNKNOWN',
            googleSeverity: severity(attribute(element, 'googleSeverity')),
            trend: text(attribute(element, 'trend')),
            unit: text(attribute(element, 'unit')) ?? '',
            issued: time(attribute(element, 'issued')),
            inundationMap: bool(attribute(element, 'inundationMap')),
            thresholds,
            periods,
        },
    };
}

export function isUnsupported(result: FloodResult): result is { unsupportedVersion: string } {
    return 'unsupportedVersion' in result;
}
