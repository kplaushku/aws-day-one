resource "aws_cloudwatch_event_rule" "tampering" {
  name        = local.alarm_name
  description = "Somebody stopped, deleted or altered the audit trail or its bucket"

  event_pattern = jsonencode({
    detail-type = ["AWS API Call via CloudTrail"]
    detail = {
      "$or" = [
        {
          eventSource = ["cloudtrail.amazonaws.com"]
          eventName   = ["StopLogging", "DeleteTrail", "UpdateTrail", "PutEventSelectors"]
        },
        {
          # any write to the bucket settings
          eventSource       = ["s3.amazonaws.com"]
          requestParameters = { bucketName = [local.bucket_name] }
        },
      ]
    }
  })
}

resource "aws_cloudwatch_event_target" "email" {
  rule = aws_cloudwatch_event_rule.tampering.name
  arn  = aws_sns_topic.tampering.arn
}

resource "aws_sns_topic" "tampering" {
  name = local.alarm_name
}

resource "aws_sns_topic_policy" "tampering" {
  arn = aws_sns_topic.tampering.arn

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "TheRulePublishes"
      Effect    = "Allow"
      Principal = { Service = "events.amazonaws.com" }
      Action    = "sns:Publish"
      Resource  = local.topic_arn
      Condition = { ArnEquals = { "aws:SourceArn" = local.rule_arn } }
    }]
  })
}

resource "aws_sns_topic_subscription" "email" {
  for_each = var.emails

  topic_arn = aws_sns_topic.tampering.arn
  protocol  = "email"
  endpoint  = each.value
}
