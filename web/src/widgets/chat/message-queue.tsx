import { useId } from 'react';
import { ArrowUp, Pencil, X } from 'lucide-react';
import { post } from '../../entities/hub/hub-store';
import { t } from '../../shared/i18n';
import type { Command, QueueItem, SessionSummary } from '../../shared/protocol.ts';
import { QueueEditor } from './queue-editor';
import './message-queue.css';

export function MessageQueue({
   items,
   session,
   commands,
   connected,
}: {
   items: QueueItem[];
   session: SessionSummary;
   commands: Command[];
   connected: boolean;
}) {
   const titleId = useId();
   if (items.length === 0) return null;
   return (
      <div className="message-queue">
         <div className="message-queue-title" id={titleId}>
            {t('queue.title')}
         </div>
         <ol className="message-queue-list" aria-labelledby={titleId}>
            {items.map((item) => {
               if (item.editor === 'self')
                  return (
                     <li className="message-queue-item" key={item.id}>
                        <QueueEditor sessionId={session.id} item={item} connected={connected} />
                     </li>
                  );
               const label = [item.text, ...(item.files ?? [])].filter(Boolean).join(' — ');
               const command = commands.some((cmd) => `/${cmd.name}` === item.text.trim().split(/\s/)[0]);
               return (
                  <li className="message-queue-item" key={item.id}>
                     <div className="message-queue-body">
                        <span className="message-queue-text">{label}</span>
                        {item.editor && <span className="message-queue-review">{t('queue.editing')}</span>}
                        {item.review && <span className="message-queue-review">{t('queue.review')}</span>}
                     </div>
                     <button
                        type="button"
                        className="message-queue-action"
                        title={t('queue.edit')}
                        aria-label={t('queue.edit')}
                        disabled={!connected || !!item.editor}
                        onClick={() => post({ type: 'queue-edit', sessionId: session.id, entryId: item.id })}
                     >
                        <Pencil aria-hidden="true" />
                     </button>
                     <button
                        className="message-queue-action"
                        type="button"
                        title={t('composer.now')}
                        aria-label={t('composer.now')}
                        disabled={!connected || !!item.editor || !session.online || (session.status === 'running' && command)}
                        onClick={() => post({ type: 'queue-now', sessionId: session.id, entryId: item.id })}
                     >
                        <ArrowUp aria-hidden="true" />
                     </button>
                     <button
                        className="message-queue-action"
                        type="button"
                        disabled={!connected || !!item.editor}
                        title={t('queue.remove')}
                        aria-label={t('queue.remove')}
                        onClick={() => post({ type: 'queue-remove', sessionId: session.id, entryId: item.id })}
                     >
                        <X aria-hidden="true" />
                     </button>
                  </li>
               );
            })}
         </ol>
      </div>
   );
}
