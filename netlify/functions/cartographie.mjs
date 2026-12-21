import process from 'node:process';
import { handleMaps } from '../../server/maps.mjs';
import { handleMapRecipe } from '../../server/map-recipe.mjs';

export const config = {
  path: '/api/cartographie',
  rateLimit: { windowLimit: 18, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

export default function cartographie(request, context) {
  if (context?.deploy?.context === 'deploy-preview')
    return handleMapRecipe(request, process.env);
  return handleMaps(request, process.env);
}
