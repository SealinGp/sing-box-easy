package settings

import "testing"

func TestInstanceIdentity(t *testing.T) {
	store := newTestManager(t)
	s := NewService(store, nil, nil)
	if _, err := s.Instance(); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SaveInstance(Instance{"  Home ", []string{"gateway", "client"}}); err != nil {
		t.Fatal(err)
	}
	p, err := NewService(store, nil, nil).Instance()
	if err != nil || p.Name != "Home" || len(p.Roles) != 2 {
		t.Fatalf("%+v, %v", p, err)
	}
	for _, bad := range []Instance{{"bad\nname", nil}, {"", []string{"admin"}}, {"", []string{"relay", "relay"}}} {
		if _, err := s.SaveInstance(bad); err == nil {
			t.Fatalf("accepted %+v", bad)
		}
	}
}
