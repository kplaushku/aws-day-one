locals {
  app_path     = "/app/"
  boundary_arn = "${local.iam}:policy/deploy-boundary"
}

# maximum permissions of the deploy roles and of the roles they create
resource "aws_iam_policy" "boundary" {
  name        = "deploy-boundary"
  description = "The most that a deploy role, or a role created by one, can do"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [for statement in [
      {
        Sid    = "Services"
        Effect = "Allow"
        NotAction = [
          "account:*",
          "iam:*",
          "identitystore:*",
          "organizations:*",
          "sso-directory:*",
          "sso:*",
          "sts:Assume*",
        ]
        Resource = "*"
      },
      {
        Sid    = "ReadTheOthers"
        Effect = "Allow"
        Action = [
          "account:Get*",
          "account:List*",
          "iam:Get*",
          "iam:List*",
          "organizations:Describe*",
          "organizations:List*",
        ]
        Resource = "*"
      },
      {
        Sid      = "RolesThatAwsServicesOwn"
        Effect   = "Allow"
        Action   = ["iam:CreateServiceLinkedRole", "iam:DeleteServiceLinkedRole"]
        Resource = "${local.iam}:role/aws-service-role/*"
      },
      {
        Sid      = "IamUnderTheAppPath"
        Effect   = "Allow"
        Action   = ["iam:*", "sts:AssumeRole"]
        Resource = [for type in ["role", "policy", "instance-profile"] : "${local.iam}:${type}${local.app_path}*"]
      },
      {
        Sid       = "NewRolesCarryThisBoundary"
        Effect    = "Deny"
        Action    = ["iam:CreateRole", "iam:PutRolePermissionsBoundary"]
        Resource  = "*"
        Condition = { ArnNotEquals = { "iam:PermissionsBoundary" = local.boundary_arn } }
      },
      {
        Sid      = "BoundariesStayOn"
        Effect   = "Deny"
        Action   = "iam:DeleteRolePermissionsBoundary"
        Resource = "*"
      },
      {
        Sid    = "AccountDefaultsStayOn"
        Effect = "Deny"
        Action = [
          "ec2:DisableEbsEncryptionByDefault",
          "ec2:DisableImageBlockPublicAccess",
          "ec2:DisableSnapshotBlockPublicAccess",
          "ec2:EnableSnapshotBlockPublicAccess",
          "ec2:ModifyInstanceMetadataDefaults",
          "s3:PutAccountPublicAccessBlock",
        ]
        Resource = "*"
      },
      {
        Sid      = "HandsOffTheBaseline"
        Effect   = "Deny"
        Action   = "*"
        Resource = var.protected_arns
      },
    ] : statement if length(statement.Resource) > 0] # IAM rejects an empty Resource list
  })
}
