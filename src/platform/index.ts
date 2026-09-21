import { preferences } from './storage.ts';
// Platform capabilities are injected at the composition root; UI never imports native plugins.
export type CapabilityResult = 'unsupported' | 'granted' | 'denied';
export interface PlatformServices {
  kind: 'web' | 'android' | 'ios';
  preferences: {
    get(key: string): string | null;
    set(key: string, value: string): void;
    remove(key: string): void;
  };
  notifications: { requestPermission(): Promise<CapabilityResult> };
  backgroundSync: { schedule(): Promise<CapabilityResult> };
}
export const platform: PlatformServices = {
  kind: 'web',
  preferences: {
    get: (key) => preferences(localStorage).get(key),
    set: (key, value) => preferences(localStorage).set(key, value),
    remove: (key) => preferences(localStorage).remove(key),
  },
  // Push registration and native scheduling will be implemented with their own adapters.
  notifications: { requestPermission: async () => 'unsupported' },
  backgroundSync: { schedule: async () => 'unsupported' },
};
