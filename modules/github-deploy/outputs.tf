output "role_arns" {
  description = "Role ARNs by name, for `role-to-assume` in the workflow."
  value       = { for name, role in aws_iam_role.deploy : name => role.arn }
}
