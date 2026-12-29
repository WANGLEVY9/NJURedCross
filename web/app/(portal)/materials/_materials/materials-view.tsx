'use client';

/**
 * Materials plaza hub — port of public/app/portal/pages/materials-preview.js.
 *
 * The route is public and unguarded (main.js:147 carries no guard), renders a
 * framed hero plus one row of four service cards, and issues no page-level
 * request: the copy and the cards are compile-time constants. Session, module
 * and resource telemetry belong to the shell, so this page only times its own
 * derivation and first paint.
 *
 * The hero is the shared PlazaHero, never the home banner: it keeps one frame,
 * gates the swap on the bytes arriving and cleans up its interval and
 * visibilitychange listener on unmount (native drops `dispose`, defect P1).
 */
import { useEffect, useState } from 'react';
import { MATERIALS_SLIDES } from '@njuredcross/shared/plaza-slides';
import { PlazaHero } from '@/components/portal/plaza-hero';
import { PlazaFlow } from '@/components/portal/plaza-flow';
import { ButtonLink } from '@/components/ui/button';
import { shellIcon } from '@/components/shell/icons';
import { timeBrowserPhase } from '@/lib/telemetry';
import { ServiceCards } from './service-cards';
import { deriveServiceCards, type ServiceCard } from './services';

const PlusIcon = shellIcon('plus');
const FileIcon = shellIcon('file');

const FLOW_STEPS = [
  { title: '选择物资', description: '浏览可借物资与器材，或发起报销。' },
  { title: '提交申请', description: '填写借用单或报销明细并上传凭证。' },
  { title: '审核登记', description: '管理员核对实物与金额后出库或受理。' },
  { title: '归还核销', description: '按时归还并核对数量，报销审核入账。' },
] as const;

const ALBUM = [...MATERIALS_SLIDES.slice(2), ...MATERIALS_SLIDES.slice(0, 2)];

export function MaterialsView() {
  // Derived synchronously so the cards are in the very first paint — they never
  // wait on a session or a fetch, and a missing photograph cannot hide them.
  const [cards, setCards] = useState<ServiceCard[]>(() => deriveServiceCards());

  useEffect(() => {
    void timeBrowserPhase('/materials', 'render', () => {
      setCards(deriveServiceCards());
    });
  }, []);

  useEffect(() => {
    void timeBrowserPhase(
      '/materials',
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, []);

  return (
    <div className="view materials-page plaza-page plaza-surface shell-container">
      <PlazaHero
        edition="materials"
        slides={ALBUM}
        eyebrow="NJU RED CROSS · 物资广场"
        ariaLabel="物资广场精选"
        title="每一件物资，都服务一场公益"
        motto="借用 · 归还 · 报销"
        description={'借用和归还物资、登记活动报销，\n在这里办理活动所需的后勤事务。'}
        actions={
          <>
            <ButtonLink href="/materials/borrow" variant="primary" icon={PlusIcon}>
              申请借用
            </ButtonLink>
            <ButtonLink href="/materials/reimburse" variant="secondary" icon={FileIcon}>
              办理报销
            </ButtonLink>
          </>
        }
      />
      <ServiceCards cards={cards} />
      <PlazaFlow label="参与流程" steps={FLOW_STEPS} />
    </div>
  );
}