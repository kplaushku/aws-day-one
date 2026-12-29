const edits = (file) => (what, ...pairs) => ({
  what,
  file,
  edits: Array.from({ length: pairs.length / 2 }, (_, i) => ({ text: pairs[2 * i], replacement: pairs[2 * i + 1] })),
})

const trust = edits('modules/github-deploy/main.tf')
const boundary = edits('modules/github-deploy/boundary.tf')
const roles = edits('modules/github-deploy/variables.tf')
const trail = edits('modules/audit-trail/main.tf')
const alarm = edits('modules/audit-trail/alarm.tf')
const spend = edits('modules/spend-alarm/main.tf')
const defaults = edits('modules/account-defaults/main.tf')
const analyzers = edits('modules/account-defaults/outputs.tf')
const example = edits('examples/small-team/main.tf')

const ref = '"${local.issuer}:ref" = each.value.ref'
const repositoryId = '"${local.issuer}:repository_id" = each.value.repository.id'
const subjects = 'local.subjects[each.key]'
const context = '${role.environment == null ? "ref:${role.ref}" : "environment:${role.environment}"}'
const refs = String.raw`"^refs/(heads/[^*?\\s]+|tags/[^*?\\s]+[*]?)$"`

export const seenByAttacks = [
  trust('The git ref is not checked', ref, ''),
  trust('The branch or environment in the subject is not checked', context, '*'),
  trust('The repository id is not checked', repositoryId, ''),
  trust('The audience is not checked', '"${local.issuer}:aud"           = "sts.amazonaws.com"', ''),
  trust('Neither the ref nor the subject is checked', ref, '', subjects, '"*"'),
  trust('Neither the repository id nor the subject is checked', repositoryId, '', subjects, '"*"'),
  trust('Subjects with ids are not accepted', '"${role.repository.owner}@${role.repository.owner_id}/${role.repository.name}@${role.repository.id}",', ''),
  trust('Deploy roles have no boundary', 'permissions_boundary = local.boundary_arn', ''),

  boundary('The boundary allows all of IAM', '          "iam:*",\n', ''),
  boundary('The boundary allows IAM Identity Center', '"identitystore:*",', '', '"sso-directory:*",', '', '"sso:*",', ''),
  boundary('The boundary allows the organization', '"organizations:*",', ''),
  boundary('The boundary allows assuming any role', '"sts:Assume*",', ''),
  boundary('IAM is not limited to the application path', '${type}${local.app_path}*', '${type}/*'),
  boundary('New roles need no boundary', '["iam:CreateRole", "iam:PutRolePermissionsBoundary"]', '["iam:PutRolePermissionsBoundary"]'),
  boundary('A boundary can be swapped', '["iam:CreateRole", "iam:PutRolePermissionsBoundary"]', '["iam:CreateRole"]'),
  boundary('A boundary can be removed', 'Action   = "iam:DeleteRolePermissionsBoundary"', 'Action   = "iam:DeleteUserPermissionsBoundary"'),
  boundary('Account defaults can be switched off', '"s3:PutAccountPublicAccessBlock",', ''),
  boundary('The boundary ignores the baseline', 'Resource = var.protected_arns', 'Resource = []'),
  example('The example forgets to protect the trail', 'module.audit_trail.protected_arns,', ''),
  example('The example forgets to protect the spend alarms', 'module.spend_alarm.protected_arns,', ''),
  example('The example forgets to protect the analyzers', 'module.account_defaults.protected_arns,', ''),
  analyzers('Archive rules are not protected', 'analyzer/external-access*"', 'analyzer/external-access"'),

  trail('Anybody can delete logs', '"s3:DeleteObject", "s3:DeleteObjectVersion", ', ''),
  trail('Anybody can prolong the lock of a log', ', "s3:PutObjectRetention"]', ']'),
  trail('Anybody can upload logs', 'StringNotEquals = { "aws:PrincipalServiceName" = "cloudtrail.amazonaws.com" }', 'StringEquals = { "aws:PrincipalServiceName" = "none" }'),
  trail('Any trail can write into the bucket', '"aws:SourceArn" = local.trail_arn\n', '\n'),
  trail('The bucket answers without TLS', '"aws:SecureTransport" = "false"', '"aws:SecureTransport" = "never"'),
  alarm('Any rule can publish to the alarm', 'Condition = { ArnEquals = { "aws:SourceArn" = local.rule_arn } }', ''),
  alarm('Stopping the trail is silent', '"StopLogging", ', ''),
  alarm('Deleting the trail is silent', '"DeleteTrail", ', ''),
  alarm('Redirecting the trail is silent', '"UpdateTrail", ', ''),
  alarm('Narrowing the trail is silent', ', "PutEventSelectors"', ''),
  alarm('Changing the bucket is silent', 'bucketName = [local.bucket_name]', 'bucketName = ["none"]'),
]

export const seenByModuleTests = [
  roles('A branch may be a pattern', refs, refs.replace('heads/[^*?', 'heads/[^')),
  roles('A tag pattern may start with a wildcard', refs, refs.replace('tags/[^*?', 'tags/[^')),
  roles('A short branch name is accepted', refs, refs.replace('^refs/(', '^(main|refs/heads/main|refs/tags/v[*]|')),
  roles('An environment may be a pattern', '"^[A-Za-z0-9._-]+$", role.environment', '".", role.environment'),
  roles('A repository name may be a pattern', '"^[A-Za-z0-9._-]+$", role.repository.name', '".", role.repository.name'),
  roles('A repository id may be a name', '"^[0-9]+$", role.repository.id', '".", role.repository.id'),

  trail('The lock is in governance mode', 'mode = "COMPLIANCE"', 'mode = "GOVERNANCE"'),
  trail('Logs are encrypted with a KMS key', 'sse_algorithm = "AES256"', 'sse_algorithm = "aws:kms"'),
  trail('The bucket can be made public', 'block_public_policy     = true', 'block_public_policy     = false'),
  trail('Only one region is recorded', 'is_multi_region_trail         = true', 'is_multi_region_trail         = false'),
  trail('Log files are not signed', 'enable_log_file_validation    = true', 'enable_log_file_validation    = false'),

  spend('Credits hide the spend', 'include_credit = false', 'include_credit = true'),
  spend('The first alarm on actual spend is at 100%', '{ type = "ACTUAL", percent = 50 },', '', '{ type = "ACTUAL", percent = 80 },', ''),
  spend('A second monitor is created', 'count = var.anomaly_monitor_arn == null ? 1 : 0', 'count = 1'),

  defaults('Buckets can be public', 'restrict_public_buckets = true', 'restrict_public_buckets = false'),
  defaults('Volumes are not encrypted', 'enabled = true', 'enabled = false'),
  defaults('IMDSv1 is accepted', 'http_tokens = "required"', 'http_tokens = "optional"'),
  defaults('Snapshots can be shared with everybody', 'state = "block-all-sharing"', 'state = "unblocked"'),
  defaults('Short passwords are accepted', 'minimum_password_length        = 14', 'minimum_password_length        = 8'),
]
