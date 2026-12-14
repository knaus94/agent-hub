package hub

import (
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"
)

const titlesFile = "titles.json"

func (s *Server) loadTitles() error {
	err := readJSON(filepath.Join(s.config.Home, titlesFile), &s.timeline.titles)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

// A personal title survives agent history replays and later automatic titles, and goes to Zed's thread list. The
// caller holds s.mu.
func (s *Server) rename(sessionID, title string) error {
	title = strings.TrimSpace(title)
	if s.timeline.sessions[sessionID] == nil || title == "" || utf8.RuneCountInString(title) > 160 || strings.ContainsAny(title, "\r\n") {
		return errors.New("unknown session or invalid title")
	}
	next := maps.Clone(s.timeline.titles)
	if next == nil {
		next = make(map[string]string)
	}
	next[sessionID] = title
	if err := writeJSON(filepath.Join(s.config.Home, titlesFile), next); err != nil {
		return fmt.Errorf("save title: %w", err)
	}
	s.timeline.titles = next
	s.timeline.Rename(sessionID, title)
	s.titleWrites[sessionID] = title
	go s.syncZed()
	return nil
}
