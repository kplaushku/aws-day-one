# 1. Object Lock in compliance mode

## Context

The person described in an audit trail should not be able to remove their own traces. In a small account that person is
often an administrator, and an administrator can edit any IAM policy that is supposed to stop them.

S3 Object Lock has two modes. In governance mode anybody with `s3:BypassGovernanceRetention` can delete a locked version,
AdministratorAccess includes that permission, and the S3 console [sends the bypass header by
default](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html#object-lock-retention-modes). In compliance
mode nobody can, the root user included.

## Decision

The bucket locks every new object in compliance mode for `retention_days`, 365 unless told otherwise. There is no variable
to choose governance mode. The bucket policy also denies deletions, because Object Lock keeps the versions but still lets
people hide them behind delete markers.

## Consequences

A log file delivered today stays for a year. The bucket cannot be deleted before the last lock ends, so `tofu destroy`
fails on it, and a typo such as 3650 days is paid for in storage until it expires. According to AWS the only way out is to
close the account. For this reason the example has no default and asks for the number.

The lock can also be turned against its owner. Whoever may call `s3:PutObjectRetention` can prolong the lock of a file by
decades, and that is as final as the first lock. The bucket policy denies the call to everybody.

## Alternatives considered

- Governance mode, with a bucket policy that denies the bypass. The administrator removes the policy first.
- MFA delete, which the [AWS Startup Security
  Baseline](https://docs.aws.amazon.com/prescriptive-guidance/latest/aws-startup-security-baseline/acct-07.html) suggests.
  Only the root user can switch it on, with a code from the MFA device, which does not fit an apply. It also excludes
  lifecycle rules.
- A bucket in a second account. This is better than anything here, because it also protects the settings of the bucket. It
  needs a second account, which is where Control Tower starts to make sense.
