import { triggerConquoEmailDigest } from '../_digest-trigger.js';

export default async function handler(req, res) {
  return triggerConquoEmailDigest('daily', req, res);
}
