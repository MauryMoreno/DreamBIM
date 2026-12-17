// IFC -> IFCX on the web demo: the browser cannot run IfcOpenShell, so the conversion goes to the AWS service of
// studio/deploy/converter.yaml. The .ifc goes straight to S3 with a presigned POST (Lambda only accepts 6 MB per
// request), a Lambda converts it and the browser polls the job status until the .ifcx is ready.

/** What `converter.json` (written by npm run deploy:web from the converter stack) says. */
export interface ConverterInfo {
  signUrl: string;
}

/** Answer of the sign function (aws/handler.py of the ifc2ifcx repository). */
interface Job {
  job: string;
  name: string;
  upload: { url: string; fields: Record<string, string> };
  status: string;
  result: string;
}

/** Content of jobs/<job>/status.json. */
export interface JobStatus {
  state: 'converting' | 'done' | 'error';
  message?: string;
  entities?: number;
  nodes?: number;
  warnings?: string[];
  warningCount?: number;
  seconds?: number;
}

export type ConvertStage =
  | { stage: 'upload'; loaded: number; total: number }
  | { stage: 'queued' }
  | { stage: 'converting'; elapsed: number }
  | { stage: 'download' };

export interface ConvertDeps {
  fetch: typeof fetch;
  /** Multipart POST with upload progress (fetch has none). Rejects on a network error or a non-2xx answer. */
  upload(url: string, form: FormData, onProgress: (loaded: number, total: number) => void): Promise<void>;
  sleep(ms: number): Promise<void>;
  now(): number;
}

export interface ConvertResult {
  /** Name of the .ifcx (the .ifc name with the extension changed, made safe by the service). */
  name: string;
  text: string;
  status: JobStatus;
}

/** Seconds between two reads of the status. */
const POLL_MS = 3000;
/** Longest wait: Lambda stops at 15 min, plus the time in the queue and the upload of the result. */
export const MAX_WAIT_MS = 25 * 60 * 1000;

const isSignUrl = (url: unknown): url is string => typeof url === 'string' && /^https:\/\/[^/\s]+\//.test(url);

/**
 * Reads <base>converter.json (published by npm run deploy:web). Without it (the local dev server answers its
 * index.html) it uses `fallback`: VITE_IFC_CONVERTER_URL from .env.local, which npm run deploy:converter writes.
 * Any failure (network, 404, HTML, invalid JSON, a URL that is not https) gives null.
 */
export async function loadConverter(base: string, fetchFn: typeof fetch = fetch, fallback?: string): Promise<ConverterInfo | null> {
  return (await readConverterJson(base, fetchFn)) ?? (isSignUrl(fallback) ? { signUrl: fallback } : null);
}

async function readConverterJson(base: string, fetchFn: typeof fetch): Promise<ConverterInfo | null> {
  try {
    const dir = base.endsWith('/') ? base : `${base}/`;
    const res = await fetchFn(`${dir}converter.json`, { cache: 'no-cache' });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown> | null;
    const url = data && typeof data === 'object' ? data.signUrl : null;
    if (!isSignUrl(url)) return null;
    return { signUrl: url };
  } catch {
    return null;
  }
}

/** POST with XMLHttpRequest, the only browser API that reports upload progress. */
export function xhrUpload(url: string, form: FormData, onProgress: (loaded: number, total: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) onProgress(e.loaded, e.total);
    });
    xhr.addEventListener('load', () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`The upload failed (${xhr.status})`))));
    xhr.addEventListener('error', () => reject(new Error('The upload failed (network error)')));
    xhr.addEventListener('abort', () => reject(new Error('The upload was cancelled')));
    xhr.send(form);
  });
}

const defaultDeps = (): ConvertDeps => ({
  fetch: (...a) => fetch(...a),
  upload: xhrUpload,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
});

async function errorOf(res: Response, fallback: string): Promise<Error> {
  try {
    const body = (await res.json()) as { error?: unknown };
    if (typeof body.error === 'string' && body.error) return new Error(body.error);
  } catch {
    /* no JSON body */
  }
  return new Error(`${fallback} (${res.status})`);
}

/** Converts an .ifc with the web service. `onStage` reports each step (for the loading notice). */
export async function convertIfc(
  svc: ConverterInfo,
  file: { name: string; bytes: Uint8Array },
  onStage: (s: ConvertStage) => void = () => {},
  deps: Partial<ConvertDeps> = {},
): Promise<ConvertResult> {
  const d = { ...defaultDeps(), ...deps };

  const signed = await d.fetch(svc.signUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: file.name, size: file.bytes.byteLength }),
  });
  if (!signed.ok) throw await errorOf(signed, 'The conversion service did not answer');
  const job = (await signed.json()) as Job;

  const form = new FormData();
  for (const [k, v] of Object.entries(job.upload.fields)) form.append(k, v);
  // the file goes last: S3 ignores the fields that come after it
  form.append('file', new Blob([file.bytes as BlobPart], { type: 'application/octet-stream' }), file.name);
  onStage({ stage: 'upload', loaded: 0, total: file.bytes.byteLength });
  await d.upload(job.upload.url, form, (loaded, total) => onStage({ stage: 'upload', loaded, total }));

  const start = d.now();
  let status: JobStatus | null = null;
  onStage({ stage: 'queued' });
  for (;;) {
    if (d.now() - start > MAX_WAIT_MS) throw new Error('The conversion took too long');
    const res = await d.fetch(job.status, { cache: 'no-store' });
    if (res.ok) {
      status = (await res.json()) as JobStatus;
      if (status.state === 'done') break;
      if (status.state === 'error') throw new Error(status.message || 'The conversion failed');
      onStage({ stage: 'converting', elapsed: d.now() - start });
    } else if (res.status !== 404) {
      throw new Error(`Could not read the conversion status (${res.status})`);
    }
    await d.sleep(POLL_MS);
  }

  onStage({ stage: 'download' });
  const out = await d.fetch(job.result, { cache: 'no-store' });
  if (!out.ok) throw new Error(`Could not download the converted model (${out.status})`);
  return { name: job.name, text: await out.text(), status };
}

/** Text of the loading notice for each step. */
export function stageText(name: string, s: ConvertStage): string {
  switch (s.stage) {
    case 'upload': {
      const pct = s.total > 0 ? Math.min(100, Math.round((s.loaded / s.total) * 100)) : 0;
      return `Uploading ${name}… ${pct}%`;
    }
    case 'queued':
      return `Waiting for the converter…`;
    case 'converting': {
      const sec = Math.floor(s.elapsed / 1000);
      return `Converting ${name} to IFCX… ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    }
    case 'download':
      return `Downloading ${name.replace(/\.ifc$/i, '.ifcx')}…`;
  }
}

/** Where the .ifcx of an .ifc goes: next to it, with the same name. */
export const ifcxPathOf = (ifcPath: string): string => ifcPath.replace(/\.ifc$/i, '') + '.ifcx';
