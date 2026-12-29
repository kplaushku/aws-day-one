import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { after, test } from 'node:test'
import { openLab } from './lab.js'
import { s3 } from './moto.js'

const lab = await openLab()
after(() => lab.close())

const missing = [
  'module.account_defaults.aws_accessanalyzer_analyzer.this',
  'module.account_defaults.aws_ebs_snapshot_block_public_access.this',
  'module.account_defaults.aws_ec2_instance_metadata_defaults.this',
  'module.spend_alarm.aws_ce_anomaly_subscription.daily',
  'module.spend_alarm.aws_budgets_budget.monthly',
]
const example = '/src/examples/small-team'
const tofu = (...args) => lab.tofu(example, ...args, '-input=false', '-no-color', ...missing.map((address) => `-exclude=${address}`))

test('the example applies, has nothing left to change and is destroyed', async () => {
  assert.match(await tofu('apply', '-auto-approve'), /Apply complete! Resources: 22 added, 0 changed, 0 destroyed/)
  await tofu('plan', '-detailed-exitcode')
  assert.match(await tofu('destroy', '-auto-approve'), /Destroy complete! Resources: 22 destroyed/)
  assert.equal(await lab.tofu(example, 'state', 'list'), '')
})

test('a delivered log outlives an administrator who has removed the bucket policy', async () => {
  await tofu('apply', '-auto-approve')
  const bucket = 'audit-trail-123456789012'
  const log = `${bucket}/AWSLogs/123456789012/CloudTrail/eu-west-1/2026/12/29/log.json.gz`

  assert.equal((await s3(lab.moto, 'DELETE', `${bucket}?policy`)).status, 204)
  const body = 'who did what'
  const checksum = createHash('md5').update(body).digest('base64')
  const delivery = await s3(lab.moto, 'PUT', log, { body, headers: { 'content-md5': checksum } })
  assert.equal(delivery.status, 200)
  const version = `${log}?versionId=${delivery.headers.get('x-amz-version-id')}`

  const deletion = await s3(lab.moto, 'DELETE', version, { headers: { 'x-amz-bypass-governance-retention': 'true' } })
  assert.equal(deletion.status, 403)

  assert.equal((await s3(lab.moto, 'DELETE', log)).status, 204)
  assert.equal((await s3(lab.moto, 'GET', log)).status, 404)
  assert.equal(await (await s3(lab.moto, 'GET', version)).text(), body)

  assert.equal((await s3(lab.moto, 'DELETE', bucket)).status, 409)
})
