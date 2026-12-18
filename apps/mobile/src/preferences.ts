import { PREFERENCE_KEY, readPreferences, type DisplayPreferences } from '@pos/constants';
interface Storage {
  getItemSync(key: string): string | null;
  setItemSync(key: string, value: string): void;
}

export function load(storage: Storage): DisplayPreferences {
  try {
    return readPreferences(storage.getItemSync(PREFERENCE_KEY));
  } catch {
    return readPreferences(null);
  }
}
export function save(storage: Storage, prefs: DisplayPreferences): boolean {
  try {
    storage.setItemSync(PREFERENCE_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}
