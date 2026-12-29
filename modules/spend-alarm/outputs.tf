output "protected_arns" {
  description = "The budget and the anomaly alarms of the account, for `protected_arns` of github-deploy."
  value = [
    "arn:${data.aws_partition.current.partition}:budgets::${data.aws_caller_identity.current.account_id}:budget/${local.budget_name}",
    "arn:${data.aws_partition.current.partition}:ce::${data.aws_caller_identity.current.account_id}:anomalymonitor/*",
    "arn:${data.aws_partition.current.partition}:ce::${data.aws_caller_identity.current.account_id}:anomalysubscription/*",
  ]
}
