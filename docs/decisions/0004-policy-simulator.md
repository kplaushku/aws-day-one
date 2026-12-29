# 4. Test policies with a simulator

## Context

Checking that a trust policy exists says nothing about who can use it. The question is what AWS would answer to a given
request, and it should be asked about the policies that will be deployed, without an AWS account.

## Decision

`tofu plan` runs against moto and the tests read the policies from its JSON. A simulator,
[`@actsecurity/iam-simulate`](https://github.com/act-security-labs/iam-simulate), answers each request. Object Lock is not
a policy, so that attack is sent to moto after an apply, and moto's EventBridge judges the pattern of the alarm.

Every attack has a legitimate action next to it that differs only in what matters. That second request has already caught
a mistake. The last version of the simulator under its old name, `@cloud-copilot/iam-simulate` 0.1.173, does not know the
`aud` and `sub` of GitHub tokens and drops them. All the attacks were denied, and so was the push to main.

What remains is a test that cannot fail. `npm run mutate` looks for those: it weakens each control and expects a red test,
and it complains about attacks that no weakening lets through.

## Consequences

The verdicts come from a third party at version 0.1, not from AWS. A mistake it makes in both columns goes unseen. As a
second opinion, on 29 December 2026 the same 153 requests went to [PMapper](https://github.com/nccgroup/PMapper) 1.1.5, an
unrelated implementation, and it agreed on all of them. That was done by hand and is not part of the tests, because PMapper
has had no release since 2022.

The policies have to be complete in the plan, so ARNs are built from names instead of taken from resources, and two
`depends_on` replace the references that would have ordered them.

The simulator is AGPL-3.0. It is a development dependency, and the modules, which are MIT, contain none of it.

## Alternatives considered

- The IAM policy simulator of AWS and the custom checks of IAM Access Analyzer. Both need credentials for a real account,
  in CI too, and the second is paid by the call.
- The IAM enforcement of moto. It ignores the conditions of a bucket policy, and conditions are most of what is tested here.
