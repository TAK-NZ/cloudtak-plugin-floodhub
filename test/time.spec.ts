import { afterEach, describe, expect, it } from 'vitest';
import type { PluginAPI } from '@tak-ps/cloudtak';
import { formatAxisDate, formatDay, zoneName } from '../lib/format.ts';
import { useHostTime } from '../lib/hostTime.ts';

const START = Date.parse('2026-12-10T00:00:00.000Z');
const app = (answers: Record<string, string>) => ({ time: { format: (_input: unknown, format = 'full') => answers[format] ?? '' } }) as unknown as PluginAPI;

describe('the times of the forecast', () => {
    afterEach(() => useHostTime({} as PluginAPI));

    it('are the ones of the app, with the zone named once, when the app has a formatter', () => {
        useHostTime(app({ full: '2026-12-10 13:00 NZDT', date: '2026-12-10', time: '13:00', day: '10 Dec' }));
        expect(formatDay(START)).toBe('2026-12-10 13:00 NZDT');
        // The table has the zone in its header, so a row has none
        expect(formatDay(START, undefined, false)).toBe('2026-12-10 13:00');
        expect(zoneName(START)).toBe('NZDT');
        expect(formatAxisDate(START)).toBe('10 Dec');
    });

    it('keep the time zone that is asked for, whatever the app says', () => {
        useHostTime(app({ full: 'from the app', date: 'from the app', time: 'from the app', day: 'from the app' }));
        expect(formatDay(START, 'Pacific/Auckland', false)).toBe('Thu 10/12 13:00');
        expect(zoneName(START, 'UTC')).toMatch(/UTC|GMT/);
        expect(formatAxisDate(START, 'UTC')).not.toBe('from the app');
    });

    it('are the viewer\'s own when the app has no formatter, as in an older CloudTAK', () => {
        useHostTime({} as PluginAPI);
        expect(formatDay(START, 'Pacific/Auckland', false)).toBe('Thu 10/12 13:00');
        expect(formatDay(START)).toMatch(/\d\d:\d\d/);
    });
});
