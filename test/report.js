import { attacks, stillPossible, tampering } from './attacks.js'
import { evaluate, planned } from './evaluate.js'
import { openLab } from './lab.js'
import { matching } from './moto.js'

const lab = await openLab()
let wrong = 0

function cell(text, asExpected) {
  if (!asExpected) wrong += 1
  return asExpected ? text : `${text} **(NOT SO)**`
}

try {
  const plan = await lab.plan()
  const judge = (requests) => Promise.all(requests.map((request) => evaluate(plan, request)))

  for (const [title, rows] of Object.entries(attacks)) {
    console.log(`### ${title}\n\n| Denied | Stopped by | Allowed |\n| --- | --- | --- |`)
    for (const [attack, attempts, neighbour, legitimate] of rows) {
      const denied = await judge(attempts)
      const allowed = await judge(legitimate)
      const reasons = denied.map(({ stoppedBy }) => stoppedBy).reduce((shared, next) => shared.filter((reason) => next.includes(reason)))
      const stoppedBy = reasons.map((reason) => (reason.includes(' ') ? reason : `\`${reason}\``)).join(', ')
      console.log(`| ${cell(attack, denied.every((verdict) => !verdict.allowed))} | ${stoppedBy} | ${cell(neighbour, allowed.every((verdict) => verdict.allowed))} |`)
    }
    console.log()
  }

  const { event_pattern: pattern } = planned(plan)['module.audit_trail.aws_cloudwatch_event_rule.tampering']
  const loud = await matching(lab.moto, pattern, tampering.map(([, event]) => event))
  const quiet = await matching(lab.moto, pattern, tampering.map(([, , , event]) => event))
  console.log('### Tampering that triggers an alarm\n\n| Alarm | No alarm |\n| --- | --- |')
  for (const [index, [tamper, , neighbour]] of tampering.entries()) {
    console.log(`| ${cell(tamper, loud.has(index))} | ${cell(neighbour, !quiet.has(index))} |`)
  }

  console.log('\n### Known gaps\n')
  for (const [attack, requests] of stillPossible) {
    console.log(`- ${cell(attack, (await judge(requests)).every((verdict) => verdict.allowed))}`)
  }
} finally {
  await lab.close()
}

console.log(`\n${Object.values(attacks).flat().length} attacks denied, ${tampering.length} alarms raised, ${wrong} unexpected results.`)
process.exitCode = wrong > 0 ? 1 : 0
