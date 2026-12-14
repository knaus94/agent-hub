import { useLayoutEffect, useRef, type SyntheticEvent } from 'react';

// Keep the modal and its focus trap until the opening motion has played back to its start.
// Changing screens can close it immediately through the open prop.
export function useDialog(open: boolean, onClose: () => void) {
   const dialog = useRef<HTMLDialogElement>(null);
   const panel = useRef<HTMLDivElement>(null);
   const dismissal = useRef<Promise<unknown> | null>(null);

   useLayoutEffect(() => {
      dismissal.current = null;
      const element = dialog.current;
      if (!element) return;
      panel.current?.setAttribute('autofocus', '');
      if (open && !element.open) element.showModal();
      if (!open && element.open) element.close();
      return () => {
         dismissal.current = null;
      };
   }, [open]);

   const dismiss = () => {
      const element = dialog.current;
      if (!element?.open || dismissal.current) return;
      // The backdrop is a pseudo-element, included only in a subtree query. Leave activity indicators inside the panel alone.
      const animations = element
         .getAnimations({ subtree: true })
         .filter(({ effect }) => effect instanceof KeyframeEffect && (effect.target === element || effect.target === panel.current));
      for (const animation of animations) animation.reverse();
      const finished = Promise.allSettled(animations.map((animation) => animation.finished));
      dismissal.current = finished;
      void finished.then(() => {
         if (dismissal.current === finished && element.open) element.close();
      });
   };
   return {
      dialog,
      panel,
      dismiss,
      events: {
         onCancel: (event: SyntheticEvent) => {
            if (event.target !== dialog.current) return;
            event.preventDefault();
            dismiss();
         },
         onClick: (event: SyntheticEvent) => {
            if (event.target === dialog.current) dismiss();
         },
         onClose: () => {
            if (!dialog.current?.open) onClose();
         },
      },
   };
}
