data "aws_caller_identity" "current" {}

data "aws_partition" "current" {}

resource "aws_s3_account_public_access_block" "this" {
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_iam_account_password_policy" "this" {
  minimum_password_length        = 14
  password_reuse_prevention      = 24
  allow_users_to_change_password = true
}

resource "aws_ebs_encryption_by_default" "this" {
  for_each = var.regions
  region   = each.value

  enabled = true
}

resource "aws_ebs_snapshot_block_public_access" "this" {
  for_each = var.regions
  region   = each.value

  state = "block-all-sharing"
}

resource "aws_ec2_instance_metadata_defaults" "this" {
  for_each = var.regions
  region   = each.value

  http_tokens = "required"
}

resource "aws_accessanalyzer_analyzer" "this" {
  for_each = var.regions
  region   = each.value

  analyzer_name = "external-access"
  type          = "ACCOUNT"
}
