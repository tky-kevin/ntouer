import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { AisSession } from '../backend/adapters/ntou/http.ts';

// Install only inside the isolated benchmark process. Unknown traffic fails closed.
export function syntheticSchool({ images, delayMs }) {
  const fixture = (name) =>
    readFileSync(new URL(`../backend/fixtures/${name}.html`, import.meta.url), 'utf8');
  const login = fixture('ntou-login'),
    timetable = fixture('ntou-timetable');
  const terms = fixture('ntou-timetable-terms'),
    grades = fixture('ntou-grades');
  const calendars = new Map([
    ['https://academic.ntou.edu.tw/p/412-1005-834.php?Lang=zh-tw', fixture('ntou-calendar-index')],
    [
      'https://academic.ntou.edu.tw/p/405-1005-123146,c834.php?Lang=zh-tw',
      fixture('ntou-calendar'),
    ],
    [
      'https://academic.ntou.edu.tw/p/405-1005-112034,c834.php?Lang=zh-tw',
      fixture('ntou-calendar-114'),
    ],
  ]);
  const pending = new WeakMap();
  const originalPage = AisSession.prototype.page,
    originalRequest = AisSession.prototype.request;
  let imageIndex = 0,
    pages = 0,
    calendarRequests = 0;
  AisSession.prototype.request = async function () {
    await delay(delayMs);
    const image = images[imageIndex++ % images.length];
    pending.set(this, image.expected);
    return { url: 'https://ais.ntou.edu.tw/captcha', bytes: image.bytes, type: 'image/png' };
  };
  AisSession.prototype.page = async function (path, fields) {
    pages++;
    await delay(delayMs);
    const url = new URL(path, 'https://ais.ntou.edu.tw');
    let html;
    if (url.pathname === '/DefaultQ.aspx') html = "location.href='Default.aspx';";
    else if (url.pathname === '/MainFrame.aspx') html = '<iframe src="MenuTree.aspx"></iframe>';
    else if (url.pathname === '/Default.aspx') {
      if (!fields) html = login;
      else if (fields.get('M_PW2') !== pending.get(this))
        html = '<script>alert("驗證碼錯誤");</script>';
      else {
        await this.jar.setCookie(
          `synthetic=${fields.get('M_PORTAL_LOGIN_ACNT')}; Path=/; Secure`,
          url.href,
        );
        html = '<script>doLogin();</script>';
      }
    } else if (url.pathname === '/MenuTree.aspx')
      html =
        '<form></form><script>tree.lastIndex=0</script><a title="教務系統" href="/query.aspx">Query</a>';
    else if (url.pathname === '/query.aspx' || url.pathname === '/detail.aspx') {
      const username = (await this.jar.getCookies(url.href)).find(
        (c) => c.key === 'synthetic',
      )?.value;
      if (!username) throw Error('Synthetic identity missing');
      if (fields?.get('QUERY_TYPE'))
        html = `<table id="DataGrid"><tr><td onclick="doEdit1_2(this, 'STNO|${username}')"></td></tr></table><script>viewpage='/detail.aspx'</script>`;
      if (fields?.get('Mode') === 'DETAIL')
        html = `<form><input name="STNO" value="${username}"><span id="M_STNO">${username}</span><a id="ReQuery">Query</a></form>`;
      else if (fields?.get('__EVENTTARGET') === 'ReQuery')
        html = grades.replaceAll('SYNTHETIC', username);
      else if (fields?.has('QUERY_BTN3')) html = timetable;
      else if (fields?.has('QUERY_BTN1') && !fields?.has('QUERY_TYPE'))
        html =
          `<form><input name="Q_AYEAR" value="${fields.get('Q_AYEAR')}"><input name="Q_SMS" value="${fields.get('Q_SMS')}"></form>` +
          timetable;
      else if (!fields) html = terms;
    }
    if (!html) throw Error('Unexpected synthetic school route');
    return { url: url.href, html };
  };
  return {
    async calendar(url) {
      if (!calendars.has(url)) throw Error('External traffic forbidden');
      calendarRequests++;
      await delay(delayMs);
      return new Response(calendars.get(url), { headers: { 'Content-Type': 'text/html' } });
    },
    stats: () => ({ pages, calendarRequests, captchaImages: imageIndex }),
    close() {
      AisSession.prototype.page = originalPage;
      AisSession.prototype.request = originalRequest;
    },
  };
}
