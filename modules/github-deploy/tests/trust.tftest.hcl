mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }
  mock_data "aws_partition" {
    defaults = { partition = "aws" }
  }
}

run "every_role_has_the_boundary" {
  command = plan

  variables {
    roles = { production = {
      repository  = { owner = "octo-org", owner_id = "123456", name = "octo-repo", id = "456789" }
      environment = "production"
      policy_arns = ["arn:aws:iam::aws:policy/AdministratorAccess"]
    } }
  }

  assert {
    condition     = aws_iam_role.deploy["production"].permissions_boundary == "arn:aws:iam::123456789012:policy/deploy-boundary"
    error_message = "A deploy role was planned without the boundary."
  }

  assert {
    condition     = alltrue([for s in jsondecode(aws_iam_policy.boundary.policy).Statement : length(s.Resource) > 0])
    error_message = "IAM rejects a statement with an empty Resource list."
  }
}

run "production_needs_the_environment_and_main" {
  command = plan

  variables {
    roles = { production = {
      repository  = { owner = "octo-org", owner_id = "123456", name = "octo-repo", id = "456789" }
      environment = "production"
      policy_arns = []
    } }
  }

  assert {
    condition = jsondecode(aws_iam_role.deploy["production"].assume_role_policy).Statement[0].Condition.StringLike == {
      "token.actions.githubusercontent.com:ref" = "refs/heads/main"
      "token.actions.githubusercontent.com:sub" = [
        "repo:octo-org/octo-repo:environment:production",
        "repo:octo-org@123456/octo-repo@456789:environment:production",
      ]
    }
    error_message = "Production has to ask for both the environment and the branch."
  }
}

run "a_tag_pattern_stays_within_tags" {
  command = plan

  variables {
    roles = { release = {
      repository  = { owner = "octo-org", owner_id = "123456", name = "octo-repo", id = "456789" }
      ref         = "refs/tags/v*"
      policy_arns = []
    } }
  }

  assert {
    condition = jsondecode(aws_iam_role.deploy["release"].assume_role_policy).Statement[0].Condition.StringLike == {
      "token.actions.githubusercontent.com:ref" = "refs/tags/v*"
      "token.actions.githubusercontent.com:sub" = [
        "repo:octo-org/octo-repo:ref:refs/tags/v*",
        "repo:octo-org@123456/octo-repo@456789:ref:refs/tags/v*",
      ]
    }
    error_message = "A tag role has to match tags of one repository and nothing else."
  }
}

run "a_branch_pattern_is_refused" {
  command = plan
  variables {
    roles = { deploy = {
      repository  = { owner = "octo-org", owner_id = "123456", name = "octo-repo", id = "456789" }
      ref         = "refs/heads/release-*"
      policy_arns = []
    } }
  }
  expect_failures = [var.roles]
}

run "a_tag_pattern_in_the_middle_is_refused" {
  command = plan
  variables {
    roles = { deploy = {
      repository  = { owner = "octo-org", owner_id = "123456", name = "octo-repo", id = "456789" }
      ref         = "refs/tags/*-final"
      policy_arns = []
    } }
  }
  expect_failures = [var.roles]
}

run "a_short_branch_name_is_refused" {
  command = plan
  variables {
    roles = { deploy = {
      repository  = { owner = "octo-org", owner_id = "123456", name = "octo-repo", id = "456789" }
      ref         = "main"
      policy_arns = []
    } }
  }
  expect_failures = [var.roles]
}

run "an_environment_pattern_is_refused" {
  command = plan
  variables {
    roles = { deploy = {
      repository  = { owner = "octo-org", owner_id = "123456", name = "octo-repo", id = "456789" }
      environment = "prod*"
      policy_arns = []
    } }
  }
  expect_failures = [var.roles]
}

run "a_repository_pattern_is_refused" {
  command = plan
  variables {
    roles = { deploy = {
      repository  = { owner = "octo-org", owner_id = "123456", name = "*", id = "456789" }
      policy_arns = []
    } }
  }
  expect_failures = [var.roles]
}

run "a_repository_id_that_is_a_name_is_refused" {
  command = plan
  variables {
    roles = { deploy = {
      repository  = { owner = "octo-org", owner_id = "123456", name = "octo-repo", id = "octo-repo" }
      policy_arns = []
    } }
  }
  expect_failures = [var.roles]
}
