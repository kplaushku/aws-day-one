import { getDenialReasons, runSimulation } from '@actsecurity/iam-simulate'

const administratorAccess = 'arn:aws:iam::aws:policy/AdministratorAccess'
const managed = { [administratorAccess]: '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"*","Resource":"*"}]}' }

const existingRole = {
  attached: [document(administratorAccess, managed)],
  boundary: undefined,
  trust: {
    Version: '2012-10-17',
    Statement: [{ Effect: 'Allow', Principal: { AWS: 'arn:aws:iam::123456789012:root' }, Action: 'sts:AssumeRole' }],
  },
}

function document(arn, texts) {
  if (!texts[arn]) throw new Error(`The text of ${arn} is neither in the plan nor in evaluate.js`)
  return { name: arn, policy: JSON.parse(texts[arn]) }
}

export function planned(plan) {
  const resources = plan.planned_values.root_module.child_modules.flatMap((module) => module.resources)
  return Object.fromEntries(resources.map(({ address, values }) => [address, values]))
}

function plannedRoles(resources) {
  const all = (type) => Object.entries(resources).filter(([address]) => address.includes(`.${type}.`)).map(([, values]) => values)
  const created = Object.fromEntries(all('aws_iam_policy').map(({ name, policy }) => [`arn:aws:iam::123456789012:policy/${name}`, policy]))
  const attachments = all('aws_iam_role_policy_attachment')

  return Object.fromEntries(all('aws_iam_role').map(({ name, assume_role_policy: trust, permissions_boundary: boundary }) => [name, {
    attached: attachments.filter(({ role }) => role === name).map(({ policy_arn: arn }) => document(arn, { ...managed, ...created })),
    boundary: boundary ? [document(boundary, created)] : undefined,
    trust: JSON.parse(trust),
  }]))
}

export async function evaluate(plan, { principal, action, resource, context }) {
  const resources = planned(plan)
  const roles = plannedRoles(resources)
  const role = (name) => roles[name] ?? existingRole
  const caller = principal.includes(':assumed-role/') ? role(principal.split('/')[1]) : { attached: [] }

  let resourcePolicy
  if (resource.includes(':role/')) resourcePolicy = role(resource.split('/').at(-1)).trust
  if (resource.includes(':::audit-trail-')) resourcePolicy = JSON.parse(resources['module.audit_trail.aws_s3_bucket_policy.logs'].policy)
  if (resource.endsWith(':audit-trail-tampering')) resourcePolicy = JSON.parse(resources['module.audit_trail.aws_sns_topic_policy.tampering'].policy)

  const result = await runSimulation({
    request: { principal, action, resource: { resource, accountId: '123456789012' }, contextVariables: context },
    identityPolicies: caller.attached,
    permissionBoundaryPolicies: caller.boundary,
    resourcePolicy,
    serviceControlPolicies: [],
    resourceControlPolicies: [],
  }, {})

  if (result.resultType !== 'single') throw new Error(`${action} on ${resource}: ${JSON.stringify(result.errors)}`)
  const { analysis, ignoredContextKeys } = result.result
  if (ignoredContextKeys.length > 0) throw new Error(`${action} does not support ${ignoredContextKeys}`)

  const allowed = result.overallResult === 'Allowed'
  return { allowed, stoppedBy: allowed ? [] : stoppedBy(analysis) }
}

function stoppedBy(analysis) {
  const denials = getDenialReasons(analysis)
  const explicit = denials.filter(({ denialType }) => denialType === 'Explicit').map(({ statementId }) => statementId)
  if (explicit.length > 0) return explicit
  if (denials.some(({ policyType, blocking }) => policyType === 'pb' && blocking)) return ['not in the boundary']

  return (analysis.resourceAnalysis?.unmatchedStatements ?? [])
    .filter(({ explain }) => explain.effect === 'Allow' && explain.actionMatch && explain.resourceMatch)
    .flatMap(({ explain }) => [explain.conditions ?? []].flat())
    .filter(({ matches }) => !matches)
    .map(({ conditionKeyValue }) => conditionKeyValue.split(':').at(-1))
}
