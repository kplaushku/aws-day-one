import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { attacks, names, stillPossible, subject, tampering } from './attacks.js'
import { evaluate, planned } from './evaluate.js'
import { openLab } from './lab.js'
import { matching } from './moto.js'

const { PLAN, MOTO } = process.env
const lab = PLAN ? { moto: MOTO, close() {} } : await openLab()
after(() => lab.close())
const plan = PLAN ? JSON.parse(readFileSync(PLAN)) : await lab.plan()

const { event_pattern: pattern } = planned(plan)['module.audit_trail.aws_cloudwatch_event_rule.tampering']
const loud = await matching(lab.moto, pattern, tampering.map(([, event]) => event))
const quiet = await matching(lab.moto, pattern, tampering.map(([, , , event]) => event))

for (const [attack, attempts, neighbour, legitimate] of Object.values(attacks).flat()) {
  test(`denied: ${attack}`, async () => {
    for (const request of attempts) {
      const { allowed } = await evaluate(plan, request)
      assert.equal(allowed, false, `${request.action} on ${request.resource} got through`)
    }
  })

  test(`allowed: ${neighbour}`, async () => {
    for (const request of legitimate) {
      const { allowed, stoppedBy } = await evaluate(plan, request)
      assert.equal(allowed, true, `${request.action} on ${request.resource} was stopped by ${stoppedBy}`)
    }
  })
}

for (const [index, [tamper, , neighbour]] of tampering.entries()) {
  test(`alarm: ${tamper}`, () => assert.ok(loud.has(index), 'nobody was told'))
  test(`no alarm: ${neighbour}`, () => assert.ok(!quiet.has(index), 'a false alarm'))
}

for (const [attack, requests] of stillPossible) {
  test(`still possible: ${attack}`, async () => {
    for (const request of requests) assert.equal((await evaluate(plan, request)).allowed, true, 'now it is stopped, so the README has to say so')
  })
}

test('the requests aim at resources that the plan creates', () => {
  const resources = planned(plan)
  const name = (address) => resources[address].name ?? resources[address].analyzer_name ?? resources[address].bucket
  assert.ok(names.trail.endsWith(`:trail/${name('module.audit_trail.aws_cloudtrail.this')}`))
  assert.ok(names.bucket.endsWith(`:::${name('module.audit_trail.aws_s3_bucket.logs')}`))
  assert.ok(names.rule.endsWith(`:rule/${name('module.audit_trail.aws_cloudwatch_event_rule.tampering')}`))
  assert.ok(names.topic.endsWith(`:${name('module.audit_trail.aws_sns_topic.tampering')}`))
  assert.ok(names.budget.endsWith(`:budget/${name('module.spend_alarm.aws_budgets_budget.monthly')}`))
  assert.ok(names.analyzer.endsWith(`:analyzer/${name('module.account_defaults.aws_accessanalyzer_analyzer.this["eu-west-1"]')}`))
  assert.ok(names.boundary.endsWith(`:policy/${name('module.github_deploy.aws_iam_policy.boundary')}`))
})

test('a request that the simulator does not understand is an error and not a denial', async () => {
  const [[, , , [push]]] = Object.values(attacks)[0]
  const claim = 'token.actions.githubusercontent.com:event_name'
  await assert.rejects(evaluate(plan, { ...push, context: { ...push.context, [claim]: 'push' } }), /does not support .*event_name/)
  await assert.rejects(evaluate(plan, { ...push, action: 'sts:AssumeRoleWithTypo' }), /invalid.action/)
})

test('subjects are written the way GitHub documents them', () => {
  assert.equal(subject({}, false), 'repo:octo-org/octo-repo:ref:refs/heads/main')
  assert.equal(subject({}, true), 'repo:octo-org@123456/octo-repo@456789:ref:refs/heads/main')
  assert.equal(subject({ ref: 'refs/tags/demo-tag' }, false), 'repo:octo-org/octo-repo:ref:refs/tags/demo-tag')
  assert.equal(subject({ event: 'pull_request', ref: 'refs/pull/7/merge' }, false), 'repo:octo-org/octo-repo:pull_request')
  assert.equal(subject({ event: 'pull_request', environment: 'Production' }, false), 'repo:octo-org/octo-repo:environment:Production')
})
