import handler from '../../api/auth.js';
import { adapt } from '../../lib/netlify.mjs';

export const config = { path: '/api/auth' };
export default adapt(handler);
