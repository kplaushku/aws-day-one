import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { attacks, tampering } from './attacks.js'
import { openLab } from './lab.js'
import { seenByAttacks, seenByModuleTests } from './mutations.js'

const workers = 4
const root = join(import.meta.dirname, '..')
const run = promisify(execFile)
const moduleOf = (file) => file.split('/').slice(0, 2).join('/')

function weaken({ what, file, edits }) {
  return edits.reduce((source, { text, replacement }) => {
    const parts = source.split(text)
    if (parts.length !== 2) throw new Error(`"${what}" expects ${text} once in ${file} and finds it ${parts.length - 1} times`)
    return parts.join(replacement)
  }, readFileSync(join(root, file), 'utf8'))
}

async function failures(command, names) {
  const error = await command.then(() => undefined, (reason) => reason)
  if (!error) return []
  const failed = names(error.stdout)
  if (failed.length === 0) throw new Error(`The tests did not run:\n${error.stdout}\n${error.stderr}`)
  return failed
}

async function failingAttacks(lab, copy, { what }) {
  const plan = await lab.plan(copy).catch(({ stderr }) => { throw new Error(`"${what}" is broken rather than weaker:\n${stderr}`) })
  const file = join(scratch, `${what}.json`)
  writeFileSync(file, JSON.stringify(plan))
  const env = { ...process.env, PLAN: file, MOTO: lab.moto }
  return failures(run('node', ['--test-reporter=tap', join(root, 'test/attacks.test.js')], { env, maxBuffer: 1 << 26 }), (stdout) =>
    [...stdout.matchAll(/^not ok \d+ - (.+)$/gm)].map(([, name]) => name))
}

async function failingModuleTests(lab, copy, { file }) {
  return failures(lab.tofu(`${copy}/${moduleOf(file)}`, 'test', '-json'), (stdout) =>
    stdout.split('\n').filter(Boolean).map((line) => JSON.parse(line))
      .filter(({ type, diagnostic }) => type === 'diagnostic' && diagnostic.severity === 'error')
      .map(({ diagnostic, '@testrun': name }) => (diagnostic.summary === 'Test assertion failed' ? diagnostic.detail : name.replaceAll('_', ' '))))
}

const scratch = mkdtempSync(join(tmpdir(), 'aws-day-one-'))
const lab = await openLab()
const noticed = new Map()

try {
  for (const module of new Set(seenByModuleTests.map(({ file }) => moduleOf(file)))) {
    await lab.tofu(`/src/${module}`, 'init', '-input=false', '-lockfile=readonly')
  }

  const queue = [
    ...seenByAttacks.map((mutation) => [mutation, failingAttacks]),
    ...seenByModuleTests.map((mutation) => [mutation, failingModuleTests]),
  ]
  await Promise.all(Array.from({ length: workers }, async (_, worker) => {
    while (queue.length > 0) {
      const [mutation, failing] = queue.shift()
      const copy = `/weakened-${worker}`
      await lab.exec('cp', '-r', '/src', copy)
      lab.write(`${copy}/${mutation.file}`, weaken(mutation))
      noticed.set(mutation.what, await failing(lab, copy, mutation))
      console.error(`${noticed.size} done: ${mutation.what}`)
      await lab.exec('rm', '-rf', copy)
    }
  }))
} finally {
  rmSync(scratch, { recursive: true })
  await lab.close()
}

const mutations = [...seenByAttacks, ...seenByModuleTests].map(({ what }) => what)
console.log('\n| Mutation | Detected by |\n| --- | --- |')
for (const what of mutations) {
  const [first, ...others] = noticed.get(what)
  console.log(`| ${what} | ${first ?? '**not detected**'}${others.length > 0 ? ` (and ${others.length} more)` : ''} |`)
}

const survivors = mutations.filter((what) => noticed.get(what).length === 0)
const red = new Set([...noticed.values()].flat())
const all = [...Object.values(attacks).flat().map(([attack]) => `denied: ${attack}`), ...tampering.map(([tamper]) => `alarm: ${tamper}`)]
const hollow = all.filter((name) => !red.has(name))

console.log(`\n${mutations.length - survivors.length} of ${mutations.length} mutations were detected.`)
console.log(`${all.length - hollow.length} of ${all.length} attacks succeed with at least one mutation.`)
for (const name of hollow) console.log(`Never detected: ${name}`)
process.exitCode = survivors.length + hollow.length > 0 ? 1 : 0
