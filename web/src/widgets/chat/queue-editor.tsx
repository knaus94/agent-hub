import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { post } from '../../entities/hub/hub-store';
import { editQueuedMessage } from '../../features/composer/attachments';
import { t } from '../../shared/i18n';
import type { QueueItem } from '../../shared/protocol.ts';

export function QueueEditor({ sessionId, item, connected }: { sessionId: string; item: QueueItem; connected: boolean }) {
   const [text, setText] = useState(item.text);
   const [saving, setSaving] = useState(false);
   const [failed, setFailed] = useState(false);
   const cancel = () => post({ type: 'queue-cancel-edit', sessionId, entryId: item.id });
   return (
      <form
         className="message-queue-editor"
         onSubmit={async (event) => {
            event.preventDefault();
            if (saving || !connected || (!text.trim() && !item.files?.length)) return;
            setSaving(true);
            setFailed(false);
            try {
               await editQueuedMessage(sessionId, item.id, text);
            } catch {
               setSaving(false);
               setFailed(true);
            }
         }}
      >
         <div className="message-queue-body">
            <textarea
               autoFocus
               rows={2}
               className="message-queue-input"
               aria-label={t('queue.edit')}
               value={text}
               disabled={!connected || saving}
               onChange={(event) => setText(event.target.value)}
               onKeyDown={(event) => {
                  if (event.key === 'Escape') cancel();
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                     event.preventDefault();
                     event.currentTarget.form?.requestSubmit();
                  }
               }}
            />
            {item.files?.length && <span className="message-queue-text">{item.files.join(', ')}</span>}
            {failed && (
               <span className="message-queue-review" role="alert">
                  {t('failed.queue-failed')}
               </span>
            )}
         </div>
         <button
            type="submit"
            className="message-queue-action"
            title={t('quick.save')}
            aria-label={t('quick.save')}
            disabled={!connected || saving || (!text.trim() && !item.files?.length)}
         >
            <Check aria-hidden="true" />
         </button>
         <button
            type="button"
            className="message-queue-action"
            title={t('quick.cancel')}
            aria-label={t('quick.cancel')}
            disabled={!connected || saving}
            onClick={cancel}
         >
            <X aria-hidden="true" />
         </button>
      </form>
   );
}
