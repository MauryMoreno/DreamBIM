// Deploys the IFC -> IFCX conversion service of the web demo (deploy/converter.yaml): builds the image of
// aws/Dockerfile of the ifc2ifcx repository, pushes it to ECR, creates or updates the stack and lets the web CSP reach it.
// Usage: npm run deploy:converter   (needs Docker running and the AWS CLI authenticated; see deploy/README.md)
// Then run npm run deploy:web so that the demo publishes converter.json and offers Import IFC…
// The converter is its own repository (https://github.com/MauryMoreno/ifc2ifcx): a checkout next to this one (../ifc2ifcx) or IFC2IFCX_DIR.
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const STACK = process.env.CONVERTER_STACK_NAME ?? 'ifcx-converter';
const WEB_STACK = process.env.STACK_NAME ?? 'ifcx-studio-demo';
const REPO = process.env.CONVERTER_REPO ?? 'ifcx-converter';
const REGION = 'us-east-1';

const run = (cmd: string, args: string[]): string => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const aws = (...args: string[]): string => run('aws', [...args, '--region', REGION]);

const account = aws('sts', 'get-caller-identity', '--query', 'Account', '--output', 'text');
const registry = `${account}.dkr.ecr.${REGION}.amazonaws.com`;

try {
  aws('ecr', 'describe-repositories', '--repository-names', REPO, '--output', 'text');
} catch {
  console.log(`Creating the ECR repository ${REPO}`);
  aws('ecr', 'create-repository', '--repository-name', REPO, '--image-scanning-configuration', 'scanOnPush=true', '--output', 'text');
  // only the last 3 images are kept (each one weighs a few hundred MB)
  const policy = { rules: [{ rulePriority: 1, description: 'keep 3', selection: { tagStatus: 'any', countType: 'imageCountMoreThan', countNumber: 3 }, action: { type: 'expire' } }] };
  aws('ecr', 'put-lifecycle-policy', '--repository-name', REPO, '--lifecycle-policy-text', JSON.stringify(policy), '--output', 'text');
}

// studio/ -> the folder that holds the DreamBIM checkout
const converter = process.env.IFC2IFCX_DIR ?? resolve('..', '..', 'ifc2ifcx');
if (!existsSync(resolve(converter, 'aws', 'Dockerfile'))) {
  throw new Error(`No ifc2ifcx checkout at ${converter}: clone ${'https://github.com/MauryMoreno/ifc2ifcx'} next to DreamBIM or set IFC2IFCX_DIR`);
}
// the image carries the converter, so it is tagged with the converter's commit
const tag = `${execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: converter, encoding: 'utf8' }).trim()}-${Date.now()}`;
const image = `${registry}/${REPO}:${tag}`;
// Lambda needs a single-platform Docker v2 manifest: no provenance attestation
execFileSync('docker', ['build', '--platform', 'linux/amd64', '--provenance=false', '-f', 'aws/Dockerfile', '-t', image, '.'], { cwd: converter, stdio: 'inherit' });
execSync(`aws ecr get-login-password --region ${REGION} | docker login --username AWS --password-stdin ${registry}`, { stdio: ['ignore', 'inherit', 'inherit'] });
execFileSync('docker', ['push', image], { stdio: 'inherit' });

// by digest: CloudFormation only updates the functions when the ImageUri changes
const digest = aws('ecr', 'describe-images', '--repository-name', REPO, '--image-ids', `imageTag=${tag}`, '--query', 'imageDetails[0].imageDigest', '--output', 'text');
const imageUri = `${registry}/${REPO}@${digest}`;
console.log(`Image ${imageUri}`);

execFileSync(
  'aws',
  ['cloudformation', 'deploy', '--template-file', 'deploy/converter.yaml', '--stack-name', STACK, '--capabilities', 'CAPABILITY_IAM', '--no-fail-on-empty-changeset', '--parameter-overrides', `ImageUri=${imageUri}`, '--region', REGION],
  { stdio: 'inherit' },
);

const outputs = Object.fromEntries(
  (JSON.parse(aws('cloudformation', 'describe-stacks', '--stack-name', STACK, '--query', 'Stacks[0].Outputs', '--output', 'json')) as { OutputKey: string; OutputValue: string }[]).map((o) => [o.OutputKey, o.OutputValue]),
);
const { SignUrl: signUrl, ConnectOrigins: origins } = outputs;
if (!signUrl || !origins) throw new Error(`Stack ${STACK} has no SignUrl/ConnectOrigins outputs`);

// the web demo's CSP (connect-src) must allow the service; the other parameters keep their values
execFileSync(
  'aws',
  ['cloudformation', 'deploy', '--template-file', 'deploy/web-demo.yaml', '--stack-name', WEB_STACK, '--no-fail-on-empty-changeset', '--parameter-overrides', `ConverterOrigins=${origins}`, '--region', REGION],
  { stdio: 'inherit' },
);

// npm run dev:web (local) has no converter.json: Import IFC… takes the endpoint from .env.local (not in git)
const envFile = '.env.local';
const kept = existsSync(envFile) ? readFileSync(envFile, 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('VITE_IFC_CONVERTER_URL=')) : [];
writeFileSync(envFile, [...kept, `VITE_IFC_CONVERTER_URL=${signUrl}`, ''].join('\n'));

console.log(`\nConversion service: ${signUrl} (also in .env.local for npm run dev:web)\nNow run npm run deploy:web so the demo publishes converter.json.`);
