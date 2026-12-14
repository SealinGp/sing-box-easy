package singbox

import (
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

type Revisions struct {
	Saved      string                `json:"saved"`
	Active     string                `json:"active,omitempty"`
	State      string                `json:"state"`
	Started    int64                 `json:"started,omitempty"`
	LastChange *config.RevisionEvent `json:"change,omitempty"`
	LastLaunch *config.RevisionEvent `json:"launch,omitempty"`
}

// Correlate only a panel-observed launch with the same process lifetime.
// A matching saved file, version, or wall-clock timestamp alone proves nothing.
func (c *Controller) Revisions(at int64) Revisions {
	doc, _ := c.configManager.GetConfigDocument()
	h := c.configManager.RevisionHistory()
	info, err := c.Info()
	return correlateRevisions(h, config.Fingerprint(doc.Raw), at, info, err, c.MatchesProcess)
}

func correlateRevisions(h config.RevisionHistory, saved string, at int64, info ServiceInfo, err error, matches func(int) bool) Revisions {
	r := Revisions{Saved: saved, State: "unknown"}
	for i := len(h.Events) - 1; i >= 0; i-- {
		e := h.Events[i]
		if at > 0 && e.At > at {
			continue
		}
		if e.Kind == "save" || e.Kind == "rollback" {
			if r.LastChange == nil {
				r.LastChange = &e
			}
		} else if r.LastLaunch == nil {
			r.LastLaunch = &e
		}
	}
	if err != nil {
		return r
	}
	if !info.Running {
		r.State = "stopped"
		return r
	}
	r.Started = info.StartedAtUnix
	if h.Launch != nil && info.PID > 0 && info.StartedAtUnix > 0 && h.Launch.PID == info.PID &&
		h.Launch.Started == info.StartedAtUnix && matches(info.PID) {
		r.Active = h.Launch.Revision
		if r.Active != "" && r.Saved != "" {
			r.State = "pending"
			if r.Active == r.Saved {
				r.State = "applied"
			}
		}
	}
	return r
}

// A reload signal is not an acknowledgement. For a start/restart require a
// new process and identical file bytes on both sides of the lifecycle call.
func (c *Controller) trackLaunch(kind string, run func() error) error {
	before, _ := c.configManager.GetConfigDocument()
	_, oldPID, _ := c.backend.ActiveAndPID()
	err := run()
	e := config.RevisionEvent{Kind: kind}
	if err != nil {
		e.Kind = kind + "_failed"
	} else if kind != "reload" {
		after, _ := c.configManager.GetConfigDocument()
		revision := config.Fingerprint(before.Raw)
		info, probeErr := c.Info()
		if probeErr == nil && info.Running && info.PID != oldPID && info.StartedAtUnix > 0 &&
			revision != "" && revision == config.Fingerprint(after.Raw) && c.MatchesProcess(info.PID) {
			e.PID = info.PID
			e.Started = info.StartedAtUnix
			e.Revision = revision
		}
	}
	c.configManager.RecordRevision(e)
	return err
}
