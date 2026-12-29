output "role_arns" {
  value = module.github_deploy.role_arns
}

output "boundary_arn" {
  value = module.github_deploy.boundary_arn
}

output "log_bucket" {
  value = module.audit_trail.bucket_name
}

output "trail_arn" {
  value = module.audit_trail.trail_arn
}
