package hub

import (
	"database/sql"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// A transfer changes a session's identity, preserving quoted IDs in messages, and lists the copy in Zed's sidebar.
func TestClaudeTransferKeepsConversationAndProject(t *testing.T) {
	source, err := newSessionID()
	if err != nil {
		t.Fatal(err)
	}
	target, err := newSessionID()
	if err != nil {
		t.Fatal(err)
	}
	home := t.TempDir()
	account := agentEntry{name: "Claude", env: map[string]string{"CLAUDE_CONFIG_DIR": home}}
	dir := filepath.Join(home, "projects", "example")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	history := `{"type":"user","sessionId":"` + source + `","message":{"content":"look up ` + source + `"}}
{"type":"assistant","sessionId":"` + source + `","message":{"content":[{"type":"text","text":"found it"}]}}
`
	path := filepath.Join(dir, source+".jsonl")
	if err := os.WriteFile(path, []byte(history), 0600); err != nil {
		t.Fatal(err)
	}
	copied := filepath.Join(dir, target+".jsonl")
	if err := copySession(claudeSession(account, source), copied, source, target); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(copied)
	if err != nil || strings.Count(string(raw), target) != 2 {
		t.Fatalf("copied owners: %s, %v", raw, err)
	}
	z := zedThreads{path: filepath.Join(home, "zed.sqlite")}
	db, err := sql.Open("sqlite", z.path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, err = db.Exec("CREATE TABLE sidebar_threads(thread_id BLOB PRIMARY KEY, session_id TEXT, agent_id TEXT, title TEXT, updated_at TEXT, created_at TEXT, interacted_at TEXT, folder_paths TEXT, folder_paths_order TEXT, archived INTEGER, main_worktree_paths TEXT, main_worktree_paths_order TEXT)")
	if err != nil {
		t.Fatal(err)
	}
	if err := z.add(target, account.name, "Transferred", dir, time.Now()); err != nil {
		t.Fatal(err)
	}
	var cwd, agent string
	if err := db.QueryRow("SELECT folder_paths,agent_id FROM sidebar_threads WHERE session_id=?", target).Scan(&cwd, &agent); err != nil || cwd != dir || agent != account.name {
		t.Fatalf("Zed registration: %q %q %v", cwd, agent, err)
	}
}
