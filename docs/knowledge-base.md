# 知识库

知识库是一个和文章、碎碎念并列的顶层模块，入口在 `/knowledge`。

## 功能

- Markdown 笔记，支持标题、列表、引用、代码块、链接、图片
- 分类与标签筛选，标题/正文/标签全文搜索
- 按最近更新、最近创建、标题排序，置顶笔记
- 在线编辑：`/knowledge/new` 新建，`/knowledge/edit?slug=<slug>` 编辑
- 支持导入本地 `.md` / `.markdown` / `.mdx` / `.txt` 文件，自动读取 frontmatter 并填入标题、摘要、分类、标签、slug、来源链接和置顶状态
- 编辑时自动把草稿保存在浏览器本地，可恢复或丢弃
- 保存成功后，线上会通过 GitHub Contents API 自动提交，保留版本历史
- 知识库列表页可将全部笔记导出为 JSON 备份
- 全局搜索 `Ctrl/Cmd+K` 会同时搜索知识库笔记

## 内容目录

笔记存放在 `src/content/knowledge/`，默认文件名为 `<slug>.md`：

```md
---
title: 一篇笔记
description: 一句话摘要
date: 2026-12-30T10:00:00+08:00
updated: 2026-12-30T10:00:00+08:00
category: 技术
tags:
  - Markdown
  - 笔记
slug: my-note
sourceUrl: https://example.com/source
pinned: false
draft: false
---

正文内容。
```

也可以直接手动新建 Markdown 文件放进这个目录，然后正常提交、部署。

## 线上编辑配置

在线保存使用仓库已有的 GitHub 写入能力，需要：

- `GITHUB_TOKEN`：Fine-grained Token，对内容仓库有 `Contents: Read and write` 权限
- `CONTENT_REPO` 或 `GITHUB_REPO`：格式 `owner/repo`
- `CONTENT_BRANCH`：写入分支，默认 `main`
- `KNOWLEDGE_API_TOKEN`：编辑页输入的发布口令；未配置时回退 `THOUGHT_API_TOKEN`
- `SITE_TIMEZONE`：生成日期使用的时区，默认 `Asia/Shanghai`
- `KNOWLEDGE_CONTENT_DIR`：可选，默认 `src/content/knowledge`

本地运行 `bun dev` 时，保存会直接写入本地 `src/content/knowledge/`，不需要填写口令，也不会提交到 GitHub。

## 备份说明

1. **线上自动版本备份**：每次保存都会生成一次 GitHub commit，可在仓库历史中回滚。
2. **草稿自动保存**：编辑内容后约 1 秒自动保存到当前浏览器 localStorage；保存成功后会清除草稿。
3. **手动导出**：知识库列表页点击「导出备份」，下载包含全部正文的 JSON 文件。
