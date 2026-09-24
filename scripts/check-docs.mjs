import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Local file destinations only. Meaning, external URLs and heading anchors need human review.
export function checkDocument(file, source, exists = existsSync) {
  const content = source.replace(/^\s*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\s*\1\s*$/gm, '');
  const links = [
    ...content.matchAll(/\]\(\s*(<[^>]+>|[^\s)]+)(?:\s+['"][^)]*)?\)/g),
    ...content.matchAll(/^\s*\[[^\]]+\]:\s*(<[^>]+>|\S+)/gm),
  ];
  const errors = [];
  for (const match of links) {
    const link = match[1].replace(/^<|>$/g, '');
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(link)) continue;
    try {
      const target = decodeURIComponent(link.split(/[?#]/)[0]);
      if (target && !exists(resolve(dirname(file), target)))
        errors.push(`${file}: missing ${link}`);
    } catch {
      errors.push(`${file}: invalid destination ${link}`);
    }
  }
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { encoding: 'utf8' },
  )
    .split('\0')
    .filter((file) => file.endsWith('.md') && existsSync(file));
  const errors = [...new Set(files)].flatMap((file) =>
    checkDocument(file, readFileSync(file, 'utf8')),
  );
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else console.log(`Local Markdown destinations passed (${new Set(files).size} files).`);
}
