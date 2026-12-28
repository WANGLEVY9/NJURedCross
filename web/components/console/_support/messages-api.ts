'use client';

import { request } from '@/lib/api';

const ROOT = '/api/community/messages';

export type MessageStatus = '已发布' | '草稿' | '已下架';

export interface MessageItem {
  id: string;
  content: string;
  author: string;
  source?: string;
  status: MessageStatus;
  updatedAt?: string;
}

export interface MessagesPayload {
  ok: boolean;
  ready: boolean;
  items: MessageItem[];
}

export interface MessageDraft {
  content: string;
  author: string;
  source: string;
}

export function readMessages(): Promise<MessagesPayload> {
  return request<MessagesPayload>(ROOT);
}

/** messages.js:104-108 — a save always lands as 草稿, never straight to the wall. */
export function saveMessage(id: string | null, draft: MessageDraft): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(id ? `${ROOT}/${id}` : ROOT, {
    method: id ? 'PATCH' : 'POST',
    body: { ...draft, status: '草稿' },
  });
}

/** messages.js:127 — the whole row is sent back with only the status changed. */
export function setMessageStatus(item: MessageItem, status: MessageStatus): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`${ROOT}/${item.id}`, { method: 'PATCH', body: { ...item, status } });
}