import { localOcr } from './ocr.ts';
import { ProtocolError } from '../../adapters/ntou/http.ts';
import type { CaptchaSolver } from '../../adapters/ntou/login.ts';

// Each slot owns one model and one image. Never queue credentials or unbounded work.
export function localOcrPool(options: {
  python: string;
  workers: number;
  create?: () => ReturnType<typeof localOcr>;
}) {
  if (!Number.isInteger(options.workers) || options.workers < 1 || options.workers > 8)
    throw Error('INVALID_OCR_WORKERS');
  const slots = Array.from({ length: options.workers }, () => ({
    worker: options.create?.() ?? localOcr({ python: options.python }),
    busy: false,
  }));
  let closed = false;
  async function close() {
    closed = true;
    await Promise.all(slots.map(({ worker }) => worker.close()));
  }
  const solve: CaptchaSolver = async (image, contentType) => {
    if (closed) throw new ProtocolError('CAPTCHA_FAILED');
    const slot = slots.find((candidate) => !candidate.busy);
    if (!slot) throw new ProtocolError('SERVICE_BUSY');
    slot.busy = true;
    try {
      return await slot.worker.solve(image, contentType);
    } finally {
      slot.busy = false;
    }
  };
  return {
    solve,
    async check() {
      if (closed) throw new ProtocolError('CAPTCHA_FAILED');
      try {
        await Promise.all(slots.map(({ worker }) => worker.check()));
      } catch (error) {
        await close();
        throw error;
      }
    },
    close,
  };
}
