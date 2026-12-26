package desktop

import "xraykeeper/internal/model"

// Profile is a connection profile of Core as the page shows it.
type Profile struct {
	Name        string `json:"name"`
	Label       string `json:"label"`
	Description string `json:"description"`
	Apps        string `json:"apps"`
	// Port is the public port next to the other enabled profiles.
	Port    int    `json:"port"`
	Network string `json:"network"`
	// Certificate is true when the profile needs a domain with a certificate.
	Certificate bool `json:"certificate"`
}

// Profiles returns every profile that Core knows, for a server with the enabled ones. It reads nothing
// from the workspace, so the page can also ask about profiles that are not saved yet.
func Profiles(enabled []string) []Profile {
	names := []string{}
	for _, profile := range model.SupportedTransportProfiles() {
		names = append(names, profile.Name)
	}
	profiles := make([]Profile, 0, len(names))
	for _, name := range model.ClientOrderedProfiles(names) {
		profile, _ := model.LookupTransportProfile(name)
		profiles = append(profiles, Profile{
			Name: name, Label: profile.Label, Description: profile.Description, Apps: profile.Apps,
			Port: model.TransportProfilePort(enabled, name), Network: profile.Network(),
			Certificate: model.Server{PrimaryProfile: name, EnabledProfiles: name}.UsesCertificate(),
		})
	}
	return profiles
}
