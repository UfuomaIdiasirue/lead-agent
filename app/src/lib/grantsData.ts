import seed from './grants.json';
import type { Grant } from './grants';

/** Curated grant seed — separate module so it code-splits out of the main bundle. */
export const GRANTS = seed as Grant[];
