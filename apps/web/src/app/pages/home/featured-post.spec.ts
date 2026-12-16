import type { SocialPost } from '@pumas/shared-contracts';
import { pickFeatured } from './featured-post';

function post(id: string, images: string[]): SocialPost {
  return {
    id,
    publishedAt: '2026-12-15T10:00:00.000Z',
    title: `Titre ${id}`,
    text: `Texte ${id}`,
    images,
    links: [{ network: 'facebook', permalink: `https://fb.example/${id}` }],
  };
}

describe('pickFeatured', () => {
  it('liste vide : aucune mise en avant', () => {
    expect(pickFeatured([])).toBeNull();
  });

  it('photo en 2e position : elle passe en grande carte, les autres gardent leur ordre', () => {
    const [a, b, c] = [
      post('a', []),
      post('b', ['x.jpg']),
      post('c', ['y.jpg']),
    ];
    expect(pickFeatured([a, b, c])).toEqual({ main: b, secondary: [a, c] });
  });

  it('photo en 3e position seulement', () => {
    const [a, b, c] = [post('a', []), post('b', []), post('c', ['y.jpg'])];
    expect(pickFeatured([a, b, c])).toEqual({ main: c, secondary: [a, b] });
  });

  it('aucune photo : la plus récente reste en grande carte', () => {
    const [a, b, c] = [post('a', []), post('b', []), post('c', [])];
    expect(pickFeatured([a, b, c])).toEqual({ main: a, secondary: [b, c] });
  });

  it('toutes avec photo : la plus récente reste en grande carte', () => {
    const [a, b, c] = [post('a', ['1']), post('b', ['2']), post('c', ['3'])];
    expect(pickFeatured([a, b, c])).toEqual({ main: a, secondary: [b, c] });
  });

  it('une seule publication sans photo', () => {
    const a = post('a', []);
    expect(pickFeatured([a])).toEqual({ main: a, secondary: [] });
  });
});
