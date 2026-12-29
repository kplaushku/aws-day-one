mock_provider "aws" {
  mock_resource "aws_ce_anomaly_monitor" {
    defaults = { arn = "arn:aws:ce::123456789012:anomalymonitor/11111111-1111-1111-1111-111111111111" }
  }
}

variables {
  monthly_limit_usd   = 200
  emails              = ["cloud@example.com", "cto@example.com"]
  anomaly_monitor_arn = "arn:aws:ce::123456789012:anomalymonitor/00000000-0000-0000-0000-000000000000"
}

run "an_account_that_has_a_monitor" {
  command = plan

  assert {
    condition = toset([for n in aws_budgets_budget.monthly.notification : "${n.notification_type} ${n.threshold}"]) == toset([
      "ACTUAL 50", "ACTUAL 80", "ACTUAL 100", "FORECASTED 100",
    ])
    error_message = "A new account has no forecast for about five weeks, so actual spend needs thresholds below 100 as well."
  }

  assert {
    condition     = alltrue([for n in aws_budgets_budget.monthly.notification : n.subscriber_email_addresses == toset(var.emails)])
    error_message = "Every threshold has to reach every address."
  }

  assert {
    condition     = !aws_budgets_budget.monthly.cost_types[0].include_credit && !aws_budgets_budget.monthly.cost_types[0].include_refund
    error_message = "With credits included the budget reads zero until they run out."
  }

  assert {
    condition     = length(aws_ce_anomaly_monitor.services) == 0
    error_message = "AWS allows one monitor of services per account. Creating a second one fails."
  }

  assert {
    condition     = one(aws_ce_anomaly_subscription.daily.monitor_arn_list) == var.anomaly_monitor_arn
    error_message = "The subscription has to follow the monitor it was given."
  }
}

run "an_account_without_a_monitor" {
  command = plan

  variables {
    anomaly_monitor_arn = null
  }

  assert {
    condition     = length(aws_ce_anomaly_monitor.services) == 1
    error_message = "Without a monitor there is nothing to subscribe to."
  }
}
