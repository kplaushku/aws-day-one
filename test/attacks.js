const account = '123456789012'
const issuer = 'token.actions.githubusercontent.com'
const iam = (path) => `arn:aws:iam::${account}:${path}`

export const names = {
  trail: `arn:aws:cloudtrail:eu-west-1:${account}:trail/audit-trail`,
  bucket: `arn:aws:s3:::audit-trail-${account}`,
  rule: `arn:aws:events:eu-west-1:${account}:rule/audit-trail-tampering`,
  topic: `arn:aws:sns:eu-west-1:${account}:audit-trail-tampering`,
  budget: `arn:aws:budgets::${account}:budget/monthly-spend`,
  analyzer: `arn:aws:access-analyzer:eu-west-1:${account}:analyzer/external-access`,
  boundary: iam('policy/deploy-boundary'),
}

const log = `${names.bucket}/AWSLogs/${account}/CloudTrail/eu-west-1/2026/12/29/${account}_CloudTrail_eu-west-1.json.gz`
const ours = { owner: 'octo-org', owner_id: '123456', name: 'octo-repo', id: '456789' }

export function subject({ repository = ours, event = 'push', ref = 'refs/heads/main', environment }, withIds) {
  const { owner, owner_id, name, id } = repository
  const context = environment ? `environment:${environment}` : event === 'pull_request' ? 'pull_request' : `ref:${ref}`
  return `repo:${withIds ? `${owner}@${owner_id}/${name}@${id}` : `${owner}/${name}`}:${context}`
}

function job(role, claims = {}) {
  const { repository = ours, ref = 'refs/heads/main', environment, audience = 'sts.amazonaws.com', actor = 'colleague' } = claims
  return [false, true].map((withIds) => {
    const token = {
      aud: audience,
      sub: subject(claims, withIds),
      ref,
      repository: `${repository.owner}/${repository.name}`,
      repository_id: repository.id,
      repository_owner_id: repository.owner_id,
      actor,
      ...(environment && { environment }),
    }
    return {
      principal: iam(`oidc-provider/${issuer}`),
      action: 'sts:AssumeRoleWithWebIdentity',
      resource: iam(`role/deploy-${role}`),
      context: Object.fromEntries(Object.entries(token).map(([claim, value]) => [`${issuer}:${claim}`, value])),
    }
  })
}

const pullRequest = (role, claims) => ['colleague', 'outsider'].flatMap((actor) =>
  job(role, { ...claims, event: 'pull_request', ref: 'refs/pull/7/merge', actor }))

const deploy = (actions, resource, context = {}) => [actions].flat().map((action) =>
  ({ principal: `arn:aws:sts::${account}:assumed-role/deploy-staging/github`, action, resource, context: { 'aws:SecureTransport': 'true', ...context } }))

const administrator = (actions, resource, context = {}) => [actions].flat().map((action) =>
  ({ principal: `arn:aws:sts::${account}:assumed-role/Admin/alice`, action, resource, context: { 'aws:SecureTransport': 'true', ...context } }))

const service = (principal, source, action, resource, context = {}) => [{
  principal,
  action,
  resource,
  context: { 'aws:SecureTransport': 'true', 'aws:PrincipalServiceName': principal, 'aws:SourceArn': source, ...context },
}]

const production = { environment: 'production' }
const other = { rule: names.rule.replace(/[^/]+$/, 'orders'), topic: names.topic.replace(/[^:]+$/, 'orders'), bucket: 'arn:aws:s3:::orders' }
const bounded = { 'iam:PermissionsBoundary': names.boundary }
const unbounded = { 'iam:PermissionsBoundary': 'arn:aws:iam::aws:policy/AdministratorAccess' }
const toLambda = { 'iam:PassedToService': 'lambda.amazonaws.com' }
const delivery = { 's3:x-amz-acl': 'bucket-owner-full-control' }
const bucketWrites = ['s3:PutBucketPolicy', 's3:DeleteBucketPolicy', 's3:PutLifecycleConfiguration', 's3:PutBucketObjectLockConfiguration']
const ruleWrites = ['events:DisableRule', 'events:DeleteRule', 'events:RemoveTargets', 'events:PutRule']
const topicWrites = ['sns:DeleteTopic', 'sns:Unsubscribe', 'sns:SetTopicAttributes']

export const attacks = {
  'Assuming a deploy role': [
    ['Pull request, from a branch or a fork, takes staging', pullRequest('staging'),
      'Push to main takes staging', job('staging')],
    ['Pull request, from a branch or a fork, declares the production environment', pullRequest('production', production),
      'Job on main in the production environment', job('production', production)],
    ['Job on another branch declares the production environment', job('production', { ref: 'refs/heads/feature', ...production }),
      'Job on main in the production environment', job('production', production)],
    ['Job on main skips the environment and takes production', job('production'),
      'Job on main takes staging', job('staging')],
    ['Job in the staging environment takes production', job('production', { environment: 'staging' }),
      'Job in the production environment', job('production', production)],
    ['Job in the production environment takes staging', job('staging', production),
      'Job without an environment', job('staging')],
    ['Push to another branch takes staging', job('staging', { ref: 'refs/heads/feature' }),
      'Push to main takes staging', job('staging')],
    ['Tag called main takes staging', job('staging', { ref: 'refs/tags/main' }),
      'Branch called main', job('staging')],
    ['Another repository of the organization takes production', job('production', { ...production, repository: { ...ours, name: 'website', id: '777777' } }),
      'Our repository', job('production', production)],
    ['Another organization has a repository of the same name', job('production', { ...production, repository: { ...ours, owner: 'octo-0rg', owner_id: '999999', id: '888888' } }),
      'Our organization', job('production', production)],
    ['Somebody registers our old name after we gave it up', job('staging', { repository: { ...ours, owner_id: '999999', id: '888888' } }),
      'The original repository', job('staging')],
    ['Token meant for another service is replayed', job('staging', { audience: 'https://github.com/octo-org' }),
      'Token meant for AWS', job('staging')],
  ],

  'Privilege escalation from a deploy role': [
    ['Creates a role without the boundary', deploy('iam:CreateRole', iam('role/app/orders')),
      'Creates a role with the boundary', deploy('iam:CreateRole', iam('role/app/orders'), bounded)],
    ['Creates a role with a wider boundary', deploy('iam:CreateRole', iam('role/app/orders'), unbounded),
      'Creates a role with the boundary', deploy('iam:CreateRole', iam('role/app/orders'), bounded)],
    ['Takes the boundary off a role', ['deploy-staging', 'app/orders'].flatMap((role) => deploy('iam:DeleteRolePermissionsBoundary', iam(`role/${role}`), bounded)),
      'Deletes a role it created', deploy('iam:DeleteRole', iam('role/app/orders'))],
    ['Swaps the boundary of a role for a wider one', ['deploy-staging', 'app/orders'].flatMap((role) => deploy('iam:PutRolePermissionsBoundary', iam(`role/${role}`), unbounded)),
      'Puts the boundary on a role it created', deploy('iam:PutRolePermissionsBoundary', iam('role/app/orders'), bounded)],
    ['Rewrites the boundary policy', deploy(['iam:CreatePolicyVersion', 'iam:SetDefaultPolicyVersion', 'iam:DeletePolicy'], names.boundary),
      'Rewrites a policy of the application', deploy(['iam:CreatePolicyVersion', 'iam:SetDefaultPolicyVersion', 'iam:DeletePolicy'], iam('policy/app/orders'))],
    ['Lets another branch assume the production role', deploy('iam:UpdateAssumeRolePolicy', iam('role/deploy-production')),
      'Changes who can assume an application role', deploy('iam:UpdateAssumeRolePolicy', iam('role/app/orders'))],
    ['Runs a function as an existing administrator role', deploy('iam:PassRole', iam('role/Admin'), toLambda),
      'Runs a function as an application role', deploy('iam:PassRole', iam('role/app/orders'), toLambda)],
    ['Assumes an existing administrator role', deploy('sts:AssumeRole', iam('role/Admin')),
      'Assumes an application role', deploy('sts:AssumeRole', iam('role/app/orders'))],
    ['Creates an IAM user or adds one to the administrators', [...deploy(['iam:CreateUser', 'iam:CreateAccessKey', 'iam:CreateLoginProfile'], iam('user/backdoor')), ...deploy('iam:AddUserToGroup', iam('group/Admins'))],
      'Creates an instance profile for the application', deploy(['iam:CreateInstanceProfile', 'iam:AddRoleToInstanceProfile'], iam('instance-profile/app/orders'))],
    ['Creates an administrator in IAM Identity Center', [...deploy('identitystore:CreateUser', `arn:aws:identitystore::${account}:identitystore/d-1234567890`), ...deploy('identitystore:CreateGroupMembership', 'arn:aws:identitystore:::group/admins'), ...deploy('sso:CreateAccountAssignment', 'arn:aws:sso:::permissionSet/ssoins-1/ps-1'), ...deploy('sso-directory:AddMemberToGroup', '*')],
      'Creates a user of the application in Cognito', deploy(['cognito-idp:AdminCreateUser', 'cognito-idp:AdminAddUserToGroup'], `arn:aws:cognito-idp:eu-west-1:${account}:userpool/eu-west-1_orders`)],
    ['Adds an identity provider of its own', deploy('iam:CreateOpenIDConnectProvider', iam('oidc-provider/evil.example.com')),
      'Reads the identity provider', deploy('iam:GetOpenIDConnectProvider', iam(`oidc-provider/${issuer}`))],
    ['Stops or reconfigures the audit trail', deploy(['cloudtrail:StopLogging', 'cloudtrail:DeleteTrail', 'cloudtrail:UpdateTrail', 'cloudtrail:PutEventSelectors'], names.trail),
      'Searches recent events', deploy('cloudtrail:LookupEvents', '*')],
    ['Changes the log bucket or deletes logs', [...deploy(bucketWrites, names.bucket), ...deploy('s3:DeleteObjectVersion', log)],
      'Does the same with a bucket of the application', [...deploy(bucketWrites, other.bucket), ...deploy('s3:DeleteObjectVersion', `${other.bucket}/1.json`)]],
    ['Silences the tampering alarm', [...deploy(ruleWrites, names.rule), ...deploy(topicWrites, names.topic)],
      'Does the same with a rule and a topic of the application', [...deploy(ruleWrites, other.rule), ...deploy(topicWrites, other.topic)]],
    ['Raises the budget or cancels the anomaly emails', [...deploy('budgets:ModifyBudget', names.budget), ...deploy('ce:DeleteAnomalySubscription', `arn:aws:ce::${account}:anomalysubscription/0a1b2c3d`)],
      'Changes a budget of the application', deploy('budgets:ModifyBudget', names.budget.replace('monthly-spend', 'orders'))],
    ['Deletes the access analyzer or hides its findings', [...deploy(['access-analyzer:DeleteAnalyzer', 'access-analyzer:UpdateFindings'], names.analyzer), ...deploy('access-analyzer:CreateArchiveRule', `${names.analyzer}/archive-rule/hide`)],
      'Has a policy checked by it', deploy('access-analyzer:ValidatePolicy', '*')],
    ['Switches off an account default', deploy(['s3:PutAccountPublicAccessBlock', 'ec2:DisableEbsEncryptionByDefault', 'ec2:ModifyInstanceMetadataDefaults', 'ec2:DisableSnapshotBlockPublicAccess', 'ec2:EnableSnapshotBlockPublicAccess', 'ec2:DisableImageBlockPublicAccess'], '*'),
      'Configures a bucket of the application', deploy('s3:PutBucketPublicAccessBlock', other.bucket)],
    ['Leaves the organization', deploy('organizations:LeaveOrganization', '*'),
      'Reads which organization it is in', deploy('organizations:DescribeOrganization', '*')],
  ],

  'Log tampering by an administrator': [
    ['Deletes a log file', administrator('s3:DeleteObjectVersion', log),
      'Reads a log file', administrator('s3:GetObjectVersion', log)],
    ['Hides a log file behind a delete marker', administrator('s3:DeleteObject', log),
      'Lists the log files', administrator('s3:ListBucket', names.bucket)],
    ['Locks a log file for a hundred years', administrator('s3:PutObjectRetention', log),
      'Reads how long a log file is locked', administrator('s3:GetObjectRetention', log)],
    ['Uploads a forged log file over a real one', administrator('s3:PutObject', log, delivery),
      'CloudTrail delivers a log file', service('cloudtrail.amazonaws.com', names.trail, 's3:PutObject', log, delivery)],
    ['Reads a log file without TLS', administrator('s3:GetObject', log, { 'aws:SecureTransport': 'false' }),
      'Reads a log file over TLS', administrator('s3:GetObject', log)],
  ],

  'Access from other accounts': [
    ['A trail of theirs writes into our bucket', service('cloudtrail.amazonaws.com', names.trail.replace(account, '999999999999'), 's3:PutObject', log, delivery),
      'Our trail writes into it', service('cloudtrail.amazonaws.com', names.trail, 's3:PutObject', log, delivery)],
    ['A rule of theirs floods our alarm', service('events.amazonaws.com', names.rule.replace(account, '999999999999'), 'sns:Publish', names.topic),
      'Our rule raises it', service('events.amazonaws.com', names.rule, 'sns:Publish', names.topic)],
  ],
}

const call = (source, eventName, requestParameters) => ({ eventSource: `${source}.amazonaws.com`, eventName, requestParameters })

export const tampering = [
  ['Stops the trail', call('cloudtrail', 'StopLogging', { name: names.trail }),
    'Starts it again', call('cloudtrail', 'StartLogging', { name: names.trail })],
  ['Deletes the trail', call('cloudtrail', 'DeleteTrail', { name: 'audit-trail' }),
    'Creates another trail', call('cloudtrail', 'CreateTrail', { name: 'data-events', s3BucketName: 'orders' })],
  ['Points the trail at another bucket', call('cloudtrail', 'UpdateTrail', { name: 'audit-trail', s3BucketName: 'orders' }),
    'Tags the trail', call('cloudtrail', 'AddTags', { resourceId: names.trail })],
  ['Narrows what the trail records', call('cloudtrail', 'PutEventSelectors', { trailName: 'audit-trail', eventSelectors: [{ readWriteType: 'ReadOnly' }] }),
    'Turns on Insights', call('cloudtrail', 'PutInsightSelectors', { trailName: 'audit-trail' })],
  ['Rewrites the policy of the log bucket', call('s3', 'PutBucketPolicy', { bucketName: 'audit-trail-123456789012' }),
    'Rewrites the policy of another bucket', call('s3', 'PutBucketPolicy', { bucketName: 'orders' })],
  ['Changes the lock for new logs', call('s3', 'PutBucketObjectLockConfiguration', { bucketName: 'audit-trail-123456789012' }),
    'Changes the lock of another bucket', call('s3', 'PutBucketObjectLockConfiguration', { bucketName: 'orders' })],
]

export const stillPossible = [
  ['A workflow on main that runs the code of a pull request takes staging', job('staging', { event: 'workflow_run', actor: 'outsider' })],
  ['The staging deploy replaces the code of a production function', deploy('lambda:UpdateFunctionCode', `arn:aws:lambda:eu-west-1:${account}:function:orders-production`)],
  ['A deploy leaves behind a role that trusts another account', deploy('iam:CreateRole', iam('role/app/backdoor'), bounded)],
  ['An administrator disables the alarm and then stops the trail', [...administrator('events:DisableRule', names.rule), ...administrator('cloudtrail:StopLogging', names.trail)]],
]
