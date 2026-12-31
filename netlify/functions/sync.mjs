import handler from '../../api/sync.js';
import { adapt } from '../../lib/netlify.mjs';

export const config = { path: '/api/sync' };
export default adapt(handler);
