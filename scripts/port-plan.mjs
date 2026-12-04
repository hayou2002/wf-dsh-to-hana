#!/usr/bin/env node
/**
 * port-plan.mjs — DSH 插件到 Hana App 的只读盘点与移植计划验收。
 *
 * 用法：
 *   node port-plan.mjs scan --plugin <DSH 插件目录> [--out <audit.json>] [--plan <port-plan.json>] [--force] [--json]
 *   node port-plan.mjs check --plan <port-plan.json> [--app <Hana App 目录>] [--json]
 *
 * 预期：scan 只读源插件，静态收集工具、命令、路由、slot、网络域名、事件和疑似密钥；
 *       check 检查计划是否还有 pending、缺口是否写清、目标 App 是否是 v2。
 * 通过标准：
 *   scan 退出码 0 = 盘点完成（有警告也仍是 0）
 *   check 退出码 0 = 计划可进入下一阶段；1 = 计划不完整或有阻断；2 = 用法/环境错误；3 = 路径或格式疑似过时
 *
 * 最后验证：2026-12-04，Node 24.13.1。
 * 验证用例：
 *   node port-plan.mjs scan --plugin "C:\Users\Administrator\.agents\skills\wf-dsh-plugin\vendor\dsh-plugin-authoring\template"
 *   node port-plan.mjs check --plan <work>\port-plan.json --app <Hana App 目录>
 *
 * 脚本不打印任何密钥值；只报告「发现几处疑似明文密钥」。
 */

import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const EXIT_OK = 0
const EXIT_HIT = 1
const EXIT_BLOCKED = 2
const EXIT_STALE = 3

const PLAN_KIND = 'dsh-to-hana-port-plan'
const SCHEMA_VERSION = 1
const STATUSES = new Set(['pending', 'ported', 'substituted', 'degraded', 'blocked', 'not-applicable'])
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', '.cache', '.preview-audit'])
const SOURCE_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx'])
const KNOWN_SLOTS = [
  'conversation.chat.markdown.fence',
  'conversation.chat.node',
  'settings.section',
  'conversation.session.header.actions',
  'shell.overlay',
  'sidebar.panellist',
  'sidebar.panellist.actions',
]

function usage() {
  console.error(`用法：
  node port-plan.mjs scan --plugin <DSH 插件目录> [--out <audit.json>] [--plan <port-plan.json>] [--force] [--json]
  node port-plan.mjs check --plan <port-plan.json> [--app <Hana App 目录>] [--json]`)
}

function parseArgs(argv) {
  const [command, ...rest] = argv
  const out = { command, flags: {} }
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i]
    if (!token.startsWith('--')) throw new Error(`无法识别参数：${token}`)
    const eq = token.indexOf('=')
    if (eq !== -1) {
      out.flags[token.slice(2, eq)] = token.slice(eq + 1)
      continue
    }
    const key = token.slice(2)
    const next = rest[i + 1]
    if (next && !next.startsWith('--')) {
      out.flags[key] = next
      i++
    } else {
      out.flags[key] = true
    }
  }
  return out
}

function fail(code, message) {
  console.error(message)
  console.error(`结论：${code === EXIT_BLOCKED ? '跑不动' : code === EXIT_STALE ? '疑似过时' : '未通过'}（退出码 ${code}：${message}）`)
  process.exit(code)
}

function today() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function readText(file) {
  return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
}

function readJson(file) {
  try {
    return JSON.parse(readText(file))
  } catch (error) {
    fail(EXIT_STALE, `JSON 读不了：${file}（${error.message}）`)
  }
}

function walkFiles(root) {
  const files = []
  const queue = [root]
  while (queue.length > 0) {
    const current = queue.pop()
    let entries
    try {
      entries = fs.readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) queue.push(full)
      } else if (entry.isFile()) {
        files.push(full)
      }
    }
  }
  return files
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length
}

function addCapability(map, kind, name, file, root, line) {
  const clean = String(name || '').trim()
  if (!clean) return
  const key = `${kind}:${clean}`
  if (map.has(key)) return
  map.set(key, {
    id: key,
    kind,
    name: clean,
    file: path.relative(root, file).replaceAll('\\', '/'),
    line,
  })
}

function collectMatches(map, text, file, root, regex, kind, group = 1) {
  for (const match of text.matchAll(regex)) {
    addCapability(map, kind, match[group], file, root, lineOf(text, match.index || 0))
  }
}

function scanPlugin(dir) {
  const root = path.resolve(dir)
  if (!fs.existsSync(root)) fail(EXIT_STALE, `目录不存在：${root}`)
  const pkgPath = path.join(root, 'package.json')
  if (!fs.existsSync(pkgPath)) fail(EXIT_STALE, `不是 DSH 插件目录：缺 package.json（${root}）`)

  const pkg = readJson(pkgPath)
  const capabilities = new Map()
  const files = walkFiles(root)
  const sourceFiles = files.filter((file) => SOURCE_EXTENSIONS.has(path.extname(file).toLowerCase()))
  const hosts = new Set()
  const warnings = []
  let secretHits = 0

  const hasClientFile = files.some((file) => /(^|[\\/])(lib[\\/])?client\.(js|mjs|cjs|ts)$/.test(file))
  const hasClientExport = Boolean(pkg.exports && (pkg.exports['./client'] || pkg.exports['./client.js']))
  if (hasClientFile || hasClientExport) addCapability(capabilities, 'client', 'client', pkgPath, root, 1)

  const patchPath = path.join(root, 'cordis.patch.yml')
  if (!fs.existsSync(patchPath)) warnings.push('缺 cordis.patch.yml：可能不是可装载的 DSH 插件，先确认来源')

  for (const file of sourceFiles) {
    const text = readText(file)
    const consts = new Map()
    for (const match of text.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*['"`]([^'"`]+)['"`]/g)) {
      consts.set(match[1], match[2])
    }

    collectMatches(capabilities, text, file, root, /ctx\.tools\.register\s*\(\s*\{[\s\S]{0,600}?\bname\s*:\s*['"`]([^'"`]+)['"`]/g, 'tool')
    collectMatches(capabilities, text, file, root, /ctx\.commands\.register\s*\(\s*\{[\s\S]{0,600}?\bname\s*:\s*['"`]([^'"`]+)['"`]/g, 'command')
    collectMatches(capabilities, text, file, root, /ctx\.on\s*\(\s*['"`]([^'"`]+)['"`]/g, 'event')
    collectMatches(capabilities, text, file, root, /ctx\.slots\.register\s*\(\s*['"`]([^'"`]+)['"`]/g, 'slot')
    collectMatches(capabilities, text, file, root, /\bname\s*:\s*['"`]([^'"`]+)['"`]\s*,[\s\S]{0,2000}?\bparameters\s*:/g, 'tool')

    for (const match of text.matchAll(/\b(?:webServer|ws|cctx\.webServer)\.register\s*\(\s*\{[\s\S]{0,800}?\bpath\s*:\s*(?:['"`]([^'"`]+)['"`]|([A-Za-z_$][\w$]*))/g)) {
      const routeName = match[1] || consts.get(match[2]) || `(变量 ${match[2]})`
      addCapability(capabilities, 'route', routeName, file, root, lineOf(text, match.index || 0))
    }

    for (const slot of KNOWN_SLOTS) {
      if (text.includes(slot)) addCapability(capabilities, 'slot', slot, file, root, lineOf(text, text.indexOf(slot)))
    }

    if (/\bllm\.(prepareCall|stream)\b/.test(text)) addCapability(capabilities, 'llm', 'llm', file, root, 1)
    if (/\bctx\.(jobs|tasks)\b|\bjobs\./.test(text)) addCapability(capabilities, 'jobs', 'jobs', file, root, 1)
    if (/\bctx\.process\b|child_process|\bspawn\s*\(/.test(text)) addCapability(capabilities, 'process', 'process', file, root, 1)
    if (/\bctx\.media\./.test(text)) addCapability(capabilities, 'media', 'media', file, root, 1)
    if (/\bmcpServers\b|\bsdk\.mcp\b|\bctx\.mcp\b/.test(text)) addCapability(capabilities, 'mcp', 'mcp', file, root, 1)
    if (/\bctx\.(get|inject)\s*\([^)]*['"](storage|sessionPersistence)['"]/.test(text)) {
      addCapability(capabilities, 'storage', 'storage', file, root, 1)
    }

    for (const match of text.matchAll(/https?:\/\/[^\s'"`)<>\]]+/g)) {
      try {
        const host = new URL(match[0]).host
        if (host && !host.includes('$') && !host.includes('{') && (host.includes('.') || host === 'localhost')) {
          hosts.add(host)
        }
      } catch {
        // 忽略解析不了的片段
      }
    }

    if (/\b(sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{20,})\b/.test(text)) secretHits += 1
    if (/\b(api[_-]?key|secret|token)\s*[:=]\s*['"][^'"]{12,}['"]/i.test(text)) secretHits += 1
  }

  if (secretHits > 0) warnings.push(`发现 ${secretHits} 个文件含疑似明文密钥（值已省略，先处理再移植）`)

  const rows = [...capabilities.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name))
  const audit = {
    kind: 'dsh-plugin-audit',
    schema: SCHEMA_VERSION,
    scanned_at: today(),
    plugin: {
      name: String(pkg.name || ''),
      version: String(pkg.version || ''),
      manifest_version: pkg.dsh?.manifestVersion || pkg.dsh?.manifest_version || null,
      root,
      has_patch: fs.existsSync(patchPath),
      has_client: hasClientFile || hasClientExport,
    },
    files_scanned: sourceFiles.length,
    capabilities: rows,
    network_hosts: [...hosts].sort(),
    warnings,
  }

  const plan = {
    kind: PLAN_KIND,
    schema: SCHEMA_VERSION,
    source: {
      name: audit.plugin.name,
      version: audit.plugin.version,
      root,
    },
    target: {
      app: '',
      manifest_version: 2,
      route: '',
    },
    capabilities: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      name: row.name,
      status: 'pending',
      hana: '',
      evidence: '',
      notes: row.file ? `源：${row.file}:${row.line}` : '',
    })),
    updated: today(),
  }

  return { audit, plan }
}

function writeJson(file, value, force) {
  const full = path.resolve(file)
  if (fs.existsSync(full) && !force) {
    fail(EXIT_BLOCKED, `目标已存在，拒绝覆盖：${full}（确认后加 --force）`)
  }
  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  return full
}

function cmdScan(flags) {
  if (!flags.plugin || flags.plugin === true) {
    usage()
    fail(EXIT_BLOCKED, 'scan 需要 --plugin <DSH 插件目录>')
  }
  const { audit, plan } = scanPlugin(String(flags.plugin))
  const result = { audit, plan, audit_path: '', plan_path: '' }
  if (flags.out && flags.out !== true) result.audit_path = writeJson(String(flags.out), audit, Boolean(flags.force))
  if (flags.plan && flags.plan !== true) result.plan_path = writeJson(String(flags.plan), plan, Boolean(flags.force))

  if (flags.json) {
    console.log(JSON.stringify({
      plugin: audit.plugin,
      files_scanned: audit.files_scanned,
      capabilities: audit.capabilities.length,
      network_hosts: audit.network_hosts,
      warnings: audit.warnings,
      audit_path: result.audit_path,
      plan_path: result.plan_path,
    }, null, 2))
    return
  }

  console.log(`# ${audit.plugin.name || '(未命名)'} ${audit.plugin.version || ''}`)
  console.log(`源目录：${audit.plugin.root}`)
  console.log(`扫描文件：${audit.files_scanned} · 能力：${audit.capabilities.length} · 网络域名：${audit.network_hosts.length}`)
  for (const row of audit.capabilities) {
    console.log(`- ${row.kind.padEnd(8)} ${row.name}  (${row.file}:${row.line})`)
  }
  if (audit.network_hosts.length > 0) console.log(`网络：${audit.network_hosts.join(', ')}`)
  for (const warning of audit.warnings) console.log(`注意：${warning}`)
  if (result.audit_path) console.log(`审计：${result.audit_path}`)
  if (result.plan_path) console.log(`计划：${result.plan_path}`)
  console.log(`结论：盘点完成（退出码 0：${audit.capabilities.length} 项能力，${audit.warnings.length} 条提醒）`)
}

function nonEmpty(value) {
  if (Array.isArray(value)) return value.length > 0
  return Boolean(String(value || '').trim())
}

function checkPlan(flags) {
  if (!flags.plan || flags.plan === true) {
    usage()
    fail(EXIT_BLOCKED, 'check 需要 --plan <port-plan.json>')
  }
  const planPath = path.resolve(String(flags.plan))
  if (!fs.existsSync(planPath)) fail(EXIT_STALE, `计划不存在：${planPath}`)
  const plan = readJson(planPath)
  if (plan.kind !== PLAN_KIND) fail(EXIT_STALE, `不是本工作流的计划：kind=${plan.kind || '(空)'}`)
  const rows = Array.isArray(plan.capabilities) ? plan.capabilities : []
  if (rows.length === 0) fail(EXIT_HIT, '计划里没有能力行')

  const problems = []
  const warnings = []
  for (const row of rows) {
    const label = `${row.kind}:${row.name}`
    const status = String(row.status || 'pending')
    if (!STATUSES.has(status)) {
      problems.push(`${label} 状态非法：${status}`)
      continue
    }
    if (status === 'pending') problems.push(`${label} 仍是 pending`)
    if ((status === 'ported' || status === 'substituted') && (!nonEmpty(row.hana) || !nonEmpty(row.evidence))) {
      problems.push(`${label} 标了 ${status}，但缺 hana 落点或验证证据`)
    }
    if ((status === 'degraded' || status === 'blocked' || status === 'not-applicable') && !nonEmpty(row.notes)) {
      problems.push(`${label} 标了 ${status}，但没写具体缺口/原因`)
    }
  }

  let appInfo = null
  if (flags.app && flags.app !== true) {
    const appRoot = path.resolve(String(flags.app))
    const manifestPath = path.join(appRoot, 'manifest.json')
    if (!fs.existsSync(manifestPath)) {
      problems.push(`目标 App 缺 manifest.json：${appRoot}`)
    } else {
      const manifest = readJson(manifestPath)
      const version = manifest.manifestVersion ?? manifest.manifest_version
      if (Number(version) !== 2) problems.push(`目标 App 不是 manifestVersion 2：${version}`)
      appInfo = { root: appRoot, name: manifest.name || '', version }

      const files = walkFiles(appRoot).filter((file) => SOURCE_EXTENSIONS.has(path.extname(file).toLowerCase()) || file.endsWith('.html'))
      const text = files.map((file) => readText(file)).join('\n')
      for (const row of rows) {
        if (row.kind === 'tool' && (row.status === 'ported' || row.status === 'substituted') && !text.includes(row.name)) {
          warnings.push(`工具 ${row.name} 在目标 App 源码里没找到同名注册，确认是否改名`)
        }
      }
    }
  }

  if (flags.json) {
    console.log(JSON.stringify({ plan: planPath, app: appInfo, problems, warnings, capabilities: rows.length }, null, 2))
  } else {
    console.log(`# 移植计划：${planPath}`)
    if (appInfo) console.log(`目标 App：${appInfo.name || '(未命名)'} · manifestVersion ${appInfo.version} · ${appInfo.root}`)
    for (const row of rows) {
      console.log(`- ${String(row.status).padEnd(14)} ${row.kind}:${row.name}  -> ${row.hana || '(未填)'}`)
    }
    for (const warning of warnings) console.log(`注意：${warning}`)
    for (const problem of problems) console.log(`问题：${problem}`)
  }

  if (problems.length > 0) {
    console.log(`结论：命中问题（退出码 1：${problems.length} 项待处理，${warnings.length} 条提醒）`)
    process.exit(EXIT_HIT)
  }
  console.log(`结论：通过（退出码 0：${rows.length} 项能力都有状态，${warnings.length} 条提醒）`)
}

function main() {
  const { command, flags } = parseArgs(process.argv.slice(2))
  if (command === 'scan') return cmdScan(flags)
  if (command === 'check') return checkPlan(flags)
  usage()
  fail(EXIT_BLOCKED, `未知命令：${command || '(空)'}`)
}

main()
