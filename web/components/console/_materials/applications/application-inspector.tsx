'use client';

/**
 * 借用申请 inspector（S2 独占）—— materials-preview.js:775-859
 *
 * 一律走 useConsoleChrome().openInspector（spec §1.5），不自建右侧栏。
 * flash 用 bits.tsx 的 notifyMaterials 中继：窄屏 inspector 也走 Drawer，
 * body 会被投影到 ConsoleShell 之外，useFlash 在那里拿不到 provider。
 *
 * 「剩余待核销」刻意用 returnProgress() 而不是 outstandingQuantity（MP:806、spec §3.2）：
 * unverified 时后者是 null，前者退回申请件数，这是展示兜底，不是缺陷。
 * D11：审批通过 / 不通过 / 出库 / 归还成功后都 refreshTodos()。
 * D13：归还按钮在原出库资产查不到时 disabled + title，前置守卫是第二道防线。
 */
import type { ReactElement } from 'react';
import { applicationActions, returnProgress } from '@njuredcross/shared/materials-model';
import * as fmt from '@njuredcross/shared/format';
import { DefinitionList } from '@/components/console/_activity/activity-bits';
import type { InspectorConfig } from '@/components/console/chrome';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { confirmAction } from '@/components/ui/overlay';
import { approve } from '../api';
import { ApplicationStatus, CopyableCode, notifyMaterials } from '../bits';
import type { InventoryItem, MaterialApplication } from '../model';
import type { FulfilmentMode } from './fulfilment-drawer';

const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const CloseIcon = CONSOLE_ICONS.close ?? FALLBACK_ICON;
const UploadIcon = CONSOLE_ICONS.upload ?? FALLBACK_ICON;
const DownloadIcon = CONSOLE_ICONS.download ?? FALLBACK_ICON;
const AlertIcon = CONSOLE_ICONS.alert ?? FALLBACK_ICON;

/** MP:787 / :1011 —— 审批徽标的文案与 tone 映射，表格与 inspector 共用。 */
export function approvalBadge(application: MaterialApplication): { label: string; tone: BadgeTone } {
  return {
    label: application.approvalMode === 'automatic' ? '自动通过' : application.approval,
    tone: application.approval === '审批通过' ? 'success' : ['审批不通过', '待审核'].includes(application.approval) ? 'error' : 'warning',
  };
}

export interface ApplicationInspectorContext {
  inventory: InventoryItem[];
  reload: () => Promise<void>;
  refreshTodos: () => Promise<void>;
  openInspector: (config: InspectorConfig) => void;
  closeInspector: () => void;
  openReject: (application: MaterialApplication, onDone: () => void) => void;
  openFulfilment: (application: MaterialApplication, mode: FulfilmentMode, onDone: () => void) => boolean;
  goToCheckout: (application: MaterialApplication) => void;
  onClose?: () => void;
}

/** MP:808-818 —— 互斥优先级从上到下，不许调换。 */
function nextStep(application: MaterialApplication, canApprove: boolean, canCheckout: boolean, canReturn: boolean): ReactElement {
  if (application.syncPending) {
    return (
      <Notice tone="warning" title="需要恢复同步">
        流水已经记录，申请状态尚未同步。请到出入库流水重试同步，再继续操作，避免重复扣增库存。
      </Notice>
    );
  }
  if (
    application.returnProgress === 'unverified'
    || (!application.assetCode && (application.actualBorrowDate || String(application.status).includes('借出')))
  ) {
    return (
      <Notice tone="warning" title="历史借还资料待核实">
        这张历史申请的出库资产或归还数量无法完整核实，无法安全登记归还，请先核查流水。
      </Notice>
    );
  }
  if (canApprove) {
    return (
      <Notice tone="info" title="下一步：审批">
        审批通过后才能出库。通过不需要填写理由；不通过必须说明原因，理由会写回 SeaTable。
      </Notice>
    );
  }
  if (applicationActions(application).needsCheckoutVerification) {
    return (
      <Notice tone="warning" title="申请物资待核实">
        原申请没有唯一的关联物资，请先核对申请记录，再登记出库。
      </Notice>
    );
  }
  if (canCheckout) {
    return (
      <Notice tone="info" title="下一步：登记出库">
        出库需要绑定库存资产编码并上传现场照片，系统会同时写入流水与申请状态。
      </Notice>
    );
  }
  if (canReturn) {
    return (
      <Notice tone="info" title="下一步：登记归还">
        归还按「实际归还数量 + 损耗数量」判断是否结清；存在损耗时会保留异常状态进入关注队列。
      </Notice>
    );
  }
  return <Notice tone="neutral">这张申请单当前没有待执行的动作。</Notice>;
}

export function showApplicationInspector(application: MaterialApplication, context: ApplicationInspectorContext): void {
  const { inventory, reload, refreshTodos, openInspector, closeInspector, openReject, openFulfilment, goToCheckout, onClose } = context;
  const { canApprove, canCheckout, canReturn } = applicationActions(application);
  const approval = approvalBadge(application);
  const progress = returnProgress(application);
  const originalItem = inventory.find((item) => item.code === application.assetCode);
  const returnBlocked = !originalItem;

  const afterWrite = () => {
    closeInspector();
    void reload();
    void refreshTodos();
  };

  const body = (
    <div className="stack-4 mt-app-inspector">
      <div className="row-3 row-wrap">
        <ApplicationStatus status={application.status} />
        <Badge tone={approval.tone}>{approval.label}</Badge>
        {application.overdueDays ? <Badge tone="error" icon={AlertIcon}>{`逾期 ${application.overdueDays} 天`}</Badge> : null}
        {String(application.returnStatus).includes('物品缺失') ? <Badge tone="error">归还异常</Badge> : null}
        {application.syncPending ? <Badge tone="warning">状态待同步</Badge> : null}
      </div>
      <hr className="border-line" />
      <DefinitionList
        items={[
          ['申请单号', <CopyableCode key="code" value={application.code} />],
          ['申请人', application.applicant],
          ['借用物资', application.items],
          ['审批方式', application.approvalMode === 'automatic' ? '马甲免人工审批' : '人工审批'],
          ['借用件数', `${application.quantity} 件`],
          ['拟借用', fmt.date(application.plannedBorrowDate)],
          ['拟归还', fmt.date(application.plannedReturnDate)],
          ['实际借出', fmt.date(application.actualBorrowDate)],
          ['实际归还', fmt.date(application.actualReturnDate)],
          ['归还状态', fmt.text(application.returnStatus, '未登记')],
          ['原出库资产', application.assetCode || '未关联'],
          ['累计归还 / 损耗', `${application.returnedQuantity ?? 0} / ${application.lossQuantity ?? 0} 件`],
          ['剩余待核销', `${progress.outstanding} 件`],
        ]}
      />
      {nextStep(application, canApprove, canCheckout, canReturn)}
    </div>
  );

  const footer = (
    <div className="stack-2">
      {canApprove ? (
        <div className="row-2 row-wrap">
          <Button
            variant="primary"
            size="sm"
            icon={CheckIcon}
            onClick={async () => {
              const confirmed = await confirmAction({
                title: '确认审批通过？',
                description: `${application.applicant} 申请借用「${application.items}」，用途：${application.purpose}。通过后即可登记出库。`,
                confirmLabel: '审批通过',
              });
              if (!confirmed) return;
              try {
                await approve(application.id);
                notifyMaterials({ tone: 'success', title: '已审批通过', message: application.purpose });
                afterWrite();
              } catch (caught) {
                notifyMaterials({
                  tone: 'error',
                  title: '审批未完成',
                  message: (caught as Error)?.message || '请稍后重试。',
                });
              }
            }}
          >
            审批通过
          </Button>
          <Button
            variant="danger"
            size="sm"
            icon={CloseIcon}
            onClick={() => openReject(application, afterWrite)}
          >
            不通过
          </Button>
        </div>
      ) : null}
      {canCheckout ? (
        <Button
          variant="primary"
          size="sm"
          block
          icon={UploadIcon}
          onClick={() => {
            closeInspector();
            goToCheckout(application);
          }}
        >
          登记出库
        </Button>
      ) : null}
      {canReturn ? (
        <Button
          variant="primary"
          size="sm"
          block
          icon={DownloadIcon}
          disabled={returnBlocked}
          title={returnBlocked ? '原出库资产不在当前台账中，请先核查历史流水。' : undefined}
          onClick={() => openFulfilment(application, 'return', afterWrite)}
        >
          登记归还
        </Button>
      ) : null}
    </div>
  );

  openInspector({
    eyebrow: '借用申请',
    title: application.purpose,
    subtitle: `${application.code} · ${application.applicant}`,
    body,
    footer,
    onClose,
  });
}