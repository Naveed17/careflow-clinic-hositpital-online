import { text } from '../_shared';

/** Result of a command we sent (we send none). */
export async function POST() {
  return text('OK');
}
