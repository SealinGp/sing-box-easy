package dns

import "testing"

// The mapping below was confirmed against a running sing-box 1.13.11: config
// rules 0/1/2 were logged as match[1]/match[3]/match[5]. sing-box computes the
// displayed value as `d += d + 1`, so a naive reading of the number as a rule
// index would point at the wrong rule.
func TestDecodeLoggedIndex(t *testing.T) {
	cases := []struct {
		logged int
		want   int
	}{
		{1, 0},
		{3, 1},
		{5, 2},
		{7, 3},
		{0, -1},  // even values are not produced by 2i+1
		{2, -1},  //
		{-1, -1}, // out of range
	}

	for _, c := range cases {
		if got := legacyIndex.decode(c.logged); got != c.want {
			t.Errorf("decodeLoggedIndex(%d) = %d, want %d", c.logged, got, c.want)
		}
	}
}

// Real lines captured from sing-box 1.13.11 running with log.level=debug,
// including the ANSI colour codes it emits to a terminal.
func TestParseMatchLines(t *testing.T) {
	lines := []string{
		"+0800 2026-08-14 14:47:33 \x1b[37mDEBUG\x1b[0m dns: match[1] domain=a.example.com => predefined(NOERROR,a.example.com.\t300\tIN\tA\t1.2.3.4)",
		"+0800 2026-08-14 14:47:33 \x1b[37mDEBUG\x1b[0m dns: exchange a.example.com IN A",
		"+0800 2026-08-14 14:47:33 \x1b[37mDEBUG\x1b[0m dns: match[3] domain_suffix=b.example.com => route(s2)",
		// A routing (non-DNS) decision must not be picked up.
		"+0800 2026-08-14 14:47:33 \x1b[37mDEBUG\x1b[0m router: match[1] domain=x.com => route(direct)",
		"+0800 2026-08-14 14:47:33 \x1b[37mINFO\x1b[0m unrelated line",
	}

	got := ParseMatchLines(lines, "1.13.11")

	if len(got) != 2 {
		t.Fatalf("got %d matches, want 2: %+v", len(got), got)
	}
	if got[0].LoggedIndex != 1 || got[0].ConfigIndex != 0 {
		t.Errorf("first: logged=%d config=%d, want 1/0", got[0].LoggedIndex, got[0].ConfigIndex)
	}
	if got[0].Description != "domain=a.example.com" {
		t.Errorf("first description = %q", got[0].Description)
	}
	if got[0].Action == "" {
		t.Error("first action is empty")
	}
	if got[1].LoggedIndex != 3 || got[1].ConfigIndex != 1 {
		t.Errorf("second: logged=%d config=%d, want 3/1", got[1].LoggedIndex, got[1].ConfigIndex)
	}
}

// sing-box omits the description for rules with no printable conditions.
func TestParseMatchLinesWithoutDescription(t *testing.T) {
	got := ParseMatchLines([]string{"DEBUG dns: match[5] => route(dns_router)"}, "1.13.11")

	if len(got) != 1 {
		t.Fatalf("got %d matches, want 1", len(got))
	}
	if got[0].ConfigIndex != 2 {
		t.Errorf("ConfigIndex = %d, want 2", got[0].ConfigIndex)
	}
	if got[0].Description != "" {
		t.Errorf("Description = %q, want empty", got[0].Description)
	}
	if got[0].Action != "route(dns_router)" {
		t.Errorf("Action = %q", got[0].Action)
	}
}

func TestHasDisagreement(t *testing.T) {
	cases := []struct {
		name    string
		results []ServerResult
		want    bool
	}{
		{
			name: "same records agree",
			results: []ServerResult{
				{Tag: "a", Records: []string{"A 1.1.1.1"}},
				{Tag: "b", Records: []string{"A 1.1.1.1"}},
			},
			want: false,
		},
		{
			name: "different records disagree",
			results: []ServerResult{
				{Tag: "a", Records: []string{"A 1.1.1.1"}},
				{Tag: "b", Records: []string{"A 9.9.9.9"}},
			},
			want: true,
		},
		{
			name: "errors and skips are not disagreement",
			results: []ServerResult{
				{Tag: "a", Records: []string{"A 1.1.1.1"}},
				{Tag: "b", Error: "timeout"},
				{Tag: "c", SkipReason: SkipReasonDetour},
				{Tag: "d", Records: []string{}},
			},
			want: false,
		},
		{
			name:    "single answer cannot disagree",
			results: []ServerResult{{Tag: "a", Records: []string{"A 1.1.1.1"}}},
			want:    false,
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := hasDisagreement(c.results); got != c.want {
				t.Errorf("hasDisagreement() = %v, want %v", got, c.want)
			}
		})
	}
}

func TestControllerURL(t *testing.T) {
	cases := []struct {
		in      string
		want    string
		wantErr bool
	}{
		{"127.0.0.1:9090", "http://127.0.0.1:9090", false},
		{"192.168.9.253:9095", "http://192.168.9.253:9095", false},
		// A wildcard bind address is not reachable; it must become loopback.
		{"0.0.0.0:9090", "http://127.0.0.1:9090", false},
		{":9090", "http://127.0.0.1:9090", false},
		{"::;bad", "", true},
	}

	for _, c := range cases {
		t.Run(c.in, func(t *testing.T) {
			got, err := controllerURL(c.in)
			if c.wantErr {
				if err == nil {
					t.Errorf("controllerURL(%q) = %q, want error", c.in, got)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got != c.want {
				t.Errorf("got %q, want %q", got, c.want)
			}
		})
	}
}

func TestNewLogWindow(t *testing.T) {
	for _, tc := range []struct {
		name          string
		before, after []string
		ok            bool
		count         int
	}{
		{"appended", []string{"a", "b"}, []string{"a", "b", "c", "d"}, true, 2},
		{"unchanged", []string{"a", "b"}, []string{"a", "b"}, true, 0},
		{"rotated", []string{"a", "b"}, []string{"c", "d"}, false, 0},
		{"empty", nil, nil, true, 0},
		{"no baseline", nil, []string{"a", "b"}, false, 0},
		{"repeated anchor", []string{"x", "dup"}, []string{"dup", "y", "dup", "z"}, false, 0},
		{"sliding window", []string{"x", "y", "z"}, append([]string{"y", "z"}, make([]string, logWindowLines-2)...), true, logWindowLines - 2},
		{"ambiguous overlap", []string{"x", "y", "y"}, append([]string{"y", "y"}, make([]string, logWindowLines-2)...), false, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := newLogWindow(tc.before, tc.after)
			if ok != tc.ok || len(got) != tc.count {
				t.Fatalf("window %v, %d lines", ok, len(got))
			}
		})
	}
}
