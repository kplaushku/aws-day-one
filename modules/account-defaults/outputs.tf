output "protected_arns" {
  description = "The access analyzers, for `protected_arns` of github-deploy. The other defaults are settings without an ARN."
  # includes archive rules
  value = [for region in var.regions :
    "arn:${data.aws_partition.current.partition}:access-analyzer:${region}:${data.aws_caller_identity.current.account_id}:analyzer/external-access*"
  ]
}
