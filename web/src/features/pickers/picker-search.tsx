import { Search, X } from 'lucide-react';
import { useId, useRef } from 'react';
import { t } from '../../shared/i18n';
import './pickers.css';

// The search at the top of a picker's sheet, with a button that clears it.
export function PickerSearch({ value, label, onChange }: { value: string; label: string; onChange: (value: string) => void }) {
   const input = useRef<HTMLInputElement>(null);
   const inputId = useId();
   return (
      <div className="picker-search">
         <Search className="picker-chip-icon" aria-hidden="true" />
         <label className="visually-hidden" htmlFor={inputId}>
            {label}
         </label>
         <input
            ref={input}
            id={inputId}
            className="picker-search-input"
            type="search"
            value={value}
            placeholder={label}
            onChange={(event) => onChange(event.target.value)}
         />
         {value && (
            <button
               className="picker-search-clear"
               type="button"
               aria-label={t('picker.clear')}
               onClick={() => {
                  onChange('');
                  input.current?.focus();
               }}
            >
               <X className="picker-chip-icon" aria-hidden="true" />
            </button>
         )}
      </div>
   );
}
