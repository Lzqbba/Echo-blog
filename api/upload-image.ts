import type { VercelRequest, VercelResponse } from '@vercel/node'
import crypto from 'crypto'
import {
  buildGitHubHeaders,
  getGithubToken,
  getRepoFromEnv,
  getSiteUrl,
  hasAnyEnv,
  setCorsHeaders,
} from '../src/lib/server/api-utils.js'

const THOUGHT_API_TOKEN = process.env.THOUGHT_API_TOKEN
const CONTENT_BRANCH = process.env.CONTENT_BRANCH?.trim() || 'main'
const MAX_IMAGE_BYTES = 3 * 1024 * 1024

interface UploadImageRequest {
  filename?: string
  contentType?: string
  folder?: string
  objectId?: string
  variant?: string
  data?: string
}

const ALLOWED_FOLDERS = new Set(['albums', 'thoughts', 'posts'])
const MIME_EXTENSIONS: Record<string, string> = {
  'image/avif': '.avif',
  'image/gif': '.gif',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/svg+xml': '.svg',
  'image/webp': '.webp',
}

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
) {
  setCorsHeaders(req, res, 'POST, OPTIONS', 'Content-Type, Authorization')
  res.setHeader('Cache-Control', 'no-store')

  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method not allowed' })
  }

  if (!THOUGHT_API_TOKEN) {
    return res.status(500).json({
      success: false,
      message: 'THOUGHT_API_TOKEN is not configured',
    })
  }

  const authHeader = req.headers.authorization || ''
  const token = authHeader.replace(/^Bearer\s+/i, '').trim()
  if (token !== THOUGHT_API_TOKEN) {
    return res.status(401).json({ success: false, message: '无效的 API Token' })
  }

  if (
    !getGithubToken() ||
    !hasAnyEnv('CONTENT_REPO', 'GITHUB_REPO')
  ) {
    return res.status(500).json({
      success: false,
      message: 'Missing required environment variables for image upload',
    })
  }

  try {
    const body = (req.body || {}) as UploadImageRequest
    const filename = body.filename?.trim()
    const contentType = body.contentType?.trim() || ''
    const folder = body.folder?.trim() || 'albums'
    const variant = body.variant?.trim()
    const rawData = body.data?.trim()

    if (!rawData) {
      return res.status(400).json({ success: false, message: '图片数据不能为空' })
    }
    if (!contentType.startsWith('image/')) {
      return res.status(400).json({ success: false, message: '只能上传图片文件' })
    }
    if (!ALLOWED_FOLDERS.has(folder)) {
      return res.status(400).json({ success: false, message: '上传目录无效' })
    }
    if (variant && variant !== 'thumb') {
      return res.status(400).json({ success: false, message: '图片变体无效' })
    }

    let objectId = body.objectId?.trim()
    if (!objectId) objectId = crypto.randomBytes(3).toString('hex')
    if (!/^[a-f0-9]{6}$/i.test(objectId)) {
      return res.status(400).json({ success: false, message: '图片 ID 无效' })
    }

    const buffer = Buffer.from(rawData, 'base64')
    if (buffer.length === 0) {
      return res.status(400).json({ success: false, message: '图片数据无效' })
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      return res.status(413).json({
        success: false,
        message: `图片不能超过 ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)}MB`,
      })
    }

    const extension =
      MIME_EXTENSIONS[contentType] ||
      (filename?.match(/\.[a-z0-9]+$/i)?.[0] || '.bin')
    const now = new Date()
    const year = String(now.getUTCFullYear())
    const month = String(now.getUTCMonth() + 1).padStart(2, '0')
    const suffix = variant === 'thumb' ? '-thumb' : ''
    const relativePath = `uploads/${folder}/${year}/${month}/${objectId}${suffix}${extension}`
    const filePath = `public/${relativePath}`
    const { owner, repo } = getRepoFromEnv('CONTENT_REPO', 'GITHUB_REPO')

    const response = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/contents/${encodePath(filePath)}`,
      {
        method: 'PUT',
        headers: buildGitHubHeaders(
          getGithubToken(),
          'astro-doge-upload-image',
          true,
        ),
        body: JSON.stringify({
          message: `chore: upload ${filename || relativePath}`,
          content: rawData,
          branch: CONTENT_BRANCH,
        }),
      },
    )

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300)
      return res.status(500).json({
        success: false,
        message: `GitHub 写入图片失败 (${response.status})`,
        detail,
      })
    }

    return res.status(201).json({
      success: true,
      message: '图片上传成功',
      data: {
        url: `${getSiteUrl()}/${relativePath}`,
        key: filePath,
        filename: filename || relativePath.split('/').at(-1),
      },
    })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : '图片上传失败',
    })
  }
}
