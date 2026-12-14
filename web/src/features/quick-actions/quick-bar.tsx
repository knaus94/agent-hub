import { TextCursorInput, Zap } from 'lucide-react';
import type { AgentKind, Command } from '../../shared/protocol.ts';
import { useHub } from '../../entities/hub/hub-store';
import { t } from '../../shared/i18n';
import { QuickManager } from './quick-manager';
import { offered } from './model';
import './quick-bar.css';

// The user's quick actions for this chat, one tap each: sent as they are, or put in the composer to finish.
export function QuickBar({
   draft,
   agent,
   commands,
   lookup,
   onSend,
   onInsert,
   disabled = false,
}: {
   draft: string;
   agent: AgentKind | null;
   commands: Command[];
   lookup?: (query: string) => Promise<Command[]>;
   onSend: (text: string) => void;
   onInsert: (text: string, position?: 'start') => void;
   disabled?: boolean;
}) {
   const actions = useHub((state) => state.quick).filter((action) => offered(action, agent, commands));
   const run = (text: string, send: boolean, position?: 'start') => (send ? onSend(text) : onInsert(text, position));
   return (
      <div className="quick-bar" role="group" aria-label={t('quick.title')}>
         <QuickManager lookup={lookup} draft={draft} actions={actions} commands={commands} onRun={run} disabled={disabled} />
         <div className="quick-bar-shortcuts">
            {actions.map((action) => {
               const Icon = action.send ? Zap : TextCursorInput;
               return (
                  <button
                     key={action.id}
                     className="quick-bar-action"
                     type="button"
                     disabled={disabled}
                     aria-label={t(action.send ? 'quick.sendNamed' : 'quick.insertNamed', { name: action.label })}
                     title={action.text}
                     onClick={() => run(action.text, action.send)}
                  >
                     <Icon className="quick-bar-icon" aria-hidden="true" />
                     <span className="quick-bar-label">{action.label}</span>
                  </button>
               );
            })}
         </div>
      </div>
   );
}
