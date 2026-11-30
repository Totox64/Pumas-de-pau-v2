import { ticketStorageLimit } from './ticket-storage';

describe('ticketStorageLimit', () => {
  it('lit un entier positif', () => {
    expect(
      ticketStorageLimit({ EXPENSE_TICKETS_MAX_BYTES: '8000000000' }),
    ).toBe(8_000_000_000);
  });

  it('vaut 0 si la variable est absente ou illisible', () => {
    for (const value of [undefined, '', 'abc', '-5', '1.5', '1e9', '0x10']) {
      expect(ticketStorageLimit({ EXPENSE_TICKETS_MAX_BYTES: value })).toBe(0);
    }
  });
});
