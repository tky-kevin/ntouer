"""Read-only protocol discovery. Raw pages and session stay in ignored artifacts/."""
import sys, json, re
from pathlib import Path
from urllib.parse import urlparse, urljoin

sys.path.insert(0, str(Path(sys.argv[1]).resolve()))
from watcher.http import AIS, form_inventory, parse_html
from watcher.menu import Menu
from watcher.courses import form_fields
import ddddocr

target = Path('artifacts/ntou')
target.mkdir(parents=True, exist_ok=True)
try:
    credentials = json.load(sys.stdin)
    ais = AIS()
    if (target / 'cookies.json').exists():
        ais.session.cookies.update(json.loads((target / 'cookies.json').read_text(encoding='utf-8')))
    else:
        ocr = ddddocr.DdddOcr(show_ad=False)
        main = ais.login(credentials['username'], credentials['password'], ocr.classification)
        (target / 'main.html').write_text(main.text, encoding='utf-8')
    menu = Menu(ais)
    (target / 'menu.html').write_text(str(menu.soup), encoding='utf-8')
    # Never print page text, field values, cookie values or user identity.
    page = None
    for title in [x for x in sys.argv[2:] if not x.startswith('--')]:
        page = menu.open(title)
    if page is None:
        print(json.dumps({'menuTitles': [a.get('title') for a in menu.soup.select('a[title]')]}, ensure_ascii=False))
    else:
        redirect = re.search(r"top\.mainFrame\.location\.href\s*=\s*'([^']+)'", page.text)
        if redirect:
            page = ais.request('GET', urljoin(page.url, redirect[1]))
        if '--query' in sys.argv:
            fields = form_fields(parse_html(page.text))
            fields['QUERY_BTN3' if '--schedule' in sys.argv else 'QUERY_BTN1'] = '查詢' if '/GRD/' in page.url else ('選課課表' if '--schedule' in sys.argv else '選課清單')
            if '/GRD/' in page.url:
                fields['Q_AYEARSMS'] = '1142'
                if '--all' in sys.argv:
                    fields['QUERY_TYPE'] = 'RB_TYPE_3'
            page = ais.request('POST', page.url, data=fields)
            if '/GRD/' in page.url:
                (target / 'grade-query.html').write_text(page.text, encoding='utf-8')
                soup = parse_html(page.text)
                detail = soup.select_one('#DataGrid td[onclick]')
                if not detail or credentials['username'].upper() not in detail.get('onclick', '').upper():
                    raise RuntimeError('Own student row not confirmed')
                scripts = '\n'.join(s.get_text() for s in soup.select('script'))
                viewpage = re.search(r"viewpage\s*=\s*['\"]([^'\"]+)", scripts)
                page = ais.request('POST', urljoin(page.url, viewpage[1]), data={'Mode': 'DETAIL', 'STNO': credentials['username'].upper(), 'QUERY_TYPE': '3' if '--all' in sys.argv else '1', 'QUERY_VALUE': '1142'})
        if page is not None and '/GRD/' in page.url and '--query' in sys.argv:
            fields = form_fields(parse_html(page.text))
            fields['__EVENTTARGET'] = 'ReQuery'
            fields['__EVENTARGUMENT'] = ''
            page = ais.request('POST', page.url, data=fields)
        (target / 'selected.html').write_text(page.text, encoding='utf-8')
        soup = parse_html(page.text)
        print(json.dumps({'path': urlparse(page.url).path, 'forms': form_inventory(page.text),
                          'tableHeaders': [x.get_text(' ', strip=True) for x in soup.select('th')],
                          'grids': [{'id': x.get('id'), 'rows': len(x.select('tr')), 'headers': [c.get_text(' ', strip=True) for c in x.select('tr')[0].find_all(['th','td'], recursive=False)]} for x in soup.select('table[id^=DataGrid]') if x.select('tr')],
                          'selects': [{'name': x.get('name'), 'options': [o.get_text(' ',strip=True) for o in x.select('option')]} for x in soup.select('select')]}, ensure_ascii=False))
    (target / 'cookies.json').write_text(json.dumps(ais.session.cookies.get_dict()), encoding='utf-8')
except Exception as exc:
    print(json.dumps({'login': 'failed', 'errorType': type(exc).__name__}))
    sys.exit(1)
