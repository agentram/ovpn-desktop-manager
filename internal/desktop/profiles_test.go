package desktop

import (
	"encoding/json"
	"os"
	"slices"
	"strings"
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
	// The port of XHTTP + REALITY depends on the profile that holds 443/tcp.
	beside := find(Profiles([]string{model.TransportProfileTLSSelfSNIWeb}), model.TransportProfileXHTTPReality)
	if alone := find(profiles, model.TransportProfileXHTTPReality); alone.Port != 443 || beside.Port != 8443 {
		t.Errorf("ports = %d and %d", alone.Port, beside.Port)
	}
}

// The page predicts the profiles after a change with a list of its own; both follow this file.
func TestProfileChangesOfThePageFollowCore(t *testing.T) {
	raw, err := os.ReadFile("../../apps/desktop/frontend/src/desk/testdata/profile-changes.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Primary, Action, Profile string
		Profiles, After          []string
	}
	if err := json.Unmarshal(raw, &cases); err != nil || len(cases) == 0 {
		t.Fatalf("%d cases, %v", len(cases), err)
	}
	changes := map[string]model.ProfileChange{
		"server.profile.enable": model.ProfileEnable, "server.profile.disable": model.ProfileDisable, "server.profile.switch": model.ProfileMakeDefault,
	}
	for _, c := range cases {
		server := model.Server{Role: model.ServerRoleVPN, PrimaryProfile: c.Primary, EnabledProfiles: strings.Join(c.Profiles, ",")}
		if server.CheckProfileChange(changes[c.Action], c.Profile, model.ProfileFacts{HasDomain: true}) == nil {
			server = server.WithProfileChange(changes[c.Action], c.Profile)
		}
		got := server.NormalizedEnabledProfiles()
		slices.Sort(got)
		slices.Sort(c.After)
		if !slices.Equal(got, c.After) {
			t.Errorf("%s %s on %v = %v, want %v", c.Action, c.Profile, c.Profiles, got, c.After)
		}
	}
}
