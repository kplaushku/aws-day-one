mock_provider "aws" {}

variables {
  regions = ["eu-west-1", "us-east-1"]
}

run "the_account_and_two_regions" {
  command = plan

  assert {
    condition = alltrue([
      aws_s3_account_public_access_block.this.block_public_acls,
      aws_s3_account_public_access_block.this.block_public_policy,
      aws_s3_account_public_access_block.this.ignore_public_acls,
      aws_s3_account_public_access_block.this.restrict_public_buckets,
    ])
    error_message = "All four account level S3 public access settings must be on."
  }

  assert {
    condition     = aws_iam_account_password_policy.this.minimum_password_length >= 14 && aws_iam_account_password_policy.this.password_reuse_prevention == 24
    error_message = "Passwords need at least 14 characters and cannot repeat the last 24."
  }

  assert {
    condition     = { for region, r in aws_ebs_encryption_by_default.this : region => r.enabled } == { "eu-west-1" = true, "us-east-1" = true }
    error_message = "New volumes have to be encrypted in every listed region."
  }

  assert {
    condition     = { for region, r in aws_ec2_instance_metadata_defaults.this : region => r.http_tokens } == { "eu-west-1" = "required", "us-east-1" = "required" }
    error_message = "New instances have to require IMDSv2 in every listed region."
  }

  assert {
    condition     = { for region, r in aws_ebs_snapshot_block_public_access.this : region => r.state } == { "eu-west-1" = "block-all-sharing", "us-east-1" = "block-all-sharing" }
    error_message = "Snapshots must not be shared with the public in any listed region."
  }

  assert {
    condition     = { for region, r in aws_accessanalyzer_analyzer.this : region => r.type } == { "eu-west-1" = "ACCOUNT", "us-east-1" = "ACCOUNT" }
    error_message = "Each region needs an external access analyzer. The other types are charged for."
  }
}
