import storage from 'expo-sqlite/kv-store';
import { request, vault } from './terminal';
type Handler = (error: Error, fatal?: boolean) => void;
const utils = (
  globalThis as typeof globalThis & {
    ErrorUtils?: { getGlobalHandler: () => Handler; setGlobalHandler: (fn: Handler) => void };
  }
).ErrorUtils;
const send = (kind: string) => request('telemetry', { source: 'android', kind });
if (utils) {
  const original = utils.getGlobalHandler();
  utils.setGlobalHandler((error, fatal) => {
    try {
      if (fatal) storage.setItemSync('cms.js-fatal', '1');
      else void send(error instanceof TypeError ? 'TypeError' : 'Error').catch(() => undefined);
    } finally {
      original(error, fatal);
    }
  });
}
async function previousExit() {
  if (storage.getItemSync('cms.js-fatal')) {
    await send('Fatal');
    storage.removeItemSync('cms.js-fatal');
  }
  const crash = await vault.lastCrash?.();
  if (!crash || crash === storage.getItemSync('cms.last-crash')) return;
  const kind = crash.split(':')[1];
  if (kind) {
    await send(kind);
    storage.setItemSync('cms.last-crash', crash);
  }
}
void previousExit().catch(() => undefined);
