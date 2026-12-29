output "role_arns" {
  description = "Role ARNs by name, for `role-to-assume` in the workflow."
  value       = { for name, role in aws_iam_role.deploy : name => role.arn }
}

output "boundary_arn" {
  description = "Set it as `permissions_boundary` on every role your deploys create."
  value       = aws_iam_policy.boundary.arn
}

output "app_path" {
  description = "Set it as `path` on every role, policy and instance profile your deploys create."
  value       = local.app_path
}
