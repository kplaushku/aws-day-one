const authorization = (service) =>
  `AWS4-HMAC-SHA256 Credential=test/20260101/eu-west-1/${service}/aws4_request, SignedHeaders=host, Signature=none`

export const s3 = (moto, method, path, { headers, body } = {}) =>
  fetch(`${moto}/${path}`, { method, body, headers: { authorization: authorization('s3'), ...headers } })
