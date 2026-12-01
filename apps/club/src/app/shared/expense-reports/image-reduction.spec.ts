import { vi } from 'vitest';
import { reduceImage } from './image-reduction';

interface Drawn {
  width: number;
  height: number;
  type: string | undefined;
  quality: number | undefined;
}

describe('reduceImage', () => {
  let drawn: Drawn[];
  let closed: number;

  function bitmap(width: number, height: number): void {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width, height, close: () => closed++ })),
    );
  }

  beforeEach(() => {
    drawn = [];
    closed = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      function (
        this: HTMLCanvasElement,
        done: BlobCallback,
        type?: string,
        quality?: number,
      ) {
        drawn.push({ width: this.width, height: this.height, type, quality });
        done(new Blob(['jpeg'], { type: 'image/jpeg' }));
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const file = (name: string, type: string) =>
    new File(['pixels'], name, { type });

  it('réduit une grande photo à 2 000 px de grand côté, en JPEG', async () => {
    bitmap(4000, 3000);
    const out = await reduceImage(file('IMG_1.png', 'image/png'));
    expect(drawn).toEqual([
      { width: 2000, height: 1500, type: 'image/jpeg', quality: 0.85 },
    ]);
    expect(out.name).toBe('IMG_1.jpg');
    expect(out.type).toBe('image/jpeg');
    expect(closed).toBe(1);
  });

  it('convertit un PNG plus petit en JPEG sans l’agrandir', async () => {
    bitmap(800, 600);
    const out = await reduceImage(file('scan.png', 'image/png'));
    expect(drawn).toEqual([
      { width: 800, height: 600, type: 'image/jpeg', quality: 0.85 },
    ]);
    expect(out.name).toBe('scan.jpg');
    expect(out.type).toBe('image/jpeg');
  });

  it('rend le JPEG d’origine quand il n’est pas plus grand', async () => {
    bitmap(800, 600);
    const original = file('IMG_2.jpeg', 'image/jpeg');
    expect(await reduceImage(original)).toBe(original);
    expect(drawn).toEqual([]);
    expect(closed).toBe(1);
  });

  it('rend le fichier d’origine quand l’image ne se décode pas', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => {
        throw new Error('undecodable');
      }),
    );
    const original = file('photo.webp', 'image/webp');
    expect(await reduceImage(original)).toBe(original);
    expect(drawn).toEqual([]);
  });

  it('rend le fichier d’origine quand le dessin échoue, en libérant l’image', async () => {
    bitmap(4000, 3000);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillRect: vi.fn(),
      drawImage: vi.fn(() => {
        throw new Error('canvas too large');
      }),
    } as unknown as CanvasRenderingContext2D);
    const original = file('photo.png', 'image/png');
    expect(await reduceImage(original)).toBe(original);
    expect(closed).toBe(1);
  });

  it('respecte un grand côté demandé', async () => {
    bitmap(1000, 3000);
    await reduceImage(file('long.jpg', 'image/jpeg'), 600);
    expect(drawn[0]).toMatchObject({ width: 200, height: 600 });
  });
});
