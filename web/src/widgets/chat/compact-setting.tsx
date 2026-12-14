import { useEffect, useId, useState } from 'react';
import { post, useHub } from '../../entities/hub/hub-store';
import { locale, t } from '../../shared/i18n';
import { formatPercent } from '../../shared/lib/format';
import type { SessionSummary } from '../../shared/protocol.ts';
import './compact-setting.css';

export function CompactSetting({ session, supported }: { session: SessionSummary; supported: boolean }) {
   const [percent, setPercent] = useState(session.compactPercent);
   const [saving, setSaving] = useState(false);
   const connected = useHub((state) => state.connection === 'open');
   const failed = useHub((state) => state.failures[session.id]?.reason === 'compaction-failed');
   const dismiss = useHub((state) => state.dismissFailure);
   useEffect(() => {
      if (!connected || failed) setSaving(false);
   }, [connected, failed]);
   const hint = useId();
   const size = session.context?.size;
   const available = !!size && supported && session.online;
   const value = formatPercent(percent, 100);
   const tokens = size ? Math.ceil((size * percent) / 100).toLocaleString(locale) : '';
   return (
      <form
         className="compact-setting"
         onSubmit={(event) => {
            event.preventDefault();
            dismiss(session.id);
            setSaving(post({ type: 'compaction', sessionId: session.id, percent }));
         }}
      >
         <label className="compact-setting-title">
            <input
               type="checkbox"
               checked={percent > 0}
               disabled={!connected || saving || (!available && !percent)}
               onChange={(event) => setPercent(event.target.checked ? session.compactPercent || 80 : 0)}
            />
            {t('compact.title')}
         </label>
         {percent > 0 && available && (
            <label className="compact-setting-range">
               <span className="visually-hidden">{t('compact.threshold')}</span>
               <input
                  type="range"
                  min={1}
                  max={100}
                  value={percent}
                  aria-valuetext={value}
                  aria-describedby={hint}
                  disabled={!connected || saving}
                  onChange={(event) => setPercent(Number(event.target.value))}
               />
               <span aria-hidden="true">{value}</span>
            </label>
         )}
         <p className="compact-setting-note" id={hint}>
            {percent > 0 ? (available ? t('compact.trigger', { tokens }) : t('compact.unavailable')) : t('compact.default')}
         </p>
         {failed && (
            <p className="compact-setting-error" role="alert">
               {t('failed.compaction-failed')}
            </p>
         )}
         {percent !== session.compactPercent && (
            <button type="submit" className="compact-setting-save" disabled={!connected || (percent > 0 && !available) || saving}>
               {t('quick.save')}
            </button>
         )}
      </form>
   );
}
