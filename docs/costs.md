# Costs

About 16 cents in the first month and 29 cents in the twelfth, in Ireland (`eu-west-1`), for a small account. The
prices were read on 29 December 2026 from the linked pages and from the public price list of AWS. The quantities are
assumptions, not measurements.

| What | Quantity in a month | Price | Cost |
| --- | --- | --- | --- |
| [CloudTrail](https://aws.amazon.com/cloudtrail/pricing/), first copy of management events | any | free | 0 |
| [S3](https://aws.amazon.com/s3/pricing/) requests, one digest file per region and hour | 17 regions x 730 hours = 12,410 | $0.005 per 1,000 | $0.062 |
| S3 requests, one log file every five minutes | 2 active regions x 8,760 = 17,520 | $0.005 per 1,000 | $0.088 |
| S3 storage | 0.5 GB of compressed logs, added every month | $0.023 per GB | $0.012 in the first month, $0.138 in the twelfth |
| [EventBridge](https://aws.amazon.com/eventbridge/pricing/), management events to a topic in the same account | any | free | 0 |
| [SNS](https://aws.amazon.com/sns/pricing/) emails | below 1,000 | free | 0 |
| [Budget](https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/) without actions | 1 | free | 0 |
| [Cost Anomaly Detection](https://docs.aws.amazon.com/prescriptive-guidance/latest/aws-startup-security-baseline/acct-16.html) | 1 subscription | free | 0 |
| [Access Analyzer](https://aws.amazon.com/iam/access-analyzer/pricing/), external access | 2 | free | 0 |
| IAM, S3 public access block, EC2 defaults | | free | 0 |

17 is the number of regions that are [enabled by
default](https://docs.aws.amazon.com/accounts/latest/reference/manage-acct-regions.html). CloudTrail delivers a digest for
each of them every hour, [even when nothing
happened](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-log-file-validation-digest-file-structure.html#cloudtrail-log-file-validation-digest-file-empty).

Three things change the picture. A second trail in the account is no longer the free copy and costs $2 per 100,000 events.
Nothing in the module deletes old logs, so storage grows by about a cent every month until you add a lifecycle rule. And
`tofu plan` reads the anomaly subscription through the Cost Explorer API, where [a request costs
$0.01](https://aws.amazon.com/aws-cost-management/aws-cost-explorer/pricing/). AWS does not say whether the calls of
anomaly detection count. If they do, every plan costs about two cents.
