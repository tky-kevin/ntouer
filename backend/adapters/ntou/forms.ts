import { load, type CheerioAPI } from 'cheerio';
import { aisUrl, ProtocolError, type AisPage } from './http.ts';

// parse5 (Cheerio default) matches browsers: the FIRST duplicate attribute wins.
export function formFields(html: string, hiddenOnly = false): URLSearchParams {
  return fieldsFromForm(load(html), hiddenOnly);
}
function fieldsFromForm(
  $: CheerioAPI,
  hiddenOnly: boolean,
  form: ReturnType<CheerioAPI> = $('form').first(),
): URLSearchParams {
  if (!form.length) throw new ProtocolError('FORM_CHANGED');
  const fields = new URLSearchParams();
  for (const element of form.find('input[name],select[name],textarea[name]').toArray()) {
    const control = $(element),
      kind = (control.attr('type') || 'text').toLowerCase();
    if (
      control.is('[disabled]') ||
      /^(submit|button|image|reset|file)$/.test(kind) ||
      (hiddenOnly && kind !== 'hidden')
    )
      continue;
    if (/^(checkbox|radio)$/.test(kind) && !control.is('[checked]')) continue;
    const value = control.val();
    fields.set(control.attr('name')!, Array.isArray(value) ? value[0] || '' : value || '');
  }
  return fields;
}
export function loginForm(page: AisPage) {
  const $ = load(page.html);
  const account = $('input[name=M_PORTAL_LOGIN_ACNT]');
  const form = account.closest('form');
  const captcha = $('#importantImg').attr('src');
  if (
    !account.length ||
    !form.length ||
    !captcha ||
    !form.find('input[name=LoginPWD]').length ||
    !form.find('input[name=M_PW2]').length
  )
    throw new ProtocolError('LOGIN_FORM_CHANGED');
  return {
    fields: fieldsFromForm($, true, form),
    action: aisUrl(form.attr('action') || '', page.url).href,
    captcha: aisUrl(captcha, page.url).href,
  };
}
export function requireAuthenticated(page: AisPage, $ = load(page.html)) {
  // AIS also returns HTTP 200 with a script-only timeout page, not a login form.
  const expiredScript = $('script')
    .toArray()
    .some((element) => {
      const script = $(element).html() || '';
      return (
        /alert\(\s*['"][^'"]*使用時間逾時[^'"]*自動登出/.test(script) &&
        /top\.location\.href\s*=\s*['"]\/?logout\.aspx['"]/i.test(script)
      );
    });
  if (
    expiredScript ||
    $('#LoginPWD').length ||
    /(?:Default(?:Q)?|logout)\.aspx$/i.test(new URL(page.url).pathname)
  )
    throw new ProtocolError('SESSION_EXPIRED');
}
