import { FakeR2Bucket } from '../testing/fake-bindings';
import { deleteTicketObjects, ticketStorageLimit } from './ticket-storage';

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

describe('deleteTicketObjects', () => {
  afterEach(() => vi.restoreAllMocks());

  it('supprime les objets', async () => {
    const bucket = new FakeR2Bucket();
    await bucket.put('expense-tickets/a.jpg', new Uint8Array([1]));
    await bucket.put('expense-tickets/b.pdf', new Uint8Array([1]));
    await deleteTicketObjects(bucket as unknown as R2Bucket, [
      'expense-tickets/a.jpg',
    ]);
    expect(bucket.keys()).toEqual(['expense-tickets/b.pdf']);
  });

  it('un échec R2 est journalisé avec les clés, sans être levé', async () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const bucket = new FakeR2Bucket();
    bucket.failingDelete = true;
    await deleteTicketObjects(bucket as unknown as R2Bucket, [
      'expense-tickets/a.jpg',
    ]);
    expect(error.mock.calls.flat()).toContainEqual(['expense-tickets/a.jpg']);
  });

  it('aucune clé : R2 n’est pas appelé', async () => {
    const bucket = new FakeR2Bucket();
    bucket.failingDelete = true;
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    await deleteTicketObjects(bucket as unknown as R2Bucket, []);
    expect(error).not.toHaveBeenCalled();
  });
});
