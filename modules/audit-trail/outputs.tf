output "bucket_name" {
  description = "Where the logs are."
  value       = aws_s3_bucket.logs.id
}

output "trail_arn" {
  description = "For `aws cloudtrail validate-logs --trail-arn`."
  value       = aws_cloudtrail.this.arn
}

output "protected_arns" {
  description = "The trail and its bucket, for `protected_arns` of github-deploy."
  value = [
    local.trail_arn,
    local.bucket_arn,
    "${local.bucket_arn}/*",
  ]
}
