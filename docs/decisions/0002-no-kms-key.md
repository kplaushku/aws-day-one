# 2. No KMS key for the log bucket

## Context

Scanners and benchmarks ask for a KMS key on CloudTrail. It is [CloudTrail.2 in Security
Hub](https://docs.aws.amazon.com/securityhub/latest/userguide/cloudtrail-controls.html#cloudtrail-2) and 3.5 in version 5
of the CIS benchmark. The benefit is that readers then need permission on the key as well as on the bucket.

The key also adds a way to erase the logs. Object Lock protects the bytes and [says nothing about the
key](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock-managing.html#object-lock-managing-encryption): once
the key is deleted, a locked file is still there and nobody can read it. An administrator can schedule that deletion.

## Decision

The bucket uses the key that S3 manages (`AES256`). Nobody in the account can delete it.

## Consequences

Security Hub reports CloudTrail.2 as failed and it has to be suppressed with a reason. Anybody with `s3:GetObject` on the
bucket can read the logs, without a second check.

## Alternatives considered

- A KMS key whose policy denies deletion. An administrator who can call `kms:PutKeyPolicy` changes the policy first, and a
  policy that denies that call to everybody leaves a key that only [AWS
  Support](https://docs.aws.amazon.com/kms/latest/developerguide/key-policy-default.html) can recover.
- A KMS key in another account. It solves the problem, and like the bucket of decision 1 it needs the other account.
