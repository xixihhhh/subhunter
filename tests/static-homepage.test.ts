import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const url = 'https://xixihhhh.github.io/subhunter/';

it.each(['index.html', 'docs/index.html'])('%s has a readable homepage without JavaScript', path => {
  const html = readFileSync(path, 'utf8');
  const body = html.split(/<body\b[^>]*>/i)[1]!
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  expect(body).toContain('<div id="root">');
  expect(body.match(/<h1\b/g)).toHaveLength(1);
  expect(body.match(/<article\b/g)).toHaveLength(4);
  expect(body.replace(/<[^>]+>|\s/g, '').length).toBeGreaterThanOrEqual(900);
  expect(body).toContain('仅从本地账单导出识别周期扣费并生成 ICS 日历提醒，不自动代取消订阅。');
  expect(html).toContain(`rel="canonical" href="${url}"`);
  expect(html).toContain(`property="og:url" content="${url}"`);
  expect(html).toContain('name="twitter:card" content="summary_large_image"');

  const data = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
    match => JSON.parse(match[1]!));
  const app = data.find(item => item['@type'] === 'SoftwareApplication');
  expect(app).toMatchObject({ '@context': 'https://schema.org', url });
  expect(body).toContain(`href="${app.downloadUrl}"`);
  const faq = data.find(item => item['@type'] === 'FAQPage');
  expect(faq.mainEntity).toHaveLength(3);
  for (const question of faq.mainEntity) {
    expect(question['@type']).toBe('Question');
    expect(question.acceptedAnswer['@type']).toBe('Answer');
    expect(body).toContain(`<dt>${question.name}</dt>`);
    expect(body).toContain(`<dd>${question.acceptedAnswer.text}</dd>`);
  }
});
