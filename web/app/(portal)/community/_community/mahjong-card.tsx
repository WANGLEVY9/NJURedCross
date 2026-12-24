'use client';

import { useState } from 'react';
import { ButtonLink } from '@/components/ui/button';
import { shellIcon } from '@/components/shell/icons';
import './mahjong-entry.css';

const SparkleIcon = shellIcon('sparkle');
const ArrowRightIcon = shellIcon('arrowRight');

export function MahjongCard() {
  const [loaded, setLoaded] = useState(false);
  return (
    <article className="community-program community-program--mahjong" id="mahjong-entry">
      <div className="program__cover" aria-hidden="true">
        <div className={`community-art community-art--mahjong${loaded ? ' has-porcelain' : ''}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="mj-entry-art" src="/assets/mahjong/entry.webp" alt="" loading="lazy"
            ref={img => { if (img?.complete && img.naturalWidth > 0) setLoaded(true); }}
            decoding="async" onLoad={() => setLoaded(true)} onError={() => setLoaded(false)} />
          <div className="mj-entry-tiles">
            <span className="mj-entry-tile mj-entry-tile--red">一萬</span>
            <span className="mj-entry-tile mj-entry-tile--green">發</span>
            <span className="mj-entry-tile mj-entry-tile--blue">九筒</span>
          </div>
        </div>
      </div>
      <div className="community-program__top"><span>一桌两玩 · 四人联机</span><SparkleIcon className="ico" /></div>
      <div className="community-program__copy">
        <h2>南小红麻将 · 胡言乱语</h2>
        <p>推倒胡与四川血战到底，开桌前自由选择。</p>
        <p className="community-program__description">和电脑练习，或邀请三位同学同桌对局。</p>
      </div>
      <div className="community-program__participation">
        <span className="community-program__status">无需登录即可试玩</span>
        <div className="community-program__actions">
          <ButtonLink href="/games/mahjong" variant="primary" iconAfter={ArrowRightIcon}>进入游戏</ButtonLink>
        </div>
      </div>
      <details className="community-program__privacy">
        <summary>两种玩法</summary>
        <ul>
          <li>推倒胡使用 136 张牌，含字牌，可以吃、碰、杠、和。</li>
          <li>血战到底使用 108 张数牌。开局定缺，不能吃牌，和牌后其余玩家继续。</li>
        </ul>
      </details>
    </article>
  );
}
