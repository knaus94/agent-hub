package hub

import (
	"crypto/rand"
	"database/sql"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

// zedThreads is the list of agent threads Zed's sidebar shows, in Zed's own database. The hub adds the chats begun in
// the web app to it and shares the archive with it. Zed reads the list only when it starts, and writes a thread's
// row from memory whenever the thread changes, so what the hub writes reaches Zed at its next start.
type zedThreads struct {
	path string
	// started is when the Zed now running started, zero when none runs.
	started func() time.Time
}

func newZedThreads() zedThreads {
	data := os.Getenv("XDG_DATA_HOME")
	if data == "" {
		home, _ := os.UserHomeDir()
		data = filepath.Join(home, ".local", "share")
	}
	return zedThreads{filepath.Join(data, "zed", "db", "0-stable", "db.sqlite"), zedStarted}
}

// zedStarted is when the earliest zed-editor process still running started, or zero.
func zedStarted() time.Time {
	stat, err := os.ReadFile("/proc/stat")
	if err != nil {
		return time.Time{}
	}
	var boot int64
	for line := range strings.Lines(string(stat)) {
		if value, found := strings.CutPrefix(line, "btime "); found {
			boot, _ = strconv.ParseInt(strings.TrimSpace(value), 10, 64)
		}
	}
	processes, _ := os.ReadDir("/proc")
	var earliest time.Time
	for _, process := range processes {
		comm, err := os.ReadFile(filepath.Join("/proc", process.Name(), "comm"))
		if err != nil || strings.TrimSpace(string(comm)) != "zed-editor" {
			continue
		}
		line, err := os.ReadFile(filepath.Join("/proc", process.Name(), "stat"))
		if err != nil {
			continue
		}
		// The fields after the command's closing parenthesis start with the third; the start time is the 22nd, in
		// clock ticks since boot, which Linux counts at 100 a second for user space.
		_, rest, _ := strings.Cut(string(line), ") ")
		fields := strings.Fields(rest)
		if len(fields) < 20 {
			continue
		}
		ticks, err := strconv.ParseInt(fields[19], 10, 64)
		if err != nil {
			continue
		}
		at := time.Unix(boot, 0).Add(time.Duration(ticks) * 10 * time.Millisecond)
		if earliest.IsZero() || at.Before(earliest) {
			earliest = at
		}
	}
	return earliest
}

var errNoZed = errors.New("no Zed database")

func (z zedThreads) open() (*sql.DB, error) {
	if _, err := os.Stat(z.path); errors.Is(err, fs.ErrNotExist) {
		return nil, errNoZed
	}
	// mode=rw: the file is Zed's to create. Zed writes it at the same time, so a busy database is waited for.
	return sql.Open("sqlite", "file:"+z.path+"?mode=rw&_pragma=busy_timeout(5000)")
}

// zedThread is what Zed's sidebar keeps of a session: whether it is archived, the name the user gave it, "" for none,
// and the folder it works in.
type zedThread struct {
	archived bool
	title    string
	folder   string
}

// threads reads every session Zed lists, archived or not.
func (z zedThreads) threads() (map[string]zedThread, error) {
	db, err := z.open()
	if err != nil {
		return nil, err
	}
	defer db.Close()
	rows, err := db.Query(`SELECT session_id, COALESCE(MAX(archived), 0), COALESCE(MAX(title_override), ''), COALESCE(MAX(folder_paths), '')
		FROM sidebar_threads WHERE session_id IS NOT NULL GROUP BY session_id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	threads := map[string]zedThread{}
	for rows.Next() {
		var id string
		var thread zedThread
		if err := rows.Scan(&id, &thread.archived, &thread.title, &thread.folder); err != nil {
			return nil, err
		}
		// A thread in several folders lists them a line each; the first is the one it starts in.
		thread.folder, _, _ = strings.Cut(thread.folder, "\n")
		threads[id] = thread
	}
	return threads, rows.Err()
}

func (z zedThreads) setTitle(sessionID, title string) error {
	db, err := z.open()
	if err != nil {
		return err
	}
	defer db.Close()
	_, err = db.Exec("UPDATE sidebar_threads SET title_override = ? WHERE session_id = ?", title, sessionID)
	return err
}

func (z zedThreads) setArchived(sessionID string, archived bool) error {
	db, err := z.open()
	if err != nil {
		return err
	}
	defer db.Close()
	_, err = db.Exec("UPDATE sidebar_threads SET archived = ? WHERE session_id = ?", archived, sessionID)
	return err
}

// zedTime is how Zed writes a time: RFC 3339 with nanoseconds and an explicit offset.
func zedTime(at time.Time) string {
	return at.UTC().Format("2006-01-02T15:04:05.000000000-07:00")
}

// add lists a chat in Zed's sidebar unless it is there already, as Zed lists a thread it starts. Zed puts a thread in
// a worktree under the project the worktree belongs to.
func (z zedThreads) add(sessionID, agent, title, cwd string, at time.Time) error {
	db, err := z.open()
	if err != nil {
		return err
	}
	defer db.Close()
	project := cwd
	if worktree := worktreeOf(cwd); worktree != nil {
		project = worktree.Project
	}
	// A thread is a version 4 UUID in Zed.
	id := make([]byte, 16)
	_, _ = rand.Read(id)
	id[6] = id[6]&0x0f | 0x40
	id[8] = id[8]&0x3f | 0x80
	now := zedTime(at)
	_, err = db.Exec(`INSERT INTO sidebar_threads(thread_id, session_id, agent_id, title, updated_at, created_at, interacted_at,
			folder_paths, folder_paths_order, archived, main_worktree_paths, main_worktree_paths_order)
		SELECT ?, ?, ?, ?, ?, ?, ?, ?, '0', 0, ?, '0'
		WHERE NOT EXISTS (SELECT 1 FROM sidebar_threads WHERE session_id = ?)`,
		id, sessionID, agent, title, now, now, now, cwd, project, sessionID)
	return err
}
