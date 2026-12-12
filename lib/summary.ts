import type { FloodGauge, FloodPeriod } from './parse.ts';

/** Where a forecast period is in relation to now */
export type Phase = 'past' | 'current' | 'future';

export function phaseOf(period: FloodPeriod, now: number): Phase {
    if (period.end <= now) return 'past';
    if (period.start <= now) return 'current';
    return 'future';
}

/** The period with the highest value among those that are not over, which is what the level of the marker is about */
export function peakOf(gauge: FloodGauge, now: number): FloodPeriod | undefined {
    let peak: FloodPeriod | undefined;
    for (const period of gauge.periods) {
        if (phaseOf(period, now) === 'past') continue;
        if (!peak || period.value > peak.value) peak = period;
    }
    return peak;
}
