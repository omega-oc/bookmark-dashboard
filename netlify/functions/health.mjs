import handler from '../../api/health.js';
import { adapt } from '../../lib/netlify.mjs';

export const config = { path: '/api/health' };
export default adapt(handler);
