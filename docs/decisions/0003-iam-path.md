# 3. IAM writes only below /app/

## Context

A deploy has to create roles, because every Lambda function needs one. A role that can call `iam:CreateRole` and
`iam:PassRole` without limits is an administrator in practice.

The known remedy is to require a permissions boundary on new roles through the `iam:PermissionsBoundary` condition key.
It leaves a gap, because
[`iam:PassRole`](https://docs.aws.amazon.com/service-authorization/latest/reference/list_iam.html) and
[`sts:AssumeRole`](https://docs.aws.amazon.com/service-authorization/latest/reference/list_sts.html) do not support that
key. A deploy could take an administrator role that already exists, pass it to a function of its own and run code as that
role.

## Decision

One boundary applies to the deploy roles and to every role they create. Inside it, IAM writes, `iam:PassRole` and
`sts:AssumeRole` work only on roles, policies and instance profiles whose path is `/app/`. New roles must carry the same
boundary and nobody can take it off. Everything else in IAM is read-only.

IAM Identity Center is left out altogether. Adding a user to a group that already administers the account needs no IAM
permission at all, and PowerUserAccess allows it.

## Consequences

Every role in the application code needs two more arguments, `path` and `permissions_boundary`. When one is missing, the
error is an `AccessDenied` that mentions a permissions boundary and not the argument.

Tools that bring their own roles do not fit as they are. The roles of a CDK bootstrap have no path, so `cdk deploy` cannot
assume them, and an EKS cluster that uses IRSA needs an identity provider, which only an administrator can create here.

An administrator opens the gap again by putting a role without a boundary under `/app/`, or by attaching a policy from
`/app/` to a role outside it. Nothing here checks for that.

## Alternatives considered

- No IAM for deploy roles at all. People then create roles by hand, get stuck, and attach AdministratorAccess.
- A list of allowed services in the boundary. It would have to guess what the team uses, and a boundary grants nothing: the
  policies attached to the role are the place for that list.
