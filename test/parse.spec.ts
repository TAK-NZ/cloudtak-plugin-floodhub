import { describe, expect, it } from 'vitest';
import fixture from './fixtures/gauge.json';
import { hasFloodhub, isUnsupported, parseFloodhub } from '../lib/parse.ts';
import type { FloodGauge } from '../lib/parse.ts';

const properties = () => structuredClone(fixture.properties) as Record<string, unknown>;
const element = (props: Record<string, unknown>) => (props.extensions as Record<string, Record<string, unknown>>).floodhub;

function gaugeOf(props: Record<string, unknown>): FloodGauge {
    const result = parseFloodhub(props);
    if (!result || isUnsupported(result)) throw new Error('not a forecast');
    return result.gauge;
}

describe('hasFloodhub', () => {
    it('is true for a marker with the element', () => {
        expect(hasFloodhub(properties())).toBe(true);
    });

    it('is false for a marker without it', () => {
        expect(hasFloodhub({})).toBe(false);
        expect(hasFloodhub({ extensions: {} })).toBe(false);
        expect(hasFloodhub({ extensions: { wasp: { _attributes: { version: '3' } } } })).toBe(false);
        expect(hasFloodhub({ extensions: { floodhub: 'text' } })).toBe(false);
    });
});

describe('parseFloodhub', () => {
    it('reads the gauge from the strings a CoT gives back', () => {
        const gauge = gaugeOf(properties());
        expect(gauge).toMatchObject({
            gaugeId: 'subhybas_5120625060',
            source: 'HYBAS',
            qualityVerified: true,
            severity: 'SEVERE',
            googleSeverity: 'SEVERE',
            trend: 'FALL',
            unit: 'm³/s',
            inundationMap: false,
            issued: Date.parse('2026-12-12T01:33:36.082Z'),
            thresholds: { aboveNormal: 1650.4, severe: 2123.9, extreme: 2791.5 },
        });
        expect(gauge.periods).toHaveLength(8);
        expect(gauge.periods[2]).toEqual({
            start: Date.parse('2026-12-12T00:00:00.000Z'),
            end: Date.parse('2026-12-13T00:00:00.000Z'),
            value: 2170.2,
            severity: 'SEVERE',
            lead: 0,
            confidence: 'High',
        });
    });

    it('has no lead time or confidence for a period that began before the forecast', () => {
        const first = gaugeOf(properties()).periods[0];
        expect(first.lead).toBeUndefined();
        expect(first.confidence).toBeUndefined();
    });

    it('reads numbers and booleans as they are when the element did not go through XML', () => {
        const props = properties();
        Object.assign((element(props)._attributes as Record<string, unknown>), { qualityVerified: 'false' });
        expect(gaugeOf(props).qualityVerified).toBe(false);
        (element(props).thresholds as { _attributes: Record<string, unknown> })._attributes = { aboveNormal: 1, severe: 2 };
        expect(gaugeOf(props).thresholds).toEqual({ aboveNormal: 1, severe: 2, extreme: undefined });
    });

    it('reads a gauge with a single period, which XML gives back as an object and not a list', () => {
        const props = properties();
        element(props).period = (element(props).period as unknown[])[2];
        expect(gaugeOf(props).periods).toHaveLength(1);
    });

    it('has no thresholds when the gauge has none, and no extreme one when Flood Hub gave none', () => {
        const props = properties();
        delete element(props).thresholds;
        expect(gaugeOf(props).thresholds).toBeUndefined();
        element(props).thresholds = { _attributes: { aboveNormal: '1', severe: '2' } };
        expect(gaugeOf(props).thresholds?.extreme).toBeUndefined();
    });

    it('leaves out a period that has no time or no number, and keeps the others', () => {
        const props = properties();
        const periods = element(props).period as Array<{ _attributes: Record<string, unknown> }>;
        periods[0]._attributes.value = 'high';
        delete periods[1]._attributes.start;
        periods[2]._attributes.end = 'later';
        const gauge = gaugeOf(props);
        expect(gauge.periods).toHaveLength(6);
        // A period without an end is a day long
        expect(gauge.periods[0].end - gauge.periods[0].start).toBe(24 * 3600 * 1000);
    });

    it('puts the periods in time order', () => {
        const props = properties();
        (element(props).period as unknown[]).reverse();
        const starts = gaugeOf(props).periods.map((p) => p.start);
        expect(starts).toEqual([...starts].sort((a, b) => a - b));
    });

    it('does not trust a level it does not know', () => {
        const props = properties();
        (element(props)._attributes as Record<string, unknown>).severity = 'MAYBE';
        expect(gaugeOf(props).severity).toBe('UNKNOWN');
    });

    it('says which version it cannot read', () => {
        const props = properties();
        (element(props)._attributes as Record<string, unknown>).version = '2';
        const result = parseFloodhub(props);
        expect(result && isUnsupported(result) && result.unsupportedVersion).toBe('2');
        delete (element(props)._attributes as Record<string, unknown>).version;
        const unknown = parseFloodhub(props);
        expect(unknown && isUnsupported(unknown) && unknown.unsupportedVersion).toBe('unknown');
    });

    it('is undefined for a marker that is not a gauge', () => {
        expect(parseFloodhub({})).toBeUndefined();
    });
});
