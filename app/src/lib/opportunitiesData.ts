import seed from './opportunities.json';
import type { Opportunity } from './opportunities';

/** Curated opportunity seed — separate module so it code-splits. */
export const OPPORTUNITIES = seed as Opportunity[];
