import { Ellipsis, Gauge } from 'lucide-react';
import { useState } from 'react';
import type { SessionSummary } from '../../shared/protocol.ts';
import { agentLabel, dotState, sessionProject, sessionTitle } from '../../entities/session/session-meta';
import { locale, t } from '../../shared/i18n';
import { StatusDot } from '../../shared/ui/status-dot';
import { useHub } from '../../entities/hub/hub-store';
import { useNow } from '../../shared/lib/use-now';
import { Sheet } from '../../shared/ui/sheet';
import { AccountLimits } from '../session-list/limits-panel';
import { AppBar } from '../app-bar/app-bar';
import { ChatMenu } from './chat-menu';
import { CompactSetting } from './compact-setting';
import { ChatLimits } from './chat-limits';
import { Subagents } from './subagents';
import { ContextMeter } from './context-meter';
import './chat-header.css';

const STATUS_KEYS = { running: 'status.running', idle: 'status.idle', offline: 'status.offline' } as const;

// The top names the chat, as a phone shows no list beside it and chats side by side need telling apart, then where it
// works and on which agent, and how full its context is. Its model and mode are in the composer's chips and settings.
export function ChatHeader({ session }: { session: SessionSummary }) {
   const state = dotState(session);
   const title = sessionTitle(session);
   // The agent goes last, the first to give way on a narrow screen.
   const source = [sessionProject(session), session.worktree?.branch, agentLabel(session)].filter(Boolean).join(' · ');
   const account = useHub((state) => state.limits.find((a) => a.labels?.includes(session.label)));
   const [details, setDetails] = useState(false);
   const now = useNow(30_000);
   const ctx = session.context;
   const supportsCompact = useHub((state) => state.chats[session.id]?.commands.some((command) => command.name === 'compact') ?? false);
   const showCompaction = session.compactPercent > 0 || (!!ctx && supportsCompact);
   const [menu, setMenu] = useState(false);
   return (
      <>
         <AppBar
            action={session.parentId ? undefined : { icon: Ellipsis, label: t('chat.menu'), onClick: () => setMenu(true) }}
            footer={
               <div className="chat-header-stats">
                  {(ctx || showCompaction) && (
                     <button
                        type="button"
                        className="chat-header-usage"
                        aria-haspopup="dialog"
                        aria-label={t('chat.usage')}
                        onClick={() => setDetails(true)}
                     >
                        {!ctx && <Gauge className="context-meter-ring-icon" aria-hidden="true" />}
                        {ctx && <ContextMeter used={ctx.used} size={ctx.size} />}
                     </button>
                  )}
                  {account && <ChatLimits account={account} onOpen={() => setDetails(true)} />}
                  <Subagents session={session} />
               </div>
            }
         >
            <div className="chat-header">
               <div className="chat-header-row">
                  <StatusDot state={state} />
                  <span className="visually-hidden">{t(STATUS_KEYS[state])}</span>
                  <h1 className="chat-header-title" title={title}>
                     {title}
                  </h1>
               </div>
               <div className="chat-header-row">
                  <span className="chat-header-source" title={source}>
                     {source}
                  </span>
               </div>
            </div>
         </AppBar>
         <Sheet open={details} title={t('chat.usage')} onClose={() => setDetails(false)}>
            {ctx && (
               <dl className="chat-context-details">
                  {(
                     [
                        ['chat.tokensUsed', ctx.used],
                        ['chat.tokensFree', Math.max(0, ctx.size - ctx.used)],
                        ['chat.tokensTotal', ctx.size],
                     ] as const
                  ).map(([label, count]) => (
                     <div key={label}>
                        <dt>{t(label)}</dt>
                        <dd>{count.toLocaleString(locale)}</dd>
                     </div>
                  ))}
               </dl>
            )}
            {details && !session.parentId && showCompaction && (
               <CompactSetting key={session.compactPercent} session={session} supported={supportsCompact} />
            )}
            {account && (
               <ul className="limits-accounts">
                  <AccountLimits account={account} now={now} />
               </ul>
            )}
         </Sheet>
         <ChatMenu session={session} open={menu} onClose={() => setMenu(false)} />
      </>
   );
}
