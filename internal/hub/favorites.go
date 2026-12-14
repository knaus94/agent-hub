package hub

import (
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
)

const favoritesFile = "favorites.json"

func (s *Server) loadFavorites() error {
	var ids []string
	err := readJSON(filepath.Join(s.config.Home, favoritesFile), &ids)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	for _, id := range ids {
		s.timeline.favorites[id] = true
	}
	return err
}

// favorite marks a chat to be listed first in every browser, or unmarks it. The caller holds s.mu.
func (s *Server) favorite(sessionID string, on bool) error {
	if s.timeline.sessions[sessionID] == nil {
		return errors.New("unknown session")
	}
	next := maps.Clone(s.timeline.favorites)
	if on {
		next[sessionID] = true
	} else {
		delete(next, sessionID)
	}
	if err := writeJSON(filepath.Join(s.config.Home, favoritesFile), slices.Sorted(maps.Keys(next))); err != nil {
		return fmt.Errorf("save favorites: %w", err)
	}
	s.timeline.favorites = next
	s.timeline.changes.Summaries[sessionID] = true
	return nil
}
