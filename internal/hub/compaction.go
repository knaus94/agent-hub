package hub

import (
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/knaus94/agent-hub/internal/protocol"
)

const compactionFile = "compaction.json"

func (s *Server) loadCompaction() error {
	err := readJSON(filepath.Join(s.config.Home, compactionFile), &s.timeline.compaction)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err == nil && s.timeline.compaction == nil {
		return fmt.Errorf("%s: expected a map of chat thresholds", compactionFile)
	}
	return err
}

func (s *Server) setCompaction(id string, percent int) error {
	chat := s.timeline.sessions[id]
	if chat == nil || percent < 0 || percent > 100 || (percent > 0 && (chat.context == nil || !s.isCommand(id, "/compact"))) {
		return errors.New("compaction unavailable")
	}
	if s.timeline.compaction[id] == percent {
		return nil
	}
	next := maps.Clone(s.timeline.compaction)
	if percent == 0 {
		delete(next, id)
	} else {
		next[id] = percent
	}
	if err := writeJSON(filepath.Join(s.config.Home, compactionFile), next); err != nil {
		return err
	}
	s.timeline.compaction = next
	chat.compactDue, chat.compactSent = aboveThreshold(chat.context, percent), false
	s.timeline.changes.Summaries[id] = true
	return nil
}

func isCompactPrompt(text string) bool {
	words := strings.Fields(text)
	return len(words) > 0 && words[0] == "/compact"
}

func aboveThreshold(usage *protocol.Context, percent int) bool {
	return percent > 0 && usage != nil && usage.Used*100 >= usage.Size*float64(percent)
}

// Only fresh usage or an explicit threshold change arms compaction. Relay history alone cannot start a turn.
func (s *Server) compactChats() {
	for id := range s.timeline.compaction {
		chat := s.timeline.sessions[id]
		if chat == nil || !chat.compactDue || s.delivering[id] > 0 || s.timeline.hidden[id] || s.timeline.IsArchived(id) || s.transferring[id] {
			continue
		}
		target := s.queueTarget(id)
		if target == nil || target.Running || !s.isCommand(id, "/compact") {
			continue
		}
		if slices.ContainsFunc(s.queues[id], func(p *queuedPrompt) bool { return !p.review && isCompactPrompt(p.Text) }) {
			continue
		}
		chat.compactDue, chat.compactSent = false, true
		s.startDelivery(*target, &queuedPrompt{SessionID: id, Text: "/compact"}, func(reason string) {
			if reason != "" {
				fmt.Fprintf(os.Stderr, "agent-hub: compact: %s\n", reason)
				for c := range s.clients {
					if c.authed && slices.Contains(c.open, id) {
						c.enqueue(encode(failedMessage{"failed", id, "compact-failed"}))
					}
				}
			}
		})
	}
}
