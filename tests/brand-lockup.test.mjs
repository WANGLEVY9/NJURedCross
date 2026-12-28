import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('all top-left brand surfaces use the shared lockup',async()=>{
 const [portal,consoleShell,login,devGate,html]=await Promise.all([
  read('../public/app/portal/shell.js'),
  read('../public/app/console/shell.js'),
  read('../public/app/console/pages/login.js'),
  read('../public/app/portal/pages/development-gate.js'),
  read('../public/index.html'),
 ]);
 for(const source of [portal,consoleShell,login,devGate])assert.match(source,/brandLockup\(/);
 assert.match(portal,/className:'plogo'/);
 assert.match(consoleShell,/className:'nav__brand-text'/);
 assert.match(html,/NJU Red Cross/);
 assert.doesNotMatch(portal,/NJURedCross/);
});

test('brand type pairs the running-script wordmark with a serif English subline',async()=>{
 const css=await read('../public/styles/brand-lockup.css');
 // The eight characters of the society name come from the OFL wordmark subset,
 // never from a full CJK face, and the English name is the full official one.
 assert.match(css,/@font-face \{[\s\S]*font-family: "NJU Wordmark"[\s\S]*wordmark\.woff2/);
 assert.match(css,/"NJU Wordmark", "STXingkai", "KaiTi"/);
 assert.match(css,/font-family: Georgia, "Iowan Old Style"/);
 assert.match(css,/font-style: italic/);
 assert.match(css,/--brand-lockup-en: 10px/);
 assert.doesNotMatch(css,/Times New Roman/);
 const component=await read('../public/app/ui/brand-lockup.js');
 assert.match(component,/Red Cross Society of Nanjing University/);
});
