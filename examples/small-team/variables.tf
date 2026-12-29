variable "region" {
  description = "Home region of the audit trail, and the first to get the regional defaults."
  type        = string
  default     = "eu-west-1"
}

variable "emails" {
  description = "Who receives the spend and tampering alarms."
  type        = set(string)
}

variable "monthly_limit_usd" {
  description = "What you expect to spend in a month."
  type        = number
}

variable "anomaly_monitor_arn" {
  description = "See modules/spend-alarm/variables.tf. An account on which Cost Explorer has been opened already has one."
  type        = string
}

variable "retention_days" {
  description = "How long each log file is locked. Nobody can undo this: start with 1 while you try it out."
  type        = number
}

variable "repository" {
  description = "The GitHub repository that deploys: gh api repos/OWNER/NAME --jq '{owner: .owner.login, owner_id: .owner.id, name, id}'"
  type = object({
    owner    = string
    owner_id = string
    name     = string
    id       = string
  })
}
