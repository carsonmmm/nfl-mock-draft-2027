// A quarter of the 50 full drafts. Split into files so they run side by side.
import test from 'node:test';
import { fullDrafts } from './fantasy-full.mjs';

test('full 53-round drafts 27 to 38 end with legal rosters', () => fullDrafts(27, 38));
