package openwrtnet

import (
	"fmt"
	"strconv"
	"strings"
)

const dnsSection = "dhcp.@dnsmasq[0]"

// Read one whole section so an absent option is distinguishable from a UCI failure.
func (m *Manager) dnsOptions() (map[string]string, error) {
	out, err := m.run("uci", "show", dnsSection)
	if err != nil {
		return nil, err
	}
	options := map[string]string{}
	prefix, _, _ := strings.Cut(out, "=")
	for _, line := range strings.Split(out, "\n") {
		key, value, ok := strings.Cut(line, "=")
		if ok && strings.HasPrefix(key, prefix+".") {
			options[strings.TrimPrefix(key, prefix+".")] = strings.Trim(value, "'")
		}
	}
	return options, nil
}

// Save only options we change. A nil value means delete the option on restore.
func (m *Manager) planDNSOptions(st *state) (map[string]string, error) {
	current, err := m.dnsOptions()
	if err != nil {
		return nil, err
	}
	wanted := map[string]string{"noresolv": "1", "cachesize": "0"}
	switch strings.ToLower(current["dnssec"]) {
	case "1", "true", "yes", "on", "enabled":
		// dnsmasq refuses to start with DNSSEC validation and a zero cache.
		delete(wanted, "cachesize")
		if current["cachesize"] == "0" {
			// DNSSEC was enabled after takeover. Reinstate a usable cache.
			wanted["cachesize"] = "150"
			if prior := st.PriorDNSOptions["cachesize"]; prior != nil {
				if size, err := strconv.Atoi(*prior); err == nil && size >= 150 {
					wanted["cachesize"] = *prior
				}
			}
		}
	}
	changes := map[string]string{}
	for key, value := range wanted {
		prior, exists := current[key]
		if prior == value {
			continue
		}
		if st.PriorDNSOptions == nil {
			st.PriorDNSOptions = map[string]*string{}
		}
		if _, saved := st.PriorDNSOptions[key]; !saved {
			if exists {
				st.PriorDNSOptions[key] = &prior
			} else {
				st.PriorDNSOptions[key] = nil
			}
		}
		changes[key] = value
	}
	return changes, nil
}

func (m *Manager) restoreDNSOptions(st state) error {
	current, err := m.dnsOptions()
	if err != nil {
		return err
	}
	for key, prior := range st.PriorDNSOptions {
		if key != "noresolv" && key != "cachesize" {
			return fmt.Errorf("unexpected saved DNS option %q", key)
		}
		if prior != nil {
			_, err = m.run("uci", "set", dnsSection+"."+key+"="+*prior)
		} else if _, exists := current[key]; exists {
			_, err = m.run("uci", "delete", dnsSection+"."+key)
		}
		if err != nil {
			return err
		}
	}
	return nil
}
