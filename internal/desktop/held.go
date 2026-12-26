package desktop

import (
	"context"
	"errors"
	"slices"
)

// sendingActions release the subscriptions that Core holds back after an import: Core takes them as
// the word of the person that this workspace is the present one.
var sendingActions = []string{"subscription.sync", "deploy", "server.init", "server.ha-apply", "update.apply", "server.monitor.telegram-setup"}

// CheckHeld refuses an operation that sends subscriptions which wait for the person. It is for
// operations that the person did not confirm by comparing the list of users. A workspace that
// cannot be read counts as one that waits.
func (c *Copies) CheckHeld(ctx context.Context, action string, targets []string) error {
	if !slices.Contains(sendingActions, action) {
		return nil
	}
	state, err := c.state(ctx)
	if err != nil {
		return errors.New("DELIVERY_STATE_UNKNOWN")
	}
	delivers := func(name string) bool { return slices.Contains(state.delivery, name) }
	if state.deliveryHeld && (action == "subscription.sync" || slices.ContainsFunc(targets, delivers)) {
		return errors.New("USERS_NOT_COMPARED")
	}
	return nil
}
