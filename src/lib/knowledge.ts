import type { CollectionEntry } from 'astro:content'

export const showDraftKnowledge = import.meta.env.DEV

export function isVisibleKnowledge(
  entry: CollectionEntry<'knowledge'>,
): boolean {
  return showDraftKnowledge || !entry.data.draft
}

export function knowledgeSlug(entry: CollectionEntry<'knowledge'>): string {
  return entry.data.slug || entry.id
}

export function knowledgeUpdated(
  entry: CollectionEntry<'knowledge'>,
): Date {
  return entry.data.updated ?? entry.data.date
}

export interface KnowledgeIndexItem {
  slug: string
  title: string
  description: string
  category: string
  tags: string[]
  date: string
  updated: string
  pinned: boolean
  sourceUrl: string
  content: string
}

export function toKnowledgeIndexItem(
  entry: CollectionEntry<'knowledge'>,
): KnowledgeIndexItem {
  return {
    slug: knowledgeSlug(entry),
    title: entry.data.title,
    description: entry.data.description || '',
    category: entry.data.category || '未分类',
    tags: entry.data.tags ?? [],
    date: entry.data.date.toISOString(),
    updated: knowledgeUpdated(entry).toISOString(),
    pinned: Boolean(entry.data.pinned),
    sourceUrl: entry.data.sourceUrl || '',
    content: entry.body ?? '',
  }
}
