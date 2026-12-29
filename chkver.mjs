/* فحص قبل النشر: رقم البيلد في index.html لازم يطابق BUILD في sw.js و?v= في السكريبتات.
   شغّله بـ node chkver.mjs قبل أي رفع. لو طلع ✗ يبقى فيه نسخة قديمة هتفضل محفوظة على الموبايل */
import { readFileSync } from 'node:fs';
const idx = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('./sw.js', import.meta.url), 'utf8');
const build = (/data-build="(\d+)"/.exec(idx) || [])[1];
const swBuild = (/const BUILD = (\d+);/.exec(sw) || [])[1];
const cacheBuilt = /const CACHE = 'agoor-v' \+ BUILD;/.test(sw);
const vers = [...idx.matchAll(/\?v=(\d+)/g)].map((m) => m[1]);
const bad = [];
if (!build) bad.push('index.html: مفيش data-build');
if (!swBuild) bad.push('sw.js: مفيش const BUILD');
if (build !== swBuild) bad.push(`البيلد مش متطابق: index=${build} sw=${swBuild}`);
if (!cacheBuilt) bad.push('اسم الكاش مش مبني على BUILD');
vers.forEach((v) => { if (v !== build) bad.push(`?v=${v} في index مش زي البيلد ${build}`); });
if (bad.length) { console.error('✗ ' + bad.join('\n✗ ')); process.exit(1); }
console.log(`✓ البيلد ${build} متطابق: index + sw.js (agoor-v${build}) + ${vers.length} سكريبت ?v=${build}`);
