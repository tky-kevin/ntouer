import { load } from 'cheerio';
import { AisSession, aisUrl, ProtocolError, type AisPage } from './http.ts';
import { formFields, requireAuthenticated } from './forms.ts';

export async function openMenu(session: AisSession, titles: string[]): Promise<AisPage> {
  const page = await session.page('/MenuTree.aspx');
  requireAuthenticated(page);
  let $ = load(page.html);
  const fields = formFields(page.html, true);
  let last = Number(/\.lastIndex\s*=\s*(\d+)/.exec(page.html)?.[1]);
  if (!Number.isFinite(last)) throw new ProtocolError('MENU_CHANGED');
  for (const title of titles) {
    const link = $('a[title]')
      .toArray()
      .find((e) => $(e).attr('title') === title);
    const href = link ? $(link).attr('href') : undefined;
    if (!href) throw new ProtocolError('MENU_CHANGED');
    if (!href.startsWith('javascript:TreeView_PopulateNode')) {
      let target = await session.page(aisUrl(href, page.url).href);
      requireAuthenticated(target);
      const redirect = /top\.mainFrame\.location\.href\s*=\s*['"]([^'"]+)/.exec(target.html)?.[1];
      if (redirect) target = await session.page(aisUrl(redirect, target.url).href);
      requireAuthenticated(target);
      return target;
    }
    const index = /TreeView_PopulateNode\([^,]+,(\d+),/.exec(href)?.[1];
    const args = /,'([^']*)','(NTOU[^']*)','([tf])','([^']*)','([tf]+)'\)$/.exec(href);
    if (!index || !args) throw new ProtocolError('MENU_CALLBACK_CHANGED');
    const [, text, path, bound, dataPath, parents] = args;
    fields.set('__CALLBACKID', 'Menu_TreeView');
    fields.set(
      '__CALLBACKPARAM',
      `${index}|${last}|${bound}f${parents}|${text.length}|${text}${dataPath.length}|${dataPath}${path.replaceAll('\\\\', '\\')}`,
    );
    let result = (await session.page(page.url, fields)).html;
    if (result.startsWith('s')) result = result.slice(1);
    else {
      const separator = result.indexOf('|'),
        length = Number(result.slice(0, separator));
      if (separator < 0 || !Number.isInteger(length) || length < 0)
        throw new ProtocolError('MENU_CALLBACK_CHANGED');
      const rest = result.slice(separator + 1);
      if (length) fields.set('__EVENTVALIDATION', rest.slice(0, length));
      result = rest.slice(length);
    }
    const match = /^(\d+)\|([^|]*)\|([\s\S]*)$/.exec(result);
    if (!match) throw new ProtocolError('MENU_CALLBACK_CHANGED');
    last = Number(match[1]);
    const state = ((fields.get('Menu_TreeView_ExpandState') || '') + match[2]).split('');
    state[Number(index)] = 'e';
    fields.set('Menu_TreeView_ExpandState', state.join(''));
    fields.set(
      'Menu_TreeView_PopulateLog',
      (fields.get('Menu_TreeView_PopulateLog') || '') + index + ',',
    );
    $ = load(match[3]);
  }
  throw new ProtocolError('MENU_LEAF_MISSING');
}
