import { getDenialReasons, runSimulation } from '@actsecurity/iam-simulate'

const administratorAccess = {
  arn: 'arn:aws:iam::aws:policy/AdministratorAccess',
  policy: { Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: '*', Resource: '*' }] },
}

const trustsTheAccount = {
  Version: '2012-10-17',
  Statement: [{ Effect: 'Allow', Principal: { AWS: 'arn:aws:iam::123456789012:root' }, Action: 'sts:AssumeRole' }],
}

export function planned(plan) {
  const resources = plan.planned_values.root_module.child_modules.flatMap((module) => module.resources)
  return Object.fromEntries(resources.map(({ address, values }) => [address, values]))
}

export async function evaluate(plan, { principal, action, resource, context }) {
  const resources = planned(plan)
  const role = /assumed-role\/deploy-(\w+)/.exec(principal)?.[1]

  const result = await runSimulation({
    request: { principal, action, resource: { resource, accountId: '123456789012' }, contextVariables: context },
    identityPolicies: principal.includes(':assumed-role/') ? [{ name: 'AdministratorAccess', policy: administratorAccess.policy }] : [],
    permissionBoundaryPolicies: role ? boundaryOf(resources, role) : undefined,
    resourcePolicy: resourcePolicy(resources, resource),
    serviceControlPolicies: [],
    resourceControlPolicies: [],
  }, {})

  if (result.resultType !== 'single') throw new Error(`${action} on ${resource}: ${JSON.stringify(result.errors)}`)
  const { analysis, ignoredContextKeys } = result.result
  if (ignoredContextKeys.length > 0) throw new Error(`${action} does not support ${ignoredContextKeys}`)

  const allowed = result.overallResult === 'Allowed'
  return { allowed, stoppedBy: allowed ? [] : stoppedBy(analysis) }
}

function boundaryOf(resources, role) {
  const { permissions_boundary: arn } = resources[`module.github_deploy.aws_iam_role.deploy["${role}"]`]
  if (!arn) return undefined
  const { name, policy } = resources['module.github_deploy.aws_iam_policy.boundary']
  if (!arn.endsWith(`:policy/${name}`)) throw new Error(`The boundary of deploy-${role} is ${arn}, which this plan does not create`)
  return [{ name, policy: JSON.parse(policy) }]
}

function resourcePolicy(resources, arn) {
  const role = /:role\/deploy-(\w+)$/.exec(arn)?.[1]
  if (role) return JSON.parse(resources[`module.github_deploy.aws_iam_role.deploy["${role}"]`].assume_role_policy)
  if (arn.includes(':role/')) return trustsTheAccount
  if (arn.includes(':s3:::audit-trail-')) return JSON.parse(resources['module.audit_trail.aws_s3_bucket_policy.logs'].policy)
  if (arn.includes(':sns:') && arn.endsWith(':audit-trail-tampering')) return JSON.parse(resources['module.audit_trail.aws_sns_topic_policy.tampering'].policy)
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
