package hub

import (
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"syscall"
)

const fileLimit = 1 << 20

type fileMessage struct {
	Type      string  `json:"type"`
	SessionID string  `json:"sessionId"`
	Path      string  `json:"path"`
	Text      *string `json:"text"`
	// Error is "missing", "denied" or "large".
	Error *string `json:"error"`
}

// sendFile answers a browser with a Markdown file. The caller holds s.mu.
func (s *Server) sendFile(c *client, sessionID, path string) {
	cwd := s.timeline.Cwd(sessionID)
	go func() {
		message := fileMessage{Type: "file", SessionID: sessionID, Path: path}
		if text, code := readMarkdown(cwd, path); code != "" {
			message.Error = &code
		} else {
			message.Text = &text
		}
		c.enqueue(encode(message))
	}()
}

func isMarkdown(path string) bool {
	extension := filepath.Ext(path)
	return strings.EqualFold(extension, ".md") || strings.EqualFold(extension, ".markdown")
}

func readMarkdown(cwd, path string) (string, string) {
	if cwd == "" || !isMarkdown(path) {
		return "", "denied"
	}
	if rest, found := strings.CutPrefix(path, "~/"); found {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", "denied"
		}
		path = filepath.Join(home, rest)
	} else if !filepath.IsAbs(path) {
		path = filepath.Join(cwd, path)
	}
	target, err := filepath.EvalSymlinks(path)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return "", "missing"
	case err != nil || !isMarkdown(target):
		return "", "denied"
	}
	// Keep a replaced symlink from changing the target, and a named pipe from blocking the open.
	file, err := os.OpenFile(target, os.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK|syscall.O_NOCTTY, 0)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return "", "missing"
	case err != nil:
		return "", "denied"
	}
	defer file.Close()
	info, err := file.Stat()
	switch {
	case err != nil || !info.Mode().IsRegular():
		return "", "missing"
	case info.Size() > fileLimit:
		return "", "large"
	}
	data, err := io.ReadAll(io.LimitReader(file, fileLimit+1))
	switch {
	case err != nil:
		return "", "missing"
	case len(data) > fileLimit:
		return "", "large"
	}
	return string(data), ""
}
