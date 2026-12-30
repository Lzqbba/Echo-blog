import type { APIRoute } from 'astro'
import {
  handleKnowledgeSave,
  knowledgeApiDocs,
} from '@lib/server/knowledge-api'

export const prerender = false

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

export const GET: APIRoute = async () => {
  return jsonResponse(knowledgeApiDocs())
}

export const POST: APIRoute = async ({ request }) => {
  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return jsonResponse(
      {
        success: false,
        error: 'Bad Request',
        message: '请求体需要是合法的 JSON。',
      },
      400,
    )
  }

  const result = await handleKnowledgeSave({
    payload,
    authorization: request.headers.get('authorization') || undefined,
    isDev: import.meta.env.DEV,
  })
  return jsonResponse(result.body, result.status)
}
