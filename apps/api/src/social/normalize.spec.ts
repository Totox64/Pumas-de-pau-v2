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
  SOCIAL_IMAGES_PER_POST,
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

  it.each([
    ['un drapeau', '🇫🇷'],
    ['une séquence ZWJ', '👨‍👩‍👧'],
    ['un keycap', '1️⃣'],
  ])('ne coupe jamais %s en deux à la troncature', (_label, emoji) => {
    const { title } = splitTitle(
      'a'.repeat(SOCIAL_TITLE_MAX_LENGTH - 2) + emoji.repeat(3),
    );
    const graphemes = [
      ...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(
        title,
      ),
    ].map((g) => g.segment);

    expect(graphemes).toHaveLength(SOCIAL_TITLE_MAX_LENGTH);
    expect(graphemes.at(-2)).toBe(emoji);
    expect(graphemes.at(-1)).toBe('…');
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
      publishedAt: '2026-10-18T14:24:27.000Z',
      title: 'Coupe NA',
      text: 'Victoire !',
      images: ['https://scontent.xx.fbcdn.net/photo.jpg'],
      links: [
        {
          network: 'facebook',
          permalink: 'https://www.facebook.com/1635081101964170/posts/1',
        },
      ],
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
    expect(post.images).toEqual([]);
  });

  it('prend toutes les photos d’un album, dans l’ordre, plutôt que la seule couverture', () => {
    const post = kept(
      fromFacebookPost({
        id: 'album',
        message: 'Retour en images',
        created_time: '2026-10-09T13:19:09+0000',
        permalink_url: 'https://www.facebook.com/p/album',
        full_picture: 'https://scontent.xx.fbcdn.net/cover.jpg',
        attachments: {
          data: [
            {
              media_type: 'album',
              media: {
                image: { src: 'https://scontent.xx.fbcdn.net/cover.jpg' },
              },
              subattachments: {
                data: [
                  {
                    media: {
                      image: { src: 'https://scontent.xx.fbcdn.net/a.jpg' },
                    },
                  },
                  {
                    media: {
                      image: { src: 'https://scontent.xx.fbcdn.net/b.jpg' },
                    },
                  },
                  { media: {} },
                ],
              },
            },
          ],
        },
      }),
    );

    expect(post.images).toEqual([
      'https://scontent.xx.fbcdn.net/a.jpg',
      'https://scontent.xx.fbcdn.net/b.jpg',
    ]);
  });

  it('prend l’image de la pièce jointe d’un post photo simple', () => {
    const post = kept(
      fromFacebookPost({
        id: 'photo',
        created_time: '2026-10-09T13:19:09+0000',
        permalink_url: 'https://www.facebook.com/p/photo',
        attachments: {
          data: [
            {
              media_type: 'photo',
              media: {
                image: { src: 'https://scontent.xx.fbcdn.net/one.jpg' },
              },
            },
          ],
        },
      }),
    );

    expect(post.images).toEqual(['https://scontent.xx.fbcdn.net/one.jpg']);
  });

  it('plafonne les images d’un post à SOCIAL_IMAGES_PER_POST', () => {
    const post = kept(
      fromFacebookPost({
        id: 'big-album',
        created_time: '2026-10-09T13:19:09+0000',
        permalink_url: 'https://www.facebook.com/p/big',
        attachments: {
          data: [
            {
              media_type: 'album',
              subattachments: {
                data: Array.from(
                  { length: SOCIAL_IMAGES_PER_POST + 5 },
                  (_, i) => ({
                    media: {
                      image: { src: `https://scontent.xx.fbcdn.net/${i}.jpg` },
                    },
                  }),
                ),
              },
            },
          ],
        },
      }),
    );

    expect(post.images).toHaveLength(SOCIAL_IMAGES_PER_POST);
    expect(post.images[0]).toBe('https://scontent.xx.fbcdn.net/0.jpg');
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
      publishedAt: '2026-10-18T14:24:20.000Z',
      title: 'Coupe NA',
      text: 'Victoire !',
      images: ['https://scontent.cdninstagram.com/photo.jpg'],
      links: [
        {
          network: 'instagram',
          permalink: 'https://www.instagram.com/p/Deo4u13NGOq/',
        },
      ],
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

    expect(post.images).toEqual([
      'https://scontent.cdninstagram.com/thumb.jpg',
    ]);
  });

  it('prend chaque élément d’un carrousel, la vignette pour une vidéo', () => {
    const post = kept(
      fromInstagramMedia({
        id: 'carousel',
        media_type: 'CAROUSEL_ALBUM',
        media_url: 'https://scontent.cdninstagram.com/first.jpg',
        permalink: 'https://www.instagram.com/p/c/',
        timestamp: '2026-10-01T10:00:00+0000',
        children: {
          data: [
            {
              media_type: 'IMAGE',
              media_url: 'https://scontent.cdninstagram.com/first.jpg',
            },
            {
              media_type: 'VIDEO',
              media_url: 'https://scontent.cdninstagram.com/clip.mp4',
              thumbnail_url: 'https://scontent.cdninstagram.com/clip.jpg',
            },
            { media_type: 'IMAGE' },
          ],
        },
      }),
    );

    expect(post.images).toEqual([
      'https://scontent.cdninstagram.com/first.jpg',
      'https://scontent.cdninstagram.com/clip.jpg',
    ]);
  });

  it('retombe sur l’image du carrousel quand aucun élément n’a d’image', () => {
    const post = kept(
      fromInstagramMedia({
        id: 'carousel-empty',
        media_type: 'CAROUSEL_ALBUM',
        media_url: 'https://scontent.cdninstagram.com/cover.jpg',
        permalink: 'https://www.instagram.com/p/ce/',
        timestamp: '2026-10-01T10:00:00+0000',
        children: { data: [{ media_type: 'IMAGE' }] },
      }),
    );

    expect(post.images).toEqual([
      'https://scontent.cdninstagram.com/cover.jpg',
    ]);
  });

  it('accepte un média sans légende ni image', () => {
    const post = fromInstagramMedia({
      id: 'v2',
      media_type: 'VIDEO',
      permalink: 'https://www.instagram.com/reel/y/',
      timestamp: '2026-10-01T10:00:00+0000',
    });

    expect(post).toMatchObject({ title: '', text: '', images: [] });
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

  /** Same photo file, served by each network's CDN with its own query. */
  const FB_PHOTO =
    'https://scontent-mad1-1.xx.fbcdn.net/v/t51/852100679_n.jpg?stp=fb&oh=1';
  const IG_PHOTO =
    'https://scontent-mad1-1.cdninstagram.com/v/t51/852100679_n.jpg?stp=ig&oh=2';

  function facebookPost(
    id: string,
    createdTime: string,
    message: string,
    picture?: string,
  ) {
    return kept(
      fromFacebookPost({
        id,
        message,
        created_time: createdTime,
        permalink_url: `https://www.facebook.com/p/${id}`,
        full_picture: picture,
      }),
    );
  }

  function instagramMedia(
    id: string,
    timestamp: string,
    caption: string,
    picture?: string,
  ) {
    return kept(
      fromInstagramMedia({
        id,
        caption,
        media_type: 'IMAGE',
        media_url: picture,
        permalink: `https://www.instagram.com/p/${id}/`,
        timestamp,
      }),
    );
  }

  it('fusionne un post publié sur les deux réseaux avec la même photo, à quelques secondes d’écart', () => {
    const merged = mergeFeeds(
      [
        facebookPost(
          'f1',
          '2026-10-18T14:24:27+0000',
          '[PARTIE 1]\n\nTexte Facebook',
          FB_PHOTO,
        ),
      ],
      [
        instagramMedia(
          'i1',
          '2026-10-18T14:24:20+0000',
          '[PARTIE 1/2]\n\nTexte Instagram',
          IG_PHOTO,
        ),
      ],
    );

    expect(merged).toEqual([
      {
        id: 'f1',
        publishedAt: '2026-10-18T14:24:20.000Z',
        title: '[PARTIE 1]',
        text: 'Texte Facebook',
        images: [FB_PHOTO],
        links: [
          { network: 'facebook', permalink: 'https://www.facebook.com/p/f1' },
          {
            network: 'instagram',
            permalink: 'https://www.instagram.com/p/i1/',
          },
        ],
      },
    ]);
  });

  it('fusionne deux posts sans image au même titre, publiés à quelques minutes d’écart', () => {
    const merged = mergeFeeds(
      [facebookPost('f1', '2026-10-18T14:20:00+0000', 'Assemblée générale')],
      [
        instagramMedia(
          'i1',
          '2026-10-18T14:27:00+0000',
          'Assemblée générale !',
        ),
      ],
    );

    expect(merged.map((p) => p.links.length)).toEqual([2]);
  });

  it('fusionne sur le même titre quand les photos diffèrent', () => {
    const merged = mergeFeeds(
      [
        facebookPost(
          'f1',
          '2026-10-18T14:00:00+0000',
          'Match du dimanche',
          'https://scontent.xx.fbcdn.net/v/a.jpg',
        ),
      ],
      [
        instagramMedia(
          'i1',
          '2026-10-18T14:03:00+0000',
          'Match du dimanche',
          'https://scontent.cdninstagram.com/v/b.jpg',
        ),
      ],
    );

    expect(merged.map((p) => p.links.length)).toEqual([2]);
  });

  it('ne fusionne jamais sur un titre vide ou fait seulement d’emojis', () => {
    const merged = mergeFeeds(
      [facebookPost('f1', '2026-10-18T14:00:00+0000', '🎉')],
      [instagramMedia('i1', '2026-10-18T14:01:00+0000', '⚾️')],
    );

    expect(merged).toHaveLength(2);
  });

  it('garde séparés deux posts à la même photo publiés à plus de 10 minutes d’écart', () => {
    const merged = mergeFeeds(
      [facebookPost('f1', '2026-10-18T14:00:00+0000', 'A', FB_PHOTO)],
      [instagramMedia('i1', '2026-10-18T14:11:00+0000', 'A', IG_PHOTO)],
    );

    expect(merged.map((p) => p.id)).toEqual(['i1', 'f1']);
  });

  it('garde séparés deux posts proches sans photo commune ni même titre', () => {
    const merged = mergeFeeds(
      [
        facebookPost(
          'f1',
          '2026-10-18T14:00:00+0000',
          'Match',
          'https://scontent.xx.fbcdn.net/v/a.jpg',
        ),
      ],
      [
        instagramMedia(
          'i1',
          '2026-10-18T14:01:00+0000',
          'Entraînement',
          'https://scontent.cdninstagram.com/v/b.jpg',
        ),
      ],
    );

    expect(merged).toHaveLength(2);
  });

  it('associe chaque post Instagram à un seul post Facebook, le plus proche dans le temps', () => {
    const merged = mergeFeeds(
      [
        facebookPost('f-far', '2026-10-18T14:00:00+0000', 'Photo', FB_PHOTO),
        facebookPost('f-near', '2026-10-18T14:05:00+0000', 'Photo', FB_PHOTO),
      ],
      [instagramMedia('i1', '2026-10-18T14:05:10+0000', 'Photo', IG_PHOTO)],
    );

    expect(merged.map((p) => [p.id, p.links.length])).toEqual([
      ['f-near', 2],
      ['f-far', 1],
    ]);
  });

  it('garde comme base le post qui a le plus d’images', () => {
    const album = kept(
      fromInstagramMedia({
        id: 'i-album',
        caption: 'Album',
        media_type: 'CAROUSEL_ALBUM',
        permalink: 'https://www.instagram.com/p/i-album/',
        timestamp: '2026-10-18T14:00:05+0000',
        children: {
          data: [
            { media_type: 'IMAGE', media_url: IG_PHOTO },
            {
              media_type: 'IMAGE',
              media_url: 'https://scontent.cdninstagram.com/v/second.jpg',
            },
          ],
        },
      }),
    );

    const [merged] = mergeFeeds(
      [facebookPost('f1', '2026-10-18T14:00:00+0000', 'Album', FB_PHOTO)],
      [album],
    );

    expect(merged.id).toBe('i-album');
    expect(merged.images).toHaveLength(2);
    expect(merged.links.map((l) => l.network)).toEqual([
      'facebook',
      'instagram',
    ]);
  });
});
