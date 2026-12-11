'use client';

/**
 * The outreach plaza's whole content model, ported verbatim from
 * public/app/portal/pages/outreach.js:16-21 (four channels) and :40-44 (three
 * service steps).
 *
 * This page is a four-channel ENTRY surface: the native module is 46 lines, makes
 * no request, reads no session and embeds no showcase stream (`outreach.js:13`).
 * The `/api/public/showcase` projection still listed in PORTAL_PREFETCH is a
 * leftover of the merged layout and is not a data source for this page, so there
 * is no feed to invent and no async region to gate.
 *
 * Deriving the model resolves each native icon name through `shellIcon`, which
 * renders the house stroke set (unknown names fall back to `info`, never to a
 * stray arrow).
 */
import type { LucideIcon } from 'lucide-react';
import { shellIcon } from '@/components/shell/icons';

export interface OutreachChannel {
  title: string;
  description: string;
  detail: string;
  href: string;
  Icon: LucideIcon;
}

export interface OutreachStep {
  /** Rendered as `${index + 1}. ${title}` — the number is part of the heading. */
  title: string;
  description: string;
  Icon: LucideIcon;
}

export interface OutreachModel {
  channels: readonly OutreachChannel[];
  steps: readonly OutreachStep[];
}

/** Order is contractual: 投稿专栏 · 影像作品 · 任务申领 · 宣传展示. */
const CHANNELS: readonly { title: string; iconName: string; description: string; detail: string; href: string }[] = [
  {
    title: '投稿专栏',
    iconName: 'edit',
    description: '文字投稿与文创设计两个入口，同一页切换提交。',
    detail: '文字稿件 · 文创设计 · 笔名或实名',
    href: '/submit',
  },
  {
    title: '影像作品',
    iconName: 'camera',
    description: '按中心与活动归档上传现场照片，也可整包上传素材压缩包。',
    detail: '中心归档 · 压缩包整包 · 留用标记 · 精选送审',
    href: '/photos',
  },
  {
    title: '任务申领',
    iconName: 'sparkle',
    description: '认领宣传任务，按技能星级匹配心愿清单。',
    detail: '任务发布 · 心愿清单 · 星级匹配',
    href: '/tasks',
  },
  {
    title: '宣传展示',
    iconName: 'megaphone',
    description: '公众号推文与文创作品汇成一块公开展示墙。',
    detail: '公开可见 · 分组卡片 · 点击直达原文',
    href: '/showcase',
  },
];

const STEPS: readonly { title: string; description: string; iconName: string }[] = [
  { title: '选择板块', description: '准备稿件、照片或认领任务。', iconName: 'file' },
  { title: '提交审核', description: '由负责同学确认内容。', iconName: 'check' },
  { title: '查看进度', description: '在会员中心查看审核结果。', iconName: 'inbox' },
];

export function deriveOutreachModel(): OutreachModel {
  return {
    channels: CHANNELS.map(({ iconName, ...channel }) => ({ ...channel, Icon: shellIcon(iconName) })),
    steps: STEPS.map(({ iconName, ...step }) => ({ ...step, Icon: shellIcon(iconName) })),
  };
}