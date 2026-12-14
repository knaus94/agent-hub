package hub

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"github.com/knaus94/agent-hub/internal/protocol"
)

// A new chat can work on another branch of its project in a git worktree of its own, so chats in one project can work
// on several branches side by side. The hub makes worktrees where Zed makes its own by default (git.worktree_directory
// "../worktrees"): beside the project, in worktrees/<project>/<branch>, deeper than the project list looks.
const (
	worktreesDir = "worktrees"
	branchLimit  = 100
)

type branchOption struct {
	Name string `json:"name"`
	// Worktree is whether the branch is checked out already, in the project or in a worktree; picking another makes one.
	Worktree bool `json:"worktree"`
}

type branchesMessage struct {
	Type string `json:"type"`
	Cwd  string `json:"cwd"`
	// Current is the branch the project's own directory is on, nil when it is on none. Outside git there are no
	// branches.
	Current  *string        `json:"current"`
	Branches []branchOption `json:"branches"`
}

func git(dir string, args ...string) (string, error) {
	out, err := exec.Command("git", append([]string{"-C", dir}, args...)...).Output()
	var exit *exec.ExitError
	if errors.As(err, &exit) {
		err = fmt.Errorf("git %s: %w: %s", args[0], err, strings.TrimSpace(string(exit.Stderr)))
	}
	return string(out), err
}

type gitWorktree struct {
	path   string
	branch string
}

// worktreesOf lists the checkouts of the repository dir belongs to, its main one first, past those whose directory
// is gone.
func worktreesOf(dir string) ([]gitWorktree, error) {
	out, err := git(dir, "worktree", "list", "--porcelain")
	if err != nil {
		return nil, err
	}
	var list []gitWorktree
	for _, block := range strings.Split(strings.TrimSpace(out), "\n\n") {
		var w gitWorktree
		prunable := false
		for _, line := range strings.Split(block, "\n") {
			key, value, _ := strings.Cut(line, " ")
			switch key {
			case "worktree":
				w.path = value
			case "branch":
				w.branch = strings.TrimPrefix(value, "refs/heads/")
			case "prunable":
				prunable = true
			}
		}
		if w.path != "" && !prunable {
			list = append(list, w)
		}
	}
	if len(list) == 0 {
		return nil, errors.New("git lists no worktree")
	}
	return list, nil
}

// sendBranches answers a browser with the branches a new chat in the project at cwd can work on, the latest first.
func (s *Server) sendBranches(c *client, cwd string) {
	go func() {
		message := branchesMessage{Type: "branches", Cwd: cwd, Branches: []branchOption{}}
		if list, err := worktreesOf(cwd); err == nil {
			checkedOut := map[string]bool{}
			for _, w := range list {
				checkedOut[w.branch] = true
			}
			refs, _ := git(cwd, "for-each-ref", "--sort=-committerdate", fmt.Sprintf("--count=%d", branchLimit), "--format=%(refname)", "refs/heads/")
			for _, ref := range strings.Fields(refs) {
				name := strings.TrimPrefix(ref, "refs/heads/")
				message.Branches = append(message.Branches, branchOption{name, checkedOut[name]})
			}
			out, _ := git(cwd, "branch", "--show-current")
			if current := strings.TrimSpace(out); current != "" {
				message.Current = &current
			}
		}
		c.enqueue(encode(message))
	}()
}

// checkout returns the directory where branch of the project at cwd is checked out, making a worktree for it when it
// is nowhere: of the branch if it exists, or of a new branch from what cwd has checked out.
func (s *Server) checkout(cwd, branch string) (string, error) {
	// A name starting with "-" would reach git as an option, and check-ref-format turns @{-1} into the branch it names.
	if strings.HasPrefix(branch, "-") {
		return "", fmt.Errorf("not a branch name: %q", branch)
	}
	if out, err := git(cwd, "check-ref-format", "--branch", branch); err != nil || strings.TrimSpace(out) != branch {
		return "", fmt.Errorf("not a branch name: %q", branch)
	}
	s.worktreeMu.Lock()
	defer s.worktreeMu.Unlock()
	// A worktree whose directory was deleted would hold its branch for good.
	if _, err := git(cwd, "worktree", "prune"); err != nil {
		return "", err
	}
	list, err := worktreesOf(cwd)
	if err != nil {
		return "", err
	}
	for _, w := range list {
		if w.branch == branch {
			return w.path, nil
		}
	}
	project := list[0].path
	dir := filepath.Join(filepath.Dir(project), worktreesDir, filepath.Base(project), branch)
	args := []string{"worktree", "add", dir, branch}
	if _, err := git(cwd, "show-ref", "--verify", "--quiet", "refs/heads/"+branch); err != nil {
		args = []string{"worktree", "add", "-b", branch, dir}
	}
	_, err = git(cwd, args...)
	return dir, err
}

// worktreeOf tells a linked worktree by its .git file, which points into its project's .git/worktrees; it is nil for
// a project's own checkout and anything else.
func worktreeOf(dir string) *protocol.Worktree {
	data, err := os.ReadFile(filepath.Join(dir, ".git"))
	if err != nil {
		return nil
	}
	gitDir, found := strings.CutPrefix(strings.TrimSpace(string(data)), "gitdir: ")
	if !found {
		return nil
	}
	if !filepath.IsAbs(gitDir) {
		gitDir = filepath.Join(dir, gitDir)
	}
	common := filepath.Dir(filepath.Dir(gitDir))
	if filepath.Base(filepath.Dir(gitDir)) != "worktrees" || filepath.Base(common) != ".git" {
		return nil
	}
	w := &protocol.Worktree{Project: filepath.Dir(common)}
	if head, err := os.ReadFile(filepath.Join(gitDir, "HEAD")); err == nil {
		if branch, found := strings.CutPrefix(strings.TrimSpace(string(head)), "ref: refs/heads/"); found {
			w.Branch = &branch
		}
	}
	return w
}
