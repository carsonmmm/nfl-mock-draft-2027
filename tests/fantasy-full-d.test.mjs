// A quarter of the 50 full drafts. Split into files so they run side by side.
import test from 'node:test';
import { fullDrafts } from './fantasy-full.mjs';

test('full 53-round drafts 39 to 50 end with legal rosters', () => fullDrafts(39, 50));
