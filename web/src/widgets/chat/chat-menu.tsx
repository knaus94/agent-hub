import { Archive, ArchiveRestore, ArrowRightLeft, Columns2, Pencil, Star, StarOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SessionSummary } from '../../shared/protocol.ts';
import { roomBeside, shownPanes, useHub } from '../../entities/hub/hub-store';
import { t } from '../../shared/i18n';
import { Sheet } from '../../shared/ui/sheet';
import './chat-menu.css';

// What can be done with a chat as a whole, from its own bar or from its row in the list on a touch screen.
export function ChatMenu({ session, open, onClose }: { session: SessionSummary; open: boolean; onClose: () => void }) {
   const [title, setTitle] = useState<string | null>(null);
   const [submitted, setSubmitted] = useState<string | null>(null);
   const rename = useHub((state) => state.rename);
   const connected = useHub((state) => state.connection === 'open');
   const failed = useHub((state) => state.failures[session.id]?.reason === 'rename-failed');
   const dismiss = useHub((state) => state.dismissFailure);
   const close = () => {
      setTitle(null);
      setSubmitted(null);
      onClose();
   };
   useEffect(() => {
      if (submitted && session.title === submitted) close();
      else if (!connected || failed) setSubmitted(null);
   }, [session.title, submitted, connected, failed]);
   const archive = useHub((state) => state.archive);
   const favorite = useHub((state) => state.favorite);
   const openTransfer = useHub((state) => state.openTransfer);
   const openBeside = useHub((state) => state.openBeside);
   const focused = useHub((state) => state.focused);
   const beside = useHub(
      (state) =>
         roomBeside(state) && !shownPanes(state.panes.length, state.focused, state.shown).some((index) => state.panes[index] === session.id),
   );
   const ArchiveIcon = session.archived ? ArchiveRestore : Archive;
   const FavoriteIcon = session.favorite ? StarOff : Star;
   return (
      <Sheet open={open} title={t(title === null ? 'chat.menu' : 'chat.rename')} onClose={close}>
         {title !== null ? (
            <form
               className="chat-menu"
               onSubmit={(event) => {
                  event.preventDefault();
                  const name = title.trim();
                  if (name === session.title) close();
                  else if (name && rename(session.id, name)) setSubmitted(name);
               }}
            >
               <label className="chat-menu-label">
                  {t('chat.title')}
                  <input
                     className="chat-menu-input"
                     autoFocus
                     value={title}
                     maxLength={160}
                     onChange={(event) => setTitle(event.target.value)}
                  />
               </label>
               {failed && <span role="alert">{t('failed.rename-failed')}</span>}
               <button className="chat-menu-item" type="submit" disabled={!connected || !title.trim() || submitted !== null}>
                  {t('quick.save')}
               </button>
            </form>
         ) : (
            <ul className="chat-menu">
               <li>
                  <button
                     className="chat-menu-item"
                     type="button"
                     disabled={!connected}
                     onClick={() => {
                        dismiss(session.id);
                        setTitle(session.title ?? '');
                     }}
                  >
                     <Pencil className="chat-menu-icon" aria-hidden="true" />
                     {t('chat.rename')}
                  </button>
               </li>
               <li>
                  <button
                     className="chat-menu-item"
                     type="button"
                     disabled={!connected}
                     onClick={() => {
                        onClose();
                        favorite(session.id, !session.favorite);
                     }}
                  >
                     <FavoriteIcon className="chat-menu-icon" aria-hidden="true" />
                     {t(session.favorite ? 'chat.unfavorite' : 'chat.favorite')}
                  </button>
               </li>
               {beside && (
                  <li>
                     <button
                        className="chat-menu-item"
                        type="button"
                        onClick={() => {
                           onClose();
                           openBeside(session.id, focused + 1);
                        }}
                     >
                        <Columns2 className="chat-menu-icon" aria-hidden="true" />
                        {t('pane.beside')}
                     </button>
                  </li>
               )}
               <li>
                  <button
                     className="chat-menu-item"
                     type="button"
                     onClick={() => {
                        onClose();
                        openTransfer(session.id);
                     }}
                  >
                     <ArrowRightLeft className="chat-menu-icon" aria-hidden="true" />
                     {t('transfer.title')}
                  </button>
               </li>
               <li>
                  <button
                     className="chat-menu-item"
                     type="button"
                     onClick={() => {
                        onClose();
                        archive(session.id, !session.archived);
                     }}
                  >
                     <ArchiveIcon className="chat-menu-icon" aria-hidden="true" />
                     {t(session.archived ? 'chat.unarchive' : 'chat.archive')}
                  </button>
               </li>
            </ul>
         )}
      </Sheet>
   );
}
