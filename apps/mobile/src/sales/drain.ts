import { pushResult } from '@pos/contracts';
import { type Binding, request } from '../terminal';
import { sendCustomers } from './customers';
import { openSalesDb, outboxStore, type SalesDb } from './db';
import { pushOutbox } from './outbox';
export async function drain(binding: Binding, token: string, db?: SalesDb) {
  const d = db ?? (await openSalesDb(binding.tid)),
    did = binding.did;
  await sendCustomers(d, token, did);
  await pushOutbox(outboxStore(d), async (events) =>
    pushResult.parse(
      await request(
        'sync/push',
        { deviceId: did, schemaVersion: 1, deviceTime: new Date().toISOString(), events },
        token,
        did,
      ),
    ),
  );
}
