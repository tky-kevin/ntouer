import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { AisSession, aisUrl, readLimited, ProtocolError } from './http.ts';
import { login } from './login.ts';
import { formFields, loginForm, requireAuthenticated } from './forms.ts';
import { parseCourseList, parseGrades, parseSchedule } from './academic.ts';
import { CookieJar } from 'tough-cookie';
import { seal, unseal, hash, readToken } from '../../auth/session.ts';

const fixture = readFileSync(new URL('../../fixtures/ntou-login.html', import.meta.url), 'utf8');
const html = (value: string) =>
  new Response(value, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
test('transient GET failure retries once with same cookies; POST and denials never retry', async () => {
  let calls = 0;
  const session = new AisSession(async (_url, init) => {
    calls++;
    if (calls === 1)
      return new Response('temporary', {
        status: 503,
        headers: { 'Set-Cookie': 'retry=synthetic; Path=/; Secure' },
      });
    assert.match(new Headers(init?.headers).get('Cookie') || '', /retry=synthetic/);
    return html('recovered');
  });
  assert.equal((await session.page('/DefaultQ.aspx')).html, 'recovered');
  assert.equal(calls, 2);
  for (const [status, fields, expected] of [
    [503, undefined, 2],
    [503, new URLSearchParams({ password: 'synthetic' }), 1],
    [429, undefined, 1],
    [403, undefined, 1],
  ] as const) {
    let attempts = 0;
    const failing = new AisSession(async () => {
      attempts++;
      return new Response('failure', { status });
    });
    await assert.rejects(
      failing.page('/Default.aspx', fields),
      new RegExp(`UPSTREAM_HTTP_${status}`),
    );
    assert.equal(attempts, expected);
  }
});
test('login performs queue handshake and submits fresh hidden state, canonical names and cookies', async () => {
  const calls: string[] = [];
  const session = new AisSession(async (url, init) => {
    const path = new URL(String(url)).pathname;
    calls.push(path);
    if (path === '/DefaultQ.aspx') {
      const response = html("location.href='Default.aspx';");
      response.headers.append('Set-Cookie', 'session=synthetic; Path=/; Secure');
      return response;
    }
    assert.match(new Headers(init?.headers).get('Cookie') || '', /session=synthetic/);
    if (path === '/Default.aspx' && init?.method === 'GET') return html(fixture);
    if (path.includes('Captcha'))
      return new Response('fake-png', { headers: { 'Content-Type': 'image/png' } });
    if (init?.method === 'POST') {
      const fields = new URLSearchParams(String(init.body));
      assert.equal(fields.get('M_PORTAL_LOGIN_ACNT'), 'STUDENT');
      assert.equal(fields.get('LoginPWD'), 'synthetic-password');
      assert.equal(fields.get('M_PW2'), 'AB12');
      assert.equal(fields.get('__VIEWSTATE'), 'synthetic-state');
      assert.equal(fields.has('Account Text'), false);
      return html("<script>location.href='MainFrame.aspx';</script>");
    }
    return html('<frameset><frame src="MenuTree.aspx"></frameset>');
  });
  await login(session, 'student', 'synthetic-password', async () => 'ab12');
  assert.equal(calls[0], '/DefaultQ.aspx');
  assert.equal(calls.at(-1), '/MainFrame.aspx');
});
test('function declarations never count as success and unknown failures do not retry passwords', async () => {
  let posts = 0;
  const session = new AisSession(async (url, init) => {
    if (String(url).includes('DefaultQ')) return html("location.href='Default.aspx';");
    if (String(url).includes('Captcha'))
      return new Response('image', { headers: { 'Content-Type': 'image/png' } });
    if (init?.method === 'POST') {
      posts++;
      return html('<script>function doLogin() {}</script>');
    }
    return html(fixture);
  });
  await assert.rejects(
    login(session, 'student', 'wrong', async () => 'AB12'),
    /LOGIN_REJECTED/,
  );
  assert.equal(posts, 1);
});
test('queue, foreign redirects and oversized bodies stop safely', async () => {
  await assert.rejects(
    login(new AisSession(async () => html('waiting')), 'student', 'secret', async () => 'AB12'),
    /UPSTREAM_QUEUE/,
  );
  assert.throws(() => aisUrl('https://ais.ntou.edu.tw.evil.example/'), /UPSTREAM_URL_REJECTED/);
  assert.throws(() => aisUrl('https://user:password@ais.ntou.edu.tw/'), /UPSTREAM_URL_REJECTED/);
  await assert.rejects(
    new AisSession(
      async () =>
        new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } }),
    ).page('/DefaultQ.aspx'),
    /UPSTREAM_URL_REJECTED/,
  );
  await assert.rejects(
    readLimited(new Response('12345'), 4),
    (error: unknown) => error instanceof ProtocolError && error.code === 'RESPONSE_TOO_LARGE',
  );
});
test('observed timetable layout yields exact times, rooms and Sunday, never demo times', () => {
  const page = readFileSync(new URL('../../fixtures/ntou-timetable.html', import.meta.url), 'utf8');
  const parsed = parseSchedule(page, parseCourseList(page));
  assert.equal(parsed.courses.length, 2);
  assert.equal(parsed.courses[0].start, '08:20');
  assert.equal(parsed.courses[0].end, '09:10');
  assert.equal(parsed.courses[1].day, 0);
  assert.equal(parsed.courses[1].room, 'ROOM02');
  assert.throws(() => parseCourseList(page.replace('課號', 'changed')), /COURSE_LIST_CHANGED/);
  assert.throws(
    () => parseSchedule(page.replace('<br>ROOM01', ''), parseCourseList(page)),
    /TIMETABLE_CHANGED/,
  );
});
test('unobserved grade tables are unavailable and identity mismatches are rejected', () => {
  const empty =
    '<span id="M_STNO">STUDENT</span><span id="M_AVG_MARK"></span><span id="M_CRD"></span>';
  assert.throws(() => parseGrades(empty, 'student'), /GRADES_CHANGED/);
  assert.throws(
    () => parseGrades(empty + '<div class="dataTables_wrapper"><table></table></div>', 'student'),
    /GRADES_CHANGED/,
  );
  assert.throws(() => parseGrades(empty, 'someoneelse'), /STUDENT_IDENTITY_MISMATCH/);
});
test('session encryption is randomized and authenticated; tokens are not stored in plaintext', async () => {
  const secret = btoa('a'.repeat(32));
  const payload = { username: 'STUDENT', cookies: await new CookieJar().serialize() };
  const first = await seal(payload, secret),
    second = await seal(payload, secret);
  assert.notEqual(first, second);
  assert.equal(first.includes('STUDENT'), false);
  assert.deepEqual(await unseal(first, secret), payload);
  await assert.rejects(unseal(first, btoa('b'.repeat(32))));
  assert.notEqual(await hash('token'), 'token');
  assert.equal(
    readToken(
      new Request('https://app.example', { headers: { Cookie: '__Host-ntouer-session=invalid' } }),
    ),
    null,
  );
});
test('form collection preserves selected controls and excludes disabled and submit controls', () => {
  const values = formFields(
    '<form><input type="hidden" name="state" value="fresh"><input name="off" disabled><input type="checkbox" name="unchecked"><select name="term"><option value="old">old</option><option selected value="new">new</option></select><input type="submit" name="QUERY_BTN1"></form>',
  );
  assert.equal(values.get('term'), 'new');
  assert.equal(values.has('QUERY_BTN1'), false);
  assert.equal(values.has('off'), false);
  assert.equal(values.has('unchecked'), false);
});

test('missing captcha regenerates fresh form before sending credentials, at most three images', async () => {
  for (const recover of [true, false]) {
    let pages = 0,
      images = 0,
      posts = 0,
      solves = 0;
    const session = new AisSession(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === '/DefaultQ.aspx') return html("location.href='Default.aspx';");
      if (path === '/Default.aspx' && init?.method === 'GET') {
        pages++;
        return html(
          fixture
            .replaceAll('synthetic-state', `fresh-${pages}`)
            .replace('synthetic.png', `synthetic-${pages}.png`),
        );
      }
      if (path.startsWith('/Temp/Captcha/')) {
        images++;
        assert.equal(posts, 0);
        assert.equal(path, `/Temp/Captcha/synthetic-${pages}.png`);
        return recover && images === 2
          ? new Response('image', { headers: { 'Content-Type': 'image/png' } })
          : new Response(null, { status: 404 });
      }
      if (init?.method === 'POST') {
        posts++;
        assert.equal(new URLSearchParams(String(init.body)).get('__VIEWSTATE'), 'fresh-2');
        return html("<script>location.href='MainFrame.aspx';</script>");
      }
      return html('<frameset><frame src="MenuTree.aspx"></frameset>');
    });
    const operation = login(session, 'synthetic', 'synthetic', async () => {
      solves++;
      return 'AB12';
    });
    if (recover) {
      await operation;
      assert.equal(posts, 1);
      assert.equal(solves, 1);
      assert.equal(pages, 2);
    } else {
      await assert.rejects(operation, /CAPTCHA_IMAGE_UNAVAILABLE/);
      assert.equal(posts, 0);
      assert.equal(solves, 0);
      assert.equal(pages, 3);
    }
    assert.equal(images, pages);
  }
});
test('captcha regeneration never retries a login POST that returns 404', async () => {
  let posts = 0,
    pages = 0;
  const session = new AisSession(async (url, init) => {
    if (String(url).includes('DefaultQ')) return html("location.href='Default.aspx';");
    if (String(url).includes('/Temp/Captcha/'))
      return new Response('image', { headers: { 'Content-Type': 'image/png' } });
    if (init?.method === 'POST') {
      posts++;
      return new Response(null, { status: 404 });
    }
    pages++;
    return html(fixture);
  });
  await assert.rejects(
    login(session, 'synthetic', 'synthetic', async () => 'AB12'),
    /UPSTREAM_HTTP_404/,
  );
  assert.equal(posts, 1);
  assert.equal(pages, 1);
});

test('session pages, images, redirects and posts explicitly bypass shared fetch caches', async () => {
  let calls = 0;
  const session = new AisSession(async (_url, init) => {
    calls++;
    assert.equal(init?.cache, 'no-store');
    if (calls === 1)
      return new Response(null, { status: 302, headers: { Location: '/Default.aspx' } });
    return html('ok');
  });
  await session.page('/DefaultQ.aspx');
  await session.request('/Temp/Captcha/synthetic.png');
  await session.page('/Default.aspx', new URLSearchParams({ x: 'synthetic' }));
  assert.equal(calls, 4);
});

test('missing image restarts unauthenticated cookies and queue once without increasing the image budget', async () => {
  let queues = 0,
    images = 0,
    posts = 0;
  const session = new AisSession(async (url, init) => {
    const path = new URL(String(url)).pathname,
      cookie = new Headers(init?.headers).get('Cookie') || '';
    if (path === '/DefaultQ.aspx') {
      queues++;
      assert.equal(cookie, '');
      return new Response("location.href='Default.aspx';", {
        headers: {
          'Content-Type': 'text/html',
          'Set-Cookie': `affinity=synthetic-${queues}; Path=/; Secure`,
        },
      });
    }
    if (path.startsWith('/Temp/Captcha/')) {
      images++;
      return new Response(null, { status: 404 });
    }
    if (init?.method === 'POST') {
      posts++;
      throw Error('Must not submit credentials');
    }
    assert.match(cookie, new RegExp(`affinity=synthetic-${queues}`));
    return html(fixture);
  });
  await assert.rejects(
    login(session, 'synthetic', 'synthetic', async () => {
      throw Error('Must not solve missing image');
    }),
    /CAPTCHA_IMAGE_UNAVAILABLE/,
  );
  assert.equal(queues, 2);
  assert.equal(images, 3);
  assert.equal(posts, 0);
});

test('image failure after explicit captcha rejection does not reset an already submitted session', async () => {
  let queues = 0,
    images = 0,
    posts = 0;
  const session = new AisSession(async (url, init) => {
    if (String(url).includes('DefaultQ')) {
      queues++;
      return html("location.href='Default.aspx';");
    }
    if (String(url).includes('/Temp/Captcha/')) {
      images++;
      return images === 1
        ? new Response('image', { headers: { 'Content-Type': 'image/png' } })
        : new Response(null, { status: 404 });
    }
    if (init?.method === 'POST') {
      posts++;
      return html("<script>alert('驗證碼錯誤');</script>");
    }
    return html(fixture);
  });
  await assert.rejects(
    login(session, 'synthetic', 'synthetic', async () => 'AB12'),
    /CAPTCHA_IMAGE_UNAVAILABLE/,
  );
  assert.equal(queues, 1);
  assert.equal(posts, 1);
  assert.equal(images, 3);
});

test('new queue handshake recovers an image bound to a failed unauthenticated session', async () => {
  let queues = 0,
    posts = 0;
  const session = new AisSession(async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path === '/DefaultQ.aspx') {
      queues++;
      return new Response("location.href='Default.aspx';", {
        headers: {
          'Content-Type': 'text/html',
          'Set-Cookie': `affinity=synthetic-${queues}; Path=/; Secure`,
        },
      });
    }
    if (path.startsWith('/Temp/Captcha/')) {
      const cookie = new Headers(init?.headers).get('Cookie') || '';
      return cookie.includes('synthetic-2')
        ? new Response('image', { headers: { 'Content-Type': 'image/png' } })
        : new Response(null, { status: 404 });
    }
    if (init?.method === 'POST') {
      posts++;
      return html("<script>location.href='MainFrame.aspx';</script>");
    }
    return path === '/MainFrame.aspx'
      ? html('<frameset><frame src="MenuTree.aspx"></frameset>')
      : html(fixture);
  });
  await login(session, 'synthetic', 'synthetic', async () => 'AB12');
  assert.equal(queues, 2);
  assert.equal(posts, 1);
});

test('timetable term selection uses observed options, retains hidden state and supports terms 3/4', async () => {
  const { selectTimetableTerm } = await import('./academic.ts');
  const fixture = readFileSync(
    new URL('../../fixtures/ntou-timetable-terms.html', import.meta.url),
    'utf8',
  );
  for (const term of ['114-1', '114-2', '114-3', '114-4']) {
    const fields = formFields(fixture);
    selectTimetableTerm(fixture, fields, term);
    assert.equal(fields.get('Q_AYEAR'), '114');
    assert.equal(fields.get('Q_SMS'), term.slice(-1));
    assert.equal(fields.get('__VIEWSTATE'), 'synthetic-fresh-state');
  }
  for (const term of ['114-5', '112-1', '1141', '../114-1'])
    assert.throws(
      () => selectTimetableTerm(fixture, formFields(fixture), term),
      /TIMETABLE_TERM_INVALID/,
    );
});

test('login fields stay scoped to account form without reparsing or changing duplicate attributes', () => {
  const page = {
    url: 'https://ais.ntou.edu.tw/Default.aspx',
    html: `<form id="other"><input type="hidden" name="outside" value="excluded"></form><form action="Default.aspx"><input name="M_PORTAL_LOGIN_ACNT"><input name="LoginPWD"><input name="M_PW2"><input type="hidden" name="__VIEWSTATE" value="first&amp;value" value="second"><input type="hidden" name="disabled" disabled value="no"><img id="importantImg" src="/Temp/Captcha/synthetic.png"></form>`,
  };
  const result = loginForm(page);
  assert.equal(result.fields.get('__VIEWSTATE'), 'first&value');
  assert.equal(result.fields.has('outside'), false);
  assert.equal(result.fields.has('disabled'), false);
  assert.equal(result.fields.has('LoginPWD'), false);
});

test('HTTP 200 AIS timeout script is session expiry, not a missing form', () => {
  const html = readFileSync(
    new URL('../../fixtures/ntou-session-expired.html', import.meta.url),
    'utf8',
  );
  assert.throws(
    () => requireAuthenticated({ url: 'https://ais.ntou.edu.tw/MenuTree.aspx', html }),
    /SESSION_EXPIRED/,
  );
  assert.doesNotThrow(() =>
    requireAuthenticated({
      url: 'https://ais.ntou.edu.tw/MenuTree.aspx',
      html: '<form><a href="/logout.aspx">Logout</a></form>',
    }),
  );
  assert.doesNotThrow(() =>
    requireAuthenticated({
      url: 'https://ais.ntou.edu.tw/MenuTree.aspx',
      html: '<form><p>使用時間逾時 自動登出</p></form>',
    }),
  );
});
