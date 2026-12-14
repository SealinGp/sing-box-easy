package dns

// The 1.14 response-aware walk can evaluate one or more upstreams before
// a respond action returns a previous answer. Neither a subsequent route
// nor dns.final selected the server in that case.

// dnsActionRoute is what sing-box assumes when `action` is omitted.
const dnsActionRoute = "route"

// terminalDNSActions are the actions that end rule matching.
//
// `route` is conditional and handled separately: sing-box `continue`s when the
// named transport does not exist, so a route naming a missing server matches
// and decides nothing.
var terminalDNSActions = map[string]bool{
	"reject":     true,
	"predefined": true,
	"respond":    true,
}

// continuingDNSActions match, may change what the rules below them see, and
// hand over. Listed explicitly rather than inferred from "not terminal", so a
// future action is reported as unrecognised instead of silently assumed to
// continue.
var continuingDNSActions = map[string]bool{
	"route-options": true,
	"evaluate":      true,
}

// dnsActionTerminates reports whether a matched rule ends the walk.
//
// `serverExists` decides the route case. A nil predicate means the server list
// could not be read, in which case a route is assumed to terminate — the
// common case by far, and the assumption that matches a working config.
func dnsActionTerminates(action, server string, serverExists func(string) bool) bool {
	if terminalDNSActions[action] {
		return true
	}
	if continuingDNSActions[action] {
		return false
	}
	if action == dnsActionRoute {
		if server == "" {
			// A route with no server names no transport to switch to.
			return false
		}
		if serverExists == nil {
			return true
		}
		return serverExists(server)
	}
	// An action this build does not recognise. Not terminating is the safe
	// direction: the walk continues and the rules below are still reported,
	// where stopping would hide them behind an action we cannot model.
	return false
}

// dnsActionEffect describes, for the UI, what a non-terminal match changed for
// the rules beneath it. Empty when there is nothing useful to say.
func dnsActionEffect(action string) string {
	switch action {
	case "route-options":
		return "applied query options and continued"
	case "evaluate":
		return "resolved through this server, then continued matching"
	}
	return ""
}
