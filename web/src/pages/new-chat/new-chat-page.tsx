import { useCallback, useEffect, useState } from 'react';
import { projectFiles, useHub } from '../../entities/hub/hub-store';
import { AgentMark } from '../../entities/session/agent-mark';
import { ChatSettings } from '../../features/chat-settings/chat-settings';
import { uploadMessage, type Attachment } from '../../features/composer/attachments';
import { Composer } from '../../features/composer/composer';
import { QuickBar } from '../../features/quick-actions/quick-bar';
import { VoiceInput } from '../../features/voice-input/voice-input';
import { AgentPicker } from '../../features/pickers/agent-picker';
import { BranchPicker } from '../../features/pickers/branch-picker';
import { ProjectPicker } from '../../features/pickers/project-picker';
import { t } from '../../shared/i18n';
import { ShimmerText } from '../../shared/ui/shimmer-text';
import { AppBar } from '../../widgets/app-bar/app-bar';
import './new-chat-page.css';

const AGENT_KEY = 'agent-hub.new.agent';
const PROJECT_KEY = 'agent-hub.new.project';
// Picking through agents and projects should not start an agent for each one passed on the way.
const PREPARE_DELAY = 400;

// The choice made last time, while it is still on offer.
function pick(chosen: string | null, key: string, offered: string[]) {
   if (chosen && offered.includes(chosen)) return chosen;
   const remembered = localStorage.getItem(key);
   return remembered && offered.includes(remembered) ? remembered : (offered[0] ?? null);
}

// A new chat is an empty chat: pick the agent in the title and where it works under the greeting, then just write. The
// hub prepares the chat at once, as Zed does for a new thread, so the agent's own settings and commands are offered in
// the composer, as in a chat. Another branch of the project has the chat work in that branch's worktree.
export function NewChatPage() {
   const agents = useHub((state) => state.agents);
   const projects = useHub((state) => state.projects);
   const connected = useHub((state) => state.connection === 'open');
   const draft = useHub((state) => state.draft);
   const draftOptions = useHub((state) => state.draftOptions);
   const draftCommands = useHub((state) => state.draftCommands);
   const prepare = useHub((state) => state.prepare);
   const sendDraft = useHub((state) => state.sendDraft);
   const draftSent = useHub((state) => state.draftSent);
   const configure = useHub((state) => state.configure);
   const voice = useHub((state) => state.voice);
   const branches = useHub((state) => state.branches);
   const listBranches = useHub((state) => state.listBranches);
   const [agentChoice, setAgentChoice] = useState<string | null>(null);
   const [projectChoice, setProjectChoice] = useState<string | null>(null);
   // A branch is picked for its project; another project starts in its own directory again.
   const [branchChoice, setBranchChoice] = useState<{ project: string; branch: string | null } | null>(null);
   const agent = pick(
      agentChoice,
      AGENT_KEY,
      agents.map((option) => option.id),
   );
   const project = pick(
      projectChoice,
      PROJECT_KEY,
      projects.map((option) => option.path),
   );
   const branch = branchChoice?.project === project ? branchChoice.branch : null;
   const projectBranches = branches?.cwd === project ? branches : null;
   const agentOption = agents.find((option) => option.id === agent);
   const sessionId = draft?.agentId === agent && draft.cwd === project && draft.branch === branch ? draft.sessionId : null;
   // The chat did not start, its worktree could not be made, or the agent refused a setting.
   const failure = useHub((state) => state.failures[''] ?? (sessionId ? state.failures[sessionId] : undefined));
   const attach = sessionId ? (draft?.attach ?? null) : null;
   const findFiles = useCallback((query: string) => (sessionId ? projectFiles(sessionId, query) : Promise.resolve([])), [sessionId]);

   useEffect(() => {
      if (connected && project) listBranches(project);
   }, [connected, project, listBranches]);

   useEffect(() => {
      if (!connected || !agent || !project) return;
      const timer = setTimeout(() => prepare(agent, project, branch), PREPARE_DELAY);
      // The hub closes a draft left alone for a while; coming back to the page asks for it again.
      const onVisible = () => document.visibilityState === 'visible' && prepare(agent, project, branch);
      document.addEventListener('visibilitychange', onVisible);
      return () => {
         clearTimeout(timer);
         document.removeEventListener('visibilitychange', onVisible);
      };
   }, [connected, agent, project, branch, prepare]);

   const send = (text: string, attachments: Attachment[] = []) => {
      if (!agent || !project || !sessionId) return;
      localStorage.setItem(AGENT_KEY, agent);
      localStorage.setItem(PROJECT_KEY, project);
      if (attachments.length > 0) return uploadMessage(sessionId, text, attachments, 'now').then(draftSent);
      if (!sendDraft(text)) return false;
   };

   return (
      <section className="new-chat">
         <AppBar>
            <AgentPicker agents={agents} value={agent} onChange={setAgentChoice} />
         </AppBar>
         <div className="new-chat-body">
            <div className="new-chat-greeting">
               {agentOption && <AgentMark agent={agentOption.agent} />}
               <h1 className="new-chat-title">{t('new.greeting')}</h1>
               <div className="new-chat-place">
                  <ProjectPicker projects={projects} value={project} onChange={setProjectChoice} />
                  {project && projectBranches && projectBranches.options.length > 0 && (
                     <BranchPicker
                        current={projectBranches.current}
                        branches={projectBranches.options}
                        value={branch}
                        onOpen={() => listBranches(project)}
                        onChange={(picked) => setBranchChoice({ project, branch: picked })}
                     />
                  )}
               </div>
               {failure ? (
                  <p className="new-chat-error" role="alert">
                     {t(`failed.${failure.reason}`)}
                  </p>
               ) : (
                  !sessionId &&
                  agent &&
                  project && (
                     <p className="new-chat-status" role="status">
                        <ShimmerText>{t('chat.starting')}</ShimmerText>
                     </p>
                  )
               )}
            </div>
         </div>
         <div className="new-chat-footer">
            <Composer
               placeholder={t('new.placeholder')}
               onSend={send}
               disabled={!connected || !sessionId}
               accessory={
                  <div className="picker-row">
                     {sessionId && <ChatSettings options={draftOptions} onChange={(configId, value) => configure(sessionId, configId, value)} />}
                  </div>
               }
               commands={sessionId ? draftCommands : undefined}
               attach={attach}
               findFiles={attach?.links ? findFiles : undefined}
               voice={voice ? (append) => <VoiceInput onText={append} /> : undefined}
               quick={(insert, draft) => (
                  <QuickBar
                     draft={draft}
                     agent={agentOption?.agent ?? null}
                     commands={draftCommands}
                     onSend={send}
                     onInsert={insert}
                     disabled={!connected || !sessionId}
                  />
               )}
            />
         </div>
      </section>
   );
}
