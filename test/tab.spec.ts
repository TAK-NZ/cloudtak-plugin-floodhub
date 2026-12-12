import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import type { PluginAPI } from '@tak-ps/cloudtak';
import fixture from './fixtures/gauge.json';
import FloodTab from '../lib/FloodTab.vue';
import plugin from '../index.ts';

const NOW = Date.parse('2026-12-12T04:21:18.303Z');

const feature = () => ({ id: fixture.id, properties: structuredClone(fixture.properties) as Record<string, unknown> });

describe('FloodTab', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(NOW);
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('shows the level, the peak, the chart, the thresholds, the forecast and the gauge', () => {
        const wrapper = mount(FloodTab, { props: { feature: feature() } });
        const text = wrapper.text();
        expect(text).toContain('Severe');
        expect(text).toContain('Falling');
        expect(text).toContain(`Peak ${(2170).toLocaleString()} m³/s`);
        expect(text).toContain('+0d, High confidence');
        expect(text).toContain('Forecast issued 3 hours ago');
        expect(text).toContain('Discharge in m³/s');
        // The thresholds, as Flood Hub's legend has them
        for (const name of ['Above normal', 'Severe', 'Extreme']) expect(text).toContain(name);
        expect(text).toContain((2124).toLocaleString());
        expect(text).toContain('Higher-confidence gauge');
        expect(text).toContain('subhybas_5120625060');
        expect(text).toContain('HYBAS');
        expect(text).toContain('-46.168750,169.635417');
        expect(text).toContain('None');
        expect(wrapper.find('svg.flood-chart').exists()).toBe(true);
        expect(wrapper.findAll('tbody tr')).toHaveLength(8);
    });

    it('marks the period that is going on, and nothing else', () => {
        const wrapper = mount(FloodTab, { props: { feature: feature() } });
        const rows = wrapper.findAll('tbody tr');
        expect(rows.filter((row) => row.text().includes('Now'))).toHaveLength(1);
        expect(rows[2].text()).toContain('Now');
        expect(rows[0].classes()).toContain('text-secondary');
        expect(rows[3].classes()).not.toContain('text-secondary');
    });

    it('moves the chart on with the clock', async () => {
        const wrapper = mount(FloodTab, { props: { feature: feature() } });
        const nowAt = () => wrapper.find('.flood-chart-now').attributes('x1');
        const before = nowAt();
        await vi.advanceTimersByTimeAsync(6 * 3600 * 1000);
        expect(nowAt()).not.toBe(before);
        wrapper.unmount();
    });

    it('says when the gauge is lower-confidence, and when it has no forecast', () => {
        const props = feature();
        const element = (props.properties.extensions as Record<string, { _attributes: Record<string, unknown>; period?: unknown }>).floodhub;
        element._attributes.qualityVerified = 'false';
        element.period = [];
        const text = mount(FloodTab, { props: { feature: props } }).text();
        expect(text).toContain('Lower-confidence gauge');
        expect(text).toContain('This gauge has no forecast.');
    });

    it('says what Flood Hub reports when it differs from the level shown', () => {
        const props = feature();
        const attributes = (props.properties.extensions as Record<string, { _attributes: Record<string, unknown> }>).floodhub._attributes;
        attributes.severity = 'ABOVE_NORMAL';
        attributes.googleSeverity = 'SEVERE';
        expect(mount(FloodTab, { props: { feature: props } }).text()).toContain('Flood Hub status: Severe');
    });

    it('does not guess at a version it does not know', () => {
        const props = feature();
        (props.properties.extensions as Record<string, { _attributes: Record<string, unknown> }>).floodhub._attributes.version = '9';
        const text = mount(FloodTab, { props: { feature: props } }).text();
        expect(text).toContain('Another forecast version');
        expect(text).toContain('version 9');
    });

    it('says so for a marker without a forecast', () => {
        const text = mount(FloodTab, { props: { feature: { id: 'x', properties: {} } } }).text();
        expect(text).toContain('no Flood Hub forecast');
    });

    it('names a water level as one', () => {
        const props = feature();
        (props.properties.extensions as Record<string, { _attributes: Record<string, unknown> }>).floodhub._attributes.unit = 'm';
        expect(mount(FloodTab, { props: { feature: props } }).text()).toContain('Water level in m');
    });
});

describe('plugin', () => {
    function fakeApi() {
        type Tab = { key: string; match?: (f: { id: string; properties: Record<string, unknown> }) => boolean; position?: string; default?: boolean };
        const tabs = new Map<string, Tab>();
        const cotTabs = {
            add: vi.fn((tab: Tab) => { tabs.set(tab.key, tab); }),
            remove: vi.fn((key: string) => { tabs.delete(key); }),
        };
        return { api: { cotTabs } as unknown as PluginAPI, tabs, cotTabs };
    }

    it('adds a tab in front, open by default, for gauges only, and takes it away', async () => {
        const { api, tabs, cotTabs } = fakeApi();
        const instance = await plugin.install({} as never, api);
        await instance.enable();
        const tab = tabs.get('flood');
        expect(tab?.position).toBe('first');
        expect(tab?.default).toBe(true);
        expect(tab?.match?.(feature())).toBe(true);
        expect(tab?.match?.({ id: 'x', properties: {} })).toBe(false);
        await instance.disable();
        expect(cotTabs.remove).toHaveBeenCalledWith('flood');
        expect(tabs.size).toBe(0);
    });

    it('does nothing, and does not fail, on a CloudTAK without marker tabs', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const instance = await plugin.install({} as never, {} as PluginAPI);
        await expect(instance.enable()).resolves.toBeUndefined();
        await expect(instance.disable()).resolves.toBeUndefined();
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
    });
});
