import { LoaderCircle, MessageSquareDashed } from 'lucide-react';
import { useHub, type Pane } from '../../entities/hub/hub-store';
import { t } from '../../shared/i18n';
import { FileViewer } from '../../features/file-viewer/file-viewer';
import { TransferSheet } from '../../features/transfer/transfer-sheet';
import { useWide } from '../../shared/lib/use-wide';
import { AppBar } from '../../widgets/app-bar/app-bar';
import { Chat } from '../../widgets/chat/chat';
import { Drawer } from '../../widgets/drawer/drawer';
import { Panes } from '../../widgets/panes/panes';
import { SessionList } from '../../widgets/session-list/session-list';
import { NewChatPage } from '../new-chat/new-chat-page';
import './hub-page.css';

function Placeholder({ waiting }: { waiting: boolean }) {
   const Icon = waiting ? LoaderCircle : MessageSquareDashed;
   return (
      <section className="hub-page-placeholder-screen">
         <AppBar>{null}</AppBar>
         <div className="hub-page-placeholder" role={waiting ? 'status' : undefined}>
            <Icon className="hub-page-placeholder-icon" data-waiting={waiting} aria-hidden="true" />
            <p className="hub-page-placeholder-title">{t(waiting ? 'chat.starting' : 'chat.missing')}</p>
            {!waiting && <p className="hub-page-placeholder-body">{t('chat.missing.body')}</p>}
         </div>
      </section>
   );
}

function PaneContent({ chat }: { chat: Pane }) {
   const open = useHub((state) => state.sessions.find((item) => item.id === chat));
   const waiting = useHub((state) => state.connection !== 'open' || state.startedId === chat);
   if (open) return <Chat session={open} />;
   if (chat) return <Placeholder waiting={waiting} />;
   return <NewChatPage />;
}

// The screen is always chats, as in a chat app: open ones side by side as the width allows, or a new one. The list
// sits beside them on a wide screen and behind the menu on a phone.
export function HubPage() {
   const wide = useWide();
   const connection = useHub((state) => state.connection);
   const listHidden = useHub((state) => state.listHidden);
   const list = wide && !listHidden;
   return (
      <div className="hub-page" data-layout={list ? 'split' : 'single'}>
         {connection !== 'open' && (
            <p className="hub-page-banner" role="status">
               {t(connection === 'connecting' ? 'connection.connecting' : 'connection.lost')}
            </p>
         )}
         {list && (
            <aside className="hub-page-sidebar">
               <SessionList dock="hide" />
            </aside>
         )}
         <main className="hub-page-main">
            <Panes render={(chat) => <PaneContent chat={chat} />} />
         </main>
         <FileViewer />
         <TransferSheet />
         {!list && <Drawer />}
      </div>
   );
}
