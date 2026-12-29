variable "regions" {
  description = <<-EOT
    Regions that get the per region defaults: disk encryption, IMDSv2, private snapshots and an external access analyzer.
    To cover all the regions enabled in the account, pass `data.aws_regions.enabled.names`.
  EOT
  type        = set(string)

  validation {
    condition     = length(var.regions) > 0
    error_message = "List at least the region you deploy to."
  }
}
