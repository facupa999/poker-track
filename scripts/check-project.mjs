import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { extname, join, relative, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

const root = resolve(import.meta.dirname, '..')
const errors = []

function readJson(path) {
  const absolutePath = join(root, path)
  try {
    return JSON.parse(readFileSync(absolutePath, 'utf8'))
  } catch (error) {
    errors.push(`${path}: JSON inv\u00e1lido (${error.message})`)
    return null
  }
}

function requireFile(path, description) {
  if (!existsSync(join(root, path))) errors.push(`${description}: falta ${path}`)
}

function javascriptFiles(directory) {
  const absoluteDirectory = join(root, directory)
  if (!existsSync(absoluteDirectory)) return []

  return readdirSync(absoluteDirectory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(absoluteDirectory, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : javascriptFiles(relative(root, path))
    return extname(entry.name) === '.js' || extname(entry.name) === '.mjs' ? [path] : []
  })
}

const packageJson = readJson('package.json')
const functionsPackage = readJson('functions/package.json')
const firebase = readJson('firebase.json')
readJson('firestore.indexes.json')
const manifest = readJson('public/manifest.json')
const indexHtml = readFileSync(join(root, 'index.html'), 'utf8')

requireFile('functions/.env.example', 'Configuración de App Check para Functions')
requireFile('scripts/setup-budget-alert.ps1', 'Configuración de presupuesto')
requireFile('OPERATIONS.md', 'Guía operativa')

for (const script of ['build', 'test', 'test:rules', 'check', 'deploy']) {
  if (!packageJson?.scripts?.[script]) errors.push(`package.json: falta el script ${script}`)
}
if (!packageJson?.scripts?.deploy?.startsWith('npm run check &&')) {
  errors.push('package.json: deploy debe ejecutar el gate completo antes de Firebase')
}
if (functionsPackage?.engines?.node !== '22') {
  errors.push('functions/package.json: Firebase Functions debe fijar Node 22')
}

for (const [path, description] of [
  [firebase?.firestore?.rules, 'Reglas de Firestore'],
  [firebase?.firestore?.indexes, '\u00cdndices de Firestore'],
  [firebase?.storage?.rules, 'Reglas de Storage'],
]) {
  if (typeof path !== 'string') errors.push(`${description}: ruta no configurada en firebase.json`)
  else requireFile(path, description)
}
if (firebase?.hosting?.public !== 'dist') errors.push('firebase.json: Hosting debe publicar dist')
if (!Array.isArray(firebase?.hosting?.rewrites)
    || !firebase.hosting.rewrites.some((rewrite) => rewrite.source === '**' && rewrite.destination === '/index.html')) {
  errors.push('firebase.json: falta el rewrite SPA hacia /index.html')
}

if (!Array.isArray(manifest?.icons) || manifest.icons.length === 0) {
  errors.push('public/manifest.json: faltan iconos PWA')
} else {
  for (const icon of manifest.icons) {
    if (typeof icon.src !== 'string' || !icon.src.startsWith('/')) {
      errors.push('public/manifest.json: cada icono debe usar una ruta absoluta')
      continue
    }
    requireFile(join('public', icon.src.slice(1)), 'Icono PWA')
  }
}
if (!/<link\s+rel=["']manifest["']\s+href=["']\/manifest\.json["']\s*\/?>/i.test(indexHtml)) {
  errors.push('index.html: falta enlazar /manifest.json')
}

for (const file of [
  ...javascriptFiles('src'),
  ...javascriptFiles('functions'),
  ...javascriptFiles('scripts'),
  join(root, 'public', 'firebase-messaging-sw.js'),
  join(root, 'vite.config.js'),
  join(root, 'svelte.config.js'),
]) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' })
  if (result.status !== 0) {
    errors.push(`${relative(root, file)}: sintaxis inv\u00e1lida\n${(result.stderr || result.stdout).trim()}`)
  }
}

if (errors.length > 0) {
  console.error(`Check de proyecto fallido (${errors.length} problema${errors.length === 1 ? '' : 's'}):`)
  for (const error of errors) console.error(`- ${error}`)
  process.exit(1)
}

console.log('Configuraci\u00f3n, archivos requeridos y sintaxis JavaScript: OK')
