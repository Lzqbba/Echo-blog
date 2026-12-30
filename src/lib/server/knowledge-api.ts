import {
  buildGitHubHeaders,
  getGithubToken,
  getRepoFromEnv,
} from './api-utils.js'
import { toZonedISOString } from './timezone.js'

const KNOWLEDGE_DIR = (
  process.env.KNOWLEDGE_CONTENT_DIR?.trim() || 'src/content/knowledge'
)
  .replace(/^\/+|\/+$/g, '')
const CONTENT_BRANCH = process.env.CONTENT_BRANCH?.trim() || 'main'
const SITE_TIMEZONE = process.env.SITE_TIMEZONE?.trim() || 'Asia/Shanghai'

export interface KnowledgePayload {
  mode?: 'create' | 'update'
  slug?: string
  title?: string
  description?: string
  category?: string
  tags?: string[] | string
  content?: string
  sourceUrl?: string
  pinned?: boolean
  date?: string
}

export interface KnowledgeResultBody {
  success: boolean
  message?: string
  error?: string
  data?: {
    slug: string
    title: string
    url: string
    path: string
    fileUrl?: string
    commitUrl?: string
    commitSha?: string
  }
}

export class HttpError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function getExpectedToken(): string | undefined {
  const raw =
    process.env.KNOWLEDGE_API_TOKEN?.trim() ||
    process.env.THOUGHT_API_TOKEN?.trim()
  return raw || undefined
}

function isAuthorized(authorization: string | undefined, isDev: boolean) {
  if (isDev) return true
  const expected = getExpectedToken()
  if (!expected) return false
  const provided = (authorization || '').replace(/^Bearer\s+/i, '').trim()
  return provided.length > 0 && provided === expected
}

function sanitizeSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

function makeFallbackSlug(): string {
  const stamp = toZonedISOString(new Date(), SITE_TIMEZONE)
    .replace(/\D/g, '')
    .slice(0, 14)
  return `note-${stamp}`
}

function yamlString(value: string): string {
  return JSON.stringify(value)
}

function buildMarkdown(options: {
  slug: string
  title: string
  description: string
  date: string
  updated: string
  category: string
  tags: string[]
  sourceUrl: string
  pinned: boolean
  content: string
}): string {
  const lines = [
    '---',
    `title: ${yamlString(options.title)}`,
    `description: ${yamlString(options.description)}`,
    `date: ${yamlString(options.date)}`,
    `updated: ${yamlString(options.updated)}`,
    `category: ${yamlString(options.category)}`,
    `tags: [${options.tags.map(yamlString).join(', ')}]`,
    `slug: ${yamlString(options.slug)}`,
  ]

  if (options.sourceUrl) {
    lines.push(`sourceUrl: ${yamlString(options.sourceUrl)}`)
  }

  lines.push(
    `pinned: ${options.pinned ? 'true' : 'false'}`,
    'draft: false',
    '---',
    '',
    options.content.trim(),
    '',
  )
  return lines.join('\n')
}

async function saveLocally(
  slug: string,
  mode: 'create' | 'update',
  markdown: string,
) {
  const path = await import('node:path')
  const fs = await import('node:fs/promises')
  const directory = path.resolve(process.cwd(), KNOWLEDGE_DIR)
  const filePath = path.join(directory, `${slug}.md`)
  const exists = await fs
    .access(filePath)
    .then(() => true)
    .catch(() => false)

  if (mode === 'create' && exists) {
    throw new HttpError(409, '已存在同名笔记，请换一个 slug 或进入编辑模式。')
  }
  if (mode === 'update' && !exists) {
    throw new HttpError(404, '找不到要编辑的笔记文件。')
  }

  await fs.mkdir(directory, { recursive: true })
  await fs.writeFile(filePath, markdown, 'utf8')
  return {
    path: `${KNOWLEDGE_DIR}/${slug}.md`,
    fileUrl: filePath,
  }
}

async function saveToGitHub(
  slug: string,
  mode: 'create' | 'update',
  markdown: string,
) {
  const token = getGithubToken()
  if (!token) {
    throw new HttpError(500, '服务端未配置 GITHUB_TOKEN。')
  }

  let owner: string
  let repo: string
  try {
    ;({ owner, repo } = getRepoFromEnv('CONTENT_REPO', 'GITHUB_REPO'))
  } catch (error) {
    throw new HttpError(
      500,
      error instanceof Error ? error.message : '服务端未配置内容仓库。',
    )
  }

  const filePath = `${KNOWLEDGE_DIR}/${slug}.md`
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/')
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}`
  const headers = {
    ...buildGitHubHeaders(token, 'astro-doge-knowledge', true),
    'X-GitHub-Api-Version': '2022-11-28',
  }

  const getResponse = await fetch(
    `${apiUrl}?ref=${encodeURIComponent(CONTENT_BRANCH)}`,
    { headers },
  )

  let existingSha: string | undefined
  if (getResponse.status === 404) {
    existingSha = undefined
  } else if (!getResponse.ok) {
    const errorText = await getResponse.text()
    throw new HttpError(
      502,
      `GitHub API error: ${getResponse.status} - ${errorText.slice(0, 300)}`,
    )
  } else {
    const existing = (await getResponse.json()) as { sha?: string }
    existingSha = existing.sha
  }

  if (mode === 'create' && existingSha) {
    throw new HttpError(409, '已存在同名笔记，请换一个 slug 或进入编辑模式。')
  }
  if (mode === 'update' && !existingSha) {
    throw new HttpError(404, '找不到要编辑的笔记文件。')
  }

  const putResponse = await fetch(apiUrl, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message:
        mode === 'create'
          ? `feat(knowledge): add ${slug}`
          : `docs(knowledge): update ${slug}`,
      content: Buffer.from(markdown, 'utf8').toString('base64'),
      branch: CONTENT_BRANCH,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  })

  if (!putResponse.ok) {
    const errorText = await putResponse.text()
    throw new HttpError(
      502,
      `GitHub API error: ${putResponse.status} - ${errorText.slice(0, 300)}`,
    )
  }

  const result = (await putResponse.json()) as {
    content?: { html_url?: string; sha?: string }
    commit?: { html_url?: string; sha?: string }
  }

  return {
    path: filePath,
    commitUrl: result.commit?.html_url,
    commitSha: result.commit?.sha,
    fileUrl: result.content?.html_url,
  }
}

export function knowledgeApiDocs() {
  return {
    name: 'Astro Doge Knowledge API',
    endpoint: '/api/knowledge',
    method: 'POST',
    description: '将知识库 Markdown 笔记保存到本地（开发）或 GitHub（线上）。',
    contentDirectory: KNOWLEDGE_DIR,
    requiredEnv: ['GITHUB_TOKEN', 'CONTENT_REPO or GITHUB_REPO'],
    optionalAuthEnv: ['KNOWLEDGE_API_TOKEN', 'THOUGHT_API_TOKEN'],
  }
}

export async function handleKnowledgeSave(options: {
  payload: unknown
  authorization?: string
  isDev: boolean
}): Promise<{ status: number; body: KnowledgeResultBody }> {
  try {
    const payload = (options.payload ?? {}) as KnowledgePayload
    const mode: 'create' | 'update' =
      payload.mode === 'update' ? 'update' : 'create'

    if (!options.isDev && !getExpectedToken()) {
      throw new HttpError(
        500,
        '服务端未配置 KNOWLEDGE_API_TOKEN 或 THOUGHT_API_TOKEN。',
      )
    }
    if (!isAuthorized(options.authorization, options.isDev)) {
      throw new HttpError(401, '无效的 API Token。')
    }

    const title = String(payload.title ?? '').trim()
    const content = String(payload.content ?? '')
      .replace(/\r\n/g, '\n')
      .trim()
    if (!title) throw new HttpError(400, '请填写笔记标题。')
    if (!content) throw new HttpError(400, '请填写笔记正文。')

    const rawSlug = String(payload.slug ?? '').trim()
    const slug = sanitizeSlug(rawSlug) || makeFallbackSlug()
    if (rawSlug && sanitizeSlug(rawSlug) === '') {
      throw new HttpError(
        400,
        'slug 只能包含英文字母、数字和连字符（例如 my-note）。',
      )
    }

    const category = String(payload.category ?? '').trim() || '未分类'
    const rawTags = Array.isArray(payload.tags)
      ? payload.tags.map(String)
      : String(payload.tags ?? '').split(/[,，]/)
    const tags = Array.from(
      new Set(rawTags.map((tag) => tag.trim()).filter(Boolean)),
    )
    const description = String(payload.description ?? '').trim()
    const sourceUrl = String(payload.sourceUrl ?? '').trim()
    if (sourceUrl && !/^https?:\/\//i.test(sourceUrl)) {
      throw new HttpError(400, '来源链接需要以 http:// 或 https:// 开头。')
    }
    const pinned = Boolean(payload.pinned)

    const now = new Date()
    const updated = toZonedISOString(now, SITE_TIMEZONE)
    let date = updated
    if (mode === 'update' && payload.date) {
      const parsed = new Date(payload.date)
      if (!Number.isNaN(parsed.valueOf())) {
        date = payload.date
      }
    }

    const markdown = buildMarkdown({
      slug,
      title,
      description,
      date,
      updated,
      category,
      tags,
      sourceUrl,
      pinned,
      content,
    })

    const result = options.isDev
      ? await saveLocally(slug, mode, markdown)
      : await saveToGitHub(slug, mode, markdown)

    return {
      status: mode === 'create' ? 201 : 200,
      body: {
        success: true,
        message: options.isDev
          ? '笔记已保存到本地项目文件，刷新页面即可看到。'
          : '笔记已保存并提交到 GitHub，稍等自动部署完成即可在线查看。',
        data: {
          slug,
          title,
          url: `/knowledge/${slug}`,
          ...result,
        },
      },
    }
  } catch (error) {
    if (error instanceof HttpError) {
      return {
        status: error.status,
        body: {
          success: false,
          error: 'Request failed',
          message: error.message,
        },
      }
    }
    console.error('Error saving knowledge note:', error)
    return {
      status: 500,
      body: {
        success: false,
        error: 'Internal Server Error',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
    }
  }
}
