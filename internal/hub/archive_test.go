package hub

import (
	"database/sql"
	"path/filepath"
	"testing"
	"time"
)

// The archive and chat names go both ways between the web app and Zed, and a value written here holds while the Zed
// that was already running writes its own old one back, until Zed starts again and reads it.
func TestArchiveFollowsZed(t *testing.T) {
	home := t.TempDir()
	path := filepath.Join(home, "zed.sqlite")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err := db.Exec("CREATE TABLE sidebar_threads(thread_id BLOB PRIMARY KEY, session_id TEXT, archived INTEGER, title_override TEXT, folder_paths TEXT); INSERT INTO sidebar_threads VALUES (x'01', 'a', 0, NULL, '/p'), (x'02', 'b', 1, 'named in Zed', '/p')"); err != nil {
		t.Fatal(err)
	}
	zedStart := time.Now().Add(-time.Hour)
	s := NewServer(Config{Home: home}, nil)
	s.zed = zedThreads{path: path, started: func() time.Time { return zedStart }}
	s.timeline.Attach("src", "Claude (test)", 0, nil)
	say(s.timeline, "a", "one")
	say(s.timeline, "b", "two")
	inZed := func(id string, archived bool) {
		if _, err := db.Exec("UPDATE sidebar_threads SET archived = ? WHERE session_id = ?", archived, id); err != nil {
			t.Fatal(err)
		}
	}
	flag := func(id string) (archived bool) {
		if err := db.QueryRow("SELECT archived FROM sidebar_threads WHERE session_id = ?", id).Scan(&archived); err != nil {
			t.Fatal(err)
		}
		return archived
	}
	shown := func(id string) (archived bool) {
		s.withTimeline(func(t *Timeline) { archived = t.IsArchived(id) })
		return archived
	}
	title := func(id string) (title string) {
		s.withTimeline(func(t *Timeline) { title = deref(t.summary(t.sessions[id]).Title) })
		return title
	}

	s.syncZed()
	if shown("a") || !shown("b") || title("b") != "named in Zed" {
		t.Fatal("the web app does not show Zed's archive and names")
	}
	s.withTimeline(func(t *Timeline) {
		t.Rename("b", "named here")
		s.titleWrites["b"] = "named here"
	})
	s.syncZed()
	if _, err := db.Exec("UPDATE sidebar_threads SET title_override = 'named in Zed' WHERE session_id = 'b'"); err != nil {
		t.Fatal(err)
	}
	s.syncZed()
	if title("b") != "named here" {
		t.Fatal("the running Zed's old name undid a name given here")
	}
	s.withTimeline(func(t *Timeline) {
		t.Archive("a", true)
		s.archiveWrites["a"] = true
	})
	s.syncZed()
	if !flag("a") {
		t.Fatal("an archive made here did not reach Zed")
	}
	inZed("a", false)
	s.syncZed()
	if !shown("a") || !flag("a") {
		t.Fatal("the running Zed's old flag undid an archive made here")
	}
	inZed("b", false)
	s.syncZed()
	if shown("b") {
		t.Fatal("a chat restored in Zed stays archived here")
	}
	zedStart = time.Now().Add(time.Second)
	s.syncZed()
	inZed("a", false)
	s.syncZed()
	if shown("a") {
		t.Fatal("a chat restored in Zed after it started again stays archived here")
	}
}
