mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }
  mock_resource "aws_sns_topic" {
    defaults = { arn = "arn:aws:sns:eu-west-1:123456789012:audit-trail-tampering" }
  }
}

variables {
  emails = ["cloud@example.com"]
}

run "the_trail_and_its_bucket" {
  command = plan

  assert {
    condition     = aws_cloudtrail.this.is_multi_region_trail && aws_cloudtrail.this.include_global_service_events
    error_message = "The trail has to record every region and the global services."
  }

  assert {
    condition     = aws_cloudtrail.this.enable_log_file_validation
    error_message = "Without digest files nobody can prove that a log file is missing or altered."
  }

  assert {
    condition     = aws_s3_bucket.logs.object_lock_enabled && aws_s3_bucket_versioning.logs.versioning_configuration[0].status == "Enabled"
    error_message = "Object Lock needs a bucket created with it, and versioning."
  }

  assert {
    condition     = aws_s3_bucket_object_lock_configuration.logs.rule[0].default_retention[0].mode == "COMPLIANCE"
    error_message = "In governance mode an administrator can delete a locked version."
  }

  assert {
    condition     = aws_s3_bucket_object_lock_configuration.logs.rule[0].default_retention[0].days == 365
    error_message = "Logs are locked for a year unless somebody chooses otherwise."
  }

  assert {
    condition = aws_cloudtrail.this.kms_key_id == null && alltrue([
      for rule in aws_s3_bucket_server_side_encryption_configuration.logs.rule :
      rule.apply_server_side_encryption_by_default[0].sse_algorithm == "AES256"
    ])
    error_message = "With a KMS key of the account, deleting the key makes every log unreadable."
  }

  assert {
    condition = alltrue([
      aws_s3_bucket_public_access_block.logs.block_public_acls,
      aws_s3_bucket_public_access_block.logs.block_public_policy,
      aws_s3_bucket_public_access_block.logs.ignore_public_acls,
      aws_s3_bucket_public_access_block.logs.restrict_public_buckets,
    ])
    error_message = "All four public access settings of the log bucket must be on."
  }
}

run "an_alarm_for_nobody_is_refused" {
  command = plan
  variables {
    emails = []
  }
  expect_failures = [var.emails]
}

run "no_retention_is_refused" {
  command = plan
  variables {
    retention_days = 0
  }
  expect_failures = [var.retention_days]
}
