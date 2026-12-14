import { ChevronLeft, ChevronRight, GitBranch } from 'lucide-react';
import { useState } from 'react';
import { useHub } from '../../entities/hub/hub-store';
import { dotState, sessionTitle } from '../../entities/session/session-meta';
import { t } from '../../shared/i18n';
import type { SessionSummary } from '../../shared/protocol.ts';
import { Sheet } from '../../shared/ui/sheet';
import { StatusDot } from '../../shared/ui/status-dot';
import './subagents.css';

function stateLabel(child: SessionSummary) {
   if (!child.online) return t('status.offline');
   switch (child.childState) {
      case 'requires_action':
         return t('subagents.waiting');
      case 'running':
         return t('status.running');
      case 'idle':
         return t('status.idle');
      case 'completed':
         return t('subagents.completed');
      case 'failed':
         return t('subagents.failed');
      case 'cancelled':
         return t('subagents.cancelled');
      default:
         return t('subagents.unknown');
   }
}

function descendants(root: SessionSummary, sessions: SessionSummary[]) {
   const rows: { child: SessionSummary; parent: SessionSummary }[] = [];
   const seen = new Set([root.id]);
   function visit(parent: SessionSummary) {
      for (const child of sessions) {
         if (child.parentId !== parent.id || seen.has(child.id)) continue;
         seen.add(child.id);
         rows.push({ child, parent });
         visit(child);
      }
   }
   visit(root);
   return rows.sort((a, b) => Number(dotState(b.child) === 'running') - Number(dotState(a.child) === 'running'));
}

export function Subagents({ session }: { session: SessionSummary }) {
   const sessions = useHub((state) => state.sessions);
   const [open, setOpen] = useState(false);
   const children = descendants(session, sessions);
   if (!children.length && !session.parentId) return null;
   const active = children.filter(({ child }) => dotState(child) === 'running').length;
   return (
      <div className="subagents">
         {session.parentId && (
            <a className="subagents-control" href={`#/s/${encodeURIComponent(session.parentId)}`}>
               <ChevronLeft aria-hidden="true" />
               <span className="visually-hidden">{t('subagents.parent')}</span>
            </a>
         )}
         {children.length > 0 && (
            <>
               <button
                  type="button"
                  className="subagents-control"
                  aria-haspopup="dialog"
                  aria-label={`${t('subagents.title')}. ${t('subagents.count', { active, total: children.length })}`}
                  title={t('subagents.title')}
                  onClick={() => setOpen(true)}
               >
                  <GitBranch aria-hidden="true" />
                  <span>
                     {active}/{children.length}
                  </span>
               </button>
               <Sheet open={open} title={t('subagents.title')} onClose={() => setOpen(false)}>
                  <ul className="subagents-list">
                     {children.map(({ child, parent }) => (
                        <li key={child.id}>
                           <a className="subagents-row" href={`#/s/${encodeURIComponent(child.id)}`} onClick={() => setOpen(false)}>
                              <StatusDot state={dotState(child)} />
                              <span className="subagents-name">
                                 {sessionTitle(child)}
                                 {parent.id !== session.id && <small className="subagents-parent">{sessionTitle(parent)}</small>}
                              </span>
                              <span>{stateLabel(child)}</span>
                              <ChevronRight aria-hidden="true" />
                           </a>
                        </li>
                     ))}
                  </ul>
               </Sheet>
            </>
         )}
      </div>
   );
}
