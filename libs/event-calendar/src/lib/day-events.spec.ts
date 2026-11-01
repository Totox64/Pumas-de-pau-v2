import { groupByDate, visibleInDay } from './day-events';

interface Item {
  readonly id: string;
  readonly startsAt: string;
}

const item = (id: string, startsAt: string): Item => ({ id, startsAt });

describe('groupByDate', () => {
  it('range chaque élément sur le jour de son début, ordre d’entrée conservé', () => {
    const a = item('a', '2026-11-05T23:00');
    const b = item('b', '2026-11-06T10:00');
    const c = item('c', '2026-11-05T08:00');
    const byDate = groupByDate([a, b, c], (i) => i.startsAt);
    expect(byDate.get('2026-11-05')).toEqual([a, c]);
    expect(byDate.get('2026-11-06')).toEqual([b]);
    expect(byDate.size).toBe(2);
  });
});

describe('visibleInDay', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'];

  it('jusqu’à 3 éléments : tous visibles', () => {
    expect(visibleInDay([a, b, c])).toEqual({ shown: [a, b, c], more: 0 });
  });

  it('au-delà de 3 : 2 visibles et le reste en « +N »', () => {
    expect(visibleInDay([a, b, c, d])).toEqual({ shown: [a, b], more: 2 });
  });
});
