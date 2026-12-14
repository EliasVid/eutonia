import Redis from 'ioredis';
import { setting } from './_http.js';

let client;

// Reuses the connection across serverless invocations.
export function getRedis() {
  client ??= new Redis(setting('REDIS_URL'), { keyPrefix: 'eutonia:' });
  return client;
}

// Counts one more use of `key` and returns the total since its first use.
// The count starts over after `seconds`.
export async function countUse(key, seconds) {
  const [, [, uses]] = await getRedis().multi()
    .set(key, 0, 'EX', seconds, 'NX')
    .incr(key)
    .exec();
  return uses;
}
