package changes

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
)

// One pending activation per configuration. Keep only hashes, service
// observations and the verified history ID on disk, never the candidate.
type Status struct {
	Mode              string `json:"mode,omitempty"`
	ID                string `json:"id"`
	State             string `json:"state"`
	Backup            int64  `json:"backup"`
	Revision          string `json:"revision"`
	Candidate         string `json:"candidate"`
	Failure           string `json:"failure,omitempty"`
	PID               int    `json:"pid,omitempty"`
	CheckedController bool   `json:"checked_controller"`
}
type journal struct {
	Status
	Version  string
	Started  int64
	Owner    int64
	Binary   string
	Metadata string
	Before   observation
	Groups   []string
	From, To string
}

func (s *Service) persist(j journal) error {
	dir := filepath.Dir(s.path)
	file, err := os.CreateTemp(dir, ".download-change-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	err = json.NewEncoder(file).Encode(j)
	if err == nil {
		err = file.Sync()
	}
	closeErr := file.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err = os.Rename(file.Name(), s.path); err != nil {
		return err
	}
	folder, err := os.Open(dir)
	if err != nil {
		return err
	}
	defer folder.Close()
	return folder.Sync()
}

func (s *Service) read(raw []byte) (journal, error) {
	var j journal
	data, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return j, nil
	}
	if err != nil || json.Unmarshal(data, &j) != nil || j.ID == "" || j.Backup <= 0 || j.Revision == "" || j.Candidate == "" {
		return journal{}, errJournal
	}
	// An interrupted promotion is recoverable from the exact file hash.
	// Never replay an interrupted service operation automatically.
	h := digest(raw)
	switch j.State {
	case "preparing":
		switch h {
		case j.Revision:
			j.State = "failed"
			j.Failure = "save_failed"
		case j.Candidate:
			j.State = "pending"
		default:
			j.State = "stale"
		}
	case "starting", "recovering":
		j.State = "failed"
		j.Failure = "interrupted"
	case "pending", "verified":
		if h != j.Candidate {
			j.State = "stale"
		}
	case "rolled_back", "failed", "stale":
	default:
		return journal{}, errJournal
	}
	return j, nil
}

// Candidate names apply only to the attempted launch. A recovery must
// compare the original names and selections from the reviewed snapshot.
func (j journal) forCandidate() journal {
	if j.Mode != "rename" || j.From == "" {
		return j
	}
	rename := func(tag string) string {
		if tag == j.From {
			return j.To
		}
		return tag
	}
	j.Groups = append([]string(nil), j.Groups...)
	for i, name := range j.Groups {
		j.Groups[i] = rename(name)
	}
	selected := map[string]string{}
	for group, member := range j.Before.Selected {
		selected[rename(group)] = rename(member)
	}
	j.Before.Selected = selected
	return j
}
