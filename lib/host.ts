import type { Component } from 'vue';
import type { PluginAPI } from '@tak-ps/cloudtak';

/** The tab on a marker's page. Only the TAK-NZ fork of CloudTAK has it */
export interface CoTTabHost {
    add(tab: {
        key: string;
        label: string;
        icon?: Component;
        component: Component;
        match?: (feature: { id: string; properties: Record<string, unknown> }) => boolean;
        position?: 'first' | 'last';
        default?: boolean;
    }): void;
    remove(key: string): void;
}

export function tabsOf(api: PluginAPI): CoTTabHost | undefined {
    return (api as unknown as { cotTabs?: CoTTabHost }).cotTabs;
}
