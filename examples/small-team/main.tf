module "account_defaults" {
  source = "../../modules/account-defaults"

  regions = [var.region, "us-east-1"]
}

module "audit_trail" {
  source = "../../modules/audit-trail"

  emails         = var.emails
  retention_days = var.retention_days
}

module "spend_alarm" {
  source = "../../modules/spend-alarm"

  emails              = var.emails
  monthly_limit_usd   = var.monthly_limit_usd
  anomaly_monitor_arn = var.anomaly_monitor_arn
}

module "github_deploy" {
  source = "../../modules/github-deploy"

  protected_arns = concat(
    module.account_defaults.protected_arns,
    module.audit_trail.protected_arns,
    module.spend_alarm.protected_arns,
  )

  # the boundary limits these roles, attach something narrower once you know what a deploy needs
  roles = {
    # jobs on main without an environment
    staging = {
      repository  = var.repository
      ref         = "refs/heads/main"
      policy_arns = ["arn:aws:iam::aws:policy/AdministratorAccess"]
    }

    # jobs on main in the production environment
    production = {
      repository  = var.repository
      ref         = "refs/heads/main"
      environment = "production"
      policy_arns = ["arn:aws:iam::aws:policy/AdministratorAccess"]
    }
  }
}
