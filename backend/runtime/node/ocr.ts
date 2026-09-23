import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ProtocolError } from '../../adapters/ntou/http.ts';
import type { CaptchaSolver } from '../../adapters/ntou/login.ts';

export function localOcr(options: {
  python: string;
  timeoutMs?: number;
  // Tests use a real child with a synthetic protocol, without loading an OCR model.
  launch?: () => ChildProcessWithoutNullStreams;
}) {
  const timeout = options.timeoutMs ?? 20000;
  let child: ChildProcessWithoutNullStreams | undefined;
  let ready: Promise<void> | undefined;
  let closed = false,
    busy = false;
  let pending: { resolve: (value: unknown) => void; reject: () => void } | undefined;
  const children = new Set<ChildProcessWithoutNullStreams>();
  const failure = () => new ProtocolError('CAPTCHA_FAILED');

  function stop() {
    const current = child;
    child = undefined;
    ready = undefined;
    pending?.reject();
    pending = undefined;
    current?.kill('SIGKILL');
  }
  function receive(): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => stop(), timeout);
      pending = {
        resolve(value) {
          clearTimeout(timer);
          resolve(value);
        },
        reject() {
          clearTimeout(timer);
          reject(failure());
        },
      };
    });
  }
  function ensureReady(): Promise<void> {
    if (closed) return Promise.reject(failure());
    if (ready) return ready;
    // Do not inherit application secrets into Python. No shell, no network service.
    const env: NodeJS.ProcessEnv = { PYTHONUNBUFFERED: '1', OMP_NUM_THREADS: '1' };
    for (const name of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'LANG'])
      if (process.env[name]) env[name] = process.env[name];
    const current =
      options.launch?.() ??
      spawn(
        options.python,
        ['-I', '-u', fileURLToPath(new URL('./ocr/worker.py', import.meta.url))],
        {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
          env,
        },
      );
    child = current;
    children.add(current);
    let output = '';
    current.stdout.on('data', (chunk: Buffer) => {
      if (child !== current) return;
      output += chunk.toString('utf8');
      if (Buffer.byteLength(output, 'utf8') > 256) {
        stop();
        return;
      }
      const end = output.indexOf('\n');
      if (end < 0) return;
      const line = output.slice(0, end);
      output = output.slice(end + 1);
      try {
        if (!pending || output.length) {
          stop();
          return;
        }
        const value: unknown = JSON.parse(line);
        const recipient = pending;
        pending = undefined;
        recipient.resolve(value);
      } catch {
        stop();
      }
    });
    // Drain without exposing Python output, including model/library failures.
    current.stderr.resume();
    current.stdin.on('error', () => {
      if (child === current) stop();
    });
    current.on('error', () => {
      if (child === current) stop();
    });
    current.on('close', () => {
      children.delete(current);
      if (child === current) stop();
    });
    ready = receive().then((value) => {
      if (!value || typeof value !== 'object' || !('ready' in value) || value.ready !== true) {
        stop();
        throw failure();
      }
    });
    return ready;
  }
  const solve: CaptchaSolver = async (image, contentType) => {
    if (
      closed ||
      busy ||
      !image.length ||
      image.length > 256 * 1024 ||
      !/^image\/(png|jpeg|gif|bmp|webp)(?:;|$)/i.test(contentType)
    )
      throw failure();
    // One model/job at a time. Saturation fails promptly rather than queuing passwords.
    busy = true;
    try {
      await ensureReady();
      if (closed || !child) throw failure();
      const result = receive();
      child!.stdin.write(JSON.stringify({ image: Buffer.from(image).toString('base64') }) + '\n');
      const value = await result;
      if (
        !value ||
        typeof value !== 'object' ||
        !('code' in value) ||
        typeof value.code !== 'string'
      ) {
        stop();
        throw failure();
      }
      return /^[A-Z0-9]{4}$/.test(value.code) ? value.code : '';
    } finally {
      busy = false;
    }
  };
  return {
    solve,
    check: ensureReady,
    async close() {
      closed = true;
      const exits = [...children].map(
        (process) => new Promise<void>((resolve) => process.once('close', () => resolve())),
      );
      stop();
      for (const process of children) process.kill('SIGKILL');
      await Promise.all(exits);
    },
  };
}
