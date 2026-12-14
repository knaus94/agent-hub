import { Check, ChevronDown, GitBranch, GitBranchPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { BranchOption } from '../../shared/protocol.ts';
import { t } from '../../shared/i18n';
import { Sheet } from '../../shared/ui/sheet';
import { PickerSearch } from './picker-search';
import './pickers.css';

// The branch a new chat works on, a chip beside the project's: the one the project's directory is on, or any other in
// a worktree of its own that the hub finds or makes. A name that is no branch yet makes a new one from the current.
// It stays out of the composer: from there, submitting its search would reach the composer's form and send.
export function BranchPicker({
   current,
   branches,
   value,
   onOpen,
   onChange,
}: {
   current: string | null;
   branches: BranchOption[];
   // null is the project's own directory.
   value: string | null;
   onOpen: () => void;
   onChange: (branch: string | null) => void;
}) {
   const [open, setOpen] = useState(false);
   const [query, setQuery] = useState('');
   const name = query.trim();
   // The project's own branch first, the way back from a worktree; the rest as the hub lists them, the latest first.
   const listed = branches.toSorted((a, b) => Number(b.name === current) - Number(a.name === current));
   const shown = name ? listed.filter((option) => option.name.toLowerCase().includes(name.toLowerCase())) : listed;
   const fresh = name !== '' && !branches.some((option) => option.name === name);
   const chosen = value ?? current;

   const close = () => {
      setOpen(false);
      setQuery('');
   };
   const choose = (branch: string) => {
      onChange(branch === current ? null : branch);
      close();
   };
   // Enter takes the branch named so, or a new name that nothing listed resembles: "fix" may well mean "fix-typo".
   const submit = (event: FormEvent) => {
      event.preventDefault();
      if (name && (!fresh || shown.length === 0)) choose(name);
   };

   return (
      <>
         <button
            className="picker-chip"
            type="button"
            onClick={() => {
               onOpen();
               setOpen(true);
            }}
            aria-haspopup="dialog"
         >
            <GitBranch className="picker-chip-icon" aria-hidden="true" />
            <span className="picker-chip-text">{chosen ?? t('branch.detached')}</span>
            <ChevronDown className="picker-chip-icon" aria-hidden="true" />
         </button>
         <Sheet open={open} title={t('picker.branch')} onClose={close}>
            <form onSubmit={submit}>
               <PickerSearch value={query} label={t('branch.search')} onChange={setQuery} />
            </form>
            <ul className="picker-options">
               {fresh && (
                  <li>
                     <button className="picker-option" type="button" onClick={() => choose(name)}>
                        <GitBranchPlus className="picker-option-icon" aria-hidden="true" />
                        <span className="picker-option-text">
                           <span className="picker-option-name">{t('branch.create', { name })}</span>
                           <span className="picker-option-detail">{current ? t('branch.from', { branch: current }) : t('branch.new')}</span>
                        </span>
                     </button>
                  </li>
               )}
               {shown.map((option) => (
                  <li key={option.name}>
                     <button className="picker-option" type="button" aria-current={option.name === chosen} onClick={() => choose(option.name)}>
                        <GitBranch className="picker-option-icon" aria-hidden="true" />
                        <span className="picker-option-text">
                           <span className="picker-option-name">{option.name}</span>
                           <span className="picker-option-detail">
                              {t(option.name === current ? 'branch.here' : option.worktree ? 'branch.worktree' : 'branch.new')}
                           </span>
                        </span>
                        {option.name === chosen && <Check className="picker-option-check" aria-hidden="true" />}
                     </button>
                  </li>
               ))}
            </ul>
         </Sheet>
      </>
   );
}
