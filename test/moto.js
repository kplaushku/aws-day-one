const authorization = (service) =>
  `AWS4-HMAC-SHA256 Credential=test/20260101/eu-west-1/${service}/aws4_request, SignedHeaders=host, Signature=none`

const targets = { events: 'AWSEvents', sqs: 'AmazonSQS' }

async function call(moto, service, operation, body) {
  const response = await fetch(moto, {
    method: 'POST',
    headers: { authorization: authorization(service), 'content-type': 'application/x-amz-json-1.0', 'x-amz-target': `${targets[service]}.${operation}` },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`moto answered ${response.status} to ${operation}: ${await response.text()}`)
  return response.json()
}

export const s3 = (moto, method, path, { headers, body } = {}) =>
  fetch(`${moto}/${path}`, { method, body, headers: { authorization: authorization('s3'), ...headers } })

export async function matching(moto, pattern, events) {
  const name = `test-${crypto.randomUUID()}`
  const { QueueUrl } = await call(moto, 'sqs', 'CreateQueue', { QueueName: name })
  await call(moto, 'events', 'CreateEventBus', { Name: name })
  await call(moto, 'events', 'PutRule', { Name: name, EventBusName: name, EventPattern: pattern })
  await call(moto, 'events', 'PutTargets', { Rule: name, EventBusName: name, Targets: [{ Id: 'queue', Arn: `arn:aws:sqs:eu-west-1:123456789012:${name}` }] })
  await call(moto, 'events', 'PutEvents', {
    Entries: events.map((detail, index) => (
      { EventBusName: name, Source: 'test', DetailType: 'AWS API Call via CloudTrail', Detail: JSON.stringify({ ...detail, index }) })),
  })

  const matched = new Set()
  for (;;) {
    const { Messages = [] } = await call(moto, 'sqs', 'ReceiveMessage', { QueueUrl, MaxNumberOfMessages: 10 })
    if (Messages.length === 0) return matched
    for (const { Body } of Messages) matched.add(JSON.parse(Body).detail.index)
  }
}
