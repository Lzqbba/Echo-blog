export interface ImportedMarkdownMeta {
  title: string
  description: string
  category: string
  tags: string[]
  slug: string
  sourceUrl: string
  pinned: boolean | null
}

export interface ImportedMarkdown {
  body: string
  meta: ImportedMarkdownMeta
  hasFrontmatter: boolean
}

function parseScalar(raw: string): string | boolean {
  const value = raw.trim()
  if (!value) return ''
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      const parsed = JSON.parse(value)
      return typeof parsed === 'string' ? parsed : value.slice(1, -1)
    } catch {
      return value.slice(1, -1)
    }
  }
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'")
  }
  if (value === 'true') return true
  if (value === 'false') return false
  return value
}

function parseFrontmatterValue(raw: string): string | boolean | string[] {
  const value = raw.trim()
  if (value.startsWith('[') && value.endsWith(']')) {
    return value
      .slice(1, -1)
      .split(',')
      .map((item) => String(parseScalar(item)))
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return parseScalar(value)
}

function parseFrontmatter(block: string): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  let currentArrayKey: string | null = null

  for (const rawLine of block.split('\n')) {
    const line = rawLine.replace(/\t/g, '  ')
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const itemMatch = line.match(/^\s+-\s+(.*)$/)
    if (itemMatch && currentArrayKey) {
      const value = parseScalar(itemMatch[1])
      const existing = result[currentArrayKey]
      const list = Array.isArray(existing) ? existing : []
      list.push(String(value))
      result[currentArrayKey] = list
      continue
    }

    const pairMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/)
    if (!pairMatch) continue
    const key = pairMatch[1]
    const value = pairMatch[2].trim()
    if (!value) {
      currentArrayKey = key
      result[key] = []
      continue
    }
    currentArrayKey = null
    result[key] = parseFrontmatterValue(value)
  }

  return result
}

function readString(
  frontmatter: Record<string, unknown>,
  key: string,
): string {
  const value = frontmatter[key]
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number') return String(value)
  return ''
}

function readTags(frontmatter: Record<string, unknown>): string[] {
  const value = frontmatter.tags
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean)
  }
  if (typeof value === 'string' && value.trim()) {
    return value
      .replace(/^\[|\]$/g, '')
      .split(/[,，]/)
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return []
}

export function readImportedMarkdown(text: string): ImportedMarkdown {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const match = normalized.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/)
  if (!match) {
    return {
      body: normalized.trimEnd(),
      meta: {
        title: '',
        description: '',
        category: '',
        tags: [],
        slug: '',
        sourceUrl: '',
        pinned: null,
      },
      hasFrontmatter: false,
    }
  }

  const frontmatter = parseFrontmatter(match[1])
  const pinned = frontmatter.pinned
  const body = normalized.slice(match[0].length).replace(/^\n+/, '')

  return {
    body: body.trimEnd(),
    meta: {
      title: readString(frontmatter, 'title'),
      description: readString(frontmatter, 'description'),
      category: readString(frontmatter, 'category'),
      tags: readTags(frontmatter),
      slug: readString(frontmatter, 'slug'),
      sourceUrl:
        readString(frontmatter, 'sourceUrl') ||
        readString(frontmatter, 'source') ||
        readString(frontmatter, 'url'),
      pinned: typeof pinned === 'boolean' ? pinned : null,
    },
    hasFrontmatter: true,
  }
}

export function getMarkdownFileBaseName(name: string): string {
  return name.replace(/\.[^.]+$/, '').trim()
}

export function isImportableMarkdownFile(file: File): boolean {
  return (
    /\.(md|markdown|mdx|txt)$/i.test(file.name) ||
    file.type === 'text/markdown' ||
    file.type === 'text/plain' ||
    file.type.startsWith('text/')
  )
}
