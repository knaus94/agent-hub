import { t } from '../../shared/i18n';
import { formatPercent } from '../../shared/lib/format';
import type { LimitAccount } from '../../shared/protocol.ts';
import { limitLevel } from '../session-list/limits';
import './chat-limits.css';

const order = { short: 0, week: 1, model: 2 };

export function ChatLimits({ account, onOpen }: { account: LimitAccount; onOpen: () => void }) {
   return (
      <button className="chat-limits" type="button" aria-haspopup="dialog" onClick={onOpen}>
         <span className={account.limits.length ? 'visually-hidden' : undefined}>{t('limits.title')}</span>
         {account.limits
            .toSorted((a, b) => order[a.kind] - order[b.kind])
            .map((limit) => {
               const name = limit.kind === 'model' ? limit.model : t(limit.kind === 'short' ? 'limits.shortLabel' : 'limits.weekLabel');
               const value = formatPercent(limit.percent, 100);
               return (
                  <span
                     className="chat-limit"
                     key={limit.kind + (limit.model ?? '')}
                     data-active={limit.active}
                     data-level={limitLevel(limit.percent)}
                     title={limit.active ? t('limits.used', { percent: value }) : t('limits.inactive', { percent: value })}
                  >
                     <span className="chat-limit-name" title={name}>
                        {name}
                     </span>
                     <span className="chat-limit-value">
                        {account.error && '~'}
                        {value}
                     </span>
                     {!limit.active && <span className="visually-hidden">{t('limits.paused')}</span>}
                  </span>
               );
            })}
         {!account.limits.length && account.error && <span aria-label={t(`limits.error.${account.error}`)}>—</span>}
      </button>
   );
}
