import { useEffect, useState } from 'react';
import { Plus, Settings2 } from 'lucide-react';
import type { Command, QuickAction } from '../../shared/protocol.ts';
import { t } from '../../shared/i18n';
import { PickerSearch } from '../pickers/picker-search';

export function QuickPicker({
   actions,
   commands,
   lookup,
   onRun,
   onManage,
   onAdd,
   disabled,
}: {
   actions: QuickAction[];
   commands: Command[];
   lookup?: (query: string) => Promise<Command[]>;
   onRun: (text: string, send: boolean, position?: 'start') => void;
   onManage?: () => void;
   onAdd?: () => void;
   disabled: boolean;
}) {
   const [query, setQuery] = useState('');
   const term = query.trim().toLowerCase();
   const [found, setFound] = useState<{ term: string; commands: Command[] } | null>(null);
   useEffect(() => {
      if (!lookup) return;
      let current = true;
      const timer = setTimeout(
         () =>
            void lookup(term).then((commands) => {
               if (current) setFound({ term, commands });
            }),
         150,
      );
      return () => {
         current = false;
         clearTimeout(timer);
      };
   }, [lookup, term]);
   const agentCommands = lookup ? (found?.term === term ? found.commands : []) : commands;
   const searching = lookup && found?.term !== term;
   const groups = [
      {
         title: t('quick.saved'),
         position: undefined,
         items: actions.map(({ id, label, text, send }) => ({ id, label, detail: text, text, send })),
      },
      {
         title: t('quick.suggestions'),
         position: 'start' as const,
         items: agentCommands.map(({ name, description, hint }) => ({
            id: name,
            label: '/' + name,
            detail: [hint, description].filter(Boolean).join(' '),
            text: '/' + name + ' ',
            send: false,
         })),
      },
   ].map((group) => ({
      ...group,
      items: group.items.filter(({ label, detail }) => (label + ' ' + detail).toLowerCase().includes(term)),
   }));

   return (
      <div className="quick-picker">
         {(lookup || actions.length > 0 || commands.length > 0) && <PickerSearch label={t('quick.search')} value={query} onChange={setQuery} />}
         {groups.every((group) => group.items.length === 0) && (
            <p className="quick-manager-empty" role="status">
               {t(searching ? 'chat.loading' : term ? 'quick.noMatches' : 'quick.empty')}
            </p>
         )}
         {groups
            .filter((group) => group.items.length > 0)
            .map(({ title, items, position }) => (
               <section key={title}>
                  <h3 className="quick-picker-heading">{title}</h3>
                  <ul className="picker-options">
                     {items.map((item) => (
                        <li key={item.id}>
                           <button type="button" className="picker-option" disabled={disabled} onClick={() => onRun(item.text, item.send, position)}>
                              <span className="picker-option-text">
                                 <span className="picker-option-name">{item.label}</span>
                                 {item.detail && (
                                    <span className="picker-option-detail" title={item.detail}>
                                       {item.detail}
                                    </span>
                                 )}
                              </span>
                              <span className="quick-picker-mode">{t(item.send ? 'quick.send' : 'quick.insert')}</span>
                           </button>
                        </li>
                     ))}
                  </ul>
               </section>
            ))}
         <div className="quick-picker-actions">
            {onManage && (
               <button type="button" className="picker-chip" onClick={onManage}>
                  <Settings2 className="picker-chip-icon" aria-hidden="true" />
                  {t('quick.manage')}
               </button>
            )}
            <button type="button" className="picker-chip" disabled={!onAdd} onClick={onAdd}>
               <Plus className="picker-chip-icon" aria-hidden="true" />
               {t('quick.add')}
            </button>
         </div>
      </div>
   );
}
