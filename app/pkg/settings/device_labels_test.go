package settings

import (
	"context"
	"strings"
	"testing"
)

func TestDeviceLabelsPersistIndependently(t *testing.T) {
	store := newTestManager(t)
	service := NewService(store, nil, func() bool { return false })
	ctx := context.Background()
	for _, command := range []DeviceLabelCommand{{"192.0.2.1", " Mac "}, {"2001:0db8::1", "客厅电视"}} {
		if _, err := service.SetDeviceLabel(ctx, command); err != nil {
			t.Fatal(err)
		}
	}
	reloaded := NewService(store, nil, func() bool { return false })
	labels, err := reloaded.GetDeviceLabels(ctx)
	if err != nil || labels["192.0.2.1"] != "Mac" || labels["2001:db8::1"] != "客厅电视" {
		t.Fatalf("labels: %v, %v", labels, err)
	}
	for _, bad := range []DeviceLabelCommand{{"bad", "Mac"}, {"fe80::1%en0", "Mac"}, {"192.0.2.1", strings.Repeat("中", 65)}, {"192.0.2.1", "bad\nname"}} {
		if _, err := service.SetDeviceLabel(ctx, bad); err == nil {
			t.Fatalf("accepted %v", bad)
		}
	}
	if _, err := service.SetDeviceLabel(ctx, DeviceLabelCommand{"192.0.2.1", ""}); err != nil {
		t.Fatal(err)
	}
	labels, _ = service.GetDeviceLabels(ctx)
	if name, ok := labels["192.0.2.1"]; !ok || name != "" || labels["2001:db8::1"] != "客厅电视" {
		t.Fatalf("clear changed unrelated labels: %v", labels)
	}
}
