'use client';

/**
 * 单个展示板 — port of showcase-board.js:87-99 (`boardSection`).
 *
 * Board head (h2 + `${total} 件`), then one section per server-side group
 * (h3 + `${items.length} 条`) over the card grid. A board with no groups renders
 * nothing at all, which is how native keeps an empty half of the wall from
 * leaving a stray heading behind.
 */
import { DesignCard, ShowcaseCard } from './showcase-cards';
import type { ShowcaseBoard } from './showcase-model';

export interface BoardSectionProps {
  board: ShowcaseBoard;
  kind: 'post' | 'design';
}

export function BoardSection({ board, kind }: BoardSectionProps) {
  if (!board.groups?.length) return null;
  const Card = kind === 'design' ? DesignCard : ShowcaseCard;
  return (
    <section className="showcase-board" data-board={kind}>
      <div className="showcase-board__head">
        <h2 className="t-h2">{board.title}</h2>
        <span className="t-caption t-faint">{`${board.total} 件`}</span>
      </div>
      {board.groups.map((group, groupIndex) => (
        <section className="showcase-group" key={group.name}>
          <div className="showcase-group__head">
            <h3 className="t-h3">{group.name}</h3>
            <span className="t-caption t-faint">{`${group.items.length} 条`}</span>
          </div>
          <div className="showcase-grid">
            {group.items.map((item, itemIndex) => (
              // 首屏第一组的前四张封面立即加载：展示墙是公开首屏路由，
              // 其余封面保持 lazy，滚动到时才取字节。
              <Card key={item.id} item={item} eager={groupIndex === 0 && itemIndex < 4} />
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}