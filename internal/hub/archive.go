package hub

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

const (
	archiveFile = "archive.json"
	// zedPoll is how often the hub looks at which chats Zed has archived.
	zedPoll = 5 * time.Second
	// turnWait is how often the hub looks whether a turn has ended before closing its chat.
	turnWait = time.Second
	// archiveGrace leaves time to take back an archive tapped by mistake before the chat's agent is closed.
	archiveGrace = 10 * time.Second
)

// zedPush is a value the hub wrote to Zed's database while Zed ran: an archive flag or the name of a thread. Zed holds
// its thread list in memory from its start and writes a thread's row from it whenever the thread changes, so until Zed
// starts again it may put its own old value back.
type zedPush[T any] struct {
	Value T `json:"value"`
	// At is when it was written, in Unix milliseconds.
	At int64 `json:"at"`
}

// archiveState is what archive.json keeps: the chats archived here that Zed does not list, and the writes Zed has yet
// to read.
type archiveState struct {
	Local  []string                   `json:"local"`
	Pushed map[string]zedPush[bool]   `json:"pushed"`
	Titles map[string]zedPush[string] `json:"titles"`
}

func (s *Server) loadArchive() {
	path := filepath.Join(s.config.Home, archiveFile)
	var state archiveState
	err := readJSON(path, &state)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		// Before writes were kept, the file was the list of local archives alone.
		state = archiveState{}
		if readJSON(path, &state.Local) != nil {
			fmt.Fprintf(os.Stderr, "agent-hub: %s: %v\n", archiveFile, err)
		}
	}
	s.timeline.RestoreArchive(state.Local)
	if state.Pushed != nil {
		s.archivePushed = state.Pushed
	}
	if state.Titles != nil {
		s.titlePushed = state.Titles
	}
}

func (s *Server) followZed() {
	for {
		s.syncZed()
		time.Sleep(zedPoll)
	}
}

// keep writes what the hub pushed to Zed's threads and Zed has yet to read, and drops what Zed has read: a Zed started
// after the write has read it, and one not running reads it when it starts. value gives the thread's own value, and
// set writes the pushed one.
func keep[T comparable](pushed map[string]zedPush[T], threads map[string]zedThread, started time.Time, value func(zedThread) T, set func(id string, value T) error) {
	for id, push := range pushed {
		thread, listed := threads[id]
		if !listed {
			delete(pushed, id)
			continue
		}
		if value(thread) != push.Value {
			if err := set(id, push.Value); err != nil {
				fmt.Fprintf(os.Stderr, "agent-hub: write to Zed's thread list: %v\n", err)
				continue
			}
		}
		if started.IsZero() || started.UnixMilli() > push.At {
			delete(pushed, id)
		}
	}
}

// syncZed shares the archive and the names of chats with Zed. A chat Zed lists goes by Zed's flag and name, except
// while a value the hub wrote waits for Zed to read it; any other chat keeps what was set here.
func (s *Server) syncZed() {
	s.archiveMu.Lock()
	defer s.archiveMu.Unlock()
	threads, err := s.zed.threads()
	if err != nil && !errors.Is(err, errNoZed) {
		fmt.Fprintf(os.Stderr, "agent-hub: Zed's thread list: %v\n", err)
	}
	var archives map[string]bool
	var titles map[string]string
	var local []string
	s.withTimeline(func(t *Timeline) {
		// Without Zed's list the asks wait for the next look.
		if threads != nil {
			archives, s.archiveWrites = s.archiveWrites, map[string]bool{}
			titles, s.titleWrites = s.titleWrites, map[string]string{}
		}
		local = t.ArchivedHere()
	})
	if threads != nil {
		now := time.Now().UnixMilli()
		for id, archived := range archives {
			if _, listed := threads[id]; listed {
				s.archivePushed[id] = zedPush[bool]{archived, now}
			}
		}
		// A chat archived before Zed listed it, such as one begun in the web app, takes its archive to Zed.
		for _, id := range local {
			if _, listed := threads[id]; listed {
				s.archivePushed[id] = zedPush[bool]{true, now}
			}
		}
		for id, title := range titles {
			if _, listed := threads[id]; listed {
				s.titlePushed[id] = zedPush[string]{title, now}
			}
		}
		started := s.zed.started()
		keep(s.archivePushed, threads, started, func(thread zedThread) bool { return thread.archived }, s.zed.setArchived)
		keep(s.titlePushed, threads, started, func(thread zedThread) string { return thread.title }, s.zed.setTitle)
	}
	var state archiveState
	s.withTimeline(func(t *Timeline) {
		if threads != nil {
			for id, push := range s.archivePushed {
				threads[id] = zedThread{push.Value, threads[id].title, threads[id].folder}
			}
			for id, push := range s.titlePushed {
				threads[id] = zedThread{threads[id].archived, push.Value, threads[id].folder}
			}
			// What was asked for while Zed's list was being read is newer than the list.
			for id, archived := range s.archiveWrites {
				if thread, listed := threads[id]; listed {
					threads[id] = zedThread{archived, thread.title, thread.folder}
				}
			}
			for id, title := range s.titleWrites {
				if thread, listed := threads[id]; listed {
					threads[id] = zedThread{thread.archived, title, thread.folder}
				}
			}
			t.SetZedThreads(threads)
		}
		state = archiveState{t.ArchivedHere(), s.archivePushed, s.titlePushed}
	})
	data, err := json.Marshal(state)
	if err == nil && bytes.Equal(data, s.archiveSaved) {
		return
	}
	if err := writeJSON(filepath.Join(s.config.Home, archiveFile), state); err != nil {
		fmt.Fprintf(os.Stderr, "agent-hub: %s: %v\n", archiveFile, err)
		return
	}
	s.archiveSaved = data
}

// archive archives or restores a chat here and in Zed. The caller holds s.mu.
func (s *Server) archive(sessionID string, archived bool) {
	if !s.timeline.Archive(sessionID, archived) {
		return
	}
	s.archiveWrites[sessionID] = archived
	go s.syncZed()
	if archived {
		time.AfterFunc(archiveGrace, func() { s.releaseArchived(sessionID) })
	}
}

// releaseArchived closes the hub's copy of an archived chat once its turn, if one runs, has ended, unless the chat has
// been restored meanwhile.
func (s *Server) releaseArchived(sessionID string) {
	for {
		var target *Target
		archived := false
		s.withTimeline(func(t *Timeline) {
			target = t.Find(sessionID)
			archived = t.IsArchived(sessionID)
		})
		if !archived {
			return
		}
		if target == nil || !target.Running {
			s.release(sessionID)
			return
		}
		time.Sleep(turnWait)
	}
}

// handOver gives a chat begun in the web app to Zed, which has just loaded it: the hub's copy stops its turn at once,
// since nobody sees it any more, and closes.
func (s *Server) handOver(sessionID string) {
	s.ownedMu.Lock()
	process := s.ownedSessions[sessionID]
	s.ownedMu.Unlock()
	if process == nil {
		return
	}
	_ = process.send(map[string]any{"jsonrpc": "2.0", "method": "session/cancel", "params": map[string]string{"sessionId": sessionID}})
	s.release(sessionID)
}

// release closes a chat in the hub's agent process that holds it, and stops the process if that was its last chat.
func (s *Server) release(sessionID string) {
	s.ownedMu.Lock()
	process := s.ownedSessions[sessionID]
	if process == nil {
		s.ownedMu.Unlock()
		return
	}
	delete(s.ownedSessions, sessionID)
	process.sessions--
	idle := process.sessions == 0
	if idle {
		for key, running := range s.processes {
			if running == process {
				delete(s.processes, key)
			}
		}
	}
	s.ownedMu.Unlock()
	_, _ = process.request("session/close", map[string]any{"sessionId": sessionID})
	if idle {
		process.stop()
	}
}
