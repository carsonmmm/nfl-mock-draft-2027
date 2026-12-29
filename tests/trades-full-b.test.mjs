// Its own file, so it runs beside the other long tests.
import test from 'node:test';
import { tradeDrafts } from './trades-full.mjs';

test('100 drafts with AI trades stay legal and believable (traditional, many)', () => tradeDrafts('traditional, many', [101, 200], 'traditional', 'many'));
