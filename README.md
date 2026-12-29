# aws-day-one

[![ci](https://github.com/kplaushku/aws-day-one/actions/workflows/ci.yml/badge.svg)](https://github.com/kplaushku/aws-day-one/actions/workflows/ci.yml)

OpenTofu modules for the baseline of a new AWS account.

| Module | Description |
| --- | --- |
| [github-deploy](modules/github-deploy) | Deploy roles for GitHub Actions with OpenID Connect and a permissions boundary |
| [audit-trail](modules/audit-trail) | CloudTrail in all regions, log bucket with Object Lock, alarm on tampering |
| [spend-alarm](modules/spend-alarm) | Monthly budget and cost anomaly alerts |
| [account-defaults](modules/account-defaults) | S3 public access block, password policy, EBS encryption, IMDSv2, Access Analyzer |

The policies are tested against attacks, for example a pull request that tries to assume the production role. See
[docs/attacks.md](docs/attacks.md).

## Quick start

Run the tests. Requires Docker and Node 22 or later, no AWS account.

```sh
git clone https://github.com/kplaushku/aws-day-one
cd aws-day-one
npm ci
npm run attacks
```

The first run downloads the AWS provider (about 700 MB).

## Usage

[examples/small-team](examples/small-team) combines the four modules. To use a single module:

```hcl
module "github_deploy" {
  source = "github.com/kplaushku/aws-day-one//modules/github-deploy?ref=v0.1.0"

  roles = {
    production = {
      repository  = var.repository
      ref         = "refs/heads/main"
      environment = "production"
      policy_arns = ["arn:aws:iam::aws:policy/AdministratorAccess"]
    }
  }
}
```

### Applying the example

1. Open Cost Explorer once in the console. It cannot be enabled through the API.
2. Create the environment `production` on GitHub with required reviewers, and allow only `main` to deploy to it.
3. Copy `terraform.tfvars.example` to `terraform.tfvars`, fill in the values and apply as an administrator:

   ```sh
   cd examples/small-team
   tofu init
   tofu plan -out=tfplan
   tofu apply tfplan
   ```

4. Confirm the SNS subscriptions in the emails.
5. After 15 minutes, check the delivery of the logs. The second value has to be null:

   ```sh
   aws cloudtrail get-trail-status --name audit-trail --query '[LatestDeliveryTime, LatestDeliveryError]'
   ```

Use `retention_days = 1` for a trial. Locked log files cannot be deleted before the retention ends, not even by the root
user, and `tofu destroy` fails until then.

### Deploying from GitHub Actions

```yaml
deploy:
  runs-on: ubuntu-24.04
  environment: production
  permissions:
    contents: read
    id-token: write
  steps:
    - uses: aws-actions/configure-aws-credentials@789683517d297d8e6dae7a179e3ab5483a61a739 # v6.3.3
      with:
        role-to-assume: arn:aws:iam::123456789012:role/deploy-production
        aws-region: eu-west-1
```

Deploy roles can create IAM roles and policies only below the path `/app/`, and only with the boundary `deploy-boundary`:

```hcl
resource "aws_iam_role" "orders" {
  name                 = "orders"
  path                 = "/app/"
  permissions_boundary = "arn:aws:iam::123456789012:policy/deploy-boundary"
}
```

## Tests

| Command | Description |
| --- | --- |
| `npm run attacks` | Evaluates 37 attacks, each with a permitted counterpart, against the policies of the plan |
| `npm test` | The same as tests. Also applies the example to [moto](https://github.com/getmoto/moto) and destroys it |
| `npm run mutate` | Weakens one control at a time (52 variants) and checks that a test fails |
| `tofu test` | Plan tests in each module |

The policies are evaluated with [`@actsecurity/iam-simulate`](https://github.com/act-security-labs/iam-simulate).

## Costs

About 16 cents in the first month and 29 cents in the twelfth for a small account in `eu-west-1`. See
[docs/costs.md](docs/costs.md).

## Limitations

- Not applied to a real AWS account. Eight of the 30 resources are not supported by moto and only covered by the plan.
- An administrator can disable the alarm and then stop the trail. Preventing this requires a second account.
- Staging and production share the account and are not isolated from each other.
- A workflow on `main` that runs code from a pull request (`pull_request_target`, `workflow_run`) gets the staging role.
- A compromised deploy can create a role that trusts another account. Access Analyzer reports it.
- Only github.com with the default subject format is supported.
- Networking, Organizations, single sign-on, MFA for the root user and the state backend are out of scope.

The design decisions are in [docs/decisions](docs/decisions).

## Related projects

- [AWS Control Tower](https://docs.aws.amazon.com/controltower/latest/userguide/what-is-control-tower.html) for more
  than one account.
- [AWS Startup Security Baseline](https://docs.aws.amazon.com/prescriptive-guidance/latest/aws-startup-security-baseline/controls-acct.html):
  these modules cover 7 of its 17 account controls.
- [terraform-aws-modules/iam](https://github.com/terraform-aws-modules/terraform-aws-iam/tree/master/modules/iam-role)
  for the deploy role alone.
- [nozaq/secure-baseline](https://github.com/nozaq/terraform-aws-secure-baseline) covers the CIS benchmark.

## License

[MIT](LICENSE). `@actsecurity/iam-simulate` is AGPL-3.0 and only a development dependency.
