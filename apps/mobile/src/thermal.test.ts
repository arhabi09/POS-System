import { expect, it, vi } from 'vitest';
import { thermal, queue } from './thermal';
const send = vi.hoisted(() => vi.fn());
vi.mock('react-native', () => ({ Platform: { Version: 33 }, PermissionsAndroid: {} }));
vi.mock('./terminal', () => {
  let stored = '[]';
  return {
    vault: {
      thermal: send,
      paper: () => Promise.resolve('{"id":"usb:1","width":58}'),
      printQueue: () => Promise.resolve(stored),
      saveQueue: (value: string) => {
        stored = value;
        return Promise.resolve();
      },
    },
  };
});
it('retains the original number once across disconnects, then clears after a successful retry', async () => {
  const receipt = 'R-00019\n' + 'x'.repeat(33);
  send
    .mockRejectedValueOnce(Error())
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce(undefined);
  await expect(thermal(receipt)).rejects.toThrow();
  await expect(thermal(receipt)).rejects.toThrow();
  expect(await queue()).toEqual([receipt]);
  await thermal('', true);
  expect(send).toHaveBeenLastCalledWith('usb:1', 'R-00019\n' + 'x'.repeat(32) + '\nx', false);
  expect(await queue()).toEqual([]);
});
