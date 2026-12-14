import type { SessionSummary } from '../../shared/protocol.ts';
import { t } from '../../shared/i18n';
import { projectName } from '../../shared/lib/format';
import type { DotState } from '../../shared/ui/status-dot';

export function agentLabel(session: SessionSummary) {
   const name = t(`agent.${session.agent}`);
   return session.account ? `${name} · ${session.account}` : name;
}

// The directory of the project a chat works on: a worktree counts as the project it belongs to.
export function sessionProjectPath(session: SessionSummary) {
   return session.worktree?.project ?? session.cwd;
}

export function sessionProject(session: SessionSummary) {
   return projectName(sessionProjectPath(session));
}

export function sessionTitle(session: SessionSummary) {
   return session.title?.trim() || t('list.untitled');
}

export function dotState(session: SessionSummary): DotState {
   if (!session.online) return 'offline';
   return session.status;
}
