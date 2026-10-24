import { describe, expect, it } from 'vitest';
import {
  SOCIAL_TITLE_MAX_LENGTH,
  type SocialPost,
} from '@pumas/shared-contracts';
import type { FacebookPost, InstagramMedia } from './meta-graph';
import {
  fromFacebookPost,
  fromInstagramMedia,
  mergeFeeds,
  splitTitle,
} from './normalize';

/** The projection under test must keep the item. */
function kept(post: SocialPost | null): SocialPost {
  if (post === null) throw new Error('post écarté à tort');
  return post;
}

describe('splitTitle (première ligne = titre, reste = texte)', () => {
  it('coupe à la première ligne non vide et garde le reste comme texte', () => {
    expect(
      splitTitle('⚾️ Coupe Nouvelle Aquitaine\n\nVictoire !\n\n#pau'),
    ).toEqual({
      title: '⚾️ Coupe Nouvelle Aquitaine',
      text: 'Victoire !\n\n#pau',
    });
  });

  it('ignore les lignes vides et les espaces de tête', () => {
    expect(splitTitle('\n  \n  Titre  \nSuite')).toEqual({
      title: 'Titre',
      text: 'Suite',
    });
  });

  it('donne un texte vide quand il n’y a qu’une ligne', () => {
    expect(splitTitle('Juste un titre')).toEqual({
      title: 'Juste un titre',
      text: '',
    });
  });

  it('tronque un titre trop long avec une ellipse et garde le texte complet', () => {
    const longLine = 'a'.repeat(SOCIAL_TITLE_MAX_LENGTH + 20);
    const result = splitTitle(`${longLine}\nSuite`);

    expect(result.title).toHaveLength(SOCIAL_TITLE_MAX_LENGTH);
    expect(result.title.endsWith('…')).toBe(true);
    expect(result.text).toBe(`${longLine}\nSuite`);
  });

  it('tronque par caractère sans jamais couper un emoji en deux', () => {
    const line = 'a'.repeat(SOCIAL_TITLE_MAX_LENGTH - 2) + '🔥🔥🔥';
    const { title } = splitTitle(line);

    expect(Array.from(title)).toHaveLength(SOCIAL_TITLE_MAX_LENGTH);
    expect(title.endsWith('…')).toBe(true);
    expect(title).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });

  it('compte un titre court riche en emojis comme non tronqué', () => {
    const line = '🔥'.repeat(SOCIAL_TITLE_MAX_LENGTH);

    expect(splitTitle(line)).toEqual({ title: line, text: '' });
  });

  it('renvoie des champs vides pour un texte vide ou absent', () => {
    expect(splitTitle('')).toEqual({ title: '', text: '' });
    expect(splitTitle(undefined)).toEqual({ title: '', text: '' });
  });
});

describe('fromFacebookPost', () => {
  it('projette un post photo avec message', () => {
    expect(
      fromFacebookPost({
        id: '628171470692791_1628777415927872',
        message: 'Coupe NA\n\nVictoire !',
        story: 'Pau Pumas Baseball Softball est à Pau.',
        created_time: '2026-10-18T14:24:27+0000',
        permalink_url: 'https://www.facebook.com/1635081101964170/posts/1',
        full_picture: 'https://scontent.xx.fbcdn.net/photo.jpg',
      }),
    ).toEqual({
      id: '628171470692791_1628777415927872',
      network: 'facebook',
      publishedAt: '2026-10-18T14:24:27.000Z',
      title: 'Coupe NA',
      text: 'Victoire !',
      imageUrl: 'https://scontent.xx.fbcdn.net/photo.jpg',
      permalink: 'https://www.facebook.com/1635081101964170/posts/1',
    });
  });

  it('se rabat sur le résumé automatique (story) quand le message est absent', () => {
    const post = kept(
      fromFacebookPost({
        id: 'p2',
        story: 'Pau Pumas Baseball Softball a ajouté 3 photos.',
        created_time: '2026-10-09T13:19:09+0000',
        permalink_url: 'https://www.facebook.com/p/2',
      }),
    );

    expect(post.title).toBe('Pau Pumas Baseball Softball a ajouté 3 photos.');
    expect(post.text).toBe('');
    expect(post.imageUrl).toBeNull();
  });

  it.each([
    ['sans date', { created_time: undefined }],
    ['avec une date illisible', { created_time: 'pas une date' }],
    ['sans lien', { permalink_url: undefined }],
    ['sans identifiant', { id: undefined }],
  ])('écarte un post %s (null)', (_label, override) => {
    expect(
      fromFacebookPost({
        id: 'p3',
        message: 'ok',
        created_time: '2026-10-09T13:19:09+0000',
        permalink_url: 'https://www.facebook.com/p/3',
        ...override,
      } as unknown as FacebookPost),
    ).toBeNull();
  });
});

describe('fromInstagramMedia', () => {
  it('projette une image avec légende', () => {
    expect(
      fromInstagramMedia({
        id: '18172133275457080',
        caption: 'Coupe NA\n\nVictoire !',
        media_type: 'IMAGE',
        media_url: 'https://scontent.cdninstagram.com/photo.jpg',
        permalink: 'https://www.instagram.com/p/Deo4u13NGOq/',
        timestamp: '2026-10-18T14:24:20+0000',
      }),
    ).toEqual({
      id: '18172133275457080',
      network: 'instagram',
      publishedAt: '2026-10-18T14:24:20.000Z',
      title: 'Coupe NA',
      text: 'Victoire !',
      imageUrl: 'https://scontent.cdninstagram.com/photo.jpg',
      permalink: 'https://www.instagram.com/p/Deo4u13NGOq/',
    });
  });

  it('prend la vignette d’une vidéo plutôt que le fichier vidéo', () => {
    const post = kept(
      fromInstagramMedia({
        id: 'v1',
        media_type: 'VIDEO',
        media_url: 'https://scontent.cdninstagram.com/video.mp4',
        thumbnail_url: 'https://scontent.cdninstagram.com/thumb.jpg',
        permalink: 'https://www.instagram.com/reel/x/',
        timestamp: '2026-10-01T10:00:00+0000',
      }),
    );

    expect(post.imageUrl).toBe('https://scontent.cdninstagram.com/thumb.jpg');
  });

  it('accepte un média sans légende ni image', () => {
    const post = fromInstagramMedia({
      id: 'v2',
      media_type: 'VIDEO',
      permalink: 'https://www.instagram.com/reel/y/',
      timestamp: '2026-10-01T10:00:00+0000',
    });

    expect(post).toMatchObject({ title: '', text: '', imageUrl: null });
  });

  it.each([
    ['sans date', { timestamp: undefined }],
    ['sans lien', { permalink: undefined }],
  ])('écarte un média %s (null)', (_label, override) => {
    expect(
      fromInstagramMedia({
        id: 'm3',
        media_type: 'IMAGE',
        permalink: 'https://www.instagram.com/p/m3/',
        timestamp: '2026-10-01T10:00:00+0000',
        ...override,
      } as unknown as InstagramMedia),
    ).toBeNull();
  });
});

describe('mergeFeeds', () => {
  it('fusionne les réseaux du plus récent au plus ancien', () => {
    const facebook = [
      {
        id: 'f-old',
        message: 'ancien',
        created_time: '2026-10-01T10:00:00+0000',
        permalink_url: 'https://www.facebook.com/p/old',
      },
      {
        id: 'f-new',
        message: 'récent',
        created_time: '2026-10-18T10:00:00+0000',
        permalink_url: 'https://www.facebook.com/p/new',
      },
    ].map((post) => kept(fromFacebookPost(post)));
    const instagram = [
      kept(
        fromInstagramMedia({
          id: 'i-mid',
          caption: 'milieu',
          media_type: 'IMAGE',
          permalink: 'https://www.instagram.com/p/mid/',
          timestamp: '2026-10-10T10:00:00+0000',
        }),
      ),
    ];

    expect(mergeFeeds(facebook, instagram).map((p) => p.id)).toEqual([
      'f-new',
      'i-mid',
      'f-old',
    ]);
  });
});
