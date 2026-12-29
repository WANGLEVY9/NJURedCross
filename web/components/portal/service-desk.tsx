import { ArrowRight, Clock3 } from 'lucide-react';
import { ShellLink } from '@/components/shell/shell-link';
import { graphics } from './service-art';

type Service = {
  title: string;
  description: string;
  detail: string;
  href: string;
  disabled?: boolean;
};
const short: Record<string, string> = {
  '/submit': '文字稿件、文创设计',
  '/photos': '上传照片或压缩包',
  '/tasks': '按技能认领任务',
  '/showcase': '看推文、赏文创',
  '/materials/borrow': '查库存、提交借用',
  '/materials/return': '关联借用单，可分次归还',
  '/materials/reimburse': '填明细、上传凭证',
  '/materials/rooms': '暂未开放',
};

export function ServiceDesk({ items, materials = false }: { items: readonly Service[]; materials?: boolean }) {
  return (
    <section className="folio-desk" aria-label={materials ? '物资服务' : '选择板块'}>
      <div className="folio-heading">
        <h2>{materials ? '后勤服务' : '创作与分享'}</h2>
        {materials ? (
          <ShellLink href="/materials/return">查看归还记录 <ArrowRight aria-hidden /></ShellLink>
        ) : (
          <ShellLink href="/me?view=skills">登记我的技能 <ArrowRight aria-hidden /></ShellLink>
        )}
      </div>
      <div className="folio-services">
        {items.map(({ title, description, href, detail, disabled }) => {
          const Graphic = graphics[href as keyof typeof graphics] ?? graphics['/submit'];
          const body = (
            <>
              <span className="desk-visual">
                <Graphic />
                <span className="desk-arrow">{disabled ? <Clock3 aria-hidden /> : <ArrowRight aria-hidden />}</span>
              </span>
              <h3>{title}</h3>
              <p className="desk-text">{description}</p>
              <p className="desk-micro">{short[href] ?? description}</p>
              <span className="desk-note">{detail}</span>
            </>
          );
          return disabled ? (
            <div key={href} className="desk-link" aria-disabled="true">{body}</div>
          ) : (
            <ShellLink key={href} className="desk-link" href={href}>{body}</ShellLink>
          );
        })}
      </div>
    </section>
  );
}
