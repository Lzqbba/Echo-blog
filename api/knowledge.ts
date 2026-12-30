import type { VercelRequest, VercelResponse } from '@vercel/node'
import {
  handleKnowledgeSave,
  knowledgeApiDocs,
} from '../src/lib/server/knowledge-api.js'

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
) {
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json(knowledgeApiDocs())
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const result = await handleKnowledgeSave({
    payload: req.body,
    authorization: req.headers.authorization,
    isDev: false,
  })

  res.setHeader('Cache-Control', 'no-store')
  return res.status(result.status).json(result.body)
}
