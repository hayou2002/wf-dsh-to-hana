#!/usr/bin/env node
/**
 * port-plan.mjs — Hana App 到 DSH 插件的只读盘点与移植计划验收。
 *
 * 用法：
 *   node port-plan.mjs scan --app <Hana App 目录> --out <audit.json> --plan <port-plan.json>
 *   node port-plan.mjs check --plan <port-plan.json> --plugin <DSH 插件目录>
 *
 * 退出码：
 *   0 通过 / 盘点完成
 *   1 有阻断问题（源 App 不适用、计划未完成或证据不足）
 *   2 用法或环境错误
 *   3 计划/路径疑似过时
 *
 * 脚本只读源 App 和目标插件；只有显式传 --out/--plan 时才写 JSON。
 * 最后验证：2026-12-01，Node 24.13.1，DSH 0.2.2-rc.5。
 */

import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const SCHEMA_VERSION = 1
const PLAN_KIND = 'hana-to-dsh-port-plan'
const STATUSES = new Set(['pending', 'ported', 'substituted', 'degraded', 'blocked', 'not-applicable'])
const SOURCE_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx'])
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', '.cache', '.preview-audit', 'sdk', 'vendor'])

function usage() {
  console.error(`用法：
  node port-plan.mjs scan --app <Hana App 目录> [--out <audit.json>] [--plan <port-plan.json>] [--package-name <dsh-name>] [--json]
  node port-plan.mjs check --plan <port-plan.json> [--plugin <DSH 插件目录>] [--json]`)
}

function parseArgs(argv) {
  const [command, ...rest] = argv
  const out = { command, flags: {} }
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i]
    if (!token.startsWith('--')) {
      throw new Error(`无法识别参数：${token}`)
    }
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
  console.error(`结论：${code === 2 ? '跑不动' : '未通过'}（退出码 ${code}：${message}）`)
  process.exit(code)
}

function isInside(root, candidate) {
  const rel = path.relative(path.resolve(root), path.resolve(candidate))
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

function resolveInside(root, rel) {
  const full = path.resolve(root, rel)
  if (!isInside(root, full)) throw new Error(`路径逃逸安装目录：${rel}`)
  return full
}

function walkFiles(root) {
  const files = []
  const queue = [root]
  while (queue.length > 0) {
    const current = queue.shift()
    let entries
    try {
      entries = fs.readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.name !== '.gitignore') continue
      if (SKIP_DIRS.has(entry.name)) continue
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) queue.push(full)
      else if (entry.isFile()) files.push(full)
    }
  }
  return files
}

function rel(root, file) {
  return path.relative(root, file).split(path.sep).join('/')
}

function lineAt(text, index) {
  return text.slice(0, Math.max(0, index)).split('\n').length
}

function safeId(value) {
  return String(value || 'unknown')
    .replace(/[^A-Za-z0-9_.:-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

function ensureDir(file) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
}

function writeJson(file, value) {
  ensureDir(file)
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8')
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`无法读取 JSON：${file}（${error.message}）`)
  }
}

function addIssue(list, severity, code, message) {
  list.push({ severity, code, message })
}

function targetFor(kind, name, manifest = {}) {
  switch (kind) {
    case 'tool':
      return 'ctx.tools.register'
    case 'command':
      return 'ctx.commands.register'
    case 'route':
      return "ctx.webServer.register({ kind: 'prefix', auth: 'required' })"
    case 'hook':
    case 'event':
      return "ctx.on('session/event', ...) + ctx.effect cleanup"
    case 'storage':
      return '$DSH_HOME/<package>/'
    case 'network':
      return 'Host fetch + configured allowlist'
    case 'process':
      return 'Host subprocess / target DSH service (verify)'
    case 'runtime':
      return 'Host module or external service; not a managed Hana runtime'
    case 'tasks':
      return 'DSH jobs / task service (verify)'
    case 'media':
      return 'DSH media/LLM service or tool fallback'
    case 'credentials':
      return 'DSH credential/config service; Host only'
    case 'sessions':
      return 'DSH agents/session service (verify)'
    case 'interaction':
      return 'DSH approval/slot/fence fallback'
    case 'surfaces':
      return 'DSH panel/slot/overlay or external surface (verify)'
    case 'windows':
      return 'shell.overlay / external window (verify)'
    case 'instances':
      return 'DSH plugin instance lifecycle + storage'
    case 'environments':
      return 'DSH profile/environment model (verify)'
    case 'notifications':
      return 'DSH overlay/toast or host notification (verify)'
    case 'mcp':
      return 'DSH MCP client/config (verify)'
    case 'resources':
      return 'Host filesystem/resource service'
    case 'preview':
      return 'DSH preview surface if available; otherwise export/open fallback'
    case 'clipboard':
      return 'Client Clipboard API with permission fallback'
    case 'agents':
      return 'DSH agents service (verify)'
    case 'models':
      return 'DSH llm service with explicit provider/model'
    case 'bus':
      return 'DSH events/connection service'
    case 'public-data':
      return 'plugin-owned storage or target public service (verify)'
    case 'settings':
      return 'settings.section + config/local UI state'
    case 'card':
      return manifest?.contributes?.cards?.some((card) => card?.siteNavEntry || card?.realization === 'page' || card?.fpFullPanel)
        ? 'settings.section or target main panel slot'
        : 'conversation.chat.markdown.fence'
    case 'ui-message-action':
      return 'verified message/session action slot, else command'
    case 'ui-input-status':
      return 'verified input slot, else session header action or command'
    case 'ui-keybinding':
      return 'DSH shortcut service / command'
    case 'ui-companion':
      return 'verified input/header slot, else command'
    case 'provider':
      return 'DSH provider/media service if available; otherwise tool fallback'
    case 'message-renderer':
      return 'conversation.chat.markdown.fence / verified custom node'
    case 'previewer':
      return 'DSH preview surface if available; otherwise export/open fallback'
    case 'agent-type':
      return 'DSH agent preset/skill (verify)'
    case 'cli-flag':
      return 'DSH CLI/profile feature (verify)'
    case 'permission':
      return targetForPermission(name)
    default:
      return 'target DSH contract (verify)'
  }
}

function targetForPermission(name) {
  const value = String(name || '')
  if (value.includes('tools')) return 'ctx.tools.register'
  if (value.includes('commands')) return 'ctx.commands.register'
  if (value.includes('network')) return 'Host fetch allowlist'
  if (value.includes('process')) return 'Host subprocess with explicit policy'
  if (value.includes('sessions')) return 'DSH session/agent service'
  if (value.includes('hooks')) return "ctx.on('session/event') + ctx.effect"
  if (value.includes('media')) return 'DSH media service (verify)'
  if (value.includes('ui')) return 'verified DSH slot/fence'
  if (value.includes('runtime')) return 'Host module or external service'
  if (value.includes('surfaces') || value.includes('windows')) return 'DSH panel/overlay or external surface'
  if (value.includes('instances') || value.includes('environments')) return 'DSH profile/instance lifecycle'
  if (value.includes('mcp')) return 'DSH MCP client/config'
  if (value.includes('resources')) return 'Host filesystem/resource service'
  if (value.includes('preview')) return 'DSH preview surface or export fallback'
  if (value.includes('clipboard')) return 'Client Clipboard API with fallback'
  if (value.includes('agents') || value.includes('models')) return 'DSH agents/llm service'
  if (value.includes('notifications')) return 'DSH overlay/toast or host notification'
  return 'code-level guard + README (no equivalent Hana ledger)'
}

function makePlan(source, packageName) {
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: PLAN_KIND,
    generatedAt: new Date().toISOString(),
    source,
    target: {
      packageName: packageName || `dsh-${source.id || 'hana-app'}`,
      path: '',
      notes: '由 port-plan.mjs scan 生成；完成目标契约后补 path。',
    },
    verification: {
      unit: false,
      realUi: false,
      installed: false,
      toolCalled: false,
      uiOpened: false,
      restartSurvived: false,
      cleanup: false,
      evidence: [],
    },
    capabilities: [],
  }
}

function addCapability(plan, item) {
  const id = item.id || `${item.kind}:${item.name || 'unnamed'}`
  if (plan.capabilities.some((entry) => entry.id === id)) return
  plan.capabilities.push({
    id,
    kind: item.kind,
    title: item.title || item.name || id,
    source: item.source || '',
    target: item.target || targetFor(item.kind, item.name, plan.source.manifest),
    status: 'pending',
    reason: '',
    userAccepted: false,
    evidence: [],
    notes: item.notes || '',
  })
}

function extractNames(text, start, length = 1800) {
  const chunk = text.slice(start, start + length)
  const names = []
  const re = /\bname\s*:\s*['"]([^'"]+)['"]/g
  let match
  while ((match = re.exec(chunk))) {
    if (match[1] && !names.includes(match[1])) names.push(match[1])
  }
  return names
}

function detectSignals(appDir, files) {
  const signals = []
  const warnings = []
  const detectors = [
    { kind: 'tool', regex: /\b(?:ctx|sdk|c)\.tools\.register\s*\(/g, label: '模型工具' },
    { kind: 'command', regex: /\b(?:ctx|sdk|c)\.commands\.register\s*\(/g, label: '斜杠命令' },
    { kind: 'route', regex: /\b(?:ctx|sdk|c)\.routes\.register\s*\(/g, label: 'App 路由' },
    { kind: 'hook', regex: /\b(?:ctx|sdk)\.hooks?\.(?:on|register|observe)\s*\(/g, label: '生命周期钩子' },
    { kind: 'storage', regex: /\b(?:sdk|ctx)\.(?:storage|dataDir)\b/g, label: 'App 存储' },
    { kind: 'network', regex: /\b(?:sdk|ctx)\.network\.fetch\s*\(/g, label: '出站网络' },
    { kind: 'process', regex: /\b(?:ctx|sdk)\.process\b/g, label: '本机进程' },
    { kind: 'runtime', regex: /\b(?:ctx|sdk)\.runtime\.(?:start|fetch)\s*\(/g, label: '受管运行时/服务' },
    { kind: 'tasks', regex: /\b(?:ctx|sdk)\.tasks\b/g, label: '后台任务' },
    { kind: 'media', regex: /\b(?:ctx|sdk)\.media\b/g, label: '媒体/语音能力' },
    { kind: 'credentials', regex: /\b(?:ctx|sdk)\.credentials\b|provider:credentials/g, label: '凭据读取' },
    { kind: 'sessions', regex: /\b(?:ctx|sdk)\.sessions\b|session:(?:read|write|send|start|history)/g, label: '会话读写' },
    { kind: 'interaction', regex: /\b(?:ctx|sdk)\.(?:inputBanner|userInteraction|inputPanel)\b/g, label: '用户交互' },
    { kind: 'surfaces', regex: /\b(?:ctx|sdk)\.surfaces\b/g, label: 'Hana surfaces' },
    { kind: 'windows', regex: /\b(?:ctx|sdk)\.windows\b/g, label: 'App 窗口' },
    { kind: 'instances', regex: /\b(?:ctx|sdk)\.instances\b/g, label: 'App 实例' },
    { kind: 'environments', regex: /\b(?:ctx|sdk)\.environments\b/g, label: '环境/Agent 配置' },
    { kind: 'notifications', regex: /\b(?:ctx|sdk)\.notifications\b/g, label: '通知' },
    { kind: 'mcp', regex: /\b(?:ctx|sdk)\.mcp\b/g, label: 'MCP 能力' },
    { kind: 'resources', regex: /\b(?:ctx|sdk)\.resources\b/g, label: '资源/文件' },
    { kind: 'preview', regex: /\b(?:ctx|sdk)\.preview\b/g, label: '预览/文档视图' },
    { kind: 'clipboard', regex: /\b(?:ctx|sdk)\.clipboard\b|ui\.clipboard-write/g, label: '剪贴板' },
    { kind: 'agents', regex: /\b(?:ctx|sdk)\.agents\b/g, label: 'Agent 服务' },
    { kind: 'models', regex: /\b(?:ctx|sdk)\.models\b/g, label: '模型服务' },
    { kind: 'bus', regex: /\b(?:ctx|sdk)\.bus\b/g, label: 'App bus' },
    { kind: 'public-data', regex: /\b(?:ctx|sdk)\.publicData\b/g, label: '公开数据共享' },
    { kind: 'settings', regex: /\b(?:ctx|sdk)\.(?:config|settings)\b/g, label: '配置/设置' },
  ]

  for (const file of files) {
    const ext = path.extname(file).toLowerCase()
    if (!SOURCE_EXTENSIONS.has(ext) || file.endsWith('.d.ts')) continue
    let text
    try {
      const stat = fs.statSync(file)
      if (stat.size > 2 * 1024 * 1024) {
        warnings.push(`${rel(appDir, file)} 超过 2 MiB，已跳过源码扫描。`)
        continue
      }
      text = fs.readFileSync(file, 'utf8')
    } catch {
      continue
    }
    for (const detector of detectors) {
      detector.regex.lastIndex = 0
      let match
      while ((match = detector.regex.exec(text))) {
        const names = detector.kind === 'tool' || detector.kind === 'command'
          ? extractNames(text, match.index)
          : []
        const base = {
          kind: detector.kind,
          label: detector.label,
          file: rel(appDir, file),
          line: lineAt(text, match.index),
          snippet: text.slice(match.index, match.index + 180).replace(/\s+/g, ' ').trim(),
        }
        if (names.length === 0) {
          signals.push({ ...base, name: '', title: detector.label })
        } else {
          for (const name of names) {
            signals.push({ ...base, name, title: `${detector.label}：${name}` })
          }
        }
      }
    }
  }
  return { signals, warnings }
}

function planFromManifest(plan, manifest) {
  const contributes = manifest.contributes && typeof manifest.contributes === 'object' ? manifest.contributes : {}
  const capabilities = Array.isArray(manifest.capabilities) ? manifest.capabilities : []
  for (const capability of capabilities) {
    addCapability(plan, {
      kind: 'permission',
      name: capability,
      title: `权限声明：${capability}`,
      source: 'manifest.capabilities',
      target: targetForPermission(capability),
      notes: 'DSH 没有同名 App 权限账本；必须用代码级检查/配置重新落实。',
    })
  }

  if (manifest.network && typeof manifest.network === 'object') {
    addCapability(plan, {
      kind: 'network',
      name: 'manifest.network',
      title: '出站网络声明',
      source: 'manifest.network',
      target: 'Host fetch + configured allowlist',
      notes: '保留域名/方法/超时/响应上限，在 Host 侧执行。',
    })
  }

  for (const card of Array.isArray(contributes.cards) ? contributes.cards : []) {
    const cardId = card && card.id ? card.id : 'unnamed'
    addCapability(plan, {
      kind: 'card',
      name: cardId,
      title: `卡片：${card.title || cardId}`,
      source: `contributes.cards.${cardId}`,
      notes: card.service ? '卡片依赖 App 自建服务，优先重写为 Host 路由或外部服务。' : '',
    })
  }

  const ui = contributes.ui && typeof contributes.ui === 'object' ? contributes.ui : {}
  const uiKinds = [
    ['messageActions', 'ui-message-action', '消息动作'],
    ['inputStatus', 'ui-input-status', '输入栏状态'],
    ['keybindings', 'ui-keybinding', '快捷键'],
    ['companions', 'ui-companion', '输入提示/companion'],
  ]
  for (const [key, kind, label] of uiKinds) {
    for (const entry of Array.isArray(ui[key]) ? ui[key] : []) {
      const id = entry && entry.id ? entry.id : 'unnamed'
      addCapability(plan, {
        kind,
        name: id,
        title: `${label}：${id}`,
        source: `contributes.ui.${key}.${id}`,
        notes: '必须在目标 DSH 实际 slot 清单里确认座位。',
      })
    }
  }

  for (const key of ['settings', 'providers', 'nativeProviders', 'messageRenderers', 'previewers', 'agentTypes', 'cliFlags', 'homeActions']) {
    const value = contributes[key]
    if (!value) continue
    const kind = {
      settings: 'settings',
      providers: 'provider',
      nativeProviders: 'provider',
      messageRenderers: 'message-renderer',
      previewers: 'previewer',
      agentTypes: 'agent-type',
      cliFlags: 'cli-flag',
      homeActions: 'ui-message-action',
    }[key]
    const list = Array.isArray(value) ? value : [value]
    for (const [index, entry] of list.entries()) {
      const id = entry && typeof entry === 'object' && entry.id ? entry.id : `${key}-${index + 1}`
      addCapability(plan, {
        kind,
        name: id,
        title: `${key}：${id}`,
        source: `contributes.${key}`,
        notes: '目标 DSH 没有对应入口时标 degraded/blocked。',
      })
    }
  }
}

function planFromSignals(plan, signals) {
  for (const signal of signals) {
    if (!signal.name && !['tool', 'command'].includes(signal.kind) && plan.capabilities.some((entry) => entry.kind === signal.kind)) {
      continue
    }
    if (!signal.name && ['tool', 'command'].includes(signal.kind)) {
      addCapability(plan, {
        kind: signal.kind,
        name: `${signal.kind}-${signal.line}-${signal.file}`,
        title: signal.title,
        source: `${signal.file}:${signal.line}`,
        notes: '未能静态解析出名称，必须人工打开源码确认。',
      })
      continue
    }
    addCapability(plan, {
      kind: signal.kind,
      name: signal.name || signal.kind,
      title: signal.title,
      source: `${signal.file}:${signal.line}`,
      notes: signal.snippet,
    })
  }
}

function scan(appArg, packageName) {
  const appDir = path.resolve(appArg)
  if (!fs.existsSync(appDir) || !fs.statSync(appDir).isDirectory()) {
    fail(2, `Hana App 目录不存在：${appDir}`)
  }
  const manifestPath = path.join(appDir, 'manifest.json')
  if (!fs.existsSync(manifestPath)) {
    fail(2, `找不到 manifest.json：${manifestPath}`)
  }
  const manifest = readJson(manifestPath)
  const blocking = []
  const warnings = []
  if (manifest.manifestVersion !== 2) {
    addIssue(blocking, 'error', 'unsupported-manifest', `只支持 manifestVersion 2；当前为 ${manifest.manifestVersion ?? '未声明'}。`)
  }
  if (!manifest.id) addIssue(blocking, 'error', 'missing-id', 'manifest.id 缺失。')
  if (!manifest.entry) addIssue(blocking, 'error', 'missing-entry', 'manifest.entry 缺失。')

  let entryPath = ''
  if (manifest.entry) {
    try {
      entryPath = resolveInside(appDir, manifest.entry)
      if (!fs.existsSync(entryPath)) addIssue(blocking, 'error', 'missing-entry-file', `入口文件不存在：${manifest.entry}`)
    } catch (error) {
      addIssue(blocking, 'error', 'entry-escape', error.message)
    }
  }

  const allFiles = walkFiles(appDir)
  const sourceFiles = allFiles.filter((file) => SOURCE_EXTENSIONS.has(path.extname(file).toLowerCase()))
  const { signals, warnings: signalWarnings } = detectSignals(appDir, sourceFiles)
  warnings.push(...signalWarnings)

  const source = {
    path: appDir,
    manifestPath,
    manifestVersion: manifest.manifestVersion,
    id: manifest.id || '',
    name: manifest.name || manifest.id || '',
    version: manifest.version || '',
    entry: manifest.entry || '',
    entryPath,
    icon: manifest.icon || '',
    minAppVersion: manifest.minAppVersion || '',
    capabilities: Array.isArray(manifest.capabilities) ? manifest.capabilities : [],
    network: manifest.network || null,
    manifest,
  }
  const plan = makePlan(source, packageName)
  planFromManifest(plan, manifest)
  planFromSignals(plan, signals)

  const ui = manifest.contributes && manifest.contributes.ui ? manifest.contributes.ui : {}
  const hasUi = Boolean(
    (manifest.contributes && Array.isArray(manifest.contributes.cards) && manifest.contributes.cards.length > 0) ||
    (ui && Object.keys(ui).length > 0) ||
    (manifest.contributes && (manifest.contributes.homeActions || manifest.contributes.previewers))
  )
  plan.verification.uiExpected = hasUi
  source.hasUi = hasUi

  const counts = {}
  for (const signal of signals) counts[signal.kind] = (counts[signal.kind] || 0) + 1
  const audit = {
    schemaVersion: SCHEMA_VERSION,
    kind: 'hana-app-audit',
    generatedAt: new Date().toISOString(),
    source: {
      path: appDir,
      manifestPath,
      manifestVersion: manifest.manifestVersion,
      id: manifest.id || '',
      name: manifest.name || manifest.id || '',
      version: manifest.version || '',
      entry: manifest.entry || '',
      entryPath,
      icon: manifest.icon || '',
      minAppVersion: manifest.minAppVersion || '',
      capabilities: source.capabilities,
      network: source.network,
      hasUi,
    },
    files: {
      total: allFiles.length,
      source: sourceFiles.length,
      relative: allFiles.map((file) => rel(appDir, file)).slice(0, 5000),
    },
    manifest,
    signals,
    signalCounts: counts,
    blocking,
    warnings,
  }

  return { audit, plan, blocking }
}

function printScan(result, jsonMode) {
  const { audit, plan, blocking } = result
  if (jsonMode) {
    process.stdout.write(JSON.stringify({ audit, plan }, null, 2) + '\n')
    return blocking.length ? 1 : 0
  }
  console.log(`Hana App：${audit.source.name || audit.source.id} ${audit.source.version || ''}`.trim())
  console.log(`目录：${audit.source.path}`)
  console.log(`入口：${audit.source.entry || '（缺失）'}`)
  console.log(`文件：${audit.files.total} 个（源码 ${audit.files.source} 个）`)
  console.log(`能力：${plan.capabilities.length} 项；信号：${JSON.stringify(audit.signalCounts)}`)
  if (audit.warnings.length) {
    console.log('警告：')
    for (const warning of audit.warnings) console.log(`- ${warning}`)
  }
  if (blocking.length) {
    console.log('阻断：')
    for (const issue of blocking) console.log(`- ${issue.message}`)
    console.log(`结论：不适用（退出码 1：${blocking.length} 个源 App 问题）`)
    return 1
  }
  console.log(`结论：已盘点（退出码 0：${plan.capabilities.length} 项能力，下一步逐项填状态）`)
  return 0
}

function validatePlugin(pluginArg, plan, issues, warnings) {
  const pluginDir = path.resolve(pluginArg)
  if (!fs.existsSync(pluginDir) || !fs.statSync(pluginDir).isDirectory()) {
    issues.push(`DSH 插件目录不存在：${pluginDir}`)
    return
  }
  const packagePath = path.join(pluginDir, 'package.json')
  if (!fs.existsSync(packagePath)) {
    issues.push('DSH 插件缺少 package.json。')
    return
  }
  let pkg
  try {
    pkg = readJson(packagePath)
  } catch (error) {
    issues.push(error.message)
    return
  }
  if (!pkg.name) issues.push('package.json.name 缺失。')
  if (plan.target?.packageName && pkg.name && pkg.name !== plan.target.packageName) {
    warnings.push(`计划包名 ${plan.target.packageName} 与 package.json.name ${pkg.name} 不一致。`)
  }
  const main = pkg.main || (pkg.exports && pkg.exports['.'])
  if (!main) issues.push('package.json 缺少 main 或 exports["."]。')
  else if (!fs.existsSync(path.join(pluginDir, main))) issues.push(`Host 入口不存在：${main}`)
  if (!pkg.dsh || pkg.dsh.manifestVersion !== 1) issues.push('package.json 缺少合法的 dsh.manifestVersion = 1。')
  const patch = pkg.dsh?.bundle?.patch
  if (!patch) issues.push('package.json 缺少 dsh.bundle.patch。')
  else if (!fs.existsSync(path.join(pluginDir, patch))) issues.push(`bundle patch 不存在：${patch}`)
  const clientExport = pkg.exports && pkg.exports['./client']
  if (plan.source?.hasUi) {
    if (!clientExport) issues.push('源 App 有 UI，但 package.json 缺少 exports["./client"]。')
    else {
      const clientPath = path.join(pluginDir, clientExport)
      if (!fs.existsSync(clientPath)) issues.push(`Client bundle 不存在：${clientExport}`)
      else {
        const text = fs.readFileSync(clientPath, 'utf8')
        if (!text.includes('__ModuleLoader__.load')) issues.push('Client bundle 没有调用 __ModuleLoader__.load。')
        if (pkg.name) {
          const idMatch = text.match(/__ModuleLoader__\.load\s*\(\s*\{[\s\S]{0,240}?\bid\s*:\s*['"]([^'"]+)['"]/)
          if (idMatch && idMatch[1] !== pkg.name) issues.push(`Client loader id ${idMatch[1]} 不等于 package.json.name ${pkg.name}。`)
        }
      }
    }
  }
  const icon = pkg.icon || (pkg.dsh && pkg.dsh.icon)
  if (icon && !fs.existsSync(path.join(pluginDir, icon))) warnings.push(`图标文件不存在：${icon}`)
  const patchPath = patch ? path.join(pluginDir, patch) : ''
  if (patchPath && fs.existsSync(patchPath)) {
    const patchText = fs.readFileSync(patchPath, 'utf8')
    if (pkg.name && !patchText.includes(pkg.name)) warnings.push('cordis.patch.yml 没出现包名，确认 Loader 行是否已启用。')
  }
  const scanText = []
  for (const file of walkFiles(pluginDir)) {
    if (!SOURCE_EXTENSIONS.has(path.extname(file).toLowerCase())) continue
    if (file.includes(`${path.sep}test${path.sep}`) || file.includes(`${path.sep}tests${path.sep}`)) continue
    try {
      const stat = fs.statSync(file)
      if (stat.size > 2 * 1024 * 1024) continue
      scanText.push({ file, text: fs.readFileSync(file, 'utf8') })
    } catch {
      // ignore unreadable files
    }
  }
  for (const { file, text } of scanText) {
    if (/@hana\/app-sdk|hana\.ready\s*\(/.test(text)) {
      issues.push(`${rel(pluginDir, file)} 仍依赖 Hana App SDK 或 Hana 运行时；这不是原生 DSH 移植。`)
    }
  }
}

function checkPlan(planArg, pluginArg) {
  const planPath = path.resolve(planArg)
  if (!fs.existsSync(planPath)) fail(2, `port-plan.json 不存在：${planPath}`)
  let plan
  try {
    plan = readJson(planPath)
  } catch (error) {
    fail(2, error.message)
  }
  const issues = []
  const warnings = []
  if (plan.kind !== PLAN_KIND || plan.schemaVersion !== SCHEMA_VERSION) {
    issues.push('计划 schema 不匹配；请用当前 port-plan.mjs scan 重新生成。')
  }
  if (!Array.isArray(plan.capabilities) || plan.capabilities.length === 0) {
    issues.push('计划没有能力条目。')
  }
  const capabilities = Array.isArray(plan.capabilities) ? plan.capabilities : []
  for (const item of capabilities) {
    if (!STATUSES.has(item.status) || item.status === 'pending') {
      issues.push(`${item.id} 仍为 ${item.status || '未设置'}。`)
      continue
    }
    if (['ported', 'substituted'].includes(item.status) && (!Array.isArray(item.evidence) || item.evidence.length === 0)) {
      issues.push(`${item.id} 标为 ${item.status} 但没有 evidence。`)
    }
    if (['degraded', 'blocked'].includes(item.status)) {
      if (!item.reason) issues.push(`${item.id} 标为 ${item.status} 但没有 reason。`)
      if (item.userAccepted !== true) issues.push(`${item.id} 标为 ${item.status} 但未记录用户接受（userAccepted=true）。`)
    }
    if (item.status === 'not-applicable' && !item.reason) {
      issues.push(`${item.id} 标为 not-applicable 但没有 reason。`)
    }
  }

  if (pluginArg) {
    validatePlugin(pluginArg, plan, issues, warnings)
    const verification = plan.verification || {}
    const required = ['unit', 'realUi', 'installed', 'toolCalled', 'restartSurvived', 'cleanup']
    if (plan.source?.hasUi) required.push('uiOpened')
    for (const key of required) {
      if (verification[key] !== true) issues.push(`verification.${key} 未完成。`)
    }
    if (!Array.isArray(verification.evidence) || verification.evidence.length === 0) {
      issues.push('verification.evidence 为空，无法证明实际调用和界面验收。')
    }
  }

  if (!pluginArg) warnings.push('未传 --plugin；只检查能力计划，未验证 DSH 包结构。')
  if (warnings.length) {
    console.log('警告：')
    for (const warning of warnings) console.log(`- ${warning}`)
  }
  if (issues.length) {
    console.log('问题：')
    for (const issue of issues) console.log(`- ${issue}`)
    console.log(`结论：未通过（退出码 1：${issues.length} 个未完成项）`)
    return 1
  }
  console.log(`结论：通过（退出码 0：${capabilities.length} 项能力均有状态，验收证据齐全）`)
  return 0
}

function main() {
  let parsed
  try {
    parsed = parseArgs(process.argv.slice(2))
  } catch (error) {
    fail(2, error.message)
  }
  if (parsed.command === 'scan') {
    if (!parsed.flags.app || parsed.flags.app === true) {
      usage()
      fail(2, '缺少 --app')
    }
    const result = scan(parsed.flags.app, parsed.flags['package-name'])
    if (parsed.flags.out && parsed.flags.out !== true) writeJson(parsed.flags.out, result.audit)
    if (parsed.flags.plan && parsed.flags.plan !== true) writeJson(parsed.flags.plan, result.plan)
    const code = printScan(result, parsed.flags.json === true)
    process.exit(code)
  }
  if (parsed.command === 'check') {
    if (!parsed.flags.plan || parsed.flags.plan === true) {
      usage()
      fail(2, '缺少 --plan')
    }
    const code = checkPlan(parsed.flags.plan, parsed.flags.plugin && parsed.flags.plugin !== true ? parsed.flags.plugin : '')
    process.exit(code)
  }
  usage()
  process.exit(2)
}

main()
