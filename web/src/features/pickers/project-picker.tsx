import { Check, ChevronDown, FolderGit2 } from 'lucide-react';
import { useState } from 'react';
import type { ProjectOption } from '../../shared/protocol.ts';
import { t } from '../../shared/i18n';
import { Sheet } from '../../shared/ui/sheet';
import { PickerSearch } from './picker-search';
import './pickers.css';

// The directory a new chat works in, shown as a chip under the new chat's greeting.
export function ProjectPicker({
   projects,
   value,
   onChange,
}: {
   projects: ProjectOption[];
   value: string | null;
   onChange: (path: string) => void;
}) {
   const [open, setOpen] = useState(false);
   const [query, setQuery] = useState('');
   const current = projects.find((option) => option.path === value);
   const needle = query.trim().toLowerCase();
   const shown = needle ? projects.filter((option) => option.path.toLowerCase().includes(needle)) : projects;

   const close = () => {
      setOpen(false);
      setQuery('');
   };

   return (
      <>
         <button className="picker-chip" type="button" onClick={() => setOpen(true)} disabled={projects.length === 0} aria-haspopup="dialog">
            <FolderGit2 className="picker-chip-icon" aria-hidden="true" />
            <span className="picker-chip-text">{current?.name ?? t('new.noProjects')}</span>
            <ChevronDown className="picker-chip-icon" aria-hidden="true" />
         </button>
         <Sheet open={open} title={t('picker.project')} onClose={close}>
            <PickerSearch value={query} label={t('picker.search')} onChange={setQuery} />
            {shown.length === 0 && <p className="picker-empty">{t('picker.nothing')}</p>}
            <ul className="picker-options">
               {shown.map((option) => (
                  <li key={option.path}>
                     <button
                        className="picker-option"
                        type="button"
                        aria-current={option.path === value}
                        onClick={() => {
                           onChange(option.path);
                           close();
                        }}
                     >
                        <FolderGit2 className="picker-option-icon" aria-hidden="true" />
                        <span className="picker-option-text">
                           <span className="picker-option-name">{option.name}</span>
                           <span className="picker-option-detail" title={option.path}>
                              {option.path}
                           </span>
                        </span>
                        {option.path === value && <Check className="picker-option-check" aria-hidden="true" />}
                     </button>
                  </li>
               ))}
            </ul>
         </Sheet>
      </>
   );
}
