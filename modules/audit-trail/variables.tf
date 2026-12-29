variable "name" {
  description = "Name of the trail. The bucket is called NAME-ACCOUNT_ID and the alarm NAME-tampering."
  type        = string
  default     = "audit-trail"

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$", var.name))
    error_message = "name becomes part of a bucket name: 3 to 50 lowercase letters, digits and dashes."
  }
}

variable "retention_days" {
  description = <<-EOT
    How long every log file is locked. Nobody can shorten this for a file that has been delivered, not even the root
    user, and the bucket cannot be deleted until the last lock ends. Use 1 while you are trying the module out.
  EOT
  type        = number
  default     = 365

  validation {
    condition     = var.retention_days >= 1 && floor(var.retention_days) == var.retention_days
    error_message = "retention_days is a whole number of days, at least 1."
  }
}

variable "emails" {
  description = "Who is told when somebody touches the trail. Each address receives a confirmation link and gets nothing until it is clicked."
  type        = set(string)

  validation {
    condition     = length(var.emails) > 0
    error_message = "An alarm that nobody receives is not an alarm: give at least one email address."
  }
}
