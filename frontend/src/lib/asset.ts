/** Address of a file in public/. Works at the root of a site and in relative builds alike. */
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;

/** Load a picture from public/ for the stage: AVIF first, WebP for browsers that cannot read it. */
export async function bitmap(path: string): Promise<ImageBitmap> {
  for (const ext of ['avif', 'webp']) {
    try {
      const r = await fetch(asset(`${path}.${ext}`));
      if (r.ok) return await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch {
      /* try the next format */
    }
  }
  throw new Error(`picture ${path} did not load`);
}
