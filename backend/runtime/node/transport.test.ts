import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleRequest } from '../../api.ts';
import { runScheduled } from '../../scheduled.ts';
import { nodeRuntime } from './index.ts';
import { hash } from '../../auth/session.ts';
import type {
  AcademicSnapshot,
  AcademicPart,
  TimetableData,
} from '../../../packages/contracts/index.ts';
import type { MonitorState } from '../../monitoring/health.ts';

const fixture = (name: string) =>
  readFileSync(new URL(`../../fixtures/${name}.html`, import.meta.url), 'utf8');
const html = (value: string, cookie?: string) =>
  new Response(value, {
    headers: { 'Content-Type': 'text/html', ...(cookie ? { 'Set-Cookie': cookie } : {}) },
  });

test('two runtimes isolate login, school sections, snapshot, timetable, calendar and scheduled transports', async () => {
  await Promise.all(
    ['ALPHA', 'BRAVO'].map(async (owner) => {
      let calendars = 0,
        posts = 0,
        notifications = 0,
        probes = 0;
      let healthy = false;
      const transport: typeof fetch = async function (this: void, input, init) {
        assert.equal(this, undefined, 'transport must not receive a runtime as its receiver');
        await Promise.resolve();
        const url = new URL(String(input));
        if (url.hostname === 'discord.com') {
          assert.match(String(init?.body), new RegExp(owner));
          notifications++;
          return Response.json({ id: String(notifications) });
        }
        if (url.hostname === 'example.ntou.edu.tw') {
          probes++;
          return html(healthy ? '<form>' : 'maintenance');
        }
        if (url.hostname === 'academic.ntou.edu.tw') {
          calendars++;
          assert.equal(new Headers(init?.headers).has('Cookie'), false);
          return html(
            fixture(url.pathname.includes('412-') ? 'ntou-calendar-index' : 'ntou-calendar'),
          );
        }
        assert.equal(url.origin, 'https://ais.ntou.edu.tw');
        const fields = init?.body ? new URLSearchParams(String(init.body)) : undefined;
        if (url.pathname === '/DefaultQ.aspx') return html("location.href='Default.aspx';");
        if (url.pathname.includes('Captcha'))
          return new Response(new Uint8Array([1]), { headers: { 'Content-Type': 'image/png' } });
        if (url.pathname === '/Default.aspx') {
          if (!fields) return html(fixture('ntou-login'));
          posts++;
          assert.equal(fields.get('M_PORTAL_LOGIN_ACNT'), owner);
          assert.equal(fields.get('M_PW2'), 'AB12');
          return html('<script>doLogin();</script>', `synthetic=${owner}; Path=/; Secure`);
        }
        assert.equal(new Headers(init?.headers).get('Cookie'), `synthetic=${owner}`);
        if (url.pathname === '/MainFrame.aspx')
          return html('<iframe src="MenuTree.aspx"></iframe>');
        if (url.pathname === '/MenuTree.aspx')
          return html(
            '<form></form><script>tree.lastIndex=0</script><a title="教務系統" href="/query.aspx">Query</a>',
          );
        if (url.pathname === '/query.aspx' || url.pathname === '/detail.aspx') {
          if (fields?.get('Mode') === 'DETAIL')
            return html(`<form><span id="M_STNO">${owner}</span><a id="ReQuery">Query</a></form>`);
          if (fields?.get('__EVENTTARGET') === 'ReQuery')
            return html(fixture('ntou-grades').replaceAll('SYNTHETIC', owner));
          if (fields?.get('QUERY_TYPE'))
            return html(
              `<table id="DataGrid"><tr><td onclick="doEdit1_2(this, 'STNO|${owner}')"></td></tr></table><script>viewpage='/detail.aspx'</script>`,
            );
          if (fields?.has('QUERY_BTN3')) return html(fixture('ntou-timetable'));
          if (fields?.has('QUERY_BTN1'))
            return html(
              `<form><input name="Q_AYEAR" value="${fields.get('Q_AYEAR')}"><input name="Q_SMS" value="${fields.get('Q_SMS')}"></form>` +
                fixture('ntou-timetable'),
            );
          if (!fields) return html(fixture('ntou-timetable-terms'));
        }
        assert.fail('Unexpected synthetic school request');
      };
      const runtime = nodeRuntime({
        transport,
        SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
        solveCaptcha: async () => 'AB12',
        NTOU_ENTRY_URL: 'https://example.ntou.edu.tw',
        NTOU_EXPECTED_MARKERS: '["form"]',
        DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/123/redacted',
        RELEASE_CHANNEL: owner,
      });
      const loggedIn = await handleRequest(
        new Request('https://api.example/api/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: owner, password: 'synthetic' }),
        }),
        runtime,
      );
      assert.equal(loggedIn.status, 200);
      const cookie = loggedIn.headers.get('Set-Cookie')!.split(';')[0];
      const profileId = await hash(owner);
      for (const path of [
        'sync?section=courses',
        'sync?section=grades',
        'snapshot',
        'timetable?term=115-1',
        'calendar?term=115-1',
      ]) {
        const response = await handleRequest(
          new Request(`https://api.example/api/v1/${path}`, {
            headers: path.startsWith('calendar') ? {} : { Cookie: cookie },
          }),
          runtime,
        );
        assert.equal(response.status, 200, path);
        const { data } = (await response.json()) as {
          data: AcademicSnapshot & AcademicPart & TimetableData;
        };
        if (!path.startsWith('calendar')) assert.equal(data.profileId, profileId);
        if (path === 'snapshot' || path.includes('section=grades'))
          assert.equal(data.gradesStatus, 'available');
        if (path === 'snapshot' || path.startsWith('timetable') || path.startsWith('calendar'))
          assert.equal(data.calendar?.delivery, 'live');
      }
      assert.equal(posts, 1);
      assert.equal(
        calendars,
        6,
        'public, snapshot and timetable each fetch directory and announcement',
      );
      await runScheduled(runtime);
      await runScheduled(runtime);
      healthy = true;
      await runScheduled(runtime);
      await runScheduled(runtime);
      assert.equal(probes, 4);
      assert.equal(notifications, 2);
      const state = (await runtime.MONITOR.get('protocol:v1', 'json')) as MonitorState;
      assert.equal(state.incident, false);
      assert.equal(state.lastNotification?.kind, 'recovery');
    }),
  );
});
