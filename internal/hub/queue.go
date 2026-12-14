package hub

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/knaus94/agent-hub/internal/protocol"
)

// One file per message keeps adding or claiming an item independent of the sizes of other uploads.
// A .sending file at startup may already have reached the agent. Only the user may retry it.
type queuedPrompt struct {
	SessionID string            `json:"sessionId"`
	Text      string            `json:"text"`
	Files     []string          `json:"files,omitempty"`
	Content   []json.RawMessage `json:"content,omitempty"`
	id        string
	path      string
	active    bool
	review    bool
	editor    *client
}

func (s *Server) loadQueue() error {
	dir := filepath.Join(s.config.Home, "queue")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	files, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	s.queues = make(map[string][]*queuedPrompt)
	s.delivering = make(map[string]int)
	for _, f := range files {
		id, ext, _ := strings.Cut(f.Name(), ".")
		if ext != "json" && ext != "sending" {
			continue
		}
		n, err := strconv.ParseInt(id, 10, 64)
		if err != nil {
			return err
		}
		s.queueSeq = max(s.queueSeq, n)
		p := &queuedPrompt{id: id, path: filepath.Join(dir, f.Name()), review: ext == "sending"}
		if err := readJSON(p.path, p); err != nil {
			return err
		}
		p.Content = nil
		s.queues[p.SessionID] = append(s.queues[p.SessionID], p)
	}
	return nil
}

// Queue mutations and snapshots are ordered by s.mu, including the claim before a relay call.
func (s *Server) queuePrompt(p *queuedPrompt) error {
	s.queueSeq = max(time.Now().UnixNano(), s.queueSeq+1)
	p.id = fmt.Sprintf("%019d", s.queueSeq)
	p.path = filepath.Join(s.config.Home, "queue", p.id+".json")
	if err := writeJSON(p.path, p); err != nil {
		return err
	}
	p.Content = nil
	s.queues[p.SessionID] = append(s.queues[p.SessionID], p)
	s.queueChanged(p.SessionID)
	return nil
}

func (s *Server) queueSnapshot(id string, c *client) []byte {
	items := []protocol.QueueItem{}
	for _, p := range s.queues[id] {
		if !p.active {
			editor := ""
			if p.editor == c {
				editor = "self"
			} else if p.editor != nil {
				editor = "other"
			}
			items = append(items, protocol.QueueItem{ID: p.id, Text: p.Text, Files: p.Files, Review: p.review, Editor: editor})
		}
	}
	return encode(struct {
		Type      string               `json:"type"`
		SessionID string               `json:"sessionId"`
		Items     []protocol.QueueItem `json:"items"`
	}{"queue", id, items})
}

func (s *Server) queueChanged(id string) {
	for c := range s.clients {
		if c.authed && slices.Contains(c.open, id) {
			c.enqueue(s.queueSnapshot(id, c))
		}
	}
}

func (s *Server) removeQueued(p *queuedPrompt) error {
	if err := os.Remove(p.path); err != nil {
		return err
	}
	items := slices.DeleteFunc(s.queues[p.SessionID], func(item *queuedPrompt) bool { return item == p })
	if len(items) == 0 {
		delete(s.queues, p.SessionID)
	} else {
		s.queues[p.SessionID] = items
	}
	return nil
}

func (s *Server) queueTarget(id string) *Target {
	target := s.timeline.Find(id)
	if target == nil || !target.Online || !s.timeline.sources[target.SourceID].live || s.timeline.Replaying(id) {
		return nil
	}
	return target
}

func (s *Server) drainQueues() {
	for id, items := range s.queues {
		head := items[0]
		if head.editor != nil || head.review || s.delivering[id] > 0 {
			continue
		}
		if target := s.queueTarget(id); target != nil && !target.Running {
			s.dispatchQueued(head, *target)
		}
	}
}

func (s *Server) dispatchQueued(p *queuedPrompt, target Target) {
	claim := filepath.Join(filepath.Dir(p.path), p.id+".sending")
	if err := os.Rename(p.path, claim); err != nil {
		p.review = true
		fmt.Fprintf(os.Stderr, "agent-hub: claim queued message: %v\n", err)
		s.queueChanged(p.SessionID)
		return
	}
	p.path, p.active = claim, true
	s.queueChanged(p.SessionID)
	s.startDelivery(target, p, func(reason string) {
		p.active, p.review = false, true
		if reason == "" {
			if err := s.removeQueued(p); err != nil {
				fmt.Fprintf(os.Stderr, "agent-hub: finish queued message: %v\n", err)
			}
		}
		s.queueChanged(p.SessionID)
	})
}

func (s *Server) actOnQueue(c *client, id, itemID, action string) {
	items := s.queues[id]
	for _, p := range items {
		if p.id != itemID || p.active {
			continue
		}
		if action == "queue-cancel-edit" {
			if p.editor == c {
				s.endQueueEdit(c)
			}
			return
		}
		if p.editor != nil {
			c.enqueue(encode(failedMessage{"failed", id, "queue-edit-unavailable"}))
			return
		}
		if action == "queue-edit" {
			if !slices.Contains(c.open, id) {
				return
			}
			if c.editing != nil {
				c.enqueue(encode(failedMessage{"failed", id, "queue-edit-open"}))
				return
			}
			c.editing, p.editor = p, c
			s.queueChanged(id)
			return
		}
		if action == "queue-remove" {
			if err := s.removeQueued(p); err != nil {
				c.enqueue(encode(failedMessage{"failed", id, "queue-failed"}))
			}
			s.queueChanged(id)
			return
		}
		target := s.queueTarget(id)
		if target == nil {
			c.enqueue(encode(failedMessage{"failed", id, "offline"}))
			return
		}
		if target.Running && s.isCommand(id, p.Text) || !target.Running && s.delivering[id] > 0 {
			c.enqueue(encode(failedMessage{"failed", id, "queue-wait"}))
			return
		}
		s.dispatchQueued(p, *target)
		return
	}

	if action == "queue-edit" {
		c.enqueue(encode(failedMessage{"failed", id, "queue-edit-unavailable"}))
	}
}

func (s *Server) endQueueEdit(c *client) {
	if p := c.editing; p != nil {
		c.editing, p.editor = nil, nil
		s.queueChanged(p.SessionID)
	}
}

func (s *Server) saveQueueEdit(c *client, id, itemID, text string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	p := c.editing
	if p == nil || p.id != itemID || p.SessionID != id || (text == "" && len(p.Files) == 0) {
		return false
	}
	// The queue keeps attachment payloads on disk while they wait.
	var saved queuedPrompt
	if err := readJSON(p.path, &saved); err != nil {
		return false
	}
	saved.Text = text
	if err := writeJSON(p.path, saved); err != nil {
		return false
	}
	p.Text = text
	s.endQueueEdit(c)
	return true
}
