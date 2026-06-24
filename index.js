const express = require('express')
const app = express()
app.use(express.json())

const MCP_URL = 'https://datahub.noxiaohao.com/mcp'

let sessionId = null

async function initSession() {
  const response = await fetch(MCP_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 0,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'veil-mcp-bridge', version: '1.0.0' }
      }
    }),
  })

  const newSessionId = response.headers.get('mcp-session-id')
  if (newSessionId) sessionId = newSessionId
  console.log('Session initialized:', sessionId)
  return sessionId
}

async function callTool(toolName, args, retried = false) {
  if (!sessionId) {
    await initSession()
  }

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json, text/event-stream',
  }
  if (sessionId) headers['mcp-session-id'] = sessionId

  const response = await fetch(MCP_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: toolName, arguments: args }
    }),
  })

  const text = await response.text()

  // If session expired or missing, re-init once and retry
  if (!retried && (text.includes('Missing session') || text.includes('session'))) {
    console.log('Session issue detected  re-initializing and retrying once')
    sessionId = null
    await initSession()
    return callTool(toolName, args, true)
  }

  return text
}

app.post('/news', async (req, res) => {
  try {
    const text = await callTool('news_feed', {
      action: 'latest',
      keyword: req.body.keyword || 'Bitcoin',
      limit: 5,
    })
    res.send(text)
  } catch (e) {
    res.status(500).json({ error: String(e) })
  }
})

app.post('/macro', async (req, res) => {
  try {
    const args = req.body.arguments || { action: 'series_list' }
    const text = await callTool('macro_indicators', args)
    res.send(text)
  } catch (e) {
    res.status(500).json({ error: String(e) })
  }
})

app.get('/health', (req, res) => res.json({ status: 'ok', sessionActive: !!sessionId }))

const PORT = process.env.PORT || 3001
app.listen(PORT, () => console.log(`MCP bridge running on port ${PORT}`))
