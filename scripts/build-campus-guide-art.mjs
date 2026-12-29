/**
 * The five Guide illustrations share one 896-unit stage and one character.
 * Coordinate changes to the face, ribbon, comb and feet belong to all poses.
 * Only the sleeves, props and smiling eyes can change. No font or image inputs.
 *
 * node scripts/build-campus-guide-art.mjs [--svg-output folder]
 * node scripts/build-campus-guide-art.mjs --check
 */
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

const output = fileURLToPath(new URL('../web/components/portal/illustrations/', import.meta.url));
export const poses = ['welcome', 'events', 'status', 'borrow', 'games'];
const ink = '#122142';

const paints = `
  <defs>
    <linearGradient id="sun" x2=".88" y2=".85">
      <stop stop-color="#ffda59"/><stop offset="1" stop-color="#ffcd43"/>
    </linearGradient>
    <linearGradient id="wing" x2=".6" y2="1">
      <stop stop-color="#ffd340"/><stop offset="1" stop-color="#ffbe26"/>
    </linearGradient>
    <linearGradient id="comb" x2=".78" y2=".72">
      <stop stop-color="#ff554b"/><stop offset="1" stop-color="#ff4944"/>
    </linearGradient>
    <linearGradient id="coat" x2=".18" y2="1">
      <stop stop-color="#fffefd"/><stop offset="1" stop-color="#f8f6fc"/>
    </linearGradient>
    <linearGradient id="ribbon" x2=".4" y2="1">
      <stop stop-color="#e3a3fb"/><stop offset="1" stop-color="#dfb6f6"/>
    </linearGradient>
    <linearGradient id="heart" x2=".35" y2="1">
      <stop stop-color="#ff3b36"/><stop offset="1" stop-color="#f72c31"/>
    </linearGradient>
    <linearGradient id="rod" x2=".84" y2=".44">
      <stop stop-color="#6267b3"/><stop offset="1" stop-color="#4b5189"/>
    </linearGradient>
    <linearGradient id="eye" x2="0" y2="1">
      <stop stop-color="#411c0e"/><stop offset="1" stop-color="#522410"/>
    </linearGradient>
  </defs>`;

const feetAndBody = `
  <g id="body">
    <path fill="url(#sun)" stroke-width="10" d="M171 517C192 377 305 187 421 181C559 172 655 394 675 486Q689 594 654 687C676 756 676 824 567 824C521 824 490 808 485 778Q417 793 342 778C333 804 312 825 249 824C148 825 151 734 180 682Q165 590 171 517Z"/>
    <path stroke="none" fill="#ffb612" d="M423 186C557 174 653 400 671 488Q674 526 673 561L624 539C608 356 501 225 411 207Z"/>
    <path stroke="none" fill="url(#wing)" d="M180 695Q169 735 173 764C181 829 312 836 335 780L335 748L506 753Q471 804 550 815C652 829 676 775 645 695Z"/>
    <path stroke="none" fill="#ff9d0a" d="M176 773C201 809 296 815 298 763Q230 743 178 700L219 677Q421 841 631 667L651 688C667 740 674 792 619 811C583 823 502 826 491 779L505 770Q419 793 327 770L338 778C324 813 274 821 231 818Q190 810 176 773Z"/>
    <path stroke="none" fill="#ffc333" d="M531 765Q600 742 629 722C693 751 615 828 547 793Q533 784 531 765Z"/>
    <path stroke="none" fill="url(#sun)" d="M220 638Q425 682 638 628C620 714 519 764 425 764C318 764 245 704 220 638"/>
  </g>`;

const crown = `
  <g id="comb-plumes">
    <path stroke-width="7" fill="#ffda49" d="M395 192C402 174 421 176 433 187Q454 175 473 188C498 195 476 221 459 210C449 231 426 224 420 211C400 217 391 205 395 192Z"/>
    <path stroke-width="10" fill="url(#comb)" d="M433 120C444 76 464 57 489 62C525 70 521 109 498 135C528 124 564 140 565 167C565 209 476 160 455 190C448 201 434 207 427 192C414 166 340 178 343 126C346 92 400 86 433 120Z"/>
    <path stroke="none" fill="#fff4ef" d="M454 108C456 92 475 74 483 80C489 84 472 92 461 108Q455 115 454 108"/>
  </g>`;

const openEyes = `
  <g id="eyes" fill="url(#eye)" stroke="none">
    <ellipse cx="356.5" cy="373" rx="23" ry="44.5"/>
    <ellipse cx="498.5" cy="373" rx="23" ry="44.5"/>
    <g fill="#fffefc">
      <ellipse cx="351" cy="354" rx="7" ry="12" transform="rotate(19 351 354)"/>
      <ellipse cx="493" cy="353" rx="7" ry="12" transform="rotate(19 493 353)"/>
    </g>
  </g>`;

const smilingEyes = `
  <g id="smile" fill="none" stroke="#492010" stroke-width="14">
    <path d="M323 388C334 341 378 341 389 388M466 388C477 341 520 341 531 388"/>
  </g>`;

const face = `
  <g id="cheeks">
    <g stroke="none" fill="#ff8a68">
      <ellipse cx="298" cy="438" rx="43" ry="31.5"/>
      <ellipse cx="559" cy="438" rx="43" ry="31.5"/>
    </g>
    <path stroke="#de572d" stroke-width="6" fill="none" d="M288 444L300 429M305 444L317 429M549 444L561 429M566 444L578 429"/>
    <path stroke="#bb431d" stroke-width="6" fill="#ff9361" d="M398 424C409 418 447 418 460 424C445 477 412 476 398 424Z"/>
  </g>`;

const spreadSleeves = `
  <g id="wave">
    <path fill="url(#wing)" stroke-width="10" d="M118 518C71 486 12 398 35 359C58 318 125 324 190 421Z"/>
    <path fill="#ffac0e" stroke="none" d="M35 374C36 453 99 504 117 511L142 478C106 476 50 418 35 374"/>
    <path fill="url(#coat)" stroke-width="10" d="M228 476L193 415C164 452 128 499 96 514Q109 567 177 617L230 596M622 478L661 432Q679 441 699 427Q728 517 756 552Q718 599 660 633L632 575"/>
    <path fill="#ddd6f2" stroke="none" d="M106 529Q119 562 174 610L218 514L198 463Q199 526 166 562Q151 579 106 529M614 520C652 576 671 616 730 567L747 553Q706 593 660 627Z"/>
  </g>`;

const jacket = `
  <g id="uniform">
    <path fill="url(#coat)" stroke="none" d="M206 436Q421 664 659 438C644 513 679 625 685 668Q693 716 492 742C483 738 455 676 428 634Q372 742 354 742C269 736 136 704 151 668Q172 590 206 436Z"/>
    <path fill="#e0d9ef" stroke="none" d="M618 529Q648 575 674 688Q682 680 681 669L663 533Z"/>
    <path fill="none" stroke-width="10" d="M667 615Q696 672 681 689Q608 734 492 742Q483 737 428 634Q372 742 354 742C269 736 136 704 151 668L172 607"/>
  </g>`;

const collarAndTie = `
  <g id="collar" stroke-width="8">
    <path fill="#fcfbff" d="M207 429C185 477 208 530 323 569Q400 587 502 565C600 561 654 510 664 437L658 430Q520 535 422 524Q293 521 207 429Z"/>
    <path fill="#dbd4ea" stroke="none" d="M326 545C306 616 344 613 417 564C465 590 545 630 536 555L512 550Q461 569 421 539Z"/>
    <path fill="#ff332a" d="M410 549C404 597 365 682 425 748C488 693 448 601 446 549Z"/>
    <path stroke="none" fill="#da2432" d="M427 740Q467 687 439 566L426 560Z"/>
  </g>
  <g id="bow" stroke-width="8">
    <path fill="url(#ribbon)" d="M412 521C355 480 310 471 326 546C308 612 353 584 412 557Z"/>
    <path fill="url(#ribbon)" d="M442 521C512 470 542 489 529 545C552 620 482 577 442 557Z"/>
    <path fill="none" stroke-width="6" d="M375 535Q394 531 410 539M445 539Q462 531 481 535"/>
    <path fill="#e3b0fa" d="M409 520Q416 510 442 515C456 517 453 555 445 561Q430 568 412 562C401 557 402 530 409 520Z"/>
  </g>`;

const flower = `
  <g id="flower">
    <path stroke-width="7" fill="#ff642c" d="M410 619C413 594 449 595 449 619C483 609 493 650 461 658C480 688 441 704 425 677C408 704 368 689 390 656C363 652 372 602 410 619Z"/>
    <circle cx="426" cy="647" r="15" stroke="none" fill="#ffcf4c"/>
  </g>`;

const badge = `
  <g id="red-cross">
    <circle cx="580" cy="616" r="45" fill="white" stroke-width="9"/>
    <path fill="#f91421" stroke="none" d="M570 584H590V605H610V625H590V648H570V625H550V605H570Z"/>
  </g>`;

// One grip for the heart, the volunteering flag and the registration sign.
const hand = `
  <g id="grip">
    <path fill="url(#wing)" stroke-width="9" d="M726 572C683 535 663 423 737 393C808 364 841 472 789 531Q761 561 726 572Z"/>
    <path fill="#ffaa0f" stroke="none" d="M702 521Q778 517 811 446Q818 528 728 566Q710 554 702 521Z"/>
    <path d="M729 355L757 353L786 597C790 621 756 625 754 604Z" fill="url(#rod)" stroke-width="9"/>
    <path fill="#8083cc" stroke="none" d="M760 602L782 599Q775 621 760 602"/>
    <path fill="#ffc835" stroke="none" d="M759 406C781 409 801 420 803 464L787 514L751 510L749 421Z"/>
    <path fill="url(#wing)" stroke-width="9" d="M762 407C708 428 699 475 727 481C708 512 751 526 775 523L777 529"/>
    <path stroke="none" fill="#ffb01a" d="M726 489C752 510 799 481 807 447Q797 507 769 519C736 516 725 507 726 489"/>
  </g>`;

const heartCrest = `
  <g id="heart-crest">
    <path fill="url(#heart)" stroke-width="10" d="M739 352C690 330 635 295 648 243C656 192 709 173 739 228C767 181 820 190 832 237C849 295 781 328 739 352Z"/>
    <path stroke="none" fill="white" d="M666 278L689 277L699 261Q702 258 704 262L711 283L719 271L732 275L748 232Q751 227 751 233L749 293L759 274L776 277L783 260Q786 254 788 260L799 278L812 277L815 283L795 288L786 272L780 284L765 283L742 328Q739 332 739 327L738 275L734 283L723 280L714 296Q711 303 708 295L700 274L695 285L667 283ZM668 235C668 222 689 205 696 211Q699 214 693 219Q681 225 675 236Q669 241 668 235"/>
    <g fill="#fffefd" stroke-width="8">
      <path d="M724 352C696 352 662 310 642 325C628 337 638 350 659 355C638 368 684 395 726 363Z"/>
      <path d="M762 353C804 343 818 304 839 321C853 335 842 345 823 351C840 364 803 394 758 363Z"/>
    </g>
    <g fill="#ffce39" stroke-width="6">
      <path d="M729 358C710 349 669 331 652 314C624 312 611 292 636 294C607 286 605 261 632 266C599 223 643 206 644 255Q643 265 650 277C667 269 665 284 667 297C679 296 684 303 684 319Q703 337 734 343Z"/>
      <path d="M755 344Q776 337 797 318C796 304 803 300 809 302C806 287 816 278 822 284Q829 271 829 258C820 215 862 204 860 233Q858 244 848 258C871 245 882 274 842 285C864 287 850 310 825 311C810 332 783 348 756 358Z"/>
      <circle cx="742" cy="358" r="19" stroke-width="7"/>
    </g>
  </g>`;

const redFlag = `
  <g id="flag">
    <path d="M716 220L741 218L763 407L735 420Z" stroke-width="9" fill="url(#rod)"/>
    <path d="M734 222L852 272Q866 281 853 289L748 333Z" fill="#ff2525" stroke-width="9"/>
    <path d="M742 229L837 270L746 251Z" fill="#ff4e46" stroke="none"/>
    <path d="M748 317L830 295L752 326Z" fill="#de1929" stroke="none"/>
    <circle cx="728" cy="220" r="22" fill="#ffc52e" stroke-width="9"/>
    <path d="M715 215Q721 204 731 208" stroke="#ffeb93" fill="none" stroke-width="6"/>
  </g>`;

const statusCheck = `
  <g id="status-check">
    <circle cx="740" cy="274" r="94" stroke-width="10" fill="#4cda97"/>
    <path fill="none" d="M653 281A87 87 0 0 0 818 315" stroke="#26bd83" stroke-width="7"/>
    <path fill="none" d="M678 221A77 77 0 0 1 727 198" stroke="#a4f5c1" stroke-width="7"/>
    <path d="M694 271L731 308L788 239" stroke="white" fill="none" stroke-width="24"/>
  </g>`;

const foldedSleeves = `
  <g id="sleeves">
    <path fill="url(#coat)" stroke-width="10" d="M206 428C165 499 138 563 164 635Q190 700 264 700L295 648C285 610 266 584 238 558M658 430C697 511 717 574 691 635Q676 692 603 700L564 648C575 608 591 586 620 563"/>
    <path stroke="none" fill="#e1dbf4" d="M160 577C171 630 220 666 273 655L263 685Q159 675 160 577M592 650C640 648 684 622 699 568C693 645 667 668 606 685Z"/>
  </g>`;

const holdingHands = `
  <g id="paws" transform="translate(8 25) scale(.98 1)">
    <path fill="url(#wing)" stroke-width="9" d="M214 650C203 621 235 576 264 578C306 581 338 639 303 660C281 674 235 671 214 650ZM632 649C643 624 620 580 589 579C547 578 512 636 545 659Q584 682 632 649Z"/>
    <path stroke="none" fill="#ffa412" d="M217 632C244 657 289 654 315 631Q313 664 268 664Q218 664 217 632M629 631C599 658 552 651 536 631C536 663 590 679 628 648Z"/>
  </g>`;

const box = `
  <g id="heart-box" stroke-width="9" transform="translate(0 94) scale(1 .895)">
    <path d="M307 545L338 522Q347 516 361 516H493Q506 516 513 523L552 557Q558 563 558 575V700Q558 718 540 718H314Q296 718 296 700V570Q295 555 307 545Z" fill="#f7aa4a"/>
    <path d="M304 563L346 523H508L552 563Z" stroke="none" fill="#ffbc6b"/>
    <path d="M296 564H557" stroke="#af5e28" stroke-width="8"/>
    <path d="M304 680Q310 699 335 700H543L550 695V706Q544 714 526 713H315C300 713 301 710 304 680" stroke="none" fill="#ee8a34"/>
    <path d="M403 522L386 564V594H450V564L467 522" fill="#ffdda0" stroke="none"/>
    <path d="M386 564H450V594H386Z" fill="#ffefc4" stroke="none"/>
    <path d="M428 624C400 588 364 621 388 650L425 684Q428 687 431 684L467 647C489 620 454 586 428 624Z" fill="#ff432f" stroke="#fffdf9" stroke-width="9"/>
  </g>`;

const die = `
  <g id="purple-die" stroke-width="9" transform="translate(26 124) scale(.94 .84)">
    <path fill="#fcf9ff" d="M412 509Q425 502 441 509L522 549Q540 558 540 578V655Q540 675 524 686L445 730Q426 739 409 730L325 684Q309 674 309 653V576Q309 556 325 549Z"/>
    <path stroke="none" fill="#e6d5ff" d="M319 560L414 513Q425 508 441 513L530 559L425 615Z"/>
    <path stroke="none" fill="#e6d8fb" d="M429 623L532 567V653Q535 671 520 683L440 727L429 729Z"/>
    <path d="M317 562L424 616L532 562M424 616L426 729" fill="none" stroke="#9170c0"/>
    <g fill="#332762" stroke="none">
      <ellipse cx="424" cy="562" rx="17" ry="10"/>
      <ellipse cx="346" cy="604" rx="12" ry="14" transform="rotate(-18 346 604)"/>
      <ellipse cx="371" cy="636" rx="12" ry="14" transform="rotate(-18 371 636)"/>
      <ellipse cx="396" cy="674" rx="12" ry="14" transform="rotate(-18 396 674)"/>
      <ellipse cx="497" cy="607" rx="12" ry="14" transform="rotate(20 497 607)"/>
      <ellipse cx="458" cy="669" rx="12" ry="14" transform="rotate(20 458 669)"/>
    </g>
  </g>`;

export function drawGuide(pose) {
  assert.ok(poses.includes(pose), 'Unknown guide pose');
  const carrying = pose === 'borrow' || pose === 'games';
  const prop = { welcome: heartCrest, events: redFlag, status: statusCheck, borrow: box, games: die }[pose];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="896" height="896" viewBox="-16 0 896 896">
    ${paints}
    <g stroke="${ink}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round">
      ${feetAndBody}${crown}${pose === 'games' ? smilingEyes : openEyes}${face}
      ${carrying ? '' : spreadSleeves}${jacket}${carrying ? foldedSleeves : ''}
      ${collarAndTie}
      ${carrying ? '' : flower}
      <g transform="translate(124 62) scale(.83)">${badge}</g>
      ${carrying ? prop + holdingHands : hand + prop}
    </g>
  </svg>`;
}

async function build() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const svg = args.includes('--svg-output') ? resolve(args[args.indexOf('--svg-output') + 1]) : null;
  if (svg) await mkdir(svg, { recursive: true });
  for (const name of poses) {
    const code = drawGuide(name);
    const file = join(output, 'guide-' + name + '.webp');
    const buffer = await sharp(Buffer.from(code), { density: 144 }).resize(896, 896).webp({ lossless: true, effort: 5 }).toBuffer();
    if (check) {
      const decode = data => sharp(data).raw().toBuffer();
      const [actual, expected] = await Promise.all([readFile(file).then(decode), decode(buffer)]);
      assert.ok(actual.equals(expected), 'Review the generated artwork for ' + name);
    } else {
      await writeFile(file, buffer);
    }
    if (svg) await writeFile(join(svg, 'guide-' + name + '.svg'), code + '\n');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await build();
