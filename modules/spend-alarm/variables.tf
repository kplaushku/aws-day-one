variable "monthly_limit_usd" {
  description = "What you expect to spend in a month, in US dollars."
  type        = number

  validation {
    condition     = var.monthly_limit_usd > 0
    error_message = "monthly_limit_usd has to be more than 0."
  }
}

variable "emails" {
  description = "Who receives the alarms."
  type        = set(string)

  validation {
    condition     = length(var.emails) >= 1 && length(var.emails) <= 10
    error_message = "AWS accepts between 1 and 10 addresses per alarm."
  }
}

variable "anomaly_monitor_arn" {
  description = <<-EOT
    The Cost Anomaly Detection monitor to subscribe to, or null to create one. AWS allows a single monitor of AWS
    services per account, and creates it itself the first time somebody opens Cost Explorer. Look for it with:
    aws ce get-anomaly-monitors --query "AnomalyMonitors[?MonitorDimension=='SERVICE'].MonitorArn" --output text
  EOT
  type        = string
}

variable "anomaly_threshold_usd" {
  description = "Smallest unexpected spend worth an email, in US dollars. The subscription AWS sets up starts at 100."
  type        = number
  default     = 20
}
