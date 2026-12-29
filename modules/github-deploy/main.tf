data "aws_caller_identity" "current" {}

data "aws_partition" "current" {}

locals {
  iam    = "arn:${data.aws_partition.current.partition}:iam::${data.aws_caller_identity.current.account_id}"
  issuer = "token.actions.githubusercontent.com"

  # GitHub adds ids to the subject of repositories created after 15 July 2026
  subjects = { for name, role in var.roles : name => [
    for repository in [
      "${role.repository.owner}/${role.repository.name}",
      "${role.repository.owner}@${role.repository.owner_id}/${role.repository.name}@${role.repository.id}",
    ] :
    "repo:${repository}:${role.environment == null ? "ref:${role.ref}" : "environment:${role.environment}"}"
  ] }
}

# no thumbprint needed for GitHub
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://${local.issuer}"
  client_id_list = ["sts.amazonaws.com"]
}

resource "aws_iam_role" "deploy" {
  for_each = var.roles

  name                 = "deploy-${each.key}"
  description          = "Assumed by GitHub Actions in ${each.value.repository.owner}/${each.value.repository.name}"
  permissions_boundary = local.boundary_arn

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = "${local.iam}:oidc-provider/${local.issuer}" }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "${local.issuer}:aud"           = "sts.amazonaws.com"
          "${local.issuer}:repository_id" = each.value.repository.id
        }
        StringLike = {
          "${local.issuer}:sub" = local.subjects[each.key]
          # a pull request can set environment: production, but not this ref
          "${local.issuer}:ref" = each.value.ref
        }
      }
    }]
  })

  depends_on = [aws_iam_openid_connect_provider.github, aws_iam_policy.boundary]
}

resource "aws_iam_role_policy_attachment" "deploy" {
  # keyed by position, the ARNs may be unknown at plan time
  for_each = merge([for name, role in var.roles : {
    for i, arn in role.policy_arns : "${name}/${i}" => { role = name, arn = arn }
  }]...)

  role       = aws_iam_role.deploy[each.value.role].name
  policy_arn = each.value.arn
}
