import { load } from 'cheerio';
import { AisSession, ProtocolError, type AisPage } from './http.ts';
import { loginForm, requireAuthenticated } from './forms.ts';

export type CaptchaSolver = (image: Uint8Array, contentType: string) => Promise<string>;
function scriptContents(html: string): string {
  return [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1])
    .join('\n');
}

export async function login(
  session: AisSession,
  username: string,
  password: string,
  solve: CaptchaSolver,
): Promise<AisPage> {
  async function enterQueue() {
    const queue = await session.page('/DefaultQ.aspx');
    if (!/location\.href\s*=\s*['"]Default.aspx/i.test(queue.html))
      throw new ProtocolError('UPSTREAM_QUEUE');
  }
  await enterQueue();
  let submitted = false,
    restarted = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const page = await session.page('/Default.aspx');
    const form = loginForm(page);
    let image: Awaited<ReturnType<AisSession['request']>>;
    try {
      image = await session.request(form.captcha);
    } catch (error) {
      // A missing temporary image occurs before credentials are submitted.
      // Regenerate the form AND image together; never reuse stale hidden state.
      if (!(error instanceof ProtocolError) || error.code !== 'UPSTREAM_HTTP_404') throw error;
      console.warn(JSON.stringify({ event: 'captcha_image_unavailable', attempt: attempt + 1 }));
      if (attempt === 2) throw new ProtocolError('CAPTCHA_IMAGE_UNAVAILABLE');
      await new Promise((resolve) => setTimeout(resolve, 250));
      // A stale unauthenticated session/affinity must not pin all retries to the same state.
      // Restart the normal queue handshake once, only before any credential POST.
      if (!submitted && !restarted) {
        restarted = true;
        await session.jar.removeAllCookies();
        await enterQueue();
      }
      continue;
    }
    if (!image.type.startsWith('image/') || image.bytes.length > 256 * 1024)
      throw new ProtocolError('CAPTCHA_CHANGED');
    const code = (await solve(image.bytes, image.type)).trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) continue;
    form.fields.set('M_PORTAL_LOGIN_ACNT', username.toUpperCase());
    form.fields.set('LoginPWD', password);
    form.fields.set('M_PW2', code);
    form.fields.set('LGOIN_BTN', '登入/Login');
    submitted = true;
    const result = await session.page(form.action, form.fields);
    const scripts = scriptContents(result.html);
    if (
      /(?:location\.href\s*=\s*['"]MainFrame\.aspx['"]|(?:^|[;}>])\s*doLogin\(\)\s*;)/im.test(
        scripts,
      )
    ) {
      const main = await session.page('/MainFrame.aspx');
      const $ = load(main.html);
      requireAuthenticated(main, $);
      if (!$('frame[src],iframe[src]').length) throw new ProtocolError('LOGIN_NOT_CONFIRMED');
      return main;
    }
    // Only explicit server captcha failure permits another credential POST.
    if (/(?:alert|showMessage)\(\s*['"][^'"]*驗證碼/.test(scripts)) continue;
    throw new ProtocolError('LOGIN_REJECTED');
  }
  throw new ProtocolError('CAPTCHA_FAILED');
}
