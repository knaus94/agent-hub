import { ArrowDown } from 'lucide-react';
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import { memo, useCallback, useMemo, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import type { Entry, SessionSummary } from '../../shared/protocol.ts';
import { AgentMessage } from '../../entities/entry/agent-message';
import { Notice } from '../../entities/entry/notice';
import { QuestionCard } from '../../entities/entry/question-card';
import { Thought } from '../../entities/entry/thought';
import { ToolCall } from '../../entities/entry/tool-call';
import { UserMessage } from '../../entities/entry/user-message';
import { t } from '../../shared/i18n';
import { ShimmerText } from '../../shared/ui/shimmer-text';
import './timeline.css';

// How close to the end counts as being at it: scroll positions are fractional on some screens.
const AT_END = 2;
// For this long after the view changes size its position shifts on its own; on an iPhone the bounce at the end
// then reads as moving up, which would fold the composer that had just come back.
const SETTLE = 300;

const EntryView = memo(function EntryView({
   entry,
   live,
   expanded,
   onExpand,
}: {
   entry: Entry;
   live: boolean;
   expanded: boolean;
   onExpand: (id: string, value: boolean) => void;
}) {
   switch (entry.kind) {
      case 'user':
         return <UserMessage entry={entry} />;
      case 'agent':
         return <AgentMessage text={entry.text} streaming={live} />;
      case 'thought':
         return <Thought text={entry.text} live={live} open={expanded} setOpen={(open) => onExpand(entry.id, open)} />;
      case 'tool':
         return <ToolCall entry={entry} open={expanded} setOpen={(open) => onExpand(entry.id, open)} />;
      case 'notice':
         return <Notice entry={entry} />;
      case 'question':
         return <QuestionCard entry={entry} />;
   }
});

export function Timeline({
   entries,
   start,
   session,
   onOlder,
   followRef,
   onReading,
   foldRoom,
}: {
   entries: Entry[] | null;
   start: number;
   session: SessionSummary;
   onOlder: () => void;
   followRef: Ref<() => void>;
   // Told whether the user reads further up, away from the end, or follows it.
   onReading?: (reading: boolean) => void;
   // The room folding away would give the view: reading starts only farther from the end than that, or the view,
   // growing, would reach the end and bring the composer back at once.
   foldRoom?: () => number;
}) {
   const scroller = useRef<HTMLDivElement>(null);
   const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
   const [focused, setFocused] = useState<number | null>(null);
   const [showLatest, setShowLatest] = useState(false);
   const onExpand = useCallback((id: string, value: boolean) => {
      setExpanded((previous) => {
         if (previous.has(id) === value) return previous;
         const next = new Set(previous);
         if (value) next.add(id);
         else next.delete(id);
         return next;
      });
   }, []);
   const count = entries?.length ?? 0;
   const running = session.online && session.status === 'running';
   const activity = running && entries?.at(-1)?.kind !== 'thought';
   // Pending forms keep their drafts, and a focused control stays available to the keyboard off screen.
   const pending = useMemo(() => {
      const indexes: number[] = [];
      entries?.forEach((entry, index) => {
         if (entry.kind === 'question' && entry.status === 'pending') indexes.push(index);
      });
      return indexes;
   }, [entries]);
   const rangeExtractor = useCallback(
      (range: Range) => {
         const visible = defaultRangeExtractor(range);
         if (!pending.length && focused === null) return visible;
         const keep = new Set([...visible, ...pending]);
         if (focused !== null && focused >= start && focused < start + count) keep.add(focused - start);
         return [...keep].sort((a, b) => a - b);
      },
      [pending, focused, start, count],
   );
   // Timeline indexes are absolute across pages. The transient footer gets its own key after each append.
   const keyFor = useCallback((i: number) => (activity && i === count ? `activity-${start + count}` : start + i), [activity, count, start]);
   const list = useVirtualizer<HTMLDivElement, HTMLLIElement>({
      count: count + Number(activity),
      getScrollElement: () => scroller.current,
      estimateSize: () => 52,
      indexAttribute: 'data-row',
      getItemKey: keyFor,
      rangeExtractor,
      useAnimationFrameWithResizeObserver: true,
      anchorTo: 'end',
      followOnAppend: false,
      scrollEndThreshold: AT_END,
      paddingStart: 16,
      overscan: 8,
   });
   const pinned = useRef(true);
   const lastTop = useRef(0);
   const resizedAt = useRef(0);
   const touchY = useRef<number | null>(null);
   const sizeRef = useRef<HTMLOListElement>(null);
   const syncEnd = useCallback(() => {
      const el = scroller.current;
      if (!el) return;
      if (pinned.current && el.scrollHeight - el.clientHeight - el.scrollTop > AT_END) el.scrollTop = el.scrollHeight;
      lastTop.current = el.scrollTop;
      setShowLatest(el.scrollHeight - el.clientHeight - el.scrollTop > AT_END);
      if (pinned.current) onReading?.(false);
   }, [onReading]);
   const toLatest = useCallback(() => {
      pinned.current = true;
      list.scrollToEnd();
      syncEnd();
   }, [list, syncEnd]);
   useImperativeHandle(followRef, () => toLatest, [toLatest]);
   const loaded = count > 0 || running;
   useLayoutEffect(() => {
      const element = scroller.current;
      if (!element) return;
      let frame = 0;
      const schedule = () => {
         resizedAt.current = performance.now();
         cancelAnimationFrame(frame);
         frame = requestAnimationFrame(syncEnd);
      };
      const observer = new ResizeObserver(schedule);
      observer.observe(element);
      if (sizeRef.current) observer.observe(sizeRef.current);
      document.addEventListener('visibilitychange', syncEnd);
      window.visualViewport?.addEventListener('resize', syncEnd);
      return () => {
         observer.disconnect();
         cancelAnimationFrame(frame);
         document.removeEventListener('visibilitychange', syncEnd);
         window.visualViewport?.removeEventListener('resize', syncEnd);
      };
   }, [loaded, syncEnd]);
   useLayoutEffect(syncEnd, [entries, activity, syncEnd]);
   const onScroll = () => {
      const el = scroller.current;
      if (!el) return;
      const fromEnd = el.scrollHeight - el.clientHeight - el.scrollTop;
      const atEnd = fromEnd <= AT_END;
      if (atEnd) pinned.current = true;
      else if (el.scrollTop < lastTop.current && performance.now() - resizedAt.current > SETTLE) pinned.current = false;
      lastTop.current = el.scrollTop;
      setShowLatest(!atEnd);
      if (atEnd) onReading?.(false);
      else if (!pinned.current && fromEnd > (foldRoom?.() ?? 0) + AT_END) onReading?.(true);
      if (start > 0 && el.scrollTop < el.clientHeight) onOlder();
   };
   useLayoutEffect(() => {
      const element = scroller.current;
      if (start > 0 && element && element.scrollHeight <= element.clientHeight + AT_END) onOlder();
   }, [count, start, onOlder]);
   return (
      <div className="timeline-frame">
         <div
            className="timeline"
            ref={scroller}
            onScroll={onScroll}
            onWheel={(event) => {
               if (event.deltaY < 0 && event.currentTarget.scrollTop > 0) pinned.current = false;
            }}
            onTouchStart={(event) => {
               touchY.current = event.touches[0].clientY;
            }}
            onTouchMove={(event) => {
               const y = event.touches[0].clientY;
               if (touchY.current !== null && y - touchY.current > 4 && event.currentTarget.scrollTop > 0) pinned.current = false;
            }}
            onTouchEnd={() => {
               touchY.current = null;
            }}
            aria-busy={entries === null}
            onFocusCapture={(event) => {
               const index = event.target.closest<HTMLElement>('[data-index]')?.dataset.index;
               if (index !== undefined) setFocused(Number(index));
            }}
            onBlurCapture={(event) => {
               if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null);
            }}
         >
            {entries === null || (!count && !running) ? (
               <p className="timeline-status">{t(entries === null ? 'chat.loading' : 'chat.empty')}</p>
            ) : (
               <ol className="timeline-list" ref={sizeRef} style={{ height: list.getTotalSize() }}>
                  {list.getVirtualItems().map((row) => {
                     const index = row.index;
                     const entry = entries?.[index];
                     const step = entry?.kind === 'tool';
                     const next = entries?.[index + 1]?.kind;
                     return (
                        <li
                           key={row.key}
                           ref={list.measureElement}
                           className="timeline-item"
                           data-last={row.index === list.options.count - 1}
                           data-row={row.index}
                           data-index={entry ? start + index : undefined}
                           data-kind={entry?.kind}
                           data-next={next}
                           data-line={step && next === 'tool'}
                           aria-posinset={entry ? start + index + 1 : undefined}
                           aria-setsize={entry ? start + count : undefined}
                           style={{ transform: `translateY(${row.start}px)` }}
                        >
                           {entry ? (
                              <EntryView
                                 key={entry.id}
                                 entry={entry}
                                 live={running && index === count - 1}
                                 expanded={expanded.has(entry.id)}
                                 onExpand={onExpand}
                              />
                           ) : (
                              <p className="timeline-activity" role="status">
                                 <span className="timeline-activity-dots" aria-hidden="true">
                                    <span className="timeline-activity-dot" />
                                    <span className="timeline-activity-dot" />
                                    <span className="timeline-activity-dot" />
                                 </span>
                                 <ShimmerText>{t(`activity.${session.activity ?? 'thinking'}`)}</ShimmerText>
                              </p>
                           )}
                        </li>
                     );
                  })}
               </ol>
            )}
         </div>
         {start > 0 && showLatest && list.range?.startIndex === 0 && (
            <span className="timeline-older" role="status">
               {t('chat.loadingOlder')}
            </span>
         )}
         {showLatest && (
            <button className="timeline-latest" type="button" onClick={toLatest}>
               <ArrowDown className="timeline-latest-icon" aria-hidden="true" />
               {t('chat.toLatest')}
            </button>
         )}
      </div>
   );
}
