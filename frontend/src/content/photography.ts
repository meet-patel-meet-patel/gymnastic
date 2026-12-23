/**
 * Photography manifest.
 *
 * Every image slot on the site resolves through this file. Drop licensed
 * photographs into `public/photography/` and register them here — slots
 * without an asset render an art-directed "contact print" placeholder.
 *
 *   'coach-lindqvist': { src: '/photography/lindqvist.jpg', alt: '…', width: 1600, height: 2000, position: '50% 20%' }
 *
 * Slot names in use:
 *   coach-<coach id>            portrait, 4:5
 *   journey-<id>-before/after   member photography (consented only), 4:5
 */
export interface PhotoAsset {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** CSS object-position focal point, e.g. "50% 20%". */
  position?: string;
}

export const photography: Record<string, PhotoAsset | undefined> = {};
