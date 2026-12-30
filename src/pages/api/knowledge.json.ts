import { getCollection } from 'astro:content'
import type { APIRoute } from 'astro'
import {
  isVisibleKnowledge,
  knowledgeUpdated,
  toKnowledgeIndexItem,
} from '@lib/knowledge'

export const prerender = true

export const GET: APIRoute = async () => {
  const entries = (await getCollection('knowledge'))
    .filter(isVisibleKnowledge)
    .sort((a, b) => {
      const pinDiff =
        Number(Boolean(b.data.pinned)) - Number(Boolean(a.data.pinned))
      if (pinDiff !== 0) return pinDiff
      return knowledgeUpdated(b).valueOf() - knowledgeUpdated(a).valueOf()
    })

  const data = entries.map(toKnowledgeIndexItem)

  return new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  })
}
