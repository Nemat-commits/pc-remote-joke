'use strict';
/**
 * OpenAPI 3.1 description of the agent's REST API.
 *
 * Served at `GET /openapi.json` and at `GET /api/docs` (a readable page).
 * Purpose: an AI agent (or a human) pointed at the base URL can read this and
 * drive the PC over plain HTTP — no MCP setup, no SDK, no local process. This
 * is the "AI agent interacts through the web" path.
 */
function spec(baseUrl) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'PC Remote Agent API',
      version: '1.0.0',
      description:
        'Control a Windows/macOS/Linux PC over HTTP: read the screen, move the ' +
        'mouse, click, scroll, press keys and type. Authenticate with the ' +
        'X-Access-Key header (or Authorization: Bearer <key>, or ?key=). ' +
        'Coordinates are normalized 0..1 unless absolute:true is passed.',
    },
    servers: [{ url: baseUrl || 'http://localhost:3000' }],
    components: {
      securitySchemes: {
        AccessKey: { type: 'apiKey', in: 'header', name: 'X-Access-Key' },
      },
      schemas: {
        Status: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            mode: { type: 'string', enum: ['real', 'demo'] },
            inputMode: { type: 'string', enum: ['real', 'demo'] },
            inputBackend: { type: 'string' },
            fps: { type: 'number' },
            clients: { type: 'number' },
            maxClients: { type: 'number' },
            controllerActive: { type: 'boolean' },
            relayConnected: { type: 'boolean' },
            screen: {
              type: 'object',
              properties: {
                mode: { type: 'string' },
                width: { type: 'number' },
                height: { type: 'number' },
                captureTarget: { type: 'string' },
                format: { type: ['string', 'null'] },
                blackFrames: { type: 'number' },
                lastFrameBlack: { type: ['boolean', 'null'] },
                frameCount: { type: 'number' },
                lastFrameAgeMs: { type: ['number', 'null'] },
                lastError: { type: ['string', 'null'] },
              },
            },
            session: {
              type: 'object',
              description:
                'On Windows, interactive must be true for capture and input to ' +
                'work. false means the agent was not started on the normal desktop.',
              properties: {
                platform: { type: 'string' },
                station: { type: ['string', 'null'] },
                sessionId: { type: ['number', 'null'] },
                interactive: { type: ['boolean', 'null'] },
              },
            },
          },
        },
        Error: {
          type: 'object',
          properties: { ok: { type: 'boolean' }, error: { type: 'string' } },
        },
      },
    },
    security: [{ AccessKey: [] }],
    paths: {
      '/api/health': {
        get: {
          summary: 'Liveness check (no key required)',
          security: [],
          responses: { 200: { description: 'Agent is up' } },
        },
      },
      '/api/status': {
        get: {
          summary: 'Agent status, screen size, input backend, session health',
          responses: {
            200: {
              description: 'Status',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Status' } } },
            },
            401: { description: 'Missing or invalid key' },
          },
        },
      },
      '/api/screenshot': {
        get: {
          summary: 'Capture the current screen as an image',
          parameters: [
            {
              name: 'format',
              in: 'query',
              schema: { type: 'string', enum: ['png', 'jpeg'], default: 'png' },
            },
          ],
          responses: {
            200: {
              description: 'PNG (or JPEG) image of the screen',
              content: { 'image/png': { schema: { type: 'string', format: 'binary' } } },
            },
            401: { description: 'Missing or invalid key' },
          },
        },
      },
      '/api/mouse/move': {
        post: {
          summary: 'Move the mouse',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['x', 'y'],
                  properties: {
                    x: { type: 'number', description: '0..1 of screen width' },
                    y: { type: 'number', description: '0..1 of screen height' },
                    absolute: { type: 'boolean', description: 'Treat x/y as pixels' },
                  },
                },
              },
            },
          },
          responses: { 200: { description: 'Moved' }, 401: { description: 'Unauthorized' } },
        },
      },
      '/api/mouse/click': {
        post: {
          summary: 'Click a mouse button, optionally moving first',
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    button: { type: 'string', enum: ['left', 'right', 'middle'], default: 'left' },
                    x: { type: 'number' },
                    y: { type: 'number' },
                    absolute: { type: 'boolean' },
                  },
                },
              },
            },
          },
          responses: { 200: { description: 'Clicked' }, 401: { description: 'Unauthorized' } },
        },
      },
      '/api/mouse/scroll': {
        post: {
          summary: 'Scroll the wheel',
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { deltaX: { type: 'number' }, deltaY: { type: 'number' } },
                },
              },
            },
          },
          responses: { 200: { description: 'Scrolled' }, 401: { description: 'Unauthorized' } },
        },
      },
      '/api/key': {
        post: {
          summary: 'Press or release a key (browser KeyboardEvent.code)',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['code'],
                  properties: {
                    code: { type: 'string', examples: ['Enter', 'KeyA', 'Escape', 'ArrowUp'] },
                    down: { type: 'boolean', description: 'true=down, false=up, omit=press' },
                  },
                },
              },
            },
          },
          responses: { 200: { description: 'Done' }, 401: { description: 'Unauthorized' } },
        },
      },
      '/api/type': {
        post: {
          summary: 'Type text into the focused window',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['text'],
                  properties: { text: { type: 'string' } },
                },
              },
            },
          },
          responses: { 200: { description: 'Typed' }, 401: { description: 'Unauthorized' } },
        },
      },
      '/api/config': {
        post: {
          summary: 'Change runtime settings (stream FPS)',
          requestBody: {
            content: {
              'application/json': { schema: { type: 'object', properties: { fps: { type: 'number' } } } },
            },
          },
          responses: { 200: { description: 'Updated' }, 401: { description: 'Unauthorized' } },
        },
      },
    },
  };
}

/** A small, readable HTML page so a human (or an agent's browser tool) can see
 *  the API without JSON-reading skills. Auth keys are never included. */
function docsHtml(baseUrl) {
  const rows = [
    ['GET', '/api/health', 'Liveness. No key needed.'],
    ['GET', '/api/status', 'Screen size, input backend, session health. **Check this first.**'],
    ['GET', '/api/screenshot?format=png', 'Current screen as an image.'],
    ['POST', '/api/mouse/move', '{"x":0.5,"y":0.5} (0..1, or absolute:true for pixels)'],
    ['POST', '/api/mouse/click', '{"button":"left","x":0.5,"y":0.5}'],
    ['POST', '/api/mouse/scroll', '{"deltaY":-300}'],
    ['POST', '/api/key', '{"code":"Enter"} or {"code":"KeyA","down":true}'],
    ['POST', '/api/type', '{"text":"hello world"}'],
    ['POST', '/api/config', '{"fps":5}'],
  ];
  const body = rows
    .map(
      ([method, path, desc]) =>
        `<tr><td><code class="m">${method}</code></td><td><code>${path}</code></td><td>${desc}</td></tr>`
    )
    .join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>PC Remote — API</title>
<style>
 body{font:15px/1.55 system-ui,-apple-system,Segoe UI,sans-serif;max-width:900px;margin:2rem auto;padding:0 1rem;color:#16181d;background:#fbfbfd}
 h1{font-size:1.6rem;margin:0 0 .25rem} p.sub{color:#5b6270;margin:0 0 1.5rem}
 code{background:#eef0f5;padding:.1em .35em;border-radius:4px;font-size:.9em}
 td code.m{font-weight:700;color:#0b6b3a}
 table{border-collapse:collapse;width:100%} td,th{border-bottom:1px solid #e3e6ee;padding:.55rem .4rem;text-align:left;vertical-align:top}
 pre{background:#16181d;color:#e8eaf0;padding:1rem;border-radius:8px;overflow:auto;font-size:.85rem}
 .note{background:#fff6e0;border:1px solid #f0d9a0;padding:.8rem 1rem;border-radius:8px;margin:1rem 0}
</style></head><body>
<h1>PC Remote — API</h1>
<p class="sub">Base URL: <code>${baseUrl}</code> · machine-readable: <a href="/openapi.json">/openapi.json</a></p>
<div class="note"><strong>Auth:</strong> send <code>X-Access-Key: YOUR_KEY</code> on every request
(also accepted: <code>Authorization: Bearer YOUR_KEY</code> or <code>?key=</code>).
<code>/api/health</code> needs no key. A valid key gives full control of the PC.</div>
<table>
<tr><th>Method</th><th>Path</th><th>Body / notes</th></tr>
${body}
</table>
<h2 style="font-size:1.1rem;margin-top:1.6rem">Examples</h2>
<pre>curl ${baseUrl}/api/screenshot -H "X-Access-Key: YOUR_KEY" -o screen.png

curl -X POST ${baseUrl}/api/mouse/click \\
  -H "X-Access-Key: YOUR_KEY" -H "Content-Type: application/json" \\
  -d '{"button":"left","x":0.42,"y":0.31}'

curl -X POST ${baseUrl}/api/type \\
  -H "X-Access-Key: YOUR_KEY" -H "Content-Type: application/json" \\
  -d '{"text":"hello"}'</pre>
<h2 style="font-size:1.1rem;margin-top:1.6rem">If the screen is black</h2>
<p>Check <a href="/api/status">/api/status</a> with your key:
<code>session.interactive</code> must be <code>true</code> on Windows. If it is
<code>false</code>, the agent was started by a background tool rather than from
the desktop — close it and double-click <code>START.bat</code> in Explorer.</p>
</body></html>`;
}

module.exports = { spec, docsHtml };
