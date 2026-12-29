variable "roles" {
  description = <<-EOT
    Deploy roles by name. A job gets a role when its token matches the repository, the git ref and, if one is set, the
    GitHub environment. A job that declares an environment never matches a role that has none.

    `gh api repos/OWNER/NAME --jq '{owner_id: .owner.id, id: .id}'` prints the two ids.
  EOT

  type = map(object({
    repository = object({
      owner    = string
      owner_id = string
      name     = string
      id       = string
    })
    ref         = optional(string, "refs/heads/main")
    environment = optional(string)
    policy_arns = list(string)
  }))

  validation {
    condition = alltrue([for role in var.roles :
      can(regex("^[A-Za-z0-9_-]+$", role.repository.owner)) && can(regex("^[A-Za-z0-9._-]+$", role.repository.name))
    ])
    error_message = "repository.owner and repository.name are the two halves of OWNER/NAME, without wildcards."
  }

  validation {
    condition = alltrue([for role in var.roles :
      can(regex("^[0-9]+$", role.repository.owner_id)) && can(regex("^[0-9]+$", role.repository.id))
    ])
    error_message = "repository.owner_id and repository.id are numbers. Print them with: gh api repos/OWNER/NAME --jq '{owner_id: .owner.id, id: .id}'"
  }

  validation {
    condition = alltrue([for role in var.roles :
      can(regex("^refs/(heads/[^*?\\s]+|tags/[^*?\\s]+[*]?)$", role.ref))
    ])
    error_message = "ref is a full git ref: refs/heads/main for a branch, refs/tags/v1.0.0 for a tag. Only a tag may end in one *, as in refs/tags/v*."
  }

  validation {
    condition = alltrue([for role in var.roles :
      role.environment == null || can(regex("^[A-Za-z0-9._-]+$", role.environment))
    ])
    error_message = "environment is the exact name of a GitHub environment, made of letters, digits, dots, dashes and underscores."
  }
}

variable "protected_arns" {
  description = "Resources that no deploy role may touch, whatever policies it has. The other modules output theirs under the same name."
  type        = list(string)
  default     = []
}
