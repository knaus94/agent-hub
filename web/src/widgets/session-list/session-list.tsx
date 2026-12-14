import {
   Archive,
   ArchiveRestore,
   ChevronDown,
   Columns2,
   Ellipsis,
   LogOut,
   MessagesSquare,
   PanelLeftClose,
   PanelLeftOpen,
   SquarePen,
   Star,
   StarOff,
} from 'lucide-react';
import { memo, useId, useMemo, useState } from 'react';
import type { SessionSummary } from '../../shared/protocol.ts';
import { roomBeside, shownPanes, useHub } from '../../entities/hub/hub-store';
import { CHAT_DRAG } from '../../entities/session/chat-drag';
import { sessionProjectPath } from '../../entities/session/session-meta';
import { NotificationsToggle } from '../../features/notifications/notifications-toggle';
import { t } from '../../shared/i18n';
import { projectName } from '../../shared/lib/format';
import { useNow } from '../../shared/lib/use-now';
import { AppMark } from '../../shared/ui/app-mark';
import { ChatMenu } from '../chat/chat-menu';
import { LimitsPanel } from './limits-panel';
import { SessionItem } from './session-item';
import './session-list.css';

type Group = { path: string | null; name: string | null; sessions: SessionSummary[] };

// Favorite chats leave their project's group for one of their own at the top, and say their project instead.

// Sessions arrive newest first, so groups come out ordered by their latest activity. Two projects of one name are
// told apart by the folder they are in, as Zed does.
function groupByProject(sessions: SessionSummary[]) {
   const groups = new Map<string | null, Group>();
   for (const session of sessions) {
      const path = sessionProjectPath(session);
      let group = groups.get(path);
      if (!group) groups.set(path, (group = { path, name: projectName(path), sessions: [] }));
      group.sessions.push(session);
   }
   const named = new Map<string | null, number>();
   for (const group of groups.values()) named.set(group.name, (named.get(group.name) ?? 0) + 1);
   for (const group of groups.values())
      if (group.path && (named.get(group.name) ?? 0) > 1) group.name = group.path.split('/').filter(Boolean).slice(-2).join('/');
   return [...groups.values()];
}

// A chat in the list, with its buttons on hover or focus with a mouse; a touch screen has room for one, which opens
// the chat's menu. Dragged onto the chats, or clicked with Ctrl, it opens beside them.
const SessionRow = memo(function SessionRow({
   session,
   openId,
   now,
   withProject = false,
}: {
   session: SessionSummary;
   openId: string | null;
   now: number;
   withProject?: boolean;
}) {
   const archive = useHub((state) => state.archive);
   const favorite = useHub((state) => state.favorite);
   const openBeside = useHub((state) => state.openBeside);
   const focused = useHub((state) => state.focused);
   const room = useHub(roomBeside);
   const shown = useHub((state) =>
      shownPanes(state.panes.length, state.focused, state.shown).some((index) => state.panes[index] === session.id),
   );
   const label = t(session.archived ? 'chat.unarchive' : 'chat.archive');
   const Icon = session.archived ? ArchiveRestore : Archive;
   const favoriteLabel = t(session.favorite ? 'chat.unfavorite' : 'chat.favorite');
   const FavoriteIcon = session.favorite ? StarOff : Star;
   const beside = () => openBeside(session.id, focused + 1);
   const [menu, setMenu] = useState(false);
   return (
      <li
         className="session-list-row"
         onDragStart={(event) => {
            event.dataTransfer.setData(CHAT_DRAG, session.id);
            event.dataTransfer.effectAllowed = 'move';
         }}
         onClick={(event) => {
            // Without room, Ctrl opens the chat in a new browser tab, as for any link.
            if (!(event.ctrlKey || event.metaKey) || !(room || shown) || !(event.target instanceof Element) || !event.target.closest('a'))
               return;
            event.preventDefault();
            beside();
         }}
      >
         <SessionItem session={session} active={session.id === openId} shown={shown} now={now} withProject={withProject} />
         <span className="session-list-row-actions">
            {room && !shown && (
               <button className="session-list-row-action" type="button" onClick={beside} aria-label={t('pane.beside')} title={t('pane.beside')}>
                  <Columns2 className="session-list-row-action-icon" aria-hidden="true" />
               </button>
            )}
            <button
               className="session-list-row-action"
               type="button"
               onClick={() => favorite(session.id, !session.favorite)}
               aria-label={favoriteLabel}
               title={favoriteLabel}
            >
               <FavoriteIcon className="session-list-row-action-icon" aria-hidden="true" />
            </button>
            <button
               className="session-list-row-action"
               type="button"
               onClick={() => archive(session.id, !session.archived)}
               aria-label={label}
               title={label}
            >
               <Icon className="session-list-row-action-icon" aria-hidden="true" />
            </button>
         </span>
         <button
            className="session-list-row-more"
            type="button"
            onClick={() => setMenu(true)}
            aria-label={t('chat.menu')}
            title={t('chat.menu')}
         >
            <Ellipsis className="session-list-row-action-icon" aria-hidden="true" />
         </button>
         {menu && <ChatMenu session={session} open onClose={() => setMenu(false)} />}
      </li>
   );
});

function ProjectGroup({ group, openId, now, favorites = false }: { group: Group; openId: string | null; now: number; favorites?: boolean }) {
   const headingId = useId();
   return (
      <section className="session-list-group" aria-labelledby={headingId}>
         <h2 className="session-list-group-title" id={headingId}>
            {favorites ? t('list.favorites') : (group.name ?? t('list.noProject'))}
         </h2>
         <ul className="session-list-items">
            {group.sessions.map((session) => (
               <SessionRow key={session.id} session={session} openId={openId} now={now} withProject={favorites} />
            ))}
         </ul>
      </section>
   );
}

// Archived chats wait under one fold at the end of the list; it starts open when the open chat is one of them.
function ArchiveSection({ sessions, openId, now }: { sessions: SessionSummary[]; openId: string | null; now: number }) {
   const [open, setOpen] = useState(() => sessions.some((session) => session.id === openId));
   const listId = useId();
   return (
      <section className="session-list-archive">
         <button
            className="session-list-archive-toggle"
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen(!open)}
         >
            <Archive className="session-list-archive-icon" aria-hidden="true" />
            <span className="session-list-archive-label">{t('list.archive')}</span>
            <span className="session-list-archive-count">{sessions.length}</span>
            <ChevronDown className="session-list-archive-chevron" aria-hidden="true" />
         </button>
         {open && (
            <ul className="session-list-items" id={listId}>
               {sessions.map((session) => (
                  <SessionRow key={session.id} session={session} openId={openId} now={now} />
               ))}
            </ul>
         )}
      </section>
   );
}

// dock: the list's own button to put it away beside the chats ("hide") or to pin it there again ("pin").
export function SessionList({ dock }: { dock?: 'hide' | 'pin' }) {
   const sessions = useHub((state) => state.sessions);
   const openId = useHub((state) => state.openId);
   const logout = useHub((state) => state.logout);
   const toggleList = useHub((state) => state.toggleList);
   const closeDrawer = useHub((state) => state.closeDrawer);
   const DockIcon = dock === 'pin' ? PanelLeftOpen : PanelLeftClose;
   const dockLabel = t(dock === 'pin' ? 'list.pin' : 'list.hide');
   const now = useNow(30_000);
   const active = useMemo(() => sessions.filter((session) => !session.parentId && !session.archived), [sessions]);
   const archived = useMemo(() => sessions.filter((session) => !session.parentId && session.archived), [sessions]);
   const favorites = useMemo(() => active.filter((session) => session.favorite), [active]);
   const groups = useMemo(() => groupByProject(active.filter((session) => !session.favorite)), [active]);
   const running = active.filter((session) => session.online && session.status === 'running').length;

   return (
      <nav className="session-list" aria-label={t('list.title')}>
         <header className="session-list-header">
            <span className="session-list-brand">
               <AppMark busy={running > 0} />
               <span className="session-list-name">
                  {t('app.name')}
                  {running > 0 && <span className="session-list-running">{t('list.running', { count: running })}</span>}
               </span>
            </span>
            <NotificationsToggle />
            <button className="session-list-logout" type="button" onClick={logout} aria-label={t('app.logout')} title={t('app.logout')}>
               <LogOut className="session-list-logout-icon" aria-hidden="true" />
            </button>
         </header>
         <div className="session-list-top">
            <a className="session-list-new" href="#/" aria-current={openId === null ? 'page' : undefined}>
               <SquarePen className="session-list-new-icon" aria-hidden="true" />
               {t('list.new')}
            </a>
            {dock && (
               <button
                  className="session-list-dock"
                  type="button"
                  onClick={() => {
                     closeDrawer();
                     toggleList();
                  }}
                  aria-label={dockLabel}
                  title={dockLabel}
               >
                  <DockIcon className="session-list-dock-icon" aria-hidden="true" />
               </button>
            )}
         </div>
         <div className="session-list-groups">
            {active.length === 0 ? (
               <div className="session-list-empty">
                  <MessagesSquare className="session-list-empty-icon" aria-hidden="true" />
                  <p className="session-list-empty-title">{t('list.empty.title')}</p>
                  <p className="session-list-empty-body">{t('list.empty.body')}</p>
               </div>
            ) : (
               <>
                  {favorites.length > 0 && (
                     <ProjectGroup group={{ path: null, name: null, sessions: favorites }} openId={openId} now={now} favorites />
                  )}
                  {groups.map((group) => (
                     <ProjectGroup key={group.path ?? ''} group={group} openId={openId} now={now} />
                  ))}
               </>
            )}
            {archived.length > 0 && <ArchiveSection sessions={archived} openId={openId} now={now} />}
         </div>
         <LimitsPanel now={now} />
      </nav>
   );
}
