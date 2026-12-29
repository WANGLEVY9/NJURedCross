'use client';

/** Static orientation page. The links lead straight to the corresponding service. */
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { ButtonLink } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { timeBrowserPhase } from '@/lib/telemetry';
import { ArrowUpRight, ChevronLeft } from 'lucide-react';
import { ShellLink } from '@/components/shell/shell-link';
import { SignArt } from '@/components/portal/campus-symbol';

const services = [
  { icon: 'events', title: '活动报名', note: '按校区和时间找活动，选择合适的志愿服务场次。', href: '/events' },
  { icon: 'status', title: '志愿记录', note: '查询报名进度、签到情况和个人志愿时长。', href: '/me?view=records' },
  { icon: 'borrow', title: '物资借还', note: '查询库存、申请借用，活动结束后登记归还。', href: '/materials' },
  { icon: 'submit', title: '投稿与影像', note: '分享文章和文创，归档照片，也可以认领宣传任务。', href: '/outreach' },
  { icon: 'games', title: '同伴活动', note: '写下祝福、参加早安晚安计划，或和朋友玩桌游。', href: '/community' },
] as const;

export function AboutView() {
  const pathname = usePathname();
  const route = pathname || '/about';

  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [route]);

  return (
    <div className="view about-page shell-container">
      <div className="about-formpage">
        <header className="about-heading">
          <ShellLink href="/"><ChevronLeft aria-hidden size={17} />返回首页</ShellLink>
          <h1>南京大学红十字会</h1>
          <p>从急救培训、无偿献血宣传到社区陪伴，和我们一起，把关怀带到日常生活中。</p>
          <SignArt name="welcome" />
        </header>
        <section aria-labelledby="about-services">
          <h2 id="about-services">在这里可以做什么？</h2>
          <ul className="about-directions">
            {services.map(({ icon, title, note, href }) => (
              <li key={href}>
                <ShellLink href={href}>
                  <SignArt name={icon} />
                  <span><strong>{title}</strong>{note}</span>
                  <ArrowUpRight size={21} aria-hidden />
                </ShellLink>
              </li>
            ))}
          </ul>
        </section>
        <Panel title="联系与反馈">
          <p className="about-prose">如需调整报名或更正资料，请联系活动负责人。遇到网站问题，可以通过顶部导航里的「问题反馈」告诉我们。</p>
        </Panel>
        <div className="about-actions">
          <ButtonLink href="/events" variant="primary">
            浏览活动
          </ButtonLink>
          <ButtonLink href="/status">查询报名</ButtonLink>
        </div>
      </div>
    </div>
  );
}
