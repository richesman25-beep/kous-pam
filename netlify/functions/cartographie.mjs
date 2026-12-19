import process from 'node:process';
import { handleMaps } from '../../server/maps.mjs';

export const config = {
  path: '/api/cartographie',
  rateLimit: { windowLimit: 18, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

export default function cartographie(request) {
  return handleMaps(request, process.env);
}
