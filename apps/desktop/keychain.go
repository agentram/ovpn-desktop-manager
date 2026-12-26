package main

import (
	"errors"

	"github.com/zalando/go-keyring"

	"xraykeeper/internal/desktop"
)

// keychainService is the name that the person sees in the keychain of the system.
const keychainService = "XrayKeeper Desk: password of workspace copies"

// systemKeychain is the Keychain of macOS, the Credential Manager of Windows, or the Secret Service
// of a Linux desktop.
type systemKeychain struct{}

// Available asks for an account that does not exist: a keychain that works says so.
func (k systemKeychain) Available() bool {
	_, err := k.Get("availability")
	return err == nil || errors.Is(err, desktop.ErrNoSecret)
}

func (systemKeychain) Get(account string) (string, error) {
	secret, err := keyring.Get(keychainService, account)
	if errors.Is(err, keyring.ErrNotFound) {
		return "", desktop.ErrNoSecret
	}
	return secret, err
}

func (systemKeychain) Set(account, secret string) error {
	return keyring.Set(keychainService, account, secret)
}

func (systemKeychain) Delete(account string) error {
	err := keyring.Delete(keychainService, account)
	if errors.Is(err, keyring.ErrNotFound) {
		return desktop.ErrNoSecret
	}
	return err
}
