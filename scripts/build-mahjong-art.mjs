/**
 * 南小红麻将。所有图案为本版矢量路径，不依赖操作系统字形或外部图包。
 * 生成与 data.js/tileFaceCell 对应的十列四行正面图集和桌心纹饰。
 * node scripts/build-mahjong-art.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';

const dir = new URL('../public/assets/mahjong/', import.meta.url);
await mkdir(dir, { recursive: true });
const repeat = (count, make) => Array.from({ length: count }, (_, i) => make(i)).join('');
const svg = (w, h, body) => '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none">'+body+'</svg>\n';
const group = (transform, content) => '<g transform="'+transform+'">'+content+'</g>';
const path = (d, fill) => '<path fill="'+fill+'" d="'+d+'"/>';
const circle = (x, y, r, fill) => '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>';
const oval = (x,y,rx,ry,fill) => '<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+fill+'"/>';
const rot = (n,xml,x=0,y=0) => group('rotate('+n+' '+x+' '+y+')',xml);
const place = (x,y,s,xml) => group('translate('+x+' '+y+') scale('+s+')',xml);
const brush = (d, ink, width=6) => '<path d="'+d+'" fill="none" stroke="'+ink+'" stroke-width="'+width+'" stroke-linecap="round" stroke-linejoin="round"/>';
const red = 'url(#cinnabar)', blue = 'url(#indigo)', ink = 'url(#black)', green = 'url(#jade)', ivory = '#fff5d9';
function dye(name,a,b,c) {
  return '<linearGradient id="'+name+'" x1="0" y1="0" x2=".28" y2="1"><stop stop-color="'+a+'"/><stop offset=".54" stop-color="'+b+'"/><stop offset="1" stop-color="'+c+'"/></linearGradient>';
}
const dyes = '<defs>'+dye('cinnabar','#a01413','#db2026','#b11317')+
  dye('indigo','#111942','#19376f','#071538')+dye('black','#101317','#252221','#0a1016')+
  dye('jade','#064b35','#077041','#074729')+'</defs>';

// 一至九和萬字均按牌面比例单独书写，细横保有足够的墨量，适应窄屏。
const numerals = [
 'M9 31Q32 32 73 22Q86 20 93 30Q97 39 85 38L70 36Q49 35 23 42Q14 44 9 37Z',
 'M20 15Q34 17 63 8Q76 4 81 14Q81 20 69 20L34 25Q23 26 20 15M7 43Q24 45 70 36Q87 34 94 43Q97 51 83 49Q54 46 23 54Q11 55 7 43',
 'M22 9Q35 11 63 4Q74 1 80 10Q83 16 69 16L33 20Q24 19 22 9M26 28Q40 29 60 23Q72 21 74 29Q74 34 60 35L38 38Q29 39 26 28M7 48Q20 49 72 41Q87 39 94 49Q94 56 80 54Q58 51 20 58Q12 57 7 48',
 'M7 10Q14 7 23 12Q47 9 76 4Q86 4 94 12Q89 22 85 44Q84 56 74 58L69 52L27 55L22 60Q17 60 15 49Q12 23 7 10M26 20L29 47L72 44L79 14L62 15L61 28Q62 33 72 32L70 40Q49 43 51 29L52 16L45 17Q45 36 29 42Q35 28 34 19Z',
 'M18 10Q41 10 69 4Q78 1 83 10Q84 16 58 17L52 27L68 24Q78 22 80 30L72 45Q92 40 95 51Q94 56 76 55Q48 53 23 60Q9 62 6 51L27 50L36 35L25 36Q19 35 17 27L40 27L45 17L28 20Q21 20 18 10M48 35L41 48L60 46L65 33Z',
 'M40 3Q60 1 62 13Q59 20 49 17Q44 15 40 3M9 22Q26 23 74 15Q88 13 92 23Q91 28 80 27Q53 24 24 32Q15 34 9 22M30 32L46 37Q40 53 11 59Q26 45 30 32M55 33Q84 37 84 54Q79 64 71 55Z',
 'M34 3Q44 1 51 8L48 24L77 14Q92 13 94 24Q90 28 75 27L48 34L49 45Q51 53 67 48L76 36L82 50Q83 57 71 60L48 60Q35 59 35 44L35 36L18 42Q8 43 6 32Q17 33 35 27Z',
 'M25 18Q41 16 44 27Q39 50 7 57Q24 40 25 18M48 7L62 3Q71 30 96 47Q99 50 91 51L76 53Q65 52 60 35L54 17Z',
 'M37 3Q52 0 54 8L50 21L68 14Q81 13 82 22Q72 36 72 45Q72 50 82 47L89 35Q99 52 90 56Q55 65 58 44L65 26L47 32Q35 54 7 59Q26 43 30 34L18 37Q10 36 8 25Q25 26 35 23Z',
];
const wan = 'M7 11L30 10L28 1L39 3L40 10L62 8L63 0L75 2L73 8Q90 4 94 12L91 16L71 16L67 23L60 22L61 16L41 18L41 24L34 25L31 18L12 21ZM18 25L30 28L72 23L83 28L78 54L68 56L67 53L55 54L55 61L83 57L94 63L90 92L82 100L68 88L78 88L81 66L55 69L55 78L62 77L60 72Q72 73 72 84Q69 90 64 84L34 92L27 82L44 80L44 70L21 73L23 94L14 99L9 62L19 65L44 62L44 55L32 56L27 60L22 57ZM30 34L31 39L44 38L44 33ZM55 32L55 37L69 36L70 31ZM32 46L32 50L44 49L44 45ZM55 44L55 48L68 47L69 43Z';
const man = (n) => place(-1,6,'1.02 .85', '<path fill-rule="evenodd" fill="'+ink+'" d="'+numerals[n-1]+'"/>')+
  place(5,59,'.9 .675','<path fill-rule="evenodd" fill="'+red+'" d="'+wan+'"/>');

function coin(color,large=false) {
  const rings = circle(0,0,25,color)+circle(0,0,20,ivory)+circle(0,0,17.8,color);
  if (!large) return rings+repeat(8,i=>rot(45*i,oval(0,11.7,1.9,3,ivory)))+circle(0,0,6.4,ivory)+circle(0,0,3.7,color);
  return rings+repeat(16,i=>rot(i*22.5,path('M0 -20Q5 -13 0 -8Q-5 -13 0 -20',ivory)+oval(0,-15,.85,2.7,color)))+circle(0,0,10,ivory)+circle(0,0,9,red)+repeat(7,i=>rot(i*360/7,oval(0,5.2,1.3,2.3,ivory)))+circle(0,0,2.4,ivory);
}
const points=[
  [[50,67,43]],
  [[50,36,26],[50,98,26]],
  [[26,27,21],[50,67,21,1],[74,107,21]],
  [[27,40,21],[73,40,21],[27,95,21],[73,95,21]],
  [[26,26,20],[74,26,20],[50,67,21,1],[26,108,20],[74,108,20]],
  ...[6,7,8,9].map((n)=>{
    if(n===7)return [[20,18,15],[50,35,15],[80,52,15],...[77,112].flatMap(y=>[[30,y,17,1],[70,y,17,1]])];
    if(n===9)return [26,67,108].flatMap(y=>[[20,y,14],[50,y,14],[80,y,14]]);
    const count=n/2, r=n===6?18.7:14.45;
    return Array.from({length:count},(_,i)=>[[30,67+(i-(count-1)/2)*(2*r+4),r,n===6&&i>0],[70,67+(i-(count-1)/2)*(2*r+4),r,n===6&&i>0]]).flat();
  }),
];
const pin = n=>points[n-1].map(([x,y,r,isRed])=>place(x,y,r/25,coin(isRed?red:blue,n===1))).join('');
const cane = (color)=>path('M-8 -30Q0 -34 8 -30L7 -25L5 -22L6 -5L9 -3L9 4L6 6L5 22L8 25L8 30Q0 34 -8 30L-8 25L-5 22L-6 6L-9 4L-9 -3L-6 -5L-5 -22L-8 -25Z',color)+path('M-2 -23H1L1 -6H-2M-2 6H1V22H-2M-5 -1H5V1H-5Z',ivory);
const bird = path('M31 49Q11 18 38 10Q62 5 70 25L91 32L71 36Q67 47 55 48Q86 59 81 87L61 76L37 82L11 115L17 81Q3 62 31 49Z',green)
 +path('M37 49Q16 23 39 17Q60 10 68 30L85 32L65 34Q61 42 49 43L55 59L34 68Z',ivory)
 +path('M30 23Q41 5 62 23Q44 18 30 23M47 44Q84 49 74 80L63 72Q67 55 47 44',red)
 +circle(53,28,5,ink)+circle(54,27,1.6,ivory)
 +path('M19 78Q12 59 44 48Q49 71 19 78M43 79L62 75L45 119L31 121ZM25 83L38 80L15 120L10 124Z',blue)
 +brush('M20 70Q29 69 39 56M24 63L34 60M56 90L60 109L76 112M44 110L37 126L54 125',green,4.5)
 +path('M67 33L91 31L69 38Z',red);
const bamLayout = [
 [],
 [[50,36,.84],[50,98,.84]],
 [[50,35,.84],[29,97,.84],[71,97,.84]],
 [[29,35,.84],[71,35,.84],[29,98,.84],[71,98,.84]],
 [[21,35,.79],[79,35,.79],[50,67,.79,1],[21,99,.79],[79,99,.79]],
 ...[6,7,8,9].map(n=>{
  if(n===7)return [[50,24,.60,1],...[67,110].flatMap(y=>[22,50,78].map(x=>[x,y,.6]))];
  if(n===8)return [[17,34,.85],[83,34,.85],[36,34,.7,0,29],[64,34,.7,0,-29],[17,100,.85],[83,100,.85],[36,100,.7,0,-29],[64,100,.7,0,29]];
  return (n===6?[35,99]:[24,67,110]).flatMap(y=>[22,50,78].map(x=>[x,y,n===6?.84:.60,n===9&&y===67]));
 }),
];
const bamboo = n=> n===1?bird:bamLayout[n-1].map(([x,y,s,isRed,angle=0])=>place(x,y,(s*1.27)+' '+s,rot(angle,cane(isRed?red:green)))).join('');
const redDragon = 'M39 4Q48 0 58 7L56 30L80 26L94 34L86 68Q79 75 73 67L55 68L53 98Q42 109 40 89L41 70L25 72Q20 83 13 71L6 30L20 33L42 31ZM23 42L25 62L41 61L42 40ZM55 39L55 60L74 58L78 36Z';
const words = [
 'M9 15L44 12L42 0L56 3L55 12Q89 5 93 14L89 19L55 21L55 28L76 24L85 30L78 62L69 62L55 63Q69 79 98 85L83 95Q75 98 55 71L54 99L48 102L42 95L44 71Q27 90 3 94Q27 77 37 64L29 64L24 69L19 65L14 28L26 30L44 29L44 22L16 25ZM28 37L29 44L44 42L44 36ZM55 35L55 42L71 40L72 33ZM30 51L31 57L44 56L44 50ZM55 49L55 56L69 54L70 48Z',
 'M8 17L45 12L43 0L60 4L58 12Q87 6 94 14L91 20L56 21L54 31L80 27L92 34L89 90Q86 99 79 101L64 89L77 89L79 37L23 41L24 92L17 100L12 92L9 30L22 34L42 32L44 23L16 26ZM28 44L40 42L45 53L53 52L60 39L71 42L61 52Q74 48 74 56L55 60L55 66Q71 61 75 70L55 74L54 90L50 96L44 91L44 74L31 77L26 70L44 67L44 60L32 63L26 56L36 54ZM0 0',
 'M7 8Q31 9 77 3Q94 1 95 13L66 15L65 33L79 30L92 37L86 89Q80 100 74 92L24 94Q19 102 14 96L7 33L21 36L35 35L36 17L15 20ZM46 16L46 34L55 34L55 15ZM21 45L24 84L73 82L78 40L65 41L65 58L72 58L74 66Q58 70 55 64L55 42L45 43Q45 68 25 74Q36 59 35 44Z',
 'M29 5L44 11L42 91L37 99L31 94L32 70L15 85L3 79L32 60L32 43L14 47L5 37L32 34ZM53 2L69 8L65 46Q77 34 82 23L95 32Q87 45 65 55L65 78Q66 86 81 82L87 61Q93 78 97 83Q99 95 75 96Q51 96 53 79Z',
 redDragon,
];
const dragon = path('M11 10L37 6L47 12Q33 35 5 42L19 26L8 21L16 15L25 21L32 14L14 17ZM50 5L58 2L65 12L75 3L83 9L71 18L76 22L87 13L96 20L84 27L99 32L89 41Q64 33 50 5',green)+brush('M19 42L43 40L40 56L21 57L17 68L43 66L38 90L31 96L22 90M53 57Q60 55 60 40L74 39L74 51Q82 58 91 49M54 63L84 62Q73 87 48 96M60 70L80 88L94 91',green,8);
const honors = words.map((d,i)=>place(3,13,'.94 1.05','<path fill-rule="evenodd" fill="'+(i===4?red:ink)+'" d="'+d+'"/>')).concat(place(5,16,'.90 .99',dragon),
 '<rect x="14" y="16" width="72" height="102" rx="4" stroke="#243647" stroke-width="5" fill="none"/><rect x="20" y="22" width="60" height="90" rx="1" stroke="#34577d" stroke-width="1.25" fill="none"/>');
const faces=[man,pin,bamboo].map(make=>Array.from({length:9},(_,i)=>make(i+1))).concat([honors]);
const atlas=faces.map((row,y)=>row.map((m,x)=>group('translate('+100*x+' '+134*y+')',m)).join('')).join('');
await writeFile(new URL('faces.svg',dir),svg(1000,536,dyes+atlas));

// 桌心的八瓣铜饰，以及四方席位所用的回纹。
const ring=(r,w,col,more='')=>'<circle cx="200" cy="200" r="'+r+'" fill="none" stroke="'+col+'" stroke-width="'+w+'" '+more+'/>';
const g='url(#g)', gold=dye('g','#ffe3a5','#b98747','#f2cf85');
const petals = repeat(12,i=>rot(i*30,group('translate(200 200)',
  '<g stroke="#e7c680" fill="none" opacity=".48"><path stroke-width="1.4" d="M-40 -154Q-22 -155 -17 -166Q-8 -170 0 -182Q8 -170 17 -166Q22 -155 40 -154M-27 -158Q-13 -152 0 -172Q14 -152 27 -158"/><path d="M-16 -147Q-6 -147 0 -156Q6 -147 16 -147"/></g>'+
  path('M0 -193L5 -185L0 -178L-5 -185Z','#edca86')+
  circle(0,-162,2.4,'#ffecaf')),200,200));
const stars=repeat(4,i=>rot(i*90,group('translate(200 0)',path('M0 39L-10 19L-20 13L-9 9L0 1L9 9L20 13L10 19Z',g)+path('M0 9L5 15L0 25L-5 15Z','#154e49')),200,200));
const pattern='<defs>'+gold+'</defs>'+ring(188,1.5,g)+ring(181,1,'#ecd299','opacity=".7" stroke-dasharray=".8 5.12"')+petals+ring(151,1.3,g)+ring(145,3,g)+ring(136,2,'#d08641','stroke-dasharray="1.3 5.37"')+ring(130,.7,g)+stars;
await writeFile(new URL('medallion.svg',dir),svg(400,400,pattern));
const corner='<defs>'+gold+'</defs><g fill="none" stroke="'+g+'" stroke-linejoin="round"><path d="M110 6H31Q6 6 6 31V110M80 10H34Q10 10 10 34V80" stroke-width="2"/><path stroke-width="2.8" d="M15 59V32Q15 15 32 15H59V27H48V20M41 15V31H31V41H15M15 59H27V48H20M15 70H22V63M70 15V22H63"/></g>'+path('M16 14L25 7L33 6L23 15L14 24L6 33L8 22Z',g)+path('M36 36L43 27L42 35L50 39L44 43L39 50L35 42L27 43Z',g)+circle(117,6,2.7,'#efc277')+circle(6,117,2.7,'#efc277');
await writeFile(new URL('corner.svg',dir),svg(124,124,corner));
const gingko=path('M29 50Q28 33 11 31Q3 30 2 23Q-1 15 11 8Q21 -2 28 9L31 17L34 6Q39 0 50 10Q69 31 48 33Q34 34 31 46L34 60H31Z',g)
 +repeat(6,i=>'<path d="M30 44Q'+(25+i*2)+' 27 '+(6+i*9)+' '+[18,10,10,14,8,14][i]+'" fill="none" stroke="#844a14" opacity=".44"/>');
await writeFile(new URL('ginkgo.svg',dir),svg(62,62,'<defs>'+gold+'</defs>'+gingko));
