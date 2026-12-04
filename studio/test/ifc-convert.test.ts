import { describe, expect, it, vi } from 'vitest';
import { convertIfc, ifcxPathOf, loadConverter, MAX_WAIT_MS, stageText, type ConvertStage } from '../src/platform/ifc-convert';

const SIGN = 'https://abc.lambda-url.us-east-1.on.aws/';
const job = {
  job: 'j1',
  name: 'house.ifcx',
  upload: { url: 'https://bucket.s3.us-east-1.amazonaws.com/', fields: { key: 'uploads/j1/house.ifc', policy: 'p' } },
  status: 'https://bucket.s3.us-east-1.amazonaws.com/jobs/j1/status.json?sig',
  result: 'https://bucket.s3.us-east-1.amazonaws.com/jobs/j1/house.ifcx?sig',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Fake service: the sign answer, then the status reads in order, then the result. */
function service(statuses: Response[], result = new Response('{"header":{}}')) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, init });
    if (u === SIGN) return json(job);
    if (u === job.status) return statuses.shift() ?? json({ state: 'converting' });
    if (u === job.result) return result;
    return new Response('', { status: 500 });
  }) as unknown as typeof globalThis.fetch;
  const forms: FormData[] = [];
  const upload = vi.fn(async (_url: string, form: FormData, onProgress: (l: number, t: number) => void) => {
    forms.push(form);
    onProgress(5, 10);
  });
  let t = 0;
  const deps = { fetch, upload, sleep: async () => void (t += 3000), now: () => t };
  return { deps, calls, forms, upload };
}

const file = { name: 'house.ifc', bytes: new Uint8Array([1, 2, 3]) };

describe('IFC conversion web service', () => {
  it('signs, uploads to S3, waits for the status and downloads the .ifcx', async () => {
    const s = service([new Response('', { status: 404 }), json({ state: 'converting' }), json({ state: 'done', entities: 7, warningCount: 0 })]);
    const stages: ConvertStage[] = [];
    const r = await convertIfc({ signUrl: SIGN }, file, (st) => stages.push(st), s.deps);

    expect(r).toEqual({ name: 'house.ifcx', text: '{"header":{}}', status: { state: 'done', entities: 7, warningCount: 0 } });
    expect(JSON.parse(String(s.calls[0].init?.body))).toEqual({ name: 'house.ifc', size: 3 });
    expect(s.upload).toHaveBeenCalledWith(job.upload.url, expect.any(FormData), expect.any(Function));
    // the S3 policy fields go first and the file last
    expect([...s.forms[0].keys()]).toEqual(['key', 'policy', 'file']);
    expect(stages.map((x) => x.stage)).toEqual(['upload', 'upload', 'queued', 'converting', 'download']);
  });

  it('an error status rejects with its message', async () => {
    const s = service([json({ state: 'error', message: 'The file is not a valid IFC (STEP) file' })]);
    await expect(convertIfc({ signUrl: SIGN }, file, undefined, s.deps)).rejects.toThrow('not a valid IFC');
  });

  it('the reason of a refused sign request reaches the visitor', async () => {
    const fetch = (async () => json({ error: 'The file is larger than 300 MB' }, 413)) as unknown as typeof globalThis.fetch;
    await expect(convertIfc({ signUrl: SIGN }, file, undefined, { fetch })).rejects.toThrow('larger than 300 MB');
  });

  it('it gives up after the longest wait', async () => {
    const s = service([]);
    const sleep = vi.fn(async () => {});
    let t = 0;
    const now = () => (t += MAX_WAIT_MS / 3);
    await expect(convertIfc({ signUrl: SIGN }, file, undefined, { ...s.deps, sleep, now })).rejects.toThrow('too long');
  });

  it('a failed download of the result rejects', async () => {
    const s = service([json({ state: 'done' })], new Response('', { status: 403 }));
    await expect(convertIfc({ signUrl: SIGN }, file, undefined, s.deps)).rejects.toThrow('(403)');
  });
});

describe('converter.json', () => {
  const res = (body: string, status = 200) => (async () => new Response(body, { status })) as unknown as typeof fetch;
  it('reads the endpoint', async () => expect(await loadConverter('/', res(JSON.stringify({ signUrl: SIGN })))).toEqual({ signUrl: SIGN }));
  it('without converter.json (the dev server answers its index.html) it uses the .env.local endpoint', async () => {
    expect(await loadConverter('/', res('<!doctype html>'), SIGN)).toEqual({ signUrl: SIGN });
    expect(await loadConverter('/', res('<!doctype html>'), 'http://x/')).toBeNull();
  });
  it('404, HTML or a URL that is not https gives null', async () => {
    expect(await loadConverter('/', res('', 404))).toBeNull();
    expect(await loadConverter('/', res('<!doctype html>'))).toBeNull();
    expect(await loadConverter('/', res(JSON.stringify({ signUrl: 'http://x/' })))).toBeNull();
  });
});

describe('texts and paths', () => {
  it('the notice shows the progress of each step', () => {
    expect(stageText('a.ifc', { stage: 'upload', loaded: 1, total: 4 })).toBe('Uploading a.ifc… 25%');
    expect(stageText('a.ifc', { stage: 'converting', elapsed: 75_000 })).toBe('Converting a.ifc to IFCX… 1:15');
    expect(stageText('a.IFC', { stage: 'download' })).toBe('Downloading a.ifcx…');
  });
  it('the .ifcx goes next to the .ifc', () => {
    expect(ifcxPathOf('/local/My House.IFC')).toBe('/local/My House.ifcx');
  });
});
