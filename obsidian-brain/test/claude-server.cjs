// Stand-in for the Claude API: streams prepared answers, slowly if asked to, and records what was sent.
const http = require('http')

/** A streamed Messages API answer made from finished content blocks. */
const sse = (content, stop_reason = 'end_turn', o = {}) => {
  const ev = (d) => `event: ${d.type}\ndata: ${JSON.stringify(d)}\n\n`
  const usage = { input_tokens: 1000, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
  let s = ev({ type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'test', content: [], stop_reason: null, stop_sequence: null, usage } })
  content.forEach((b, index) => {
    const empty = { text: { type: 'text', text: '' }, thinking: { type: 'thinking', thinking: '', signature: '' }, tool_use: { type: 'tool_use', id: b.id, name: b.name, input: {} } }
    s += ev({ type: 'content_block_start', index, content_block: empty[b.type] ?? b })
    const d = (delta) => { s += ev({ type: 'content_block_delta', index, delta }) }
    if (b.type === 'text') for (const t of b.text.match(/.{1,12}/gs)) d({ type: 'text_delta', text: t })
    if (b.type === 'thinking') d({ type: 'signature_delta', signature: b.signature })
    if (b.type === 'tool_use') for (const t of (b.raw ?? JSON.stringify(b.input)).match(/.{1,20}/gs)) d({ type: 'input_json_delta', partial_json: t })
    s += ev({ type: 'content_block_stop', index })
  })
  return o.cut ? s : s + ev({ type: 'message_delta', delta: { stop_reason, stop_sequence: null }, usage: { ...usage, output_tokens: 100 } }) + ev({ type: 'message_stop' })
}

exports.server = async (pg) => {
  const sent = [], queue = []
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  const srv = http.createServer((q, a) => {
    if (q.method === 'OPTIONS') return a.writeHead(204, cors).end()
    let body = ''
    q.on('data', (d) => (body += d)).on('end', async () => {
      sent.push({ headers: q.headers, body: JSON.parse(body) })
      const r = queue.shift() ?? { status: 400, error: 'invalid_request_error', message: 'unerwartete Anfrage im Test' }
      if (r.status) return a.writeHead(r.status, { ...cors, 'content-type': 'application/json', 'x-should-retry': 'false' }).end(JSON.stringify({ type: 'error', error: { type: r.error, message: r.message ?? 'x' } }))
      a.writeHead(200, { ...cors, 'content-type': 'text/event-stream' })
      for (const p of r.text.split(/(?<=\n\n)/)) { a.write(p); await new Promise((f) => setTimeout(f, r.ms ?? 5)) }
      if (r.cut) a.destroy()
      else a.end()
    })
  })
  await new Promise((r) => srv.listen(0, r))
  await pg.evaluate((port) => { const f = window.fetch.bind(window); window.fetch = (u, o) => f(String(u).replace('https://api.anthropic.com', `http://127.0.0.1:${port}`), o) }, srv.address().port)
  return {
    sent,
    say: (content, stop, o = {}) => queue.push({ text: sse(typeof content === 'string' ? [{ type: 'text', text: content }] : content, stop, o), ...o }),
    fail: (status, error, message) => queue.push({ status, error, message }),
    close: () => srv.close(),
  }
}
