import { useDialog } from '../../shared/lib/use-dialog';
import { useHub } from '../../entities/hub/hub-store';
import { t } from '../../shared/i18n';
import { useWide } from '../../shared/lib/use-wide';
import { SessionList } from '../session-list/session-list';
import './drawer.css';

// The chat list on a phone, or put away on a wide screen, slid in from the side over the chats. On a wide screen it
// can be pinned beside them again.
export function Drawer() {
   const wide = useWide();
   const open = useHub((state) => state.drawerOpen);
   const close = useHub((state) => state.closeDrawer);
   const { dialog, panel, events } = useDialog(open, close);

   return (
      <dialog ref={dialog} className="drawer" aria-label={t('list.title')} {...events}>
         <div ref={panel} className="drawer-panel" tabIndex={-1}>
            <SessionList dock={wide ? 'pin' : undefined} />
         </div>
      </dialog>
   );
}
