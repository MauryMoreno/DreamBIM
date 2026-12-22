# Dream BIM web demo (S3 + CloudFront)

A public demo without accounts and without persistence: the built app and an example project are served as static
files; everything else happens in each visitor's browser. What the visitor opens or edits lives only in the memory
of their tab, and "Save" downloads the files to their computer.

## Create the infrastructure (once)

It needs the AWS CLI, authenticated. Region `us-east-1`.

```bash
cd studio
aws cloudformation deploy --template-file deploy/web-demo.yaml --stack-name ifcx-studio-demo \
  --parameter-overrides BudgetEmail=<your-email>     DomainName=dreambim.maudigitalconstructor.com HostedZoneId=Z00026622DQF44R2QP924 --region us-east-1
```

`DomainName` and `HostedZoneId` are optional: with them the stack creates an ACM certificate (validated through DNS
automatically), the CloudFront alias and the A/AAAA records in Route 53. Without them, the demo lives only at
`https://<id>.cloudfront.net/`.

It creates: a private S3 bucket (only CloudFront reads it), a CloudFront distribution with HTTPS and compression, and
an email alert if the monthly spend of **the account** goes over 10 USD (an AWS Budget cannot be limited to one stack).

## Deploy

```bash
cd studio
npm run deploy:web
```

It builds (`vite build --mode web`), copies the project sample to `dist/Snowdon Towers Example/` (the name comes from
`src/platform/sample-root.ts`), uploads to S3 with explicit content type and cache, and clears the cache of
`index.html`, `Snowdon Towers Example/`, `ocr/` and `builtbot/`. At the end it prints the URL (the `SiteUrl` output
of the stack: the own domain if there is one).

- `index.html`: no cache. `assets/` (hashed names): one year. The rest: 5 minutes.
- The `.ifcx` files are uploaded as `application/json`: S3 does not know the extension and CloudFront only compresses
  text types. CloudFront only compresses on the fly files up to 10 MB: a bigger model would be served uncompressed.
- `builtbot/` (the Assistant): its HTML without cache and what is in `builtbot/_next/static/` (hashed) one year.

## The Assistant (BuiltBot) in the demo

The demo carries BuiltBot: the agent runs in the browser and calls the provider (Anthropic, OpenAI or DeepSeek)
directly with the key each user enters; there is no new server and the key does not go through this infrastructure.
The interface is that of `dreambim-chat/frontend` (a private repository), which `npm run deploy:web` builds with `npm run sync-builtbot`.

- The demo only builds it from the **`main`** branch of `dreambim-chat` and with `frontend/` without
  uncommitted changes; otherwise the deploy stops with the reason. It prints the commit (`dreambim-chat <commit>`).
- `DREAMBIM_CHAT_DIR` points to another `dreambim-chat` folder (by default, next to the DreamBIM checkout). Install its
  dependencies once with `pnpm install` in its `frontend/`.
- The conversations and the key live only in each user's browser.

## Import IFC (conversion service)

The browser cannot run IfcOpenShell, so **Import IFC…** (Home and File, and **Open…** with an `.ifc`) sends the file
to its own stack, `deploy/converter.yaml`:

1. `POST` to the `sign` function (Function URL): it returns a presigned S3 POST (`.ifc` only, at most 300 MB) and
   presigned GETs for the status and the result.
2. The browser uploads the `.ifc` straight to S3 (`uploads/<job>/`). Lambda only accepts 6 MB per request.
3. The upload starts the `convert` function: the container image of `aws/Dockerfile` in [ifc2ifcx](https://github.com/MauryMoreno/ifc2ifcx), which runs the same
   converter as the CLI (3 GB memory by default, 15 min timeout). It writes `jobs/<job>/status.json` and the `.ifcx` (gzip),
   and deletes the `.ifc`.
4. The browser reads the status every 3 s, downloads the `.ifcx`, keeps it next to the `.ifc` in the tab's memory
   (`/local/`) and opens it. "Save" downloads it.

The bucket deletes every file after one day. A failed conversion is not retried; the status gives the reason.

```bash
cd studio
npm run deploy:converter   # needs Docker running: image -> ECR -> stack ifcx-converter -> CSP of the web stack
npm run deploy:web         # publishes converter.json with the endpoint
```

- `deploy:converter` builds the image from a checkout of [ifc2ifcx](https://github.com/MauryMoreno/ifc2ifcx)
  next to DreamBIM (`../ifc2ifcx`) or from the folder in `IFC2IFCX_DIR`, and tags it with that checkout's commit.
- `deploy:converter` creates the ECR repository `ifcx-converter` the first time (it keeps the last 3 images),
  deploys the stack with the image by digest and passes its `ConnectOrigins` output to `web-demo.yaml`
  (`ConverterOrigins`, added to `connect-src`).
- `deploy:web` writes `dist/converter.json` from the `SignUrl` output. Without the stack the demo still deploys and
  Import IFC… says the service is not available.
- Parameters of `converter.yaml`: `MemoryMB` (default 3008, the most a new account allows; with a quota increase from AWS, up to 10240 for big models),
  `MaxUploadMB` (300), `ConvertConcurrency` (0 = not reserved: an account with 10 concurrent executions cannot
  reserve any), `MaxJobsPerDay` (200) and `SiteOrigins` (CORS: the domain and the local dev/preview servers).
- The endpoint has no accounts: anyone can convert, and CORS does not stop a script. `MaxJobsPerDay` is the hard cap:
  past it the endpoint answers 429 until the lifecycle rule clears the jobs of the day (worst case about 9 USD a day
  at the defaults). A presigned POST converts once: uploading again with it is ignored. The 10 USD alert only warns.
  A conversion costs about 0.01–0.05 USD.
- Logs: CloudWatch `/aws/lambda/ifcx-converter-convert` and `-sign`, 14 days.

To try it locally against the deployed service, run `npm run dev:web` (the web mode on port 1420). Import IFC… only
exists in the web mode: `npm run dev` and the desktop app do not connect to the internet, so there it shows
"Coming soon". The dev server has no `converter.json`; it takes the endpoint from `VITE_IFC_CONVERTER_URL` in
`studio/.env.local` (not in git), which `npm run deploy:converter` writes. Ports 1420 and 4173 (`vite preview`) are
in the CORS list.

To delete it: `aws cloudformation delete-stack --stack-name ifcx-converter` (empty the `ifcx-converter-jobs-<account>`
bucket first) and `aws ecr delete-repository --repository-name ifcx-converter --force`.

## The Revit add-in

The "Revit add-in…" button of Home downloads a zip with the add-in that exports `.ifcx` from Revit 2026.
It is built in the `revit-ifc` fork:

```bash
cd ..\revit-ifc
powershell -ExecutionPolicy Bypass -File Install\package-zip.ps1
```

It leaves `Install\out\IFCx-Revit-2026-<version>.zip` and its `-src.zip` (source code, LGPL). `npm run deploy:web`
runs `npm run addin:web`, which copies to `dist/descargas/` the most recent zip **that has its sources** and writes
`addin.json`; Home reads it from there.

- `IFCX_ADDIN_ZIP`: path to another zip to take the download from (by default, `..\revit-ifc\Install\out\`).
- Without a zip, or without its sources, the deploy goes on, warns in the console and the demo shows no button.
- The zips do not go into git: `dist/` is ignored here and `Install/out/` in the fork.
- The cache of `descargas/` is also cleared when deploying.

## Which models are published

Edit `deploy/sample.json` (`models`, relative to `source`). All the files they import are also copied (even if they are
in folders that are not listed, such as `02_COMPARTIDO/`) and their sibling schedule and cost files.
`npm run sample:web` warns if an imported file is missing and if a model exceeds `maxModelMB`.

The web library shows **all the folders** of `source`, also the empty ones (`03_PUBLISHED`, `04_ARCHIVE`…), as in the
example project; hidden ones (`.builtbot`) and those of `skipFolders` are not shown. The folders of `fullFolders`
(today `library`) are published whole, except `.antes-de-*` copies and `.py` scripts.

## Render (BytePlus)

The Render button (View tab) sends the current view and a prompt to Seedream on BytePlus ModelArk, with a key that
each visitor types in the panel. BytePlus answers the CORS preflight without `Authorization` in
`Access-Control-Allow-Headers`, so a browser cannot call it directly. The distribution forwards `api/v3/*` as is to
`ark.ap-southeast.bytepluses.com` (no cache, `Authorization` and `Content-Type` forwarded). It is the same path
BytePlus uses, so the page calls `/api/v3/images/generations` on its own origin and the CSP does not change. In
`npm run dev:web`, the Vite proxy does the same. The desktop app calls BytePlus with the Tauri HTTP plugin.

> **Warning: demo only, not for production.** The BytePlus key is stored in the visitor's browser (`localStorage`)
> and passes through this distribution on its way to BytePlus. Anyone with access to that browser can read it, and the
> passthrough does not check who calls it. Each visitor pays for their own renders with their own key.

CloudFront waits at most 60 s for BytePlus (`OriginReadTimeout`). If Seedream takes longer, the request fails with a
504; AWS can raise that limit through a quota request.

## Security headers

`web-demo.yaml` attaches two CloudFront response-headers policies:

- `AppHeaders` (default behavior): a strict Content Security Policy with no inline scripts, where the only external
  connections allowed are the three AI providers (`api.anthropic.com`, `api.deepseek.com`, `api.openai.com`), plus
  HSTS, `nosniff`, `Referrer-Policy: no-referrer` and `X-Frame-Options: SAMEORIGIN`.
- `BuiltBotHeaders` (only the `builtbot/*` behavior): the same policy, but `script-src` also allows `'unsafe-inline'`,
  because the Next.js static build of BuiltBot embeds inline scripts and their content changes on every build.

To tighten the BuiltBot policy, replace `'unsafe-inline'` with the `sha256-` hashes of the inline scripts of
`dist/builtbot/index.html` and regenerate them on every `npm run sync-builtbot`.

The theme script of the app lives in `public/theme-boot.js` for the same reason: `index.html` has no inline script.
The desktop app sets its own policy in `src-tauri/tauri.conf.json` (`csp` and `devCsp`).

## Try it locally

```bash
npm run build:web && npm run sample:web && npx vite preview --mode web
```

## Delete everything

```bash
aws s3 rm s3://<BucketName> --recursive --region us-east-1
aws cloudformation delete-stack --stack-name ifcx-studio-demo --region us-east-1
```

(`BucketName` is in the outputs of the stack: `aws cloudformation describe-stacks --stack-name ifcx-studio-demo`.)
