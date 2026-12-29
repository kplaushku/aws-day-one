import { execFile, execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'

const TOFU = 'ghcr.io/opentofu/opentofu:1.13.14@sha256:ed9dfb73fcce0b08e68c94c1584287b7b8a089c8a29be2d6330c4f6e2bee4ce8'
const MOTO = 'motoserver/moto:5.2.7@sha256:9d6a02f85c40484818cece7a5f54cb27ca4a5eabcfe395c8da1462dcd4997219'
const ACCOUNT = '123456789012'

const run = promisify(execFile)
const docker = async (...args) => (await run('docker', args, { maxBuffer: 1 << 28 })).stdout.trim()

const environment = {
  AWS_ENDPOINT_URL: 'http://moto:5000',
  AWS_ACCESS_KEY_ID: 'test',
  AWS_SECRET_ACCESS_KEY: 'test',
  TF_PLUGIN_CACHE_DIR: '/plugins',
}

const override = `
provider "aws" {
  s3_use_path_style           = true
  skip_credentials_validation = true
  max_retries                 = 2
}
`
const inputs = {
  region: 'eu-west-1',
  emails: ['cloud@example.com'],
  monthly_limit_usd: 200,
  retention_days: 1,
  anomaly_monitor_arn: `arn:aws:ce::${ACCOUNT}:anomalymonitor/00000000-0000-0000-0000-000000000000`,
  repository: { owner: 'octo-org', owner_id: '123456', name: 'octo-repo', id: '456789' },
}

export async function openLab() {
  const id = `aws-day-one-${process.pid}-${Date.now().toString(36)}`
  const [tofu, moto] = [`${id}-tofu`, `${id}-moto`]

  const close = async () => {
    await docker('rm', '-f', tofu, moto).catch(() => {})
    await docker('network', 'rm', id).catch(() => {})
  }
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => close().then(() => process.exit(1)))

  const write = (file, text) => execFileSync('docker', ['exec', '-i', tofu, 'sh', '-c', `cat > '${file}'`], { input: text })
  let running = ''

  const lab = {
    close,
    write,
    exec: (...args) => docker('exec', tofu, ...args),
    tofu: (folder, ...args) => docker('exec', '-w', folder, '-e', `TF_REATTACH_PROVIDERS=${running}`, tofu, 'tofu', ...args),
    async plan(source = '/src') {
      const example = `${source}/examples/small-team`
      await lab.tofu(example, 'plan', '-input=false', '-no-color', '-out=tfplan')
      return JSON.parse(await lab.tofu(example, 'show', '-json', 'tfplan'))
    },
  }

  try {
    await docker('network', 'create', id)
    await docker('run', '-d', '--name', moto, '--network', id, '--network-alias', 'moto', '--network-alias', `${ACCOUNT}.moto`,
      '-p', '127.0.0.1::5000', '-e', 'MOTO_IAM_LOAD_MANAGED_POLICIES=true', MOTO)
    await docker('run', '-d', '--name', tofu, '--network', id, '-v', 'aws-day-one-plugins:/plugins',
      ...Object.entries(environment).flatMap(([name, value]) => ['-e', `${name}=${value}`]), '--entrypoint', 'sleep', TOFU, '3600')
    lab.moto = `http://${await docker('port', moto, '5000')}`

    const sources = execFileSync('tar', ['-c', '--exclude', '.terraform', '--exclude', '*.tfvars', '--exclude', '*.tfstate*', 'modules', 'examples'],
      { cwd: join(import.meta.dirname, '..'), env: { ...process.env, COPYFILE_DISABLE: '1' }, maxBuffer: 1 << 28 })
    execFileSync('docker', ['exec', '-i', tofu, 'sh', '-c', 'mkdir /src && tar -x -C /src'], { input: sources })
    write('/src/examples/small-team/moto_override.tf', override)
    write('/src/examples/small-team/terraform.tfvars.json', JSON.stringify(inputs))

    await lab.tofu('/src/examples/small-team', 'init', '-input=false', '-lockfile=readonly')
    await lab.exec('sh', '-c', 'for i in $(seq 60); do wget -q -O /dev/null http://moto:5000/moto-api/ && exit; sleep 1; done; exit 1')

    await docker('exec', '-d', '-w', '/src/examples/small-team', tofu, 'sh', '-c',
      '.terraform/providers/registry.opentofu.org/hashicorp/aws/*/*/terraform-provider-aws* -debug > /provider.log 2>&1')
    const address = await lab.exec('sh', '-c', "for i in $(seq 60); do grep -o '{\"registry.*}' /provider.log && exit; sleep 1; done; cat /provider.log; exit 1")
    running = address.replace('registry.terraform.io', 'registry.opentofu.org')
    return lab
  } catch (error) {
    await close()
    throw new Error(`Could not start OpenTofu and moto in Docker. Is it running?\n${error.stderr || error.message}`)
  }
}
