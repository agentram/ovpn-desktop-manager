package desktop

import (
	"testing"

	"xraykeeper/internal/model"
)

func TestProfilesFollowCore(t *testing.T) {
	find := func(profiles []Profile, name string) Profile {
		for _, profile := range profiles {
			if profile.Name == name {
				return profile
			}
		}
		t.Fatalf("no profile %s", name)
		return Profile{}
	}
	profiles := Profiles([]string{model.TransportProfileRealityTCPVision})
	if len(profiles) != len(model.SupportedTransportProfiles()) || profiles[0].Name != model.TransportProfileRealityTCPVision {
		t.Fatalf("profiles = %+v", profiles)
	}
	for _, profile := range profiles {
		if profile.Label == "" || profile.Description == "" || profile.Apps == "" || profile.Port == 0 {
			t.Errorf("%s has no text or port: %+v", profile.Name, profile)
		}
	}
	if hysteria := find(profiles, model.TransportProfileHysteria2); hysteria.Network != "udp" || !hysteria.Certificate {
		t.Errorf("Hysteria2 = %+v", hysteria)
	}
	if reality := find(profiles, model.TransportProfileRealityTCPVision); reality.Certificate || reality.Network != "tcp" {
		t.Errorf("REALITY = %+v", reality)
	}
	// Only the new profiles close a workspace to older programs.
	if hysteria, reality := find(profiles, model.TransportProfileHysteria2), profiles[0]; hysteria.Release != model.NewProfilesRelease || reality.Release != "" {
		t.Errorf("releases = %q and %q", hysteria.Release, reality.Release)
	}
	// The port of XHTTP + REALITY depends on the profile that holds 443/tcp.
	beside := find(Profiles([]string{model.TransportProfileTLSSelfSNIWeb}), model.TransportProfileXHTTPReality)
	if alone := find(profiles, model.TransportProfileXHTTPReality); alone.Port != 443 || beside.Port != 8443 {
		t.Errorf("ports = %d and %d", alone.Port, beside.Port)
	}
}
