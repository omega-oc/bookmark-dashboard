// Adapt Netlify's Web Request/Response to the shared handlers in api/.
export function adapt(handler) {
  return async request => {
    const req = {
      method: request.method,
      headers: Object.fromEntries(request.headers)
    };
    if (request.body !== null) {
      try {
        const text = await request.text();
        if (text) req.body = JSON.parse(text);
      } catch {
        return Response.json({ error: 'Invalid JSON.' }, {
          status: 400, headers: { 'Cache-Control': 'no-store' }
        });
      }
    }

    const headers = new Headers();
    let status = 200;
    let body = null;
    const res = {
      setHeader(name, value) { headers.set(name, value); },
      status(code) { status = code; return this; },
      json(value) {
        headers.set('Content-Type', 'application/json; charset=utf-8');
        body = JSON.stringify(value);
      },
      end() { body = null; }
    };
    await handler(req, res);
    return new Response(body, { status, headers });
  };
}
