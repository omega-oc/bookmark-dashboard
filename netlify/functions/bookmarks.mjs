import handler from '../../api/bookmarks.js';
import { adapt } from '../../lib/netlify.mjs';

export const config = { path: '/api/bookmarks' };
export default adapt(handler);
